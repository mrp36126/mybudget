import { useEffect, useState, type FormEvent } from 'react'
import { format, parse } from 'date-fns'
import { FileChartColumnIncreasing, Mail, Plus, Trash2, X } from 'lucide-react'
import { parseAmountCents } from '../../lib/csv'
import { createDebt, createDebtPayment, deleteDebt, loadDebts, setDebtPaid, type DebtRecord } from '../../lib/debts'
import './MoneyOwed.css'

const money = (cents: number) => `R ${new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(cents / 100)}`
const debtPaidCents = (debt: DebtRecord) => debt.payments.reduce((total, payment) => total + payment.amountCents, 0)
const debtOutstandingCents = (debt: DebtRecord) => Math.max(debt.amountCents - debtPaidCents(debt), 0)

export function MoneyOwed() {
  const [debts, setDebts] = useState<DebtRecord[]>([])
  const [formOpen, setFormOpen] = useState(false)
  const [paymentDebt, setPaymentDebt] = useState<DebtRecord | null>(null)
  const [invoiceDebt, setInvoiceDebt] = useState<DebtRecord | null>(null)
  const [filter, setFilter] = useState<'all' | 'unpaid' | 'paid'>('all')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  async function reload() {
    setDebts(await loadDebts())
  }

  useEffect(() => {
    void reload().catch((cause) => setError(cause instanceof Error ? cause.message : 'Money owed could not be loaded.')).finally(() => setLoading(false))
  }, [])

  const visibleDebts = debts.filter((debt) => filter === 'all' || (filter === 'paid' ? debt.paid : !debt.paid))
  const unpaidCents = debts.reduce((total, debt) => total + debtOutstandingCents(debt), 0)
  const paidCents = debts.reduce((total, debt) => total + debtPaidCents(debt), 0)

  async function togglePaid(debt: DebtRecord) {
    setError('')
    try {
      await setDebtPaid(debt.id, !debt.paid)
      await reload()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Payment status could not be updated.')
    }
  }

  async function remove(debt: DebtRecord) {
    if (!window.confirm(`Delete the debt from ${debt.personName}?`)) return
    setError('')
    try {
      await deleteDebt(debt.id)
      await reload()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The debt could not be deleted.')
    }
  }

  function prepareInvoice(debt: DebtRecord) {
    if (!debt.personEmail.trim()) {
      setError(`Add an email address for ${debt.personName} before sending an invoice.`)
      return
    }
    setInvoiceDebt(debt)
  }

  function sendInvoice(debt: DebtRecord) {
    const matchingDebts = debts.filter((item) =>
      debtOutstandingCents(item) > 0
      && item.personName.trim().toLowerCase() === debt.personName.trim().toLowerCase()
      && item.personEmail.trim().toLowerCase()
      === debt.personEmail.trim().toLowerCase()
    )
    const invoiceItems = matchingDebts.length ? matchingDebts : [debt]
    const totalCents = invoiceItems.reduce((total, item) => total + debtOutstandingCents(item), 0)
    const invoiceNumber = `MB-${format(new Date(), 'yyyyMMdd')}-${debt.id.replace(/-/g, '').slice(0, 6).toUpperCase()}`
    const subject = `Invoice ${invoiceNumber} - ${money(totalCents)}`
    const itemLines = invoiceItems.map((item) =>
      `${item.description} (${format(parse(item.month, 'yyyy-MM', new Date()), 'MMMM yyyy')}): ${money(debtOutstandingCents(item))} outstanding`
    )
    const body = [
      'INVOICE',
      `Invoice number: ${invoiceNumber}`,
      `Issued: ${format(new Date(), 'dd MMMM yyyy')}`,
      '',
      `BILL TO`,
      debt.personName,
      debt.personEmail,
      '',
      'OUTSTANDING ITEMS',
      ...itemLines,
      '',
      `TOTAL AMOUNT DUE: ${money(totalCents)}`,
      '',
      'Please arrange payment at your earliest convenience.',
      '',
      'Thank you.',
    ].join('\r\n')
    window.location.href = `mailto:${encodeURIComponent(debt.personEmail)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
  }

  return (
    <section className="money-owed-page" aria-labelledby="money-owed-heading">
      <div className="management-heading">
        <div><h2 id="money-owed-heading">Money owed to me</h2><p>Track balances, send invoices, and record payments.</p></div>
        <button type="button" className="management-primary-button" onClick={() => setFormOpen(true)}><Plus size={16} />Add debt</button>
      </div>

      <div className="owed-summary">
        <article><span>Outstanding</span><strong>{money(unpaidCents)}</strong></article>
        <article><span>Received</span><strong>{money(paidCents)}</strong></article>
        <article><span>People owing</span><strong>{new Set(debtOnly(debts).map((debt) => debt.personName.toLowerCase())).size}</strong></article>
      </div>

      {error && <p className="owed-error" role="alert">{error}</p>}
      <div className="owed-toolbar">
        <span>{visibleDebts.length} debt{visibleDebts.length === 1 ? '' : 's'}</span>
        <label><span className="sr-only">Filter debts</span><select value={filter} onChange={(event) => setFilter(event.target.value as typeof filter)}><option value="all">All debts</option><option value="unpaid">Outstanding</option><option value="paid">Paid</option></select></label>
      </div>

      {loading ? <div className="owed-empty">Loading debts...</div> : visibleDebts.length === 0 ? (
        <div className="owed-empty"><p>No debts match this view.</p><button type="button" onClick={() => setFormOpen(true)}>Capture money owed</button></div>
      ) : (
        <div className="owed-list">
          {visibleDebts.map((debt) => (
            <article className={`owed-row${debt.paid ? ' owed-row-paid' : ''}`} key={debt.id}>
              <label className="owed-paid-control" title={debt.paid ? 'Mark as unpaid' : 'Mark as paid'}>
                <input type="checkbox" checked={debt.paid} onChange={() => void togglePaid(debt)} />
                <span><i /></span>
              </label>
              <div className="owed-person"><strong>{debt.personName}</strong><small>{debt.personEmail || 'No email captured'}</small></div>
              <div className="owed-description"><strong>{debt.description}</strong><small>{format(parse(debt.month, 'yyyy-MM', new Date()), 'MMMM yyyy')}</small></div>
              <div className="owed-balance">
                <strong className="owed-amount">{money(debtOutstandingCents(debt))}</strong>
                <small>{debt.payments.length} payment{debt.payments.length === 1 ? '' : 's'} · {money(debtPaidCents(debt))} paid</small>
              </div>
              <div className="owed-actions">
                <button type="button" onClick={() => setPaymentDebt(debt)} title="Record a payment"><Plus size={16} /><span>Record payment</span></button>
                <button type="button" onClick={() => prepareInvoice(debt)} title="Preview email invoice"><Mail size={16} /><span>Send invoice</span></button>
                <button type="button" className="owed-delete" onClick={() => void remove(debt)} title="Delete debt" aria-label={`Delete debt from ${debt.personName}`}><Trash2 size={15} /></button>
              </div>
            </article>
          ))}
        </div>
      )}

      {formOpen && <DebtDialog onClose={() => setFormOpen(false)} onCreated={async () => { setFormOpen(false); await reload() }} />}
      {paymentDebt && <PaymentDialog debt={paymentDebt} onClose={() => setPaymentDebt(null)} onCreated={async () => { setPaymentDebt(null); await reload() }} />}
      {invoiceDebt && <InvoiceDialog debts={debts} debt={invoiceDebt} onClose={() => setInvoiceDebt(null)} onEmail={() => sendInvoice(invoiceDebt)} />}
    </section>
  )
}

function debtOnly(debts: DebtRecord[]) {
  return debts.filter((debt) => !debt.paid)
}

function InvoiceDialog({ debts, debt, onClose, onEmail }: {
  debts: DebtRecord[]
  debt: DebtRecord
  onClose: () => void
  onEmail: () => void
}) {
  const matchingDebts = debts.filter((item) =>
    debtOutstandingCents(item) > 0
    && item.personName.trim().toLowerCase() === debt.personName.trim().toLowerCase()
    && item.personEmail.trim().toLowerCase() === debt.personEmail.trim().toLowerCase()
  )
  const invoiceItems = matchingDebts.length ? matchingDebts : [debt]
  const totalCents = invoiceItems.reduce((total, item) => total + debtOutstandingCents(item), 0)
  const invoiceNumber = `MB-${format(new Date(), 'yyyyMMdd')}-${debt.id.replace(/-/g, '').slice(0, 6).toUpperCase()}`

  return (
    <div className="management-modal-backdrop invoice-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section className="invoice-dialog" role="dialog" aria-modal="true" aria-labelledby="invoice-preview-title">
        <div className="invoice-toolbar">
          <div><p className="dialog-eyebrow">INVOICE PREVIEW</p><h2 id="invoice-preview-title">Professional invoice</h2></div>
          <button type="button" className="dialog-close" aria-label="Close invoice" onClick={onClose}><X size={18} /></button>
        </div>
        <div className="invoice-sheet">
          <header className="invoice-header">
            <div className="invoice-brand"><span>MB</span><div><strong>MyBudget</strong><small>Payment statement</small></div></div>
            <div className="invoice-title"><h1>INVOICE</h1><p>{invoiceNumber}</p></div>
          </header>
          <div className="invoice-meta">
            <section><p>BILL TO</p><strong>{debt.personName}</strong><span>{debt.personEmail}</span></section>
            <section><p>ISSUE DATE</p><strong>{format(new Date(), 'dd MMMM yyyy')}</strong><p>STATUS</p><strong className="invoice-status">Payment due</strong></section>
          </div>
          <div className="invoice-table-wrap">
            <table className="invoice-table">
              <thead><tr><th>Description</th><th>Period</th><th>Initial amount</th><th>Payments</th><th>Outstanding</th></tr></thead>
              <tbody>
                {invoiceItems.map((item) => (
                  <tr key={item.id}>
                    <td><strong>{item.description}</strong></td>
                    <td>{format(parse(item.month, 'yyyy-MM', new Date()), 'MMM yyyy')}</td>
                    <td>{money(item.amountCents)}</td>
                    <td>{money(debtPaidCents(item))}</td>
                    <td><strong>{money(debtOutstandingCents(item))}</strong></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="invoice-payment-history">
            <h3>Payment history</h3>
            {invoiceItems.some((item) => item.payments.length) ? invoiceItems.flatMap((item) => item.payments.map((payment) => (
              <div key={payment.id}><span>{item.description} · {format(new Date(payment.paidAt), 'dd MMM yyyy')}{payment.note ? ` · ${payment.note}` : ''}</span><strong>{money(payment.amountCents)}</strong></div>
            ))) : <p>No payments have been recorded.</p>}
          </div>
          <div className="invoice-total"><span>Total amount due</span><strong>{money(totalCents)}</strong></div>
          <footer className="invoice-footer"><p>Please arrange payment at your earliest convenience.</p><strong>Thank you.</strong></footer>
        </div>
        <div className="invoice-actions">
          <button type="button" className="management-secondary-button" onClick={onClose}>Close</button>
          <button type="button" className="invoice-print-button" onClick={() => window.print()}><FileChartColumnIncreasing size={16} />Print / Save PDF</button>
          <button type="button" className="management-primary-button" onClick={onEmail}><Mail size={16} />Email invoice</button>
        </div>
      </section>
    </div>
  )
}

function DebtDialog({ onClose, onCreated }: { onClose: () => void; onCreated: () => Promise<void> }) {
  const [personName, setPersonName] = useState('')
  const [personEmail, setPersonEmail] = useState('')
  const [amount, setAmount] = useState('')
  const [description, setDescription] = useState('')
  const [month, setMonth] = useState(format(new Date(), 'yyyy-MM'))
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    const amountCents = parseAmountCents(amount)
    if (!personName.trim() || !description.trim() || !month || amountCents === null) {
      setError('Name, description, month, and a valid amount are required.')
      return
    }
    setBusy(true)
    setError('')
    try {
      await createDebt({ personName: personName.trim(), personEmail: personEmail.trim(), amountCents, description: description.trim(), month })
      await onCreated()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The debt could not be saved.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="management-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section className="management-dialog owed-dialog" role="dialog" aria-modal="true" aria-labelledby="debt-form-title">
        <div className="dialog-heading"><div><p className="dialog-eyebrow">MONEY OWED</p><h2 id="debt-form-title">Capture a debt</h2></div><button type="button" className="dialog-close" aria-label="Close" onClick={onClose}><X size={18} /></button></div>
        <form className="management-form" onSubmit={submit}>
          <label>Person name<input value={personName} onChange={(event) => setPersonName(event.target.value)} required /></label>
          <label>Email <small>(for invoice)</small><input type="email" value={personEmail} onChange={(event) => setPersonEmail(event.target.value)} placeholder="name@example.com" /></label>
          <label>Amount (ZAR)<input inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="300.00" required /></label>
          <label>Debt month<input type="month" value={month} onChange={(event) => setMonth(event.target.value)} required /></label>
          <label className="form-wide">Description<textarea value={description} onChange={(event) => setDescription(event.target.value)} rows={3} required /></label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="dialog-actions"><button type="button" className="management-secondary-button" onClick={onClose}>Cancel</button><button type="submit" className="management-primary-button" disabled={busy}>{busy ? 'Saving...' : 'Add debt'}</button></div>
        </form>
      </section>
    </div>
  )
}

function PaymentDialog({ debt, onClose, onCreated }: { debt: DebtRecord; onClose: () => void; onCreated: () => Promise<void> }) {
  const [amount, setAmount] = useState('')
  const [paidAt, setPaidAt] = useState(format(new Date(), 'yyyy-MM-dd'))
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const outstandingCents = debtOutstandingCents(debt)

  async function submit(event: FormEvent) {
    event.preventDefault()
    const amountCents = parseAmountCents(amount)
    if (amountCents === null || amountCents <= 0 || amountCents > outstandingCents) {
      setError(`Enter an amount between ${money(1)} and ${money(outstandingCents)}.`)
      return
    }
    setBusy(true)
    setError('')
    try {
      await createDebtPayment({
        debtId: debt.id,
        amountCents,
        paidAt: new Date(`${paidAt}T12:00:00`).toISOString(),
        note: note.trim(),
      })
      if (amountCents === outstandingCents) await setDebtPaid(debt.id, true)
      await onCreated()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The payment could not be saved.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="management-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section className="management-dialog owed-dialog" role="dialog" aria-modal="true" aria-labelledby="payment-form-title">
        <div className="dialog-heading"><div><p className="dialog-eyebrow">PAYMENT RECEIVED</p><h2 id="payment-form-title">Record a payment</h2></div><button type="button" className="dialog-close" aria-label="Close" onClick={onClose}><X size={18} /></button></div>
        <div className="owed-payment-context">
          <strong>{debt.personName}</strong>
          <span>{debt.description}</span>
          <span>Outstanding: {money(outstandingCents)}</span>
        </div>
        <form className="management-form" onSubmit={submit}>
          <label>Payment amount (ZAR)<input inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="100.00" required /></label>
          <label>Payment date<input type="date" value={paidAt} onChange={(event) => setPaidAt(event.target.value)} required /></label>
          <label className="form-wide">Note <small>(optional)</small><input value={note} onChange={(event) => setNote(event.target.value)} placeholder="Bank transfer, cash, etc." /></label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="dialog-actions"><button type="button" className="management-secondary-button" onClick={onClose}>Cancel</button><button type="submit" className="management-primary-button" disabled={busy}>{busy ? 'Saving...' : 'Record payment'}</button></div>
        </form>
      </section>
    </div>
  )
}
