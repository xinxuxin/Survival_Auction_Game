# 生存拍卖 · iPhone 像素风网页样稿

用来给 SwiftUI 版定风格和布局的静态网页样稿。两套原创世界观皮肤一键切换，布局与交互共用，只换图标、插画、调色板和文案。规则以 [`design/RULES-v2.zh.md`](../../design/RULES-v2.zh.md) 为准，样稿不改规则。牌桌由 [`js/engine.js`](js/engine.js)（与 Swift 逐局对照 0 差异，接口见 [`js/ENGINE.md`](js/ENGINE.md)）驱动，可以从第 1 天完整玩到终局。

## 怎么打开

- 直接双击 `index.html`（不需要构建、不需要服务器，脚本都是经典 `<script>`）。
- 首页：「开始」——第一次打开是带手把手引导的第一局（固定种子 `12453`），之后每局随机种子；「继续」——有没打完的局时出现，本机 `localStorage` 只存种子和你的动作序列，读回时用引擎重放，重放失败就隐藏；「规则」——六条规则教学。设置里能看本局种子、输入种子开新局、重看引导。
- 一天的流程：出价（点箱子预览能补什么，步进器或数字键盘出价，也可不出价）→ 公布出价、按价高先挑 → 轮到你时挑箱 → 缺且钱够时去集市补 1 份 → 夜里结算 → 「开始第 N 天」。电脑的出价、挑箱、集市都由引擎自动推进，事件逐拍播放，随时可「跳过动画」。三人桌、两人对决（每箱 4 份）、第 18 天加码、同晚全倒都按引擎真实出现。
- 你出局后有三个入口：立即看结果（引擎已替电脑打完）、逐日回放（按本局公开事件逐日翻看）、重新开一局。终局卡用一句话写谁赢、同晚全倒时按哪一级决出。
- 左边控制台：切换皮肤 A/B、减少动态效果、安全区与分区示意线、大字号；「调试直达」用真引擎和一个只看公开视图的替身玩家（`table.js` 的 `autopilot`）推到某个画面，包括第 6 天示例、三人桌、对决、第 18 天、出局、全倒终局、回放。调试局不写存档。
- 地址栏 hash 可直达：`index.html#skin=snow&screen=duel&reduce=1&guides=0`。`screen` 可取 `home guide day keypad reveal market night three duel late out final replay weather tutorial`，`big=1` 看大字号。

### 首局引导

第一次点「开始」进入引导局。一只像素小手指着该点的地方，提示占用牌桌那一行说明（不另加文字），右侧有「跳过引导」，看完就能点「知道了」。按真实状态走五步：

| 步 | 提示 | 指向 |
|---|---|---|
| 1 看缺口 | 先看今晚还缺什么 | 「今晚还缺」那排空格 |
| 2 出价 | 点箱子看能补什么 → 点 + 加到 3 块 → 满意就提交出价 | 最能补缺的箱子 → + → 提交 |
| 3 挑箱 | 轮到你：点个箱子 → 点确认，拿走箱子 | 剩下最能补缺的箱子 → 确认（今天没出价就跳过） |
| 4 集市 | 钱够，去集市补缺 → 花 5 块补 1 份 | 只在真的缺且钱够时出现，否则跳过 |
| 5 夜里 | 看今晚掉了几点生命 → 看完了，点这里继续 | 夜里结果 → 开始下一天 |

之后这一局里，新规则第一次真的用上时就地提示一次：同价按今天座次先挑、每类过夜最多留 2 份、只剩两人：箱子更大（第 18 天后是「只摆两箱」）、第 18 天起每晚要 5 份、同晚全倒先比生命值。引导局里每个阶段第一次有电脑开口时，顺嘴说一句规则（如「挑中了才付钱」，≤10 字）。引导只加提示，不改规则和结果（`check.mjs` 用裸引擎重放同一串动作核对事件日志）。

首局种子 `12453` 用 `node tools/first-seed.mjs 30000` 挑出：在种子 1–30000 里，用「照小手提示」的新手打法（缺就出 3、拿最能补缺的箱、缺且钱够就买）筛「第 1 天缺 1 份且第一个箱子就补上、第 1 天没人同价、前 4 天最多掉 1 点生命、第 7 天前没人出局、第 3 天前真的用到集市、新手撑过第 10 天」，只有 3 个种子通过。`12453` 前 4 天一点生命不掉，第 2 天就真的遇到集市和同价，第 8 天才有人出局，照着打能经历三人桌、两人对决和第 18 天并在第 20 天赢下；另两个种子（1702、2537）新手分别在第 18、10 天出局。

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

Both skins share a single persistent instruction per phase (at most 14 Han characters, separate from fixed HUD labels and the 「第 N 天」 plaque); during the guided game the same line carries the guide hint. Dialogue stays in reserved slots, can be replayed for 2.5 seconds, and is at most 10 characters per line. All three rival cards share one order: avatar, name, stats, status. Rivals who left disappear from the next morning; with one rival left the card is centered on the left rail and two boxes are shown.

开发工具（可选，产物仍是纯静态）：

```sh
cd prototype/web
pnpm install --frozen-lockfile
node tools/check.mjs          # 美术、交互、整局点通、引导、存档、文字预算和 CSS 分区自检（jsdom，不需要浏览器，约 20 秒）
node tools/engine-parity.mjs  # JS 引擎与 Swift 逐局对照
node tools/first-seed.mjs     # 重新挑首局种子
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
| `js/engine.js` | 规则引擎（AuctionRules/AuctionBots 的 JS 移植），接口见 `js/ENGINE.md` |
| `js/table.js` | 只从公开事件折叠出界面用的牌桌状态（各家钱、生命、库存、当天出价与挑箱、夜结、逐日记录），以及箱子估值和只看公开视图的替身玩家 |
| `js/dialogue.js` | 120 original NPC lines, grouped by skin, personality and public phase |
| `js/app.js` | 画面、点击串联、事件逐拍播放与跳过、出价键盘校验、首局引导、存档与继续、调试直达 |
| `fonts/` | Fusion Pixel Font 12px 比例字宽简中版（v2026.11.10 原版 woff2，未改动）与 `OFL.txt`、上游附带的 `LICENSES/` |
| `export/<皮肤>/` | 导出的 PNG：`name.png`/`@2x`/`@3x`，`manifest.json`，`_sheet.png`、`_sheet-gray.png` |
| `tools/` | `check.mjs` 自检、`engine-parity.mjs` 引擎对照、`first-seed.mjs` 首局种子筛选、`export-icons.mjs` 导出、`screenshots.mjs` 截图、`lib.mjs`（Node 里加载同一份美术 + 无依赖 PNG 编码器） |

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

每套各 41 张（`gallery.html` 里可看）：

- 24×24 图标 32 张：三类物资、钱、体力亮/熄、补给包空/2/3/4 份、晴 + 三种坏天气 + 第 18 天加码、集市、出价封签、缺口空框、过夜弃置、补齐、放弃出价、出局、获胜信物、夜结、天气牌堆、钱袋（开／关）、思考图标和首局引导的小手（食指朝上，界面按需要翻转或转向）。
- 11×11 小物资 3 张（贴在坏天气角上）。
- 48×48 人物 4 张（玩家 + 三个电脑），各自自动生成一张退场剪影（`_out`），共 8 张。
- 144×72 首页横幅 1 张（在 iOS 上显示为 288×144 pt）。

三类物资靠剪影区分：A 是立着带把的壶 / 横叠的方饼 / 一堆块状炭；B 是带提梁的梯形桶 / 圆顶面包 / 斜捆的柴。`check.mjs` 会量两两剪影差异（A 86–115 px，B 126–152 px，24×24 网格）。

导出规则：图标与人物 1pt = 1 原生像素，横幅 1pt = 2 原生像素；`@2x`、`@3x` 按整数倍最近邻放大，透明底，PNG 带 sRGB 块。

## 截图

在有可用 Chromium、Chrome 或 WebKit 的普通终端运行 `node tools/screenshots.mjs`（可用 `CHROME_PATH` 指定浏览器）可生成两套皮肤 × 十五个调试直达画面，并先清掉旧图。在 mini64 的 cpool 沙箱里浏览器都起不来（Playwright 期望的 Chromium 1200/WebKit 不在缓存；缓存里的 headless shell 1255 启动即被沙箱拒绝 `bootstrap_check_in … Permission denied`；本机 Chrome 报 `Failed to create a ProcessSingleton`），所以 `screenshots/` 里仍是接引擎之前的旧图，不反映现在的首页、引导和整局流程。

## 和附录 A 方案的出入

- 体力图标按任务要求只画亮/熄两态，没画"空"态。
- 3 份的补给包单独画了一种堆叠，没有复用 4 份的图加角标。
- 逐拍动画每拍时长照附录 A（100/200/150/160/120/120/320/200/250 ms），但两拍之间另加了 420 ms 停顿，否则在网页上一闪而过看不清；减少动态效果时停顿 140 ms、每拍只做 ≤100 ms 淡入。
- 揭晓和夜结的「跳过动画」放在共用操作区；夜结结束可点「大家的结果」。
- 牌桌右上的「菜单」里是近三天记录、设置和回首页（自动存档）。
- 夜景里 B 的缺口色用浅红 `#D2615A`，没用橙色，保持"红只表示缺"。
- 两晚的需求放在「预报」，计数及牌条示意放在「天气牌明细」。
- 没做：完整设置页（只做了设置浮层）、音效与触感、iPad 布局。
- 字体只用了 Fusion Pixel Font（简中版原版文件，约 690 KB，没做子集化），没用 Ark Pixel Font 做备选。

## 已知问题

- 本次只用 jsdom 验证双皮肤、整局点通、引导、存档和 CSS 声明上的区域边界。它不计算渲染后的字体、行框和滚动高度，也算不出小手的实际落点；还要在 iPhone/Safari 检查卡片和气泡的实际字宽、引导那一行（提示 + 「知道了」+「跳过引导」）在大字号下是否放得下、小手是否压住要点的东西、键盘叠层、动态字体和翻签动画。
- 终局时间轴按天数等分，局很长（20 天以上）时每格约 12pt，同一晚多人出局的名字竖排，可能挤。
- 部分界面底色（纸纹、雪点）用了半透明叠加，不全是调色板原色。
- 无障碍只做了基础的 `aria-label` 和开关角色，没逐个对照 VoiceOver 朗读顺序。
