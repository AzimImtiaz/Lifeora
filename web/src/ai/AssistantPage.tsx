import type { SupabaseClient } from '@supabase/supabase-js'
import { ListPlus, MessageSquarePlus, SendHorizontal } from 'lucide-react'
import { useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../auth/context'
import { Form, Select } from '../components/form'
import { RemoteView } from '../components/RemoteView'
import { Card, Failure, PageHeader } from '../components/ui'
import { localTime } from '../lib/format'
import { remember } from '../lib/saved'
import { attempt, useRemote, userMessage, UserError } from '../lib/useRemote'
import { createAiApi, MAX_EARLIER, MAX_PROMPT, type Allowance, type ChatMessage } from './api'
import { readChoice, saveChoice } from './choice'
import { readEntries } from './entries'
import { ProposalCard } from './ProposalCard'
import { proposalPrompt, readProposal, type Proposed } from './proposal'
import { readOwnKey } from './ownKeys'
import { SERVICES } from './services'

interface Shown extends ChatMessage {
  service?: string
  cut?: boolean
  withEntries?: boolean
}
const IDEAS = ['Help me plan my study week', 'Put my tasks in a sensible order', 'Suggest a realistic routine for tomorrow']

export function AssistantPage() {
  const auth = useAuth()
  return auth.status === 'signedIn' ? <Assistant key={auth.user.id} client={auth.client} userId={auth.user.id} /> : null
}

function Assistant({ client, userId }: { client: SupabaseClient; userId: string }) {
  const [choice, setChoice] = useState(() => readChoice(userId))
  return (
    <div className="assistant">
      <PageHeader title="AI Assistant" summary="Help with study plans, tasks and your time." />
      {choice.off ? (
        <Card title="Turned off">
          <p>You turned the AI Assistant off on this device. Nothing is sent while it is off.</p>
          <button className="button spaced" type="button" onClick={() => setChoice(saveChoice(userId, { off: false }))}>
            Turn it on
          </button>
        </Card>
      ) : (
        <Ready client={client} userId={userId} />
      )}
    </div>
  )
}

function Ready({ client, userId }: { client: SupabaseClient; userId: string }) {
  const api = useMemo(() => createAiApi(client), [client])
  const remote = useRemote(
    useCallback(async () => {
      const found = await api.allowance()
      saveChoice(userId, { offered: found.allowed, asked: Date.now() })
      return found
    }, [api, userId]),
  )
  return (
    <RemoteView remote={remote}>
      {(allowance) => {
        const own = readChoice(userId).own.filter((id) => allowance.own?.includes(id))
        const shared = allowance.allowed ? (allowance.services ?? ['gemini']) : []
        // The person's own keys first. Services that this version of the app cannot explain are left out.
        const offered = [...new Set([...own, ...shared])].filter((id) => SERVICES[id])
        if (offered.length) return <Chat client={client} userId={userId} api={api} allowance={allowance} offered={offered} own={own} refresh={remote.reload} />
        if (!allowance.own?.length) return <p>{allowance.allowed ? 'No AI service is set up on the server yet.' : 'AI is not available for this account. It is being tested with a few chosen accounts first.'}</p>
        return (
          <Card title="Use your own key">
            <p>The AI Assistant works with your own account at Google, OpenAI, Anthropic or DeepSeek. Google has a free plan.</p>
            <Link className="button primary spaced" to="/settings/ai-keys">
              Add a key
            </Link>
          </Card>
        )
      }}
    </RemoteView>
  )
}

function Chat({ client, userId, api, allowance, offered, own, refresh }: { client: SupabaseClient; userId: string; api: ReturnType<typeof createAiApi>; allowance: Allowance; offered: string[]; own: string[]; refresh: () => void }) {
  /** Only in memory while the app is open, and gone after signing out. */
  const kept = useMemo(() => remember<Shown[]>(client, userId, 'assistant'), [client, userId])
  const [messages, setMessages] = useState<Shown[]>(() => kept.read()?.data ?? [])
  const [picked, setPicked] = useState(offered[0] ?? '')
  const [agreed, setAgreed] = useState(() => readChoice(userId).agreed)
  const [text, setText] = useState('')
  const [waiting, setWaiting] = useState<Shown>()
  const [failure, setFailure] = useState('')
  const [withEntries, setWithEntries] = useState(false)
  const [entries, setEntries] = useState<{ text?: string; error?: string }>({})
  const [proposed, setProposed] = useState<Proposed[]>()
  const [collecting, setCollecting] = useState(false)
  const field = useRef<HTMLTextAreaElement>(null)
  const end = useRef<HTMLDivElement>(null)
  /** An answer that arrives after "New chat" belongs to the old one. */
  const round = useRef(0)
  const id = useId()
  const serviceId = offered.includes(picked) ? picked : (offered[0] ?? '')
  const service = SERVICES[serviceId]
  const ownKey = own.includes(serviceId)
  /** Which service answers, and the person's own key if there is one. */
  const withKey = async () => {
    if (!ownKey) return { service: serviceId }
    const key = await readOwnKey(userId, serviceId).catch(() => undefined)
    if (!key) throw new UserError('Your key could not be read on this device. Enter it again under Settings, Your own AI keys.')
    return { service: serviceId, key }
  }
  useEffect(() => {
    if (messages.length || waiting) end.current?.scrollIntoView?.({ block: 'end' })
  }, [messages, waiting])

  const keep = (next: Shown[]) => {
    kept.write(next)
    setMessages(next)
  }
  const addEntries = async (wanted: boolean) => {
    setWithEntries(wanted)
    if (!wanted) return
    setEntries({})
    try {
      setEntries({ text: await readEntries(client, userId) })
    } catch (error) {
      setEntries({ error: userMessage(error) })
    }
  }

  /** The newest messages, as many as the server accepts. What another company answered is not passed on to this one. */
  const earlier = () => {
    let size = 0
    const cut = messages.findLastIndex(({ text, service }) => (size += text.length) > MAX_EARLIER || (service && service !== serviceId))
    return messages.slice(cut + 1).map(({ from, text }) => ({ from, text }))
  }

  const send = async (event?: FormEvent) => {
    event?.preventDefault()
    const prompt = text.trim()
    if (waiting || collecting) return
    if (!prompt) {
      setFailure('Write a message first.')
      return field.current?.focus()
    }
    if (withEntries && !entries.text) return setFailure(entries.error ?? 'Your entries are still loading. Try again in a moment.')
    const before = earlier()
    setProposed(undefined)
    const mine: Shown = { from: 'person', text: prompt, withEntries }
    const current = ++round.current
    setFailure('')
    setWaiting(mine)
    setText('')
    try {
      const answer = await api.ask({
        feature: 'chat',
        prompt,
        ...(await withKey()),
        ...(before.length > 0 && { earlier: before }),
        ...(withEntries && { entries: entries.text }),
      })
      if (round.current !== current) return
      keep([
        ...messages,
        mine,
        {
          from: 'assistant',
          text: answer.text,
          cut: answer.cut,
          service: answer.service,
        },
      ])
      // The service remembers nothing, but the answer is part of the conversation from now on.
      setWithEntries(false)
    } catch (error) {
      if (round.current !== current) return
      setFailure(userMessage(error))
      setText(prompt)
    } finally {
      if (round.current === current) setWaiting(undefined)
      refresh()
    }
  }

  /** Asks for the plan as a list. The person checks it before anything is saved. */
  const propose = async () => {
    const current = ++round.current
    setFailure('')
    setProposed(undefined)
    setCollecting(true)
    try {
      const answer = await api.ask({ feature: 'entries', prompt: proposalPrompt(), ...(await withKey()), earlier: earlier() })
      if (round.current === current) setProposed(readProposal(answer.text))
    } catch (error) {
      if (round.current === current) setFailure(userMessage(error))
    } finally {
      if (round.current === current) setCollecting(false)
      refresh()
    }
  }

  if (!service) return null
  const serviceChoice = offered.length > 1 && (
    <Select
      label="AI service"
      value={serviceId}
      disabled={waiting !== undefined}
      onChange={(event) => {
        setPicked(event.target.value)
        setWithEntries(false)
      }}
    >
      {offered.map((option) => (
        <option key={option} value={option}>
          {SERVICES[option]?.name}
        </option>
      ))}
    </Select>
  )
  // Each company has other rules, so each one is accepted on its own.
  if (!agreed.includes(serviceId))
    return (
      <Card title="Before you start">
        {serviceChoice}
        <p className="spaced">
          Your messages go to {service.company}, whose service {service.name} answers them. {service.note}
        </p>
        <p className="spaced">
          Do not write anything personal, confidential or about other people. {service.entries ? 'LIFEORA adds your tasks and study plans only when you ask for it, and shows them to you first.' : 'LIFEORA adds none of your entries.'} It
          does not store the chat. Answers can be wrong.
        </p>
        <p className="spaced">
          <Link to="/privacy">Privacy policy</Link>
        </p>
        <Form
          key={serviceId}
          submitLabel="Start"
          validate={({ adult }) => ({
            adult: adult ? undefined : 'Tick this first.',
          })}
          onSubmit={() =>
            attempt(() =>
              Promise.resolve(
                setAgreed(
                  saveChoice(userId, {
                    agreed: [...readChoice(userId).agreed.filter((one) => one !== serviceId), serviceId],
                  }).agreed,
                ),
              ),
            )
          }
        >
          {(errors) => (
            <>
              <label className="check-line">
                <input type="checkbox" name="adult" />I am 18 or older and will not write anything private
              </label>
              {errors.adult && <p className="error">{errors.adult}</p>}
            </>
          )}
        </Form>
      </Card>
    )

  const used = !ownKey && allowance.remaining <= 0
  const shown = waiting ? [...messages, waiting] : messages
  return (
    <>
      <div className="assistant-bar">
        {serviceChoice}
        <p className="muted">{ownKey ? <Link to="/settings/ai-keys">Your own key</Link> : `${allowance.remaining} of ${allowance.per_day} left today`}</p>
        {shown.length > 0 && (
          <button
            className="button"
            type="button"
            onClick={() => {
              round.current++
              setWaiting(undefined)
              setCollecting(false)
              setProposed(undefined)
              setFailure('')
              keep([])
            }}
          >
            <MessageSquarePlus aria-hidden="true" />
            New chat
          </button>
        )}
      </div>
      <div className="chat" role="log" aria-label="Conversation">
        {shown.map((message, index) => (
          <div key={index} className={message.from === 'person' ? 'message mine' : 'message'}>
            <span className="sr-only">{message.from === 'person' ? 'You:' : 'Assistant:'}</span>
            <p className="ai-answer">{message.text}</p>
            {message.withEntries && <p className="muted">With your tasks and study plans</p>}
            {message.cut && <p className="muted">The answer reached the length limit and stops here.</p>}
            {message.from === 'assistant' && <p className="muted">Written by {SERVICES[message.service ?? '']?.name ?? 'AI'}. Check what matters.</p>}
          </div>
        ))}
        {waiting && <p className="loading">Writing an answer</p>}
        {collecting && <p className="loading">Making the list</p>}
      </div>
      {proposed && <ProposalCard client={client} userId={userId} proposed={proposed} onClose={() => setProposed(undefined)} />}
      {!waiting && !collecting && !proposed && messages.at(-1)?.service === serviceId && (
        <button className="button make-entries" type="button" disabled={used} onClick={() => void propose()}>
          <ListPlus aria-hidden="true" />
          Make tasks and study plans
        </button>
      )}
      {shown.length === 0 && (
        <div className="ideas">
          <p className="muted">You could start with one of these:</p>
          {IDEAS.map((idea) => (
            <button
              key={idea}
              className="button"
              type="button"
              onClick={() => {
                setText(idea)
                field.current?.focus()
              }}
            >
              {idea}
            </button>
          ))}
        </div>
      )}
      <form className="composer" onSubmit={send} aria-label="Message">
        <label className="sr-only" htmlFor={id}>
          Your message
        </label>
        <div className="field">
          <textarea
            id={id}
            ref={field}
            rows={3}
            maxLength={MAX_PROMPT}
            placeholder="Write a message"
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) void send()
            }}
          />
        </div>
        <div className="composer-foot">
          {service.entries ? (
            <label className="check-line">
              <input type="checkbox" checked={withEntries} disabled={waiting !== undefined} onChange={(event) => void addEntries(event.target.checked)} />
              Add my open tasks and study plans
            </label>
          ) : (
            <p className="muted">
              Write what {service.name} should know. Your entries are not added, because {service.company} may use them.
            </p>
          )}
          <button className="button primary" type="submit" disabled={waiting !== undefined || collecting || used}>
            <SendHorizontal aria-hidden="true" />
            Send
          </button>
        </div>
        {withEntries && (
          <details>
            <summary>See what is sent to {service.company}</summary>
            <p className="ai-answer muted">{entries.text ?? entries.error ?? 'Loading your entries'}</p>
          </details>
        )}
        <Failure>{failure}</Failure>
        {used && <p className="notice">You have used all your AI requests for today. You get new ones at {localTime(allowance.resets_at)}.</p>}
      </form>
      <div ref={end} />
    </>
  )
}
