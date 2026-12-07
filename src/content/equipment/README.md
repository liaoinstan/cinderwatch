# 小队装备

`field-kit.js` 定义测试装备、预置背包和基础饰物。每件实例有一名穿戴者或处于共享背包。

- `slot` 为 `armor` 或 `charm`。护甲通过 `armor` 指定 `heavy`、`light` 或 `cloth`，兵种用 `armorTraining` 声明精通。
- `stats` 为战斗属性的加法增量。抗性以 0–1 为单位并封顶为 1。换装时合并属性，随后应用友军光环。角色模型沿用默认装具。

接入方式见[架构说明](../../../docs/architecture.md#城镇招募与装备)。
