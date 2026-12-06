import { describe, expect, it } from 'vitest'
import { SseChannel, acceptLastEventId, formatSseEvent } from '@comlino/service'

describe('SSE helpers', () => {
  it('formats events without allowing line injection', () => {
    const formatted = formatSseEvent({
      id: '1\r\ninjected',
      event: 'tick\ninjected',
      retry: 1500.9,
      data: { n: 1 }
    })
    expect(formatted).toContain('id: 1injected')
    expect(formatted).toContain('event: tickinjected')
    expect(formatted).toContain('retry: 1500')
    expect(formatted).toContain('data: {"n":1}')
    expect(formatSseEvent({ data: undefined })).toContain('data: ')
  })

  it('queues, closes and validates replay cursors', async () => {
    const channel = new SseChannel()
    channel.push({ event: 'tick', data: 1 })
    channel.close()
    const events = []
    for await (const event of channel) events.push(event)
    expect(events).toHaveLength(1)
    expect(channel.isClosed).toBe(true)
    expect(acceptLastEventId(`${Date.now().toString(36)}-1`, 60_000)).toBeTruthy()
    expect(acceptLastEventId('not-a-cursor', 60_000)).toBeUndefined()
  })
})
