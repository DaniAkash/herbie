import { AnimateIcon } from '@animate-ui/react/icons'
import { targetFitsKind } from '@bun/shared/schemas'
import { Link, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { ChevronLeft } from '@/components/animate-ui/icons/chevron-left'
import { TextField } from '@/components/form/TextField'
import { DeleteServerDialog } from '@/components/overlays/DeleteServerDialog'
import {
  parseSecrets,
  readSecrets,
  writeSecrets,
} from '@/components/overlays/mcp-server.secrets'
import { Overlay } from '@/components/shell/Overlay'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import {
  type ToolsResponse,
  useCreateServer,
  useDeleteServer,
  useTools,
  useUpdateServer,
} from '@/modules/api/tools.hooks'
import { openOverlay } from '@/modules/navigation/overlay'

/**
 * One MCP server, in the shape the sidecar actually stores.
 *
 * stdio carries a command and arguments, http carries a url. Both live in one
 * form because they are one row in one table.
 */
export function McpServerOverlay({ id }: { id?: string }) {
  const { data, isPending, isError } = useTools()

  if (isPending) return <Shell>Reading the library...</Shell>
  if (isError) return <Shell tone="bad">The sidecar did not answer.</Shell>

  const existing = data?.servers.find((s) => s.id === id)
  // Keyed so switching between servers remounts the fields rather than
  // leaving the first server's values behind.
  return <ServerForm key={id ?? 'new'} existing={existing} />
}

function Shell({ children, tone }: { children: string; tone?: 'bad' }) {
  return (
    <Overlay narrow title="Server">
      <p className={tone === 'bad' ? 'text-red' : 'text-ink-3'}>{children}</p>
    </Overlay>
  )
}

type Server = ToolsResponse['servers'][number]
type Kind = 'stdio' | 'http'

/**
 * Why Save is unavailable, or null when it is not.
 *
 * Said out loud rather than only greying the button out: a control that is
 * disabled without a reason reads as broken, which is the thing this whole
 * form used to be.
 */
function blockedBecause(
  name: string,
  kind: Kind,
  target: string,
  secrets: string,
) {
  if (!name.trim()) return 'Give it a name.'
  if (!target.trim()) {
    return kind === 'stdio' ? 'Give it a command.' : 'Give it a url.'
  }
  if (!targetFitsKind(kind, target.trim())) {
    return 'An http server needs an http or https url.'
  }
  const bad = parseSecrets(secrets, kind === 'stdio' ? 'env' : 'headers').bad
  if (bad !== null) {
    const shape = kind === 'stdio' ? 'NAME=value' : 'Name: value'
    return `This line is not ${shape}: ${bad}`
  }
  return null
}

function ServerForm({ existing }: { existing?: Server }) {
  const navigate = useNavigate()
  const [kind, setKind] = useState<Kind>(
    existing?.kind === 'http' ? 'http' : 'stdio',
  )
  const [name, setName] = useState(existing?.name ?? '')
  const [target, setTarget] = useState(existing?.target ?? '')
  const [args, setArgs] = useState(existing?.args ?? '')
  // One field for both, because only one of the two applies at a time and
  // switching kind is a correction rather than a second server.
  const [secrets, setSecrets] = useState(() =>
    existing === undefined
      ? ''
      : writeSecrets(
          readSecrets(
            existing.kind === 'http' ? existing.headers : existing.env,
          ),
          existing.kind === 'http' ? 'headers' : 'env',
        ),
  )
  const [confirming, setConfirming] = useState(false)

  const create = useCreateServer()
  const update = useUpdateServer()
  const remove = useDeleteServer()

  const blocked = blockedBecause(name, kind, target, secrets)
  const saving = create.isPending || update.isPending
  const failed = create.isError || update.isError || remove.isError

  const backToTools = () => navigate({ to: '.', search: openOverlay('tools') })

  const save = async () => {
    if (blocked || saving) return
    const parsed = parseSecrets(secrets, kind === 'stdio' ? 'env' : 'headers')
    const body = {
      name: name.trim(),
      kind,
      target: target.trim(),
      args: args.trim(),
      // The pair the kind does not use is cleared rather than left behind: a
      // url server that used to be a command one must not keep sending the
      // old environment.
      env: kind === 'stdio' ? parsed.secrets : {},
      headers: kind === 'http' ? parsed.secrets : {},
    }
    // Closed only after the write lands. Closing first is what made the old
    // form look like it had saved when nothing had been sent at all, and the
    // mutation's own error state is what the message below reads.
    try {
      if (existing) await update.mutateAsync({ id: existing.id, ...body })
      else await create.mutateAsync(body)
      backToTools()
    } catch {
      // Reported through isError rather than rethrown into the renderer.
    }
  }

  const confirmRemove = async () => {
    if (!existing) return
    try {
      await remove.mutateAsync({ id: existing.id })
      setConfirming(false)
      backToTools()
    } catch {
      setConfirming(false)
    }
  }

  return (
    <Overlay
      narrow
      title={existing ? existing.name : 'New server'}
      lead={
        <AnimateIcon animateOnHover asChild>
          <Link
            to="."
            search={openOverlay('tools')}
            aria-label="Back"
            className="inline-flex size-7 items-center justify-center rounded-control text-ink-3 hover:bg-hover hover:text-ink"
          >
            <ChevronLeft size={16} />
          </Link>
        </AnimateIcon>
      }
      footer={
        <Footer
          removable={existing !== undefined}
          removing={remove.isPending}
          saving={saving}
          blocked={blocked !== null}
          onRemove={() => setConfirming(true)}
          onSave={() => {
            void save()
          }}
        />
      }
    >
      <div className="grid gap-3.5">
        <TextField label="Name" value={name} onChange={setName} />

        <KindToggle kind={kind} onChange={setKind} />

        <Target
          kind={kind}
          target={target}
          args={args}
          onTarget={setTarget}
          onArgs={setArgs}
        />

        <Secrets kind={kind} value={secrets} onChange={setSecrets} />

        <Message failed={failed} blocked={blocked} />
      </div>

      {existing ? (
        <DeleteServerDialog
          name={existing.name}
          open={confirming}
          pending={remove.isPending}
          onOpenChange={setConfirming}
          onConfirm={() => {
            void confirmRemove()
          }}
        />
      ) : null}
    </Overlay>
  )
}

function KindToggle({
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
function Target({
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
function Secrets({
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

/** A refused write outranks an unfinished field, because it is news. */
function Message({
  failed,
  blocked,
}: {
  failed: boolean
  blocked: string | null
}) {
  if (failed) {
    return (
      <p className="text-[12.5px] text-red">That did not save. Try again.</p>
    )
  }
  if (blocked) return <p className="text-[12.5px] text-ink-3">{blocked}</p>
  return null
}

function Footer({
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
