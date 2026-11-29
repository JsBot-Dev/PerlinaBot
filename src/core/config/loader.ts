import { readYamlFile } from '@core/helpers'
import type { PerlinaBotLogger } from '@core/logger'
import { PerlinaBotBasicConfigSchema } from './schema'

export async function configLoader(
    configPath: string,
    logger?: PerlinaBotLogger,
) {
    logger?.debug('读取配置文件', { path: configPath })
    const config = await readYamlFile(configPath, PerlinaBotBasicConfigSchema)
    logger?.debug('配置文件解析完成')
    return config
}
