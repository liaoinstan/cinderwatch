registerProductEffect({
  id: 'spire-chain', name: '水晶塔 · 蓄能连锁闪电', kind: 'chain',
  charge: effectPartPlayer('charge-static', 'field'),
  segment: effectPartPlayer('chain-lightning', 'arc'),
  play: effectPartPlayer('impact-flash', 'release'),
});
