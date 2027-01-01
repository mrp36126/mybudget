import { useEffect, useState, type FormEvent } from 'react'
import { format } from 'date-fns'
import { CreditCard, Mail, PiggyBank, Plus, Trash2, UserPlus, Users, X } from 'lucide-react'
import {
  addSavingsContribution,
  addSavingsGoalMember,
  addSavingsGoalPayment,
  createSavingsGoal,
  deleteSavingsContribution,
  deleteSavingsGoal,
  deleteSavingsGoalPayment,
  listApprovedUsers,
  loadSavingsGoals,
  type ApprovedUser,
  type SavingsContribution,
  type SavingsGoal,
  type SavingsMember,
  type SavingsGoalPayment,
} from '../../lib/savings'
import { getSession } from '../../lib/auth'
import { parseAmountCents } from '../../lib/csv'
import './Savings.css'

const money = (cents: number) => `R ${(cents / 100).toLocaleString('en-ZA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

export function Savings() {
  const [goals, setGoals] = useState<SavingsGoal[]>([])
  const [members, setMembers] = useState<SavingsMember[]>([])
  const [contributions, setContributions] = useState<SavingsContribution[]>([])
  const [goalPayments, setGoalPayments] = useState<SavingsGoalPayment[]>([])
  const [approvedUsers, setApprovedUsers] = useState<ApprovedUser[]>([])
  const [currentUserId, setCurrentUserId] = useState<string | null>(null)
  const [goalOpen, setGoalOpen] = useState(false)
  const [contributionGoalId, setContributionGoalId] = useState<string | null>(null)
  const [paymentGoalId, setPaymentGoalId] = useState<string | null>(null)
  const [emailGoalId, setEmailGoalId] = useState<string | null>(null)
  const [memberGoalId, setMemberGoalId] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)

  async function reload() {
    const data = await loadSavingsGoals()
    setGoals(data.goals)
    setMembers(data.members)
    setContributions(data.contributions)
    setGoalPayments(data.payments)
  }

  useEffect(() => {
    let active = true
    void Promise.all([loadSavingsGoals(), listApprovedUsers(), getSession()])
      .then(([data, users, session]) => {
        if (!active) return
        setGoals(data.goals)
        setMembers(data.members)
        setContributions(data.contributions)
        setGoalPayments(data.payments)
        setApprovedUsers(users)
        setCurrentUserId(session?.user.id ?? null)
      })
      .catch((cause) => { if (active) setError(cause instanceof Error ? cause.message : 'Savings could not be loaded.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  return (
    <section className="savings-page" aria-labelledby="savings-heading">
      <div className="management-heading">
        <div><h2 id="savings-heading">Savings goals</h2><p>Create shared goals and record every contribution.</p></div>
        <button className="management-primary-button add-entry-button" type="button" onClick={() => setGoalOpen(true)}><Plus size={16} />New savings goal</button>
      </div>
      {error && <p className="savings-error">{error}</p>}
      {loading ? <div className="management-empty">Loading savings goals...</div> : goals.length === 0 ? (
        <div className="savings-empty"><span><PiggyBank size={28} /></span><h3>No savings goals yet</h3><p>Create a goal, invite approved users, and record monthly contributions.</p><button type="button" onClick={() => setGoalOpen(true)}>Create your first goal</button></div>
      ) : (
        <div className="savings-grid">
          {goals.map((goal) => {
            const goalContributions = contributions.filter((item) => item.goalId === goal.id)
            const savedCents = goal.initialSavedCents + goalContributions.reduce((total, item) => total + item.amountCents, 0)
            const goalPaymentsForCard = goalPayments.filter((item) => item.goalId === goal.id)
            const paidCents = goalPaymentsForCard.reduce((total, item) => total + item.amountCents, 0)
            const percentage = goal.targetCents ? Math.min(savedCents / goal.targetCents * 100, 100) : 0
            const goalMembers = members.filter((item) => item.goalId === goal.id)
            return (
              <article className="savings-card" key={goal.id}>
                <div className="savings-card-heading"><div><span className="savings-icon"><PiggyBank size={19} /></span><div><h3>{goal.name}</h3>{goal.targetDate && <p>Target {format(new Date(`${goal.targetDate}T00:00:00`), 'dd MMM yyyy')}</p>}</div></div><div className="savings-card-actions"><button type="button" className="icon-button" aria-label={`Email savings update for ${goal.name}`} onClick={() => setEmailGoalId(goal.id)}><Mail size={18} /></button><button type="button" className="icon-button add-entry-icon-button" aria-label={`Add contribution to ${goal.name}`} onClick={() => setContributionGoalId(goal.id)}><Plus size={18} /></button><button type="button" className="icon-button" aria-label={`Record payment for ${goal.name}`} onClick={() => setPaymentGoalId(goal.id)}><CreditCard size={18} /></button>{goal.ownerId === currentUserId && <button type="button" className="icon-button" disabled={busy} aria-label={`Add member to ${goal.name}`} title="Add member" onClick={() => setMemberGoalId(goal.id)}><UserPlus size={18} /></button>}{goal.ownerId === currentUserId && <button type="button" className="icon-button savings-delete-button" disabled={busy} aria-label={`Delete savings goal ${goal.name}`} title="Delete savings goal" onClick={() => void removeGoal(goal.id, goal.name)}><Trash2 size={18} /></button>}</div></div>
                <div className="savings-total"><strong>{money(savedCents)}</strong><span>of {money(goal.targetCents)}</span></div>
                <div className="savings-progress"><span style={{ width: `${percentage}%` }} /></div>
                <div className="savings-card-meta"><span>{percentage.toFixed(0)}% saved</span><span><Users size={14} />{goalMembers.length} member{goalMembers.length === 1 ? '' : 's'}</span></div>
                <div className="savings-accounting">
                  <span><small>Already saved</small><strong>{money(goal.initialSavedCents)}</strong></span>
                  <span><small>Paid for trip</small><strong>{money(paidCents)}</strong></span>
                  <span><small>Available balance</small><strong>{money(Math.max(savedCents - paidCents, 0))}</strong></span>
                </div>
                {goalPaymentsForCard.length > 0 && <div className="savings-payment-list">{goalPaymentsForCard.map((payment) => <div key={payment.id}><span><strong>{payment.description}</strong><small>{format(new Date(`${payment.date}T00:00:00`), 'dd MMM yyyy')}</small></span><strong>- {money(payment.amountCents)}</strong><button type="button" disabled={busy} aria-label={`Delete ${payment.description} payment`} onClick={() => void removeGoalPayment(payment.id)}><Trash2 size={15} /></button></div>)}</div>}
                <div className="contribution-list">
                  {goalContributions.length === 0 ? <p className="contribution-empty">No contributions recorded.</p> : [...goalContributions].sort((a, b) => b.date.localeCompare(a.date)).map((contribution) => (
                    <div className="contribution-row" key={contribution.id}>
                      <span><strong>{contribution.displayName}</strong><small>{format(new Date(`${contribution.date}T00:00:00`), 'dd MMM yyyy')}{contribution.notes ? ` · ${contribution.notes}` : ''}</small></span>
                      <strong>{money(contribution.amountCents)}</strong>
                      <button type="button" disabled={busy} aria-label={`Delete contribution by ${contribution.displayName}`} title="Delete contribution" onClick={() => void removeContribution(contribution.id)}><Trash2 size={15} /></button>
                    </div>
                  ))}
                </div>
              </article>
            )
          })}
        </div>
      )}
      {goalOpen && <GoalDialog users={approvedUsers} onClose={() => setGoalOpen(false)} onCreated={async () => { setGoalOpen(false); await reload() }} />}
      {contributionGoalId && <ContributionDialog goal={goals.find((goal) => goal.id === contributionGoalId)!} onClose={() => setContributionGoalId(null)} onAdded={async () => { setContributionGoalId(null); await reload() }} />}
      {paymentGoalId && <GoalPaymentDialog goal={goals.find((goal) => goal.id === paymentGoalId)!} onClose={() => setPaymentGoalId(null)} onAdded={async () => { setPaymentGoalId(null); await reload() }} />}
      {memberGoalId && <AddMemberDialog goal={goals.find((goal) => goal.id === memberGoalId)!} users={approvedUsers} members={members.filter((member) => member.goalId === memberGoalId)} onClose={() => setMemberGoalId(null)} onAdded={async () => { setMemberGoalId(null); await reload() }} />}
      {emailGoalId && <SavingsEmailDialog goal={goals.find((goal) => goal.id === emailGoalId)!} contributions={contributions.filter((item) => item.goalId === emailGoalId)} payments={goalPayments.filter((item) => item.goalId === emailGoalId)} onClose={() => setEmailGoalId(null)} />}
    </section>
  )

  async function removeContribution(contributionId: string) {
    if (!window.confirm('Delete this savings contribution?')) return
    setBusy(true)
    setError('')
    try {
      await deleteSavingsContribution(contributionId)
      await reload()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The contribution could not be deleted.')
    } finally {
      setBusy(false)
    }
  }

  async function removeGoalPayment(paymentId: string) {
    if (!window.confirm('Delete this recorded savings payment?')) return
    setBusy(true)
    setError('')
    try {
      await deleteSavingsGoalPayment(paymentId)
      await reload()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The payment could not be deleted.')
    } finally {
      setBusy(false)
    }
  }

  async function removeGoal(goalId: string, goalName: string) {
    if (!window.confirm(`Delete "${goalName}"? This also deletes all of its contributions.`)) return
    setBusy(true)
    setError('')
    try {
      await deleteSavingsGoal(goalId)
      await reload()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The savings goal could not be deleted.')
    } finally {
      setBusy(false)
    }
  }
}

function AddMemberDialog({
  goal,
  users,
  members,
  onClose,
  onAdded,
}: {
  goal: SavingsGoal
  users: ApprovedUser[]
  members: SavingsMember[]
  onClose: () => void
  onAdded: () => Promise<void>
}) {
  const [userId, setUserId] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const availableUsers = users.filter((user) => !members.some((member) => member.userId === user.id))

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!userId) {
      setError('Select an approved user.')
      return
    }
    setBusy(true)
    setError('')
    try {
      await addSavingsGoalMember(goal.id, userId)
      await onAdded()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The member could not be added.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="management-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section className="management-dialog savings-dialog" role="dialog" aria-modal="true" aria-labelledby="add-savings-member-title">
        <div className="dialog-heading"><div><p className="dialog-eyebrow">ADD SAVINGS MEMBER</p><h2 id="add-savings-member-title">{goal.name}</h2></div><button type="button" className="dialog-close" aria-label="Close" onClick={onClose}><X size={18} /></button></div>
        <form className="savings-form" onSubmit={submit}>
          {availableUsers.length === 0 ? <p>No other approved users are available to add.</p> : <label>Approved user<select value={userId} onChange={(event) => setUserId(event.target.value)} required><option value="">Select a user</option>{availableUsers.map((user) => <option value={user.id} key={user.id}>{user.displayName} ({user.email})</option>)}</select></label>}
          {error && <p className="savings-error" role="alert">{error}</p>}
          <div className="savings-form-actions"><button type="button" onClick={onClose}>Cancel</button><button type="submit" disabled={busy || availableUsers.length === 0}>{busy ? 'Adding...' : 'Add member'}</button></div>
        </form>
      </section>
    </div>
  )
}

function GoalDialog({ users, onClose, onCreated }: { users: ApprovedUser[]; onClose: () => void; onCreated: () => Promise<void> }) {
  const [name, setName] = useState('')
  const [target, setTarget] = useState('')
  const [saved, setSaved] = useState('0')
  const [targetDate, setTargetDate] = useState('')
  const [memberIds, setMemberIds] = useState<string[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    const targetCents = parseAmountCents(target)
    const initialSavedCents = parseAmountCents(saved)
    if (!name.trim() || targetCents === null || initialSavedCents === null) {
      setError('Enter a name, target amount, and saved-to-date amount.')
      return
    }
    setBusy(true)
    setError('')
    try {
      await createSavingsGoal(name.trim(), targetCents, initialSavedCents, targetDate || null, memberIds)
      await onCreated()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The goal could not be created.')
    } finally {
      setBusy(false)
    }
  }

  return <div className="management-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}><section className="management-dialog savings-dialog" role="dialog" aria-modal="true"><div className="dialog-heading"><div><p className="dialog-eyebrow">NEW SAVINGS GOAL</p><h2>What are you saving for?</h2></div><button className="dialog-close" type="button" aria-label="Close" onClick={onClose}><X size={18} /></button></div><form className="savings-form" onSubmit={submit}><label>Goal name<input value={name} onChange={(event) => setName(event.target.value)} placeholder="Holiday" required /></label><label>Target amount<input value={target} onChange={(event) => setTarget(event.target.value)} placeholder="20000.00" inputMode="decimal" required /></label><label>Already saved to date<input value={saved} onChange={(event) => setSaved(event.target.value)} placeholder="0.00" inputMode="decimal" required /></label><label>Target date <small>(optional)</small><input type="date" value={targetDate} onChange={(event) => setTargetDate(event.target.value)} /></label><fieldset><legend>Invite approved users</legend>{users.length === 0 ? <p>No approved users are available yet.</p> : users.map((user) => <label className="savings-member-option" key={user.id}><input type="checkbox" checked={memberIds.includes(user.id)} onChange={(event) => setMemberIds((current) => event.target.checked ? [...current, user.id] : current.filter((id) => id !== user.id))} /><span><strong>{user.displayName}</strong><small>{user.email}</small></span></label>)}</fieldset>{error && <p className="savings-error">{error}</p>}<div className="savings-form-actions"><button type="button" onClick={onClose}>Cancel</button><button type="submit" disabled={busy}>{busy ? 'Creating...' : 'Create goal'}</button></div></form></section></div>
}

function GoalPaymentDialog({ goal, onClose, onAdded }: { goal: SavingsGoal; onClose: () => void; onAdded: () => Promise<void> }) {
  const [amount, setAmount] = useState('')
  const [description, setDescription] = useState('Accommodation')
  const [date, setDate] = useState(format(new Date(), 'yyyy-MM-dd'))
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    const amountCents = parseAmountCents(amount)
    if (amountCents === null || !description.trim()) {
      setError('Enter a payment amount and description.')
      return
    }
    setBusy(true)
    setError('')
    try {
      await addSavingsGoalPayment(goal.id, amountCents, description.trim(), date)
      await onAdded()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The payment could not be saved.')
    } finally {
      setBusy(false)
    }
  }

  return <div className="management-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}><section className="management-dialog savings-dialog" role="dialog" aria-modal="true"><div className="dialog-heading"><div><p className="dialog-eyebrow">RECORD SAVINGS PAYMENT</p><h2>{goal.name}</h2></div><button className="dialog-close" type="button" aria-label="Close" onClick={onClose}><X size={18} /></button></div><form className="savings-form" onSubmit={submit}><label>Amount paid<input value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="1000.00" inputMode="decimal" required /></label><label>What was paid for?<input value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Accommodation deposit" required /></label><label>Payment date<input type="date" value={date} onChange={(event) => setDate(event.target.value)} required /></label>{error && <p className="savings-error">{error}</p>}<div className="savings-form-actions"><button type="button" onClick={onClose}>Cancel</button><button type="submit" disabled={busy}>{busy ? 'Saving...' : 'Record payment'}</button></div></form></section></div>
}

function ContributionDialog({ goal, onClose, onAdded }: { goal: SavingsGoal; onClose: () => void; onAdded: () => Promise<void> }) {
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState(format(new Date(), 'yyyy-MM-dd'))
  const [notes, setNotes] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    const amountCents = parseAmountCents(amount)
    if (amountCents === null) {
      setError('Enter an amount greater than zero.')
      return
    }
    setBusy(true)
    setError('')
    try {
      await addSavingsContribution(goal.id, amountCents, date, notes.trim())
      await onAdded()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The contribution could not be saved.')
    } finally {
      setBusy(false)
    }
  }

  return <div className="management-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}><section className="management-dialog savings-dialog" role="dialog" aria-modal="true"><div className="dialog-heading"><div><p className="dialog-eyebrow">ADD CONTRIBUTION</p><h2>{goal.name}</h2></div><button className="dialog-close" type="button" aria-label="Close" onClick={onClose}><X size={18} /></button></div><form className="savings-form" onSubmit={submit}><label>Amount<input value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="300.00" inputMode="decimal" required /></label><label>Date<input type="date" value={date} onChange={(event) => setDate(event.target.value)} required /></label><label>Notes <small>(optional)</small><input value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Monthly savings" /></label>{error && <p className="savings-error">{error}</p>}<div className="savings-form-actions"><button type="button" onClick={onClose}>Cancel</button><button type="submit" disabled={busy}>{busy ? 'Saving...' : 'Add contribution'}</button></div></form></section></div>
}

function SavingsEmailDialog({
  goal,
  contributions,
  payments,
  onClose,
}: {
  goal: SavingsGoal
  contributions: SavingsContribution[]
  payments: SavingsGoalPayment[]
  onClose: () => void
}) {
  const [recipientName, setRecipientName] = useState('')
  const [recipientEmail, setRecipientEmail] = useState('')
  const [error, setError] = useState('')

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!recipientName.trim() || !recipientEmail.trim()) {
      setError('Enter the recipient name and email address.')
      return
    }

    const monthlyBreakdown = new Map<string, { totalCents: number; contributors: Map<string, number> }>()
    for (const contribution of contributions) {
      const month = contribution.date.slice(0, 7)
      const breakdown = monthlyBreakdown.get(month) ?? {
        totalCents: 0,
        contributors: new Map<string, number>(),
      }
      breakdown.totalCents += contribution.amountCents
      breakdown.contributors.set(
        contribution.displayName,
        (breakdown.contributors.get(contribution.displayName) ?? 0) + contribution.amountCents,
      )
      monthlyBreakdown.set(month, breakdown)
    }

    const sortedMonths = [...monthlyBreakdown.keys()].sort((left, right) => right.localeCompare(left))
    const savedCents = goal.initialSavedCents + contributions.reduce((total, item) => total + item.amountCents, 0)
    const paidCents = payments.reduce((total, item) => total + item.amountCents, 0)
    const monthlyLines = sortedMonths.length
      ? sortedMonths.map((month) => {
        const monthDate = new Date(`${month}-01T00:00:00`)
        const breakdown = monthlyBreakdown.get(month)!
        const contributorLines = [...breakdown.contributors.entries()]
          .sort(([left], [right]) => left.localeCompare(right))
          .map(([name, amountCents]) => `${format(monthDate, 'MMMM yyyy')} - ${name} made a contribution of ${money(amountCents)}`)
        return [
          `${format(monthDate, 'MMMM yyyy')} total: ${money(breakdown.totalCents)}`,
          ...contributorLines,
        ].join('\r\n')
      })
      : ['No contributions recorded']

    const subject = `Savings update: ${goal.name} - ${money(savedCents)} saved`
    const body = [
      'SAVINGS UPDATE',
      '',
      `Hello ${recipientName.trim()},`,
      '',
      `Goal: ${goal.name}`,
      `Target: ${money(goal.targetCents)}`,
      `Already saved: ${money(goal.initialSavedCents)}`,
      `Paid for trip: ${money(paidCents)}`,
      `Available balance: ${money(Math.max(savedCents - paidCents, 0))}`,
      goal.targetDate ? `Target date: ${format(new Date(`${goal.targetDate}T00:00:00`), 'dd MMMM yyyy')}` : '',
      '',
      'MONTHLY CONTRIBUTIONS',
      '--------------------------------',
      ...monthlyLines,
      '--------------------------------',
      `TOTAL SAVED TO DATE: ${money(savedCents)}`,
      `PROGRESS: ${goal.targetCents ? Math.min(savedCents / goal.targetCents * 100, 100).toFixed(0) : 0}%`,
      '',
      'Thank you.',
    ].filter((line, index, lines) => !(line === '' && lines[index - 1] === '')).join('\r\n')

    window.location.href = `mailto:${encodeURIComponent(recipientEmail.trim())}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
  }

  return (
    <div className="management-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section className="management-dialog savings-dialog" role="dialog" aria-modal="true" aria-labelledby="savings-email-title">
        <div className="dialog-heading"><div><p className="dialog-eyebrow">EMAIL SAVINGS UPDATE</p><h2 id="savings-email-title">{goal.name}</h2></div><button type="button" className="dialog-close" aria-label="Close" onClick={onClose}><X size={18} /></button></div>
        <form className="savings-form" onSubmit={submit}>
          <label>Recipient name<input value={recipientName} onChange={(event) => setRecipientName(event.target.value)} required /></label>
          <label>Recipient email<input type="email" value={recipientEmail} onChange={(event) => setRecipientEmail(event.target.value)} required /></label>
          {error && <p className="savings-error" role="alert">{error}</p>}
          <div className="savings-form-actions"><button type="button" onClick={onClose}>Cancel</button><button type="submit">Email update</button></div>
        </form>
      </section>
    </div>
  )
}
