import { expect, test } from 'vitest'
import { FEATURES } from '../../../supabase/functions/ai/features'
import { readProposal } from '../../src/ai/proposal'

test('keeps the days and times of a suggested routine', () => {
  const day = '2026-12-29'
  const answer = JSON.stringify({
    tasks: [
      { title: '08:00 Wake up and have breakfast', due_on: day, priority: 'normal' },
      { title: '16:00 Exercise or walk', due_on: day, priority: 'normal' },
    ],
    study_plans: [{ title: 'Top task or study session', subject: '', planned_on: day, starts_at: '09:00', minutes: 90, priority: 'high' }],
  })
  expect(readProposal(answer, '2026-12-28')).toMatchObject([
    { kind: 'task', title: '08:00 Wake up and have breakfast', day, wanted: true },
    { kind: 'task', title: '16:00 Exercise or walk', day },
    { kind: 'plan', title: 'Top task or study session', day, time: '09:00', minutes: 90 },
  ])
})

test('the rules count a plan that the assistant only suggested', () => {
  // ChatGPT gave an empty list for a suggested routine while the rules asked for what was agreed on.
  expect(FEATURES.entries?.instructions).toContain('also when the assistant only suggested it')
  expect(FEATURES.entries?.instructions).not.toContain('agrees on')
})

test('the rules keep the language of the plan and forbid made-up tasks', () => {
  // ChatGPT gave Spanish titles for an English routine.
  expect(FEATURES.entries?.instructions).toContain('never translate them')
  expect(FEATURES.chat?.instructions).toContain('Never switch to a language that the person did not use')
  expect(FEATURES.chat?.instructions).toContain('never make any up')
})
