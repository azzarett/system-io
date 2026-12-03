import { useState } from 'react'
import { Link } from 'react-router-dom'
import { isStatus, rateLimitMessage } from '../../api'
import { Brand, Icon } from '../../ui'
import { signOut } from './api'
import { useSession } from './session'

export function WorkspaceHeader({
  dirty = false,
  busy = false,
  onLogoutSuccess,
}: {
  dirty?: boolean
  busy?: boolean
  onLogoutSuccess?: () => void
}) {
  const { user, onSignOut } = useSession()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  async function logout() {
    if (busy || pending || (dirty && !window.confirm('Выйти из кабинета? Несохранённые изменения будут потеряны.'))) return
    setPending(true)
    setError('')
    try {
      await signOut()
      onLogoutSuccess?.()
      onSignOut()
    } catch (failure) {
      if (isStatus(failure, 401)) {
        onLogoutSuccess?.()
        onSignOut()
      } else setError(isStatus(failure, 429) ? rateLimitMessage : 'Не удалось выйти. Попробуйте ещё раз.')
    } finally {
      setPending(false)
    }
  }

  return (
    <header className="workspace-header">
      <div className="workspace-nav">
        <Link to="/forms" className="brand-link" aria-label="Формы — список форм"><Brand /></Link>
        <div className="account">
          <span className="account-email" title={user.email}>{user.email}</span>
          <button type="button" className="button button-text" onClick={logout} disabled={busy || pending}>
            <Icon name="logout" size={17} /> {pending ? 'Выходим…' : 'Выйти'}
          </button>
        </div>
      </div>
      {error && <p className="error-text logout-error" role="alert">{error}</p>}
    </header>
  )
}
