import type { Session, User } from '@supabase/supabase-js'
import { supabase } from './supabase'

export type AccessStatus = 'pending' | 'approved' | 'rejected' | 'disabled'
export type ProfileRole = 'admin' | 'user'

export interface UserProfile {
  id: string
  email: string
  display_name: string
  role: ProfileRole
  status: AccessStatus
}

export async function getSession(): Promise<Session | null> {
  if (!supabase) return null
  const { data, error } = await supabase.auth.getSession()
  if (error) throw error
  return data.session
}

export async function getProfile(user: User): Promise<UserProfile | null> {
  if (!supabase) return null
  const { data, error } = await supabase
    .from('profiles')
    .select('id,email,display_name,role,status')
    .eq('id', user.id)
    .maybeSingle()
  if (error) throw error
  return data
}

export async function signIn(email: string, password: string) {
  if (!supabase) throw new Error('Supabase is not configured.')
  const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
  if (error) throw error
}

export async function signUp(email: string, password: string, displayName: string) {
  if (!supabase) throw new Error('Supabase is not configured.')
  const { error } = await supabase.auth.signUp({
    email: email.trim(),
    password,
    options: { data: { display_name: displayName.trim() } },
  })
  if (error) throw error
}

export async function signOut() {
  if (!supabase) return
  const { error } = await supabase.auth.signOut()
  if (error) throw error
}

export async function listPendingUsers(): Promise<UserProfile[]> {
  if (!supabase) return []
  const { data, error } = await supabase
    .from('profiles')
    .select('id,email,display_name,role,status')
    .eq('status', 'pending')
    .order('email')
  if (error) throw error
  return data ?? []
}

export async function approveUser(userId: string) {
  if (!supabase) throw new Error('Supabase is not configured.')
  const { error } = await supabase.rpc('approve_access', { target_user_id: userId })
  if (error) throw error
}

export async function rejectUser(userId: string) {
  if (!supabase) throw new Error('Supabase is not configured.')
  const { error } = await supabase.rpc('reject_access', { target_user_id: userId })
  if (error) throw error
}
