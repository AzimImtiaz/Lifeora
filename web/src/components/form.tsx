import { useId, useState, type ComponentProps, type FormEvent, type ReactNode } from 'react'

export function Field({ label, hint, error, ...input }: ComponentProps<'input'> & { label: string; hint?: string; error?: string }) {
  const id = useId()
  const note = error ?? hint
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input {...input} id={id} aria-invalid={error ? true : undefined} aria-describedby={note ? `${id}-note` : undefined} />
      {note && (
        <p id={`${id}-note`} className={error ? 'error' : 'muted'}>
          {note}
        </p>
      )}
    </div>
  )
}

export function Select({ label, children, ...select }: ComponentProps<'select'> & { label: string }) {
  const id = useId()
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select {...select} id={id}>
        {children}
      </select>
    </div>
  )
}

export function TextArea({ label, ...textarea }: ComponentProps<'textarea'> & { label: string }) {
  const id = useId()
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <textarea rows={3} {...textarea} id={id} />
    </div>
  )
}

export type Errors = Partial<Record<string, string>>

/** Checks the fields, prevents double submission, and shows one message if the request fails. */
export function Form({
  submitLabel,
  validate,
  onSubmit,
  children,
}: {
  submitLabel: string
  validate?: (values: Record<string, string>) => Errors
  /** Returns a message to show when it did not work. */
  onSubmit: (values: Record<string, string>) => Promise<string | undefined>
  children: (errors: Errors) => ReactNode
}) {
  const [errors, setErrors] = useState<Errors>({})
  const [failure, setFailure] = useState<string>()
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const form = event.currentTarget
    const values = Object.fromEntries([...new FormData(form)].map(([name, value]) => [name, String(value)]))
    const found = validate?.(values) ?? {}
    setErrors(found)
    setFailure(undefined)
    const firstInvalid = Object.keys(found).find((name) => found[name])
    if (firstInvalid) {
      form.querySelector<HTMLElement>(`[name="${firstInvalid}"]`)?.focus()
      return
    }
    setBusy(true)
    try {
      setFailure(await onSubmit(values))
    } catch {
      setFailure('Something went wrong. Try again in a moment.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="form" onSubmit={submit} noValidate>
      {children(errors)}
      {failure && (
        <p className="error" role="alert">
          {failure}
        </p>
      )}
      <button className="button primary" type="submit" disabled={busy}>
        {busy ? 'Please wait' : submitLabel}
      </button>
    </form>
  )
}
