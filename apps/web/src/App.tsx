import { useEffect, useState } from 'react'
import { createBrowserRouter, Navigate, Outlet, RouterProvider, useLocation, useNavigate } from 'react-router-dom'
import { isStatus, rateLimitMessage } from './api'
import { getSession } from './features/auth/api'
import type { User } from './features/auth/api'
import { Login } from './features/auth/Login'
import { FormList } from './features/forms/FormList'
import { FormEditor } from './features/forms/FormEditor'
import { PublicForm } from './features/public-form/PublicForm'
import { Responses } from './features/responses/Responses'
import { StatusPanel } from './ui'
import './App.css'

type Session =
  | { status: 'loading' | 'error' | 'anonymous' | 'limited' }
  | { status: 'authenticated'; user: User }

function AppRoutes() {
  const [session, setSession] = useState<Session>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const location = useLocation()
  const navigate = useNavigate()

  useEffect(() => {
    const controller = new AbortController()
    getSession(controller.signal).then(
      (user) => {
        if (!controller.signal.aborted) setSession({ status: 'authenticated', user })
      },
      (failure: unknown) => {
        if (!controller.signal.aborted) {
          setSession({ status: isStatus(failure, 401) ? 'anonymous' : isStatus(failure, 429) ? 'limited' : 'error' })
        }
      },
    )
    return () => controller.abort()
  }, [attempt])

  if (session.status === 'loading') {
    return <main className="page page-narrow"><StatusPanel><p role="status">Загрузка кабинета…</p></StatusPanel></main>
  }

  if (session.status === 'error' || session.status === 'limited') {
    return (
      <main className="page page-narrow">
        <StatusPanel>
          <h1>Кабинет недоступен</h1>
          <p role="alert">{session.status === 'limited' ? rateLimitMessage : 'Не удалось проверить сессию.'}</p>
          <button className="button button-secondary" type="button" onClick={() => {
            setSession({ status: 'loading' })
            setAttempt((value) => value + 1)
          }}>Повторить</button>
        </StatusPanel>
      </main>
    )
  }

  const onLoginPage = location.pathname.replace(/\/+$/, '') === '/login'
  if (session.status === 'authenticated') {
    if (onLoginPage) {
      const from = location.state?.from
      const destination = typeof from?.pathname === 'string' && /^\/forms(?:\/[^/]+(?:\/responses)?)?\/?$/.test(from.pathname)
        ? { pathname: from.pathname, search: from.search, hash: from.hash }
        : '/forms'
      return <Navigate to={destination} replace />
    }
    const onSignOut = () => {
      setSession({ status: 'anonymous' })
      void navigate('/login', { replace: true })
    }
    const onExpire = () => {
      setSession({ status: 'anonymous' })
      void navigate('/login', { replace: true, state: { from: location, expired: true } })
    }
    return <Outlet context={{ user: session.user, onSignOut, onExpire }} />
  }

  if (!onLoginPage) return <Navigate to="/login" state={{ from: location }} replace />

  return (
    <Login expired={location.state?.expired === true} onSignIn={(user) => {
      setSession({ status: 'authenticated', user })
    }} />
  )
}

const router = createBrowserRouter([
  { path: 'f/:publicId', element: <PublicForm /> },
  {
    element: <AppRoutes />,
    children: [
      { index: true, element: <Navigate to="/forms" replace /> },
      { path: 'login', element: null },
      { path: 'forms', element: <FormList /> },
      { path: 'forms/:formId', element: <FormEditor /> },
      { path: 'forms/:formId/responses', element: <Responses /> },
      { path: '*', element: <Navigate to="/forms" replace /> },
    ],
  },
])

export default function App() {
  return <RouterProvider router={router} />
}
