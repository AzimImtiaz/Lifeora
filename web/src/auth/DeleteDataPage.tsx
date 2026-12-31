import type { SupabaseClient, User } from '@supabase/supabase-js'
import { useState } from 'react'
import { Link } from 'react-router'
import { useAppearance } from '../appearance/context'
import { DEFAULTS } from '../appearance/preferences'
import { Field, Form } from '../components/form'
import { Modal } from '../components/Modal'
import { BackLink, Card, PageHeader } from '../components/ui'
import { formatNumber } from '../lib/format'
import { attempt } from '../lib/useRemote'
import { isNative } from '../native'
import { useAuth } from './context'
import { deleteAllData } from './deleteData'

export function DeleteDataPage() {
  const auth = useAuth()
  return auth.status === 'signedIn' ? <Page key={auth.user.id} client={auth.client} user={auth.user} /> : null
}

function Page({ client, user }: { client: SupabaseClient; user: User }) {
  const look = useAppearance()
  const [asking, setAsking] = useState(false)
  const [working, setWorking] = useState(false)
  const [removed, setRemoved] = useState<number>()
  return (
    <>
      <BackLink to="/settings">Settings</BackLink>
      <PageHeader title="Delete all data" summary="Start again with an empty LIFEORA. Your account stays." />
      <div className="settings">
        {removed !== undefined ? (
          <Card title="Your data is deleted">
            <p role="status">{`${formatNumber(removed)} ${removed === 1 ? 'entry was' : 'entries were'} deleted, with all files. Your account is still there.`}</p>
            <Link className="button spaced" to="/">
              Go to the Dashboard
            </Link>
          </Card>
        ) : (
          <>
            <Card title="This will be deleted">
              <ul className="plain-list">
                <li>All entries of Study, Tasks, Money, Fitness, Food, Tuition, Trackers and Islamic, with projects, budgets, goals, plans and history</li>
                <li>All photos and files you added, with your profile photo and background picture</li>
                <li>Your look, saved themes, reminder rules for tasks and water sizes</li>
                <li>What this device remembers of them</li>
              </ul>
            </Card>
            <Card title="This stays">
              <ul className="plain-list">
                <li>Your account: email address, password, name, currency, time zone and first day of the week</li>
                <li>Backups you saved on your devices or in Google Drive</li>
                <li>The number of AI requests you made, without any words</li>
                {!isNative() && <li>Entries of the classic app, which are only in this browser</li>}
              </ul>
              <p className="muted spaced">
                To remove the account as well, use <Link to="/account">Delete my account</Link> instead.
              </p>
            </Card>
            <Card title="Before you go on">
              <p>
                This cannot be undone. <Link to="/settings/backup">Make a backup</Link> first if you may want anything back; it can be restored into this account.
              </p>
              <button className="button danger spaced" type="button" onClick={() => setAsking(true)}>
                Delete all data
              </button>
            </Card>
          </>
        )}
      </div>
      {asking && (
        <Modal title="Delete all data" locked={working} onClose={() => setAsking(false)}>
          <Form
            submitLabel="Delete all my data"
            validate={(v) => ({ password: v.password ? undefined : 'Enter your password.', sure: v.sure === 'DELETE' ? undefined : 'Type DELETE in capital letters.' })}
            onSubmit={({ password = '' }) =>
              attempt(async () => {
                setWorking(true)
                try {
                  const count = await deleteAllData(client, user.id, user.email ?? '', password)
                  // This device still shows the old look. If saving fails, it is sent again later.
                  await look.save(DEFAULTS, []).catch(() => undefined)
                  setRemoved(count)
                  setAsking(false)
                } finally {
                  setWorking(false)
                }
              })
            }
          >
            {(errors) => (
              <>
                <p>Every entry and file of {user.email} will be deleted for good. The account stays.</p>
                <Field label="Your password" name="password" type="password" autoComplete="current-password" error={errors.password} />
                <Field label="Type DELETE to confirm" name="sure" autoComplete="off" error={errors.sure} />
              </>
            )}
          </Form>
        </Modal>
      )}
    </>
  )
}
