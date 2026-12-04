# 界碑镇 · Stonebound (Cinderwatch) — 项目协作约定

项目还在探索玩法与引擎。**只有下节是当前构建与运行所依赖的契约**；后文是开发入口、默认做法和验证建议，不是对未来架构的要求。实验可以替换现有实现；如果连契约也变了，请在同一改动中更新受影响的调用方、文档和验证方式。

## 当前契约：构建与启动

- 不手改 `index.html` 和 `tools/benchmark/play.html`。两者都是随仓库交付的生成物：前者给玩家，后者供测试人员直接双击。修改源文件，提交前从仓库根目录按影响范围重建：

  | 改了什么 | 重建什么 |
  | --- | --- |
  | 两页共用的输入（`src/`、内嵌字体、Three.js 或共享打包逻辑） | 运行下面两条命令 |
  | 只改压测页的输入（例如 `map.js`、`fixture.js`、`panel.html`） | 只运行第二条 |
  | 只改 Markdown、离线检查或结果 JSON | 不需要重建页面 |

  ```bash
  python -B tools/build.py
  python -B tools/benchmark/run.py --build-only tools/benchmark/play.html
  ```

- [打包脚本](tools/build.py)目前把游戏 JS 拼入同一个 IIFE。顺序是 `engine/`（除 `90-main.js`）→ `kits/` → `content/` 下的 `props/`、`biomes/`、`towers/`、`monsters/` → `stages/` → `90-main.js`；每组按文件名排序。[压测构建](tools/benchmark/run.py)在启动入口之前插入测试脚本。新增文件时，注意**顶层执行**所依赖的定义是否已加载；塔的注册顺序也影响菜单和数字快捷键。
- 内容脚本加载时可以注册定义，但此时 `R.scene` 和 `MAT.inst` 还没就绪。专属 `PartBatch` 等渲染资源留到 `initKit()` 或其他渲染器就绪后的路径创建，不在内容文件顶层实例化。原因见[启动顺序](src/engine/90-main.js)和[实例批次构造](src/kits/10-rig-base.js)。

## 默认做法：从哪里改

| 任务 | 入口与注意点 |
| --- | --- |
| 怪物、塔与生态 | 定义放在 `src/content/` 的对应目录，通过[注册中心](src/engine/25-registry.js)接入。实体专属行为优先留在定义旁，可复用的机制优先组合 [TRAIT](src/kits/30-traits.js)。原型不必先抽象；删除或改名 ID 时检查波次、生态、召唤和压测夹具的引用。 |
| 怪物模型与刷怪 | `eye` 是发光颜色 `[r,g,b]`，`eyePos` 是头部局部偏移与大小 `[x,y,z,size]`，无眼睛可填 `null`。普通波次从 `roster` 取候选；模型、召唤与波次配置示例见[死灵法师](src/content/monsters/necro.js)。 |
| 防御塔 | 从[箭塔](src/content/towers/01-archer.js)看等级数据、图标、`blueprint` 挂点和攻击钩子；通用索敌及弹道在 [60-towers-core.js](src/engine/60-towers-core.js)。 |
| 地图与故事 | [手工首图](src/stages/01-stonebound-forest.js)示范 `registerStage({ id, name, story, map })`、多边形边界、湖海、入口和路网。手工地图编译与随机布局在 [30-layout.js](src/engine/30-layout.js)，地形建造在 [31-terrain.js](src/engine/31-terrain.js)。 |
| 剧情触发 | `onWaveStart(dir, globalWave, waveInStage)` 的第二个参数是全局波次；要在**每关第三波**触发，用 `waveInStage === 3`。故事内部可 `await dir.say(...)`、`await dir.wait(...)` 串联演出；[导演](src/engine/65-director.js)派发事件不等待故事返回的 Promise，战斗不会因此暂停。 |

## 当前性能策略与验证方法

分块大小、建图预算、灯光名额和同屏人数是**可调参数**。按改动选择检查，不要求每次跑全套：

- **地形与路网**：改分块后检查首图、20 倍图和镜像随机图的边界、跨格物件，再对比局部与全景镜头。`python -B tools/benchmark/run.py --chunk-check` 可验证分块；只改道路焊接可先运行 `node tools/benchmark/road-weld-check.js` 核对匹配点与高度。
- **建图与切图**：`fogBuild` 当前约用 5 ms 推进建图，计时在生成器交还控制后检查，不是单次切片或整帧的上限。新增重循环时优先减少重复计算，再考虑增加让出点。比较同图同种子的总耗时和最长切片，并走一次真实换图：满雾时通常跳过场景，但预热帧可强制提交，注意揭雾首帧是否卡顿或闪变。
- **同屏战斗**：调整实例批次、裁剪、灯光或单位索引时，用同硬件、同视口、同人数和倍速对照帧时间 P95/P99 和慢帧数。若目标是只提速、不改模拟，同时核对伤亡、漏怪等结果。场景、依赖与指标口径见[压测说明](tools/benchmark/README.md)。
- **启动与交互**：改共享入口后确认正式页能开战，压测页能进入“已就绪”。手工复现可用 `#map=<id>` 或 `#map=random&seed=4` 固定场景；`#manual=1` 便于用 `window.__cw.tick(dt, render)` 手动步进。
