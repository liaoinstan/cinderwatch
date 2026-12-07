// Additive bonuses in the same units as combatStats. Each copy has one owner.
const FIELD_EQUIPMENT = {
  token: {name:['守夜徽章','Watch badge'], slot:'charm', stats:{slowResist:.03}},
  mail: {name:['铆钉重甲','Riveted mail'], slot:'armor', armor:'heavy', stats:{physicalResist:.22,maxHp:25}},
  coat: {name:['斥候皮甲','Scout leathers'], slot:'armor', armor:'light', stats:{physicalResist:.12,moveSpeed:.25}},
  mantle: {name:['织符法袍','Runewoven mantle'], slot:'armor', armor:'cloth', stats:{magicResist:.2,castSpeed:.18}},
  clasp: {name:['赤铜战扣','Copper war clasp'], slot:'charm', stats:{attackPower:6}},
  seal: {name:['守备印戒','Garrison seal'], slot:'charm', stats:{maxHp:32,physicalResist:.06}},
};
const FIELD_PACK = ['mail','coat','mantle','clasp','seal'];
