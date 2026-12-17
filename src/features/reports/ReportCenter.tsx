import { useState } from 'react'
import { format, parseISO } from 'date-fns'
import Papa from 'papaparse'
import { Download } from 'lucide-react'
import type { ExpenseRecord, MonthlyPaymentRecord } from '../../domain/models'
import { amountToCsv } from '../../lib/csv'
import { compareMonthAcrossYears, getPeriodTotal } from './reportData'
import './ReportCenter.css'

type ReportKind = 'monthly' | 'annual' | 'category' | 'recurring' | 'outstanding' | 'historical'

interface ReportTable {
  columns: string[]
  rows: Array<{ display: string[]; csv: string[] }>
  summary: string
  emptyMessage: string
}

const reportOptions: Array<{ id: ReportKind; label: string }> = [
  { id: 'monthly', label: 'Monthly expenses' },
  { id: 'annual', label: 'Annual expenses' },
  { id: 'category', label: 'Category' },
  { id: 'recurring', label: 'Recurring payments' },
  { id: 'outstanding', label: 'Outstanding' },
  { id: 'historical', label: 'Historical comparison' },
]

export function ReportCenter({ expenses, payments, categories, selectedMonth }: {
  expenses: ExpenseRecord[]
  payments: MonthlyPaymentRecord[]
  categories: string[]
  selectedMonth: Date
}) {
  const [kind, setKind] = useState<ReportKind>('monthly')
  const [category, setCategory] = useState(categories[0] ?? '')
  const [year, setYear] = useState(String(selectedMonth.getFullYear()))
  const [exportMessage, setExportMessage] = useState('')
  const monthKey = format(selectedMonth, 'yyyy-MM')
  const report = createReport(kind, expenses, payments, selectedMonth, category, Number(year))

  function exportReport() {
    const csv = Papa.unparse({ fields: report.columns, data: report.rows.map((row) => row.csv) })
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `mybudget_${kind}_${monthKey}.csv`
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    setExportMessage(`${reportOptions.find((option) => option.id === kind)?.label} CSV prepared.`)
  }

  return (
    <section className="report-center" aria-labelledby="report-center-title">
      <div className="report-heading"><div><h2 id="report-center-title">Reports</h2><p>Review and export expense records for the selected period.</p></div><button className="report-export-button" type="button" onClick={exportReport}><Download size={15} />Export CSV</button></div>
      <div className="report-tabs" role="tablist" aria-label="Report type">{reportOptions.map((option) => <button key={option.id} type="button" role="tab" aria-selected={kind === option.id} className={kind === option.id ? 'report-tab report-tab-active' : 'report-tab'} onClick={() => { setKind(option.id); setExportMessage('') }}>{option.label}</button>)}</div>
      <div className="report-controls">
        {kind === 'category' && <label>Category<select value={category} onChange={(event) => setCategory(event.target.value)}>{categories.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>}
        {kind === 'annual' && <label>Year<select value={year} onChange={(event) => setYear(event.target.value)}>{getAvailableYears(expenses, selectedMonth).map((item) => <option key={item} value={item}>{item}</option>)}</select></label>}
        <span className="report-period">{kind === 'annual' ? year : format(selectedMonth, 'MMMM yyyy')}</span>
      </div>
      <div className="report-summary">{report.summary}</div>
      <div className="report-table-wrap"><table className="report-table"><thead><tr>{report.columns.map((column) => <th key={column}>{column.replaceAll('_', ' ')}</th>)}</tr></thead><tbody>
        {report.rows.map((row, index) => <tr key={`${kind}-${index}`}>{row.display.map((cell, cellIndex) => <td className={getCellClass(kind, cell, cellIndex)} key={`${index}-${cellIndex}`}>{cell}</td>)}</tr>)}
      </tbody></table>
        {!report.rows.length && <div className="report-empty">{report.emptyMessage}</div>}
      </div>
      <p className="report-missing-note">Missing periods are shown as “No record” and are never treated as zero.</p>
      {exportMessage && <p className="report-export-status" role="status">{exportMessage}</p>}
    </section>
  )
}

function createReport(kind: ReportKind, expenses: ExpenseRecord[], payments: MonthlyPaymentRecord[], month: Date, category: string, year: number): ReportTable {
  const monthKey = format(month, 'yyyy-MM')
  const monthName = format(month, 'MMMM yyyy')
  if (kind === 'monthly') {
    const records = expenses.filter((item) => item.date.startsWith(monthKey)).sort((left, right) => left.date.localeCompare(right.date))
    const total = records.reduce((sum, item) => sum + item.amountCents, 0)
    return {
      columns: ['date', 'description', 'category', 'payment_method', 'amount', 'payment_id'],
      rows: records.map((item) => ({ display: [format(parseISO(item.date), 'dd/MM/yyyy'), item.description, item.category, item.paymentMethod, money(item.amountCents), item.paymentId ?? '—'], csv: [item.date, item.description, item.category, item.paymentMethod, amountToCsv(item.amountCents), item.paymentId ?? ''] })),
      summary: `${records.length} recorded expenses · Total ${money(total)}`,
      emptyMessage: `No expense records exist for ${monthName}.`,
    }
  }

  if (kind === 'annual') {
    const rows = Array.from({ length: 12 }, (_, index) => {
      const monthNumber = String(index + 1).padStart(2, '0')
      const periodKey = `${year}-${monthNumber}`
      const total = getPeriodTotal(expenses, periodKey)
      return {
        display: [format(new Date(year, index, 1), 'MMMM'), String(total.recordCount || '—'), total.hasRecord ? money(total.amountCents!) : 'No record'],
        csv: [periodKey, total.hasRecord ? String(total.recordCount) : '', total.hasRecord ? amountToCsv(total.amountCents!) : 'No record'],
      }
    })
    const yearRecords = expenses.filter((item) => item.date.startsWith(`${year}-`))
    const yearTotal = yearRecords.reduce((sum, item) => sum + item.amountCents, 0)
    return { columns: ['month', 'record_count', 'total_expenses'], rows, summary: `${yearRecords.length} recorded expenses · Recorded-period total ${money(yearTotal)}`, emptyMessage: `No expense records exist for ${year}.` }
  }

  if (kind === 'category') {
    const years = getAvailableYears(expenses, month)
    const rows = years.map((itemYear) => {
      const records = expenses.filter((item) => item.category === category && item.date.startsWith(`${itemYear}-`))
      const total = records.reduce((sum, item) => sum + item.amountCents, 0)
      return { display: [itemYear, String(records.length || '—'), records.length ? money(total) : 'No record'], csv: [itemYear, category, records.length ? String(records.length) : '', records.length ? amountToCsv(total) : 'No record'] }
    })
    return { columns: ['year', 'record_count', 'category_total'], rows, summary: `${category || 'Selected category'} · Year-by-year recorded totals`, emptyMessage: `No records were found for ${category || 'this category'}.` }
  }

  if (kind === 'recurring' || kind === 'outstanding') {
    const computed = payments.map((payment) => {
      const linked = expenses.filter((item) => item.paymentId === payment.paymentId && item.date.startsWith(monthKey))
      const paid = linked.reduce((sum, item) => sum + item.amountCents, 0)
      const outstanding = Math.max(payment.expectedAmountCents - paid, 0)
      const status = !payment.active ? 'Inactive' : paid >= payment.expectedAmountCents ? 'Paid' : paid > 0 ? 'Partially paid' : 'Outstanding'
      return { payment, paid, outstanding, status }
    }).filter((item) => kind === 'recurring' || (item.payment.active && item.outstanding > 0))
    const totalOutstanding = computed.reduce((sum, item) => sum + item.outstanding, 0)
    return {
      columns: ['payment_id', 'description', 'category', 'expected_amount', 'amount_paid', 'outstanding_amount', 'status', 'active'],
      rows: computed.map(({ payment, paid, outstanding, status }) => ({ display: [payment.paymentId, payment.description, payment.category, money(payment.expectedAmountCents), money(paid), money(outstanding), status, payment.active ? 'Yes' : 'No'], csv: [payment.paymentId, payment.description, payment.category, amountToCsv(payment.expectedAmountCents), amountToCsv(paid), amountToCsv(outstanding), status, String(payment.active)] })),
      summary: kind === 'outstanding' ? `${computed.length} outstanding payments · Balance ${money(totalOutstanding)}` : `${computed.length} recurring payments · Active expected ${money(computed.filter((item) => item.payment.active).reduce((sum, item) => sum + item.payment.expectedAmountCents, 0))}`,
      emptyMessage: kind === 'outstanding' ? `No active payments are outstanding for ${monthName}.` : 'No recurring payments have been imported.',
    }
  }

  const comparisons = compareMonthAcrossYears(expenses, month)
  const rows = comparisons.map((point) => {
    const differenceForCsv = point.differenceCents === null
      ? 'No comparison'
      : `${point.differenceCents > 0 ? '+' : point.differenceCents < 0 ? '-' : ''}${amountToCsv(Math.abs(point.differenceCents))}`
    return {
      display: [String(point.year), point.hasRecord ? money(point.amountCents!) : 'No record', point.differenceCents === null ? 'No comparison' : signedMoney(point.differenceCents), point.percentageChange === null ? 'No comparison' : `${point.percentageChange > 0 ? '+' : ''}${point.percentageChange.toFixed(1)}%`],
      csv: [String(point.year), format(month, 'MM'), point.hasRecord ? amountToCsv(point.amountCents!) : 'No record', differenceForCsv, point.percentageChange === null ? 'No comparison' : `${point.percentageChange}%`],
    }
  })
  const current = getPeriodTotal(expenses, monthKey)
  const previous = getPeriodTotal(expenses, format(new Date(month.getFullYear(), month.getMonth() - 1, 1), 'yyyy-MM'))
  const yearAgo = getPeriodTotal(expenses, format(new Date(month.getFullYear() - 1, month.getMonth(), 1), 'yyyy-MM'))
  return {
    columns: ['year', 'selected_month_total', 'difference_from_previous_year', 'percentage_change'],
    rows,
    summary: `Selected period ${current.hasRecord ? money(current.amountCents!) : 'No record'} · Previous month ${previous.hasRecord ? money(previous.amountCents!) : 'No record'} · Same month last year ${yearAgo.hasRecord ? money(yearAgo.amountCents!) : 'No record'}`,
    emptyMessage: `No historical expense records exist for ${format(month, 'MMMM')}.`,
  }
}

function getAvailableYears(expenses: ExpenseRecord[], month: Date) {
  const latest = expenses.reduce((year, item) => Math.max(year, Number(item.date.slice(0, 4))), month.getFullYear())
  return Array.from({ length: latest - 2024 + 1 }, (_, index) => String(2024 + index))
}

function money(amountCents: number) {
  return `R ${new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amountCents / 100)}`
}

function signedMoney(amountCents: number) {
  const sign = amountCents > 0 ? '+' : amountCents < 0 ? '−' : ''
  return `${sign}${money(Math.abs(amountCents))}`
}

function getCellClass(kind: ReportKind, value: string, columnIndex: number) {
  if (value === 'No record' || value === 'No comparison') return 'report-missing'
  if (kind === 'historical' && columnIndex >= 2 && value.startsWith('+')) return 'report-positive'
  if (kind === 'historical' && columnIndex >= 2 && value.startsWith('−')) return 'report-negative'
  return ''
}