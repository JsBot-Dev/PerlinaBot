# Todos 与 Futures 修复计划

## Context

依据 2026-12-15 对 `src/core/**`、bundled ConsoleAdapter、本地 external 插件、配置、CI 的源码通读与探针结果编写。当前 `npm run check:type` 通过；工作区有未提交改动：`M src/core/plugin/loader.ts`、`?? src/core/plugin/utils.ts`（插件实例配置 Schema 校验 WIP）。

已证实的问题（探针）：

- 命令 handler 的 context 只有 `event`：`router.lookup` 产出的 `PerlinaBotCommandMatch`（含 `path`/`args`）在 `dispatcher.#execute` 被丢弃，handler 无法拿到参数。
- 当前 WIP loader 对未配置的默认实例也执行 `module['Schema'].parse({})`；本机存在 LLM（`Schema` 必填 `api/baseUrl/apikey/model`），`pluginLoader('External-Plugin', ...)` 直接抛 ZodError，启动失败。
- 单个插件 `import(absolute)` 或 `meta.yaml` 读取无 try/catch，任一插件失败终止整个启动。
- `dispatch` 在过滤 `Outgoing` 之前已执行 middleware 与 notifies，插件订阅会收到机器人自己发出的消息。
- host 用 `item.id` 作为插件归属标识，跨插件的同名实例 id 无法区分；host 无插件清理钩子。
- 适配器/LLM 的 id 限定与历史处理、配置路径、日志、测试均有缺口。

## 发现

| 级别   | 位置                                                                | 问题                                                                                                                     |
| ------ | ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| P0 [x] | `src/core/plugin/loader.ts:96-105`                                  | WIP 对默认实例校验插件 Schema；LLM 未配置时 `schema.parse({})` 抛 ZodError，整个启动失败。                               |
| P1 [x] | `src/core/event/dispatcher.ts:136`、`src/core/event/context.ts`     | 命令 `args`/`path` 未传给 handler。                                                                                      |
| P1     | `src/core/event/dispatcher.ts:67-106`                               | Outgoing 在 middleware/notify 之后才过滤，LLM 等订阅者被自消息污染。                                                     |
| P1     | `src/core/plugin/loader.ts:60-107`                                  | 插件元数据/import/配置校验失败无隔离；一个插件异常终止全部加载。                                                         |
| P1     | `src/core/plugin/host.ts:38-42`、`src/core/plugin/context.ts:34-62` | 插件归属只用 `item.id`；无 `onStop`/清理机制。                                                                           |
| P2     | `src/core/event/context.ts:26-49`                                   | `target` 只覆盖 Message 与自带 `session` 的事件；群 Notice/Request 无法 reply。                                          |
| P2     | `src/core/types/basic/base.ts:25-30`                                | `PerlinaBotMessageTarget.message_id` 必填，主动发送/非消息事件别扭。                                                     |
| P2     | `src/core/types/basic/base.ts:11-14`                                | `Platform` 联合仅 `SnowLuma                                                                                              | Console`；id 限定逻辑在各适配器重复且 SnowLuma 不校验前缀。 |
| P2     | `src/plugin/external/LLM/main.ts:13,27-94`                          | 历史 Map 无上限/不过期；群白名单硬编码 `582291817`；私聊也要求 `at` 自己；自消息也被计入历史；错误只回固定文案不记日志。 |
| P2     | `src/app.ts:9,35-46`                                                | 配置路径硬编码；关停信号在启动后才注册，无重复信号守卫；无配置日志级别。                                                 |
| P2     | `test/`、`.github/workflows/ci.yaml`                                | `test/eventline`、`test/plugin` 为空；CI 不跑测试。                                                                      |
| P3     | `CODE_REVIEW_FIXES_PLAN.md`、`README.md`、`AGENTS.md`               | 旧修复计划已入库；文档未覆盖插件 Schema 约定、命令参数、生命周期、配置项。                                               |
| P3     | `src/core/logger/logger.ts:50-67`、external adapters                | 日志无时间戳/结构化字段；LLM/Tencent 直接 `console.*`。                                                                  |
| P3     | `src/core/helpers/message.ts:28-30`                                 | `unknown` 段直接模板插值对象，输出 `[object Object]`。                                                                   |

## 总体顺序

0. 修复并提交当前 loader WIP（止住启动失败与异常隔离）。
1. 正确性：命令参数、Outgoing 过滤、插件身份与生命周期。
2. 一致性：事件 target、平台 id helper、LLM、配置/关停/日志、消息段。
3. 测试、CI、文档、清理旧计划。

每阶段结束运行 `npm run format && npm run check`；external 插件被 gitignore，其修改只留本机。全部代码编辑完成后再统一跑验证。

## 阶段 0：完成并提交 loader WIP

改 `src/core/plugin/loader.ts`：

- 把 `for (const pluginDirs of dirs)` 循环体中 `readYamlFile(meta)`、`import(absolute)`、`apply` 类型检查整体包进 `try/catch`。失败时 `logger.warn('插件加载失败，已跳过', { dir: pluginDirs.dir, entry: pluginDirs.entry }, error)` 并 `continue`（已通过 `fs.access` 的入口仍可能在 import 期失败）。
- 实例循环区分显式配置与默认实例：

```ts
const configured = instances[meta.Name]
const explicit = configured !== undefined
const entries = explicit ? [...configured] : [{ id: meta.Name }]
```

- 配置校验放在每个实例内，失败时跳过该实例而不是让 `pluginLoader` 抛出：

```ts
const { id, ...rawConfig } = entry
let config: unknown = rawConfig
if (isZodSchema(schema)) {
    try {
        config = schema.parse(rawConfig)
    } catch (error) {
        logger.warn(
            explicit ? '插件配置无效，已跳过' : '插件未配置，已跳过',
            { name: meta.Name, id },
            error,
        )
        continue
    }
}
```

- 删除 loader 顶部未使用的 `import z from 'zod'`；`isZodSchema` 留在 `src/core/plugin/utils.ts`。
- 约定写入 `AGENTS.md` 插件章节：插件模块可选导出 `Schema`（zod schema，校验去掉 `id` 后的实例 config）；显式配置校验失败跳过实例并告警；未导出 `Schema` 时 config 原样透传；需要必填配置的插件在未配置时跳过默认实例并告警。
- 将 `src/core/plugin/loader.ts` 与 `src/core/plugin/utils.ts` 一并提交。

验证：临时脚本（仓库根 `probe.ts`，跑完删除）：

```ts
import { PerlinaBotLogger } from '@core/logger'
import { pluginLoader } from '@core/plugin/loader'

const log = new PerlinaBotLogger('t', 'error')
const picked = await pluginLoader(
    'External-Plugin',
    { ExamplePlugin: [{ id: 'dup' }, { id: 'dup' }] } as any,
    log,
)
console.log('count=' + picked.filter((p) => p.name === 'ExamplePlugin').length)
```

预期：告警“插件实例 id 重复，已跳过”与 LLM/SnowLuma/Tencent 未配置跳过，最后 `count=1`，不抛错。再验证坏插件目录（临时放 `src/plugin/external/Bad/{meta.yaml,main.ts}` 抛出 import 错）只告警并跳过，随后删除临时目录。

## 阶段 1：正确性修复

### 1.1 命令参数进入 handler context

- `src/core/event/context.ts`：
    - 增加 `readonly #command?: PerlinaBotCommandMatch`（`import type { PerlinaBotCommandMatch } from '@core/command'`，纯类型导入避免运行期循环）。
    - 构造函数改为 `(event: TEvent, sender: PerlinaBotMessageSender, command?: PerlinaBotCommandMatch)`。
    - 增加只读 getter：`args(): readonly string[]`（返回 `#command?.args ?? []`）、`commandPath(): readonly string[]`、`commandPlugin(): string | undefined`（`#command?.node.plugin`）。
    - 增加 `withCommand(match: PerlinaBotCommandMatch)`：`return new PerlinaBotEventContext(this.event, this.#sender, match)`，保持泛型 `TEvent`。
- `src/core/event/dispatcher.ts:136`：`handler(context.withCommand(match).narrow<PerlinaBotMessageEvent>())`；`#execute` 已有 `match` 与 `event`。
- handler 类型 `PerlinaBotHandler` 不变，插件从 `context.args` 读取；`lookup` 现有按 `.`/空格切分的行为不变（新参数解析器留给 Futures）。
- 更新 `AGENTS.md` 命令章节：说明 `.subcommand` 解析后剩余 token 作为 `context.args`，子命令未知 token 不回退父 handler。

验证：临时脚本注册 `ping` handler，dispatch `message.text = '/ping a b.c'`，handler 打印 `context.args` 应得 `['a','b','c']`、`context.commandPath` 为 `['ping']`。

### 1.2 Outgoing 事件前置过滤

- `src/core/event/dispatcher.ts` 的 `dispatch` 开头（middleware 之前）加：

```ts
if (event.event_type === 'Message' && event.direction === 'Outgoing') return
```

- 删除后段 `:106` 的 Outgoing 判断。
- 更新 `AGENTS.md:30` 与 `README.md` 事件处理章节：“Outgoing 消息在分发前被忽略，不进入中间件、事件订阅与命令匹配”。适配器仍可照旧约定上报 Outgoing，但核心不再分发（SnowLuma 的两处 Outgoing emit 保留或后续精简）。
- 注意 middleware 若未来需要观察出站消息，另开 `onOutgoing` 显式接口，不在此回退。

验证：临时脚本注册一个 middleware、一个 `on('Message')` 订阅与一个命令 handler，dispatch `direction: 'Outgoing'` 的 `/ping`，三者都不执行。

### 1.3 插件归属 key 与去重

- `src/core/plugin/host.ts` setup 遍历时计算 `const pluginKey = `${item.name}:${item.id}``，新增 `const seen = new Set<string>()`；重复 `pluginKey` 时 `logger.warn('插件实例标识重复，已跳过', { plugin: pluginKey })` 并 `continue`。
- `src/core/plugin/context.ts`：
    - 构造函数改为 `(id, pluginKey, dispatcher, adapters, logger)`；`readonly id` 仍为实例 id（对插件配置与 `platform.name` 兼容），`readonly key` 为 `pluginKey`。
    - `command`/`adapter`/`middleware`/`on` 调用 dispatcher/adapters 时传 `this.key` 作为 plugin 归属，日志/冲突告警据此区分不同插件的同名实例。
- 验证：注册两个插件，实例 id 均为 `x`、插件名不同，各自注册同名命令；告警字段 `owner`/`plugin` 应为 `PluginA:x`/`PluginB:x`。

### 1.4 插件生命周期 onStop

- `src/core/plugin/context.ts`：`PerlinaBotPluginContextInter` 增加 `onStop(handler: () => void | Promise<void>): void`；类内 `#cleanups: (() => void | Promise<void>)[] = []`，实现 push；增加 `async clean()`：倒序执行 `#cleanups`（`try/await/catch` 由 host 统一守卫）。
- `src/core/plugin/host.ts`：增加 `#contexts: PerlinaBotPluginContext[] = []`；`setup` 创建 ctx 后先 `this.#contexts.push(ctx)` 再 `guard` 调用 `item.plugin`（初始化失败也保留已注册清理项）。`stop` 改为：

```ts
async stop() {
    await this.#adapters.stop()
    const contexts = [...this.#contexts].reverse()
    this.#contexts.length = 0
    for (const ctx of contexts) {
        try {
            await guard({ scope: 'Plugin-Clean', plugin: ctx.key }, () => ctx.clean())
        } catch (error) {
            this.#logger.error('插件清理失败', { plugin: ctx.key }, error)
        }
    }

    this.#setup = false
}
```

- 更新 `AGENTS.md` 插件上下文 API：`ctx.onStop()` 在适配器停止后倒序执行。

验证：注册一个插件在 `ctx.onStop` 写入标记并抛错，另一个写标记；`await host.stop()` 后两者均执行、异常只告警日志，`host.stop()` 再调一次不重复执行。

## 阶段 2：一致性补齐

### 2.1 事件 target 归一化与 message_id 可省略

- `src/core/types/basic/base.ts`：`PerlinaBotMessageTarget.message_id` 改为可选 `message_id?: string`。
- `src/core/event/context.ts` 的 `target` 改为穷举：
    - `Message`：保持现状。
    - `Notice`：有 `session` 字段（`Message-Recall`/`Message-Reaction`）走现有 `'session' in event` 分支；群通知（含 `group`）返回 `session: { type: 'Group', group }`，不填 `message_id`。
    - `Request`：含 `group` 返回 Group session；`Friend-Add`（含 `user`）返回 `{ type: 'Private', user }`。
    - `Meta`：返回 `undefined`（`reply()` 抛“当前事件没有可回复的会话”）。
    - 用类型守卫（可复用 `src/core/types/events/utils.ts`）收窄，避免 `in` 判型散落。
- 适配器同步：SnowLuma `send` 未用 `target.message_id`，无需改；Tencent `send` 仅在 `target.message_id !== undefined` 时传 `msgId: unqualify(target.message_id)`（若 QQ SDK 类型要求 `msgId` 必填，则查 SDK 后保留必填并回退：群通知不提供 `reply` target，改由用户显式传新建 target）。

验证：为 Message(Group/Private)、Group Notice、Friend-Add Request、Meta 各构造 context，断言 `target` 结果与 `reply()` 抛错行为。

### 2.2 平台 id helper 下沉与统一

- 新增 `src/core/helpers/platform.ts`（从 `helpers/index.ts` 导出）：
    - `qualifyId(platform, id: string | number): string` → `${platform.type}:${platform.name}:${id}`。
    - `unqualifyId(platform, id: string): string`：前缀不匹配抛 `PerlinaBotSendError`（与 Tencent 现有行为一致）。
    - `platformKey(platform)`：从 `src/core/adapter/registry.ts` 移入；registry 改为从 `@core/helpers` 导入并保持不变的外部导出路径（如需兼容）。
- `src/core/types/basic/base.ts`：`Platform` 增加 `'TencentOfficialBot'`，保留 `(string & {})` 逃逸。
- `SnowLumaAdapter/main.ts:121-130`：删除本地 `qualifyId`/`stripPlatformPrefix`，改用核心 helper；发送方向转换（`at`/`reply`）与 `parseSnowLumaId` 改用严格 `unqualifyId`，前缀不合法时抛 `PerlinaBotSendError` 而非原样透传。
- `TencentOfficialBotAdapter/main.ts:20-28`：删除本地 `qualify`/`unqualify`，改用核心 helper。
- 验证：临时脚本断言 `qualifyId`→`unqualifyId` 往返、错前缀抛 `PerlinaBotSendError`。

### 2.3 LLM 插件（external，本机修改）

改 `src/plugin/external/LLM/main.ts`：

- Schema 增加 `groups: z.array(z.string()).optional().default([])` 与 `maxHistory: z.number().optional().default(20)`；删除硬编码 `'582291817'`；群判断用 `groups.includes(unqualifyId(context.event.platform, group_id))`。
- `ctx.on('Message', ...)` 开头过滤 `direction === 'Outgoing'` 与 `sender.user_id === self_id`，不写入历史；仅 Incoming 进入。
- 历史条目改为 `{ role: 'user' | 'assistant', content: string }`（`ModelMessage` 形状），不再在请求时用 sender===self 猜角色；每次 push 后 `slice(-maxHistory)`；流式回复结束后把合并回复以 assistant 角色写回历史；失败时不写。
- 触发规则：私聊所有 Incoming 消息均回复；群聊要求 `groups` 命中且存在 `at` self 段。
- 日志（配合 2.5 的 `ctx.logger`）：请求开始/结束用 debug/info；catch 中 `ctx.logger.error('LLM 请求失败', error)` 后再回复失败文案（去掉硬编码数字，文案保持中文）。
- 同步本机 `data/config/bot.config.yaml` 的 LLM 实例加入 `groups`（gitignored，可选）。

验证：无真实 API 环境下至少用假 `ctx.on` 回调调用插件逻辑的分支（可将消息判定抽成纯函数便于测试），验证 outbound 不入历史、私聊不要求 `at`、超 `maxHistory` 截断。

### 2.4 配置路径、关停与日志

- `src/core/config/schema.ts`：增加 `log: z.object({ level: z.enum(['debug','info','warn','error']).optional() }).optional()`。
- `src/app.ts`：
    - 配置路径改为 `process.env.PERLINA_CONFIG || 'data/config/bot.config.yaml'`（若 `process.argv` 可用则支持 `process.argv[2]` 覆盖；按 NodeJS 类型确认后写入）。
    - 读取配置后若 `config.log?.level` 存在，用该级别重新构造 `rootLogger`，再传给 pluginLoader/Kernel；启动失败 catch 仍用默认 logger 记录。
    - 信号守卫：`let stopping = false`；handler 内若 `stopping` 返回否则置 true；在 `Kernel` 构造之后、`await Kernel.start()` 之前注册信号；`shutdown` 中保持 `Kernel.stop()` 与 `process.exitCode = 1` 逻辑。超时强退留给 Futures。
- `src/core/logger/logger.ts`：前缀加毫秒时间戳 `[${Date.now()}][${level}][${this.name}]`；保持 `level` 过滤与 `child` 复用；字段对象直接展开输出（结构化 JSON 留给 Futures）。
- `src/core/plugin/context.ts`：接口增加 `readonly logger: PerlinaBotLogger`；host 创建 context 时传 `this.#logger.child(pluginKey)`；LLM/Tencent 改用 `ctx.logger`；Tencent `bot.start().catch` 内 `ctx.logger.error('Tencent 机器人运行失败', error)`。
- `src/core/helpers/message.ts:28-30`：`unknown` 段用 `typeof raw === 'string' ? raw : JSON.stringify(raw)`，避免 `[object Object]`。

验证：`npm run check`；配置指定 `log.level: 'debug'` 与 `PERLINA_CONFIG` 路径各跑一次临时脚本确认日志级别与路径生效。

## 阶段 3：测试、CI、文档、清理

- vitest：确认 vitest 配置文件名/别名支持；若不能读 `tsconfig` 别名，则测试内用相对路径导入（`../../src/...`）或在 vitest 配置补 alias。新增：
    - `test/command/router.test.ts`：顶层/子命令解析、未知 token 不回退、冲突告警（用假 logger 捕获）。
    - `test/event/dispatcher.test.ts`：Outgoing 前置过滤、middleware stopPropagation、notify 异常隔离、命令 args 传递。
    - `test/event/context.test.ts`：各事件 target 与 `reply()` 抛错。
    - `test/adapter/registry.test.ts`：重复平台注册跳过、start 失败不计入 size、stop 倒序调用 dispose。
    - `test/helpers/platform.test.ts`：qualify/unqualify 往返与错前缀抛错；`test/plugin/utils.test.ts`：`isZodSchema`。
    - 测试不依赖 external 插件与网络；假 logger 可用最小对象实现 `warn/error/info/debug/child`。
- `.github/workflows/ci.yaml`：在门禁类型检查后增加 `npx vitest run` 步骤。
- 文档：
    - `AGENTS.md`：更新 Outgoing 分发前过滤、Schema 导出约定、`ctx.args`/`ctx.onStop`/`ctx.logger`、配置路径 env 与 `log.level`、测试运行方式；保留现有架构说明并修正过时描述。
    - `README.md`：补插件 API 摘要（meta.yaml、Schema、ctx、事件订阅、命令参数）、配置项 `log.level` 与 `PERLINA_CONFIG`、命令参数/生命周期说明。
    - 删除已完成入库的 `CODE_REVIEW_FIXES_PLAN.md`；本计划在全部落实并验证后同样删除或归档到文档。
- 更新 `data/config/bot.config.example.yaml`（若新增 log 示例保持可选，不强制写）。

## Futures（后续方向，本计划不实现）

- 完整事件总线：Notice/Request/Meta 生产与内置处理（入群请求、撤回、反应）；Meta 的 Lifecycle/Heartbeat/Status 调度器；middleware/notify 的优先级、排序、一次性订阅与卸载；事件 trace id。
- 命令框架：引号/旗标/提及解析的独立参数解析器、权限/角色/白名单、冷却限流、别名、帮助生成与本地化。
- 消息能力模型：`PerlinaBotAdapter` 能力声明；按平台能力渲染卡片/Markdown/转发/媒体；编辑、撤回、反应、typing 等动作 API。
- 跨平台身份与会话：用户/群目录缓存、会话抽象、跨平台桥接、多账号；拆分“回复目标”和“新会话目标”。
- 插件生态：清单化元数据与配置 Schema 全量接入、依赖安装脚本、热重载、插件状态/持久化 API、版本化分发。
- 存储：会话与 LLM 历史落盘、窗口/摘要/索引、缓存与限流。
- 运行时运维：配置热重载、密钥环境插值、适配器失败指数退避重启与健康检查、优雅关停超时、Docker/systemd 配方、健康端点/指标、JSON 结构化日志与文件 sink。
- 质量与文档：端到端假平台测试床、插件作者指南/命令/配置参考自动生成。

## Verification

全部编辑完成后统一执行：

1. `npm run format && npm run check`：类型与格式全绿。
2. 阶段 0、1.1、1.2、1.3、1.4、2.1、2.2、2.4 的临时探针脚本逐项通过，脚本用完删除。
3. `npx vitest run`：新增测试全绿。
4. 回归：`git status --short` 仅应包含计划涉及的跟踪文件；external 与 `data/config/bot.config.yaml` 的改动不出现在 git；确认 `CODE_REVIEW_FIXES_PLAN.md` 已删除、临时探针文件无残留。

## Assumptions & contingencies

- Tencent QQ SDK 的 `sendText` 参数 `msgId` 若类型必填，则 `message_id` 可选化不能直接删字段；需查 SDK 后决定：要么 SDK 接受 `undefined`，要么保留 `message_id` 必填并让 Notice/Request 不提供 reply target（显式新建 target），在实现前先确认 `@tencent-connect/qqbot-nodejs` 类型。
- LLM `groups` 存储未限定原始群 id；写入前统一用 `unqualifyId(event.platform, group_id)` 比较。若群 id 非数字，仍作为字符串比较。
- `Schema` 导出约定只影响后续插件；现有外部插件 SnowLuma/Tencent 未导出 `Schema` 时实例 config 仍由插件内部 `schema.parse` 校验，可后续补 `export const Schema = schema` 并走 loader 统一校验。
- external 插件与真实 API 无法离线端到端验证；仅以 `check:type`、纯函数单测/假 ctx 探针覆盖。不要在未配置真实凭据时运行 `npm start`。
- 新增日志级别与 env 路径遵循仓库 TypeScript 写法（`process.env`、`Date.now()`）；若 `process.argv` 与 NodeJS 类型不符，仅保留 `PERLINA_CONFIG` 环境变量覆盖。
- 测试引入需确认 vitest 配置与 CI Node 22 兼容；若 vitest 仍无法解析路径别名，则测试一律相对导入，不改 tsconfig 的 paths。
