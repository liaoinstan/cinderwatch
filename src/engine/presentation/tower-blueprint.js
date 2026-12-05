// 防御塔模型蓝图；不需要战场状态、索敌或弹道。
function towerBrazier(S, x, y, z, bs) {
  const iron = COL.iron;
  for (let k = 0; k < 3; k++) { const a = k * TAU / 3 + .5; S.seg([x + Math.cos(a) * bs * .42, y, z + Math.sin(a) * bs * .42], [x + Math.cos(a) * bs * .2, y + bs * .5, z + Math.sin(a) * bs * .2], .028, .028, iron, { l: L_METAL, n: 4 }); }
  S.cyl(bs * .3, bs * .22, x, y + bs * .56, z, iron, { n: 8, l: L_METAL, rt: 1.5, rough: .6 });
  S.cyl(bs * .4, .04, x, y + bs * .68, z, COL.ember, { n: 8, emis: .55, jit: 0 });
}

function buildTowerBlueprint(def, lvl) {
  const pieces = [], mounts = {};
  const piece = (id, order, fn) => {
    const S = new Soup(); fn(S); if (!S.verts) return;
    let minY = 1e9; for (let i = 1; i < S.P.length; i += 3) minY = Math.min(minY, S.P[i]);
    for (let i = 1; i < S.P.length; i += 3) S.P[i] -= minY;
    pieces.push({ id, order, y: minY, soup: S });
  };
  if (def && typeof def.blueprint === 'function') def.blueprint(lvl, piece, mounts);
  pieces.sort((a, b) => a.order - b.order);
  return { pieces, mounts };
}
