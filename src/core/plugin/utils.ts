import type { z } from 'zod'

export function isZodSchema(raw: unknown): raw is z.ZodType {
    return (
        typeof raw === 'object' &&
        raw !== null &&
        '_zod' in raw &&
        typeof raw['_zod'] === 'object' &&
        raw['_zod'] !== null &&
        'def' in raw['_zod']
    )
}
