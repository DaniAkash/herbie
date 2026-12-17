/**
 * The conversation's record shapes, named once for both ends.
 *
 * A record is one line of an agent's transcript and one block in the thread.
 * The union is discriminated on `kind`, and the renderer switches on it
 * exhaustively, so a kind added here without a block to draw it is a build
 * failure rather than a gap in the thread.
 *
 * This lives in `shared/` rather than next to the runtime because a block's
 * payload is a component's props. The sidecar writes them and the webview
 * renders them, and nothing in between is allowed to reshape them.
 */

export interface AskQuestion {
  readonly q: string
  readonly type: 'radio' | 'check'
  readonly options: readonly string[]
}

/** An ACP permission option, carried through verbatim. */
export interface PermissionChoice {
  readonly optionId: string
  readonly name: string
  readonly kind: string
}

/** What every record carries, whoever wrote it. */
export interface RecordBase {
  /** Monotonic per agent, and the cursor both routes take. */
  readonly seq: number
  readonly id: string
  readonly at: string
  readonly turn: string
}

export type TranscriptRecord = RecordBase &
  (
    | { readonly kind: 'user'; readonly text: string }
    | { readonly kind: 'turn.start' }
    | {
        readonly kind: 'turn.end'
        readonly reason: 'stop' | 'cancel' | 'error'
        readonly usage?: { readonly used?: number; readonly size?: number }
      }
    | {
        readonly kind: 'activity'
        readonly text: string
        readonly phase: 'thinking' | 'working'
      }
    | {
        /**
         * What the agent said, as markdown.
         *
         * Written by the sidecar from the text the runtime streamed, not by a
         * tool the agent calls: an agent reports by replying, the way it
         * would to anyone. One record per turn, written when the turn
         * settles, because the transcript is append only and a message that
         * grew in place would have to rewrite the line it is on.
         */
        readonly kind: 'say'
        readonly text: string
      }
    | {
        readonly kind: 'ask'
        readonly questions: readonly AskQuestion[]
        /** Null while it is still waiting, which is also what makes it pending. */
        readonly answers: Readonly<Record<string, readonly number[]>> | null
      }
    | {
        readonly kind: 'answer'
        /** The `ask` record this answers. */
        readonly ref: string
        readonly answers: Readonly<Record<string, readonly number[]>>
      }
    | {
        readonly kind: 'permission'
        readonly requestId: string
        readonly toolName: string
        readonly detail: string
        readonly options: readonly PermissionChoice[]
        /** The chosen optionId, or null while it is still waiting. */
        readonly decision: string | null
      }
    | {
        readonly kind: 'decision'
        /** The `permission` record this settles. */
        readonly ref: string
        /** The chosen optionId, or null when the turn was cancelled. */
        readonly optionId: string | null
      }
    | { readonly kind: 'error'; readonly text: string }
  )

/**
 * A record before the transcript has given it a place.
 *
 * `turn` is omitted along with the ordering fields because the writer is
 * bound to a turn already: a caller that could name a different one could
 * file a block under a turn it does not belong to.
 */
export type DraftRecord = DistributiveOmit<
  TranscriptRecord,
  'seq' | 'id' | 'at' | 'turn'
>

/**
 * `Omit` over a union, which the built-in is not.
 *
 * `Omit<TranscriptRecord, ...>` collapses every variant into one object
 * carrying only the keys they all share, which is `kind` and nothing else.
 * Distributing over the union first is what keeps each block's own payload.
 */
export type DistributiveOmit<T, K extends PropertyKey> = T extends unknown
  ? Omit<T, K>
  : never

/** The turn in flight, which is what the indicator draws. */
export interface LiveTurn {
  readonly turnId: string
  readonly phase: 'thinking' | 'working'
  readonly activity: string
  /** Epoch milliseconds, so the elapsed clock survives a reconnect. */
  readonly startedAt: number
  /**
   * Tool calls the agent has made this turn.
   *
   * Telemetry rather than content, and the one thing that keeps moving when
   * an agent works for minutes without reporting. A still indicator reads as
   * a hung app; a rising count reads as work.
   */
  readonly steps: number
  /** Seconds since the last block the person can see, or null if none yet. */
  readonly quietFor: number | null
}
