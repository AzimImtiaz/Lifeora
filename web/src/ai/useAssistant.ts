import { useEffect, useState } from 'react'
import { useAuth } from '../auth/context'
import { createAiApi } from './api'
import { AI_CHANGED, knowsOffer, readChoice, saveChoice } from './choice'

/** After the first page, so that opening the app is not slowed down. */
const PATIENCE = 8000

/** Whether the menu shows the AI Assistant. Asks the server at most once a day. */
export function useAssistant(): boolean {
  const auth = useAuth()
  const client = auth.status === 'signedIn' ? auth.client : null
  const userId = auth.status === 'signedIn' ? auth.user.id : ''
  const [, look] = useState(0)
  useEffect(() => {
    const again = () => look((count) => count + 1)
    window.addEventListener(AI_CHANGED, again)
    return () => window.removeEventListener(AI_CHANGED, again)
  }, [])
  useEffect(() => {
    if (!client) return
    const timer = setTimeout(() => {
      const choice = readChoice(userId)
      if (choice.off || knowsOffer(choice)) return
      createAiApi(client)
        .allowance()
        .then(({ allowed }) => saveChoice(userId, { offered: allowed, asked: Date.now() }))
        .catch(() => undefined)
    }, PATIENCE)
    return () => clearTimeout(timer)
  }, [client, userId])
  const { off, offered, own } = readChoice(userId)
  return userId !== '' && (offered || own.length > 0) && !off
}
