"""Offline GLB sampling, joint retargeting and int16 clip packing. Not a game dependency."""
import base64
import hashlib
import json
import struct
from pathlib import Path

import numpy as np
from scipy.spatial.transform import Rotation as Rot, Slerp

ROOT = Path(__file__).resolve().parents[2]
BONES = ['hips', 'chest', 'head', 'upperarm.l', 'lowerarm.l', 'upperarm.r', 'lowerarm.r',
         'upperleg.l', 'lowerleg.l', 'upperleg.r', 'lowerleg.r', 'handslot.r']
PARENTS = [-1, 0, 1, 1, 3, 1, 5, 0, 7, 0, 9, 6]


class Source:
    def __init__(self, path):
        raw = path.read_bytes()
        if hashlib.sha256(raw).hexdigest() != self.sha256:
            raise ValueError('Unexpected GLB: verify the SHA-256 against the documented source')
        size = struct.unpack_from('<I', raw, 12)[0]
        self.doc = json.loads(raw[20:20 + size]); self.bin = raw[28 + size:]
        self.nodes = self.doc['nodes']; self.ids = {v['name']: i for i, v in enumerate(self.nodes)}
        self.parents = {c: i for i, n in enumerate(self.nodes) for c in n.get('children', [])}
        self.clips = {a['name']: a for a in self.doc['animations']}

    def floats(self, i):
        a = self.doc['accessors'][i]; v = self.doc['bufferViews'][a['bufferView']]
        assert a['componentType'] == 5126 and 'byteStride' not in v
        n = {'SCALAR': 1, 'VEC3': 3, 'VEC4': 4}[a['type']]
        return np.frombuffer(self.bin, '<f4', a['count'] * n, v.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, n)

    def frames(self, name=None):
        a = self.clips[name] if name else None
        duration = max(self.floats(s['input'])[-1, 0] for s in a['samplers']) if a else 0
        times = np.linspace(0, duration, round(duration * 24) + 1)
        tracks = {}
        for c in a['channels'] if a else []:
            s = a['samplers'][c['sampler']]; assert s.get('interpolation', 'LINEAR') == 'LINEAR'
            path = c['target']['path']; i = c['target']['node']; t = self.floats(s['input']).ravel(); v = self.floats(s['output'])
            if path == 'scale':
                assert np.allclose(v, [1, 1, 1], atol=1e-4); continue
            u = np.clip(times, t[0], t[-1]); tracks[i, path] = (np.repeat(v[:1], len(times), axis=0) if len(t) == 1 else
                Slerp(t, Rot.from_quat(v))(u).as_quat() if path == 'rotation' else np.stack([np.interp(u, t, col) for col in v.T], axis=1))
        def world(i):
            if i not in cache:
                n = self.nodes[i]; r = tracks.get((i, 'rotation')); p = tracks.get((i, 'translation'))
                r = Rot.from_quat(r if r is not None else n.get('rotation', [0, 0, 0, 1])); p = np.array(p if p is not None else n.get('translation', [0, 0, 0]))
                if i in self.parents:
                    pr, pp = world(self.parents[i]); p = pp + pr.apply(p); r = pr * r
                cache[i] = r, p
            return cache[i]
        cache = {}
        return float(duration), {k: world(self.ids[source]) for k,source in self.joints.items()}

# Order matches the layout in rigid-motion.js. Collapse spine and wrist helpers
# into local rotations; preserve original target limb lengths (no scaling of parts).
AIM = {'upperarm': 'lowerarm', 'lowerarm': 'wrist', 'upperleg': 'lowerleg', 'lowerleg': 'foot'}

def aim_down(v):
    v = v / np.linalg.norm(v); a = np.cross([0,-1,0], v)
    return Rot.from_quat([*a, 1-v[1]])

def mix(a, b, t):
    return a * Rot.from_rotvec((a.inv() * b).as_rotvec() * np.asarray(t).reshape(-1,1))

def cutting_grip(slot, hand, mount, k):
    # Align the cutting edge (+X), not the broad face, to the tip's travel at contact.
    grip = slot * mount
    tip = hand + grip.apply([0,.6,0])
    cut = grip[k].inv().apply(tip[k+1] - tip[k-1])
    return grip * Rot.from_euler('Y', np.arctan2(-cut[2], cut[0]))

def edge_first(grip, hands, length=.7):
    """Roll around the blade, never change its aim. Either edge (+/-X) can lead.
    Unwrap modulo pi rather than flipping the wrist at each reversal of a combo.
    """
    tips = hands + grip.apply([0,length,0]); vel = grip.inv().apply(np.gradient(tips,axis=0))
    transverse = np.hypot(vel[:,0],vel[:,2]); active = transverse > max(.006, transverse.max()*.15)
    if active.sum()<2: return grip
    angles = np.unwrap(2*np.arctan2(-vel[active,2],vel[active,0]))*.5
    angles -= np.round(angles[0]/np.pi)*np.pi
    roll = np.interp(np.arange(len(hands)),np.where(active)[0],angles)
    return grip * Rot.from_euler('Y',roll)


def retarget(src, name, shield, action, sword=True):
    duration, world = src.frames(name); _, rest = src.frames(); rotations = []
    n = len(world['hips'][1]); phase = np.linspace(0, 1, n); hip = (world['hips'][1] - rest['hips'][1]) * .68
    for i, bone in enumerate(BONES[:-1]):
        r, _ = world[bone]; r = r * rest[bone][0].inv(); typ, _, side = bone.partition('.')
        if typ in AIM:
            r = r * aim_down(rest[AIM[typ]+'.'+side][1] - rest[bone][1])
        if sword and i in (5,6) and action in ('idle','walk'):
            # A sword guard, not an empty hand hanging below the hips.
            guard = rotations[1] * Rot.from_euler('XYZ', [-.42, -.08, -.23])
            if i == 6: guard = guard * Rot.from_euler('X', -.85)
            r = mix(guard, r, .42)
        if shield and bone in ('upperarm.l','lowerarm.l'):
            # Keep the board in front of the fist instead of copying an empty off hand.
            guard = rotations[1] * Rot.from_euler('XYZ', [-.52, .02, .31]);
            if bone == 'lowerarm.l': guard = guard * Rot.from_euler('X', -1.18)
            r = mix(guard, r, .24 if action != 'hit' else .34)
        rotations.append(r)
    # handslot.r is animated in its own axes. The source's +Y points forward in
    # neutral. Align our sword's +Y with the guard and its cutting edge (+X)
    # with the stroke, not with the normal to the broad face.
    slot = world['handslot.r'][0]; guard = Rot.from_euler('XYZ', [.23, np.pi/2, .13])
    if action == 'attack':
        mount = getattr(src, 'attack_grip', Rot.identity())
        raw = cutting_grip(slot, world['handslot.r'][1], mount, round((n-1)*src.contacts[name]))
        # The swing follows the authored wrist; ease into/out of upright guard.
        weight = np.minimum(1, np.minimum(phase/.18, (1-phase)/.28))
        blade = mix(guard, raw, weight)
    else:
        blade = mix(guard, slot * src.grip_basis, .18)
    rotations.append(blade)
    return duration, world, rest, rotations, hip


def pack_pose(rotations, parents, hip):
    quats = []; n = len(hip)
    for i,r in enumerate(rotations):
        q = (rotations[parents[i]].inv()*r if parents[i]>=0 else r).as_quat()
        for k in range(1,n):
            if np.dot(q[k-1],q[k]) < 0: q[k] *= -1
        quats.append(q)
    rows = np.column_stack([hip,*quats]); assert np.abs(rows).max() <= 1.000001
    data = np.round(rows*32767).astype('<i2'); return base64.b64encode(data.tobytes()).decode()
