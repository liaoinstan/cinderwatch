# 界碑镇 · Stonebound (Cinderwatch) — 项目协作约定

## 置顶：团队分工与实施审批

**复杂任务先报方案并结束本轮，等制作人（用户）在后续消息中明确批准该方案后再实施。** 策划给出推荐方案，主 AI 汇报，任何 AI 都不能代为批准。批准前只读分析、在聊天中提交方案；不改文件、不写原型、不构建，也不提前派发实现任务。初始需求、认可方向、提出修改意见或批准工具命令都不等于批准实施。

| 角色 | 职责与权限 |
| --- | --- |
| 制作人（用户） | 定方向，决定复杂方案是否实施、是否接受性能代价。 |
| 项目负责人兼技术负责人（主 AI） | 判断复杂度，评估性能与架构，调度子智能体，核对授权、集成并统一汇报。 |
| [游戏策划](.codex/agents/game_designer.toml) `game_designer` | 只读分析体验、规则与数值，给出取舍和可验证的验收标准。 |
| [程序员](.codex/agents/developer.toml) `developer` | 在授权范围内改源码、补测试、按需重建和返工，不自行改玩法。 |
| [审查员](.codex/agents/reviewer.toml) `reviewer` | 未参与实现，独立只读审查实际差异，指出缺陷、性能和架构风险。 |
| [测试员](.codex/agents/qa_tester.toml) `qa_tester` | 独立验证玩家操作、边界与回归，报告证据和未测项，不改实现或预期。 |

主 AI 按影响分流，不按改动行数分流。用户只要求讨论、审查或测试时，不转入实施。

- **简单**：明确的文案、外观微调、孤立参数修改，主 AI 直接处理并核验。
- **常规**：按已有规则修复局部缺陷，主 AI 或程序员实现，按风险选测；涉及战斗、架构或性能的改动另派 `reviewer` 独立审查。
- **复杂**：新英雄或新机制、系统性平衡调整、改变小队指挥或关卡规则、跨系统重构、可能明显影响性能等。使用 [game-feature 工作流](.agents/skills/game-feature/SKILL.md)，委派策划，获批后再安排实现、独立审查和测试。拿不准时按复杂处理；中途升级、超出获批范围或出现新的重大风险，立即暂停并重新报批。

只有主 AI 调度，子智能体不递归派工。不能按名选择角色时，将对应角色文件中的职责交给独立子智能体；无法委派时明确说明，仍须遵守审批要求，不把自审称为独立审查。

## 最高优先级的两条开发规则

以下两条适用于所有项目改动，按顺序决策。两者发生冲突时，性能优先，再在满足性能要求的方案中选择最符合架构指导的实现。

1. **性能第一。** 任何改动都要在实施前评估性能，优先选择不降低性能的方案。预计影响很小的改动无需单独的性能审批或压测，但不免除复杂任务的方案审批。预计会造成明显退化，或不能排除较大影响时，实施前必须与开发人员讨论，说明受影响的场景、对比基线、预计退化的数值或范围（例如 FPS 降幅、P95 帧时间增加多少毫秒、加载耗时或内存增加量）及可选方案。允许按经验估算，注明假设和不确定性即可。未经开发人员明确允许，不得以明显的性能退化换取功能或架构调整。
2. **遵循架构设计指导。** 按职责把通用能力放在 `src/engine/`，玩法规则与可复用的行为和特性放在 `src/game/`，兵种、怪物、塔、地图和关卡等具体定义放在 `src/content/`。已有能力优先组合复用，新增内容优先改定义和出场配置，只有缺少通用能力时才改引擎。遇到性能取舍时，保留必要的高频路径优化，并说明涉及的职责边界及原因。详见[架构说明](docs/architecture.md)。

项目仍在探索玩法与引擎。实验可以替换现有实现，并遵循上述两条规则。若构建或运行契约改变，在同一改动中更新受影响的调用方、文档和验证方式。

### 第二条的验收标准：换一个使用者仍然成立

- **共性看行为，不看首个角色的身份。** 全队任一成员或队长接敌就通知随从、撤退时归队，是所有英雄随从的默认规则；双武器的近敌切换按武器配置选择；光环的进出检测和属性还原不属于某位英雄。不要靠英雄 ID、技能名、配色或「是不是骷髅」在主循环分支，也不要为第二位使用者复制第一份行为。
- **专属内容必须可替换或省略。** 召唤池、成员攻击方式、倍率、弹种、颜色、音效和出场动作由内容选择；不配置表现就不应继承首位使用者的效果。按 `HERO_TRAIT` 组合能力；不要要求某个组件配置等于英雄的整个 `passive`。并存的能力不得覆盖彼此的时钟或清理操作；未定义叠加规则的同类能力不要静默叠加。
- **共享机制用第二个使用者验收。** 修改这类机制时，至少用测试目录里的另一份定义验证能独立复用、能与另一种能力共存，而且没有原角色专属表现。英雄示例：`node tools/checks/hero-composition-check.js`。不需要为验收添加正式英雄。保留低频索敌、共享寻路和按需绘制，不预建全体单位的 Buff 容器或全局事件总线。

## 当前契约：构建与启动

- **`tools/` 是可选开发工具目录。** 删除其中任意文件，甚至整个目录，都不得影响正式游戏从源码打包、启动或游玩。正式游戏必需的代码（含打包入口 `src/build.py`）放在 `src/`；构建或运行必需的资源也不能放在 `tools/`。依赖只能从工具指向游戏，不能反过来。删除工具可以影响预览、压测及其自身的验证。
- 不手改根目录 `index.html`、`tools/benchmark/play.html`、`tools/map-preview/index.html`、`tools/effect-preview/index.html`。它们是独立交付的单文件页面；从仓库根目录按实际输入重建，不必先打包正式游戏才能构建工具。

  | 改了什么 | 重建什么 |
  | --- | --- |
  | 地图或模型预览共用的输入（地形、生态、怪物/士兵/塔/道具模型、角色骨架、内嵌字体、Three.js 等） | 所有使用它的页面，通常是下面前三条命令；共享渲染器、骨架、弹药模型或 Three.js 也要重建特效预览 |
  | `src/content/effects/` 或特效批次/注册契约 | 正式页、压测页、地图预览和特效预览（四条命令） |
  | 手工地图 `src/content/maps/` | 正式页、压测页和含内置地图的预览页（三条命令）；开发中直接打开本地地图 JS 预览无需重打 |
  | 关卡规则 `src/content/stages/`、菜单布景 `src/content/showcases/`，或只接入正式游戏的代码 | 正式页和压测页（前两条） |
  | 只换英雄 UI 头像 `src/content/portraits/<士兵ID>.webp`（[离线制作方法](tools/animation/README.md#动态英雄头像)） | 正式页和压测页（前两条）；两个界面复用成品，构建不运行生成工具 |
  | 只改候选人形动作 `src/content/animations/audition/` | 只重建模型预览（第三条）；不分配正式兵种，不增加正式包或压测负担 |
  | 两个特效预览入口共用的 `tools/effect-preview/studio.js`、`samples.js` | 两个预览页（第三、第四条） |
  | 只改压测夹具/面板，或只改某一预览工具的宿主 | 只重建对应工具（第二、第三或第四条） |
  | 只改 Markdown、离线检查或结果 JSON | 不需要重建页面 |

  ```bash
  python -B src/build.py
  python -B tools/benchmark/run.py --build-only tools/benchmark/play.html
  python -B tools/map-preview/build.py
  python -B tools/effect-preview/build.py
  ```

- [打包脚本](src/build.py)把游戏 JS 拼入同一个 IIFE。正式页和压测页还在 Three.js 前独立内嵌极小的故障记录器，以捕获启动/解析错误；两者各自生成构建指纹和内嵌源码行表，详见[运行诊断](docs/diagnostics.md)。共享内核 → 正式战斗模块 → 定义辅助（骨架、武器模型、特性）→ 内容（effects、animations、props、biomes、soldiers、towers、monsters、equipment、maps、stages、showcases、music，各自按文件名排序，effects 先加载零件，再加载 `prod_` 成品）→ 可选压测夹具 → `src/main.js`。新增引擎或玩法模块要列入对应源码清单；在上述内容目录增加定义则自动发现。塔的注册顺序影响菜单和数字快捷键；关卡顺序决定战役顺序。
- 内容脚本加载时可以注册定义，但此时 `R.scene` 和 `MAT.inst` 还没就绪。专属 `PartBatch` 等渲染资源留到 `initKit()` 或其他渲染器就绪后的路径创建，不在内容文件顶层实例化。原因见[启动顺序](src/main.js)和[实例批次构造](src/engine/presentation/rigs.js)。

## 默认做法：从哪里改

先分清通用能力、玩法规则与具体内容，见[架构说明](docs/architecture.md)。

| 任务 | 入口与注意点 |
| --- | --- |
| 怪物、塔与生态 | 定义放在 `src/content/` 的对应目录，通过[注册中心](src/engine/core/registry.js)接入。实体专属行为优先留在定义旁，可复用的机制优先组合 [TRAIT](src/game/traits/monster-traits.js)。原型不必先抽象；删除或改名 ID 时检查波次、生态、召唤和压测夹具的引用。 |
| 怪物模型与刷怪 | `eye` 是发光颜色 `[r,g,b]`，`eyePos` 是头部局部偏移与大小 `[x,y,z,size]`，无眼睛可填 `null`。普通波次从 `roster` 取候选；模型、召唤与波次配置示例见[死灵法师](src/content/monsters/necro.js)。 |
| 士兵模型 | `src/content/soldiers/` 通过 `registerSoldier` 定义兵种外观。[步兵](src/content/soldiers/footman.js)的盾与火把是同一兵种的两种外观；[驻塔弓手](src/content/soldiers/bowman.js)单独定义。战斗绘制、人类倒地／首领致死散架及预览共用同一模型。类人单位统一 14 个身体关节，动作由 `src/content/animations/profiles.js` 配置，单位不直接调某个动作播放器。骨架与武器模型在 `engine/presentation/`。援军从关卡的 `battle.gateSupport.roster` 选择兵种，读定义的 `stats` 与 `attack`；营地按塔等级覆盖驻军属性。英雄的 `basicAttack` 独立配置攻击方式和法术时序。详见[属性与施法契约](docs/architecture.md#统一战斗属性与施法)。 |
| 防御塔 | 从[箭塔](src/content/towers/01-archer.js)看等级数据、图标、`blueprint` 挂点和攻击钩子；通用索敌见[空间索引](src/engine/combat/spatial-index.js)与[塔核心](src/engine/combat/towers.js)，弹道在 [projectiles.js](src/engine/combat/projectiles.js)。 |
| 地图与故事 | [手工首图](src/content/maps/01-stonebound-forest.js)通过 `registerMap` 定义多边形边界、湖海、入口和路网；[首关规则](src/content/stages/01-stonebound-forest.js)通过 `registerStage({ mapId, startGold, battle, story })` 引用地图。手工地图编译与随机布局在 [layout.js](src/engine/world/layout.js)，地形建造在 [terrain.js](src/engine/world/terrain.js)。 |
| 剧情触发 | `onWaveStart(dir, globalWave, waveInStage)` 的第二个参数是全局波次；要在**每关第三波**触发，用 `waveInStage === 3`。故事内部可 `await dir.say(...)`、`await dir.wait(...)` 串联演出；[导演](src/game/rules/director.js)派发事件不等待故事返回的 Promise，战斗不会因此暂停。 |

## 当前性能策略与验证方法

是否需要讨论、审批或测试，按开头的[性能优先规则](#最高优先级的两条开发规则)判断。

分块大小、建图预算、灯光名额和同屏人数是**可调参数**。按改动选择检查，不要求每次跑全套：

- **地形与路网**：改分块后检查首图、20 倍图和镜像随机图的边界、跨格物件，再对比局部与全景镜头。`python -B tools/benchmark/run.py --chunk-check` 可验证分块；只改道路焊接可先运行 `node tools/benchmark/road-weld-check.js` 核对匹配点与高度。
- **建图与切图**：`fogBuild` 当前约用 5 ms 推进建图，计时在生成器交还控制后检查，不是单次切片或整帧的上限。新增重循环时优先减少重复计算，再考虑增加让出点。比较同图同种子的总耗时和最长切片，并走一次真实换图：满雾时通常跳过场景，但预热帧可强制提交，注意揭雾首帧是否卡顿或闪变。
- **同屏战斗**：调整实例批次、裁剪、灯光或单位索引时，用同硬件、同视口、同人数和倍速对照帧时间 P95/P99 和慢帧数。若目标是只提速、不改模拟，同时核对伤亡、漏怪等结果。场景、依赖与指标口径见[压测说明](tools/benchmark/README.md)。
- **启动与交互**：改共享入口后确认正式页能开战，压测页能进入“已就绪”。手工复现可用 `#map=<id>` 或 `#map=random&seed=4` 固定场景；`#manual=1` 便于用 `window.__cw.tick(dt, render)` 手动步进。

- **离线地图、模型与特效预览**：双击[预览页](tools/map-preview/index.html)，从下拉列表选择内置地图（无需授权），也可拖入可信的本地地图 JS，或直接切到「模型预览」，按分类查看模型与动作。「特效预览」可直接选成品或拖入可信特效 JS；切换只需保留选择，不要求保留播放现场。用 `python -B tools/map-preview/check.py --effects-only` 检查同页特效与切换。改共享渲染后，可运行 `python -B tools/map-preview/check.py` 对照自带手工关卡的静态几何、路线、桥和塔位，并检查模型目录、动作及同页切换，见[工具说明](tools/map-preview/README.md)。

## 已知问题与临时规避

- **[GPU-001：Chrome / NVIDIA 战斗画面中断](docs/diagnostics.md#gpu-001)（未根治）。** 2026-12-06 的现场转储确认 Chrome GPU 进程在 NVIDIA 驱动模块内崩溃；具体触发条件未知。修改灯光、阴影或 WebGL 恢复流程时，保留两条路径：正常开局用完整光照；战斗主画布丢失后暂停原局，改用兼容光照试绘，验证通过才继续。也可用 `#safegraphics=1` 从开局启用。不要按英雄做特判，也不要因一次没复现就删除规避；复查线索和撤除条件见事件记录。
