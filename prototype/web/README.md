# 生存拍卖 · iPhone 像素风网页样稿

用来给 SwiftUI 版定风格和布局的静态网页样稿。两套原创世界观皮肤一键切换，布局与交互共用，只换图标、插画、调色板和文案。规则以 [`design/RULES-v2.zh.md`](../../design/RULES-v2.zh.md) 为准，样稿不改规则。

## 怎么打开

- 直接双击 `index.html`（不需要构建、不需要服务器，脚本都是经典 `<script>`）。
- 左边控制台：切换皮肤 A/B、减少动态效果、安全区与分区示意线、大字号、直达任一画面；还有 `gallery.html` 图标总览（带灰阶检查）。
- 地址栏 hash 可直达：`index.html#skin=snow&screen=night&reduce=1&guides=0`。`screen` 可取 `home day keypad reveal market night out final weather tutorial`。加 `duel=1` 看双人示例，`big=1` 看大字号。
- 从首页点「看一天示例」可在同一张牌桌上出价、揭晓、挑包、买补给和结算。点大号出价数字叫出键盘；点亮起的 NPC 头像重看最近一句；结算完成后可展开逐类明细。控制台的「两人对决 · 出价」是独立快照，也能走完这套流程。

### Table layout (393 × 852 pt)

| Region | Coordinates |
|---|---|
| Inventory, health, money and forecasts | x16–377, y59–229 |
| Table viewport | x0–393, y231–643; 16 pt horizontal insets |
| NPC rails and center | x16–88 / x96–297 / x305–377 |
| Speech slots | Center column, y233–277 / y389–433 / y545–589 |
| Supply rows | Center column, y283–383 / y439–539 |
| Fixed action dock | x16–377, y648–818 |

Opponents sit on the upper left, middle right, and lower left rails. In the duel preview the only opponent is centered on the left. Tapping a crate previews a conditional pick: dashed slots are missing, translucent items are filled by the crate, and translucent lights would go out. Actual holdings and balance do not change. After bids are public, selecting a crate and confirming it are separate actions. The market previews buying and skipping side by side. Night shows spent and retained items separately.

Both skins share a single persistent instruction per phase (at most 14 Han characters, separate from fixed HUD labels). Dialogue stays in reserved slots, can be replayed for 2.5 seconds, and is at most 10 characters per line. The prototype has only one playable day; the out and final examples are independent snapshots.

开发工具（可选，产物仍是纯静态）：

```sh
cd prototype/web
pnpm install --frozen-lockfile
node tools/check.mjs          # 美术、交互、对话时序和 CSS 分区自检（jsdom，不需要浏览器）
node tools/export-icons.mjs   # 导出 PNG 到 export/<皮肤>/
node tools/screenshots.mjs    # 每个画面 × 两套皮肤截 393×852（需要能启动的无头浏览器）
```

## 文件结构

| 路径 | 内容 |
|---|---|
| `index.html` | 样稿页：控制台 + 393×852 手机框（灵动岛、Home 条、安全区示意） |
| `gallery.html` | 图标总览：两套皮肤的全部像素图、调色板、1×/2×/3×、灰阶 |
| `css/app.css` | 共享牌桌和独立页面分区、两套皮肤变量、像素缺角框体、逐拍动画、减少动态效果 |
| `js/pixel.js` | 像素画核心：在代码里画像素矩阵（色位键），渲染成 canvas/PNG，最近邻、不抗锯齿 |
| `js/skin-tide.js` | 皮肤 A「潮汐邮站」：28 色调色板（附录 A）与全部图、人物、横幅 |
| `js/skin-snow.js` | 皮肤 B「雪落山谷」：原创 28 色调色板与全部图、人物、横幅 |
| `js/art.js` | 美术登记处（尺寸校验、缓存、退场剪影自动生成）与两套共用造型的界面图标 |
| `js/content.js` | 两套皮肤的文案 |
| `js/game.js` | 四席与双人快照，以及按在场席位计算的挑包、集市和夜结；不接 Swift 引擎 |
| `js/dialogue.js` | 120 original NPC lines, grouped by skin, personality and public phase |
| `js/app.js` | 画面、点击串联、逐拍动画与跳过、出价键盘校验 |
| `fonts/` | Fusion Pixel Font 12px 比例字宽简中版（v2026.11.10 原版 woff2，未改动）与 `OFL.txt`、上游附带的 `LICENSES/` |
| `export/<皮肤>/` | 导出的 PNG：`name.png`/`@2x`/`@3x`，`manifest.json`，`_sheet.png`、`_sheet-gray.png` |
| `tools/` | `check.mjs` 自检、`export-icons.mjs` 导出、`screenshots.mjs` 截图、`lib.mjs`（Node 里加载同一份美术 + 无依赖 PNG 编码器） |

## 两套皮肤

| | A 潮汐邮站 | B 雪落山谷 |
|---|---|---|
| 水 / 粮 / 燃料 | 净水壶 / 燕麦饼 / 炉芯炭 | 一桶井水 / 黑麦面包 / 一捆柴 |
| 钱 / 体力 | 站币（块）/ 值夜灯（盏） | 铜币（块）/ 小火苗（颗） |
| 补给包 / 集市 | 补给篓 / 救急摊 | 货箱 / 杂货铺后门 |
| 天气 | 晴、干咸风（水+1）、大浪（粮+1）、冷雾（炭+1）、双重潮警（第 18 天起） | 晴、干冷（水+1）、暴雪（粮+1）、寒潮（柴+1）、深冬（第 18 天起） |
| 出局 / 获胜 | 后方小船接走 / 黄铜钥匙 | 最后一班雪橇下山 / 迎来开春（雪滴花） |
| 谨慎 / 远见 / 争先 | 芮芽（修伞匠）/ 岚尺（测潮员）/ 石响（摇橹手） | 栗伯（戴毛线帽的老农夫）/ 温秤（戴眼镜记账的磨坊主）/ 阿钳（铁匠学徒） |
| 调色板 | 附录 A 的 28 色 | 冷灰蓝雪景 + 木头暖棕 + 炉火橙；红只用于"缺"（`check.mjs` 会检查） |

每套各 40 张（`gallery.html` 里可看）：

- 24×24 图标 28 张：三类物资、钱、体力亮/熄、补给包空/2/3/4 份、晴 + 三种坏天气 + 第 18 天加码、集市、出价封签、缺口空框、过夜弃置、补齐、放弃出价、出局、获胜信物、夜结、天气牌堆、钱袋（开／关）和思考图标。
- 11×11 小物资 3 张（贴在坏天气角上）。
- 48×48 人物 4 张（玩家 + 三个电脑），各自自动生成一张退场剪影（`_out`），共 8 张。
- 144×72 首页横幅 1 张（在 iOS 上显示为 288×144 pt）。

三类物资靠剪影区分：A 是立着带把的壶 / 横叠的方饼 / 一堆块状炭；B 是带提梁的梯形桶 / 圆顶面包 / 斜捆的柴。`check.mjs` 会量两两剪影差异（A 86–115 px，B 126–152 px，24×24 网格）。

导出规则：图标与人物 1pt = 1 原生像素，横幅 1pt = 2 原生像素；`@2x`、`@3x` 按整数倍最近邻放大，透明底，PNG 带 sRGB 块。

## 截图

在有可用 Chromium、Chrome 或 WebKit 的普通终端运行 `node tools/screenshots.mjs` 可生成两套皮肤 × 十个画面。在 mini64 的 cpool 沙箱里，Playwright Chromium/WebKit 缺少可执行文件，本机 Chrome 启动报 `Failed to create a ProcessSingleton`，本次没有生成新截图；`screenshots/` 中的是易懂性改版之前的图。

## 和附录 A 方案的出入

- 体力图标按任务要求只画亮/熄两态，没画"空"态。
- 3 份的补给包单独画了一种堆叠，没有复用 4 份的图加角标。
- 逐拍动画每拍时长照附录 A（100/200/150/160/120/120/320/200/250 ms），但两拍之间另加了 420 ms 停顿，否则在网页上一闪而过看不清；减少动态效果时停顿 140 ms、每拍只做 ≤100 ms 淡入。
- 揭晓和夜结的「跳过动画」放在共用操作区；夜结结束可点「大家的结果」。
- 夜景里 B 的缺口色用浅红 `#D2615A`，没用橙色，保持"红只表示缺"。
- 两晚的需求放在「预报」，计数及牌条示意放在「天气牌明细」。
- 没做：逐日回放页、完整设置页（只做了设置浮层）、首局练习的独立示例局（只做了六条规则教学页和每条一个小题）、音效与触感、iPad 布局、第 17/18 天的跨日流程（双人是独立的第 6 天快照）。
- 字体只用了 Fusion Pixel Font（简中版原版文件，约 690 KB，没做子集化），没用 Ark Pixel Font 做备选。

## 已知问题

- 本次只用 jsdom 验证双皮肤、四席/双人交互和 CSS 声明上的区域边界。它不计算渲染后的字体、行框和滚动高度；还要在 iPhone/Safari 检查卡片和气泡的实际字宽、键盘叠层、动态字体和翻签动画。
- 示例局只有第 6 天能真的操作；出局（第 11 晚）与终局（第 19 晚）是写死的结果。
- 第 6 天的四只包里没有能触发"过夜弃置"的组合，夜结页弃置一拍会按规则略过；弃置只在规则教学第 5 步里演示。
- 部分界面底色（纸纹、雪点）用了半透明叠加，不全是调色板原色。
- 无障碍只做了基础的 `aria-label` 和开关角色，没逐个对照 VoiceOver 朗读顺序。
