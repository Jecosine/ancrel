# 将 Ancrel 文档发布到 Cloudflare Workers

Worker 在公开的 `ancrel-docs.<账户子域>.workers.dev` 提供同一份静态快照。配置自定义域名后，两个入口同时可用，目录里的绝对链接以自定义域名为准。

## GitHub Actions 设置

在 Cloudflare 的 Workers & Pages 中启用账户的 `workers.dev` 子域。进入 GitHub 仓库的 **Settings → Secrets and variables → Actions**，填写以下配置。

| 类型 | 名称 | 值 |
| --- | --- | --- |
| Secret | `CLOUDFLARE_ACCOUNT_ID` | 部署目标的 Cloudflare 账户 ID |
| Secret | `CLOUDFLARE_API_TOKEN` | 可部署 Workers 的 API Token。可从 Edit Cloudflare Workers 模板创建，使用自定义域名时将区域授权限定在该域名所属的 zone。 |
| Repository variable（可选） | `ANCREL_DOCS_CUSTOM_DOMAIN` | 同一账户下已托管的主机名，例如 `docs.example.com`，仅填写域名。 |

推送到 `main`，或手动运行 **Deploy docs to Cloudflare**。流水线构建 Python 包、目录与文档，校验发布快照并测试 Worker。缺少 Token 时仍会运行这些检查，最后显示跳过部署的通知。有自定义域名时，Wrangler 使用 `--domains` 绑定该域名；只使用公开入口时，流水线会读取账户子域以生成正确的目录链接。[Cloudflare 自定义域名](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/)

## 本地预览

从仓库根目录运行，使用 Node 22.22.0 和 pnpm 9.15.0。预览链接以本地 Worker 为源，构建目录应使用本次发布的全新快照。

```sh
export ANCREL_ORIGIN=http://localhost:8787
pnpm install --frozen-lockfile
pnpm build
pnpm registry:build --force
pnpm docs:build
pnpm docs:hydrate
pnpm verify:release
cd deploy/cloudflare-docs
npx --yes wrangler@4 dev
```

在另一个终端查看同一页的两种表示。裸请求返回 HTML；显式请求 Markdown 会直接返回正文，两者的响应均声明 `Vary: Accept`。

```sh
curl -I http://localhost:8787/docs/guides/rsi-architecture/
curl -i -H 'Accept: text/markdown' http://localhost:8787/docs/guides/rsi-architecture/
```

## 历史快照与缓存

日常运行 `pnpm docs:build` 只构建当前版本。组装时会保留已有的 `.release/site/v/` 目录，并按 SHA-256 逐文件检查同版重试，拒绝覆盖不同内容。切换当前快照的来源或提交时请使用全新的构建目录。

部署和完整本地预览在构建后运行 `pnpm docs:hydrate`。脚本保留 `scripts/hydrate-prior-releases.mjs` 中最新 3 个完整快照（当前版本加最近 2 个历史版本），以控制 Cloudflare Workers Free 的静态文件数低于 20,000；更早的历史版本仍保留在清单中，由 Worker 302 重定向到对应的 GitHub Release 标签页（`https://github.com/Jecosine/ancrel/releases/tag/v<版本>`）。脚本按清单依次检查已组装的保留版本和 `.release/archive/<版本>/`。缓存命中可离线复用。首次恢复需要完整 Git 标签和可安装的锁定依赖。脚本验证标签对应的提交，在临时克隆中以原始站点地址构建该提交，并核对已发布的 `release.json` 摘要、清单内每个文件和包含 HTML 及脚本的整棵静态树。任一校验失败都会中止部署。

组装器以一次目录切换发布 `/v/<版本>/`、`/api/v1/catalog/r/<版本>/` 和合并的 `/api/v1/catalog/releases.json`。脚本通过本地 Worker 逐版检查保留版本的首页、Button 页的 HTML 和 Markdown、注册表、发布清单及 CLI 文件，校验 HTTP 状态、摘要和最新版本。下次发布前，将上个线上版本的标签提交、原始站点地址、发布清单摘要和静态树摘要追加到清单。静态树摘要是 `digest(JSON.stringify([...await fileHashes(directory)]))`，工具函数来自 `tooling/catalog/dist/publish/files.js`。

快照的内容保护独立于浏览器缓存期限。为避免旧页面被浏览器锁定一年，根别名及所有 HTML、Markdown、JSON（含 `+json`）响应使用 `public, max-age=300`。仅 `/v/<版本>/` 下的其他静态资源（包括带哈希的 JS、CSS、字体和图片）使用 `public, max-age=31536000, immutable`。

## 上传文件与原始快照

当目录版本已打标签时，主分支部署从该标签构建站点，只从触发部署的提交读取 `deploy/cloudflare-docs`。这样单独修复 Worker 时，发布清单的 `sourceSha` 和各版本文件保持不变。

完成上述构建和校验后，可在仓库根目录预演上传。脚本将独立副本写到 `.release/cloudflare/`，保留 `.release/site/` 原件。同一版本中 SHA-256 相同的 Next.js 导航文件（`__next.*.txt`）只上传一份。Worker 在内部查表读取原始字节，浏览器仍可用原网址请求。脚本在上传前逐一核对原始路径和摘要。

```sh
node --experimental-strip-types deploy/cloudflare-docs/stage.mjs
cd .release/cloudflare/deploy/cloudflare-docs
npx --yes wrangler@4 deploy --dry-run
```
