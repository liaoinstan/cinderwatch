# 界碑镇 · Stonebound (Cinderwatch)

一款 **100% 纯代码程序化生成**（无任何外部模型、贴图或音频资产文件，打包后仅单个 `index.html`）的 WebGL2 3D 斜俯视角暗黑微缩风塔防游戏。

玩家（或默认接管的 AI 指挥官）在昼夜与风雪迷雾中筑起火光摇曳的防线，守卫界碑镇城门与古老烽火台，抵御从悬崖魔窟与浓雾古道涌出的魔物大军。

直接用浏览器打开 [游戏页面](index.html)，无需本地服务器。也可以先看一段[实机录像](media/gameplay-20s.mp4)。

![A bone giant falls apart between the towers](media/screenshot.jpg)

## 核心特性

- **大地图与海域地貌**：支持不规则可游玩区域（`playablePolygon`）、延伸入浓雾的辽阔湖海与拍岸浪花（`seas`）、低模远景群山（`outskirts`）以及平滑的高空云海转场。
- **多出入口与交叉/分叉路网**：手工关卡支持多个魔物入口（实体山洞 `cave` 与浓雾现身古道 `fog`）、多座防守城门、中央十字路口、Y 字分叉支路与自动架设的多座溪流石拱桥。
- **4 类 3 阶防御塔 + 27 种怪物与首领**：箭塔、重炮塔、风暴尖塔、卫兵营地（派驻步兵上路拦截肉搏）；骷髅骑士、分裂史莱姆、自爆工兵、虚化幽灵、死灵法师及六大生态首领。
- **怪物特性与剧情演出**：怪物可组合分裂、召唤等特性；手工关卡可用导演系统编排运镜与对话。
- **大地图与多人同屏测试**：地形分块绘制，角色部件批量渲染。可在[压测页](tools/benchmark/play.html)体验 20 倍面积地图和不同同屏人数；[测试说明](tools/benchmark/README.md)列出了设备、倍速和帧时间，方便对照。

## 目录结构与构建说明

开发入口、构建契约与验证方法统一见 [AGENTS.md](AGENTS.md)。

```text
src/
├── engine/      # 引擎（渲染、后处理云雾、多路网编译、分帧地形、光照粒子、UI、导演系统）
├── kits/        # 通用骨骼批次 PartBatch、武器挂件池、TRAIT 可组合怪物特性库
├── content/     # 实体定义：props/、biomes/(6种)、towers/(4种)、monsters/(27种)
├── stages/      # 手工关卡地图与 story 剧情演出脚本（如 01-stonebound-forest.js）
└── shell.html   # 单文件 HTML 外壳模板
tools/
├── build.py     # 单文件打包脚本（将字体、Three.js 与 src/**/*.js 按序合入 index.html）
└── benchmark/   # 自动化帧率与建图分片压测工具集
```

### 开发工具
正式页和压测页都是生成物；按 [AGENTS.md](AGENTS.md) 的构建表选择命令。截图与输入模拟见 [tools/cdp.js](tools/cdp.js)，逐帧录制见 [tools/record.js](tools/record.js)。

## 操作说明

| 按键 / 操作 | 功能 |
| --- | --- |
| 点击空塔位 / 已建防御塔 | 打开建造菜单 / 升级或出售菜单 |
| `1` ~ `4` | 快捷选择/建造对应防御塔 |
| `U` / 连按两次 `X` | 升级 / 确认出售选中的塔 |
| `Space` / `Enter` | 提前召唤下一波魔物（奖励额外金币） |
| 鼠标拖拽 / `W` `A` `S` `D` / 方向键 | 平移地图视角 |
| 鼠标右键拖拽 / `Q` `E` | 拖拽可旋转和俯仰；`Q`、`E` 水平旋转 |
| 滚轮 / `+` `-` / 双击地面 | 缩放视角 |
| `F` / `0` | 恢复镜头自动跟随战场焦点 |
| `C` / 点击右上角指挥官面板 | 切换玩家手操 / AI 自动指挥 |
| `P` / `Tab` / `M` / `L` | 暂停 / 切换 `1x·2x·3x` 倍速 / 静音 / 打开语言菜单 |
| 点击顶部 `FPS` 面板 / `F3` / `` ` `` | 展开或收起帧率性能面板 |

触屏上，点空塔位打开菜单，点塔型预览，再点一次确认建造；单指拖动平移，双指捏合缩放。

## License

[MIT](LICENSE). The build includes [three.js](https://threejs.org) r170, also MIT ([notice](vendor/LICENSE-three.txt)).
