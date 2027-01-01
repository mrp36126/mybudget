import { useState, type FormEvent } from 'react'
import { format, isValid, parseISO } from 'date-fns'
import { Eye, Pencil, Plus, Search, Trash2, X } from 'lucide-react'
import type { ExpenseRecord, MonthlyPaymentRecord } from '../../domain/models'
import { parseAmountCents } from '../../lib/csv'
import { deleteExpense, saveExpense } from '../../lib/storage'
import './ExpenseManager.css'

type ExpenseForm = Omit<ExpenseRecord, 'expenseId' | 'amountCents'> & { amount: string }

const emptyForm = (category = ''): ExpenseForm => ({
  date: format(new Date(), 'yyyy-MM-dd'),
  description: '',
  category,
  amount: '',
  paymentMethod: 'Card',
  notes: '',
  paymentId: null,
})

export function ExpenseManager({
  expenses,
  payments,
  categories,
  demoMode,
  onChanged,
}: {
  expenses: ExpenseRecord[]
  payments: MonthlyPaymentRecord[]
  categories: string[]
  demoMode: boolean
  onChanged: () => Promise<void>
}) {
  const [search, setSearch] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [monthFilter, setMonthFilter] = useState('all')
  const [yearFilter, setYearFilter] = useState('all')
  const [sortBy, setSortBy] = useState('date-newest')
  const [editing, setEditing] = useState<ExpenseRecord | null>(null)
  const [formOpen, setFormOpen] = useState(false)
  const [details, setDetails] = useState<ExpenseRecord | null>(null)
  const [form, setForm] = useState<ExpenseForm>(emptyForm(categories[0] ?? ''))
  const [formError, setFormError] = useState('')
  const [busy, setBusy] = useState(false)

  const years = [...new Set(expenses.map((expense) => expense.date.slice(0, 4)))].sort().reverse()
  const months = [...new Set(expenses.map((expense) => expense.date.slice(0, 7)))].sort().reverse()
  const visibleExpenses = [...expenses].filter((expense) => {
    const text = `${expense.description} ${expense.category} ${expense.paymentMethod} ${expense.notes}`.toLowerCase()
    return (!search || text.includes(search.toLowerCase()))
      && (categoryFilter === 'all' || expense.category === categoryFilter)
      && (monthFilter === 'all' || expense.date.startsWith(monthFilter))
      && (yearFilter === 'all' || expense.date.startsWith(yearFilter))
  }).sort((left, right) => {
    if (sortBy === 'date-oldest') return left.date.localeCompare(right.date)
    if (sortBy === 'amount-high') return right.amountCents - left.amountCents
    if (sortBy === 'amount-low') return left.amountCents - right.amountCents
    return right.date.localeCompare(left.date)
  })

  function openNewExpense() {
    setEditing(null)
    setFormOpen(true)
    setForm(emptyForm(categories[0] ?? ''))
    setFormError('')
  }

  function openEditExpense(expense: ExpenseRecord) {
    setEditing(expense)
    setFormOpen(true)
    setForm({ ...expense, amount: (expense.amountCents / 100).toFixed(2) })
    setFormError('')
  }

  function closeForm() {
    setFormOpen(false)
    setEditing(null)
    setFormError('')
  }

  async function submitExpense(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const amountCents = parseAmountCents(form.amount)
    const parsedDate = parseISO(form.date)
    if (!form.description.trim() || !form.category.trim() || !form.paymentMethod.trim()) {
      setFormError('Description, category, and payment method are required.')
      return
    }
    if (!isValid(parsedDate) || format(parsedDate, 'yyyy-MM-dd') !== form.date) {
      setFormError('Enter a valid date.')
      return
    }
    if (amountCents === null) {
      setFormError('Enter an amount greater than zero with no more than two decimal places.')
      return
    }

    setBusy(true)
    setFormError('')
    try {
      const record: ExpenseRecord = {
        expenseId: editing?.expenseId ?? crypto.randomUUID(),
        date: form.date,
        description: form.description.trim(),
        category: form.category.trim(),
        amountCents,
        paymentMethod: form.paymentMethod.trim(),
        notes: form.notes.trim(),
        paymentId: form.paymentId || null,
      }
      await saveExpense(record, editing ? 'update' : 'create')
      await onChanged()
      closeForm()
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'The expense could not be saved.')
    } finally {
      setBusy(false)
    }
  }

  async function removeExpense(expense: ExpenseRecord) {
    const confirmed = window.confirm(`Delete “${expense.description}” for R ${(expense.amountCents / 100).toFixed(2)}? This cannot be undone.`)
    if (!confirmed) return
    await deleteExpense(expense.expenseId)
    await onChanged()
  }

  return (
    <section className="management-page" aria-labelledby="expense-heading">
      <div className="management-heading">
        <div><h2 id="expense-heading">Expenses</h2><p>Search, review, and manage recorded transactions.</p></div>
        <button className="management-primary-button add-entry-button" type="button" onClick={openNewExpense} disabled={demoMode} title={demoMode ? 'Import a CSV before editing sample records' : 'Add expense'}><Plus size={16} />Add expense</button>
      </div>
      {demoMode && <p className="read-only-notice">Demo rows are read-only. Import your CSV files to manage your own expense records.</p>}
      <div className="expense-filters">
        <label className="search-field"><Search size={16} /><span className="sr-only">Search expenses</span><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search expenses" /></label>
        <label><span className="sr-only">Filter by category</span><select value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)}><option value="all">All categories</option>{categories.map((category) => <option key={category} value={category}>{category}</option>)}</select></label>
        <label><span className="sr-only">Filter by month</span><select value={monthFilter} onChange={(event) => setMonthFilter(event.target.value)}><option value="all">All months</option>{months.map((key) => <option key={key} value={key}>{format(parseISO(`${key}-01`), 'MMMM yyyy')}</option>)}</select></label>
        <label><span className="sr-only">Filter by year</span><select value={yearFilter} onChange={(event) => setYearFilter(event.target.value)}><option value="all">All years</option>{years.map((year) => <option key={year} value={year}>{year}</option>)}</select></label>
        <label><span className="sr-only">Sort expenses</span><select value={sortBy} onChange={(event) => setSortBy(event.target.value)}><option value="date-newest">Newest first</option><option value="date-oldest">Oldest first</option><option value="amount-high">Amount: high to low</option><option value="amount-low">Amount: low to high</option></select></label>
      </div>
      <div className="management-table-wrap">
        <table className="management-table">
          <thead><tr><th>Date</th><th>Description</th><th>Category</th><th>Payment method</th><th className="numeric-cell">Amount</th><th><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>{visibleExpenses.map((expense) => <tr key={expense.expenseId}>
            <td>{format(parseISO(expense.date), 'dd/MM/yyyy')}</td>
            <td><strong>{expense.description}</strong>{expense.notes && <small className="table-note">{expense.notes}</small>}</td>
            <td>{expense.category}</td><td>{expense.paymentMethod}</td><td className="numeric-cell">{formatZar(expense.amountCents)}</td>
            <td><div className="row-actions"><button className="row-icon-button" type="button" title="View details" aria-label={`View ${expense.description}`} onClick={() => setDetails(expense)}><Eye size={16} /></button><button className="row-icon-button" type="button" title="Edit expense" aria-label={`Edit ${expense.description}`} disabled={demoMode} onClick={() => openEditExpense(expense)}><Pencil size={15} /></button><button className="row-icon-button row-delete" type="button" title="Delete expense" aria-label={`Delete ${expense.description}`} disabled={demoMode} onClick={() => void removeExpense(expense)}><Trash2 size={15} /></button></div></td>
          </tr>)}</tbody>
        </table>
        {visibleExpenses.length === 0 && <div className="management-empty">No expenses match these filters.</div>}
      </div>
      <p className="table-count">Showing {visibleExpenses.length} of {expenses.length} expenses</p>

      {formOpen && <ExpenseFormDialog form={form} setForm={setForm} editing={editing} categories={categories} payments={payments} error={formError} busy={busy} onClose={closeForm} onSubmit={submitExpense} />}
      {details && <div className="management-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setDetails(null) }}><section className="management-dialog" role="dialog" aria-modal="true" aria-labelledby="expense-details-title"><div className="dialog-heading"><div><p className="dialog-eyebrow">EXPENSE DETAILS</p><h2 id="expense-details-title">{details.description}</h2></div><button className="dialog-close" type="button" aria-label="Close details" onClick={() => setDetails(null)}><X size={18} /></button></div><dl className="details-grid"><dt>Date</dt><dd>{format(parseISO(details.date), 'dd/MM/yyyy')}</dd><dt>Category</dt><dd>{details.category}</dd><dt>Amount</dt><dd>{formatZar(details.amountCents)}</dd><dt>Payment method</dt><dd>{details.paymentMethod}</dd><dt>Recurring payment</dt><dd>{payments.find((payment) => payment.paymentId === details.paymentId)?.description ?? 'Not linked'}</dd><dt>Notes</dt><dd>{details.notes || 'No notes'}</dd><dt>Expense ID</dt><dd className="detail-id">{details.expenseId}</dd></dl></section></div>}
    </section>
  )
}

function ExpenseFormDialog({
  form,
  setForm,
  editing,
  categories,
  payments,
  error,
  busy,
  onClose,
  onSubmit,
}: {
  form: ExpenseForm
  setForm: (form: ExpenseForm) => void
  editing: ExpenseRecord | null
  categories: string[]
  payments: MonthlyPaymentRecord[]
  error: string
  busy: boolean
  onClose: () => void
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
}) {
  function update<K extends keyof ExpenseForm>(key: K, value: ExpenseForm[K]) {
    setForm({ ...form, [key]: value })
  }

  return <div className="management-modal-backdrop"><section className="management-dialog" role="dialog" aria-modal="true" aria-labelledby="expense-form-title"><div className="dialog-heading"><div><p className="dialog-eyebrow">EXPENSE RECORD</p><h2 id="expense-form-title">{editing ? 'Edit expense' : 'Add expense'}</h2></div><button className="dialog-close" type="button" aria-label="Close form" disabled={busy} onClick={onClose}><X size={18} /></button></div>
    <form className="management-form" onSubmit={onSubmit}>
      <label>Date<input type="date" value={form.date} onChange={(event) => update('date', event.target.value)} required /></label>
      <label>Description<input value={form.description} onChange={(event) => update('description', event.target.value)} maxLength={120} required /></label>
      <label>Category<input list="expense-category-options" value={form.category} onChange={(event) => update('category', event.target.value)} maxLength={60} required /><datalist id="expense-category-options">{categories.map((category) => <option key={category} value={category} />)}</datalist></label>
      <label>Amount (ZAR)<input inputMode="decimal" value={form.amount} onChange={(event) => update('amount', event.target.value)} placeholder="0.00" required /></label>
      <label>Payment method<select value={form.paymentMethod} onChange={(event) => update('paymentMethod', event.target.value)}><option>Card</option><option>Cash</option><option>EFT</option><option>Debit order</option><option>Other</option></select></label>
      <label>Recurring payment<select value={form.paymentId ?? ''} onChange={(event) => update('paymentId', event.target.value || null)}><option value="">Not linked</option>{payments.map((payment) => <option key={payment.paymentId} value={payment.paymentId}>{payment.description}</option>)}</select></label>
      <label className="form-wide">Notes<textarea value={form.notes} onChange={(event) => update('notes', event.target.value)} rows={3} maxLength={500} /></label>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="dialog-actions"><button className="management-secondary-button" type="button" onClick={onClose} disabled={busy}>Cancel</button><button className="management-primary-button" type="submit" disabled={busy}>{busy ? 'Saving…' : editing ? 'Save changes' : 'Add expense'}</button></div>
    </form>
  </section></div>
}

function formatZar(amountCents: number) {
  return `R ${new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amountCents / 100)}`
}