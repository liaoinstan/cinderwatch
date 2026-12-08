// Immediate chain: query the existing monster grid only on discharge, never a global scan.
// maxTargets includes the first hit. A tower (if present) retains damage/kill credit.
function castChainLightning(x, y, z, first, damage, maxTargets, chain, tower = null, slow = 0, slowTime = 0) {
  const hit = [], radius = chain.jumpRange, visual = EFFECTS[chain.effect];
  let from = [x, y, z], cur = first;
  for (let i = 0; i < maxTargets && cur; i++) {
    const cx = cur.x, cz = cur.z, to = [cx, cur.y + cur.hitH, cz];
    hit.push(cur);
    visual?.play(from, to, i);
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
  const origin = heroSpellOrigin(h), {x,y,z} = origin;
  castChainLightning(x, y, z, target, h.dmg, spell.maxTargets, spell);
  if (spell.releaseEffect) EFFECTS[spell.releaseEffect].play(origin, target);
  sfx('zap', x, z, .8, .25);
}
