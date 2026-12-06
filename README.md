# 品质管理 · IDEA 本地联调版

克隆仓库后，用 IDEA 的 File → Open 打开此目录。安装 Node.js 22 或更高版本，在 IDEA 的 Terminal 运行：

```sh
node scripts/local-dev.mjs
```

打开终端显示的 http://127.0.0.1:8080 。宁欣、一亮、大茹、进博均使用终端显示的本次测试密码。服务只监听本机。按 Ctrl+C 停止。前端改完刷新浏览器，后端改完重启命令。本地轮次和归档记录使用 local-data/quality.sqlite，目录配置使用 local-data/store.json。这些数据与线上站点独立。

## 顺着一轮数据读代码

1. dist/js/scanner.js 从相机、扫码枪、手动输入收码；state.js 保存当前账号的浏览器草稿。
2. dist/js/records.js 生成保存核对框；shared.js 调用 /api/rounds 并核对回执。
3. worker/service.mjs 处理登录、会话和路由；worker/rounds.mjs 校验权限、版本与条码。
4. worker/excel.mjs 按实际缺码数保存补录批次，生成日志与条码表；tables.js 使用相同表格数据提供在线查看。
5. worker/catalog.mjs 管理项目状态。dist/js/catalog-seed.js 定义初始目录和细类。
6. scripts/build-worker.py 可生成用于 Sites 的 dist/server/index.js。本机联调直接读取源码，无需执行此构建。

## 对账示例

登录后在普通项目的手动录入页添加一个测试码，再点一次“无码补录 1 件”。打开保存核对框，在备注填写原因并确认。日志应有 2 件和本轮备注，条码表应有一个真实码和一条“未知 HH:mm 填写人”。在修改记录中加一件并保存，新增缺码使用本次修改人的身份和北京时间；已有缺码保留原信息。历史老记录的缺码使用原轮次信息并标记来源。

弱网联调可检查重复提交是否丢失新增内容。若服务器回执与草稿不同，保留草稿并提示再次核对；第二次确认更新同一轮次。跨轮查重留给后续独立功能。
