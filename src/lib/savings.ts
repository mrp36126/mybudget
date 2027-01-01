import { supabase } from './supabase'

export interface SavingsGoal {
  id: string
  name: string
  targetCents: number
  initialSavedCents: number
  targetDate: string | null
  ownerId: string
  createdAt: string
}

export interface SavingsGoalPayment {
  id: string
  goalId: string
  amountCents: number
  description: string
  date: string
  createdAt: string
}

export interface SavingsMember {
  goalId: string
  userId: string
  displayName: string
  email: string
}

export interface SavingsContribution {
  id: string
  goalId: string
  userId: string
  amountCents: number
  date: string
  notes: string
  displayName: string
}

export interface ApprovedUser {
  id: string
  displayName: string
  email: string
}

export async function listApprovedUsers(): Promise<ApprovedUser[]> {
  if (!supabase) return []
  const { data, error } = await supabase.rpc('list_approved_users')
  if (error) throw error
  return (data ?? []).map((row: { id: string; display_name: string; email: string }) => ({
    id: row.id,
    displayName: row.display_name,
    email: row.email,
  }))
}

export async function loadSavingsGoals(): Promise<{ goals: SavingsGoal[]; members: SavingsMember[]; contributions: SavingsContribution[]; payments: SavingsGoalPayment[] }> {
  if (!supabase) throw new Error('Supabase is not configured.')

  const [goalResult, memberResult, contributionResult, paymentResult, approvedUsers] = await Promise.all([
    supabase.from('savings_goals').select('id,name,target_cents,initial_saved_cents,target_date,owner_id,created_at'),
    supabase.from('savings_goal_members').select('goal_id,user_id'),
    supabase.from('savings_contributions').select('id,goal_id,user_id,amount_cents,date,notes'),
    supabase.from('savings_goal_payments').select('id,goal_id,amount_cents,description,date,created_at'),
    listApprovedUsers(),
  ])
  if (goalResult.error) throw goalResult.error
  if (memberResult.error) throw memberResult.error
  if (contributionResult.error) throw contributionResult.error
  if (paymentResult.error) throw paymentResult.error

  return {
    goals: (goalResult.data ?? []).map((row) => ({
      id: row.id,
      name: row.name,
      targetCents: row.target_cents,
      initialSavedCents: row.initial_saved_cents ?? 0,
      targetDate: row.target_date,
      ownerId: row.owner_id,
      createdAt: row.created_at,
    })),
    members: (memberResult.data ?? []).map((row) => ({
      goalId: row.goal_id,
      userId: row.user_id,
      displayName: approvedUsers.find((user) => user.id === row.user_id)?.displayName || 'Member',
      email: approvedUsers.find((user) => user.id === row.user_id)?.email || '',
    })),
    contributions: (contributionResult.data ?? []).map((row) => ({
      id: row.id,
      goalId: row.goal_id,
      userId: row.user_id,
      amountCents: row.amount_cents,
      date: row.date,
      notes: row.notes,
      displayName: approvedUsers.find((user) => user.id === row.user_id)?.displayName || 'Member',
    })),
    payments: (paymentResult.data ?? []).map((row) => ({
      id: row.id,
      goalId: row.goal_id,
      amountCents: row.amount_cents,
      description: row.description,
      date: row.date,
      createdAt: row.created_at,
    })),
  }
}

export async function createSavingsGoal(name: string, targetCents: number, initialSavedCents: number, targetDate: string | null, memberIds: string[]) {
  if (!supabase) throw new Error('Supabase is not configured.')
  const { data: session } = await supabase.auth.getSession()
  const ownerId = session.session?.user.id
  if (!ownerId) throw new Error('Your session has expired. Sign in again.')

  const { data: goal, error } = await supabase
    .from('savings_goals')
    .insert({ name, target_cents: targetCents, initial_saved_cents: initialSavedCents, target_date: targetDate, owner_id: ownerId })
    .select('id')
    .single()
  if (error) throw error

  const uniqueMemberIds = [...new Set([ownerId, ...memberIds])]
  const { error: memberError } = await supabase
    .from('savings_goal_members')
    .insert(uniqueMemberIds.map((userId) => ({ goal_id: goal.id, user_id: userId, added_by: ownerId })))
  if (memberError) throw memberError
}

export async function addSavingsContribution(goalId: string, amountCents: number, date: string, notes: string) {
  if (!supabase) throw new Error('Supabase is not configured.')
  const { data: session } = await supabase.auth.getSession()
  const userId = session.session?.user.id
  if (!userId) throw new Error('Your session has expired. Sign in again.')
  const { error } = await supabase
    .from('savings_contributions')
    .insert({ goal_id: goalId, user_id: userId, amount_cents: amountCents, date, notes })
  if (error) throw error
}

export async function addSavingsGoalPayment(goalId: string, amountCents: number, description: string, date: string) {
  if (!supabase) throw new Error('Supabase is not configured.')
  const { data: session } = await supabase.auth.getSession()
  const userId = session.session?.user.id
  if (!userId) throw new Error('Your session has expired. Sign in again.')
  const { error } = await supabase
    .from('savings_goal_payments')
    .insert({ goal_id: goalId, user_id: userId, amount_cents: amountCents, description, date })
  if (error) throw error
}

export async function addSavingsGoalMember(goalId: string, userId: string) {
  if (!supabase) throw new Error('Supabase is not configured.')
  const { data: session } = await supabase.auth.getSession()
  const ownerId = session.session?.user.id
  if (!ownerId) throw new Error('Your session has expired. Sign in again.')

  const { error } = await supabase
    .from('savings_goal_members')
    .insert({ goal_id: goalId, user_id: userId, added_by: ownerId })
  if (error) throw error
}

export async function deleteSavingsContribution(contributionId: string) {
  if (!supabase) throw new Error('Supabase is not configured.')
  const { error } = await supabase
    .from('savings_contributions')
    .delete()
    .eq('id', contributionId)
  if (error) throw error
}

export async function deleteSavingsGoalPayment(paymentId: string) {
  if (!supabase) throw new Error('Supabase is not configured.')
  const { error } = await supabase
    .from('savings_goal_payments')
    .delete()
    .eq('id', paymentId)
  if (error) throw error
}

export async function deleteSavingsGoal(goalId: string) {
  if (!supabase) throw new Error('Supabase is not configured.')
  const { error } = await supabase
    .from('savings_goals')
    .delete()
    .eq('id', goalId)
  if (error) throw error
}
