import { config } from 'zod/v4/core'

// Zod would try `eval` to get faster, which the Content Security Policy forbids.
config({ jitless: true })
