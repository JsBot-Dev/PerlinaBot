import { configLoader } from '@core/config'
import { PerlinaBotKernel } from '@core/kernel'
import { PerlinaBotPluginHost } from '@core/plugin/host'
import { pluginLoader } from '@core/plugin/loader'
import { PerlinaBotLogger } from './core'

const rootLogger = new PerlinaBotLogger('PerlinaBot')

try {
    rootLogger.info('PerlinaBot 启动', {
        pid: process.pid,
        node: process.version,
    })

    const config = await configLoader(
        'data/config/bot.config.yaml',
        rootLogger.child('Config'),
    )
    rootLogger.info('配置加载完成', {
        plugins: Object.keys(config.plugins).length,
    })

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
    rootLogger.info('插件加载完成', {
        bundled: bundledPlugins.length,
        external: externalPlugins.length,
        total: plugins.length,
    })

    const Host = new PerlinaBotPluginHost(
        plugins,
        config,
        rootLogger.child('PluginHost'),
    )
    const Kernel = new PerlinaBotKernel({
        config,
        processor: Host,
        sender: Host,
        logger: rootLogger,
        eventTimeoutMs: config.eventline.timeoutMs,
    })

    await Host.setup()
    Kernel.start()
    Host.onEvent((event) => void Kernel.eventLine.push(event))
    await Host.start()
    rootLogger.info('PerlinaBot 启动完成')

    const shutdown = async (signal: NodeJS.Signals) => {
        rootLogger.info('收到退出信号，开始关闭', { signal })
        try {
            await Kernel.stop()
            await Host.stop()
            rootLogger.info('PerlinaBot 已停止')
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
