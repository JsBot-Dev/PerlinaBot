import z from 'zod'
export const PerlinaBotPluginInstanceConfigSchema = z
    .object({
        id: z.string().min(1),
    })
    .catchall(z.unknown())
export const PerlinaBotBasicConfigSchema = z.object({
    plugin: z
        .object({
            command: z
                .object({
                    prefix: z.string().min(1).optional().default('/'),
                })
                .optional()
                .default({ prefix: '/' }),
        })
        .optional()
        .default({ command: { prefix: '/' } }),
    plugins: z
        .record(z.string(), z.array(PerlinaBotPluginInstanceConfigSchema))
        .optional()
        .default({}),
})
export type PerlinaBotBasicConfig = z.infer<typeof PerlinaBotBasicConfigSchema>
