import type { SupabaseClient } from '@supabase/supabase-js'
import { UserRound } from 'lucide-react'
import { useCallback, useState } from 'react'
import { ConfirmButton } from '../components/Modal'
import { Failure } from '../components/ui'
import { check } from '../lib/database'
import { asDataUrl, preparePhoto } from '../lib/picture'
import { useAction } from '../lib/useAction'
import { useRemote, UserError } from '../lib/useRemote'

const SIDE = 512

/** The photo is private: it is in the person's own folder, and nobody else can open it. */
export function createPhotoApi(client: SupabaseClient, userId: string) {
  const files = client.storage.from('attachments')
  const store = async (path: string | null) => void check(await client.from('profiles').update({ avatar_path: path }).eq('user_id', userId))
  // A file that stays behind is private, and "Delete all data" finds it too.
  const remove = async (path: string | null) => void (path && (await files.remove([path]).catch(() => undefined)))
  return {
    load: async () => {
      const { data, error } = await client.from('profiles').select('avatar_path').eq('user_id', userId).single<{ avatar_path: string | null }>()
      // The database is older than this version of the app.
      if (error?.code === '42703') throw new UserError('Profile photos are not set up in this LIFEORA database yet.')
      const { avatar_path: path } = check({ data, error })
      return { path, url: path ? await asDataUrl(check<Blob>(await files.download(path))) : null }
    },
    change: async (file: File, before: string | null) => {
      const path = `${userId}/profile/${crypto.randomUUID()}`
      check(await files.upload(path, await (await preparePhoto(file, SIDE)).arrayBuffer(), { contentType: 'image/jpeg' }))
      try {
        await store(path)
      } catch (error) {
        await remove(path)
        throw error
      }
      await remove(before)
    },
    clear: async (before: string) => {
      await store(null)
      await remove(before)
    },
  }
}

export function ProfilePhoto({ client, userId }: { client: SupabaseClient; userId: string }) {
  const [api] = useState(() => createPhotoApi(client, userId))
  const { data, error, reload } = useRemote(useCallback(() => api.load(), [api]))
  const { busy, failure, run } = useAction()
  return (
    <div className="profile-photo">
      {data?.url ? (
        <img src={data.url} alt="Your profile photo" />
      ) : (
        <span className="no-photo">
          <UserRound aria-hidden="true" />
        </span>
      )}
      <div>
        {data && (
          <div className="actions">
            <label className="button file">
              {busy ? 'Saving' : data.path ? 'Change photo' : 'Add a photo'}
              <input
                className="sr-only"
                type="file"
                accept="image/*"
                disabled={busy}
                onChange={(event) => {
                  const file = event.target.files?.[0]
                  event.target.value = ''
                  if (file) void run(() => api.change(file, data.path).then(reload))
                }}
              />
            </label>
            {data.path && <ConfirmButton className="button" label="Remove" ariaLabel="Remove photo" title="Remove photo" message="The photo is deleted from your account." onConfirm={() => api.clear(data.path ?? '').then(reload)} />}
          </div>
        )}
        <p className="muted">{error ?? 'Only you can see it.'}</p>
        <Failure>{failure}</Failure>
      </div>
    </div>
  )
}
