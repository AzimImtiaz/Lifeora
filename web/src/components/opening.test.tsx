import { readFileSync } from 'node:fs'
import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { Opening } from './Opening'

const shape = (box: Element | null) => [...(box?.querySelectorAll('*') ?? [])].map((part) => [part.tagName.toLowerCase(), part.getAttribute('d'), part.tagName === 'P' ? part.textContent : ''])

it('shows the same screen before and after the code has loaded', () => {
  const page = new DOMParser().parseFromString(readFileSync('index.html', 'utf8'), 'text/html')
  render(<Opening />)
  const own = screen.getByRole('status', { name: 'LIFEORA is loading' })
  expect(own).toHaveTextContent('Your Life. Your System.')
  expect(shape(own)).toEqual(shape(page.querySelector('#root .boot')))
})
