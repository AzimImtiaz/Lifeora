import { Download } from 'lucide-react'
import { useCallback, useState } from 'react'
import { BarChart } from '../components/BarChart'
import { RemoteView } from '../components/RemoteView'
import { Card } from '../components/ui'
import { downloadFile, toCsv } from '../lib/csv'
import { formatDate, formatMoney } from '../lib/format'
import { useRemote } from '../lib/useRemote'
import { useToday } from '../lib/useToday'
import { formatMonth, sum } from '../lib/amounts'
import { useTuition } from './TuitionLayout'

export function Reports() {
  const api = useTuition()
  const today = useToday()
  const thisYear = Number(today.slice(0, 4))
  const [year, setYear] = useState(thisYear)
  const [chosen, setChosen] = useState<string>()
  const remote = useRemote(
    useCallback(async () => {
      const [students, income, dues] = await Promise.all([api.students(), api.income(year), api.duesIn(year)])
      const currencyOf = new Map(students.map((student) => [student.id, student.currency]))
      return { income, dues: dues.map((due) => ({ ...due, currency: currencyOf.get(due.student_id) ?? '' })) }
    }, [api, year]),
  )
  return (
    <div className="stack">
      <div className="toolbar">
      <label>
        Year
        <select value={year} onChange={(event) => setYear(Number(event.target.value))}>
          {Array.from({ length: 10 }, (_, index) => thisYear + 1 - index).map((option) => (
            <option key={option}>{option}</option>
          ))}
        </select>
      </label>
      </div>
    <RemoteView remote={remote}>
      {(data) => {
        const currencies = [...new Set([...data.income, ...data.dues].map((row) => row.currency))].sort()
        const currency = chosen && currencies.includes(chosen) ? chosen : (currencies[0] ?? 'BDT')
        const income = data.income.filter((row) => row.currency === currency)
        const dues = data.dues.filter((row) => row.currency === currency)
        const months = Array.from({ length: 12 }, (_, index) => {
          const month = `${year}-${String(index + 1).padStart(2, '0')}-01`
          return {
            month,
            charged: sum(dues.filter((d) => d.month === month).map((d) => d.amount)),
            unpaid: sum(dues.filter((d) => d.month === month).map((d) => d.outstanding)),
            received: sum(income.filter((i) => i.month === month).map((i) => i.received)),
          }
        })
        const total = { charged: sum(months.map((m) => m.charged)), unpaid: sum(months.map((m) => m.unpaid)), received: sum(months.map((m) => m.received)) }
        const students = [...Map.groupBy(income, (row) => row.student_id).values()]
          .map((rows) => ({ id: rows[0]?.student_id, name: rows[0]?.student_name ?? '', received: sum(rows.map((row) => row.received)), payments: rows.reduce((n, row) => n + row.payments, 0) }))
          .sort((a, b) => b.received - a.received)
        const show = (amount: number) => formatMoney(amount, currency)
        const exportCsv = () =>
          downloadFile(
            `lifeora-tuition-income-${year}-${currency}.csv`,
            toCsv([
              ['Month', 'Student', 'Currency', 'Received', 'Payments'],
              ...income.map((row) => [row.month.slice(0, 7), row.student_name, row.currency, row.received, row.payments]),
            ]),
            'text/csv',
          )
        return (
          <div className="stack">
            <div className="toolbar">
              {currencies.length > 1 && (
                <label>
                  Currency
                  <select value={currency} onChange={(event) => setChosen(event.target.value)}>
                    {currencies.map((code) => (
                      <option key={code}>{code}</option>
                    ))}
                  </select>
                </label>
              )}
              <button className="button push" type="button" onClick={exportCsv} disabled={!income.length}>
                <Download aria-hidden="true" />
                Export CSV
              </button>
            </div>
            <Card title={`Tuition income in ${year}`} aside={<span className="muted">{`${show(total.received)} received`}</span>}>
              {income.length ? (
                <BarChart
                  max={Math.max(...months.map((m) => m.received))}
                  highlight={`${today.slice(0, 7)}-01`}
                  bars={months.map((m) => ({ key: m.month, label: formatDate(m.month, { month: 'short' }), value: m.received, text: show(m.received) }))}
                />
              ) : (
                <p className="muted">No payments in {year}.</p>
              )}
            </Card>
            <div className="columns">
              <Card title="By month">
                <div className="table-scroll">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th scope="col">Month</th>
                        <th scope="col" className="number">Received</th>
                        <th scope="col" className="number">Fees charged</th>
                        <th scope="col" className="number">Of those, unpaid</th>
                      </tr>
                    </thead>
                    <tbody>
                      {months.map((m) => (
                        <tr key={m.month}>
                          <th scope="row">{formatMonth(m.month).split(' ')[0]}</th>
                          <td className="number">{show(m.received)}</td>
                          <td className="number">{show(m.charged)}</td>
                          <td className="number">{show(m.unpaid)}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr>
                        <th scope="row">Total</th>
                        <td className="number">{show(total.received)}</td>
                        <td className="number">{show(total.charged)}</td>
                        <td className="number">{show(total.unpaid)}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </Card>
              <Card title="By student">
                {students.length ? (
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th scope="col">Student</th>
                        <th scope="col" className="number">Payments</th>
                        <th scope="col" className="number">Received</th>
                      </tr>
                    </thead>
                    <tbody>
                      {students.map((student) => (
                        <tr key={student.id}>
                          <th scope="row">{student.name}</th>
                          <td className="number">{student.payments}</td>
                          <td className="number">{show(student.received)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <p className="muted">No payments in {year}.</p>
                )}
              </Card>
            </div>
          </div>
        )
      }}
    </RemoteView>
    </div>
  )
}
