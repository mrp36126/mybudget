import { useEffect, useState, type FormEvent } from 'react'
import { addMonths, format } from 'date-fns'
import { Check, Circle, Pencil, Plus, X } from 'lucide-react'
import type { ExpenseRecord, MonthlyPaymentRecord } from '../../domain/models'
import { parseAmountCents } from '../../lib/csv'
import { deleteExpense, loadMonthlyPaymentChecks, saveExpense, saveMonthlyPayment, setMonthlyPaymentCheck } from '../../lib/storage'
import { getPaymentCycleExpenseDate, getPaymentCycleMonthKeys, isExpenseInPaymentCycle } from '../../lib/paymentCycle'
import './PaymentManager.css'

export function MonthlyChecklist({
  payments,
  expenses,
  selectedMonth,
  demoMode,
  onChanged,
}: {
  payments: MonthlyPaymentRecord[]
  expenses: ExpenseRecord[]
  selectedMonth: Date
  demoMode: boolean
  onChanged: () => Promise<void>
}) {
  const monthKey = format(selectedMonth, 'yyyy-MM')
  const cycleDates = getPaymentCycleMonthKeys(selectedMonth)
  const [checks, setChecks] = useState<Record<string, boolean>>({})
  const [busyId, setBusyId] = useState('')
  const [editingPayment, setEditingPayment] = useState<MonthlyPaymentRecord | null>(null)
  const [paymentAmount, setPaymentAmount] = useState('')
  const [paymentIcon, setPaymentIcon] = useState('')
  const [expenseOpen, setExpenseOpen] = useState(false)
  const [expenseDescription, setExpenseDescription] = useState('')
  const [expenseCategory, setExpenseCategory] = useState('')
  const [expenseAmount, setExpenseAmount] = useState('')
  const [expenseDate, setExpenseDate] = useState(format(selectedMonth, 'yyyy-MM-20'))
  const [formError, setFormError] = useState('')

  useEffect(() => {
    if (demoMode) {
      setChecks({})
      return
    }
    void loadMonthlyPaymentChecks(monthKey).then((records) => {
      setChecks(Object.fromEntries(records.map((record) => [record.paymentId, record.paid])))
    }).catch(() => setChecks({}))
  }, [demoMode, monthKey])

  const activePayments = payments.filter((payment) => payment.active)
  const rows = activePayments.map((payment) => {
    const paidCents = expenses
      .filter((expense) => expense.paymentId === payment.paymentId
        && isExpenseInPaymentCycle(expense.date, selectedMonth))
      .reduce((total, expense) => total + expense.amountCents, 0)
    const recordedPaid = paidCents >= payment.expectedAmountCents
    const paid = Object.prototype.hasOwnProperty.call(checks, payment.paymentId)
      ? checks[payment.paymentId]
      : recordedPaid
    return { payment, paid, paidCents }
  }).sort((left, right) => {
    const leftDay = checklistDueDay(left.payment.dueDay)
    const rightDay = checklistDueDay(right.payment.dueDay)
    return leftDay - rightDay || left.payment.description.localeCompare(right.payment.description)
  })

  const paidCount = rows.filter((row) => row.paid).length
  const outstandingCount = rows.length - paidCount
  const paidAmount = rows.filter((row) => row.paid).reduce((total, row) => total + row.payment.expectedAmountCents, 0)
  const outstandingAmount = rows.filter((row) => !row.paid).reduce((total, row) => total + row.payment.expectedAmountCents, 0)

  async function updatePaid(payment: MonthlyPaymentRecord, paid: boolean) {
    if (demoMode) return
    setBusyId(payment.paymentId)
    try {
      await setMonthlyPaymentCheck(monthKey, payment.paymentId, paid)
      if (paid) {
        const paidCents = expenses
          .filter((expense) => expense.paymentId === payment.paymentId
            && isExpenseInPaymentCycle(expense.date, selectedMonth))
          .reduce((total, expense) => total + expense.amountCents, 0)
        const remainingCents = Math.max(payment.expectedAmountCents - paidCents, 0)
        if (remainingCents > 0) {
          await saveExpense({
            expenseId: checklistExpenseId(monthKey, payment.paymentId, payment.dueDay),
            date: getPaymentCycleExpenseDate(selectedMonth, payment.dueDay),
            description: payment.description,
            category: payment.category,
            amountCents: remainingCents,
            paymentMethod: 'Fixed expense',
            notes: 'Marked paid in monthly checklist',
            paymentId: payment.paymentId,
          }, 'create')
        }

      } else {
        await deleteExpense(checklistExpenseId(monthKey, payment.paymentId, payment.dueDay))
      }
      setChecks((current) => ({ ...current, [payment.paymentId]: paid }))
      await onChanged()
    } finally {
      setBusyId('')
    }
  }

  function openPaymentAmount(payment: MonthlyPaymentRecord) {
    setEditingPayment(payment)
    setPaymentAmount((payment.expectedAmountCents / 100).toFixed(2))
    setPaymentIcon(payment.iconKey ?? '')
    setFormError('')
  }

  async function savePaymentAmount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!editingPayment) return
    const amountCents = parseAmountCents(paymentAmount)
    if (amountCents === null) {
      setFormError('Enter an amount greater than zero with no more than two decimal places.')
      return
    }
    try {
      await saveMonthlyPayment({
        ...editingPayment,
        expectedAmountCents: amountCents,
        iconKey: paymentIcon.trim(),
      }, 'update')
      setEditingPayment(null)
      await onChanged()
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'The payment amount could not be changed.')
    }
  }

  function openExpenseForm() {
    setExpenseOpen(true)
    setExpenseDescription('')
    setExpenseCategory('')
    setExpenseAmount('')
    setExpenseDate(format(selectedMonth, 'yyyy-MM-20'))
    setFormError('')
  }

  async function saveUnplannedExpense(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const amountCents = parseAmountCents(expenseAmount)
    if (!expenseDescription.trim() || !expenseCategory.trim()) {
      setFormError('Description and category are required.')
      return
    }
    if (amountCents === null) {
      setFormError('Enter an amount greater than zero with no more than two decimal places.')
      return
    }
    try {
      await saveExpense({
        expenseId: crypto.randomUUID(),
        date: expenseDate,
        description: expenseDescription.trim(),
        category: expenseCategory.trim(),
        amountCents,
        paymentMethod: 'Other',
        notes: 'Unplanned expense',
        paymentId: null,
      }, 'create')
      setExpenseOpen(false)
      await onChanged()
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'The expense could not be saved.')
    }
  }

  return (
    <section className="management-page checklist-page" aria-labelledby="checklist-heading">
      <h2 id="checklist-heading" className="sr-only">Monthly payment checklist</h2>
      <div className="management-heading checklist-actions-heading">
        <div></div>
        <button className="management-primary-button" type="button" onClick={openExpenseForm} disabled={demoMode}><Plus size={16} />Add expense</button>
      </div>
      <div className="checklist-summary" aria-label="Monthly payment checklist summary">
        <div><span>To pay</span><strong>{formatZar(outstandingAmount)}</strong><small>{outstandingCount} payment{outstandingCount === 1 ? '' : 's'} remaining</small></div>
        <div><span>Paid</span><strong>{formatZar(paidAmount)}</strong><small>{paidCount} of {rows.length} complete</small></div>
        <div><span>Month</span><strong>{format(selectedMonth, 'MMMM yyyy')}</strong><small>{cycleDates.currentMonthKey.slice(-2) === '12' ? '20 December - 1 January' : `20 ${format(selectedMonth, 'MMMM')} - 1 ${format(new Date(`${cycleDates.nextMonthKey}-01T00:00:00`), 'MMMM')}`}</small></div>
      </div>
      {demoMode && <p className="read-only-notice">Demo payments are read-only. Import and save your CSV data to manage payment status.</p>}
      {rows.length ? ([20, 1] as const).map((day) => {
        const dayRows = rows.filter((row) => checklistDueDay(row.payment.dueDay) === day)
        return dayRows.length ? (
          <section className="checklist-group" key={day} aria-labelledby={`checklist-day-${day}`}>
            <div className="checklist-group-heading">
              <div><span className="checklist-day-number">{day}</span><div><h2 id={`checklist-day-${day}`}>{day === 20 ? `20th ${format(selectedMonth, 'MMMM')}` : `1st ${format(new Date(`${cycleDates.nextMonthKey}-01T00:00:00`), 'MMMM')}`}</h2><p>{dayRows.filter((row) => row.paid).length} of {dayRows.length} paid</p></div></div>
            </div>
            <div className="checklist-list">
              <div className="checklist-column-headings" aria-hidden="true">
                <span>Expense</span><span>{selectedMonth.getFullYear() - 2}</span><span>{selectedMonth.getFullYear() - 1}</span><span>{format(selectedMonth, 'yyyy')}</span><span>Status</span>
              </div>
              {dayRows.map(({ payment, paid }) => (
                <article className={`checklist-row${paid ? ' checklist-row-paid' : ''}`} key={payment.paymentId}>
                  <div className="checklist-payment-info">
                    <span className="checklist-expense-icon" title={payment.iconKey ? `Icon: ${payment.iconKey}` : 'Add an icon'}>{payment.iconKey?.trim() || payment.description.charAt(0).toUpperCase()}</span>
                    <span className={`checklist-status-icon${paid ? ' checklist-status-paid' : ''}`}>{paid ? <Check size={17} /> : <Circle size={17} />}</span>
                    <div><strong>{payment.description}</strong><small>{payment.category}</small></div>
                  </div>
                  <strong className="checklist-history-amount">{formatPastAmount(expenses, payment, selectedMonth.getFullYear() - 2, selectedMonth)}</strong>
                  <strong className="checklist-history-amount">{formatPastAmount(expenses, payment, selectedMonth.getFullYear() - 1, selectedMonth)}</strong>
                  <div className="checklist-amount-edit"><strong className="checklist-amount">{formatZar(payment.expectedAmountCents)}</strong><button type="button" className="checklist-edit-amount" aria-label={`Change amount for ${payment.description}`} disabled={demoMode} onClick={() => openPaymentAmount(payment)}><Pencil size={13} /></button></div>
                  <div className="checklist-toggle" aria-label={`Payment status for ${payment.description}`}>
                    <button type="button" className={!paid ? 'checklist-choice-active checklist-choice-unpaid' : ''} disabled={demoMode || busyId === payment.paymentId} onClick={() => void updatePaid(payment, false)}>Unpaid</button>
                    <button type="button" className={paid ? 'checklist-choice-active checklist-choice-paid' : ''} disabled={demoMode || busyId === payment.paymentId} onClick={() => void updatePaid(payment, true)}>Paid</button>
                  </div>
                </article>
              ))}
            </div>
          </section>
        ) : null
      }) : <div className="checklist-empty">No active fixed expenses have been set up.</div>}

      {editingPayment && (
        <div className="management-modal-backdrop">
          <section className="management-dialog" role="dialog" aria-modal="true" aria-labelledby="payment-amount-title">
            <div className="dialog-heading">
              <div><p className="dialog-eyebrow">CHANGE PAYMENT AMOUNT</p><h2 id="payment-amount-title">{editingPayment.description}</h2></div>
              <button className="dialog-close" type="button" aria-label="Close" onClick={() => setEditingPayment(null)}><X size={18} /></button>
            </div>
            <form className="management-form" onSubmit={savePaymentAmount}>
              <label className="form-wide">Icon (optional; emoji or icon name)<input value={paymentIcon} onChange={(event) => setPaymentIcon(event.target.value)} placeholder="e.g. Apple Music or 🎵" maxLength={40} /></label>
              <label className="form-wide">Expected amount (ZAR)<input inputMode="decimal" value={paymentAmount} onChange={(event) => setPaymentAmount(event.target.value)} required /></label>
              {formError && <p className="form-error" role="alert">{formError}</p>}
              <div className="dialog-actions"><button className="management-secondary-button" type="button" onClick={() => setEditingPayment(null)}>Cancel</button><button className="management-primary-button" type="submit">Save amount</button></div>
            </form>
          </section>
        </div>
      )}

      {expenseOpen && (
        <div className="management-modal-backdrop">
          <section className="management-dialog" role="dialog" aria-modal="true" aria-labelledby="unplanned-expense-title">
            <div className="dialog-heading">
              <div><p className="dialog-eyebrow">UNPLANNED EXPENSE</p><h2 id="unplanned-expense-title">Add expense</h2></div>
              <button className="dialog-close" type="button" aria-label="Close" onClick={() => setExpenseOpen(false)}><X size={18} /></button>
            </div>
            <form className="management-form" onSubmit={saveUnplannedExpense}>
              <label>Date<input type="date" value={expenseDate} onChange={(event) => setExpenseDate(event.target.value)} required /></label>
              <label>Description<input value={expenseDescription} onChange={(event) => setExpenseDescription(event.target.value)} maxLength={120} required /></label>
              <label>Category<input value={expenseCategory} onChange={(event) => setExpenseCategory(event.target.value)} maxLength={60} required /></label>
              <label>Amount (ZAR)<input inputMode="decimal" value={expenseAmount} onChange={(event) => setExpenseAmount(event.target.value)} required /></label>
              {formError && <p className="form-error" role="alert">{formError}</p>}
              <div className="dialog-actions"><button className="management-secondary-button" type="button" onClick={() => setExpenseOpen(false)}>Cancel</button><button className="management-primary-button" type="submit">Add expense</button></div>
            </form>
          </section>
        </div>
      )}
    </section>
  )
}

function checklistDueDay(dueDay: number) {
  return dueDay === 1 ? 1 : 20
}

function checklistExpenseId(monthKey: string, paymentId: string, dueDay: number) {
  return `checklist-${monthKey}-${dueDay}-${paymentId}`
}

function formatPastAmount(expenses: ExpenseRecord[], payment: MonthlyPaymentRecord, year: number, selectedMonth: Date) {
  const dueMonth = new Date(year, selectedMonth.getMonth(), 1)
  const dueDate = payment.dueDay === 20
    ? `${format(dueMonth, 'yyyy-MM')}-20`
    : `${format(addMonths(dueMonth, 1), 'yyyy-MM')}-01`
  const amountCents = expenses
    .filter((expense) => expense.date === dueDate)
    .filter((expense) => expense.paymentId
      ? expense.paymentId === payment.paymentId
      : expense.description.trim().toLowerCase() === payment.description.trim().toLowerCase()
        && expense.category.trim().toLowerCase() === payment.category.trim().toLowerCase())
    .reduce((total, expense) => total + expense.amountCents, 0)
  return amountCents ? formatZar(amountCents) : '—'
}

function formatZar(amountCents: number) {
  return `R ${new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amountCents / 100)}`
}
