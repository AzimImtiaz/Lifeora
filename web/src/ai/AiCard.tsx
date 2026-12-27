import type { SupabaseClient } from '@supabase/supabase-js'
import { Sparkles } from 'lucide-react'
import { useCallback } from 'react'
import { Link } from 'react-router'
import { Card } from '../components/ui'
import { useRemote } from '../lib/useRemote'
import { createAiApi } from './api'

/** In Settings, and only for accounts that take part in the AI test. */
export function AiCard({ client }: { client: SupabaseClient }) {
  const { data } = useRemote(useCallback(() => createAiApi(client).allowance(), [client]))
  if (!data?.allowed) return null
  return (
    <Card title="AI test">
      <p className="muted">Check that LIFEORA can reach the AI service. Only accounts chosen for the test see this.</p>
      <Link className="button" to="/settings/ai-test">
        <Sparkles aria-hidden="true" />
        Open AI test
      </Link>
    </Card>
  )
}
