"""Match a Stonebound checkpoint to *local* Windows Chrome/Edge minidump metadata.
Standard library only. Never load stack/heap streams, invoke a debugger or send a file.
"""
import argparse
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import struct


class Dump:
    def __init__(self, f):
        self.f = f
        sig, _, count, off, _, self.timestamp = self.unpack('<4s5I', 0)
        if sig != b'MDMP' or count > 1024:
            raise ValueError('not a supported minidump')
        self.streams = {}
        for i in range(count):
            kind, size, pos = self.unpack('<III', off + 12*i)
            self.streams[kind] = (pos, size)

    def unpack(self, fmt, offset):
        self.f.seek(offset)
        return struct.unpack(fmt, self.f.read(struct.calcsize(fmt)))

    def integer(self, off):
        return self.unpack('<I', off)[0]

    def string(self, off, enc='utf-8', limit=256):
        size = self.integer(off)
        if size > limit: return ''
        data = self.f.read(size)
        if len(data) != size: raise ValueError('truncated string')
        return data.decode(enc, errors='replace')

    def process_type(self):
        # Crashpad simple dictionaries + module string annotations. Only read the
        # value for 'ptype'; never dump URLs, keys/values, process args or memory.
        pos, size = self.streams.get(0x43500001, (0, 0))
        if size < 52 or self.integer(pos) != 1: return None
        def entries(base, stride):
            return (base+4+i*stride for i in range(min(self.integer(base), 512))) if base else ()
        def lookup(base, typed=False):
            for p in entries(base, 12 if typed else 8):
                if self.string(self.integer(p), limit=16) != 'ptype': continue
                if typed and self.unpack('<H',p+4)[0] != 1: continue
                value = self.string(self.integer(p+(8 if typed else 4)), limit=32)
                if value in ('renderer','gpu-process','browser','utility'): return value
        result = lookup(self.integer(pos+40))
        if result: return result
        for link in entries(self.integer(pos+48), 12):
            _, length, mod = self.unpack('<III',link)
            if length >= 20: result = lookup(self.integer(mod+16))
            if not result and length >= 28: result = lookup(self.integer(mod+24),True)
            if result: return result

    def signature(self):
        exc, size = self.streams.get(6,(0,0))
        result = {'process':self.process_type(), 'module':None}
        if size < 168: return result
        code = self.integer(exc+8); pc, = self.unpack('<Q',exc+24)
        result['code'] = f'0x{code:08X}'
        if code == 0xC0000005 and self.integer(exc+32) >= 2:
            result['operation'] = {0:'read',1:'write',8:'execute'}.get(self.unpack('<Q',exc+40)[0], 'unknown')
        pos,size = self.streams.get(4,(0,0))
        if size >= 4:
            for i in range(min(self.integer(pos),(size-4)//108,4096)):
                m = pos+4+i*108; base,length = self.unpack('<QI',m)
                if base <= pc < base+length:
                    ms,ls = self.unpack('<II',m+32)
                    result.update(module=self.string(self.integer(m+20),'utf-16-le',2048).replace('\\','/').split('/')[-1],
                                  rva=hex(pc-base), version=f'{ms>>16}.{ms&65535}.{ls>>16}.{ls&65535}')
                    break
        return result


def match(report, which, files, explicit=False, event=None):
    run=report.get(which)
    if not run: raise ValueError(f'no {which} run in this report')
    last=run.get('wallMs',run['started']+run['atMs'])/1000
    # Dumps have second precision; leave slack for old checkpoints with different time origins.
    lower,upper=last-2,min(last+120,report['current']['started']/1000+2)
    out={'session':run['session'],'build':run['build'],'lastCheckpointUTC':datetime.fromtimestamp(last,timezone.utc).isoformat(),
         'status':run['status'],'candidates':[]}
    anchor, delta_key=last,'secondsAfterCheckpoint'
    if event:
        found=next((row for row in reversed(run['events']) if row[1]==event),None)
        if found is None: raise ValueError(f'no {event} event in {which} event ring')
        anchor=last+(found[0]-run['atMs'])/1000
        lower,upper=anchor-5,anchor+5
        delta_key='secondsFromEvent'
        out.update(event=event,eventUTC=datetime.fromtimestamp(anchor,timezone.utc).isoformat())
    elif which=='current':
        raise ValueError('current is the exporting run: use --event context-lost to select an interruption')
    for file in files:
        try:
            if not explicit and not lower-3 <= file.stat().st_mtime <= upper+30: continue
            with file.open('rb') as f:
                dump=Dump(f); inside=lower <= dump.timestamp <= upper
                if explicit or inside:
                    out['candidates'].append({'file':file.name,delta_key:round(dump.timestamp-anchor,1),
                                              'inTimeWindow':inside, **dump.signature()})
        except (OSError,ValueError,struct.error) as exc:
            if explicit: raise
            out.setdefault('unreadable',[]).append({'file':file.name,'error':type(exc).__name__})
    return out


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('report',type=Path)
    p.add_argument('--record',choices=['current','previous','retained'],default='previous')
    p.add_argument('--event',choices=['context-lost'],help='match the newest main-canvas loss in the selected event ring, not the end of the run')
    p.add_argument('--dump',type=Path,help='use a specific .dmp, including a copied file')
    args=p.parse_args()
    try:
        report=json.loads(args.report.read_text(encoding='utf8'))
        if args.dump: files=[args.dump]
        else:
            if 'LOCALAPPDATA' not in os.environ: p.error('use --dump outside Windows')
            local=Path(os.environ['LOCALAPPDATA']);files=[]
            for browser in ['Google/Chrome','Microsoft/Edge']:
                for folder in ['reports','pending','completed']:
                    files.extend((local/browser/'User Data/Crashpad'/folder).glob('*.dmp'))
        event='main-canvas.'+args.event if args.event else None
        print(json.dumps(match(report,args.record,files,args.dump is not None,event),indent=2))
    except (OSError,ValueError,struct.error,KeyError,TypeError) as exc: p.exit(1,f'Could not read report or dump: {exc}\n')


if __name__=='__main__': main()
