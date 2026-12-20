import fg from 'fast-glob'
import path from 'node:path'
import fs from 'node:fs/promises'
import { readYamlFile } from '@core/helpers'
import {
    PerlinaBotPluginMetaSchema,
    type PerlinaBotLoadedPlugin,
    type PerlinaBotPluginType,
} from './types'
import { pathToFileURL } from 'node:url'
import type { PerlinaBotBasicConfig } from '@core/config'
import type { PerlinaBotLogger } from '@core/logger'
import { isZodSchema } from './utils'

async function searchPlugins(
    pluginType: PerlinaBotPluginType,
    logger: PerlinaBotLogger,
) {
    const subDir = pluginType === 'Bundled-Plugin' ? 'bundled' : 'external'
    const files = await fg(`src/plugin/${subDir}/*/meta.yaml`, {
        absolute: true,
        onlyFiles: true,
    })
    const plugins: { dir: string; meta: string; entry: string }[] = []
    for (const file of files) {
        const dirname = path.dirname(file)
        const entry = path.join(dirname, 'main.ts')
        try {
            await fs.access(entry)
            plugins.push({
                dir: dirname,
                meta: file,
                entry: entry,
            })
        } catch (error) {
            logger.warn(
                '插件入口不可用',
                {
                    type: pluginType,
                    dir: dirname,
                    entry,
                },
                error,
            )
        }
    }

    return plugins
}

export async function pluginLoader(
    pluginType: PerlinaBotPluginType,
    instances: PerlinaBotBasicConfig['plugins'],
    logger: PerlinaBotLogger,
) {
    const dirs = await searchPlugins(pluginType, logger)
    const plugins: PerlinaBotLoadedPlugin[] = []
    for (const pluginDirs of dirs) {
        try {
            const meta = await readYamlFile(
                pluginDirs.meta,
                PerlinaBotPluginMetaSchema,
            )
            const absolute = pathToFileURL(pluginDirs.entry).href
            const module = await import(absolute)
            const apply = module[meta.Export]
            const schema = module['Schema']

            if (typeof apply !== 'function') {
                throw new TypeError(
                    `${absolute} 中的导出 ${meta.Export} 不是函数 `,
                )
            }

            const configured = instances[meta.Name]
            const explicit = configured !== undefined
            const entries = configured ? [...configured] : [{ id: meta.Name }]
            const limit = meta.MaxInstance ?? entries.length
            if (entries.length > limit) {
                logger.warn('插件实例数超出上限，已跳过多余实例', {
                    name: meta.Name,
                    limit,
                    configured: entries.length,
                })
            }

            const seen = new Set<string>()
            for (const entry of entries.slice(0, limit)) {
                if (seen.has(entry.id)) {
                    logger.warn('插件实例 id 重复，已跳过', {
                        name: meta.Name,
                        id: entry.id,
                    })
                    continue
                }

                seen.add(entry.id)

                const { id, ...rawConfig } = entry

                let config: unknown = rawConfig
                if (isZodSchema(schema)) {
                    try {
                        config = schema.parse(rawConfig)
                    } catch (error) {
                        logger.warn(
                            explicit
                                ? '插件配置无效，已跳过'
                                : '插件未配置，已跳过',
                            {
                                name: meta.Name,
                                id,
                            },
                            error,
                        )
                        continue
                    }
                }

                plugins.push({
                    name: meta.Name,
                    id,
                    plugin: apply,
                    config,
                })
            }
        } catch (error) {
            logger.warn(
                '插件加载失败，已跳过',
                {
                    type: pluginType,
                    dir: pluginDirs.dir,
                    entry: pluginDirs.entry,
                },
                error,
            )
        }
    }

    return plugins
}
