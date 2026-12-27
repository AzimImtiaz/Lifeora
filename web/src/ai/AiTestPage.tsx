import type { SupabaseClient } from '@supabase/supabase-js'
import { useCallback, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../auth/context'
import { Form, TextArea } from '../components/form'
import { RemoteView } from '../components/RemoteView'
import { BackLink, Card, PageHeader } from '../components/ui'
import { localTime } from '../lib/format'
import { attempt, useRemote } from '../lib/useRemote'
import { createAiApi, MAX_PROMPT, type AiAnswer } from './api'

function AiTest({ client }: { client: SupabaseClient }) {
  const api = useMemo(() => createAiApi(client), [client])
  const remote = useRemote(useCallback(() => api.allowance(), [api]))
  const [answer, setAnswer] = useState<AiAnswer>()
  const [asking, setAsking] = useState(false)

  const ask = ({ prompt = '' }: Record<string, string>) =>
    attempt(async () => {
      setAnswer(undefined)
      setAsking(true)
      try {
        setAnswer(await api.ask('test', prompt.trim()))
      } finally {
        setAsking(false)
        remote.reload()
      }
    })

  return (
    <RemoteView remote={remote}>
      {({ allowed, remaining, per_day, resets_at }) =>
        allowed ? (
          <div className="settings">
            <Card title="Before you write">
              <p>Your question goes to Google, whose Gemini service answers it. On the free plan Google may use questions and answers to improve its products, and people at Google may read them.</p>
              <p className="spaced">Do not write anything personal, confidential or about other people. LIFEORA does not store what you write or the answer, and does not add your entries.</p>
              <p className="spaced">
                <Link to="/privacy">Privacy policy</Link>
              </p>
            </Card>
            <Card title="Ask" aside={<span className="muted">{`${remaining} of ${per_day} left today`}</span>}>
              <Form
                submitLabel="Send"
                validate={({ prompt = '', agreed }) => ({
                  ...(!prompt.trim() && { prompt: 'Write a question first.' }),
                  ...(!agreed && { agreed: 'Tick this first.' }),
                })}
                onSubmit={ask}
              >
                {(errors) => (
                  <>
                    <TextArea label="Your question" name="prompt" rows={4} maxLength={MAX_PROMPT} />
                    {errors.prompt && <p className="error">{errors.prompt}</p>}
                    <label className="check-line">
                      <input type="checkbox" name="agreed" />
                      I am 18 or older and will not write anything private
                    </label>
                    {errors.agreed && <p className="error">{errors.agreed}</p>}
                  </>
                )}
              </Form>
              <p className="muted spaced">New requests are added at {localTime(resets_at)}.</p>
            </Card>
            {/* Always there, so that screen readers announce what appears in it. */}
            <div role="status">
              {asking && <p className="loading">Waiting for the answer</p>}
              {answer && (
                <Card title="Answer">
                  <p className="ai-answer">{answer.text}</p>
                  {answer.cut && <p className="muted spaced">The answer reached the length limit and stops here.</p>}
                  <p className="muted spaced">Written by AI. It can be wrong, so check what matters.</p>
                </Card>
              )}
            </div>
          </div>
        ) : (
          <p>AI is not available for this account. It is being tested with a few chosen accounts first.</p>
        )
      }
    </RemoteView>
  )
}

/** Shows that the connection to the AI service works. Not the later AI chat or planner. */
export function AiTestPage() {
  const auth = useAuth()
  return (
    <>
      <BackLink to="/settings">Settings</BackLink>
      <PageHeader title="AI test" summary="Send a question and see whether an answer comes back." />
      {auth.status === 'signedIn' && <AiTest client={auth.client} />}
    </>
  )
}
