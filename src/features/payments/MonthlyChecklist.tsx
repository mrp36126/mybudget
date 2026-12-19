import { useEffect, useState } from 'react'
import { format } from 'date-fns'
import { Check, Circle } from 'lucide-react'
import type { ExpenseRecord, MonthlyPaymentRecord } from '../../domain/models'
import { deleteExpense, loadMonthlyPaymentChecks, saveExpense, setMonthlyPaymentCheck } from '../../lib/storage'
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
  const [checks, setChecks] = useState<Record<string, boolean>>({})
  const [busyId, setBusyId] = useState('')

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
      .filter((expense) => expense.paymentId === payment.paymentId && expense.date.startsWith(monthKey))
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
          .filter((expense) => expense.paymentId === payment.paymentId && expense.date.startsWith(monthKey))
          .reduce((total, expense) => total + expense.amountCents, 0)
        const remainingCents = Math.max(payment.expectedAmountCents - paidCents, 0)
        if (remainingCents > 0) {
          await saveExpense({
            expenseId: `checklist-${monthKey}-${payment.paymentId}`,
            date: `${monthKey}-${checklistDueDay(payment.dueDay).toString().padStart(2, '0')}`,
            description: payment.description,
            category: payment.category,
            amountCents: remainingCents,
            paymentMethod: 'Fixed expense',
            notes: 'Marked paid in monthly checklist',
            paymentId: payment.paymentId,
          }, 'create')
        }
      } else {
        await deleteExpense(`checklist-${monthKey}-${payment.paymentId}`)
      }
      setChecks((current) => ({ ...current, [payment.paymentId]: paid }))
      await onChanged()
    } finally {
      setBusyId('')
    }
  }

  return (
    <section className="management-page checklist-page" aria-labelledby="checklist-heading">
      <h2 id="checklist-heading" className="sr-only">Monthly payment checklist</h2>
      <div className="checklist-summary" aria-label="Monthly payment checklist summary">
        <div><span>To pay</span><strong>{formatZar(outstandingAmount)}</strong><small>{outstandingCount} payment{outstandingCount === 1 ? '' : 's'} remaining</small></div>
        <div><span>Paid</span><strong>{formatZar(paidAmount)}</strong><small>{paidCount} of {rows.length} complete</small></div>
        <div><span>Month</span><strong>{format(selectedMonth, 'MMMM yyyy')}</strong><small>Only due dates: 1st and 20th</small></div>
      </div>
      {demoMode && <p className="read-only-notice">Demo payments are read-only. Import and save your CSV data to manage payment status.</p>}
      {rows.length ? ([1, 20] as const).map((day) => {
        const dayRows = rows.filter((row) => checklistDueDay(row.payment.dueDay) === day)
        return dayRows.length ? (
          <section className="checklist-group" key={day} aria-labelledby={`checklist-day-${day}`}>
            <div className="checklist-group-heading">
              <div><span className="checklist-day-number">{day}</span><div><h2 id={`checklist-day-${day}`}>{day === 1 ? '1st of the month' : '20th of the month'}</h2><p>{dayRows.filter((row) => row.paid).length} of {dayRows.length} paid</p></div></div>
            </div>
            <div className="checklist-list">
              {dayRows.map(({ payment, paid }) => (
                <article className={`checklist-row${paid ? ' checklist-row-paid' : ''}`} key={payment.paymentId}>
                  <div className="checklist-payment-info"><span className={`checklist-status-icon${paid ? ' checklist-status-paid' : ''}`}>{paid ? <Check size={17} /> : <Circle size={17} />}</span><div><strong>{payment.description}</strong><small>{payment.category}</small></div></div>
                  <strong className="checklist-amount">{formatZar(payment.expectedAmountCents)}</strong>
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
    </section>
  )
}

function checklistDueDay(dueDay: number) {
  return dueDay === 1 ? 1 : 20
}

function formatZar(amountCents: number) {
  return `R ${new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amountCents / 100)}`
}
