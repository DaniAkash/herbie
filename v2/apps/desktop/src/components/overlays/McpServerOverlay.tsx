import { AnimateIcon } from '@animate-ui/react/icons'
import { targetFitsKind } from '@bun/shared/schemas'
import { Link, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { ChevronLeft } from '@/components/animate-ui/icons/chevron-left'
import { TextField } from '@/components/form/TextField'
import { DeleteServerDialog } from '@/components/overlays/DeleteServerDialog'
import {
  Footer,
  failureOf,
  KindToggle,
  Message,
  Secrets,
  Target,
} from '@/components/overlays/mcp-server.components'
import {
  parseSecrets,
  readSecrets,
  writeSecrets,
} from '@/components/overlays/mcp-server.secrets'
import { Overlay } from '@/components/shell/Overlay'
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
export type Kind = 'stdio' | 'http'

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
  const failure = failureOf(create, update, remove)

  // The field is shared and the two kinds read it with different separators,
  // so text written for one reads as a bad line in the other and blocks the
  // switch it was never about.
  const changeKind = (next: Kind) => {
    if (next === kind) return
    setKind(next)
    setSecrets('')
  }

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

        <KindToggle kind={kind} onChange={changeKind} />

        <Target
          kind={kind}
          target={target}
          args={args}
          onTarget={setTarget}
          onArgs={setArgs}
        />

        <Secrets kind={kind} value={secrets} onChange={setSecrets} />

        <Message failure={failure} blocked={blocked} />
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
