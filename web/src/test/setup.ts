import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach, beforeEach } from 'vitest'

if (typeof window !== 'undefined') {
  beforeEach(() => {
    localStorage.clear()
    // Most tests are about every section. What is shown without this is tested in sections.test.
    localStorage.setItem('lifeora-sections', 'fitness,food,trackers')
    // jsdom does not implement these browser features.
    window.scrollTo = () => {}
    window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia
    HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
      this.open = true
    }
    HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
      this.open = false
    }
  })
  afterEach(cleanup)
}
