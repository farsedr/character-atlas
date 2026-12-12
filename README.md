# 拾光图鉴

## Windows 桌面版

桌面版和网页使用同一个云端素材库。百度网盘主存储上线后，用户须先登录拾光图鉴并授权本人网盘，随后可在两端查看已保存的素材。Windows 安装版和便携版分别输出到 `release/windows/installer` 和 `release/windows/portable`，文件名均固定为 `拾光图鉴.exe`，对外版本固定为 1.2。

`npm run desktop` 启动，`npm run desktop:build` 打包。先运行 `npm run build` 构建测试使用的网站，再运行 `npm run desktop:test` 验证上传和双端同步。详见[桌面版使用说明](docs/DESKTOP-GUIDE.md)。

独立账号的云端图片管理应用，支持本机 Codex / Gemini、24 维视觉分析、自定义 Skill、动态子标签、自动命名与灵感集自动分组。

- [打开网站](https://atlas.wqlwoaiwo.workers.dev/)
- [下载发布包](https://github.com/farsedr/character-atlas/releases/latest)
- [完整使用说明](docs/USER-GUIDE.md)
- [安装与连接指引](https://atlas.wqlwoaiwo.workers.dev/connection-guide.html)

GitHub Release 包含完整源码 ZIP、通用连接 ZIP、使用说明与 SHA256 校验文件。每位用户自行安装 CLI、登录和配对，默认使用轻量模型，不因失败自动升级。API 配置是可选项。

原图和批量 ZIP 按当前素材名命名，同名文件自动加序号。支持批量编辑、分析对比与字段锁定、容量和文件检查、相似图检索与双图对比。自动分析遵守原有保留规则，对比确认可替换未锁定字段。

## 开发

Node.js 24+：

    npm ci
    npm run build
    npm test
    npm run preview

预览数据与生产隔离。以下命令在仓库根目录执行。

## 部署到 Cloudflare Workers Free

网站和 Windows 桌面版 1.2 共用一个 Worker。目标架构将原图、详情预览和列表缩略图全部保存到用户授权的百度网盘。Cloudflare D1 仅保存账号、加密授权、名称、标签、集合关系和网盘文件标识等元数据。部署只需绑定 D1，素材文件写入和读取均须通过百度授权。

1. 使用自己的 Cloudflare 账号部署时，先用 `npx wrangler d1 create atlas-db` 创建数据库，把返回的 ID 填入 `wrangler.jsonc` 的 `database_id`。更新既有安装时继续使用原来的数据库 ID。
2. 首次配置 `AI_CONFIG_KEY` 时，使用 `npx wrangler secret put AI_CONFIG_KEY` 在交互提示中输入 Base64 编码的 32 字节随机密钥。迁入已有账号和加密设置时必须使用原密钥，并将数据另行迁入。
3. 在百度网盘开放平台注册应用和 OAuth 回调，在 Worker 中配置获批应用凭据及应用目录。具体变量和回调路径见[百度网盘接入教程](docs/BAIDU-GUIDE.md)。
4. 确认当前版本的媒体读写均已接入网盘，并在测试环境完成真实授权、上传和下载验收，再向用户开放上传。发布时用 `npx wrangler d1 migrations apply atlas-db --remote` 应用待处理迁移，再执行 `npx wrangler deploy`。自建实例还需同步更新桌面端、连接器和回调域名。

原图、预览和缩略图占用用户百度网盘的可用空间。Cloudflare 数据库配额仅影响账号与图库元数据。

生成源码包和本机连接器下载包可运行以下命令。

    node scripts/package-connector.mjs
    node scripts/package-release.mjs

邮箱目前仅作为登录名，找回密码使用恢复代码，不支持邮件找回。

## 百度网盘授权

正式使用前，管理员需取得百度应用权限并完成真实网盘联调。用户登录拾光图鉴后，在“云盘连接”中授权本人百度账号。旧站素材迁移需另行核验网盘原件及对应的数据库记录。

申请、配置与使用：[百度网盘接入教程](docs/BAIDU-GUIDE.md)。网站教程：`/baidu-guide.html`；下载：`/share/百度网盘接入教程.md`。
