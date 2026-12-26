// @vitest-environment node
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { JSDOM } from 'jsdom'
import { describe, expect, it } from 'vitest'

/** Runs the real single-file app from the repository root and uses its own controls. */
const html = readFileSync(resolve(import.meta.dirname, '../../index.html'), 'utf8')
const KEY = 'lifeos-data-v1'

function start(saved?: unknown) {
  const errors: unknown[] = []
  const answers = { confirm: true, asked: [] as string[], alerts: [] as string[] }
  const dom = new JSDOM(html, {
    url: 'https://syntra.test/',
    runScripts: 'dangerously',
    beforeParse(window) {
      if (saved !== undefined) window.localStorage.setItem(KEY, typeof saved === 'string' ? saved : JSON.stringify(saved))
      window.confirm = (message = '') => (answers.asked.push(message), answers.confirm)
      window.alert = (message: string) => void answers.alerts.push(message)
      window.scrollTo = () => {}
      window.Element.prototype.scrollIntoView = () => {}
      window.addEventListener('error', (event) => errors.push(event.error))
    },
  })
  const { window } = dom
  const get = (id: string) => {
    const element = window.document.getElementById(id)
    if (!element) throw new Error(`No #${id}`)
    return element as HTMLInputElement
  }
  const run = (code: string): unknown => window.eval(code)
  return {
    window,
    errors,
    answers,
    get,
    run,
    today: run('today()') as string,
    saved: () => JSON.parse(window.localStorage.getItem(KEY) ?? 'null'),
    click: (id: string) => get(id).click(),
    fill(values: Record<string, string>) {
      for (const [id, value] of Object.entries(values)) {
        get(id).value = value
        get(id).dispatchEvent(new window.Event('change', { bubbles: true }))
      }
    },
    async importFile(content: unknown) {
      const body = typeof content === 'string' ? content : JSON.stringify(content)
      Object.defineProperty(get('importFile'), 'files', { configurable: true, value: [{ text: async () => body }] })
      await run(`$('importFile').onchange({target:{files:$('importFile').files,value:''}})`)
    },
  }
}

describe('daily logs', () => {
  it('keeps every session saved on one day and adds up the totals', () => {
    const app = start()
    app.fill({ subject: 'Circuits', studyHours: '2' })
    app.click('saveStudy')
    app.fill({ subject: 'Signals', studyHours: '1' })
    app.click('saveStudy')
    app.fill({ calories: '500' })
    app.click('saveFood')
    app.fill({ calories: '700' })
    app.click('saveFood')
    const [day] = app.saved().entries
    expect(day.studySessions.map((s: { subject: string }) => s.subject)).toEqual(['Circuits', 'Signals'])
    expect(day).toMatchObject({ studyHours: 3, calories: 1200 })
  })

  it('moves old one-entry-per-day data into the new format', () => {
    const app = start({ entries: [{ date: '2026-12-20', subject: 'Old', studyHours: 3, weight: 64, habits: [0] }], transactions: [] })
    expect(app.run('state.entries[0].studySessions.length')).toBe(1)
    expect(app.run('state.entries[0].weight')).toBe(64)
  })

  it('edits and deletes a session', () => {
    const app = start()
    app.fill({ subject: 'Circuits', studyHours: '2' })
    app.click('saveStudy')
    const row = (action: string) => app.window.document.querySelector<HTMLElement>(`#studyLog [data-item=${action}]`)
    row('edit')?.click()
    expect(app.get('subject').value).toBe('Circuits')
    app.fill({ studyHours: '4' })
    app.click('saveStudy')
    expect(app.saved().entries[0].studySessions).toHaveLength(1)
    expect(app.saved().entries[0].studyHours).toBe(4)
    row('delete')?.click()
    expect(app.saved().entries[0].studySessions).toEqual([])
  })

  it('asks before resetting a day or clearing tasks', () => {
    const app = start({ entries: [], transactions: [], tasks: [{ id: 1, title: 'Done', done: true }] })
    app.fill({ subject: 'Circuits' })
    app.click('saveStudy')
    app.answers.confirm = false
    app.click('resetDay')
    app.click('clearCompletedTasks')
    expect(app.saved().entries).toHaveLength(1)
    expect(app.saved().tasks).toHaveLength(1)
    app.answers.confirm = true
    app.click('resetDay')
    app.click('clearCompletedTasks')
    expect(app.saved().entries).toEqual([])
    expect(app.saved().tasks).toEqual([])
  })
})

describe('backups', () => {
  it('leaves damaged records out of an import and keeps working', async () => {
    const app = start()
    await app.importFile({ entries: [{ studyHours: 1 }, { date: '2026-12-01', subject: 'Good' }], transactions: [null] })
    expect(app.answers.asked[0]).toContain('2 damaged')
    expect(app.saved().entries).toHaveLength(1)
  })

  it('opens with damaged saved data and keeps the original', () => {
    const damaged = '{"entries":[{"studyHours":1},{"date":"2026-12-05","subject":"Survivor"}],"transactions":[]}'
    const app = start(damaged)
    expect(app.errors).toEqual([])
    expect(app.run('state.entries.length')).toBe(1)
    expect(app.get('dataNotice').classList.contains('hidden')).toBe(false)
    expect(app.window.localStorage.getItem('lifeos-recovery-v1')).toBe(damaged)
    app.fill({ taskTitle: 'Still works' })
    app.click('addTask')
    expect(app.saved().tasks).toHaveLength(1)
  })

  it('never turns imported values into markup', async () => {
    const app = start()
    const bad = '"><img src=x onerror=alert(1)>'
    await app.importFile({
      entries: [{ date: app.today, calories: bad, weight: bad, studySessions: [{ id: bad, subject: bad }], meals: [{ id: bad, foodNotes: bad }] }],
      transactions: [{ id: bad, date: app.today, type: 'Expense', category: bad, amount: 5, note: bad }],
      tasks: [{ id: bad, title: bad, priority: bad }],
      reviews: [{ date: app.today, notes: bad }],
    })
    expect(app.saved().tasks).toHaveLength(1)
    expect(app.window.document.querySelector('img')).toBeNull()
  })

  it('keeps imported budgets after the next save', async () => {
    const app = start()
    await app.importFile({ entries: [], transactions: [], monthlyBudget: 77777, dailyBudget: 999 })
    app.fill({ taskTitle: 'x' })
    app.click('addTask')
    expect(app.saved()).toMatchObject({ monthlyBudget: 77777, dailyBudget: 999 })
  })
})

describe('money and reviews', () => {
  it('saves a budget change at once', () => {
    const app = start()
    app.fill({ monthlyBudget: '25000' })
    expect(app.saved().monthlyBudget).toBe(25000)
  })

  it('reports the 7 days up to the selected date against a weekly budget', () => {
    const t = (id: number, date: string, amount: number) => ({ id, date, type: 'Expense', category: 'x', amount, note: '' })
    const app = start({ entries: [], transactions: [t(1, '2026-12-13', 1), t(2, '2026-12-14', 100), t(3, '2026-12-20', 200), t(4, '2026-12-21', 1)], dailyBudget: 300 })
    app.fill({ expenseDate: '2026-12-20', financePeriod: 'weekly' })
    expect(app.get('transactionCount').textContent).toBe('2 entries')
    expect(app.get('budgetStatus').textContent).toContain('2,100')
  })

  it('quotes text in the CSV export', async () => {
    const app = start({ entries: [], transactions: [{ id: 1, date: '2026-12-20', type: 'Expense', category: 'Food, "out"', amount: 5, note: 'a,b' }] })
    app.run('window.csv="";download=(name,content)=>{window.csv=content}')
    app.click('exportExpenses')
    expect(app.run('window.csv')).toContain('2026-12-20,Expense,"Food, ""out""",5,"a,b"')
  })

  it('lists saved reflections', () => {
    const app = start()
    app.fill({ reviewNotes: 'A good week' })
    app.click('saveReview')
    expect(app.get('reviewHistory').textContent).toContain('A good week')
  })
})

describe('cloud backup with a stand-in for Firebase', () => {
  async function signedIn() {
    const app = start({ entries: [], transactions: [], tasks: [{ id: 1, title: 'Private to A' }] })
    app.run(`window.store={};cloudApi={auth:{},db:{},authM:{signOut:async()=>{}},fsM:{doc:(_,...p)=>p.join('/'),setDoc:async(p,d)=>{if(window.offline)throw Error('offline');window.store[p]=JSON.stringify(d)},serverTimestamp:()=>0}};cloudUser={uid:'A',email:'a@test'}`)
    await app.run('cloudBackup(true)')
    return app
  }

  it("never uploads one account's data to another automatically", async () => {
    const app = await signedIn()
    app.run(`cloudUser={uid:'B',email:'b@test'}`)
    await app.run('cloudBackup(false)')
    app.answers.confirm = false
    await app.run('cloudBackup(true)')
    expect(app.run('Object.keys(window.store).join()')).toBe('users/A/backups/lifeos')
    expect(app.answers.asked.at(-1)).toContain('DIFFERENT account')
  })

  it('clears the device only after a successful backup', async () => {
    const app = await signedIn()
    app.run('window.offline=true')
    await app.run('signOutAndClear()')
    expect(app.run('state.tasks.length')).toBe(1)
    app.run('window.offline=false')
    await app.run('signOutAndClear()')
    expect(app.run('state.tasks.length')).toBe(0)
    expect(app.saved()).toBeNull()
  })
})

describe('several tabs and storage problems', () => {
  it('picks up data saved in another tab instead of overwriting it', () => {
    const app = start()
    const other = { entries: [{ date: app.today, subject: 'Other tab', studyHours: 1, habits: [2] }], transactions: [], monthlyBudget: 4321 }
    app.window.localStorage.setItem(KEY, JSON.stringify(other))
    app.window.dispatchEvent(new app.window.StorageEvent('storage', { key: KEY }))
    app.fill({ subject: 'This tab', studyHours: '2' })
    app.click('saveStudy')
    const saved = app.saved()
    expect(saved.entries[0].studySessions.map((s: { subject: string }) => s.subject)).toEqual(['Other tab', 'This tab'])
    expect(saved.entries[0].habits).toEqual([2])
    expect(saved.monthlyBudget).toBe(4321)
  })

  it('keeps an unsaved reflection when another tab saves', () => {
    const app = start()
    app.get('reviewNotes').value = 'Half-written'
    app.window.localStorage.setItem(KEY, JSON.stringify({ entries: [], transactions: [], tasks: [{ title: 'New' }] }))
    app.window.dispatchEvent(new app.window.StorageEvent('storage', { key: KEY }))
    expect(app.get('reviewNotes').value).toBe('Half-written')
    expect(app.get('taskList').textContent).toContain('New')
  })

  it('says so when the browser cannot save, and still shows the entry', () => {
    const app = start()
    app.window.Storage.prototype.setItem = () => {
      throw new Error('QuotaExceededError')
    }
    app.fill({ subject: 'Unsaved', studyHours: '1' })
    app.click('saveStudy')
    expect(app.answers.alerts.join()).toContain('could not be saved')
    expect(app.get('studyLog').textContent).toContain('Unsaved')
  })

  it('does not link a cleared device to an account when a slow backup finishes', async () => {
    const app = start({ entries: [], transactions: [], tasks: [{ title: 'A' }] })
    app.run(`cloudApi={auth:{},db:{},fsM:{doc:()=>'x',setDoc:()=>new Promise(done=>{window.finish=done}),serverTimestamp:()=>0}};cloudUser={uid:'A'}`)
    const backup = app.run('uploadBackup()')
    await new Promise((resolve) => setTimeout(resolve))
    app.run('state=defaultState();window.finish()')
    await backup
    expect(app.window.localStorage.getItem('lifeos-data-owner-v1')).toBeNull()
  })
})
