registerEffect({
  id: 'impact-flash', name: '双端放电闪光', kind: 'release',
  play(p, target) {
    lightFlash(target.x,target.y+1.2,target.z,0x9fd0ff,520,.22,16);
    lightFlash(p.x,p.y,p.z,0x9fd0ff,300,.18,12);
    FX.shake = Math.min(1, FX.shake+.08);
  },
});
