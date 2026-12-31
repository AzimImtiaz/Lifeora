import { Minus } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'
import { useSearchParams } from 'react-router'
import { Field, Form } from '../components/form'
import { ModalButton } from '../components/Modal'
import { RemoteView } from '../components/RemoteView'
import { Card, Failure } from '../components/ui'
import { addDays, formatNumber } from '../lib/format'
import { useRemote, userMessage } from '../lib/useRemote'
import { useToday } from '../lib/useToday'
import type { Count } from './api'
import { DHIKR } from './duas'
import { useIslamic } from './IslamicLayout'
import { nameKey, readKept, sendKept, writeKept, type Kept } from './tasbih'

/** Saved this long after the last tap. */
const PAUSE = 1500
const TARGETS = [33, 100]

export function TasbihPage() {
  const { api } = useIslamic()
  const today = useToday()
  // Also the last month, because the names of own dhikr come from there.
  const remote = useRemote(useCallback(() => api.counts(addDays(today, -30), today), [api, today]))
  return <RemoteView remote={remote}>{(counts) => <Counter key={today} counts={counts} today={today} />}</RemoteView>
}

function Counter({ counts, today }: { counts: Count[]; today: string }) {
  const { api, userId } = useIslamic()
  const [params, setParams] = useSearchParams()
  const [kept, setKept] = useState<Kept>(() => readKept(userId))
  const [saved, setSaved] = useState<Kept>({})
  const [failure, setFailure] = useState<string>()
  const [targets, setTargets] = useState<Record<string, number>>({})
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const sending = useRef(false)

  const own = [...new Set(counts.map((count) => count.dhikr))].filter((name) => !DHIKR.some((known) => known.name === name)).sort()
  const asked = params.get('dhikr')?.trim().slice(0, 200)
  const names = [...new Set([...DHIKR.map((known) => known.name), ...own, ...(asked ? [asked] : [])])]
  const dhikr = asked || (DHIKR[0]?.name ?? '')
  const known = DHIKR.find((item) => item.name === dhikr)
  const target = targets[dhikr] ?? known?.target ?? 100
  const totalOf = (name: string) => {
    const key = nameKey(today, name)
    return kept[key] ?? saved[key] ?? counts.find((count) => count.counted_on === today && count.dhikr === name)?.amount ?? 0
  }
  const total = totalOf(dhikr)
  const round = total % target
  const done = total > 0 && round === 0

  const send = useCallback(async () => {
    clearTimeout(timer.current)
    if (sending.current) return
    sending.current = true
    try {
      const sent = await sendKept(userId, api.setCount)
      setSaved((all) => ({ ...all, ...sent }))
      setKept(readKept(userId))
      setFailure(undefined)
    } catch (error) {
      setFailure(`${userMessage(error)} Your count is kept on this device.`)
    } finally {
      sending.current = false
    }
  }, [api, userId])

  // What an earlier visit left is sent now, and what is new when the page is left.
  useEffect(() => {
    const first = setTimeout(() => void send())
    const leave = () => document.visibilityState === 'hidden' && void send()
    document.addEventListener('visibilitychange', leave)
    return () => {
      clearTimeout(first)
      document.removeEventListener('visibilitychange', leave)
      void send()
    }
  }, [send])

  const change = (next: number) => {
    const all = { ...readKept(userId), [nameKey(today, dhikr)]: next }
    writeKept(userId, all)
    setKept(all)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => void send(), PAUSE)
  }
  const choose = (name: string) => setParams({ dhikr: name }, { replace: true })
  const counted = names.filter((name) => totalOf(name) > 0)

  return (
    <div className="stack">
      <Card title="Tasbih">
        <div className="toolbar">
          <label>
            Dhikr
            <select value={dhikr} onChange={(event) => choose(event.target.value)}>
              {names.map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
          </label>
          <ModalButton label="Add your own" title="Add your own dhikr">
            {(close) => (
              <Form
                submitLabel="Count this"
                validate={(values) => ({ name: values.name?.trim() ? undefined : 'Write what you want to count.' })}
                onSubmit={async (values) => {
                  choose((values.name ?? '').trim())
                  close()
                  return undefined
                }}
              >
                {(errors) => <Field label="Dhikr" name="name" maxLength={100} autoComplete="off" error={errors.name} hint="It stays in the list once you have counted it." />}
              </Form>
            )}
          </ModalButton>
        </div>
        <div className="tasbih">
          {known && (
            <p className="arabic" lang="ar" dir="rtl">
              {known.arabic}
            </p>
          )}
          <button className="tasbih-button" type="button" style={{ '--part': `${done ? 100 : (round / target) * 100}%` } as CSSProperties} onClick={() => change(total + 1)} aria-label={`Count ${dhikr}`}>
            <strong aria-live="polite">{done ? target : round}</strong>
            <span>{`of ${target}`}</span>
          </button>
          <p className="muted">{`Today ${formatNumber(total)}${Math.floor(total / target) ? `, ${Math.floor(total / target)} × ${target} done` : ''}`}</p>
          <div className="actions">
            <div className="segments" role="group" aria-label="Count up to">
              {TARGETS.map((option) => (
                <button key={option} type="button" aria-pressed={target === option} onClick={() => setTargets({ ...targets, [dhikr]: option })}>
                  {option}
                </button>
              ))}
            </div>
            <button className="icon-button" type="button" disabled={!total} aria-label="Take one back" onClick={() => change(total - 1)}>
              <Minus aria-hidden="true" />
            </button>
          </div>
        </div>
        <Failure>{failure}</Failure>
      </Card>
      {counted.length > 0 && (
        <Card title="Today">
          <ul className="records">
            {counted.map((name) => (
              <li key={name}>
                <div>
                  <strong>{name}</strong>
                </div>
                <span>{formatNumber(totalOf(name))}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  )
}
