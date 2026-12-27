import { Plus, X } from 'lucide-react'
import { useId, useState } from 'react'
import { Field, Form, Select, TextArea, type Errors } from '../components/form'
import { attempt } from '../lib/useRemote'
import type { FieldInput, FieldType, Frequency, GoalPeriod, Tracker, TrackerField, TrackerGoal, TrackerGoalInput, TrackerInput, TrackerRecord, Value } from './api'
import { FIELD_TYPES, FREQUENCIES, GOAL_PERIODS, isNumeric } from './shared'

type Values = Record<string, string>
const DECIMAL = /^-?\d{1,12}([.,]\d{1,6})?$/
const toNumber = (text: string) => Number(text.trim().replace(',', '.'))

function FieldRow({ index, field, fixedType, errors, onRemove }: { index: number; field?: TrackerField; fixedType?: boolean; errors: Errors; onRemove?: () => void }) {
  const [type, setType] = useState<FieldType>(field?.type ?? 'number')
  const name = (part: string) => `${part}-${index}`
  return (
    <fieldset className="field-box">
      <legend className="sr-only">{`Field ${index + 1}`}</legend>
      <div className="field-row">
        <Field label="Field name" name={name('label')} maxLength={200} defaultValue={field?.label} error={errors[name('label')]} />
        {fixedType ? (
          <Field label="Type" readOnly defaultValue={FIELD_TYPES[type]} hint="Fixed, so that old records stay readable." />
        ) : (
          <Select label="Type" name={name('type')} value={type} onChange={(event) => setType(event.target.value as FieldType)}>
            {Object.entries(FIELD_TYPES).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </Select>
        )}
      </div>
      {type === 'number' && <Field label="Unit (optional)" name={name('unit')} maxLength={200} defaultValue={field?.unit ?? ''} placeholder="pages, km, hours" />}
      {type === 'dropdown' && <TextArea label="Choices, one on each line" name={name('options')} maxLength={5000} defaultValue={field?.options.join('\n')} />}
      {errors[name('options')] && <p className="error">{errors[name('options')]}</p>}
      <div className="actions">
        <label className="check-line">
          <input type="checkbox" name={name('required')} defaultChecked={field?.required} />
          Required
        </label>
        {onRemove && (
          <button className="small-button" type="button" onClick={onRemove} aria-label={`Remove field ${index + 1}`}>
            <X aria-hidden="true" />
            Remove
          </button>
        )}
      </div>
    </fieldset>
  )
}

const choices = (text = '') => [...new Set(text.split('\n').map((line) => line.trim()).filter(Boolean))]
const fieldErrors = (v: Values, index: number, type: string | undefined): Errors => ({
  [`label-${index}`]: v[`label-${index}`]?.trim() ? undefined : 'Enter a name.',
  [`options-${index}`]: type === 'dropdown' && !choices(v[`options-${index}`]).length ? 'Enter at least one choice.' : undefined,
})
const readField = (v: Values, index: number, type: FieldType): FieldInput => ({
  label: v[`label-${index}`]?.trim() ?? '',
  type,
  required: v[`required-${index}`] === 'on',
  unit: type === 'number' ? v[`unit-${index}`]?.trim() || null : null,
  options: type === 'dropdown' ? choices(v[`options-${index}`]) : [],
})

export function FieldForm({ field, onSave }: { field?: TrackerField; onSave: (input: FieldInput) => Promise<void> }) {
  const typeOf = (v: Values) => (field?.type ?? v['type-0'] ?? 'number') as FieldType
  return (
    <Form submitLabel="Save field" validate={(v) => fieldErrors(v, 0, typeOf(v))} onSubmit={(v) => attempt(() => onSave(readField(v, 0, typeOf(v))))}>
      {(errors) => <FieldRow index={0} field={field} fixedType={field !== undefined} errors={errors} />}
    </Form>
  )
}

export function TrackerForm({ tracker, categories, onSave }: { tracker?: Tracker; categories: string[]; onSave: (input: TrackerInput, fields: FieldInput[]) => Promise<void> }) {
  const [frequency, setFrequency] = useState<Frequency>(tracker?.frequency ?? 'daily')
  const [rows, setRows] = useState([0])
  const list = useId()
  return (
    <Form
      submitLabel={tracker ? 'Save tracker' : 'Create tracker'}
      validate={(v) => ({
        name: v.name?.trim() ? undefined : 'Enter a name.',
        every_days: frequency !== 'custom' || (/^\d{1,3}$/.test(v.every_days ?? '') && Number(v.every_days) >= 1 && Number(v.every_days) <= 366) ? undefined : 'Enter a number from 1 to 366.',
        ...(tracker ? {} : Object.assign({}, ...rows.map((index) => fieldErrors(v, index, v[`type-${index}`])))),
      })}
      onSubmit={(v) =>
        attempt(() =>
          onSave(
            { name: v.name?.trim() ?? '', description: v.description?.trim() ?? '', category: v.category?.trim() ?? '', frequency, every_days: frequency === 'custom' ? Number(v.every_days) : null },
            tracker ? [] : rows.map((index) => readField(v, index, v[`type-${index}`] as FieldType)),
          ),
        )
      }
    >
      {(errors) => (
        <>
          <Field label="Name" name="name" maxLength={200} defaultValue={tracker?.name} error={errors.name} placeholder="Reading, sleep, car costs" />
          <div className="field-row">
            <Field label="Category (optional)" name="category" list={list} maxLength={200} autoComplete="off" defaultValue={tracker?.category_name ?? ''} />
            <Select label="How often" name="frequency" value={frequency} onChange={(event) => setFrequency(event.target.value as Frequency)}>
              {Object.entries(FREQUENCIES).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </Select>
          </div>
          <datalist id={list}>
            {categories.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
          {frequency === 'custom' && <Field label="Days between records" name="every_days" inputMode="numeric" defaultValue={tracker?.every_days ?? 2} error={errors.every_days} />}
          <TextArea label="Description (optional)" name="description" maxLength={2000} defaultValue={tracker?.description} />
          {!tracker && (
            <>
              <h3>Fields</h3>
              <p className="muted">What you want to write down each time. You can add more later.</p>
              {rows.map((index) => (
                <FieldRow key={index} index={index} errors={errors} onRemove={rows.length > 1 ? () => setRows(rows.filter((row) => row !== index)) : undefined} />
              ))}
              <button className="button" type="button" onClick={() => setRows([...rows, Math.max(...rows) + 1])}>
                <Plus aria-hidden="true" />
                Add another field
              </button>
            </>
          )}
        </>
      )}
    </Form>
  )
}

function readValue(field: TrackerField, typed: string | undefined): Value | undefined {
  if (field.type === 'checkbox') return typed === 'on'
  const text = typed?.trim()
  if (!text) return undefined
  return isNumeric(field) ? toNumber(text) : text
}
function valueError(field: TrackerField, typed: string | undefined): string | undefined {
  const text = typed?.trim() ?? ''
  if (field.type === 'checkbox') return undefined
  if (!text) return field.required ? `${field.label} is required.` : undefined
  if (field.type === 'number' && !DECIMAL.test(text)) return 'Enter a number.'
  if (field.type === 'currency' && !/^-?\d{1,11}([.,]\d{1,2})?$/.test(text)) return 'Enter an amount with at most 2 decimals.'
  return undefined
}

function ValueInput({ field, value, error }: { field: TrackerField; value: Value | undefined; error?: string }) {
  const label = [field.label, field.unit && `(${field.unit})`, !field.required && field.type !== 'checkbox' && '(optional)'].filter(Boolean).join(' ')
  const text = value === undefined ? '' : String(value)
  switch (field.type) {
    case 'checkbox':
      return (
        <label className="check-line">
          <input type="checkbox" name={field.id} defaultChecked={value === true} />
          {field.label}
        </label>
      )
    case 'dropdown':
      return (
        <div>
          <Select label={label} name={field.id} defaultValue={text}>
            <option value="">Choose</option>
            {[...new Set([...field.options, ...(text ? [text] : [])])].map((option) => (
              <option key={option}>{option}</option>
            ))}
          </Select>
          {error && <p className="error">{error}</p>}
        </div>
      )
    case 'long_text':
      return (
        <div>
          <TextArea label={label} name={field.id} maxLength={10000} defaultValue={text} />
          {error && <p className="error">{error}</p>}
        </div>
      )
    default:
      return <Field label={label} name={field.id} type={field.type === 'date' || field.type === 'time' ? field.type : 'text'} inputMode={isNumeric(field) ? 'decimal' : undefined} autoComplete="off" maxLength={500} defaultValue={text} error={error} />
  }
}

export function RecordForm({ fields, record, today, onSave }: { fields: TrackerField[]; record?: TrackerRecord; today: string; onSave: (input: Omit<TrackerRecord, 'id'>) => Promise<void> }) {
  const active = fields.filter((field) => !field.archived)
  return (
    <Form
      submitLabel="Save record"
      validate={(v) => ({ recorded_on: v.recorded_on ? undefined : 'Choose the date.', ...Object.fromEntries(active.map((field) => [field.id, valueError(field, v[field.id])])) })}
      onSubmit={(v) =>
        attempt(() => {
          // Values of archived fields stay on the record.
          const data: Record<string, Value> = Object.fromEntries(Object.entries(record?.data ?? {}).filter(([id]) => !active.some((field) => field.id === id)))
          for (const field of active) {
            const value = readValue(field, v[field.id])
            if (value !== undefined) data[field.id] = value
          }
          return onSave({ recorded_on: v.recorded_on ?? '', data })
        })
      }
    >
      {(errors) => (
        <>
          <Field label="Date" name="recorded_on" type="date" defaultValue={record?.recorded_on ?? today} error={errors.recorded_on} />
          {active.map((field) => (
            <ValueInput key={field.id} field={field} value={record?.data[field.id]} error={errors[field.id]} />
          ))}
        </>
      )}
    </Form>
  )
}

export function TrackerGoalForm({ goal, fields, onSave }: { goal?: TrackerGoal; fields: TrackerField[]; onSave: (input: TrackerGoalInput) => Promise<void> }) {
  const numeric = fields.filter((field) => isNumeric(field) && (!field.archived || field.id === goal?.tracker_field_id))
  return (
    <Form
      submitLabel="Save goal"
      validate={(v) => ({ title: v.title?.trim() ? undefined : 'Enter a name.', target: DECIMAL.test(v.target?.trim() ?? '') && toNumber(v.target ?? '') > 0 ? undefined : 'Enter a number above 0.' })}
      onSubmit={(v) =>
        attempt(() => onSave({ title: v.title?.trim() ?? '', metric: v.measure === 'records' ? 'records' : 'total', tracker_field_id: v.measure === 'records' ? null : (v.measure ?? null), target: toNumber(v.target ?? ''), period: v.period as GoalPeriod }))
      }
    >
      {(errors) => (
        <>
          <Field label="Name" name="title" maxLength={200} defaultValue={goal?.title} error={errors.title} placeholder="Read 100 pages" />
          <Select label="What counts" name="measure" defaultValue={goal?.tracker_field_id ?? (goal ? 'records' : (numeric[0]?.id ?? 'records'))}>
            {numeric.map((field) => (
              <option key={field.id} value={field.id}>
                {`Total of ${field.label}`}
              </option>
            ))}
            <option value="records">Number of records</option>
          </Select>
          <div className="field-row">
            <Field label="Target" name="target" inputMode="decimal" autoComplete="off" defaultValue={goal?.target ?? ''} error={errors.target} />
            <Select label="Period" name="period" defaultValue={goal?.period ?? 'weekly'}>
              {Object.entries(GOAL_PERIODS).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </Select>
          </div>
        </>
      )}
    </Form>
  )
}
