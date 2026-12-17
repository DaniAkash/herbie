import type { DraftRecord } from '@bun/shared/transcript'

/**
 * One thread that exercises the renderer rather than a vocabulary.
 *
 * The agent replies in markdown, so what is worth covering is what markdown
 * can be: headings, lists, a table, a fenced block, a quote and a link. The
 * question and the permission are here too, because those are the only two
 * blocks that are not prose and the only two the person can act on.
 */
export const POSTMAN_THREAD: readonly DraftRecord[] = [
  { kind: 'user', text: 'Draft today’s posts from what I shipped this week.' },
  { kind: 'turn.start' },
  { kind: 'activity', text: 'Reading the feed', phase: 'working' },
  {
    kind: 'say',
    text: `Five drafts are ready. **Two are worth posting as they are**, and the other three need an angle before they would read well cold.

### The two that work

1. The retry backoff, because the before and after is one number.
2. The migration rename, because everyone has made that mistake.

### The three that do not

| Draft | Why it is weak |
| --- | --- |
| Sidecar port change | Nobody outside the project knows what the sidecar is |
| Test helper cleanup | True, and not interesting |
| Dependency bump | No story unless something broke |

Nothing is queued and nothing is published. The drafts are in [this week's file](https://github.com/DaniAkash).`,
  },
  { kind: 'turn.end', reason: 'stop' },

  { kind: 'user', text: 'What did the retry change actually do?' },
  { kind: 'turn.start' },
  { kind: 'activity', text: 'Reading the retry path', phase: 'working' },
  {
    kind: 'say',
    text: `It backs off instead of hammering, and it gives up rather than running forever.

\`\`\`ts
export function nextDelay(attempt: number): number {
  if (attempt > MAX_ATTEMPTS) throw new GaveUp(attempt)
  return BASE_MS * 3 ** (attempt - 1)
}
\`\`\`

The cap is the part that matters. Without it a flapping endpoint kept one worker busy indefinitely, which is how the queue backed up on Tuesday.

> One thing to watch: the backoff is per request rather than per host, so twenty requests to the same dead host still make twenty attempts.`,
  },
  { kind: 'turn.end', reason: 'stop' },

  { kind: 'user', text: 'Quote post the first one. Hold the rest.' },
  { kind: 'turn.start' },
  {
    kind: 'permission',
    requestId: 'req_seed_1',
    toolName: 'Publish a post',
    detail: 'write',
    options: [
      { optionId: 'allow_once', name: 'Allow once', kind: 'allow_once' },
      { optionId: 'allow_always', name: 'Always allow', kind: 'allow_always' },
      { optionId: 'reject_once', name: 'Not this time', kind: 'reject_once' },
    ],
    decision: null,
  },
  { kind: 'turn.end', reason: 'stop' },

  { kind: 'user', text: 'Hold it. What would you lead with?' },
  { kind: 'turn.start' },
  {
    kind: 'ask',
    questions: [
      {
        q: 'Which opening reads better to you?',
        type: 'radio',
        options: [
          'The number first, then the cause',
          'The outage first, then the fix',
        ],
      },
    ],
    answers: null,
  },
  { kind: 'turn.end', reason: 'stop' },
]

/** A short thread per other agent, so the rail is not all empty. */
export const OTHER_THREADS: Readonly<Record<string, readonly DraftRecord[]>> = {
  ops: [
    {
      kind: 'say',
      text: 'Release notes are drafted. Nine merged pull requests, grouped into three themes.',
    },
  ],
  scout: [
    {
      kind: 'say',
      text: `Four pull requests are waiting on you, and two checks are still failing.

- \`#412\` and \`#415\` are one line each.
- \`#409\` has a conflict in the lock file.
- \`#401\` has been open eleven days.`,
    },
  ],
  inboxer: [
    {
      kind: 'say',
      text: 'Filed 23 messages. Four are flagged for you, the rest archived by rule.',
    },
  ],
  watchdog: [
    {
      kind: 'say',
      text: 'Could not reach the registry. I stopped before changing anything.',
    },
    {
      kind: 'error',
      text: 'Four attempts failed in a row. Pausing myself until you look.',
    },
  ],
  housekeeper: [
    { kind: 'say', text: 'Guanciale, pecorino, eggs, black pepper.' },
  ],
}
