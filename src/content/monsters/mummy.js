registerMonster({
  id: 'mummy', motion: HUMANOID.mummy, name: 'Mummy',
  i18n: { zh: { name: '木乃伊', tip: '倒下时会爆出一群圣甲虫。' }, en: { name: 'Mummy', tip: 'Bursts into scarabs when it falls.' } },
  roster: [15, 1, 2, .9, 7, .9],
  growth: {maxHp:.10, attackPower:.07, regenFlat:.07},
  baseKillXp: 30,
  stats: { maxHp:135, attackPower:12, moveSpeed:.9, magicResist:.12 },
  rad: .3, mass: 2, bounty: 14, lives: 1, hitH: .8, top: 1.55, atkT: 1.1,
  eye: [.6, 3.0, 2.6], eyePos: SKEL_EYE, scale: 1.1, death: 'bones', tint: [1.08, .95, .72],
  traits: [TRAIT.splitOnDeath('scarab', 3)],
  model(m, rig = rigHumanoid) { m.wraps = true; return rig(KIT.skel, SPEC.skel, m); },
});
