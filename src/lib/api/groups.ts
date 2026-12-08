import { supabase } from '@/lib/supabase'
import { unwrap } from './errors'

export type GroupType = 'trip' | 'home' | 'other'

export interface Group {
  id: string
  name: string
  type: GroupType | 'pair'
  currency: string
  simplify_debts: boolean
  created_at: string
}

export interface Profile {
  id: string
  name: string
  avatar_url: string | null
  upi_id: string | null
  is_placeholder: boolean
}

export interface Member {
  user_id: string
  role: 'owner' | 'member'
  left_at: string | null
  users: Profile
}

/** The signed-in person's public.users row (created by a trigger on first sign-in). */
export async function getMyProfile(authId: string): Promise<Profile | null> {
  return unwrap(
    await supabase
      .from('users')
      .select('id, name, avatar_url, upi_id, is_placeholder')
      .eq('auth_id', authId)
      .maybeSingle<Profile>(),
  )
}

/** Groups I'm a current member of (RLS filters the rest), newest first. Hidden 1:1 groups excluded. */
export async function listMyGroups(): Promise<Group[]> {
  const rows = unwrap(
    await supabase
      .from('groups')
      .select('id, name, type, currency, simplify_debts, created_at')
      .neq('type', 'pair')
      .is('archived_at', null)
      .order('created_at', { ascending: false })
      .returns<Group[]>(),
  )
  return rows ?? []
}

/** My net balance in each group, in that group's currency (minor units). */
export async function myBalances(userId: string): Promise<Map<string, number>> {
  const rows = unwrap(
    await supabase
      .from('group_balances')
      .select('group_id, net_minor')
      .eq('user_id', userId)
      .returns<{ group_id: string; net_minor: number }[]>(),
  )
  return new Map((rows ?? []).map((r) => [r.group_id, Number(r.net_minor)]))
}

export async function getGroup(groupId: string): Promise<Group | null> {
  return unwrap(
    await supabase
      .from('groups')
      .select('id, name, type, currency, simplify_debts, created_at')
      .eq('id', groupId)
      .maybeSingle<Group>(),
  )
}

export async function listMembers(groupId: string): Promise<Member[]> {
  const rows = unwrap(
    await supabase
      .from('group_members')
      .select('user_id, role, left_at, users(id, name, avatar_url, upi_id, is_placeholder)')
      .eq('group_id', groupId)
      .is('left_at', null)
      .order('joined_at')
      .returns<Member[]>(),
  )
  return rows ?? []
}

export async function createGroup(
  name: string,
  type: GroupType,
  currency: string,
): Promise<string> {
  return unwrap(
    await supabase.rpc('create_group', { p_name: name, p_type: type, p_currency: currency }),
  ) as string
}

export async function createInvite(groupId: string): Promise<string> {
  return unwrap(await supabase.rpc('create_invite', { p_group: groupId })) as string
}

export async function joinGroup(code: string): Promise<string> {
  return unwrap(await supabase.rpc('join_group', { p_code: code })) as string
}

export async function addPlaceholder(groupId: string, name: string): Promise<string> {
  return unwrap(
    await supabase.rpc('add_placeholder_member', { p_group: groupId, p_name: name }),
  ) as string
}

export async function claimPlaceholder(placeholderId: string): Promise<void> {
  unwrap(await supabase.rpc('claim_placeholder', { p_placeholder: placeholderId }))
}

export function inviteUrl(code: string, origin = window.location.origin): string {
  return `${origin}/join/${encodeURIComponent(code)}`
}
