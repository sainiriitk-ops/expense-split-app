import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { ErrorText } from '@/components/ErrorText'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { createGroup, listMyGroups, myBalances, type GroupType } from '@/lib/api/groups'
import { formatMoney } from '@/lib/money'
import { useAuth } from '@/features/auth/AuthProvider'

const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD', 'THB']

export function GroupsPage() {
  const { profile, signOut } = useAuth()
  const groups = useQuery({ queryKey: ['groups'], queryFn: listMyGroups })
  const balances = useQuery({
    queryKey: ['balances', profile?.id],
    queryFn: () => myBalances(profile!.id),
    enabled: Boolean(profile),
  })

  return (
    <main className="mx-auto flex max-w-md flex-col gap-6 p-4">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold">Your groups</h1>
          {profile && <p className="text-sm text-muted-foreground">Signed in as {profile.name}</p>}
        </div>
        <Button variant="ghost" size="sm" onClick={signOut}>
          Sign out
        </Button>
      </header>

      <ErrorText error={groups.error} />
      {groups.isPending && <p className="text-muted-foreground">Loading…</p>}
      {groups.data?.length === 0 && (
        <p className="text-muted-foreground">
          No groups yet. Create one below, or open an invite link from a friend.
        </p>
      )}

      <ul className="flex flex-col gap-2">
        {groups.data?.map((g) => {
          const net = balances.data?.get(g.id) ?? 0
          return (
            <li key={g.id}>
              <Link to={`/groups/${g.id}`}>
                <Card className="flex items-center justify-between hover:bg-accent">
                  <div>
                    <p className="font-medium">{g.name}</p>
                    <p className="text-xs capitalize text-muted-foreground">
                      {g.type} · {g.currency}
                    </p>
                  </div>
                  <BalanceLabel net={net} currency={g.currency} />
                </Card>
              </Link>
            </li>
          )
        })}
      </ul>

      <CreateGroupForm />
    </main>
  )
}

function BalanceLabel({ net, currency }: { net: number; currency: string }) {
  if (net === 0) return <span className="text-sm text-muted-foreground">settled up</span>
  const owed = net > 0
  return (
    <span className={owed ? 'text-sm text-emerald-600' : 'text-sm text-orange-600'}>
      {owed ? 'you are owed' : 'you owe'} {formatMoney(Math.abs(net), currency)}
    </span>
  )
}

function CreateGroupForm() {
  const [name, setName] = useState('')
  const [type, setType] = useState<GroupType>('trip')
  const [currency, setCurrency] = useState('INR')
  const navigate = useNavigate()
  const queryClient = useQueryClient()

  const create = useMutation({
    mutationFn: () => createGroup(name.trim(), type, currency),
    onSuccess: async (id) => {
      await queryClient.invalidateQueries({ queryKey: ['groups'] })
      navigate(`/groups/${id}`)
    },
  })

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (name.trim()) create.mutate()
  }

  return (
    <Card>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <h2 className="font-medium">New group</h2>
        <Input
          placeholder="Goa trip, Flat 302…"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={80}
        />
        <div className="flex gap-2">
          <select
            aria-label="Group type"
            className="h-10 flex-1 rounded-md border bg-background px-2"
            value={type}
            onChange={(e) => setType(e.target.value as GroupType)}
          >
            <option value="trip">Trip</option>
            <option value="home">Home</option>
            <option value="other">Other</option>
          </select>
          <select
            aria-label="Currency"
            className="h-10 w-28 rounded-md border bg-background px-2"
            value={currency}
            onChange={(e) => setCurrency(e.target.value)}
          >
            {CURRENCIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </div>
        <Button type="submit" disabled={!name.trim() || create.isPending}>
          {create.isPending ? 'Creating…' : 'Create group'}
        </Button>
        <ErrorText error={create.error} />
      </form>
    </Card>
  )
}
