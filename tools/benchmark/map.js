// Opt-in benchmark build only. Keep the authored layout/topology, scale coordinates
// but NOT mesh sizes, road widths, HP, range, terrain sampling, or fog apron.
{
  const m = JSON.parse(JSON.stringify(CUSTOM_MAP_BY_ID.stonebound_forest));
  const k = Math.sqrt(20), coord = x => Math.sign(x) * (Math.min(36, Math.abs(x)) * k + Math.max(0, Math.abs(x) - 36));
  const pts = a => a.map(p => p.map(coord));
  m.id = 'bench20'; m.name = { en: 'Mirrorlake 20x baseline', zh: '镜月湖 · 二十倍面积压测' };
  m.bh *= k; m.playablePolygon = pts(m.playablePolygon); m.stream = pts(m.stream); m.pads = pts(m.pads);
  for (const r of m.roads) r.pts = pts(r.pts);
  for (const s of m.seas) s.polygon = pts(s.polygon);
  for (const group of [m.entrances, m.gates, m.props, m.ponds, m.outskirts.landmarks])
    for (const p of group) { p.x = coord(p.x); p.z = coord(p.z); }
  registerMap(m);
}
