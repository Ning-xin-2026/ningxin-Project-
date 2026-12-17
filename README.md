# 品质管理 Safe Launch 不良品统计工作台

## 线上基线与交接核对（2026-12-17）

线上基线为 8810c9b，生产服务入口是 `scripts/trial-server.mjs`，本地开发使用 `scripts/local-dev.mjs`。生产实例已有条码索引和触发器。新环境需预先应用迁移，单独执行 0000 不足以支持条码查重。生产轮次使用版本号检查冲突，历史回档依赖备份。

先提交 GitHub，核对变更和测试，再用固定提交部署，验收 HTTPS 入口与权限。不得用联调脚本替换生产入口。部署前备份源码、SQLite 与 store.json。代码回退只还原程序文件，保留后续业务数据。

第五栏核对交接班累计和持续跟踪发现日期。交接、跟踪、发现各自保留日期和班次。带入第二栏时，同班取班前数量，跨班取交接累计。生成播报不写档案，只有确认保存才追加记录。旧档缺少持续跟踪班次时显示未单独记录。需要跨年时可使用 2025年12月18日白班 格式。

前端用原生 HTML、CSS 和 JavaScript。后端用 Node.js 和 SQLite。整套项目可以在 IntelliJ IDEA 中打开，浏览器和数据库都在本机运行。

## 拉取后运行

1. 安装 **Node.js 24 或以上**。在 IntelliJ IDEA 选择 **Get from VCS**，输入 `https://github.com/Ning-xin-2026/ningxin-Project-.git`，克隆并打开项目根目录。
2. 在 IDEA 底部 **Terminal** 执行 `npm start`。装有 Node.js 插件并配置 Node 解释器时，也可以运行「品质工作台」配置。项目没有 npm 第三方依赖。
3. 打开 `http://127.0.0.1:8080`。登录密码是终端显示的本机临时密码。可以用「宁欣」验证完整流程，也可用「一亮」「大茹」「进博」「建军」「丁工」核对角色。
4. 前端改完刷新网页。后端改完先按 Ctrl+C，再重新运行 `npm start`。重启后临时密码会更新，本机记录继续保存在 `local-data/`。

本机默认只监听回环地址。要用手机真机测试相机，需要浏览器认可的 HTTPS 环境。本机可以先用外接扫码枪或手动录入验证。

## 功能和代码位置

| 功能 | 实现位置 |
| --- | --- |
| 登录、账号权限、会话恢复、进博新增时定位到壳体类 | `dist/js/router.js`、`worker/service.mjs`、`scripts/local-dev.mjs` |
| 手机镜头、旋转、对焦、缩放、外接扫码枪、桌面镜头关闭、扫码分段计时 | `dist/js/scanner.js` |
| 产品码格式校验、正常／重复／错码提示音、手动批量粘贴 | `dist/js/scanner.js`、`dist/audio/` |
| 本轮件数、无码补录、扫码定位、复制或删除条码、跨不良项归属选择 | `dist/js/entry.js`、`dist/js/scanner.js`、`dist/js/state.js`、`dist/js/damage.js` |
| 不良项目管理、壳体与蓝膜分类、破损位置、凹坑类型及轻中重 | `dist/js/catalog-seed.js`、`dist/js/catalog.js`、`worker/catalog.mjs` |
| 草稿续填、保存核对、修改轮次、共享同步 | `dist/js/state.js`、`dist/js/records.js`、`dist/js/shared.js`、`worker/rounds.mjs` |
| 本期跨轮查重、五分钟草稿占用、并发提交保护、轮次版本记录 | `worker/rounds.mjs`、`drizzle/` |
| TOP 统计、环形图、分类占比 | `dist/js/dashboard.js` |
| 数据表、整列和按分类复制、日志及条码 Excel 下载 | `dist/js/tables.js`、`worker/excel.mjs` |
| 结束当日不良、归档核对、原条码保留 | `dist/js/end-day.js`、`worker/archive.mjs` |

## 顺着一条码读代码

1. **同步**。扫码后，`scanner.js` 先校验格式和本轮归属。同一浏览器里的草稿保存在 `localStorage`。
2. **异步**。需要跨轮查重时，`shared.js` 向后端申请条码占用。收到回执后，界面判断是否计数并播放对应提示音。
3. **提交**。`records.js` 先展示轮次核对。后端在 SQLite 写入时再次检查条码、原轮次版本和草稿占用。重复提交返回原回执，避免新增多条轮次。
4. **统计与归档**。表格和 Excel 从同一处生成。归档在一个事务中保存日志和原码，并从正在填写的批次移出这些轮次。

`dist/` 内的 HTML、CSS、JS 是可直接编辑的前端源码。`worker/` 是后端业务源码，`scripts/local-dev.mjs` 提供 Node HTTP 和本地存储适配，`drizzle/` 保存建表及迁移 SQL。修改不良项时，先看 `catalog-seed.js` 的项目编号和细类约定。

本地 SQLite 文件保存轮次，`store.json` 保存目录配置等键值数据。需要保留本机测试记录时，先停止服务，再复制整个 `local-data/` 目录。Git 项目初次启动会建立空库。

## 1.1.0 条码核查

宁欣登录后进入「条码核查」，选择蓝膜或壳体。扫码枪回车、粘贴多行或使用手机相机均可复扫。切换类别保留各自的复扫清单和未提交文字，清空仅影响选中类别。刷新网页或退出账号后清单清除。

默认核查本期。手动选「本期和已归档」可追溯旧码，系统重复包含跨类别的相同条码。未复扫、现场多扫、系统缺码分别统计。核查不提交生产轮次。正常录入仅检查当前未归档轮次及有效草稿占用。

使用 Node.js 24 执行 `npm test`，测试使用临时数据。服务端入口为 `/api/barcode-audit`，旧版壳体接口保留兼容。
