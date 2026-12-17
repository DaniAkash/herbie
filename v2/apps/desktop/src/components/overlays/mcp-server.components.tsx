import { Link } from '@tanstack/react-router'
import { TextField } from '@/components/form/TextField'
import type { Kind } from '@/components/overlays/McpServerOverlay'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import { openOverlay } from '@/modules/navigation/overlay'

/**
 * The form's parts, kept beside it rather than inside it.
 *
 * Split for size alone: each piece is still only meaningful to this one
 * form, which is why they live here rather than anywhere more general.
 */

export function KindToggle({
  kind,
  onChange,
}: {
  kind: Kind
  onChange: (next: Kind) => void
}) {
  return (
    <div>
      <span className="mb-1.5 block font-medium text-[12.5px] text-ink-2">
        Kind
      </span>
      <div className="inline-flex w-full gap-0.5 rounded-full bg-field p-0.5 shadow-hairline">
        {(['stdio', 'http'] as const).map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => onChange(k)}
            aria-pressed={kind === k}
            className={cn(
              'flex-1 rounded-full px-3 py-1 font-medium text-[12.5px] transition-colors duration-150 ease-out',
              kind === k
                ? 'bg-surface text-ink shadow-xs'
                : 'text-ink-3 hover:text-ink',
            )}
          >
            {k === 'stdio' ? 'Command' : 'URL'}
          </button>
        ))}
      </div>
    </div>
  )
}

/** One column, two shapes: a command with its arguments, or a url. */
export function Target({
  kind,
  target,
  args,
  onTarget,
  onArgs,
}: {
  kind: Kind
  target: string
  args: string
  onTarget: (next: string) => void
  onArgs: (next: string) => void
}) {
  if (kind === 'http') {
    return <TextField label="URL" value={target} onChange={onTarget} />
  }
  return (
    <>
      <TextField label="Command" value={target} onChange={onTarget} />
      <TextField label="Arguments" value={args} onChange={onArgs} />
    </>
  )
}

/**
 * Whatever the server needs to authenticate, as one pair per line.
 *
 * A textarea rather than a row of fields because the number of pairs is not
 * known, and because pasting a block of them is how people actually have
 * them to hand.
 */
export function Secrets({
  kind,
  value,
  onChange,
}: {
  kind: Kind
  value: string
  onChange: (next: string) => void
}) {
  const stdio = kind === 'stdio'
  return (
    <div>
      <span className="mb-1.5 block font-medium text-[12.5px] text-ink-2">
        {stdio ? 'Environment' : 'Headers'}
      </span>
      <Textarea
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={stdio ? 'NAME=value' : 'Name: value'}
        spellCheck={false}
        className="min-h-20 font-mono text-[12.5px]"
      />
      <p className="mt-1.5 text-[12px] text-ink-3">
        One per line. Stored as written and copied into the config file of every
        agent this server is switched on for.
      </p>
    </div>
  )
}

/**
 * What the server said, when it said anything.
 *
 * A refused name is the one failure the person can act on, and a generic
 * retry line would hide it behind the thing they already tried.
 */
function reasonFrom(error: unknown, fallback: string): string {
  const message = error instanceof Error ? error.message : ''
  // The thrown message carries the status line and then the body, so the
  // sentence worth showing has to be lifted back out of the json.
  const at = message.indexOf('{')
  if (at === -1) return fallback
  try {
    const body: unknown = JSON.parse(message.slice(at))
    const reason =
      typeof body === 'object' && body !== null && 'error' in body
        ? (body as { error: unknown }).error
        : null
    return typeof reason === 'string' && reason.trim().length > 0
      ? reason
      : fallback
  } catch {
    return fallback
  }
}

/** A refused write outranks an unfinished field, because it is news. */
export function Message({
  failure,
  blocked,
}: {
  failure: string | null
  blocked: string | null
}) {
  if (failure) return <p className="text-[12.5px] text-red">{failure}</p>
  if (blocked) return <p className="text-[12.5px] text-ink-3">{blocked}</p>
  return null
}

export function Footer({
  removable,
  removing,
  saving,
  blocked,
  onRemove,
  onSave,
}: {
  removable: boolean
  removing: boolean
  saving: boolean
  blocked: boolean
  onRemove: () => void
  onSave: () => void
}) {
  return (
    <>
      {removable ? (
        <Button
          size="sm"
          variant="ghost"
          className="mr-auto text-red"
          disabled={removing}
          onClick={onRemove}
        >
          Remove
        </Button>
      ) : null}
      <Link to="." search={openOverlay('tools')}>
        <Button size="sm" variant="ghost">
          Cancel
        </Button>
      </Link>
      <Button
        size="sm"
        variant="primary"
        disabled={blocked || saving}
        onClick={onSave}
      >
        {saving ? 'Saving...' : 'Save'}
      </Button>
    </>
  )
}

/** What a write failed with, as one line, naming the operation that failed. */
export interface Attempt {
  readonly isError: boolean
  readonly error: unknown
}

/**
 * Removal is reported apart from saving.
 *
 * A refused removal that reads "that did not save" sends the person back to a
 * form that was never the problem.
 */
export function failureOf(
  create: Attempt,
  update: Attempt,
  remove: Attempt,
): string | null {
  if (remove.isError) {
    return reasonFrom(remove.error, 'That did not remove. Try again.')
  }
  if (create.isError) return reasonFrom(create.error, SAVE_FAILED)
  if (update.isError) return reasonFrom(update.error, SAVE_FAILED)
  return null
}

const SAVE_FAILED = 'That did not save. Try again.'
