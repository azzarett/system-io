import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { isStatus, rateLimitMessage } from '../../api'
import { Icon, StatusPanel } from '../../ui'
import { useSession } from '../auth/session'
import { WorkspaceHeader } from '../auth/Workspace'
import { createForm, formName, listForms } from './api'
import type { FormSummary } from './api'
import { FormStatusBadge } from './FormStatusBadge'

type ListState =
  | { status: 'loading' | 'error' | 'expired' | 'limited' }
  | { status: 'ready'; items: FormSummary[] }

const displayDate = new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
})

export function FormList() {
  const { onExpire } = useSession()
  const navigate = useNavigate()
  const [state, setState] = useState<ListState>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    listForms(controller.signal).then(
      ({ items }) => {
        if (!controller.signal.aborted) setState({ status: 'ready', items })
      },
      (failure: unknown) => {
        if (!controller.signal.aborted) {
          setState({ status: isStatus(failure, 401) ? 'expired' : isStatus(failure, 429) ? 'limited' : 'error' })
        }
      },
    )
    return () => controller.abort()
  }, [attempt])

  async function create() {
    if (creating) return
    setCreating(true)
    setCreateError('')
    try {
      const draft = await createForm()
      void navigate(`/forms/${encodeURIComponent(draft.id)}`)
    } catch (failure) {
      if (isStatus(failure, 401)) setState({ status: 'expired' })
      else setCreateError(isStatus(failure, 429) ? rateLimitMessage : 'Не удалось создать форму. Попробуйте ещё раз.')
    } finally {
      setCreating(false)
    }
  }

  function retry() {
    setState({ status: 'loading' })
    setAttempt((value) => value + 1)
  }

  const createButton = (
    <button className="button button-primary" type="button" onClick={create} disabled={creating}>
      <Icon name="plus" size={19} />
      {creating ? 'Создаём…' : 'Создать форму'}
    </button>
  )

  return (
    <>
      <WorkspaceHeader busy={creating} />
      <main className="page">
        <div className="list-heading">
          <h1>Мои формы</h1>
          {state.status === 'ready' && state.items.length > 0 && createButton}
        </div>
        {createError && <p className="notice notice-error" role="alert">{createError}</p>}
        {state.status === 'loading' && <StatusPanel><p role="status">Загрузка форм…</p></StatusPanel>}
        {(state.status === 'error' || state.status === 'limited') && (
          <StatusPanel>
            <h2>Не удалось загрузить формы</h2>
            {state.status === 'limited' && <p role="alert">{rateLimitMessage}</p>}
            <button type="button" className="button button-secondary" onClick={retry}>Повторить</button>
          </StatusPanel>
        )}
        {state.status === 'expired' && (
          <StatusPanel>
            <h2>Сессия завершилась</h2>
            <button type="button" className="button button-secondary" onClick={onExpire}>Войти снова</button>
          </StatusPanel>
        )}
        {state.status === 'ready' && (state.items.length > 0 ? (
          <ul className="form-list">
            {state.items.map((form) => (
              <li key={form.id}>
                <Link to={`/forms/${encodeURIComponent(form.id)}`} className="form-row">
                  <span className="form-row-icon"><Icon name="form" size={23} /></span>
                  <span className="form-row-detail">
                    <strong>{formName(form.title)}</strong>
                    <time dateTime={form.updated_at}>Изменено {displayDate.format(new Date(form.updated_at))}</time>
                  </span>
                  <FormStatusBadge status={form.status} />
                  <span className="form-row-arrow"><Icon name="right" size={17} /></span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <StatusPanel>
            <span className="empty-icon"><Icon name="form" size={30} /></span>
            <h2>У вас пока нет форм</h2>
            {createButton}
          </StatusPanel>
        ))}
      </main>
    </>
  )
}
