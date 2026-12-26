import { Link } from 'react-router'
import { PageHeader } from '../components/ui'

export function NotFound() {
  return <PageHeader title="Page not found" summary="This address does not match any page." action={<Link className="button primary" to="/">Go to dashboard</Link>} />
}
