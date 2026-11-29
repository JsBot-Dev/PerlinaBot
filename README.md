# PerlinaBot

**相比于 `JsBot-Tellus` 的新一代机器人框架。**

## 跨平台支持

不再局限于 `SnowLuma` 提供的 `OneBot v11` 标准接口

## 部署

当前版本仍处于 **开发版本** ，暂不提供部署方式

## 配置文件

配置文件位于 `data/config/bot.config.yaml`，目前可配置项如下。

```yaml
eventline:
    concurrency: 4 # 全局并发上限
    timeoutMs: 5000 # 单个事件的处理超时（毫秒）
    queueLimit: 1000 # 待处理队列上限（不含正在处理的事件）
    dropPolicy: oldest # 队列满时的策略：oldest 丢最旧，newest 丢新事件
plugin:
    command:
        prefix: 'xxx' # 指令前缀
    plugins:
        name: # 替换为具体插件名
            - id: id # 替换为具体的实例id
              config: xxx # 自定义追加配置项
```

## 事件调度

事件按会话分组：同一个平台、同一个账号、同一个群或私聊内的事件严格按到达顺序处理，不同会话之间并行执行，最多同时处理 `eventline.concurrency` 个事件。跨会话不保证全局顺序，插件不要依赖跨事件的执行先后。

- 事件从派发时开始计时，排队等待不计入超时。
- 超时后框架不再等待该 handler，事件计为 `timedOut` 并释放会话锁；handler 会收到 `signal` abort，但框架无法抢占忽略 signal 的代码，它仍可能在后台继续运行。
- 队列满时按 `dropPolicy` 丢弃并计入 `dropped`，`push()` 返回 `{ accepted, reason, dropped, queue }`。
- `stop()` 会停止接收、丢弃排队事件、等待正在处理的事件（默认最多 5 秒）后进入 `Stopped`，可以再次 `start()`。
- `state`、`counter`、`snapshot` 可用于观测：`received`（所有 `push` 尝试）、`processed`、`failed`、`cancelled`、`timedOut`、`dropped`、`processing`。计数满足 `received = processed + failed + cancelled + timedOut + processing + 队列长度 + dropped`。

## 日志

通过环境变量 `LOG_LEVEL` 控制日志级别：`debug`、`info`、`warn`、`error`，默认 `info`。

```bash
LOG_LEVEL=debug npm run dev
```
