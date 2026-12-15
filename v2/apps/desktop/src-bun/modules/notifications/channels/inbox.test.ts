import { describe, expect, test } from 'bun:test'
import { inboxChannel } from '@bun/modules/notifications/channels/inbox'
import type { StoredNotification } from '@bun/modules/notifications/store'
import { type AppSignal, subscribeApp } from '@bun/modules/notifications/stream'

const row: StoredNotification = {
  id: 'n1',
  kind: 'needs_you',
  reason: 'permission',
  agentId: 'scout',
  turnId: 't1',
  collapseKey: 'scout',
  title: 'Scout',
  body: 'Asked to run a command',
  route: '/agents/scout',
  updates: 0,
  createdAt: '2026-01-01T00:00:00.000Z',
  seenAt: null,
  dismissedAt: null,
  deliveredAt: null,
  channels: '{}',
}

function captureOne(
  deliver: () => Promise<unknown>,
): Promise<AppSignal | null> {
  let seen: AppSignal | null = null
  const off = subscribeApp((signal) => {
    seen = signal
  })
  return deliver().then(() => {
    off()
    return seen
  })
}

describe('what reaches the window', () => {
  test('a row that nobody is meant to be interrupted by says so', async () => {
    const signal = await captureOne(() =>
      inboxChannel.deliver(row, { channels: ['inbox'], sound: true }),
    )
    expect(signal?.type).toBe('notification')
    if (signal?.type !== 'notification') throw new Error('wrong signal')
    expect(signal.delivery.channels).not.toContain('desktop')
  })

  test('a banner delivery carries the channel and the sound preference', async () => {
    const signal = await captureOne(() =>
      inboxChannel.deliver(row, {
        channels: ['inbox', 'desktop'],
        sound: false,
      }),
    )
    if (signal?.type !== 'notification') throw new Error('wrong signal')
    expect(signal.delivery.channels).toContain('desktop')
    expect(signal.delivery.sound).toBe(false)
  })
})
