import { request, requestNoContent } from '../../api'

export type User = {
  id: string
  email: string
}

export const getSession = (signal: AbortSignal) => request<User>('/auth/me', { signal })

export const signIn = (email: string, password: string) =>
  request<User>('/auth/login', { method: 'POST', body: { email, password } })

export const signOut = () => requestNoContent('/auth/logout', { method: 'POST', body: {} })
