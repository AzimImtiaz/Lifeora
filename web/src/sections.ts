import { useMemo, useSyncExternalStore } from 'react'
import { readStorage, writeStorage } from './lib/storage'

/** Not everybody wants to track these, so they can be turned off in the settings. Their entries always stay. */
export const OPTIONAL = {
  tuition: { label: 'Tuition', summary: 'Students, classes, attendance and fees' },
  fitness: { label: 'Fitness', summary: 'Workouts, plans and body measurements' },
  food: { label: 'Food', summary: 'Meals, calories and water' },
  trackers: { label: 'Trackers', summary: 'Your own trackers with your own fields' },
  islamic: { label: 'Islamic', summary: 'Prayers with their times, daily amal, zikr and duas' },
}
export type OptionalSection = keyof typeof OPTIONAL
const NAMES = Object.keys(OPTIONAL) as OptionalSection[]

/** Kept on this device: the names of the sections that are on, with commas between them, and `no-tuition` when that one is off. */
const KEY = 'lifeora-sections'
/** What is on before anybody has chosen. */
const ON_AT_FIRST: OptionalSection = 'islamic'
/** The sections in the order in which they come before anybody has changed it. The first three are also in the bar at the bottom of a phone. */
export const SECTIONS = { islamic: 'Islamic', study: 'Study', money: 'Money', tasks: 'Tasks', planner: 'Planner', fitness: 'Fitness', food: 'Food', tuition: 'Tuition', trackers: 'Trackers' }
export type SectionName = keyof typeof SECTIONS
const DEFAULT = Object.keys(SECTIONS) as SectionName[]
const ORDER_KEY = 'lifeora-order'
const listeners = new Set<() => void>()
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  window.addEventListener('storage', listener)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', listener)
  }
}
const saved = () => readStorage(KEY) ?? ON_AT_FIRST
/** Tuition was always there before it could be turned off, so a list that does not mention it leaves it on. */
const among = (list: string, name: string) => (name === 'tuition' ? !list.split(',').includes('no-tuition') : !(name in OPTIONAL) || list.split(',').includes(name))

/** Whether a section is shown. Every section that is not optional always is. */
export const isShown = (name: string) => among(saved(), name)

function write(key: string, names: string[]) {
  writeStorage(key, names.join(','))
  for (const listener of listeners) listener()
}
export const showSection = (name: OptionalSection, on: boolean) =>
  write(
    KEY,
    NAMES.flatMap((item) => ((item === name ? on : isShown(item)) ? [item] : item === 'tuition' ? ['no-tuition'] : [])),
  )

const savedOrder = () => readStorage(ORDER_KEY) ?? ''
/** Every section once, whatever was saved. One that is newer than the saved order comes last. */
function arrange(list: string): SectionName[] {
  const chosen = list.split(',').filter((name): name is SectionName => Object.hasOwn(SECTIONS, name))
  return [...new Set([...chosen, ...DEFAULT])]
}

/** Puts a section before or after its neighbor. Those that are off keep their place and are stepped over. */
export function moveSection(name: SectionName, by: 1 | -1) {
  const order = arrange(savedOrder())
  const visible = order.filter(isShown)
  const neighbor = visible[visible.indexOf(name) + by]
  if (!neighbor) return
  const next = order.filter((item) => item !== name)
  next.splice(next.indexOf(neighbor) + (by > 0 ? 1 : 0), 0, name)
  write(ORDER_KEY, next)
}
export const resetOrder = () => write(ORDER_KEY, [])

/** The sections that are shown, in the chosen order. */
export function useOrder() {
  const order = useSyncExternalStore(subscribe, savedOrder)
  const shown = useSections()
  return useMemo(() => ({ order: arrange(order).filter(shown), changed: arrange(order).join() !== DEFAULT.join() }), [order, shown])
}

/** The same question for a page, which follows every change of the setting. */
export function useSections() {
  const list = useSyncExternalStore(subscribe, saved)
  return useMemo(() => (name: string) => among(list, name), [list])
}
