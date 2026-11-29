import z from 'zod'
export const PerlinaBotPluginInstanceConfigSchema = z
    .object({
        id: z.string().min(1),
    })
    .catchall(z.unknown())
export const PerlinaBotBasicConfigSchema = z.object({
    eventline: z
        .object({
            concurrency: z.number().int().min(1).optional().default(4),
            timeoutMs: z.number().int().min(1).optional().default(5_000),
            queueLimit: z.number().int().min(1).optional().default(1_000),
            dropPolicy: z
                .enum(['oldest', 'newest'])
                .optional()
                .default('oldest'),
        })
        .optional()
        .default({
            concurrency: 4,
            timeoutMs: 5_000,
            queueLimit: 1_000,
            dropPolicy: 'oldest',
        }),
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
