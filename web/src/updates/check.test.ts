import { afterEach, expect, it, vi } from 'vitest'
import { checkForUpdate, isNewer, isTimeToCheck, readUpdates, saveUpdates } from './check'

const answers = (body: unknown, status = 200) => vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify(body), { status }))))
afterEach(() => vi.unstubAllGlobals())

it('compares versions by number, not as text', () => {
  expect([isNewer('1.10.0', '1.9.0'), isNewer('2.0.0', '1.99.99'), isNewer('1.6.1', '1.6.0')]).toEqual([true, true, true])
  expect([isNewer('1.6.0', '1.6.0'), isNewer('1.5.9', '1.6.0'), isNewer('', '1.6.0'), isNewer('1.7', '1.6.0'), isNewer('1.7.0-beta', '1.6.0')]).toEqual([false, false, false, false, false])
})

it('keeps the newest version it finds, and nothing from an answer it cannot read', async () => {
  answers({ tag_name: 'v1.7.0', html_url: 'https://elsewhere.example' })
  expect(await checkForUpdate()).toBe('1.7.0')
  expect(readUpdates()).toMatchObject({ latest: '1.7.0', on: true })
  expect(localStorage.getItem('lifeora-updates')).not.toContain('elsewhere')
  for (const [body, status] of [[{ tag_name: 'v9<script>' }, 200], [{}, 200], [{ tag_name: 'v9.0.0' }, 403]] as const) {
    answers(body, status)
    await expect(checkForUpdate()).rejects.toThrow()
  }
  expect(readUpdates().latest).toBe('1.7.0')
})

it('looks once a day, not when turned off, and survives damaged settings', () => {
  const now = Date.now()
  saveUpdates({ checked: now })
  expect(isTimeToCheck(readUpdates(), now + 60_000)).toBe(false)
  expect(isTimeToCheck(readUpdates(), now + 25 * 3_600_000)).toBe(true)
  expect(isTimeToCheck(readUpdates(), now - 60_000)).toBe(true)
  saveUpdates({ on: false })
  expect(isTimeToCheck(readUpdates(), now + 25 * 3_600_000)).toBe(false)
  for (const bad of ['null', '{', '[]', '{"latest":"<b>","checked":"x"}']) {
    localStorage.setItem('lifeora-updates', bad)
    expect(readUpdates()).toEqual({ on: true, checked: 0, latest: '', later: '', told: '' })
  }
})
