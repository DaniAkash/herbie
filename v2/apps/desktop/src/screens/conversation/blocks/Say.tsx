import type { TranscriptRecord } from '@bun/shared/transcript'
import {
  MessageBubble,
  MessageBubbleContent,
  MessageSideContext,
} from '@/components/agent/MessageBubble'
import { AnswerText } from '@/screens/conversation/blocks/AnswerText'

export type Said = Extract<TranscriptRecord, { kind: 'say' }>

/**
 * What the agent said, in the thread's own bubble.
 *
 * One surface rather than the two the reporting vocabulary needed, because
 * there is no longer a difference between a greeting and a researched answer
 * worth drawing differently: both are something the agent wrote, and markdown
 * already carries the difference between a sentence and a document.
 */
export function Say({ record }: { record: Said }) {
  return (
    <MessageSideContext.Provider value="start">
      <MessageBubble variant="soft">
        <MessageBubbleContent className="max-w-[560px]">
          <AnswerText>{record.text}</AnswerText>
        </MessageBubbleContent>
      </MessageBubble>
    </MessageSideContext.Provider>
  )
}
