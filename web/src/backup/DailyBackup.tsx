import type { SupabaseClient } from '@supabase/supabase-js'
import { Archive } from 'lucide-react'
import { useState } from 'react'
import { ModalButton } from '../components/Modal'
import { turnOffAutomatic, wasAsked } from './automatic'
import { AutomaticForm } from './AutomaticForm'

/** Offers the daily backup on the dashboard until the person has turned it on or said no. */
export default function DailyBackup({ client, userId }: { client: SupabaseClient; userId: string }) {
  const [state, setState] = useState<'ask' | 'on' | 'hidden'>(() => (wasAsked(userId) ? 'hidden' : 'ask'))
  if (state === 'hidden') return null
  if (state === 'on')
    return (
      <div className="alerts">
        <p className="alert" role="status">
          <Archive aria-hidden="true" />
          <span>Daily backup is on. The first one is saved on this phone.</span>
        </p>
      </div>
    )
  return (
    <div className="alerts">
      <div className="alert offer">
        <Archive aria-hidden="true" />
        <span>Back up every day by itself? Choose a password once.</span>
        <div className="actions">
          <ModalButton className="button primary pay" label="Turn on" ariaLabel="Turn on daily backup" title="Daily backup">
            {(close) => (
              <>
                <p className="muted card-line">Once a day, when you open LIFEORA, a locked copy is saved on this phone in Documents, LIFEORA, Automatic. The newest five are kept.</p>
                <AutomaticForm
                  daily
                  client={client}
                  userId={userId}
                  onDone={() => {
                    close()
                    setState('on')
                  }}
                />
              </>
            )}
          </ModalButton>
          <button className="small-button" type="button" onClick={() => void turnOffAutomatic(userId).then(() => setState('hidden'))}>
            No, thanks
          </button>
        </div>
      </div>
    </div>
  )
}
