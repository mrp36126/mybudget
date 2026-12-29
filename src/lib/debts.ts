import { supabase } from './supabase'

export interface DebtRecord {
  id: string
  personName: string
  personEmail: string
  amountCents: number
  description: string
  month: string
  paid: boolean
  paidAt: string | null
  createdAt: string
  payments: DebtPaymentRecord[]
}

export interface DebtPaymentRecord {
  id: string
  debtId: string
  amountCents: number
  paidAt: string
  note: string
  createdAt: string
}

export async function loadDebts(): Promise<DebtRecord[]> {
  if (!supabase) throw new Error('Supabase is not configured.')
  const { data: debtRows, error: debtError } = await supabase
    .from('debts')
    .select('id,person_name,person_email,amount_cents,description,month,paid,paid_at,created_at')
    .order('month', { ascending: false })
    .order('created_at', { ascending: false })
  if (debtError) throw debtError
  const debts = debtRows ?? []
  const { data: paymentRows, error: paymentError } = await supabase
    .from('debt_payments')
    .select('id,debt_id,amount_cents,paid_at,note,created_at')
    .order('paid_at', { ascending: false })
  if (paymentError) throw paymentError

  const paymentsByDebt = new Map<string, DebtPaymentRecord[]>()
  for (const row of paymentRows ?? []) {
    const payment = {
      id: row.id,
      debtId: row.debt_id,
      amountCents: row.amount_cents,
      paidAt: row.paid_at,
      note: row.note,
      createdAt: row.created_at,
    }
    paymentsByDebt.set(row.debt_id, [...(paymentsByDebt.get(row.debt_id) ?? []), payment])
  }

  return debts.map((row) => ({
    id: row.id,
    personName: row.person_name,
    personEmail: row.person_email,
    amountCents: row.amount_cents,
    description: row.description,
    month: row.month,
    paid: row.paid,
    paidAt: row.paid_at,
    createdAt: row.created_at,
    payments: paymentsByDebt.get(row.id) ?? [],
  }))
}

export async function createDebt(input: {
  personName: string
  personEmail: string
  amountCents: number
  description: string
  month: string
}) {
  if (!supabase) throw new Error('Supabase is not configured.')
  const { data: session } = await supabase.auth.getSession()
  const userId = session.session?.user.id
  if (!userId) throw new Error('Your session has expired. Sign in again.')
  const { error } = await supabase.from('debts').insert({
    user_id: userId,
    person_name: input.personName,
    person_email: input.personEmail,
    amount_cents: input.amountCents,
    description: input.description,
    month: input.month,
  })
  if (error) throw error
}

export async function setDebtPaid(debtId: string, paid: boolean) {
  if (!supabase) throw new Error('Supabase is not configured.')
  const { error } = await supabase
    .from('debts')
    .update({ paid, paid_at: paid ? new Date().toISOString() : null })
    .eq('id', debtId)
  if (error) throw error
}

export async function createDebtPayment(input: {
  debtId: string
  amountCents: number
  paidAt: string
  note: string
}) {
  if (!supabase) throw new Error('Supabase is not configured.')
  const { data: session } = await supabase.auth.getSession()
  const userId = session.session?.user.id
  if (!userId) throw new Error('Your session has expired. Sign in again.')
  const { error } = await supabase.from('debt_payments').insert({
    debt_id: input.debtId,
    user_id: userId,
    amount_cents: input.amountCents,
    paid_at: input.paidAt,
    note: input.note,
  })
  if (error) throw error
}

export async function deleteDebt(debtId: string) {
  if (!supabase) throw new Error('Supabase is not configured.')
  const { error } = await supabase.from('debts').delete().eq('id', debtId)
  if (error) throw error
}
