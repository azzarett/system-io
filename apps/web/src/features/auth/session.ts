import { useOutletContext } from 'react-router-dom'
import type { User } from './api'

type SessionActions = {
  user: User
  onSignOut: () => void
  onExpire: () => void
}

export function useSession() {
  return useOutletContext<SessionActions>()
}
