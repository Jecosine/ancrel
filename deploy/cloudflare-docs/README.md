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
export ANCREL_RELEASE=0.3.0 ANCREL_ORIGIN=http://localhost:8787
pnpm install --frozen-lockfile
pnpm registry:build
pnpm docs:build
pnpm verify:release
cd deploy/cloudflare-docs
npx --yes wrangler@4 dev
```

在另一个终端查看同一页的两种表示。裸请求返回 HTML；显式请求 Markdown 会直接返回正文，两者的响应均声明 `Vary: Accept`。

```sh
curl -I http://localhost:8787/docs/guides/rsi-architecture/
curl -i -H 'Accept: text/markdown' http://localhost:8787/docs/guides/rsi-architecture/
```
