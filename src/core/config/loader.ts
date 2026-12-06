import { readYamlFile } from '@core/helpers'
import { PerlinaBotBasicConfigSchema } from './schema'

export async function configLoader(configPath: string) {
    return readYamlFile(configPath, PerlinaBotBasicConfigSchema)
}
