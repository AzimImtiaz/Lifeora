import type { SupabaseClient } from '@supabase/supabase-js'
import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../auth/context'
import { Field, Form } from '../components/form'
import { BackLink, Card, Failure, PageHeader } from '../components/ui'
import { useAction } from '../lib/useAction'
import { attempt } from '../lib/useRemote'
import { AiFailure, createAiApi } from './api'
import { readChoice } from './choice'
import { forgetOwnKey, keepOwnKey } from './ownKeys'
import { SERVICES } from './services'

export function OwnKeysPage() {
  const auth = useAuth()
  return auth.status === 'signedIn' ? <OwnKeys key={auth.user.id} client={auth.client} userId={auth.user.id} /> : null
}

function OwnKeys({ client, userId }: { client: SupabaseClient; userId: string }) {
  const [own, setOwn] = useState(() => readChoice(userId).own)
  const look = () => setOwn(readChoice(userId).own)
  return (
    <>
      <BackLink to="/settings">Settings</BackLink>
      <PageHeader title="Your own AI keys" summary="Use the AI Assistant with your own account at an AI company." />
      <div className="settings">
        <Card title="How it works">
          <p>
            A key is like a password that lets LIFEORA ask an AI company in your name. You make it on the page of that company, and the company charges you, not LIFEORA. LIFEORA does not limit requests with your own key, so set a spending
            limit there.
          </p>
          <p className="spaced">
            Your key is kept encrypted on this device only. With each message it goes through LIFEORA’s server to the company; the server does not save it. It is in no backup, so enter it again on another device. Never use a key of someone
            else, and never show yours to anyone.
          </p>
          {own.length > 0 && (
            <Link className="button primary spaced" to="/assistant">
              Open AI Assistant
            </Link>
          )}
        </Card>
        {Object.keys(SERVICES).map((id) => (
          <ServiceKey key={id} client={client} userId={userId} id={id} saved={own.includes(id)} onChange={look} />
        ))}
      </div>
    </>
  )
}

function ServiceKey({ client, userId, id, saved, onChange }: { client: SupabaseClient; userId: string; id: string; saved: boolean; onChange: () => void }) {
  const api = useMemo(() => createAiApi(client), [client])
  const { busy, failure, run } = useAction()
  const [warning, setWarning] = useState('')
  const service = SERVICES[id]
  if (!service) return null
  const save = (key: string) =>
    attempt(async () => {
      setWarning('')
      try {
        await api.ask({ feature: 'test', prompt: 'Answer with OK.', service: id, key })
      } catch (error) {
        // The key itself is right in these two cases.
        if (!(error instanceof AiFailure) || !['own_credit', 'own_quota'].includes(error.code)) throw error
        setWarning(error.message)
      }
      await keepOwnKey(userId, id, key)
      onChange()
    })
  return (
    <Card title={service.name}>
      <p>{service.cost}</p>
      <p className="muted">{service.note}</p>
      {saved ? (
        <>
          <p role="status" className="spaced">
            Your key is saved on this device.
          </p>
          {warning && <p className="notice">{warning}</p>}
          <Failure>{failure}</Failure>
          <button className="button spaced" type="button" disabled={busy} onClick={() => run(() => forgetOwnKey(userId, id).then(onChange))}>
            Remove key for {service.name}
          </button>
          <p className="muted">This removes it from this device. To make it useless everywhere, delete it at {service.company} too.</p>
        </>
      ) : (
        <>
          <p className="spaced">
            <a href={service.keyPage} target="_blank" rel="noreferrer">
              Make a key at {service.company}
            </a>
          </p>
          <Form
            submitLabel={`Check and save key for ${service.name}`}
            validate={({ key = '' }) => ({ key: /^[\x21-\x7e]{16,300}$/.test(key.trim()) ? undefined : 'Paste the whole key, without spaces.' })}
            onSubmit={({ key = '' }) => save(key.trim())}
          >
            {(errors) => (
              <Field
                label={`Key for ${service.name}`}
                name="key"
                type="password"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                hint={`To check it, LIFEORA sends one short test question to ${service.company}.`}
                error={errors.key}
              />
            )}
          </Form>
        </>
      )}
    </Card>
  )
}
