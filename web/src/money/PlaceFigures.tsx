import { Figures } from '../components/ui'
import { PAYMENT_METHODS, PLACES } from '../lib/amounts'
import { formatMoney } from '../lib/format'
import type { Places } from './api'

/** Cash, bank and mobile banking side by side. */
export function PlaceFigures({ places, currency }: { places: Places; currency: string }) {
  return (
    <div className="places">
      <Figures figures={PLACES.map((place) => [PAYMENT_METHODS[place], formatMoney(places[place], currency)])} />
    </div>
  )
}
