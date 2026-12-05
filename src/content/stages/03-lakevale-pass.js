registerStage({
  mapId: 'lakevale_pass',
  startGold: 560,
  story: {
    onStart(dir) { dir.focusCam(-64, 85, { dur: 4, zoom: .72 }); },
  },
});
