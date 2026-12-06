// Immediate chain: query the existing monster grid only on discharge, never a global scan.
// maxTargets includes the first hit. A tower (if present) retains damage/kill credit.
function castChainLightning(x, y, z, first, damage, maxTargets, chain, tower = null, slow = 0, slowTime = 0) {
  const hit = [], radius = chain.jumpRange;
  let from = [x, y, z], cur = first;
  for (let i = 0; i < maxTargets && cur; i++) {
    const cx = cur.x, cz = cur.z, to = [cx, cur.y + cur.hitH, cz];
    hit.push(cur);
    fxBolt(from, to, .26 - i * .015, [.5, .78, 1.6], .1 - i * .008);
    fxSparks(cx, to[1], cz, 5, 3.5, 1.2, 2, 4, { grav: 3, size: .06 });
    fxTimed(2, cx, to[1], cz, 1.6, 1.6, .5, .9, 2, .7, .16);
    if (slow) applyUnitSlow(cur, slow, slowTime);
    hitMonster(cur, damage, 'bolt', 0, 0, tower,'magic');
    if (i + 1 === maxTargets) break;
    cur = null; let best = radius * radius;
    forNearMons(cx, cz, radius, m => {
      if (m.dead || m.hp <= 0 || !m.vis || hit.includes(m)) return;
      const d = dist2(cx, cz, m.x, m.z);
      if (d < best) { best = d; cur = m; }
    });
    from = to; damage *= chain.falloff;
  }
}

// The content supplies a baked release socket in actor space, not a reference to the
// last drawn hand. Hits, including off-screen hits, are independent of rendering.
function fireHeroChain(h, target, spell) {
  const {x,y,z} = heroSpellOrigin(h);
  castChainLightning(x, y, z, target, h.dmg, spell.maxTargets, spell);
  lightFlash(x, y, z, 0x9fd0ff, 230, .16, 9);
  sfx('zap', x, z, .8, .25);
}
