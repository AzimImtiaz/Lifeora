import type { SupabaseClient } from '@supabase/supabase-js'
import { useCallback, useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../auth/context'
import { Field, Form } from '../components/form'
import { RemoteView } from '../components/RemoteView'
import { BackLink, Card, Failure, PageHeader } from '../components/ui'
import { attempt, useRemote } from '../lib/useRemote'
import { useAction } from '../lib/useAction'
import { isNative } from '../native'
import { isShown } from '../sections'
import { askPermission, cancelReminders, checkPermission, renewReminders, sendTest, type Permission } from './phone'
import { readReminders, saveReminders, TOPICS, type Topic } from './settings'

const BLOCKED = 'Notifications for LIFEORA are blocked on this phone. Allow them in the phone settings under Apps, LIFEORA, Notifications, then come back.'

export function DailyReminderPage() {
  const auth = useAuth()
  return (
    <>
      <BackLink to="/settings">Settings</BackLink>
      <PageHeader title="Daily reminder" summary="One notification a day with what is planned." />
      <div className="settings">
        {!isNative() ? (
          <Card title="In the Android app">
            <p>The daily reminder works in the Android app, because a website cannot send anything while it is closed.</p>
            <p className="muted spaced">
              In this browser, <Link to="/tasks/reminders">task reminders</Link> can notify you while LIFEORA is open.
            </p>
          </Card>
        ) : (
          auth.status === 'signedIn' && <OnPhone key={auth.user.id} client={auth.client} userId={auth.user.id} />
        )}
      </div>
    </>
  )
}

function OnPhone({ client, userId }: { client: SupabaseClient; userId: string }) {
  const permission = useRemote(useCallback(() => checkPermission(), []))
  return <RemoteView remote={permission}>{(state) => <Choices client={client} userId={userId} allowed={state} recheck={permission.reload} />}</RemoteView>
}

function Choices({ client, userId, allowed, recheck }: { client: SupabaseClient; userId: string; allowed: Permission; recheck: () => void }) {
  const [settings, setSettings] = useState(() => readReminders(userId))
  const [notice, setNotice] = useState('')
  const { busy, failure, run } = useAction()
  const active = settings.on && allowed === 'granted'
  const save = (values: Record<string, string>) =>
    attempt(async () => {
      setNotice('')
      const next = { on: values.on === 'on', time: values.time ?? settings.time, topics: (Object.keys(TOPICS) as Topic[]).filter((topic) => (isShown(topic) ? values[topic] === 'on' : settings.topics.includes(topic))), always: values.always === 'on' }
      if (next.on && (await askPermission()) !== 'granted') {
        recheck()
        // Shown as a message of the form; nothing was changed.
        return setNotice(BLOCKED)
      }
      saveReminders(userId, next)
      setSettings(next)
      recheck()
      if (!next.on) {
        await cancelReminders()
        return setNotice('The daily reminder is off.')
      }
      await renewReminders(client, userId)
      setNotice(`Saved. The reminder comes every day at ${next.time}.`)
    })
  return (
    <>
      {settings.on && allowed !== 'granted' && <p className="notice">{BLOCKED}</p>}
      <Card title="Reminder">
        <Form submitLabel="Save" validate={(values) => ({ time: values.on === 'on' && !values.time ? 'Choose a time.' : undefined })} onSubmit={save}>
          {(errors) => (
            <>
              <div className="check-list">
                <label>
                  <input type="checkbox" name="on" defaultChecked={settings.on} />
                  Remind me every day
                </label>
              </div>
              <Field label="Time" name="time" type="time" defaultValue={settings.time} error={errors.time} hint="By the clock of this phone, also when you travel. It can come a few minutes late, because Android saves battery." />
              <fieldset className="check-list">
                <legend>Count these</legend>
                {(Object.keys(TOPICS) as Topic[]).filter(isShown).map((topic) => (
                  <label key={topic}>
                    <input type="checkbox" name={topic} defaultChecked={settings.topics.includes(topic)} />
                    {TOPICS[topic]}
                  </label>
                ))}
              </fieldset>
              <div className="check-list">
                <label>
                  <input type="checkbox" name="always" defaultChecked={settings.always} />
                  Also when nothing is planned
                </label>
              </div>
            </>
          )}
        </Form>
        {notice && (
          <p className="notice spaced" role="status">
            {notice}
          </p>
        )}
      </Card>
      <Card title="Good to know">
        <p className="muted">It shows numbers only, no titles or names, because a locked phone shows notifications too. The plan is renewed whenever you open LIFEORA and reaches 30 days ahead, so entries you change on another device count after you open the app here.</p>
        {active && (
          <button className="button spaced" type="button" disabled={busy} onClick={() => run(sendTest)}>
            Send a test notification
          </button>
        )}
        <Failure>{failure}</Failure>
      </Card>
    </>
  )
}
