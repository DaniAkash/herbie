import { describe, expect, test } from 'bun:test'
import { reportingTools } from '@bun/modules/conversation/reporting'
import type { Db } from '@bun/modules/db/db'
import { routineTools } from '@bun/modules/routines/tools'

/**
 * A description is the only channel that reaches every runtime, so one naming
 * a tool the agent was never given is not a stale comment but an instruction
 * it cannot follow. The routine tools asked for cards for a while after the
 * cards were deleted.
 */

const RETIRED = [
  'show_work',
  'show_tasks',
  'show_code',
  'show_context',
  'show_insight',
  'recommend',
  'explain',
]

function hostTools(): { name: string; description: string }[] {
  const tools = {
    ...reportingTools({
      append: () => ({}) as never,
      awaitAnswers: () => Promise.resolve({}),
      setActivity: () => {},
    }),
    ...routineTools({ db: {} as Db, agentId: 'a1' }),
  }
  return Object.entries(tools).map(([name, tool]) => ({
    name,
    description: tool.description ?? '',
  }))
}

describe('what the tools tell the agent', () => {
  test('every tool a description names is one the agent was given', () => {
    const tools = hostTools()
    const exposed = new Set(tools.map((tool) => tool.name))
    const offences: string[] = []

    for (const { name, description } of tools) {
      // Every tool here is snake_case, so a snake_case word in prose is a
      // tool name, and one nobody exposes is an instruction to call
      // something that does not exist.
      for (const word of description.match(/\b[a-z]+(?:_[a-z]+)+\b/g) ?? []) {
        if (!exposed.has(word)) offences.push(`${name} names ${word}`)
      }
    }

    expect(offences).toEqual([])
  })

  test('no description still asks for a block that was deleted', () => {
    const offences: string[] = []

    for (const { name, description } of hostTools()) {
      for (const retired of RETIRED) {
        if (description.includes(retired)) {
          offences.push(`${name} still asks for ${retired}`)
        }
      }
    }

    expect(offences).toEqual([])
  })
})
