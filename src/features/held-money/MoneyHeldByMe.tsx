import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { format } from 'date-fns'
import { jsPDF } from 'jspdf'
import { Download, Mail, Plus, Trash2, WalletCards, X } from 'lucide-react'
import { parseAmountCents } from '../../lib/csv'
import {
  createHeldMoneyAccount,
  createHeldMoneyPayment,
  deleteHeldMoneyAccount,
  loadHeldMoneyAccounts,
  type HeldMoneyAccount,
} from '../../lib/heldMoney'
import './MoneyHeldByMe.css'

const money = (cents: number) => `R ${new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(cents / 100)}`
const paidCents = (account: HeldMoneyAccount) => account.payments.reduce((total, payment) => total + payment.amountCents, 0)
const balanceCents = (account: HeldMoneyAccount) => Math.max(account.initialCents - paidCents(account), 0)

export function MoneyHeldByMe() {
  const [accounts, setAccounts] = useState<HeldMoneyAccount[]>([])
  const [accountOpen, setAccountOpen] = useState(false)
  const [paymentAccount, setPaymentAccount] = useState<HeldMoneyAccount | null>(null)
  const [statementAccount, setStatementAccount] = useState<HeldMoneyAccount | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  async function reload() {
    setAccounts(await loadHeldMoneyAccounts())
  }

  useEffect(() => {
    let active = true
    void loadHeldMoneyAccounts()
      .then((data) => { if (active) setAccounts(data) })
      .catch((cause) => { if (active) setError(cause instanceof Error ? cause.message : 'Held money could not be loaded.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  const heldTotal = useMemo(() => accounts.reduce((total, account) => total + balanceCents(account), 0), [accounts])

  async function remove(account: HeldMoneyAccount) {
    if (!window.confirm(`Delete "${account.name}" and all of its payment history?`)) return
    setError('')
    try {
      await deleteHeldMoneyAccount(account.id)
      await reload()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The held-money account could not be deleted.')
    }
  }

  function downloadStatement(account: HeldMoneyAccount) {
    const pdf = new jsPDF()
    const balance = balanceCents(account)
    const pageWidth = pdf.internal.pageSize.getWidth()
    const margin = 14
    const contentWidth = pageWidth - margin * 2
    const statementDate = format(new Date(), 'dd MMMM yyyy')
    const dark = [25, 52, 65] as const
    const green = [22, 139, 115] as const
    const paleGreen = [234, 245, 241] as const
    const paleGray = [247, 249, 248] as const
    const border = [220, 229, 226] as const
    const muted = [104, 122, 117] as const

    pdf.setProperties({
      title: `Money held statement - ${account.name}`,
      subject: 'Held-money account statement',
      author: 'MyBudget',
    })

    pdf.setFillColor(...dark)
    pdf.rect(0, 0, pageWidth, 48, 'F')
    pdf.setFillColor(...green)
    pdf.rect(0, 0, 5, 48, 'F')
    pdf.setTextColor(255, 255, 255)
    pdf.setFont('helvetica', 'bold')
    pdf.setFontSize(11)
    pdf.text('MYBUDGET', margin, 16)
    pdf.setFontSize(20)
    pdf.text('Money held statement', margin, 29)
    pdf.setFont('helvetica', 'normal')
    pdf.setFontSize(9)
    pdf.text(statementDate, pageWidth - margin, 29, { align: 'right' })

    pdf.setTextColor(...dark)
    pdf.setFont('helvetica', 'bold')
    pdf.setFontSize(15)
    pdf.text(account.name, margin, 61)
    pdf.setFont('helvetica', 'normal')
    pdf.setFontSize(9)
    pdf.setTextColor(...muted)
    pdf.text(`Payable account: ${account.accountName}`, margin, 68)

    pdf.setDrawColor(...border)
    pdf.setFillColor(255, 255, 255)
    pdf.roundedRect(margin, 76, contentWidth, 19, 2, 2, 'FD')
    pdf.setFontSize(8)
    pdf.text('ACCOUNT HOLDER', margin + 5, 83)
    pdf.text('STATEMENT DATE', margin + 72, 83)
    pdf.text('STATUS', margin + 139, 83)
    pdf.setFont('helvetica', 'bold')
    pdf.setFontSize(9)
    pdf.setTextColor(...dark)
    pdf.text('MyBudget account', margin + 5, 89)
    pdf.text(statementDate, margin + 72, 89)
    pdf.setTextColor(...green)
    pdf.text(balance > 0 ? 'ACTIVE' : 'FULLY PAID', margin + 139, 89)

    const cardWidth = (contentWidth - 8) / 3
    const summaryCards = [
      { label: 'INITIAL AMOUNT', value: money(account.initialCents), x: margin },
      { label: 'PAYMENTS MADE', value: money(paidCents(account)), x: margin + cardWidth + 4 },
      { label: 'BALANCE HELD', value: money(balance), x: margin + (cardWidth + 4) * 2 },
    ]
    summaryCards.forEach((card, index) => {
      const fill = index === 2 ? paleGreen : paleGray
      const text = index === 2 ? green : dark
      pdf.setFillColor(fill[0], fill[1], fill[2])
      pdf.setDrawColor(...border)
      pdf.roundedRect(card.x, 102, cardWidth, 25, 2, 2, 'FD')
      pdf.setTextColor(...muted)
      pdf.setFont('helvetica', 'bold')
      pdf.setFontSize(7)
      pdf.text(card.label, card.x + 5, 110)
      pdf.setTextColor(text[0], text[1], text[2])
      pdf.setFontSize(12)
      pdf.text(card.value, card.x + 5, 119)
    })

    pdf.setTextColor(...dark)
    pdf.setFont('helvetica', 'bold')
    pdf.setFontSize(11)
    pdf.text('PAYMENT HISTORY', margin, 140)
    pdf.setFont('helvetica', 'normal')
    pdf.setFontSize(8)
    pdf.setTextColor(...muted)
    pdf.text('Transactions deducted from the amount held', margin, 146)

    let y = 153
    const tableLeft = margin
    const dateWidth = 34
    const amountWidth = 38
    const referenceLeft = tableLeft + dateWidth
    const amountLeft = pageWidth - margin - amountWidth
    const tableBottom = 276

    function drawTableHeader(rowY: number) {
      pdf.setFillColor(...dark)
      pdf.rect(tableLeft, rowY, contentWidth, 9, 'F')
      pdf.setTextColor(255, 255, 255)
      pdf.setFont('helvetica', 'bold')
      pdf.setFontSize(8)
      pdf.text('DATE', tableLeft + 4, rowY + 6)
      pdf.text('REFERENCE', referenceLeft + 4, rowY + 6)
      pdf.text('AMOUNT', amountLeft + amountWidth - 4, rowY + 6, { align: 'right' })
    }

    drawTableHeader(y)
    y += 9
    const payments = [...account.payments].sort((left, right) => left.paidAt.localeCompare(right.paidAt))
    if (!payments.length) {
      pdf.setFillColor(...paleGray)
      pdf.rect(tableLeft, y, contentWidth, 16, 'F')
      pdf.setTextColor(...muted)
      pdf.setFont('helvetica', 'normal')
      pdf.setFontSize(9)
      pdf.text('No payments recorded.', tableLeft + 4, y + 10)
    } else {
      payments.forEach((payment, index) => {
        const reference = payment.reference || 'Monthly payment'
        const referenceLines = pdf.splitTextToSize(reference, amountLeft - referenceLeft - 8)
        const rowHeight = Math.max(11, referenceLines.length * 4 + 6)
        if (y + rowHeight > tableBottom) {
          pdf.addPage()
          y = 18
          pdf.setFillColor(...dark)
          pdf.rect(0, 0, pageWidth, 10, 'F')
          pdf.setTextColor(255, 255, 255)
          pdf.setFont('helvetica', 'bold')
          pdf.setFontSize(8)
          pdf.text('MYBUDGET - MONEY HELD STATEMENT', margin, 7)
          y = 24
          drawTableHeader(y)
          y += 9
        }
        pdf.setFillColor(index % 2 === 0 ? 255 : 247, index % 2 === 0 ? 255 : 249, index % 2 === 0 ? 255 : 248)
        pdf.rect(tableLeft, y, contentWidth, rowHeight, 'F')
        pdf.setDrawColor(...border)
        pdf.line(tableLeft, y + rowHeight, tableLeft + contentWidth, y + rowHeight)
        pdf.setTextColor(...dark)
        pdf.setFont('helvetica', 'normal')
        pdf.setFontSize(8)
        pdf.text(format(new Date(payment.paidAt), 'dd MMM yyyy'), tableLeft + 4, y + 7)
        pdf.text(referenceLines, referenceLeft + 4, y + 7)
        pdf.setFont('helvetica', 'bold')
        pdf.text(`- ${money(payment.amountCents)}`, amountLeft + amountWidth - 4, y + 7, { align: 'right' })
        y += rowHeight
      })
    }

    const pageCount = pdf.getNumberOfPages()
    for (let page = 1; page <= pageCount; page += 1) {
      pdf.setPage(page)
      pdf.setDrawColor(...border)
      pdf.line(margin, 286, pageWidth - margin, 286)
      pdf.setTextColor(...muted)
      pdf.setFont('helvetica', 'normal')
      pdf.setFontSize(7)
      pdf.text('MyBudget - Money held by me', margin, 292)
      pdf.text(`Page ${page} of ${pageCount}`, pageWidth - margin, 292, { align: 'right' })
    }
    pdf.save(`held-money-statement-${account.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.pdf`)
  }

  function emailStatement(account: HeldMoneyAccount) {
    if (!account.statementRecipientEmail.trim()) {
      setError('Capture a statement recipient email address on the held-money account.')
      return
    }
    downloadStatement(account)
    const subject = `Money held statement - ${account.name}`
    const body = `Hello ${account.statementRecipientName || 'there'},\n\nPlease find attached the statement for ${account.name}. The PDF statement has just been downloaded and can be attached to this email.\n\nCurrent balance: ${money(balanceCents(account))}\n\nRegards`
    window.location.href = `mailto:${encodeURIComponent(account.statementRecipientEmail)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
  }

  return (
    <section className="held-money-page" aria-labelledby="held-money-heading">
      <div className="management-heading">
        <div><h2 id="held-money-heading">Money held by me</h2><p>Record money you hold and the monthly payments made from it.</p></div>
        <button className="management-primary-button add-entry-button" type="button" onClick={() => setAccountOpen(true)}><Plus size={16} />Add held money</button>
      </div>
      {error && <p className="held-money-error" role="alert">{error}</p>}
      {loading ? <div className="management-empty">Loading held money...</div> : accounts.length === 0 ? (
        <div className="held-money-empty"><span><WalletCards size={28} /></span><h3>No held money recorded</h3><p>Enter the amount you received and the account that receives monthly payments.</p><button type="button" onClick={() => setAccountOpen(true)}>Add held money</button></div>
      ) : <>
        <div className="held-money-summary"><span>Total held across accounts</span><strong>{money(heldTotal)}</strong></div>
        <div className="held-money-grid">
          {accounts.map((account) => (
            <article className="held-money-card" key={account.id}>
              <div className="held-money-card-heading">
                <div><span className="held-money-icon"><WalletCards size={19} /></span><div><h3>{account.name}</h3><p>{account.accountName}</p></div></div>
                <button className="icon-button held-money-delete" type="button" aria-label={`Delete ${account.name}`} onClick={() => void remove(account)}><Trash2 size={17} /></button>
              </div>
              <div className="held-money-balance"><small>Balance held</small><strong>{money(balanceCents(account))}</strong></div>
              <div className="held-money-meta"><span><small>Received</small><strong>{money(account.initialCents)}</strong></span><span><small>Monthly payment</small><strong>{money(account.monthlyPaymentCents)}</strong></span><span><small>Next payment</small><strong>{account.nextPaymentDate ? format(new Date(`${account.nextPaymentDate}T00:00:00`), 'dd MMM yyyy') : 'Not set'}</strong></span></div>
              <div className="held-money-actions">
                <button type="button" onClick={() => setPaymentAccount(account)}>Record payment</button>
                <button type="button" onClick={() => downloadStatement(account)}><Download size={15} />PDF</button>
                <button type="button" onClick={() => setStatementAccount(account)}><Mail size={15} />Email</button>
              </div>
              <div className="held-money-history"><h4>Payment history</h4>{account.payments.length === 0 ? <p>No payments recorded.</p> : [...account.payments].sort((left, right) => right.paidAt.localeCompare(left.paidAt)).map((payment) => <div key={payment.id}><span><strong>{format(new Date(payment.paidAt), 'dd MMM yyyy')}</strong><small>{payment.reference || 'Monthly payment'}</small></span><strong>- {money(payment.amountCents)}</strong></div>)}</div>
            </article>
          ))}
        </div>
      </>}
      {accountOpen && <AccountDialog onClose={() => setAccountOpen(false)} onCreated={async () => { setAccountOpen(false); await reload() }} />}
      {paymentAccount && <PaymentDialog account={paymentAccount} onClose={() => setPaymentAccount(null)} onAdded={async () => { setPaymentAccount(null); await reload() }} />}
      {statementAccount && <StatementDialog account={statementAccount} onClose={() => setStatementAccount(null)} onSend={() => { const account = statementAccount; setStatementAccount(null); emailStatement(account) }} />}
    </section>
  )
}

function AccountDialog({ onClose, onCreated }: { onClose: () => void; onCreated: () => Promise<void> }) {
  const [name, setName] = useState('')
  const [accountName, setAccountName] = useState('')
  const [initialAmount, setInitialAmount] = useState('')
  const [monthlyAmount, setMonthlyAmount] = useState('')
  const [recipientName, setRecipientName] = useState('')
  const [recipientEmail, setRecipientEmail] = useState('')
  const [nextPaymentDate, setNextPaymentDate] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    const initialCents = parseAmountCents(initialAmount)
    const monthlyPaymentCents = parseAmountCents(monthlyAmount)
    if (!name.trim() || !accountName.trim() || initialCents === null || monthlyPaymentCents === null) {
      setError('Enter a name, payable account, initial amount, and monthly payment amount.')
      return
    }
    setBusy(true)
    setError('')
    try {
      await createHeldMoneyAccount({
        name: name.trim(),
        accountName: accountName.trim(),
        initialCents,
        monthlyPaymentCents,
        statementRecipientName: recipientName.trim(),
        statementRecipientEmail: recipientEmail.trim(),
        nextPaymentDate: nextPaymentDate || null,
      })
      await onCreated()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Held money could not be saved.')
    } finally {
      setBusy(false)
    }
  }

  return <Dialog title="Add held money" eyebrow="NEW HELD-MONEY ACCOUNT" onClose={onClose}>
    <form className="held-money-form" onSubmit={submit}>
      <label>Money description<input value={name} onChange={(event) => setName(event.target.value)} placeholder="Son's education funds" required /></label>
      <label>Account to pay<input value={accountName} onChange={(event) => setAccountName(event.target.value)} placeholder="Education fees" required /></label>
      <div className="held-money-form-grid"><label>Amount held<input value={initialAmount} onChange={(event) => setInitialAmount(event.target.value)} placeholder="50000.00" inputMode="decimal" required /></label><label>Monthly payment<input value={monthlyAmount} onChange={(event) => setMonthlyAmount(event.target.value)} placeholder="1000.00" inputMode="decimal" required /></label></div>
      <label>Next payment date <small>(optional)</small><input type="date" value={nextPaymentDate} onChange={(event) => setNextPaymentDate(event.target.value)} /></label>
      <div className="held-money-form-grid"><label>Statement recipient<input value={recipientName} onChange={(event) => setRecipientName(event.target.value)} placeholder="Recipient name" /></label><label>Recipient email<input type="email" value={recipientEmail} onChange={(event) => setRecipientEmail(event.target.value)} placeholder="name@example.com" /></label></div>
      {error && <p className="held-money-error">{error}</p>}
      <div className="held-money-form-actions"><button type="button" onClick={onClose}>Cancel</button><button type="submit" disabled={busy}>{busy ? 'Saving...' : 'Save held money'}</button></div>
    </form>
  </Dialog>
}

function PaymentDialog({ account, onClose, onAdded }: { account: HeldMoneyAccount; onClose: () => void; onAdded: () => Promise<void> }) {
  const [amount, setAmount] = useState((account.monthlyPaymentCents / 100).toFixed(2))
  const [date, setDate] = useState(format(new Date(), 'yyyy-MM-dd'))
  const [reference, setReference] = useState(account.accountName)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(event: FormEvent) {
    event.preventDefault()
    const amountCents = parseAmountCents(amount)
    if (amountCents === null || amountCents > balanceCents(account)) {
      setError('Enter a payment that does not exceed the balance held.')
      return
    }
    setBusy(true)
    setError('')
    try {
      await createHeldMoneyPayment({ accountId: account.id, amountCents, paidAt: new Date(`${date}T12:00:00`).toISOString(), reference: reference.trim() })
      await onAdded()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The payment could not be saved.')
    } finally {
      setBusy(false)
    }
  }
  return <Dialog title={account.name} eyebrow="RECORD PAYMENT" onClose={onClose}><form className="held-money-form" onSubmit={submit}><label>Payment amount<input value={amount} onChange={(event) => setAmount(event.target.value)} inputMode="decimal" required /></label><label>Payment date<input type="date" value={date} onChange={(event) => setDate(event.target.value)} required /></label><label>Reference<input value={reference} onChange={(event) => setReference(event.target.value)} /></label><p className="held-money-available">Balance available: <strong>{money(balanceCents(account))}</strong></p>{error && <p className="held-money-error">{error}</p>}<div className="held-money-form-actions"><button type="button" onClick={onClose}>Cancel</button><button type="submit" disabled={busy}>{busy ? 'Saving...' : 'Record payment'}</button></div></form></Dialog>
}

function StatementDialog({ account, onClose, onSend }: { account: HeldMoneyAccount; onClose: () => void; onSend: () => void }) {
  return <Dialog title="Email PDF statement" eyebrow="STATEMENT" onClose={onClose}><div className="held-money-form"><p>The PDF will be downloaded, then your email app will open addressed to:</p><strong>{account.statementRecipientName || 'Recipient'} &lt;{account.statementRecipientEmail || 'no email captured'}&gt;</strong><p>Attach the downloaded PDF to the email before sending.</p><div className="held-money-form-actions"><button type="button" onClick={onClose}>Cancel</button><button type="button" onClick={onSend} disabled={!account.statementRecipientEmail}>Download &amp; email</button></div></div></Dialog>
}

function Dialog({ title, eyebrow, onClose, children }: { title: string; eyebrow: string; onClose: () => void; children: ReactNode }) {
  return <div className="management-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}><section className="management-dialog held-money-dialog" role="dialog" aria-modal="true"><div className="dialog-heading"><div><p className="dialog-eyebrow">{eyebrow}</p><h2>{title}</h2></div><button className="dialog-close" type="button" aria-label="Close" onClick={onClose}><X size={18} /></button></div>{children}</section></div>
}
