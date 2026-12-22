# 输出示例

在仓库根目录运行上方命令。脚本在临时目录中创建独立的 `tasks.sqlite3`，不发起网络请求。

```json
{
  "anchor_short_hash": "61002391fd88",
  "bundle_digest": "df74084525cd1a8ec79788caa70b3fdedb025f241743328845b9c104a3ba2c8a",
  "proposed_status": "draft",
  "proposed_polarity": "do",
  "active_rule_id": "rule.sig-1",
  "stale_bundle_status": "stale",
  "brief_id": "brief-1",
  "brief_next_step": "review"
}
```

输出验证了引用锚点捕获、基于纠正信号提议的草稿正向规则（`draft` / `do`）、显式人工激活、上游修订触发的引用包过期阻断（`stale`），以及最终进入审核（`review`）的研究简报。
