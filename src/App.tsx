import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter, Route, Routes } from 'react-router'
import { AuthProvider } from '@/features/auth/AuthProvider'
import { RequireAuth } from '@/features/auth/RequireAuth'
import { SignInPage } from '@/features/auth/SignInPage'
import { GroupPage } from '@/features/groups/GroupPage'
import { GroupsPage } from '@/features/groups/GroupsPage'
import { JoinPage } from '@/features/groups/JoinPage'
import { isConfigured } from '@/lib/supabase'

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: 1 } },
})

export default function App() {
  if (!isConfigured) return <NotConfigured />
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AuthProvider>
          <Routes>
            <Route path="/sign-in" element={<SignInPage />} />
            <Route
              path="/"
              element={
                <RequireAuth>
                  <GroupsPage />
                </RequireAuth>
              }
            />
            <Route
              path="/groups/:groupId"
              element={
                <RequireAuth>
                  <GroupPage />
                </RequireAuth>
              }
            />
            <Route
              path="/join/:code"
              element={
                <RequireAuth>
                  <JoinPage />
                </RequireAuth>
              }
            />
            <Route
              path="*"
              element={
                <RequireAuth>
                  <GroupsPage />
                </RequireAuth>
              }
            />
          </Routes>
        </AuthProvider>
      </BrowserRouter>
    </QueryClientProvider>
  )
}

function NotConfigured() {
  return (
    <main className="mx-auto flex min-h-svh max-w-md flex-col justify-center gap-2 p-6">
      <h1 className="text-xl font-semibold">Supabase isn't configured</h1>
      <p className="text-muted-foreground">
        Copy <code>.env.example</code> to <code>.env</code>, fill in <code>VITE_SUPABASE_URL</code>{' '}
        and <code>VITE_SUPABASE_PUBLISHABLE_KEY</code>, then restart <code>npm run dev</code>.
      </p>
    </main>
  )
}
