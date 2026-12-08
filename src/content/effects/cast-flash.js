registerEffect({
  id: 'cast-flash', name: '施法放电闪光', kind: 'release',
  play(p) {
    lightFlash(p.x,p.y,p.z,0x9fd0ff,230,.16,9);
  },
});
