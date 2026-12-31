import type { SupabaseClient } from '@supabase/supabase-js'
import { useState } from 'react'
import { Field, Form, Select } from '../components/form'
import { attempt } from '../lib/useRemote'
import { turnOnAutomatic } from './automatic'
import { passwordErrors, useStayOnPage } from './shared'

/** Asks for the password once. After that the backups are made without a question. `daily` leaves out the choice. */
export function AutomaticForm({ client, userId, daily = false, onDone }: { client: SupabaseClient; userId: string; daily?: boolean; onDone: () => void }) {
  const [step, setStep] = useState('')
  useStayOnPage(step !== '')
  return (
    <>
      <Form
        submitLabel={daily ? 'Turn on daily backup' : 'Turn on automatic backup'}
        validate={passwordErrors}
        onSubmit={({ password = '', often }) =>
          attempt(async () => {
            try {
              await turnOnAutomatic(client, userId, password, often === 'weekly' ? 'weekly' : 'daily', setStep)
              onDone()
            } finally {
              setStep('')
            }
          })
        }
      >
        {(errors) => (
          <>
            {!daily && (
              <Select label="How often" name="often" defaultValue="daily">
                <option value="daily">Every day</option>
                <option value="weekly">Every week</option>
              </Select>
            )}
            <Field label="Password for automatic backups" name="password" type="password" autoComplete="new-password" error={errors.password} hint="You need it to restore one. Nobody can recover it, so write it down somewhere safe." />
            <Field label="Repeat this password" name="again" type="password" autoComplete="new-password" error={errors.again} />
          </>
        )}
      </Form>
      {step && (
        <p className="muted spaced" role="status">
          {step}
        </p>
      )}
    </>
  )
}
