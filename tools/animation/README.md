# 类人动作库与离线导出

动作源：Quaternius Universal Animation Library 1 **Standard**（CC0）。[作者页面及授权](https://quaternius.com/packs/universalanimationlibrary.html)；[本次使用的镜像文件](https://github.com/WaviestSun/atelier-packs/releases/download/characters-1/UAL1_Standard.glb)，SHA-256 `69591853d817488edaa8fd9bf8fc1d821eaeaf789f8627b3cd23b41c4ed67997`。

- 单位在 `src/content/animations/profiles.js` 里选动作组。`clips-shield.js`、`clips-undead.js` 按身体比例导出；`clips-battle.js` 只收录正式采用的其他片段。候选库不随正式页发布。
- 步兵与英雄持盾原地斜斩；骷髅兵出生时等概率选定向前／左倾／右倾僵尸步态，此后不重抽，路线也不改变。骷髅骑士列队持盾斩、木乃伊拖步出拳、食尸鬼慢跑扑抓、骸骨巨人双手持剑行军并过顶劈砍、尘封之王挥镰剑、死灵法师召唤时挥杖。鼓手、搬运火药桶和用重棒的单位保留适合道具的程序动作。
- 引雷使与死灵法师共用 `clips-storm.js` 的持杖动作。`castMotion` 分为起手、循环蓄力、释放（含收势），分别从 UAL 的 `spell-in`、`spell-hold`、`spell-release` / `spell-out` 烘焙，保留英雄的原地支撑腿。动作跟随实际读条：短吟唱压缩起手、长吟唱延长蓄力、瞬发直接出手。战斗从离线导出的杖顶挂点发射闪电或魂火，收势不锁移动或下一次施法，也不需要为离屏施法额外绘制骨架。
- 剑的长度轴为 +Y、刃为 ±X；在离线导出时按剑尖挥动轨迹校正手腕滚转，避免用宽面拍人。双手大剑按手臂长度对齐同一剑柄的两个握点。弓术是项目原创片段，独立于 Quaternius：左手持弓、右手搭箭引到脸侧，实际发箭事件触发松弦；动画不产生第二支箭。
- 普通类人胸部受击，英雄头部受击；受击叠加于当前姿态，不替换支撑腿。人类被普通敌人击杀时随机选候选库的前两种死亡（仰面倒下／击退后仰倒）；最后一击来自首领时沿用原分件散架。英雄是否立即复活仍由关卡决定。
- 标准布局：骨盆平移 + 15 个局部四元数（14 个身体关节 + 右手握持方向），每帧 63 个 int16。预览初版步态也映射到同一层级。胸部装备沿用原躯干空间，左手提供盾／火把／弓的挂点；腰脚不额外生成死亡碎片。正常播放没有每单位动画混合器、实时 IK 或脚底射线。
- 添加片段：在 `bake-quaternius.py` 配置源片段、目标体型和必要的站姿修正，导出后在动作组里按状态引用。`contact` 是源片段的接触相位，播放时映射到战斗给定的命中时刻，不触发伤害。

```sh
python -B tools/animation/bake-quaternius.py <UAL1_Standard.glb>
python -B tools/animation/bake-audition.py <UAL1_Standard.glb> <UAL2_Standard.glb>
python -B tools/animation/promote.py
```

离线脚本需要 NumPy、SciPy，并校验 GLB 哈希。提交生成的 JS；正式构建不读取工具目录、不下载模型。按根目录 AGENTS.md 重建正式页、压测页、模型预览。`node tools/checks/shield-pose-check.js` 检查脚底、剑刃迎击、双手握柄及弓弦／松箭；`python -B tools/benchmark/hero-check.py` 在正式战场检查击杀来源、复活及出生步态，`python -B tools/map-preview/check.py` 检查同页切换模型、动作、原程序对照及死亡碎裂。

## 自由试动作（不进入正式游戏和压测）

`src/content/animations/audition/` 是候选库，由预览构建显式引入；正式构建只自动读取 `animations/` **顶层**。不要在正式动作定义中引用候选目录或工具。选定动作后，仅将所需曲线导出为正式片段，再在 `profiles.js` 分配给单位。若只调整候选片段，无需重导正式库；调整已采用的源片段时同步运行 `promote.py`。

离线重建：`python -B tools/animation/bake-audition.py <UAL1_Standard.glb> <UAL2_Standard.glb>`，再运行 `python -B tools/map-preview/build.py`。UAL1 使用上面的固定版本；UAL2 使用[作者发布的 CC0 标准包](https://opengameart.org/content/universal-animation-library-2) 中的 `Unreal-Godot/UAL2_Standard.glb`，SHA-256 `0815dd05531cae9bc313fc9c0ba81330bc72f8e19ec45f73738e74ddc5796a43`。[作者的 Standard/Source 清单](https://quaternius.itch.io/universal-animation-library-2)。GLB 和原始压缩包不是构建依赖。

- `bake-audition.py` 的 `ROWS` 定义稳定 ID、显示名、类别与来源。预览还提供与实战相同的原创弓术与四段施法串播。左右僵尸侧移是从免费的前进片段离线派生，不是 Source 包的 `Zombie_Walk_L/R`。大剑守势/重劈是项目双手握柄改编，不是作者的原版双手剑动作。死亡仅 `Death01` 为原生死亡，另三条从击退、侧倾、失力倒地改编，UI 会注明。
- 身体旋转共享；按步兵、英雄、骨兵、食人魔、魔像五类烘焙高度，两个双手招式另按臂长离线求双手握把。急冲去除根部平移，原地看姿态。切换时只解码当前片段和当前体型修正，没有运行时 IK、实时下载或全库逐帧扫描。

## 动态英雄头像

只需**换头像或打包游戏**时，不用装以下工具。游戏只读取 `src/content/portraits/<士兵ID>.webp` 的定稿。选人页和战斗选中面板复用同一份成品；工具目录里的原画不会打进游戏。`exports/` 仅是下面命令的临时输出目录，核对后可以整目录删除。

**重做当前游戏定稿。** [转头生成器](bake-portrait-glances.py)从原画取样，沿用呼吸版的调色板，不读取预览页或已发布的 WebP。五位英雄各自使用下面这一档：

| 英雄 | 转头预览版 | 幅度 |
| --- | --- | --- |
| 罗恩 · 烽火领卫 | 第三版（视线先行） | 明显 |
| 伊瑟 · 引雷使 | 第三版（法杖后补白发） | 明显 |
| 维尔 · 死者 | 第一版 | 明显 |
| 老兵 | 第一版 | 轻转 |
| 林恩 · 游侠 | 第一版 | 明显 |

从仓库根目录运行（输出到空目录）；只重做一位可加 `--hero hero-ranger`：

```sh
python -m pip install numpy==1.26.4 scipy==1.13.1 Pillow==10.3.0
python -B tools/animation/bake-portrait-glances.py --out exports/portrait-release
```

五张定稿合计 385,598 字节，每张仍为 48×48，循环 7.68 秒。只把采用的 WebP 放入 `src/content/portraits/`，重建正式页和压测页。

**重做旧呼吸版（不是转头第三版）。** 使用与脚本放在一起的[定稿原画](hero-lineup-new-archer.png)（已换女弓手的版本），不要拿像素预览图当输入。默认配方 [portrait-v3.json](portrait-v3.json) 记录了这张图的 SHA-256 和每位英雄的参数；脚本会先核对原画。以下是从仓库根目录运行的例子，输出到独立目录，不覆盖定稿：

```sh
python -B tools/animation/bake-portrait.py --source tools/animation/hero-lineup-new-archer.png --out exports/portrait-rebake
```

只生成一位可加 `--hero hero-ranger`。确认满意后，把选中的 WebP 复制到 `src/content/portraits/`，重建正式页和压测页即可，模型预览不需要重打。

**换原画。** 复制 JSON 配方，通过 `--config 新配方.json` 指定。更新 `source_sha256`（试作时可省略）和角色条目：

| 参数 | 坐标／含义 |
| --- | --- |
| `id`、`seed_index` | 士兵 ID 和固定调色随机种子序号。单烘、批量烘或调整顺序都不改变已有英雄的调色。 |
| `crop` | 原画像素的 `[左, 上, 正方形边长]`。下列定位点均在裁切后的 **48×48** 方格上，从左上角起算，可用小数。 |
| `center`、`eyes`、`staff_x` | `[头中心X, 头中心Y, 下颌Y, 肩Y]`；可见眼睛的中心点列表（无需眨眼可留空）；稳定长杖的 X 位置，没有则填 `null`。 |
| `phase`、`blink_seconds` | 呼吸起始相位（0–1）与本轮眨眼时间（秒）。 |

**为什么不是整张图上下飘？** 下缘基本固定，肩膀随呼吸上提得比脸多；薄板样条把这些控制点连成连续形变，眼皮单独处理。先在 192×192 上采样形变，再落回固定的 48×48 像素格，因此脸部轮廓会随呼吸跨过像素边界，而不会出现逐行横波。每位英雄整段共用 36 色调色板；像素颜色与透明度只有跨过阈值才改变，避免来回闪。调色状态先跑一整轮再输出，以保证循环接缝稳定。

每轮采样 128 次，每次 **60 毫秒**（约 16.7 帧/秒，不是 60 FPS），7.68 秒内两次呼吸、一次眨眼。输出为无限循环、无损、透明的动画 WebP；编码器可合并相同的相邻帧。脚本回读检查尺寸、循环和总时长。旧呼吸版五张合计 329,292 字节。
