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
