import type { SupabaseClient } from '@supabase/supabase-js'
import { dateKey, fromKey } from '../lib/format'
import { readStorage, writeStorage } from '../lib/storage'
import { DAYS_AHEAD, loadComing, planReminders, type Planned } from './plan'
import { isShown } from '../sections'
import { readReminders } from './settings'

/** One number for each day of the plan. A new plan uses the same ones, so a day can never have two reminders. */
const FIRST_ID = 7000
const TEST_ID = 6999
const CHANNEL = 'daily-reminder'
const UPDATE_ID = 6998
const UPDATE_CHANNEL = 'app-updates'
/** What the phone was told last: the time, the first day, and the day whose reminder has already come. */
const PLAN = 'lifeora-daily-reminder-plan'
interface LastPlan {
  time: string
  first: string
  done?: string
}
function lastPlan(): LastPlan | null {
  try {
    return JSON.parse(readStorage(PLAN) ?? 'null') as LastPlan | null
  } catch {
    return null
  }
}

// The whole module: handing over the plugin alone would make a promise call its `then`, which goes to the phone and never answers.
const load = () => import('@capacitor/local-notifications')
const ids = Array.from({ length: DAYS_AHEAD }, (_, index) => ({ id: FIRST_ID + index }))

export type Permission = 'granted' | 'denied' | 'prompt'
const permissionOf = (state: string): Permission => (state === 'granted' ? 'granted' : state === 'denied' ? 'denied' : 'prompt')
export const checkPermission = async () => permissionOf((await (await load()).LocalNotifications.checkPermissions()).display)
export const askPermission = async () => permissionOf((await (await load()).LocalNotifications.requestPermissions()).display)

const prepareChannel = async () => (await load()).LocalNotifications.createChannel({ id: CHANNEL, name: 'Daily reminder', description: 'What is planned for the day, as numbers', importance: 3, visibility: 1 })
const look = { title: 'LIFEORA', channelId: CHANNEL, autoCancel: true, isExactNotification: false }

export async function sendTest() {
  await prepareChannel()
  await (await load()).LocalNotifications.schedule({ notifications: [{ ...look, id: TEST_ID, body: 'Reminders work on this phone.' }] })
}

/** Shows once that a newer version is ready. It never asks for permission; without it the line inside the app is enough. */
export async function sendUpdate(version: string) {
  if ((await checkPermission()) !== 'granted') return false
  const { LocalNotifications } = await load()
  await LocalNotifications.createChannel({ id: UPDATE_CHANNEL, name: 'App updates', description: 'When a newer version of LIFEORA is ready', importance: 3, visibility: 1 })
  await LocalNotifications.schedule({ notifications: [{ ...look, channelId: UPDATE_CHANNEL, id: UPDATE_ID, body: `Version ${version} is ready. Open LIFEORA to download it.` }] })
  return true
}

const clock = (now: Date) => `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`

async function schedule(planned: Planned[], time: string) {
  const { LocalNotifications } = await load()
  await LocalNotifications.cancel({ notifications: ids })
  if (!planned.length) return
  const [hour = 8, minute = 0] = time.split(':').map(Number)
  await prepareChannel()
  await LocalNotifications.schedule({
    notifications: planned.map(({ day, body }, index) => {
      const date = fromKey(day)
      return {
        ...look,
        id: FIRST_ID + index,
        body,
        // A day and a clock time, not a moment, so the phone can work it out again in another time zone (see AndroidManifest.xml).
        // Android counts months from 0 here. A little late is fine, so no permission for exact alarms is needed.
        schedule: { on: { month: date.getMonth(), day: date.getDate(), hour, minute, second: 0 }, allowWhileIdle: true },
      }
    }),
  })
}

/** One at a time, so two plans can never mix. */
let queue: Promise<unknown> = Promise.resolve()
const inTurn = <T>(work: () => Promise<T>) => {
  const next = queue.then(work, work)
  queue = next.catch(() => undefined)
  return next
}

/** Today's reminder has come when the last plan held today and its time has passed. */
function cameToday(today: string, time: string) {
  const plan = lastPlan()
  return plan !== null && (plan.done === today || (plan.first !== '' && plan.first <= today && plan.time <= time))
}
const note = (time: string, first: string, came: boolean, today: string) => writeStorage(PLAN, JSON.stringify({ time, first, ...(came && { done: today }) }))

async function stop() {
  const now = new Date()
  const today = dateKey(now)
  await schedule([], '')
  note('', '', cameToday(today, clock(now)), today)
}
export const cancelReminders = () => inTurn(stop)

/** Plans the coming days again with the newest entries. When they cannot be read, the earlier plan stays. */
export const renewReminders = (client: SupabaseClient, userId: string) =>
  inTurn(async () => {
    const settings = readReminders(userId)
    if (!settings.on || (await checkPermission()) !== 'granted') return stop()
    const now = new Date()
    const today = dateKey(now)
    const coming = await loadComing(client, userId, settings.topics.filter(isShown), today)
    // Choosing a later time after today's reminder came must not bring a second one.
    const came = cameToday(today, clock(now))
    const planned = planReminders(coming, settings, today, came || settings.time <= clock(now))
    await schedule(planned, settings.time)
    note(settings.time, planned[0]?.day ?? '', came, today)
  })
