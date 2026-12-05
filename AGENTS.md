# 界碑镇 · Stonebound (Cinderwatch) — 项目协作约定

项目还在探索玩法与引擎。**只有下节是当前构建与运行所依赖的契约**；后文是开发入口、默认做法和验证建议，不是对未来架构的要求。实验可以替换现有实现；如果连契约也变了，请在同一改动中更新受影响的调用方、文档和验证方式。

## 当前契约：构建与启动

- **`tools/` 是可选开发工具目录。** 删除其中任意文件，甚至整个目录，都不得影响正式游戏从源码打包、启动或游玩。正式游戏必需的代码（含打包入口 `src/build.py`）放在 `src/`；构建或运行必需的资源也不能放在 `tools/`。依赖只能从工具指向游戏，不能反过来。删除工具可以影响预览、压测及其自身的验证。
- 不手改根目录 `index.html`、`tools/benchmark/play.html`、`tools/map-preview/index.html`。它们是独立交付的单文件页面；从仓库根目录按实际输入重建，不必先打包正式游戏才能构建工具。

  | 改了什么 | 重建什么 |
  | --- | --- |
  | 地图或模型预览共用的输入（地形、生态、怪物/士兵/塔/道具模型、角色骨架、内嵌字体、Three.js 等） | 所有使用它的页面，通常是下面三条命令 |
  | 手工关卡 `src/stages/*.js`，或只接入正式战斗的代码 | 正式页和压测页（前两条）；预览器运行时读取关卡，无需重打 |
  | 只改压测夹具/面板，或只改预览工具 | 只重建对应工具（第二条或第三条） |
  | 只改 Markdown、离线检查或结果 JSON | 不需要重建页面 |

  ```bash
  python -B src/build.py
  python -B tools/benchmark/run.py --build-only tools/benchmark/play.html
  python -B tools/map-preview/build.py
  ```

- [打包脚本](src/build.py)目前把游戏 JS 拼入同一个 IIFE。顺序是 `engine/`（除 `90-main.js`）→ `kits/` → `content/` 下的 `props/`、`biomes/`、`soldiers/`、`towers/`、`monsters/` → `stages/` → `90-main.js`；每组按文件名排序。[压测构建](tools/benchmark/run.py)在启动入口之前插入测试脚本。新增文件时，注意**顶层执行**所依赖的定义是否已加载；塔的注册顺序也影响菜单和数字快捷键。
- 内容脚本加载时可以注册定义，但此时 `R.scene` 和 `MAT.inst` 还没就绪。专属 `PartBatch` 等渲染资源留到 `initKit()` 或其他渲染器就绪后的路径创建，不在内容文件顶层实例化。原因见[启动顺序](src/engine/90-main.js)和[实例批次构造](src/kits/10-rig-base.js)。

## 默认做法：从哪里改

| 任务 | 入口与注意点 |
| --- | --- |
| 怪物、塔与生态 | 定义放在 `src/content/` 的对应目录，通过[注册中心](src/engine/25-registry.js)接入。实体专属行为优先留在定义旁，可复用的机制优先组合 [TRAIT](src/kits/30-traits.js)。原型不必先抽象；删除或改名 ID 时检查波次、生态、召唤和压测夹具的引用。 |
| 怪物模型与刷怪 | `eye` 是发光颜色 `[r,g,b]`，`eyePos` 是头部局部偏移与大小 `[x,y,z,size]`，无眼睛可填 `null`。普通波次从 `roster` 取候选；模型、召唤与波次配置示例见[死灵法师](src/content/monsters/necro.js)。 |
| 士兵模型 | `src/content/soldiers/` 通过 `registerSoldier` 定义兵种外观。[步兵](src/content/soldiers/footman.js)的盾与火把是同一兵种的两种外观；[驻塔弓手](src/content/soldiers/bowman.js)单独定义。战斗绘制、步兵死亡碎裂和预览共用 `model(e)`。骨架和装备仍在 `kits/`；出兵、索敌、射击留在战斗或塔代码。 |
| 防御塔 | 从[箭塔](src/content/towers/01-archer.js)看等级数据、图标、`blueprint` 挂点和攻击钩子；通用索敌及弹道在 [60-towers-core.js](src/engine/60-towers-core.js)。 |
| 地图与故事 | [手工首图](src/stages/01-stonebound-forest.js)示范 `registerStage({ id, name, story, map })`、多边形边界、湖海、入口和路网。手工地图编译与随机布局在 [30-layout.js](src/engine/30-layout.js)，地形建造在 [31-terrain.js](src/engine/31-terrain.js)。 |
| 剧情触发 | `onWaveStart(dir, globalWave, waveInStage)` 的第二个参数是全局波次；要在**每关第三波**触发，用 `waveInStage === 3`。故事内部可 `await dir.say(...)`、`await dir.wait(...)` 串联演出；[导演](src/engine/65-director.js)派发事件不等待故事返回的 Promise，战斗不会因此暂停。 |

## 当前性能策略与验证方法

**性能准入规则**：任何改动都要在实施前评估性能影响，优先选择不降低性能的方案。预计影响很小的改动可以直接实施，无需单独审批或压测。预计会造成明显性能退化、或不能排除较大影响时，必须先和开发人员讨论；说明受影响的场景与对比基线、预计退化的数值或范围（如 FPS 下降百分比、P95 帧时间增加多少毫秒、加载耗时或内存增加量）以及可选方案。数值可以按经验估算，注明假设和不确定性，不要求每个需求都实测。未经开发人员明确允许，不得以明显的性能退化换取功能。

分块大小、建图预算、灯光名额和同屏人数是**可调参数**。按改动选择检查，不要求每次跑全套：

- **地形与路网**：改分块后检查首图、20 倍图和镜像随机图的边界、跨格物件，再对比局部与全景镜头。`python -B tools/benchmark/run.py --chunk-check` 可验证分块；只改道路焊接可先运行 `node tools/benchmark/road-weld-check.js` 核对匹配点与高度。
- **建图与切图**：`fogBuild` 当前约用 5 ms 推进建图，计时在生成器交还控制后检查，不是单次切片或整帧的上限。新增重循环时优先减少重复计算，再考虑增加让出点。比较同图同种子的总耗时和最长切片，并走一次真实换图：满雾时通常跳过场景，但预热帧可强制提交，注意揭雾首帧是否卡顿或闪变。
- **同屏战斗**：调整实例批次、裁剪、灯光或单位索引时，用同硬件、同视口、同人数和倍速对照帧时间 P95/P99 和慢帧数。若目标是只提速、不改模拟，同时核对伤亡、漏怪等结果。场景、依赖与指标口径见[压测说明](tools/benchmark/README.md)。
- **启动与交互**：改共享入口后确认正式页能开战，压测页能进入“已就绪”。手工复现可用 `#map=<id>` 或 `#map=random&seed=4` 固定场景；`#manual=1` 便于用 `window.__cw.tick(dt, render)` 手动步进。

- **离线地图与模型预览**：双击[预览页](tools/map-preview/index.html)，选择或拖入一份可信的关卡 JS，或直接切到「模型预览」，按分类查看模型与动作。改共享渲染后，可运行 `python -B tools/map-preview/check.py` 对照自带手工关卡的静态几何、路线、桥和塔位，并检查模型目录、动作及同页切换，见[工具说明](tools/map-preview/README.md)。
