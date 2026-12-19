import { useState, type FormEvent } from 'react'
import { format, parseISO } from 'date-fns'
import { CalendarClock, Eye, Pencil, Plus, Search, Trash2, X } from 'lucide-react'
import type { ExpenseRecord, MonthlyPaymentRecord } from '../../domain/models'
import { parseAmountCents } from '../../lib/csv'
import { deleteMonthlyPayment, saveMonthlyPayment } from '../../lib/storage'

type PaymentForm = Omit<MonthlyPaymentRecord, 'paymentId' | 'expectedAmountCents'> & { expectedAmount: string }
type PaymentWithStatus = MonthlyPaymentRecord & { paidCents: number; outstandingCents: number; calculatedStatus: string }

const blankForm = (category = ''): PaymentForm => ({
  description: '',
  category,
  expectedAmount: '',
  dueDay: 1,
  status: 'Outstanding',
  active: true,
  notes: '',
})

export function PaymentManager({
  payments,
  expenses,
  categories,
  selectedMonth,
  demoMode,
  onChanged,
}: {
  payments: MonthlyPaymentRecord[]
  expenses: ExpenseRecord[]
  categories: string[]
  selectedMonth: Date
  demoMode: boolean
  onChanged: () => Promise<void>
}) {
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('active')
  const [editing, setEditing] = useState<MonthlyPaymentRecord | null>(null)
  const [selected, setSelected] = useState<MonthlyPaymentRecord | null>(null)
  const [formOpen, setFormOpen] = useState(false)
  const [form, setForm] = useState<PaymentForm>(blankForm(categories[0] ?? ''))
  const [formError, setFormError] = useState('')
  const [pageError, setPageError] = useState('')
  const [busy, setBusy] = useState(false)
  const monthKey = format(selectedMonth, 'yyyy-MM')

  const paymentRows: PaymentWithStatus[] = payments.map((payment) => {
    const paidCents = expenses
      .filter((expense) => expense.paymentId === payment.paymentId && expense.date.startsWith(monthKey))
      .reduce((total, expense) => total + expense.amountCents, 0)
    const outstandingCents = Math.max(payment.expectedAmountCents - paidCents, 0)
    const calculatedStatus = !payment.active ? 'Inactive' : paidCents >= payment.expectedAmountCents
      ? 'Paid'
      : paidCents > 0 ? 'Partially paid' : 'Outstanding'
    return { ...payment, paidCents, outstandingCents, calculatedStatus }
  }).filter((payment) => filter === 'all' || (filter === 'active' ? payment.active : !payment.active))
    .filter((payment) => `${payment.description} ${payment.category}`.toLowerCase().includes(search.toLowerCase()))
    .sort((left, right) => left.description.localeCompare(right.description))

  function openNewPayment() {
    setEditing(null)
    setForm(blankForm(categories[0] ?? ''))
    setFormError('')
    setFormOpen(true)
  }

  function openEditPayment(payment: MonthlyPaymentRecord) {
    setEditing(payment)
    setForm({ ...payment, expectedAmount: (payment.expectedAmountCents / 100).toFixed(2) })
    setFormError('')
    setFormOpen(true)
  }

  function closeForm() {
    setFormOpen(false)
    setEditing(null)
    setFormError('')
  }

  async function submitPayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const expectedAmountCents = parseAmountCents(form.expectedAmount)
    if (!form.description.trim() || !form.category.trim()) {
      setFormError('Payment description and category are required.')
      return
    }
    if (expectedAmountCents === null) {
      setFormError('Enter an expected amount greater than zero with no more than two decimal places.')
      return
    }
    if (!Number.isInteger(form.dueDay) || (form.dueDay !== 1 && form.dueDay !== 20)) {
      setFormError('Due day must be 1 or 20.')
      return
    }

    setBusy(true)
    setFormError('')
    try {
      const record: MonthlyPaymentRecord = {
        paymentId: editing?.paymentId ?? crypto.randomUUID(),
        description: form.description.trim(),
        category: form.category.trim(),
        expectedAmountCents,
        dueDay: form.dueDay,
        status: form.status,
        active: form.active,
        notes: form.notes.trim(),
      }
      await saveMonthlyPayment(record, editing ? 'update' : 'create')
      await onChanged()
      closeForm()
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'The recurring payment could not be saved.')
    } finally {
      setBusy(false)
    }
  }

  async function removePayment(payment: MonthlyPaymentRecord) {
    const linkedCount = expenses.filter((expense) => expense.paymentId === payment.paymentId).length
    const linkedMessage = linkedCount ? ` ${linkedCount} linked expense record${linkedCount === 1 ? '' : 's'} will be retained.` : ''
    if (!window.confirm(`Delete “${payment.description}”?${linkedMessage} This cannot be undone.`)) return
    try {
      setPageError('')
      await deleteMonthlyPayment(payment.paymentId)
      await onChanged()
    } catch (error) {
      setPageError(error instanceof Error ? error.message : 'The payment could not be deleted.')
    }
  }

  return (
    <section className="management-page" aria-labelledby="payments-heading">
      <div className="management-heading">
        <div><h2 id="payments-heading">Monthly payments</h2><p>Track expected amounts, what has been paid, and remaining balances.</p></div>
        <button className="management-primary-button" type="button" onClick={openNewPayment} disabled={demoMode} title={demoMode ? 'Import a CSV before editing sample records' : 'Add monthly payment'}><Plus size={16} />Add payment</button>
      </div>
      {demoMode && <p className="read-only-notice">Demo rows are read-only. Import your CSV files to manage your own recurring payments.</p>}
      <div className="payment-summary-strip"><span><CalendarClock size={16} />{format(selectedMonth, 'MMMM yyyy')}</span><strong>{formatZar(paymentRows.filter((item) => item.active).reduce((total, item) => total + item.expectedAmountCents, 0))}<small> expected this month</small></strong></div>
      {pageError && <p className="form-error" role="alert">{pageError}</p>}
      <div className="payment-filters">
        <label className="search-field"><Search size={16} /><span className="sr-only">Search payments</span><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search monthly payments" /></label>
        <label><span className="sr-only">Filter payment status</span><select value={filter} onChange={(event) => setFilter(event.target.value)}><option value="active">Active payments</option><option value="inactive">Inactive payments</option><option value="all">All payments</option></select></label>
      </div>
      <div className="management-table-wrap">
        <table className="management-table payment-table">
          <thead><tr><th>Payment</th><th>Category</th><th>Due</th><th className="numeric-cell">Expected</th><th className="numeric-cell">Paid</th><th className="numeric-cell">Outstanding</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>{paymentRows.map((payment) => <tr key={payment.paymentId}>
            <td><strong>{payment.description}</strong></td><td>{payment.category}</td><td>{String(payment.dueDay).padStart(2, '0')}/{format(selectedMonth, 'MM')}</td>
            <td className="numeric-cell">{formatZar(payment.expectedAmountCents)}</td><td className="numeric-cell">{formatZar(payment.paidCents)}</td><td className="numeric-cell">{formatZar(payment.outstandingCents)}</td>
            <td><span className={`payment-status status-${payment.calculatedStatus.toLowerCase().replaceAll(' ', '-')}`}>{payment.calculatedStatus}</span></td>
            <td><div className="row-actions"><button className="row-icon-button" type="button" title="View payment history" aria-label={`View history for ${payment.description}`} onClick={() => setSelected(payment)}><Eye size={16} /></button><button className="row-icon-button" type="button" title="Edit payment" aria-label={`Edit ${payment.description}`} disabled={demoMode} onClick={() => openEditPayment(payment)}><Pencil size={15} /></button><button className="row-icon-button row-delete" type="button" title="Delete payment" aria-label={`Delete ${payment.description}`} disabled={demoMode} onClick={() => void removePayment(payment)}><Trash2 size={15} /></button></div></td>
          </tr>)}</tbody>
        </table>
        {!paymentRows.length && <div className="management-empty">No monthly payments match this filter.</div>}
      </div>

      {formOpen && <PaymentFormDialog form={form} setForm={setForm} editing={editing} categories={categories} error={formError} busy={busy} onClose={closeForm} onSubmit={submitPayment} />}
      {selected && <PaymentHistory payment={selected} expenses={expenses} selectedMonth={selectedMonth} onClose={() => setSelected(null)} />}
    </section>
  )
}

function PaymentFormDialog({
  form,
  setForm,
  editing,
  categories,
  error,
  busy,
  onClose,
  onSubmit,
}: {
  form: PaymentForm
  setForm: (form: PaymentForm) => void
  editing: MonthlyPaymentRecord | null
  categories: string[]
  error: string
  busy: boolean
  onClose: () => void
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
}) {
  function update<K extends keyof PaymentForm>(key: K, value: PaymentForm[K]) {
    setForm({ ...form, [key]: value })
  }

  return <div className="management-modal-backdrop"><section className="management-dialog" role="dialog" aria-modal="true" aria-labelledby="payment-form-title"><div className="dialog-heading"><div><p className="dialog-eyebrow">RECURRING EXPENSE</p><h2 id="payment-form-title">{editing ? 'Edit payment' : 'Add monthly payment'}</h2></div><button className="dialog-close" type="button" aria-label="Close form" disabled={busy} onClick={onClose}><X size={18} /></button></div>
    <form className="management-form" onSubmit={onSubmit}>
      <label>Description<input value={form.description} onChange={(event) => update('description', event.target.value)} maxLength={100} required /></label>
      <label>Category<input list="payment-category-options" value={form.category} onChange={(event) => update('category', event.target.value)} maxLength={60} required /><datalist id="payment-category-options">{categories.map((category) => <option key={category} value={category} />)}</datalist></label>
      <label>Expected monthly amount<input inputMode="decimal" value={form.expectedAmount} onChange={(event) => update('expectedAmount', event.target.value)} placeholder="0.00" required /></label>
      <label>Due date<select value={form.dueDay} onChange={(event) => update('dueDay', Number(event.target.value))}><option value={1}>1st of the month</option><option value={20}>20th of the month</option></select></label>
      <label>Status<select value={form.status} onChange={(event) => update('status', event.target.value as PaymentForm['status'])}><option>Outstanding</option><option>Partially paid</option><option>Paid</option></select></label>
      <label className="payment-active-toggle"><input type="checkbox" checked={form.active} onChange={(event) => update('active', event.target.checked)} />Active payment</label>
      <label className="form-wide">Notes<textarea value={form.notes} onChange={(event) => update('notes', event.target.value)} rows={3} maxLength={500} /></label>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="dialog-actions"><button className="management-secondary-button" type="button" onClick={onClose} disabled={busy}>Cancel</button><button className="management-primary-button" type="submit" disabled={busy}>{busy ? 'Saving…' : editing ? 'Save changes' : 'Add payment'}</button></div>
    </form>
  </section></div>
}

function PaymentHistory({ payment, expenses, selectedMonth, onClose }: { payment: MonthlyPaymentRecord; expenses: ExpenseRecord[]; selectedMonth: Date; onClose: () => void }) {
  const monthKey = format(selectedMonth, 'yyyy-MM')
  const currentPaid = expenses.filter((item) => item.paymentId === payment.paymentId && item.date.startsWith(monthKey)).reduce((total, item) => total + item.amountCents, 0)
  const currentOutstanding = Math.max(payment.expectedAmountCents - currentPaid, 0)
  const history = expenses.filter((item) => item.paymentId === payment.paymentId).sort((left, right) => right.date.localeCompare(left.date))
  const years = [...new Set([selectedMonth.getFullYear().toString(), ...history.map((item) => item.date.slice(0, 4))])].sort()
  const monthNumber = format(selectedMonth, 'MM')

  return <div className="management-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}><section className="management-dialog payment-history-dialog" role="dialog" aria-modal="true" aria-labelledby="payment-history-title"><div className="dialog-heading"><div><p className="dialog-eyebrow">PAYMENT HISTORY</p><h2 id="payment-history-title">{payment.description}</h2></div><button className="dialog-close" type="button" aria-label="Close payment history" onClick={onClose}><X size={18} /></button></div>
    <div className="payment-current-summary"><div><span>Expected this month</span><strong>{formatZar(payment.expectedAmountCents)}</strong></div><div><span>Paid</span><strong>{formatZar(currentPaid)}</strong></div><div><span>Outstanding</span><strong>{formatZar(currentOutstanding)}</strong></div></div>
    <h3 className="history-section-title">{format(selectedMonth, 'MMMM')} across years</h3>
    <div className="history-year-list">{years.map((year) => {
      const records = history.filter((item) => item.date.startsWith(`${year}-${monthNumber}`))
      return <div className="history-year-row" key={year}><strong>{format(new Date(Number(year), Number(monthNumber) - 1, 1), 'MMMM yyyy')}</strong><span>{records.length ? formatZar(records.reduce((total, item) => total + item.amountCents, 0)) : 'No record'}</span></div>
    })}</div>
    <h3 className="history-section-title">Previous monthly payments</h3>
    {history.length ? <div className="history-transactions">{history.map((record) => <div className="history-transaction" key={record.expenseId}><span>{format(parseISO(record.date), 'dd/MM/yyyy')}</span><strong>{record.description}</strong><b>{formatZar(record.amountCents)}</b></div>)}</div> : <p className="history-empty">No linked expense transactions have been recorded for this payment.</p>}
    <p className="history-average">Average paid across recorded months: {history.length ? formatZar(Math.round(history.reduce((total, item) => total + item.amountCents, 0) / new Set(history.map((item) => item.date.slice(0, 7))).size)) : 'R 0.00'} <small>based only on months with records</small></p>
  </section></div>
}

function formatZar(amountCents: number) {
  return `R ${new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amountCents / 100)}`
}