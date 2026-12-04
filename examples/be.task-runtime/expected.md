# 输出示例

从仓库根目录运行上方命令。脚本会创建一个临时数据库。

```text
submit queued
claim running fence 1
heartbeat True
resume id: 3 event: progress
resume id: 4 event: terminal
original receipt True queued
```

重连后会收到序号 2 之后的两条已保存事件。即使任务已经完成，重复提交原请求仍会返回最初的排队回执。
