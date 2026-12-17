import { type ReactNode, useState } from 'react'
import { cn } from '@/lib/utils'
import type { CodeBlockProps } from '@/screens/conversation/blocks/code-block.types'

const COPIED_MS = 1500

/**
 * A fenced code block, numbered and copyable.
 *
 * This is where a markdown fence lands instead of a bare `pre`, which is the
 * only reason the line gutter and the copy button survived the reporting
 * tools that used to feed them.
 */
export function CodeBlock({ lines, language }: CodeBlockProps) {
  const [copied, setCopied] = useState(false)

  const copy = () => {
    navigator.clipboard.writeText(lines.join('\n')).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), COPIED_MS)
    })
  }

  return (
    <div className="my-2 w-full overflow-hidden rounded-card bg-surface shadow-hairline">
      <div className="flex h-9 items-center gap-2 border-line border-b px-3 text-[12px]">
        {language ? (
          <span className="font-mono text-ink-3 leading-none">{language}</span>
        ) : null}
        <button
          type="button"
          aria-label={copied ? 'Copied' : 'Copy code'}
          onClick={copy}
          className={cn(
            '-mr-1 ml-auto flex h-6 items-center gap-1 rounded-[6px] px-1.5 font-medium text-[12px] transition-colors duration-100 hover:bg-hover',
            copied ? 'text-green' : 'text-ink-3 hover:text-ink',
          )}
        >
          {copied ? <TickIcon /> : <CopyIcon />}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>

      <div className="py-2.5 font-mono text-[12.5px] text-ink-2 leading-[1.65]">
        <div className="relative">
          {/* The gutter rule, drawn once rather than per row. */}
          <span className="pointer-events-none absolute inset-y-0 left-5 w-px bg-line" />
          <Listing lines={lines} />
        </div>
      </div>
    </div>
  )
}

function Listing({ lines }: { lines: string[] }) {
  const numbered = lines.map((text, at) => ({ n: at + 1, text }))
  return numbered.map((line) => (
    <div
      key={line.n}
      className="grid grid-cols-[20px_minmax(0,1fr)] items-start"
    >
      <span className="select-none text-center text-[11px] text-ink-3">
        {line.n}
      </span>
      <code className="whitespace-pre-wrap break-words pr-3 pl-1">
        {highlight(line.text)}
      </code>
    </div>
  ))
}

const KEYWORDS = new Set([
  'import',
  'from',
  'export',
  'default',
  'async',
  'function',
  'const',
  'let',
  'var',
  'await',
  'return',
  'if',
  'else',
  'for',
  'while',
  'new',
  'throw',
  'try',
  'catch',
  'null',
  'true',
  'false',
  'undefined',
])

const TOKEN =
  /("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`[^`]*`|\b\d+(?:\.\d+)?\b|\b(?:import|from|export|default|async|function|const|let|var|await|return|if|else|for|while|new|throw|try|catch|null|true|false|undefined)\b|[A-Za-z_$][\w$]*(?=\s*\())/g

/** Strings and numbers, keywords, and anything called as a function. */
function highlight(text: string): ReactNode[] {
  const nodes: ReactNode[] = []
  let last = 0
  let k = 0
  for (const match of text.matchAll(TOKEN)) {
    const at = match.index ?? 0
    const token = match[0]
    if (at > last) {
      k += 1
      nodes.push(<span key={k}>{text.slice(last, at)}</span>)
    }
    let color: string
    let weight: number | undefined
    if (/^["'`]/.test(token) || /^\d/.test(token)) color = 'var(--orange)'
    else if (KEYWORDS.has(token)) color = 'var(--accent-ink)'
    else {
      color = 'var(--ink)'
      weight = 500
    }
    k += 1
    nodes.push(
      <span key={k} style={{ color, fontWeight: weight }}>
        {token}
      </span>,
    )
    last = at + token.length
  }
  if (last < text.length) {
    k += 1
    nodes.push(<span key={k}>{text.slice(last)}</span>)
  }
  return nodes
}

function TickIcon() {
  return (
    <svg
      aria-hidden="true"
      width="11"
      height="11"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="3"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M20 6L9 17l-5-5" />
    </svg>
  )
}

function CopyIcon() {
  return (
    <svg
      aria-hidden="true"
      width="11"
      height="11"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x="9" y="9" width="12" height="12" rx="2.5" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </svg>
  )
}
