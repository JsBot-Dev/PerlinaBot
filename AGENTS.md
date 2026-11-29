# AGENTS.md

PerlinaBot 是一个 ESM TypeScript 聊天机器人框架。源码由 `tsx` 直接运行；没有构建/产出步骤，也没有 `dist/`。不要引入打包器或转译流程。

## 环境与命令

请在仓库根目录执行所有命令。`tsconfig` 路径别名、配置路径和插件发现都相对于当前工作目录；从其他目录启动 `src/app.ts` 会报 `Cannot find package '@core/...'`。

```bash
cp data/config/bot.config.example.yaml data/config/bot.config.yaml  # 必需；已被 gitignore
npm run dev         # tsx watch src/app.ts
npm start           # tsx src/app.ts
npm run check       # 先 check:type，再 check:format
npm run check:type  # tsc --noEmit
npm run check:format
npm run format      # 遵循 .gitignore，会跳过 data/ 和 src/plugin/external/
npm run format:all  # 只读取 .prettierignore，因此也会格式化上述被 gitignore 的目录
LOG_LEVEL=debug npm run dev  # 日志级别 debug/info/warn/error，默认 info
```

- 没有 ESLint 或 lint 脚本；`npm run check` 是完整校验。
- 已安装 Vitest，但 `test/` 仍为空，也没有 Vitest 配置。`npm test` 默认进入 watch 模式；一次性运行用 `npx vitest run`，单个测试用 `npx vitest run test/foo.test.ts -t 'name'`。
- Vitest 不会读取 `tsconfig` 的路径别名，测试里的 `@core/*` 导入会失败；请用相对路径，或补充 alias 配置。
- CI（`.github/workflows/ci.yaml`，push 到 `main`，Node 22）运行 `npm ci`、`check:format`、`check:type`；不运行测试。

## 架构

- `src/app.ts` 的启动流程：`configLoader` -> 分别对 bundled 和 external 插件执行 `pluginLoader` -> `Host.setup()` -> `Kernel.start()` -> 注册 `Host.onEvent` -> `Host.start()`；SIGINT/SIGTERM 会停止 kernel 和 host。
- `src/core/kernel` 只是 `src/core/event/eventline.ts` 的薄封装。事件线仍串行处理（一次一个事件）；5 秒超时只会中止 signal，不会抢占忽略该 signal 的 handler；`stop()` 会丢弃队列并最多等 5 秒。不要假设 `docs/plan/PLAN.md` 的阶段 B 已实现。
- `docs/plan/PLAN.md` 是路线图，不是当前 API；阶段 A 已完成，B/C/D 未完成。`host.ts` 仍负责命令路由、适配器注册、中间件和事件处理；计划中的 `adapter/registry.ts`、`command/router.ts` 等尚不存在。
- 只有 `Message` 事件会进入命令分发；`Outgoing` 消息在命令匹配前被忽略，`Notice`、`Request`、`Meta` 仍是 TODO。命令匹配只使用第一个 `text` 段。
- `src/core/types/` 是领域模型（事件、消息段、会话），不是 TypeScript 的环境类型声明。
- 别名：`@/*` -> `src`，`@core/*` -> `src/core`。

## 插件

- 发现路径：`src/plugin/bundled/*/meta.yaml` 和 `src/plugin/external/*/meta.yaml`；每个目录还需要 `main.ts`。`meta.yaml` 字段：`Name`（必填）、`MaxInstance`、`Export`（默认 `apply`）。该导出必须是函数，调用形式为 `(ctx, config)`。
- 命令：`ctx.command('name')` 中的名字不含配置前缀（`plugin.command.prefix`，默认 `/`），可接 `.subcommand()`，最后用 `.handler((event, context) => ...)`。`context.reply()` 接受字符串、消息段数组或 `chain()`。
- 命令输入按 `.` 或空格拆分；只检查第一个 `text` 段。叶子节点把剩余 token 作为 `args`；有子命令的节点遇到未知 token 会直接不匹配，不再回退到父节点 handler。
- 适配器：`ctx.adapter({ platform, start, send })`。标识为 `${platform.type}:${platform.name}`；重复标识在启动时告警并跳过。`start` 可以返回 dispose 函数。
- 配置：`plugins: { PluginName: [{ id, ...config }] }`，键是 meta 的 `Name`，`id` 必填。发现即加载：省略某个插件会加载一个默认实例（id 为 `Name`，config 为空）；显式写 `[]` 则完全不加载该插件。实例数超过 `MaxInstance` 会被截断并告警。
- `data/**`（`*.example*` 除外）和 `src/plugin/external/*` 已被 gitignore。本地配置和外部插件不会出现在 git 中；不要把它们当作无用文件删除。
- 根 `package.json` 只把 `src/plugin/bundled/*` 声明为 workspace；bundled 插件如需第三方依赖，要在插件目录放 `package.json` 后在根目录安装。external 插件的依赖不会被根安装自动处理。

## 代码风格

- Prettier：4 空格、单引号、不加分号、80 列，并启用 `prettier-plugin-padding-lines`（会插入空行）。先运行 `npm run format`，再运行 `npm run check`。
- TypeScript 在 strict 之外还开启了 `exactOptionalPropertyTypes`、`noUncheckedIndexedAccess` 和 `verbatimModuleSyntax`。类型导入请用 `import type`，不要把 `undefined` 赋给可选属性。
- 文档（`README.md`、`docs/plan/PLAN.md`）使用中文；新文档也请用中文。运行时消息中英文混用。代码标识符使用英文。
