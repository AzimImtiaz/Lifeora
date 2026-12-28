import { expect, test } from 'vitest'
import { authMessage } from './messages'

const failed = (status: number, message = '') => authMessage({ name: 'AuthRetryableFetchError', status, message })

test('blames the connection only when there was none', () => {
  expect(failed(0, 'Failed to fetch')).toContain('Check your connection')
  expect(failed(503)).toBe('The server had a problem. Try again in a moment.')
  expect(failed(500, 'Error sending confirmation email')).toContain('The email could not be sent')
  expect(failed(500, 'Error sending recovery email')).toContain('The email could not be sent')
})
