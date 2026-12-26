import { PerlinaBotBasicConfigSchema } from './schema'
import { readYamlFile } from '@core/helpers'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { z } from 'zod'

const __dirname = fileURLToPath(path.dirname(import.meta.url))

export async function configLoader(configPath: string) {
    return readYamlFile(configPath, PerlinaBotBasicConfigSchema)
}
const basedir = path.join(__dirname, '..', '..', '..', 'data', 'plugin')
export async function pluginConfigLoader(plugin: string, schema?: z.ZodType) {
    const configPath = path.join(basedir, `${plugin}.config.yaml`)
    if (!fs.existsSync(configPath)) {
        if (schema)
            throw new Error(`The config of plugin ${plugin} don't existing`)
        return undefined
    }
    return readYamlFile(configPath, schema)
}
