import { configLoader } from '@core/config'
import { PerlinaBotKernel } from '@core/kernel'
import { pluginLoader } from '@core/plugin/loader'
import { PerlinaBotLogger } from './core'

const rootLogger = new PerlinaBotLogger('PerlinaBot')

try {
    const config = await configLoader('data/config/bot.config.yaml')

    const loadLogger = rootLogger.child('Plugin:Load')
    const bundledPlugins = await pluginLoader(
        'Bundled-Plugin',
        config.plugins,
        loadLogger,
    )
    const externalPlugins = await pluginLoader(
        'External-Plugin',
        config.plugins,
        loadLogger,
    )
    const plugins = [...bundledPlugins, ...externalPlugins]
    const Kernel = new PerlinaBotKernel({
        config,
        logger: rootLogger,
        plugins,
    })

    await Kernel.start()
    const summary = Kernel.summary
    rootLogger.info(
        `启动 pid=${process.pid} node=${process.version} plugins=${summary.plugins} commands=${summary.commands} adapters=${summary.adapters}`,
    )

    const shutdown = async (signal: NodeJS.Signals) => {
        try {
            await Kernel.stop()
            rootLogger.info(`已停止 signal=${signal}`)
        } catch (error) {
            rootLogger.error('关闭失败', error)
            process.exitCode = 1
        }
    }

    process.once('SIGINT', () => void shutdown('SIGINT'))
    process.once('SIGTERM', () => void shutdown('SIGTERM'))
} catch (error) {
    rootLogger.error('PerlinaBot 启动失败', error)
    process.exitCode = 1
}
