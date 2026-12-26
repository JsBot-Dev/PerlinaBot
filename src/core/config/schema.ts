import z from 'zod'

export const PerlinaBotBasicConfigSchema = z.object({
    plugin: z
        .object({
            command: z
                .object({
                    prefix: z
                        .array(z.string())
                        .min(1)
                        .optional()
                        .default(['/']),
                    // prefix: z.string().min(1).optional().default('/'),
                })
                .optional()
                .default({ prefix: ['/'] }),
        })
        .optional()
        .default({ command: { prefix: ['/'] } }),
})
export type PerlinaBotBasicConfig = z.infer<typeof PerlinaBotBasicConfigSchema>
