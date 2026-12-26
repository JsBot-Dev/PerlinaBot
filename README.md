# PerlinaBot

**相比于 `JsBot-Tellus` 的新一代机器人框架。**

## 跨平台支持

不再局限于 `SnowLuma` 提供的 `OneBot v11` 标准接口

## 部署

当前版本仍处于 **开发版本** ，暂不提供部署方式

## 配置文件

配置文件位于 `data/config/bot.config.yaml`，目前可配置项如下。

```yaml
plugin:
    command:
        prefix: 'xxx' # 指令前缀
```

插件配置文件位于 `data/plugin/<插件 name>.config.yaml`，用于向插件 `apply(ctx, config)` 传入配置；导出 schema 的插件会在加载时校验。

## 插件启停

`apply(ctx, config)` 成功返回后，命令、中间件、订阅和适配器才会生效。初始化失败时，这些注册会被丢弃，不影响后续插件。可用 `ctx.onStop()` 登记清理回调：初始化失败时立即清理该插件，正常停机时在适配器停止后逆序清理插件及其回调。停止后的 Kernel 不可重新启动。

## 事件处理

事件在适配器上报时直接进入中间件、事件订阅与命令分发，不做排队、并发限制或单事件超时。同一会话的多个事件可能并发处理，插件不要依赖事件之间的执行顺序。处理器抛出的异常会被记录日志，适配器继续接收后续事件。

## 日志

通过环境变量 `LOG_LEVEL` 控制日志级别：`debug`、`info`、`warn`、`error`，默认 `info`。

```bash
LOG_LEVEL=debug npm run dev
```
