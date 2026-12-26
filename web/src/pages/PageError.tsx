import { ClassicLink, PageHeader } from '../components/ui'

export function PageError() {
  return (
    <div role="alert">
      <PageHeader
        title="This page could not be shown"
        summary="Your saved data has not been changed. Reload the page, or use the classic app meanwhile."
        action={
          <div className="actions">
            <button className="button primary" type="button" onClick={() => window.location.reload()}>
              Reload
            </button>
            <ClassicLink>Open classic app</ClassicLink>
          </div>
        }
      />
    </div>
  )
}
