import { createMemoryRouter } from 'react-router'
import { preloadPages, routes } from '../routes'

/** Like the app after its start: every module is loaded and the first page is ready. */
export async function readyRouter(path: string) {
  await preloadPages()
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  if (!router.state.initialized)
    await new Promise<void>((resolve) => {
      const stop = router.subscribe(({ initialized }) => {
        if (!initialized) return
        stop()
        resolve()
      })
    })
  return router
}
