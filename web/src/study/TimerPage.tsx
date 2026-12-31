import { useEffect, useState } from 'react'
import { ConfirmButton, Modal, ModalButton } from '../components/Modal'
import { Segments } from '../components/Tabs'
import { Field, Form } from '../components/form'
import { BackLink, Card } from '../components/ui'
import { formatMinutes, localDay } from '../lib/format'
import { attempt, userMessage } from '../lib/useRemote'
import { useToday } from '../lib/useToday'
import type { Timer } from './api'
import { SessionForm, SubjectPicker } from './forms'
import { useStudy } from './StudyLayout'
import { clock, pauseTimer, readTimer, resumeTimer, startTimer, switchPhase, type TimerState } from './timer'
import { useNow } from '../lib/useNow'

const MODES: Record<TimerState['mode'], string> = { stopwatch: 'Stopwatch', pomodoro: 'Pomodoro' }

export function TimerPage() {
  const { api, library, timer } = useStudy()
  const today = useToday()
  const [saved, setSaved] = useState(false)
  return (
    <div className="stack">
      <BackLink to="/study">Overview</BackLink>
      {timer ? <Running key={timer.started_at} timer={timer} onSaved={() => setSaved(true)} /> : <Start onStart={() => setSaved(false)} />}
      {saved && !timer && (
        <p className="notice" role="status">
          Session saved.
        </p>
      )}
      <div className="actions">
        <ModalButton label="Add study time by hand" title="Add study time">
          {(close) => (
            <SessionForm
              library={library}
              today={today}
              onSave={async (input, topics) => {
                await api.saveSession(input, topics)
                close()
                setSaved(true)
              }}
            />
          )}
        </ModalButton>
      </div>
    </div>
  )
}

function Start({ onStart }: { onStart: () => void }) {
  const { api, library, refreshTimer } = useStudy()
  const [mode, setMode] = useState<TimerState['mode']>('stopwatch')
  const [picked, setPicked] = useState({ subject: '', chapter: '' })
  const inRange = (value: string | undefined, max: number) => /^\d+$/.test(value ?? '') && Number(value) >= 1 && Number(value) <= max
  return (
    <Card title="Start a study session">
      <div className="spaced-below">
        <Segments label="Timer type" options={MODES} value={mode} onChange={setMode} />
      </div>
      <Form
        submitLabel="Start"
        validate={(v) =>
          mode === 'stopwatch'
            ? {}
            : {
                focus_minutes: inRange(v.focus_minutes, 180) ? undefined : 'Enter 1 to 180 minutes.',
                break_minutes: inRange(v.break_minutes, 60) ? undefined : 'Enter 1 to 60 minutes.',
              }
        }
        onSubmit={(v) =>
          attempt(async () => {
            const lengths = { focus_minutes: Number(v.focus_minutes ?? 25), break_minutes: Number(v.break_minutes ?? 5) }
            await api.startTimer({ ...startTimer(Date.now(), { mode, ...lengths }), subject_id: picked.subject || null, chapter_id: picked.chapter || null, plan_id: null })
            onStart()
            refreshTimer()
          })
        }
      >
        {(errors) => (
          <>
            <SubjectPicker library={library} value={picked} onChange={setPicked} />
            {mode === 'pomodoro' && (
              <div className="field-row">
                <Field label="Focus minutes" name="focus_minutes" inputMode="numeric" defaultValue={25} error={errors.focus_minutes} />
                <Field label="Break minutes" name="break_minutes" inputMode="numeric" defaultValue={5} error={errors.break_minutes} />
              </div>
            )}
          </>
        )}
      </Form>
    </Card>
  )
}

function Running({ timer, onSaved }: { timer: Timer; onSaved: () => void }) {
  const { api, library, refreshTimer } = useStudy()
  const today = useToday()
  const now = useNow(timer.running_since !== null)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string>()
  const [saving, setSaving] = useState(false)
  const { elapsed, remaining, ended, focus, rest } = readTimer(timer, now)
  const paused = timer.running_since === null
  const onBreak = timer.phase === 'break'
  const pomodoro = timer.mode === 'pomodoro'
  const subject = library.subjects.find((item) => item.id === timer.subject_id)?.name
  const chapter = library.chapters.find((item) => item.id === timer.chapter_id)?.title

  useEffect(() => {
    if (ended && !paused) chime()
  }, [ended, paused])

  const act = async (change: (timer: Timer, now: number) => Timer) => {
    setBusy(true)
    setFailure(undefined)
    try {
      await api.updateTimer(change(timer, Date.now()))
      refreshTimer()
      return true
    } catch (error) {
      setFailure(userMessage(error))
      return false
    } finally {
      setBusy(false)
    }
  }
  const stop = async () => {
    if (paused || (await act(pauseTimer))) setSaving(true)
  }

  return (
    <Card title={[subject ?? 'General study', chapter].filter(Boolean).join(': ')} aside={<span className="muted">{MODES[timer.mode]}</span>}>
      <div className="timer">
        <p className="timer-phase">{ended ? (onBreak ? 'Break finished' : 'Focus finished') : `${onBreak ? 'Break' : 'Focus'}${paused ? ', paused' : ''}`}</p>
        <p className="timer-clock" role="timer">
          {clock(pomodoro ? remaining : elapsed)}
        </p>
        <p className="muted">{`${formatMinutes(Math.floor(focus / 60))} focused, ${formatMinutes(Math.floor(rest / 60))} on break`}</p>
        <p className="sr-only" role="status">
          {ended ? (onBreak ? 'Your break is over.' : 'Time for a break.') : ''}
        </p>
        <div className="actions">
          {!ended && (
            <button className="button" type="button" disabled={busy} onClick={() => act(paused ? resumeTimer : pauseTimer)}>
              {paused ? 'Resume' : 'Pause'}
            </button>
          )}
          <button className={ended ? 'button primary' : 'button'} type="button" disabled={busy} onClick={() => act(switchPhase)}>
            {onBreak ? 'Back to focus' : 'Take a break'}
          </button>
          <button className={ended ? 'button' : 'button primary'} type="button" disabled={busy} onClick={stop}>
            Stop and save
          </button>
          <ConfirmButton
            className="button danger"
            label="Discard"
            title="Discard timer"
            message="This session will not be saved. This cannot be undone."
            onConfirm={async () => {
              await api.discardTimer(timer.started_at)
              refreshTimer()
            }}
          />
        </div>
        {failure && (
          <p className="error" role="alert">
            {failure}
          </p>
        )}
      </div>
      {saving && (
        <Modal title="Save session" onClose={() => setSaving(false)}>
          <SessionForm
            library={library}
            today={today}
            session={{
              subject_id: timer.subject_id,
              chapter_id: timer.chapter_id,
              plan_id: timer.plan_id,
              started_at: timer.started_at,
              studied_on: localDay(timer.started_at),
              minutes: Math.min(1440, Math.round(focus / 60)),
              break_minutes: Math.min(1440, Math.round(rest / 60)),
            }}
            onSave={async (input, topics) => {
              await api.saveSession(input, topics, true)
              setSaving(false)
              onSaved()
              refreshTimer()
            }}
          />
        </Modal>
      )}
    </Card>
  )
}

/** Two short tones. Browsers without sound support, or that block it, stay silent. */
function chime() {
  try {
    const audio = new AudioContext()
    for (const [start, pitch] of [
      [0, 660],
      [0.25, 880],
    ] as const) {
      const tone = audio.createOscillator()
      const volume = audio.createGain()
      tone.frequency.value = pitch
      volume.gain.setValueAtTime(0.15, audio.currentTime + start)
      volume.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + start + 0.4)
      tone.connect(volume).connect(audio.destination)
      tone.start(audio.currentTime + start)
      tone.stop(audio.currentTime + start + 0.4)
    }
    setTimeout(() => void audio.close(), 1000)
  } catch {
    // The finished state is also shown on screen.
  }
}
