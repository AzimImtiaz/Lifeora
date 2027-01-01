// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { inspect, seal, unlock } from './format'

const PASSWORD = 'a long backup password'
const DATA = { tables: { tasks: [{ title: 'Secret title, বাংলা' }] } }
const FILES: Record<string, Blob> = { 'u/a': new Blob(['first file']), 'u/b': new Blob([new Uint8Array(70_000).fill(7)]), 'u/empty': new Blob([]) }
const make = () => seal(DATA, [...Object.keys(FILES), 'u/gone'], PASSWORD, (path) => Promise.resolve(FILES[path] ?? null))
const bytesOf = async (blob: Blob) => new Uint8Array(await blob.arrayBuffer())
const open = async (blob: Blob, password = PASSWORD) => unlock(await inspect(blob), password)
const DAMAGED = /damaged or incomplete/

describe('the backup file', () => {
  it('gives back exactly what went in, and names files that were gone', async () => {
    const found = await open(await make())
    expect(found.data).toEqual(DATA)
    expect(found.files).toEqual(Object.entries(FILES).map(([path, { size }]) => ({ path, size })))
    expect(found.missing).toEqual(['u/gone'])
    for (const [path, file] of Object.entries(FILES)) expect(await found.readFile(path)).toEqual(await bytesOf(file))
    await expect(found.readFile('u/other')).rejects.toThrow(DAMAGED)
  })

  it('shows nothing of its content, and is different each time', async () => {
    const [one, two] = await Promise.all([make(), make()])
    const text = await one.text()
    for (const word of ['Secret', 'title', 'tasks', 'first file', 'u/a', PASSWORD]) expect(text).not.toContain(word)
    expect(await two.text()).not.toBe(text)
  })

  it('opens only with its own password, however the letters were typed', async () => {
    const locked = await inspect(await make())
    for (const wrong of ['', 'a long backup passwore', `${PASSWORD} `]) await expect(unlock(locked, wrong)).rejects.toThrow('This password does not open the backup')
    const accents = await inspect(await seal(DATA, [], 'caf\u00e9 au lait', () => Promise.resolve(null)))
    expect((await unlock(accents, 'cafe\u0301 au lait')).data).toEqual(DATA)
  })

  it('notices any changed byte before asking for the password', async () => {
    const good = await bytesOf(await make())
    const places = [...Array.from({ length: 200 }, (_, index) => index), ...Array.from({ length: 150 }, () => Math.floor(Math.random() * good.length)), good.length - 1]
    await Promise.all(places.map(async (at) => {
      const bad = good.slice()
      bad[at] = (bad[at] ?? 0) ^ 1
      await expect(inspect(new Blob([bad])), `byte ${at}`).rejects.toThrow(/damaged or incomplete|not a LIFEORA backup|newer version/)
    }))
  })

  it('notices a file that was cut off or has something added', async () => {
    const blob = await make()
    const { parts } = await inspect(blob)
    for (const end of [17, 30, 200, ...parts.slice(0, -1).map((part) => part.end), blob.size - 1]) await expect(inspect(blob.slice(0, end)), `cut at ${end}`).rejects.toThrow(DAMAGED)
    await expect(inspect(new Blob([blob, 'x']))).rejects.toThrow(DAMAGED)
  })

  it('notices parts that were swapped or taken from another backup, even when their hashes are right', async () => {
    const [blob, other] = await Promise.all([make(), make()])
    const { parts } = await inspect(blob)
    const whole = (from: Blob, index: number) => from.slice((parts[index]?.start ?? 0) - 36, parts[index]?.end)
    const start = blob.slice(0, (parts[0]?.start ?? 0) - 36)
    const swapped = await open(new Blob([start, whole(blob, 0), whole(blob, 2), whole(blob, 1), whole(blob, 3), whole(blob, 4)]))
    await expect(swapped.readFile('u/a')).rejects.toThrow(DAMAGED)
    const left = new Blob([start, whole(blob, 0), whole(blob, 1), whole(blob, 2), whole(blob, 4)])
    await expect(open(left)).rejects.toThrow(DAMAGED)
    const theirs = (await inspect(other)).parts
    const mixed = await open(new Blob([start, whole(blob, 0), other.slice((theirs[1]?.start ?? 0) - 36, theirs[1]?.end), whole(blob, 2), whole(blob, 3), whole(blob, 4)]))
    await expect(mixed.readFile('u/a')).rejects.toThrow(DAMAGED)
  })

  it('explains files it cannot use', async () => {
    await expect(inspect(new Blob([]))).rejects.toThrow('This is not a LIFEORA backup file.')
    await expect(inspect(new Blob(['%PDF-1.7 something else']))).rejects.toThrow('This is not a LIFEORA backup file.')
    await expect(inspect(new Blob(['{"tasks": []}']))).rejects.toThrow(/not an encrypted LIFEORA backup/)
    const later = await bytesOf(await make())
    later[19] = 2
    await expect(inspect(new Blob([later]))).rejects.toThrow(/newer version/)
  })
})
