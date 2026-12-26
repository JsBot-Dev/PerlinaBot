import type { PerlinaBotPlugin } from './types'
import fg from 'fast-glob'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { z } from 'zod'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
async function load(
    entry: string,
    reserved: boolean,
): Promise<PerlinaBotPlugin> {
    const module = await import(entry)
    const name = String(module['name'] ?? path.basename(path.dirname(entry)))
    const candidate = module['apply'] ?? module['default'] ?? module
    const apply =
        typeof candidate === 'function' ? candidate : candidate?.['apply']
    if (!apply || typeof apply !== 'function') {
        throw TypeError(`Invalid plugin ${name}`)
    }
    const schema = module['schema'] ?? module['Schema']
    if (!schema) return { name, apply, reserved }
    if (!(schema instanceof z.ZodType)) {
        throw TypeError(`Invalid plugin schema in ${name}`)
    }
    return { name, apply, schema, reserved }
}
export async function pluginLoader(): Promise<PerlinaBotPlugin[]> {
    const builtin = await fg('*/main.ts', {
        absolute: true,
        cwd: path.resolve(__dirname, '..', 'builtin'),
        ignore: ['**/node_modules/**', '**/*.d.ts'],
    })

    const external = await fg('*/main.ts', {
        absolute: true,
        cwd: path.resolve(__dirname, '..', '..', 'plugin'),
        ignore: ['**/node_modules/**', '**/*.d.ts'],
    })

    const plugins = []
    for (const pluginPath of builtin) {
        try {
            const plugin = await load(pluginPath, true)
            plugins.push(plugin)
        } catch {
            console.error(
                `Failed to load plugin ${path.basename(path.dirname(pluginPath))}.`,
            )
        }
    }
    for (const pluginPath of external) {
        try {
            const plugin = await load(pluginPath, false)
            plugins.push(plugin)
        } catch {
            console.error(
                `Failed to load plugin ${path.basename(path.dirname(pluginPath))}.`,
            )
        }
    }
    return plugins
}
