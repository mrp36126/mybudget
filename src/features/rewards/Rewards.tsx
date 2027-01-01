import { useEffect, useState, type FormEvent } from 'react'
import { addMonths, format, parseISO } from 'date-fns'
import { Plus, Trash2, X } from 'lucide-react'
import type { RewardPurchaseRecord } from '../../domain/models'
import { parseAmountCents } from '../../lib/csv'
import { deleteRewardPurchase, loadRewardPurchases, saveRewardPurchase } from '../../lib/storage'
import './Rewards.css'

const categories = ['Groceries', 'Fuel', 'Clicks'] as const
type RewardCategory = typeof categories[number]
const limitCents = 300000

export function Rewards({ selectedMonth, demoMode }: { selectedMonth: Date; demoMode: boolean }) {
  const [purchases, setPurchases] = useState<RewardPurchaseRecord[]>([])
  const [formOpen, setFormOpen] = useState(false)
  const [date, setDate] = useState(format(selectedMonth, 'yyyy-MM-dd'))
  const [category, setCategory] = useState<RewardCategory>('Groceries')
  const [amount, setAmount] = useState('')
  const [notes, setNotes] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    if (demoMode) {
      setPurchases([])
      return
    }
    void loadRewardPurchases().then(setPurchases).catch(() => setPurchases([]))
  }, [demoMode])

  const periodStart = new Date(selectedMonth.getFullYear(), selectedMonth.getMonth(), 16)
  const periodEnd = addMonths(periodStart, 1)
  periodEnd.setDate(15)
  const periodStartKey = format(periodStart, 'yyyy-MM-dd')
  const periodEndKey = format(periodEnd, 'yyyy-MM-dd')
  const periodPurchases = purchases.filter((item) => item.date >= periodStartKey && item.date <= periodEndKey)
  const payoutDate = addMonths(periodEnd, 1)
  payoutDate.setDate(1)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    const amountCents = parseAmountCents(amount)
    if (!amountCents) {
      setError('Enter an amount greater than zero with no more than two decimal places.')
      return
    }
    if (date < periodStartKey || date > periodEndKey) {
      setError(`Capture purchases from ${format(parseISO(periodStartKey), 'dd/MM/yyyy')} to ${format(parseISO(periodEndKey), 'dd/MM/yyyy')}.`)
      return
    }
    try {
      await saveRewardPurchase({
        purchaseId: crypto.randomUUID(),
        date,
        category,
        amountCents,
        notes: notes.trim(),
      })
      setPurchases(await loadRewardPurchases())
      setFormOpen(false)
      setAmount('')
      setNotes('')
    } catch (submissionError) {
      setError(submissionError instanceof Error ? submissionError.message : 'The purchase could not be saved.')
    }
  }

  async function remove(purchaseId: string) {
    await deleteRewardPurchase(purchaseId)
    setPurchases(await loadRewardPurchases())
  }

  return (
    <section className="rewards-page">
      <div className="rewards-heading">
        <div>
          <p className="rewards-period">Rewards period</p>
          <h2>{format(periodStart, 'dd MMMM yyyy')} - {format(periodEnd, 'dd MMMM yyyy')}</h2>
        </div>
        <button type="button" className="management-primary-button add-entry-button" onClick={() => setFormOpen(true)} disabled={demoMode}><Plus size={16} />Add purchase</button>
      </div>

      {demoMode && <p className="read-only-notice">Import or add local reward purchases to begin tracking.</p>}

      <div className="rewards-summary">
        <div><span>Combined spend</span><strong>{formatZar(sumCategory(periodPurchases))}</strong></div>
        <div><span>Estimated reward</span><strong className="rewards-green">{formatZar(getTotalReward(periodPurchases))}</strong></div>
        <div><span>Next payout</span><strong>{format(payoutDate, 'dd MMMM yyyy')}</strong></div>
      </div>

      <div className="rewards-cards">
        {categories.map((item) => {
          const spentCents = periodPurchases.filter((purchase) => purchase.category === item).reduce((total, purchase) => total + purchase.amountCents, 0)
          const eligibleCents = Math.min(spentCents, limitCents)
          const remainingCents = Math.max(limitCents - eligibleCents, 0)
          const rewardCents = Math.round(eligibleCents * 0.30)
          const percent = Math.min((eligibleCents / limitCents) * 100, 100)
          return (
            <article className="reward-card" key={item}>
              <div className="reward-card-heading"><div><span>{item}</span><strong>{formatZar(spentCents)} spent</strong></div><span className="reward-badge">30%</span></div>
              <div className="reward-progress" role="progressbar" aria-valuemin={0} aria-valuemax={limitCents} aria-valuenow={eligibleCents} aria-label={`${item} rewards progress`}>
                <span style={{ width: `${percent}%` }} />
              </div>
              <div className="reward-card-values"><span><small>Available</small><strong>{formatZar(remainingCents)}</strong></span><span><small>Estimated reward</small><strong>{formatZar(rewardCents)}</strong></span></div>
            </article>
          )
        })}
      </div>

      <div className="rewards-list">
        <div className="rewards-list-heading"><h3>Purchases in this period</h3><span>{periodPurchases.length} purchase{periodPurchases.length === 1 ? '' : 's'}</span></div>
        {periodPurchases.length ? periodPurchases.sort((left, right) => right.date.localeCompare(left.date)).map((purchase) => (
          <div className="rewards-purchase" key={purchase.purchaseId}>
            <span>{format(parseISO(purchase.date), 'dd/MM/yyyy')}</span><strong>{purchase.notes || purchase.category}</strong><span>{purchase.category}</span><b>{formatZar(purchase.amountCents)}</b>
            <button type="button" aria-label={`Delete ${purchase.notes || purchase.category} purchase`} onClick={() => void remove(purchase.purchaseId)} disabled={demoMode}><Trash2 size={15} /></button>
          </div>
        )) : <p className="rewards-empty">No purchases captured for this rewards period.</p>}
      </div>

      {formOpen && (
        <div className="management-modal-backdrop">
          <section className="management-dialog" role="dialog" aria-modal="true" aria-labelledby="rewards-form-title">
            <div className="dialog-heading"><div><p className="dialog-eyebrow">REWARDS PURCHASE</p><h2 id="rewards-form-title">Add purchase</h2></div><button className="dialog-close" type="button" aria-label="Close" onClick={() => setFormOpen(false)}><X size={18} /></button></div>
            <form className="management-form" onSubmit={submit}>
              <label>Date<input type="date" min={periodStartKey} max={periodEndKey} value={date} onChange={(event) => setDate(event.target.value)} required /></label>
              <label>Category<select value={category} onChange={(event) => setCategory(event.target.value as RewardCategory)}>{categories.map((item) => <option key={item}>{item}</option>)}</select></label>
              <label>Amount (ZAR)<input inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} required /></label>
              <label className="form-wide">Description / merchant<input value={notes} onChange={(event) => setNotes(event.target.value)} maxLength={120} /></label>
              {error && <p className="form-error" role="alert">{error}</p>}
              <div className="dialog-actions"><button type="button" className="management-secondary-button" onClick={() => setFormOpen(false)}>Cancel</button><button type="submit" className="management-primary-button">Add purchase</button></div>
            </form>
          </section>
        </div>
      )}
    </section>
  )
}

function sumCategory(purchases: RewardPurchaseRecord[]) {
  return purchases.reduce((total, purchase) => total + purchase.amountCents, 0)
}

function getTotalReward(purchases: RewardPurchaseRecord[]) {
  return categories.reduce((total, category) => {
    const spentCents = purchases.filter((purchase) => purchase.category === category).reduce((sum, purchase) => sum + purchase.amountCents, 0)
    return total + Math.round(Math.min(spentCents, limitCents) * 0.30)
  }, 0)
}

function formatZar(amountCents: number) {
  return `R ${new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amountCents / 100)}`
}
