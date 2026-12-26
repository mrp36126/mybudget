import { useEffect, useState, type FormEvent } from 'react'
import { format, parse } from 'date-fns'
import { Mail, Plus, Trash2, X } from 'lucide-react'
import { parseAmountCents } from '../../lib/csv'
import { createDebt, deleteDebt, loadDebts, setDebtPaid, type DebtRecord } from '../../lib/debts'
import './MoneyOwed.css'

const money = (cents: number) => `R ${new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(cents / 100)}`

export function MoneyOwed() {
  const [debts, setDebts] = useState<DebtRecord[]>([])
  const [formOpen, setFormOpen] = useState(false)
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
  const unpaidCents = debts.filter((debt) => !debt.paid).reduce((total, debt) => total + debt.amountCents, 0)
  const paidCents = debts.filter((debt) => debt.paid).reduce((total, debt) => total + debt.amountCents, 0)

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

  function sendInvoice(debt: DebtRecord) {
    if (!debt.personEmail.trim()) {
      setError(`Add an email address for ${debt.personName} before sending an invoice.`)
      return
    }
    const matchingDebts = debts.filter((item) =>
      !item.paid
      && item.personName.trim().toLowerCase() === debt.personName.trim().toLowerCase()
      && item.personEmail.trim().toLowerCase()
      === debt.personEmail.trim().toLowerCase()
    )
    const invoiceItems = matchingDebts.length ? matchingDebts : [debt]
    const totalCents = invoiceItems.reduce((total, item) => total + item.amountCents, 0)
    const invoiceNumber = `MB-${format(new Date(), 'yyyyMMdd')}-${debt.id.replace(/-/g, '').slice(0, 6).toUpperCase()}`
    const subject = `Invoice ${invoiceNumber} - ${money(totalCents)}`
    const itemLines = invoiceItems.map((item) => {
      const monthLabel = format(parse(item.month, 'yyyy-MM', new Date()), 'MMMM yyyy')
      return `${item.description} | ${monthLabel} | ${money(item.amountCents)}`
    })
    const body = [
      'INVOICE',
      `Invoice number: ${invoiceNumber}`,
      `Issued: ${format(new Date(), 'dd MMMM yyyy')}`,
      '',
      `BILL TO`,
      debt.personName,
      debt.personEmail,
      '',
      'ITEM                         PERIOD             AMOUNT',
      '------------------------------------------------------------',
      ...itemLines,
      '------------------------------------------------------------',
      `TOTAL AMOUNT DUE:           ${money(totalCents)}`,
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
              <strong className="owed-amount">{money(debt.amountCents)}</strong>
              <div className="owed-actions">
                <button type="button" onClick={() => sendInvoice(debt)} title="Send email invoice"><Mail size={16} /><span>Send invoice</span></button>
                <button type="button" className="owed-delete" onClick={() => void remove(debt)} title="Delete debt" aria-label={`Delete debt from ${debt.personName}`}><Trash2 size={15} /></button>
              </div>
            </article>
          ))}
        </div>
      )}

      {formOpen && <DebtDialog onClose={() => setFormOpen(false)} onCreated={async () => { setFormOpen(false); await reload() }} />}
    </section>
  )
}

function debtOnly(debts: DebtRecord[]) {
  return debts.filter((debt) => !debt.paid)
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
