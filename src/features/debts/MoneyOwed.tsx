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
        <button type="button" className="management-primary-button add-entry-button" onClick={() => setFormOpen(true)}><Plus size={16} />Add debt</button>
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
                <button type="button" className="add-entry-button" onClick={() => setPaymentDebt(debt)} title="Record a payment"><Plus size={16} /><span>Record payment</span></button>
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

  function printInvoice() {
    const printWindow = window.open('', '_blank', 'width=900,height=1100')
    if (!printWindow) {
      window.print()
      return
    }
    const escapeHtml = (value: string) => value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;')
    const rows = invoiceItems.map((item) => `
      <tr>
        <td><strong>${escapeHtml(item.description)}</strong></td>
        <td>${escapeHtml(format(parse(item.month, 'yyyy-MM', new Date()), 'MMM yyyy'))}</td>
        <td>${escapeHtml(money(item.amountCents))}</td>
        <td>${escapeHtml(money(debtPaidCents(item)))}</td>
        <td><strong>${escapeHtml(money(debtOutstandingCents(item)))}</strong></td>
      </tr>`).join('')
    const paymentRows = invoiceItems.flatMap((item) => item.payments.map((payment) => `
      <div class="payment-row">
        <span>${escapeHtml(item.description)} · ${escapeHtml(format(new Date(payment.paidAt), 'dd MMM yyyy'))}${payment.note ? ` · ${escapeHtml(payment.note)}` : ''}</span>
        <strong>${escapeHtml(money(payment.amountCents))}</strong>
      </div>`)).join('')

    printWindow.document.write(`<!doctype html>
      <html><head><meta charset="utf-8"><title>Invoice ${escapeHtml(invoiceNumber)}</title>
      <style>
        *{box-sizing:border-box} @page{size:A4;margin:12mm}
        html,body{margin:0;padding:0;background:#fff;color:#334942;font-family:Arial,sans-serif}
        body{padding:8mm}.sheet{max-width:190mm;margin:0 auto}
        .header{display:flex;justify-content:space-between;align-items:flex-start;padding-bottom:8mm;border-bottom:2px solid #168b73}
        .brand{display:flex;gap:12px;align-items:center}.mark{display:grid;width:42px;height:42px;place-items:center;border-radius:10px;background:#168b73;color:#fff;font-weight:700}
        .brand strong{display:block;font-size:17px}.brand small{display:block;margin-top:3px;color:#7b8b86}
        .title{text-align:right}.title h1{margin:0;color:#168b73;font-size:28px;letter-spacing:.08em}.title p{margin:5px 0 0;color:#73827e}
        .meta{display:flex;justify-content:space-between;gap:24px;padding:8mm 0}.meta p{margin:0 0 4px;color:#7b8b86;font-size:9px;font-weight:700;letter-spacing:.06em}.meta strong{display:block;font-size:13px}.meta div:last-child{text-align:right}
        table{width:100%;border-collapse:collapse;border:1px solid #dfe7e5;font-size:10px}th{padding:10px;background:#f3f7f6;color:#687975;text-align:left;font-size:8px;text-transform:uppercase}td{padding:11px;border-top:1px solid #edf1f0;vertical-align:top}th:not(:first-child),td:not(:first-child){text-align:right;white-space:nowrap}
        .history{margin-top:7mm;padding:5mm;border:1px solid #dfe7e5;border-radius:6px;background:#fafcfb}.history h3{margin:0 0 4mm;font-size:12px}.payment-row{display:flex;justify-content:space-between;gap:16px;padding:3mm 0;border-top:1px solid #edf1f0;font-size:10px}.history p{margin:0;color:#7b8b86;font-size:10px}
        .total{display:flex;justify-content:flex-end;gap:24px;align-items:center;margin-top:7mm;padding:5mm;background:#168b73;color:#fff;border-radius:6px}.total strong{font-size:20px}
        footer{margin-top:7mm;padding-top:5mm;border-top:1px solid #dfe7e5;text-align:center;color:#73827e;font-size:10px}footer p{margin:0 0 4px}
        @media print{html,body{width:210mm;height:auto}.sheet{break-inside:auto}tr,.history,.total,footer{break-inside:avoid}}
      </style></head><body><main class="sheet">
        <header class="header"><div class="brand"><span class="mark">MB</span><div><strong>MyBudget</strong><small>Payment statement</small></div></div><div class="title"><h1>INVOICE</h1><p>${escapeHtml(invoiceNumber)}</p></div></header>
        <section class="meta"><div><p>BILL TO</p><strong>${escapeHtml(debt.personName)}</strong><span>${escapeHtml(debt.personEmail)}</span></div><div><p>ISSUE DATE</p><strong>${escapeHtml(format(new Date(), 'dd MMMM yyyy'))}</strong><p>STATUS</p><strong>Payment due</strong></div></section>
        <table><thead><tr><th>Description</th><th>Period</th><th>Initial amount</th><th>Payments</th><th>Outstanding</th></tr></thead><tbody>${rows}</tbody></table>
        <section class="history"><h3>Payment history</h3>${paymentRows || '<p>No payments have been recorded.</p>'}</section>
        <section class="total"><span>Total amount due</span><strong>${escapeHtml(money(totalCents))}</strong></section>
        <footer><p>Please arrange payment at your earliest convenience.</p><strong>Thank you.</strong></footer>
      </main></body></html>`)
    printWindow.document.close()
    printWindow.focus()
    window.setTimeout(() => printWindow.print(), 250)
  }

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
          <button type="button" className="invoice-print-button" onClick={printInvoice}><FileChartColumnIncreasing size={16} />Print / Save PDF</button>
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
