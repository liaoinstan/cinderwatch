// Native cursors: rasterize once, not at the HUD frame rate. Hotspots are CSS pixels.
function installGameCursors() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 32;
  const c = canvas.getContext('2d');
  if (!c) return;
  function cursor(name, x, y, rows, fallback = name) {
    c.clearRect(0, 0, 32, 32);
    for (let j = 0; j < rows.length; j++) for (let i = 0; i < rows[j].length; i++) {
      const color = PX.palette[rows[j][i]];
      if (!color) continue;
      c.fillStyle = color;
      c.fillRect(i * 2, j * 2, 2, 2);
    }
    document.documentElement.style.setProperty('--cursor-' + name, `url(${canvas.toDataURL()}) ${x} ${y}, ${fallback}`);
  }
  // Ivory arrowhead, brass socket and a jade inset.
  cursor('default', 2, 2, [
    'oo..............',
    'oYoo............',
    'oYBYoo..........',
    '.oYBBYoo........',
    '.oYBBSBYoo......',
    '..oYBSSBBYoo....',
    '..oYBSssSBBYoo..',
    '...oYBSkkssbbgo.',
    '...oYBSkGooooo..',
    '....oYBSooYGo...',
    '....oYBSooGMMo..',
    '.....oYbo.oMmgo.',
    '.....oYbo..ogo..',
    '......ogo...o...',
    '.......o........',
  ]);
  cursor('pointer', 11, 2, [
    '....ooo.........',
    '...oYBBo........',
    '...oBBSo........',
    '...oBBSo........',
    '...oYGGooo......',
    '...oBBSoBBooo...',
    '.oooBBSoBSoBBo..',
    'oYBoBBSoBSoBSoo.',
    'oBBsBBBSBSBSBSo.',
    '.oBSBBBBBBSSSso.',
    '..oSBBBBBSSSso..',
    '...oSSSSSSsso...',
    '....oooooooo....',
    '....oYGGMMGo....',
    '....oGGGmmgo....',
    '....oooooooo....',
  ]);
  // Ember-edged blade. The tip, not the guard, marks the selected enemy.
  cursor('attack', 2, 2, [
    'oooo............',
    'oYYRoo..........',
    'oYBBRro.........',
    'oRBSBRro........',
    '.orBSBRro.......',
    '..orBSBRro..oo..',
    '...orBSBRrooGo..',
    '....orBSBroYGo..',
    '.....orBSoYgo...',
    '......oroYgo....',
    '.......oYGroo...',
    '......oYgorrro..',
    '.....oGgo.ordoo.',
    '.....ooo...ooYGo',
    '............oGgo',
    '.............oo.',
  ], 'crosshair');
  cursor('grabbing', 15, 15, [
    '................',
    '................',
    '.....oooo.......',
    '...ooYBoYBooo...',
    '..oYBoBBoBBoYBo.',
    '..oBSoBSoBSoBSo.',
    '.oooooSSoSSoSso.',
    'oYBBBBoooooooo..',
    'oBBBssSBBBBSSo..',
    '.oSSBBBBBBSSso..',
    '..oSBBBBSSSso...',
    '...oSSSSSsso....',
    '....oooooooo....',
    '....oYGGMMGo....',
    '....oGGGmmgo....',
    '....oooooooo....',
  ]);
  cursor('crosshair', 15, 15, [
    '......ooo......',
    '......oYo......',
    '......oGo......',
    '...oo.ogo.oo...',
    '...o...o...o...',
    '...............',
    'oooo..ooo..oooo',
    'oYGgo.oMo.ogGYo',
    'oooo..ooo..oooo',
    '...............',
    '...o...o...o...',
    '...oo.ogo.oo...',
    '......oGo......',
    '......oYo......',
    '......ooo......',
  ]);
}
