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
    plugins:
        name: # 替换为具体插件名
            - id: id # 替换为具体的实例id
              config: xxx # 自定义追加配置项
```

## 日志

通过环境变量 `LOG_LEVEL` 控制日志级别：`debug`、`info`、`warn`、`error`，默认 `info`。

```bash
LOG_LEVEL=debug npm run dev
```
