import { Check, Plus } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { ConfirmButton, ModalButton } from '../components/Modal'
import { RowActions } from '../components/Phone'
import { Form, Select } from '../components/form'
import { formatMinutes } from '../lib/format'
import { attempt, userMessage } from '../lib/useRemote'
import { useToday } from '../lib/useToday'
import type { Plan, PlanInput } from './api'
import { PlanForm, SessionForm } from './forms'
import { PRIORITIES, planTitle, timeRange } from './shared'
import { useStudy } from './StudyLayout'
import { startTimer } from './timer'

export function AddPlanButton({ day, preset, className = 'button', label, ariaLabel, onChange }: { day: string; preset?: Partial<PlanInput>; className?: string; label?: ReactNode; ariaLabel?: string; onChange: () => void }) {
  const { api, library } = useStudy()
  return (
    <ModalButton
      className={className}
      ariaLabel={ariaLabel}
      title={preset?.exam_id ? 'Plan revision' : 'Plan a session'}
      label={
        label ?? (
          <>
            <Plus aria-hidden="true" />
            Plan a session
          </>
        )
      }
    >
      {(close) => (
        <PlanForm
          library={library}
          day={day}
          preset={preset}
          onSave={async (input, { days }) => {
            const series_id = days.length > 1 ? crypto.randomUUID() : null
            await api.addPlans(days.map((planned_on) => ({ ...input, planned_on, series_id })))
            close()
            onChange()
          }}
        />
      )}
    </ModalButton>
  )
}

function EditPlan({ plan, close, onChange }: { plan: Plan; close: () => void; onChange: () => void }) {
  const { api, library } = useStudy()
  return (
    <PlanForm
      plan={plan}
      library={library}
      day={plan.planned_on}
      onSave={async ({ planned_on, ...input }, { series }) => {
        // The other sessions first: this one may then move to its own new day.
        if (series && plan.series_id) await api.updateSeries(plan.series_id, plan.planned_on, input)
        await api.updatePlan(plan.id, { ...input, planned_on })
        close()
        onChange()
      }}
    />
  )
}

/** A short entry in the calendar. It opens the plan for editing. */
export function PlanChip({ plan, onChange }: { plan: Plan; onChange: () => void }) {
  const { library } = useStudy()
  const title = planTitle(plan, library)
  return (
    <ModalButton
      className={`chip ${plan.priority}${plan.done ? ' done' : ''}`}
      title="Edit plan"
      ariaLabel={`${title}, ${timeRange(plan)}, ${PRIORITIES[plan.priority].toLowerCase()} priority${plan.done ? ', done' : ''}`}
      label={
        <>
          {plan.starts_at && <time>{plan.starts_at.slice(0, 5)}</time>}
          <span>{title}</span>
        </>
      }
    >
      {(close) => <EditPlan plan={plan} close={close} onChange={onChange} />}
    </ModalButton>
  )
}

export function PlanList({ plans, dateOf, onChange }: { plans: Plan[]; dateOf?: (plan: Plan) => string; onChange: () => void }) {
  const { api, library, timer, refreshTimer } = useStudy()
  const navigate = useNavigate()
  const today = useToday()
  const [failure, setFailure] = useState<string>()
  const [busy, setBusy] = useState(false)
  const run = async (work: () => Promise<void>) => {
    setBusy(true)
    setFailure(undefined)
    try {
      await work()
    } catch (error) {
      setFailure(userMessage(error))
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      {failure && (
        <p className="error" role="alert">
          {failure}
        </p>
      )}
      <ul className="records plans">
        {plans.map((plan) => {
          const title = planTitle(plan, library)
          const subject = library.subjects.find((item) => item.id === plan.subject_id)?.name
          const late = !plan.done && plan.planned_on < today
          return (
            <li key={plan.id} className={plan.done ? 'finished' : undefined}>
              <button
                className="check"
                type="button"
                aria-pressed={plan.done}
                aria-label={`Done: ${title}`}
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await api.updatePlan(plan.id, { done: !plan.done })
                    onChange()
                  })
                }
              >
                <Check aria-hidden="true" />
              </button>
              <div>
                <strong>
                  {title}
                  {plan.priority === 'high' && <> <span className="tag high">High<span className="sr-only"> priority</span></span></>}
                </strong>
                {late && <span className="status-text late">Missed</span>}
                <span>{[dateOf?.(plan), timeRange(plan), formatMinutes(plan.minutes), subject !== title && subject, plan.exam_id && 'Revision', plan.series_id && 'Repeats'].filter(Boolean).join(' · ')}</span>
                {plan.notes && <span className="note">{plan.notes}</span>}
              </div>
              <RowActions
                name={title}
                main={
                  !plan.done && !timer && (
                    <button
                      className="small-button"
                      type="button"
                      disabled={busy}
                      aria-label={`Start timer: ${title}`}
                      onClick={() =>
                        run(async () => {
                          await api.startTimer({ ...startTimer(Date.now(), { mode: 'stopwatch', focus_minutes: 25, break_minutes: 5 }), subject_id: plan.subject_id, chapter_id: plan.chapter_id, plan_id: plan.id })
                          refreshTimer()
                          await navigate('/study/timer')
                        })
                      }
                    >
                      Start
                    </button>
                  )
                }
              >
                {!plan.done && (
                  <ModalButton className="small-button" label="Log" ariaLabel={`Log time: ${title}`} title="Log study time">
                    {(close) => (
                      <SessionForm
                        library={library}
                        today={today}
                        session={{ subject_id: plan.subject_id, chapter_id: plan.chapter_id, plan_id: plan.id, minutes: plan.minutes, studied_on: plan.planned_on > today ? today : plan.planned_on }}
                        onSave={async (input, topics) => {
                          await api.saveSession(input, topics)
                          close()
                          onChange()
                        }}
                      />
                    )}
                  </ModalButton>
                )}
                <ModalButton className="small-button" label="Edit" ariaLabel={`Edit plan: ${title}`} title="Edit plan">
                  {(close) => <EditPlan plan={plan} close={close} onChange={onChange} />}
                </ModalButton>
                <DeletePlan plan={plan} title={title} onChange={onChange} />
              </RowActions>
            </li>
          )
        })}
      </ul>
    </>
  )
}

function DeletePlan({ plan, title, onChange }: { plan: Plan; title: string; onChange: () => void }) {
  const { api } = useStudy()
  const series = plan.series_id
  if (!series) {
    return (
      <ConfirmButton
        className="small-button"
        label="Delete"
        ariaLabel={`Delete plan: ${title}`}
        title="Delete plan"
        message={`“${title}” will be removed from your plan. Study time already recorded is kept.`}
        onConfirm={async () => {
          await api.removePlan(plan.id)
          onChange()
        }}
      />
    )
  }
  return (
    <ModalButton className="small-button" label="Delete" ariaLabel={`Delete plan: ${title}`} title="Delete repeating plan">
      {(close) => (
        <Form
          submitLabel="Delete"
          onSubmit={(v) =>
            attempt(async () => {
              if (v.scope === 'later') await api.removeSeries(series, plan.planned_on)
              else await api.removePlan(plan.id)
              close()
              onChange()
            })
          }
        >
          {() => (
            <>
              <Select label="Delete" name="scope">
                <option value="one">This session only</option>
                <option value="later">This and later unfinished sessions</option>
              </Select>
              <p className="muted">Study time already recorded is kept.</p>
            </>
          )}
        </Form>
      )}
    </ModalButton>
  )
}
