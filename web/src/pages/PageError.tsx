import { PageHeader } from '../components/ui'

export function PageError() {
  return (
    <div role="alert">
      <PageHeader
        title="This page could not be shown"
        summary="Your saved data has not been changed. Reload the page to try again."
        action={
          <button className="button primary" type="button" onClick={() => window.location.reload()}>
            Reload
          </button>
        }
      />
    </div>
  )
}
