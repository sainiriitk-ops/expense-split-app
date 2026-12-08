import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router'
import { ErrorText } from '@/components/ErrorText'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { addPlaceholder, createInvite, getGroup, inviteUrl, listMembers } from '@/lib/api/groups'

export function GroupPage() {
  const { groupId = '' } = useParams()
  const group = useQuery({ queryKey: ['group', groupId], queryFn: () => getGroup(groupId) })
  const members = useQuery({ queryKey: ['members', groupId], queryFn: () => listMembers(groupId) })

  if (group.isPending) return <p className="p-6 text-muted-foreground">Loading…</p>
  if (!group.data) {
    return (
      <main className="mx-auto max-w-md p-4">
        <ErrorText error={group.error} />
        <p>This group doesn't exist or you're not a member.</p>
        <Link className="underline" to="/">
          Back to groups
        </Link>
      </main>
    )
  }

  return (
    <main className="mx-auto flex max-w-md flex-col gap-6 p-4">
      <header>
        <Link to="/" className="text-sm text-muted-foreground">
          ← Groups
        </Link>
        <h1 className="text-xl font-semibold">{group.data.name}</h1>
        <p className="text-xs capitalize text-muted-foreground">
          {group.data.type} · {group.data.currency}
        </p>
      </header>

      <section className="flex flex-col gap-2">
        <h2 className="font-medium">Members</h2>
        <ErrorText error={members.error} />
        <ul className="flex flex-col gap-1">
          {members.data?.map((m) => (
            <li
              key={m.user_id}
              className="flex items-center justify-between rounded-md border px-3 py-2"
            >
              <span>{m.users.name}</span>
              <span className="text-xs text-muted-foreground">
                {m.users.is_placeholder ? 'not joined yet' : m.role === 'owner' ? 'owner' : ''}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <InviteCard groupId={groupId} groupName={group.data.name} />
      <AddPlaceholderCard groupId={groupId} />

      <Card className="text-sm text-muted-foreground">
        Expenses, balances and settle up come next.
      </Card>
    </main>
  )
}

function InviteCard({ groupId, groupName }: { groupId: string; groupName: string }) {
  const [link, setLink] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const invite = useMutation({
    mutationFn: () => createInvite(groupId),
    onSuccess: (code) => setLink(inviteUrl(code)),
  })

  const share = async () => {
    if (!link) return
    const text = `Join "${groupName}" on Expense Split`
    if (navigator.share) {
      await navigator.share({ title: groupName, text, url: link }).catch(() => undefined)
    } else {
      await navigator.clipboard.writeText(link)
      setCopied(true)
    }
  }

  return (
    <Card className="flex flex-col gap-3">
      <h2 className="font-medium">Invite friends</h2>
      {link ? (
        <>
          <code className="break-all rounded bg-muted p-2 text-xs">{link}</code>
          <div className="flex gap-2">
            <Button className="flex-1" onClick={share}>
              Share link
            </Button>
            <Button
              variant="outline"
              onClick={async () => {
                await navigator.clipboard.writeText(link)
                setCopied(true)
              }}
            >
              {copied ? 'Copied' : 'Copy'}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">Valid for 7 days, up to 20 people.</p>
        </>
      ) : (
        <Button variant="outline" onClick={() => invite.mutate()} disabled={invite.isPending}>
          {invite.isPending ? 'Creating link…' : 'Create invite link'}
        </Button>
      )}
      <ErrorText error={invite.error} />
    </Card>
  )
}

function AddPlaceholderCard({ groupId }: { groupId: string }) {
  const [name, setName] = useState('')
  const queryClient = useQueryClient()
  const add = useMutation({
    mutationFn: () => addPlaceholder(groupId, name.trim()),
    onSuccess: () => {
      setName('')
      return queryClient.invalidateQueries({ queryKey: ['members', groupId] })
    },
  })

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (name.trim()) add.mutate()
  }

  return (
    <Card>
      <form onSubmit={submit} className="flex flex-col gap-2">
        <h2 className="font-medium">Add someone who hasn't joined yet</h2>
        <p className="text-xs text-muted-foreground">
          You can add expenses for them now. When they join with the invite link, they pick their
          name and keep the history.
        </p>
        <div className="flex gap-2">
          <Input
            placeholder="Name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={80}
          />
          <Button type="submit" disabled={!name.trim() || add.isPending}>
            Add
          </Button>
        </div>
        <ErrorText error={add.error} />
      </form>
    </Card>
  )
}
