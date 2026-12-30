import { useMemo, useSyncExternalStore } from 'react'
import { readStorage, writeStorage } from './lib/storage'

/** Not everybody wants to track these, so they are off until someone turns them on in the settings. Their entries always stay. */
export const OPTIONAL = {
  fitness: { label: 'Fitness', summary: 'Workouts, plans and body measurements' },
  food: { label: 'Food', summary: 'Meals, calories and water' },
}
export type OptionalSection = keyof typeof OPTIONAL
const NAMES = Object.keys(OPTIONAL) as OptionalSection[]

/** Kept on this device: the names of the sections that are on, with commas between them. */
const KEY = 'lifeora-sections'
const listeners = new Set<() => void>()
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  window.addEventListener('storage', listener)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', listener)
  }
}
const saved = () => readStorage(KEY) ?? ''
const among = (list: string, name: string) => !(name in OPTIONAL) || list.split(',').includes(name)

/** Whether a section is shown. Every section that is not optional always is. */
export const isShown = (name: string) => among(saved(), name)

export function showSection(name: OptionalSection, on: boolean) {
  writeStorage(KEY, NAMES.filter((item) => (item === name ? on : isShown(item))).join(','))
  for (const listener of listeners) listener()
}

/** The same question for a page, which follows every change of the setting. */
export function useSections() {
  const list = useSyncExternalStore(subscribe, saved)
  return useMemo(() => (name: string) => among(list, name), [list])
}
