import { supabase } from './supabase'

export interface SavingsGoal {
  id: string
  name: string
  targetCents: number
  targetDate: string | null
  ownerId: string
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

export async function loadSavingsGoals(): Promise<{ goals: SavingsGoal[]; members: SavingsMember[]; contributions: SavingsContribution[] }> {
  if (!supabase) throw new Error('Supabase is not configured.')

  const [goalResult, memberResult, contributionResult] = await Promise.all([
    supabase.from('savings_goals').select('id,name,target_cents,target_date,owner_id,created_at'),
    supabase.from('savings_goal_members').select('goal_id,user_id,profiles(display_name,email)').returns<Array<{ goal_id: string; user_id: string; profiles: { display_name: string; email: string } }>>(),
    supabase.from('savings_contributions').select('id,goal_id,user_id,amount_cents,date,notes,profiles(display_name)').returns<Array<{ id: string; goal_id: string; user_id: string; amount_cents: number; date: string; notes: string; profiles: { display_name: string } }>>(),
  ])
  if (goalResult.error) throw goalResult.error
  if (memberResult.error) throw memberResult.error
  if (contributionResult.error) throw contributionResult.error

  return {
    goals: (goalResult.data ?? []).map((row) => ({
      id: row.id,
      name: row.name,
      targetCents: row.target_cents,
      targetDate: row.target_date,
      ownerId: row.owner_id,
      createdAt: row.created_at,
    })),
    members: (memberResult.data ?? []).map((row) => ({
      goalId: row.goal_id,
      userId: row.user_id,
      displayName: row.profiles.display_name,
      email: row.profiles.email,
    })),
    contributions: (contributionResult.data ?? []).map((row) => ({
      id: row.id,
      goalId: row.goal_id,
      userId: row.user_id,
      amountCents: row.amount_cents,
      date: row.date,
      notes: row.notes,
      displayName: row.profiles.display_name,
    })),
  }
}

export async function createSavingsGoal(name: string, targetCents: number, targetDate: string | null, memberIds: string[]) {
  if (!supabase) throw new Error('Supabase is not configured.')
  const { data: session } = await supabase.auth.getSession()
  const ownerId = session.session?.user.id
  if (!ownerId) throw new Error('Your session has expired. Sign in again.')

  const { data: goal, error } = await supabase
    .from('savings_goals')
    .insert({ name, target_cents: targetCents, target_date: targetDate, owner_id: ownerId })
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

export async function deleteSavingsContribution(contributionId: string) {
  if (!supabase) throw new Error('Supabase is not configured.')
  const { error } = await supabase
    .from('savings_contributions')
    .delete()
    .eq('id', contributionId)
  if (error) throw error
}
