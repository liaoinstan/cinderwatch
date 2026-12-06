// A unit chooses these shared tracks; no mixer, random roll, or clip decoding in draw().
const HUMANOID = (() => {
  const C=BATTLE_CLIPS, classic={pose:legacyHumanoidPose,hit:SHIELD_MOTION.hit};
  const deaths=[C.back,C.impact], guard={...classic,...SHIELD_MOTION,contact:.28,tip:.7,deaths};
  const undead={...classic,shamble:true,idle:UNDEAD_CLIPS.guard,attack:UNDEAD_CLIPS.slash,contact:.28,tip:.67};
  const hero={...guard,hit:C.head,tip:.812,deaths:[C.heroBack,C.heroImpact]};
  return {classic,guard,hero,ranger:{...hero,shot:C.bow},veteran:{...hero,bowStance:{...hero,shot:C.bow}},staffHero:{...classic,hit:C.head,deaths:hero.deaths,...STORM_MOTION},
    bowman:{...classic,idle:SHIELD_MOTION.idle,walk:SHIELD_MOTION.walk,shot:C.bow,deaths},
    bone:{...undead,walk:C.front,walks:[C.front,C.left,C.right]},knight:{...undead,walk:UNDEAD_CLIPS.march},
    mummy:{...classic,shamble:true,idle:UNDEAD_CLIPS.reach,walk:UNDEAD_CLIPS.drag,attack:UNDEAD_CLIPS.strike,contact:7/24},
    heavy:{...classic,heavy:true},great:{...classic,idle:C.greatIdle,walk:C.greatWalk,attack:C.greatCut,contact:.47,tip:1.14},
    king:{...undead,walk:UNDEAD_CLIPS.march},claw:{...classic,idle:C.hunch,walk:C.run,attack:C.claw,contact:.46},
    caster:{...classic,staff:true,spell:C.spell,tip:1.06}};
})();
