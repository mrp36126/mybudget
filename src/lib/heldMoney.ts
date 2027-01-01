import { supabase } from './supabase'

export interface HeldMoneyAccount {
  id: string
  name: string
  accountName: string
  initialCents: number
  monthlyPaymentCents: number
  statementRecipientName: string
  statementRecipientEmail: string
  nextPaymentDate: string | null
  createdAt: string
  payments: HeldMoneyPayment[]
}

export interface HeldMoneyPayment {
  id: string
  accountId: string
  amountCents: number
  paidAt: string
  reference: string
  createdAt: string
}

export async function loadHeldMoneyAccounts(): Promise<HeldMoneyAccount[]> {
  if (!supabase) throw new Error('Supabase is not configured.')
  const { data: accountRows, error: accountError } = await supabase
    .from('held_money_accounts')
    .select('id,name,account_name,initial_cents,monthly_payment_cents,statement_recipient_name,statement_recipient_email,next_payment_date,created_at')
    .order('created_at', { ascending: false })
  if (accountError) throw accountError
  const { data: paymentRows, error: paymentError } = await supabase
    .from('held_money_payments')
    .select('id,account_id,amount_cents,paid_at,reference,created_at')
    .order('paid_at', { ascending: false })
  if (paymentError) throw paymentError

  const paymentsByAccount = new Map<string, HeldMoneyPayment[]>()
  for (const row of paymentRows ?? []) {
    const payment: HeldMoneyPayment = {
      id: row.id,
      accountId: row.account_id,
      amountCents: row.amount_cents,
      paidAt: row.paid_at,
      reference: row.reference,
      createdAt: row.created_at,
    }
    paymentsByAccount.set(row.account_id, [...(paymentsByAccount.get(row.account_id) ?? []), payment])
  }

  return (accountRows ?? []).map((row) => ({
    id: row.id,
    name: row.name,
    accountName: row.account_name,
    initialCents: row.initial_cents,
    monthlyPaymentCents: row.monthly_payment_cents,
    statementRecipientName: row.statement_recipient_name,
    statementRecipientEmail: row.statement_recipient_email,
    nextPaymentDate: row.next_payment_date,
    createdAt: row.created_at,
    payments: paymentsByAccount.get(row.id) ?? [],
  }))
}

async function currentUserId() {
  if (!supabase) throw new Error('Supabase is not configured.')
  const { data } = await supabase.auth.getSession()
  const userId = data.session?.user.id
  if (!userId) throw new Error('Your session has expired. Sign in again.')
  return userId
}

export async function createHeldMoneyAccount(input: {
  name: string
  accountName: string
  initialCents: number
  monthlyPaymentCents: number
  statementRecipientName: string
  statementRecipientEmail: string
  nextPaymentDate: string | null
}) {
  if (!supabase) throw new Error('Supabase is not configured.')
  const { error } = await supabase.from('held_money_accounts').insert({
    user_id: await currentUserId(),
    name: input.name,
    account_name: input.accountName,
    initial_cents: input.initialCents,
    monthly_payment_cents: input.monthlyPaymentCents,
    statement_recipient_name: input.statementRecipientName,
    statement_recipient_email: input.statementRecipientEmail,
    next_payment_date: input.nextPaymentDate,
  })
  if (error) throw error
}

export async function createHeldMoneyPayment(input: {
  accountId: string
  amountCents: number
  paidAt: string
  reference: string
}) {
  if (!supabase) throw new Error('Supabase is not configured.')
  const { error } = await supabase.from('held_money_payments').insert({
    account_id: input.accountId,
    user_id: await currentUserId(),
    amount_cents: input.amountCents,
    paid_at: input.paidAt,
    reference: input.reference,
  })
  if (error) throw error
}

export async function deleteHeldMoneyAccount(accountId: string) {
  if (!supabase) throw new Error('Supabase is not configured.')
  const { error } = await supabase.from('held_money_accounts').delete().eq('id', accountId)
  if (error) throw error
}
