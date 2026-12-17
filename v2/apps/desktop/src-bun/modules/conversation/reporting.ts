import {
  askShape,
  setActivityShape,
} from '@bun/modules/conversation/reporting.schemas'
import type {
  AskQuestion,
  DraftRecord,
  TranscriptRecord,
} from '@bun/shared/transcript'
import type { AcpxHostTool, AcpxHostToolSchema } from 'acpx-ai-provider'
import { z } from 'zod'

/**
 * The two things an agent can do that replying cannot.
 *
 * Everything the person reads is the agent's own reply, so there is no tool
 * for saying things and no vocabulary to learn. What is left is the pair that
 * prose has no way to express: stopping to wait for an answer, and labelling
 * the indicator while the person waits.
 *
 * This file is the contract, not documentation of it. The descriptions below
 * are the only channel that reaches the model on every runtime: codex
 * advertises `sessionCapabilities.systemPrompt: false`, so a system prompt
 * cannot be relied on to carry any of this. Treat the wording as code.
 */

/**
 * What the tools need from the turn they are running inside.
 *
 * Passed in rather than imported, so the contract can be exercised against a
 * fake without a session, a provider or an agent process.
 */
export interface ReportingContext {
  /** Writes the block and gives it its place in the order. */
  append: (draft: DraftRecord) => TranscriptRecord
  /** Waits for the person's answers to an `ask` block, or throws on abort. */
  awaitAnswers: (
    recordId: string,
    signal: AbortSignal,
  ) => Promise<Record<string, readonly number[]>>
  /** Changes what the live indicator says, without writing a block. */
  setActivity: (text: string) => void
}

/** Zod gives the typing and the validation; the agent is given JSON Schema. */
function schemaOf(shape: z.ZodType): AcpxHostToolSchema {
  return z.toJSONSchema(shape, {
    target: 'draft-7',
    io: 'input',
  }) as AcpxHostToolSchema
}

/**
 * Parses the arguments again on our side of the provider.
 *
 * The provider already checks them against the same schema, which is what
 * stops a number arriving where a string was declared. This second parse is
 * not for that: it is what turns `Record<string, unknown>` into a typed
 * value, so the block written to the transcript has the shape the renderer
 * compiles against rather than whatever got through.
 */
function parsed<T extends z.ZodType>(shape: T, input: unknown): z.infer<T> {
  return shape.parse(input)
}

export function reportingTools(
  ctx: ReportingContext,
): Record<string, AcpxHostTool> {
  return {
    ask: {
      description:
        'Ask the person one to four questions and wait for the answers. ' +
        'This is the only tool that blocks: it does not return until they ' +
        'reply, so call it when you genuinely cannot carry on without an ' +
        'answer, and not to confirm something you already know. A question ' +
        'you can carry on without belongs in your reply instead. The return ' +
        'value is their choices, by question index.',
      inputSchema: schemaOf(askShape),
      execute: async (input, { abortSignal }) => {
        const { questions } = parsed(askShape, input)
        const record = ctx.append({
          kind: 'ask',
          questions,
          answers: null,
        })
        const answers = await ctx.awaitAnswers(record.id, abortSignal)
        return describeAnswers(questions, answers)
      },
    },

    set_activity: {
      description:
        'Say what you are doing right now, in a few words. This is not a ' +
        'message: it replaces the label beside the working indicator. Call ' +
        'it every time you start a different piece of work, and before ' +
        'anything that will take a while. During a long turn this label is ' +
        'the only thing the person has to look at, so a stale one reads as ' +
        'the app having hung.',
      inputSchema: schemaOf(setActivityShape),
      execute: (input) => {
        ctx.setActivity(parsed(setActivityShape, input).text)
        return 'noted'
      },
    },
  }
}

/**
 * The answers, in words rather than indices.
 *
 * The agent chose the option labels, but it did not choose their order in its
 * own context window, and handing back `{"0":[1]}` makes it count. Returning
 * the text it wrote is both unambiguous and cheaper to reason about.
 */
function describeAnswers(
  questions: readonly AskQuestion[],
  answers: Record<string, readonly number[]>,
): string {
  const lines = questions.map((question, index) => {
    const picked = answers[String(index)] ?? []
    const labels = picked.map((at) => question.options[at] ?? `#${at}`)
    return `${question.q} ${labels.length > 0 ? labels.join(', ') : '(no answer)'}`
  })
  return lines.join('\n')
}

/** The tool names, for the brief and for a test that the two agree. */
export const REPORTING_TOOL_NAMES = ['ask', 'set_activity'] as const
