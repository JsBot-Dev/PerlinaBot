# 代码巡视发现与修复计划

## Context

用户要求巡视 PerlinaBot 代码寻找问题。已通读 `src/core`、bundled ConsoleAdapter、external 插件（gitignored 本地代码）、配置、CI 与文档；`npm run check` 当前通过，GitHub Actions 最近一次运行成功。修复目标是消除已证实的配置失效、公共类型错误、冲突静默覆盖与启动摘要误报，并修掉外部适配器里会影响线上运行的缺陷（未 await 的回复、ID 限定不一致、时间单位不一致）。外部插件目录被 `.gitignore` 忽略，相关修改只留在本机，不会进入提交或 CI。

## 发现

| 级别 | 位置                                                                                                                            | 问题                                                                                                                              |
| ---- | ------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| P1   | `data/config/bot.config.example.yaml:4`                                                                                         | `plugins` 缩进在 `plugin` 下。schema 只认顶层 `plugins`，实测解析结果为 `plugins: {}`：照示例配置会加载默认实例而非 `console-1`。 |
| P1   | `src/plugin/external/LLM/main.ts:62-64`                                                                                         | 流式循环里 `context.reply(sentence)` 未 await。发送失败会变成未处理 rejection（Node 默认终止进程），且丢失去重/背压。             |
| P1   | `src/plugin/external/TencentOfficialBotAdapter/main.ts:77-96`                                                                   | `send()` 返回未限定的 `res.id`；`getId` 用 `split(':')[2]!`，遇到未限定或跨平台 id 得到 `undefined` 仍传给 SDK。                  |
| P2   | `src/core/command/command.ts:6`                                                                                                 | 导出的 `PerlinaBotCommand.subcommand(plugin, name)` 与实现 `subcommand(name)` 不符，调用者按接口传参会得到错误命令。              |
| P2   | `src/core/command/builder.ts:53-65`                                                                                             | 子命令同名跨插件时静默覆盖，无告警；顶层 `register` 有冲突告警，子命令没有。                                                      |
| P2   | `src/core/plugin/loader.ts:79`                                                                                                  | 同一插件实例 `id` 重复未检测：后一个适配器被跳过并告警，但命令以相同 plugin id 静默覆盖前一个。                                   |
| P2   | `src/core/types/events/base.ts:8`、`src/core/types/basic/base.ts:33`、`src/plugin/external/SnowLumaAdapter/main.ts:255,277,312` | 事件/发送结果 `time` 无单位约定。SnowLuma 用 Unix 秒（OneBot v11），Console/Tencent 用毫秒。                                      |
| P3   | `src/core/plugin/host.ts:74`、`src/core/adapter/registry.ts:125-133`                                                            | 启动摘要把已注册数当适配器数，启动失败的适配器仍被计数；`registeredCount`、`snapshot` 无其他调用。                                |
| P3   | `src/plugin/external/TencentOfficialBotAdapter/main.ts:23,45,66,72`                                                             | platform 类型拼写 `TencentOfficalBot`；`self_id` 未加平台前缀；`const running` 赋值后未使用。                                     |
| P3   | `src/plugin/external/Example/main.ts:21-26`                                                                                     | `console.log(111)` 调试输出；`/info 111` 无 handler，命中时框架告警；`info` handler 内 `reply` 未 await。                         |
| P3   | `AGENTS.md:42,48`                                                                                                               | 引用已删除的 `docs/plan/PLAN.md`；称根 `package.json` 只把 bundled 声明为 workspace，实际还包含 `src/plugin/external/*`。         |

## Approach

按顺序执行；所有编辑完成后再统一运行检查。

### 1. 修正示例配置嵌套

`data/config/bot.config.example.yaml` 整文件改为：

```yaml
plugin:
    command:
        prefix: '/'
plugins:
    ConsoleAdapter:
        - id: console-1
```

不要改 `data/config/bot.config.yaml`。

### 2. 约定事件时间单位为 Unix 毫秒

`src/core/types/events/base.ts` 的 `PerlinaBotBaseEvent.time` 与 `src/core/types/basic/base.ts` 的 `PerlinaBotSendResult.time` 各加单行 JSDoc：`/** Unix 毫秒时间戳 */`。

`src/plugin/external/SnowLumaAdapter/main.ts`：

- 第 255、277 行 `time: event.time` 改为 `time: event.time * 1000`（OneBot v11 的 `time` 为 Unix 秒；见 Assumptions）。
- 第 312 行 `time: Math.floor(Date.now() / 1000)` 改为 `time: Date.now()`。

### 3. 修正公共命令接口

问题根源：`PerlinaBotCommand.subcommand` 声明了两个形参 `(plugin, name)`，而 `PerlinaBotCommandBuilder.subcommand(name)` 只有一个。TS 的方法参数按“少参可赋给多参”检查，所以 `implements` 当前能编译通过，但任何按接口调用的代码会把命令名当成 plugin 名、把真正的 name 丢掉。修复方向是让接口描述真实实现，而不是给实现加参数。

`src/core/command/command.ts` 整文件改为：

```ts
import type { PerlinaBotMessageEvent } from '@core/types'
import type { PerlinaBotCommandBuilder } from './builder'
import type { PerlinaBotHandler } from '@core/event'

export interface PerlinaBotCommand {
    subcommand(name: string): PerlinaBotCommandBuilder
    handler(handler: PerlinaBotHandler<PerlinaBotMessageEvent>): void
}
```

`builder.ts` 的 `subcommand(name)` 与 `handler(handler)` 已符合该签名，无需改动实现；不要新增 `subcommand(plugin, name)` 重载，也不要保留旧形参。全仓仅 `builder.ts` 引用该接口（已 grep 确认），无调用点迁移。`command.ts` 与 `builder.ts` 之间的互相引用都是 `import type`，不会产生运行时循环依赖。

### 4. 子命令冲突告警

`src/core/command/builder.ts`：

- 文件顶部加类型别名：`type Warn = (message: string, fields: Record<string, unknown>) => void`。
- `PerlinaBotCommandTreeBuilder` 增加构造参数：
  `constructor(readonly warn: Warn = () => {}) {}`（默认值保证现有 `new PerlinaBotCommandTreeBuilder()` 仍可编译）。
- `command()` 里两处 `new PerlinaBotCommandBuilder(node, plugin)` 改为 `new PerlinaBotCommandBuilder(node, plugin, this.warn)`。
- `PerlinaBotCommandBuilder` 构造函数改为：
  `constructor(readonly node: PerlinaBotCommandNode, readonly plugin: string, readonly warn: Warn = () => {}) {}`。
- `subcommand` 创建前判断（仅跨 plugin 时告警；同一 plugin 重复注册保持静默，与顶层 `register` 行为一致）：

```ts
const existing = this.node.subcommands.find((node) => node.name === name)
if (existing && existing.plugin !== this.plugin) {
    this.warn('子命令名冲突，后注册者覆盖', {
        command: `${this.node.name} ${name}`,
        owner: existing.plugin,
        plugin: this.plugin,
    })
}
```

随后 `subcommand` 完整实现为：

```ts
subcommand(name: string): PerlinaBotCommandBuilder {
    const existing = this.node.subcommands.find((node) => node.name === name)
    if (existing && existing.plugin !== this.plugin) {
        this.warn('子命令名冲突，后注册者覆盖', {
            command: `${this.node.name} ${name}`,
            owner: existing.plugin,
            plugin: this.plugin,
        })
    }

    if (existing) {
        return new PerlinaBotCommandBuilder(existing, this.plugin, this.warn)
    }

    const child = { name, plugin: this.plugin, subcommands: [] }
    this.node.subcommands.push(child)
    return new PerlinaBotCommandBuilder(child, this.plugin, this.warn)
}
```

`src/core/command/router.ts`：字段改为 `readonly #tree: PerlinaBotCommandTreeBuilder`（去掉字段初始化器），在构造函数中 `this.#logger = logger` 之后写：

```ts
this.#tree = new PerlinaBotCommandTreeBuilder((message, fields) =>
    this.#logger.warn(message, fields),
)
```

日志级别为 warn，文案固定为 `子命令名冲突，后注册者覆盖`。

### 5. 插件实例 id 去重

`src/core/plugin/loader.ts` 的 `for (const entry of entries.slice(0, limit))` 循环：

- 循环前建 `const seen = new Set<string>()`。
- 循环开头：

```ts
if (seen.has(entry.id)) {
    logger.warn('插件实例 id 重复，已跳过', { name: meta.Name, id: entry.id })
    continue
}

seen.add(entry.id)
```

- 其余 `const { id, ...config } = entry` 与 push 不变。保留现有 `MaxInstance` 告警。

### 6. 启动摘要使用运行中适配器数

- `src/core/plugin/host.ts:74`：`adapters: this.#adapters.registeredCount` 改为 `adapters: this.#adapters.size`。
- `src/core/adapter/registry.ts`：删除 `get registeredCount()` 与 `get snapshot()`（已 grep 确认无其他引用）。

### 7. 外部插件：Tencent 适配器

文件 `src/plugin/external/TencentOfficialBotAdapter/main.ts`（gitignored，本地修改）。

- 删除未使用导入：`normalize`（来自 zod）、`segments`（来自 `@snowluma/sdk/messages`）。保留 `z`。
- `apply` 开头、`schema.parse` 之后加：

```ts
const platform = { type: 'TencentOfficialBot', name: ctx.id }
const qualify = (id: string) => `${platform.type}:${platform.name}:${id}`
const unqualify = (id: string) => {
    const prefix = `${platform.type}:${platform.name}:`
    if (!id.startsWith(prefix)) {
        throw new PerlinaBotSendError(`无效的 Tencent 消息 id: ${id}`)
    }

    return id.slice(prefix.length)
}
```

（把首行 `import { PerlinaBotBoundaryError } from '@core/types'` 改为 `import { PerlinaBotSendError } from '@core/types'`；`PerlinaBotBoundaryError` 当前未被使用。）

- `ctx.adapter` 的 `platform` 直接用上面的 `platform`；`start` 内删除 `normalizeId`，所有 id 改用 `qualify`；`self_id: qualify(config.appid)`；`platform` 字段用外层 `platform`。
- 时间：`new Date(msg.timestamp).getTime()` 改为先读出再兜底：

```ts
const parsed = new Date(msg.timestamp).getTime()
time: Number.isNaN(parsed) ? Date.now() : parsed
```

两处（c2c、group）各自在 `emit` 前定义 `const time = ...`。

- `const running = bot.start().catch(...)` 改为 `void bot.start().catch(...)`。
- `send` 内删除 `getId`，`targetId`/`msgId` 改用 `unqualify(...)`；返回 `message_id: qualify(res.id)`、`time: Date.now()`。
- 保留“只发送 text 段”的现有行为。

### 8. 外部插件：LLM

- `src/plugin/external/LLM/main.ts:9`：`z.enum(['Resposes', 'Chat-Completions'])` 改为 `z.enum(['Responses', 'Chat-Completions'])`。
- 第 62-64 行循环体改为：

```ts
for await (const sentence of result.textStream) {
    await context.reply(sentence)
}
```

- 同步修改本地 `data/config/bot.config.yaml` 的 `api: Resposes` → `api: Responses`（gitignored；若文件不存在则跳过）。

### 9. 外部插件：Example

- `src/plugin/external/Example/main.ts` 的 `info` handler 改为 `async (context) => { await context.reply(chain()...)}`。
- 删除 `console.log(111)`。
- `/info 111` 子命令补 handler：`.handler(async (context) => { await context.reply('info 111') })`。

### 10. 修正 AGENTS 文档漂移

`AGENTS.md`：

- 第 48 行改为：

```
- 文档（README.md、AGENTS.md）使用中文；新文档也请用中文。运行时消息中英文混用。代码标识符使用英文。
```

- 第 42 行改为：

```
- 根 `package.json` 的 `workspaces` 同时匹配 `src/plugin/bundled/*` 与 `src/plugin/external/*`；`src/plugin/external/*` 被 gitignore，CI/新克隆不会包含 external 目录，external 插件的依赖需在本机各插件目录分别安装。
```

### 11. 完成标准

- `npm run check` 全绿。
- Verification 第 1-5 项全部符合预期。
- 不修改 `test/`（当前为空且未配置 vitest alias）。

## Critical files & anchors

- `src/core/command/builder.ts:6-69` — 命令树与子命令冲突告警，改动涉及两个类构造函数。
- `src/core/plugin/loader.ts:50-90` — 实例展开循环，去重插入点。
- `src/core/plugin/host.ts:60-76` — `summary` 适配器计数。
- `src/plugin/external/TencentOfficialBotAdapter/main.ts:15-111` — 平台常量、id 限定/反限定、发送返回值。
- `src/plugin/external/LLM/main.ts:46-69` — 流式回复的 await。

## Verification

前置：仓库根目录，依赖已安装（当前 `npm run check` 已通过）。按顺序执行，全部通过才算完成。

1. 类型与格式：

```bash
npm run check
```

预期：`tsc --noEmit` 无错误，Prettier 全绿。

2. 示例配置生效（步骤 1）：

```bash
npx tsx -e "import {load} from 'js-yaml'; import fs from 'node:fs'; import {PerlinaBotBasicConfigSchema} from '@core/config/schema'; console.log(JSON.stringify(PerlinaBotBasicConfigSchema.parse(load(fs.readFileSync('data/config/bot.config.example.yaml','utf8'))).plugins))"
```

预期输出：`{"ConsoleAdapter":[{"id":"console-1"}]}`（修改前为 `{}`）。

3. 子命令冲突告警（步骤 3、4）：

```bash
npx tsx -e "import {PerlinaBotCommandRouter} from '@core/command/router'; import {PerlinaBotLogger} from '@core/logger'; const r = new PerlinaBotCommandRouter({ prefix: '/', logger: new PerlinaBotLogger('t', 'warn') }); r.register('a', 'info').subcommand('get'); r.register('b', 'info').subcommand('get')"
```

预期：stderr 出现一行 `子命令名冲突，后注册者覆盖`，字段 `owner: 'a'`、`plugin: 'b'`、`command: 'info get'`。

4. 实例 id 去重（步骤 5）：

```bash
npx tsx -e "import {pluginLoader} from '@core/plugin/loader'; import {PerlinaBotLogger} from '@core/logger'; const r = await pluginLoader('External-Plugin', { ExamplePlugin: [{ id: 'dup' }, { id: 'dup' }] }, new PerlinaBotLogger('t', 'warn')); console.log(r.filter((p) => p.name === 'ExamplePlugin').length)"
```

预期：告警 `插件实例 id 重复，已跳过`，最后一行输出 `1`。（该探针会 import 全部 external 插件模块，当前依赖已安装；若个别 external 插件被删除导致 import 失败，改为只保留该插件目录后重跑。）

5. 启动摘要计数（步骤 6）：

```bash
npx tsx -e "import {PerlinaBotPluginHost} from '@core/plugin/host'; import {PerlinaBotLogger} from '@core/logger'; const host = new PerlinaBotPluginHost([{ name: 'bad', id: 'bad', config: {}, plugin: (ctx) => { ctx.adapter({ platform: { type: 'Test', name: 'bad' }, start() { throw new Error('boom') }, async send() { throw new Error('x') } }) } }], { plugin: { command: { prefix: '/' } }, plugins: {} }, new PerlinaBotLogger('t', 'error')); await host.setup(); await host.start(); console.log('adapters=' + host.summary.adapters)"
```

预期：日志 `适配器启动失败`，最后输出 `adapters=0`（修改前为 `adapters=1`）。

6. 外部适配器无法离线端到端验证：SnowLuma/Tencent 需要真实凭据与网络，LLM 需要上游 API。只要求 `npm run check:type` 覆盖这些文件；不启动 `npm start` 以免连真实账号。

7. 回归检查：`git diff --stat` 只应出现 `data/config/bot.config.example.yaml`、`src/core/command/{command,builder,router}.ts`、`src/core/plugin/{loader,host}.ts`、`src/core/adapter/registry.ts`、`src/core/types/basic/base.ts`、`AGENTS.md`；external 与 `data/config/bot.config.yaml` 的改动被 gitignore，不会出现。

## Assumptions & contingencies

- SnowLuma 的 `event.time` 按 OneBot v11 约定为 Unix 秒。若联调观察到该值已接近 `Date.now()`（毫秒），删除 `* 1000`，仅保留 `Date.now()` 的发送结果改动。
- 修改 Tencent platform 类型拼写 `TencentOfficalBot` → `TencentOfficialBot` 不会影响持久化数据：仓库内没有按该字符串保存的会话或配置；如本机其他脚本硬编码旧字符串，同步替换。
- `data/config/bot.config.yaml` 是本机 gitignored 配置，LLM 枚举改名后必须同步该文件的 `api` 值，否则 LLM 插件启动时 schema 校验失败（host 会捕获并记录 `插件初始化失败`，机器人继续运行但 LLM 不工作）。
- external 插件文件不在 git 中；若用户在其他机器有同名副本，需要手动同步本计划的第 7-9 步。
- 示例配置修复后，`npm start` 若使用示例文件会加载 `console-1` 实例；实际运行仍使用 `data/config/bot.config.yaml`，不受影响。
