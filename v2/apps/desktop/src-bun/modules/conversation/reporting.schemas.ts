import { z } from 'zod'

/**
 * The argument shapes for the host tools, as zod.
 *
 * One source of truth, two consumers: the tool handler parses with these to
 * get a typed block, and the agent is handed `z.toJSONSchema` of the same
 * object so what it is told matches what is enforced. A hand-written JSON
 * Schema beside a zod type is two copies of a rule, and the one that drifts
 * is always the one the agent reads.
 *
 * Every object is `.strict()`, so an argument nobody declared is a rejected
 * call rather than a field silently dropped on the way to the transcript.
 */

export const askShape = z
  .object({
    questions: z
      .array(
        z
          .object({
            q: z.string().min(1).max(300),
            type: z
              .enum(['radio', 'check'])
              .describe('radio for one answer, check for several.'),
            options: z.array(z.string().min(1).max(120)).min(2).max(6),
          })
          .strict(),
      )
      .min(1)
      .max(4),
  })
  .strict()

export const setActivityShape = z
  .object({
    text: z
      .string()
      .min(1)
      .max(80)
      .describe('A short phrase, present tense, such as "Reading the feed".'),
  })
  .strict()
