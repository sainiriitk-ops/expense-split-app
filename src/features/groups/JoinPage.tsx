import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useRef } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { ErrorText } from '@/components/ErrorText'
import { Button } from '@/components/ui/button'
import { claimPlaceholder, joinGroup, listMembers } from '@/lib/api/groups'

export function JoinPage() {
  const { code = '' } = useParams()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const started = useRef(false)

  const join = useMutation({ mutationFn: () => joinGroup(code) })
  const groupId = join.data

  useEffect(() => {
    // join_group is idempotent, but avoid a second call from React StrictMode.
    if (started.current) return
    started.current = true
    join.mutate()
  }, [join])

  const members = useQuery({
    queryKey: ['members', groupId],
    queryFn: () => listMembers(groupId!),
    enabled: Boolean(groupId),
  })
  const placeholders = members.data?.filter((m) => m.users.is_placeholder) ?? []

  const claim = useMutation({
    mutationFn: claimPlaceholder,
    onSuccess: () => finish(),
  })

  const finish = useCallback(async () => {
    await queryClient.invalidateQueries()
    navigate(`/groups/${groupId}`, { replace: true })
  }, [groupId, navigate, queryClient])

  useEffect(() => {
    if (groupId && members.isSuccess && placeholders.length === 0) void finish()
  }, [groupId, members.isSuccess, placeholders.length, finish])

  if (join.error) {
    return (
      <main className="mx-auto flex max-w-sm flex-col gap-3 p-6">
        <h1 className="text-xl font-semibold">Couldn't join</h1>
        <ErrorText error={join.error} />
        <p className="text-sm text-muted-foreground">Ask your friend for a fresh invite link.</p>
        <Link className="underline" to="/">
          Go to your groups
        </Link>
      </main>
    )
  }

  if (!groupId || !members.isSuccess || placeholders.length === 0) {
    return <p className="p-6 text-muted-foreground">Joining…</p>
  }

  return (
    <main className="mx-auto flex max-w-sm flex-col gap-4 p-6">
      <h1 className="text-xl font-semibold">Are you one of these people?</h1>
      <p className="text-sm text-muted-foreground">
        Someone added them before they joined. Pick your name to take over their expenses.
      </p>
      <div className="flex flex-col gap-2">
        {placeholders.map((p) => (
          <Button
            key={p.user_id}
            variant="outline"
            disabled={claim.isPending}
            onClick={() => claim.mutate(p.user_id)}
          >
            I'm {p.users.name}
          </Button>
        ))}
        <Button variant="ghost" onClick={finish}>
          None of these
        </Button>
      </div>
      <ErrorText error={claim.error} />
    </main>
  )
}
