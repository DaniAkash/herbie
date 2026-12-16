import { useState } from 'react'
import { Streamdown } from 'streamdown'
import { MARKDOWN } from '@/screens/conversation/blocks/answer-text.markdown'

/**
 * What the agent said, as markdown.
 *
 * Built from the registry's `StreamingText`, keeping its copy action and
 * replacing the thing at its centre. That component owned a word counter and
 * a timer, so it revealed text rather than rendering it: the reveal replayed
 * from zero on every mount, which re-typed settled answers as the thread
 * scrolled, and its tokens were whitespace-split words, so markdown arrived
 * as literal asterisks.
 *
 * A record is written when its turn settles and arrives whole, so there is no
 * stream to follow. `mode="static"` says exactly that to streamdown, and
 * there is deliberately no `animated`: its rule is that newly mounted spans
 * animate, which on a first render is all of them, and that is the mount
 * replay again under another name.
 */
export function AnswerText({ children }: { children: string }) {
  return (
    <div className="w-full">
      <Streamdown
        mode="static"
        parseIncompleteMarkdown={false}
        controls={false}
        components={MARKDOWN}
        className="text-[13px] text-ink leading-relaxed [&>*:first-child]:mt-0 [&>*:last-child]:mb-0"
      >
        {children}
      </Streamdown>
      <div className="mt-1 -ml-1 opacity-0 transition-opacity duration-150 group-focus-within:opacity-100 group-hover:opacity-100">
        <CopyButton text={children} />
      </div>
    </div>
  )
}

/**
 * Copies the message's markdown, and says so for a moment.
 *
 * The registry's row carried four buttons, of which this is the only one with
 * anything behind it here. Retry and the two ratings needed a handler the
 * thread does not have, and a button that does nothing when clicked is worse
 * than an absent one.
 */
function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false)

  return (
    <button
      type="button"
      aria-label={copied ? 'Copied' : 'Copy message'}
      onClick={() => {
        void navigator.clipboard.writeText(text).then(() => {
          setCopied(true)
          setTimeout(() => setCopied(false), 1400)
        })
      }}
      className="flex size-6 items-center justify-center rounded-[6px] text-ink-3 transition-colors duration-100 hover:bg-hover-2 hover:text-ink-2"
    >
      <svg
        width="15"
        height="15"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        {copied ? (
          <path d="M20 6 9 17l-5-5" />
        ) : (
          <>
            <rect x="9" y="9" width="12" height="12" rx="2.5" />
            <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
          </>
        )}
      </svg>
    </button>
  )
}
