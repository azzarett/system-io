import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { isStatus, rateLimitMessage } from '../../api'
import { Icon, StatusPanel } from '../../ui'
import { WorkspaceHeader } from '../auth/Workspace'
import { useSession } from '../auth/session'
import { formName, getForm } from '../forms/api'
import type { OwnerForm, Question } from '../forms/api'
import { ResponseDashboard } from './ResponseDashboard'
import { listResponses } from './api'
import type { Submission } from './api'

type State =
  | { status: 'loading' | 'missing' | 'expired' | 'error' | 'limited' }
  | { status: 'ready'; form: OwnerForm; items: Submission[] }

const displayDate = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'long', timeStyle: 'medium' })

function answerLabel(field: Question, answer: string | undefined) {
  if (field.type === 'single_choice') return field.options.find(({ id }) => id === answer)?.label
  return answer
}

function ResponsesRoute({ id }: { id: string }) {
  const { onExpire } = useSession()
  const [state, setState] = useState<State>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    async function load() {
      try {
        const { items } = await listResponses(id, signal)
        // If there are submissions, this read sees the immutable definition.
        const form = await getForm(id, signal)
        if (signal.aborted) return
        const sorted = [...items].sort((a, b) => Date.parse(b.submitted_at) - Date.parse(a.submitted_at))
        setState({ status: 'ready', form, items: sorted })
      } catch (failure) {
        if (signal.aborted) return
        if (isStatus(failure, 401)) setState({ status: 'expired' })
        else if (isStatus(failure, 400) || isStatus(failure, 404)) setState({ status: 'missing' })
        else setState({ status: isStatus(failure, 429) ? 'limited' : 'error' })
      }
    }
    void load()
    return () => controller.abort()
  }, [attempt, id])

  return (
    <>
      <WorkspaceHeader />
      <main className="page page-editor">
        <Link to={`/forms/${encodeURIComponent(id)}`} className="back-link"><Icon name="back" size={17} /> К форме</Link>
        <div className="editor-heading response-heading">
          <div className="editor-title"><h1>Ответы</h1></div>
          {state.status === 'ready' && <p>{formName(state.form.title)}</p>}
        </div>
        {state.status !== 'ready' && (
          <StatusPanel>
            {state.status === 'loading' && <p role="status">Загрузка ответов…</p>}
            {state.status === 'missing' && <h2>Форма не найдена</h2>}
            {state.status === 'expired' && (
              <>
                <h2>Сессия завершилась</h2>
                <button type="button" className="button button-secondary" onClick={onExpire}>Войти снова</button>
              </>
            )}
            {(state.status === 'error' || state.status === 'limited') && (
              <>
                <h2>Не удалось загрузить ответы</h2>
                {state.status === 'limited' && <p role="alert">{rateLimitMessage}</p>}
                <button type="button" className="button button-secondary" onClick={() => {
                  setState({ status: 'loading' })
                  setAttempt((value) => value + 1)
                }}>Повторить</button>
              </>
            )}
          </StatusPanel>
        )}
        {state.status === 'ready' && <ResponseDashboard fields={state.form.fields} items={state.items} />}
        {state.status === 'ready' && (state.items.length ? (
          <section aria-labelledby="response-details">
            <h2 id="response-details" className="response-details-title" tabIndex={-1}>Отдельные ответы</h2>
            <ol className="question-list">
              {state.items.map((item) => (
                <li className="question-card response-card" key={item.id}>
                  <h3><time dateTime={item.submitted_at}>{displayDate.format(new Date(item.submitted_at))}</time></h3>
                  <dl>
                    {state.form.fields.map((field) => {
                      const label = answerLabel(field, item.answers[field.id])
                      return (
                        <div key={field.id}>
                          <dt>{field.label}</dt>
                          <dd className={label ? undefined : 'response-blank'}>{label || 'Без ответа'}</dd>
                        </div>
                      )
                    })}
                  </dl>
                </li>
              ))}
            </ol>
          </section>
        ) : <StatusPanel><h2>Ответов пока нет</h2></StatusPanel>)}
      </main>
    </>
  )
}

export function Responses() {
  const { formId = '' } = useParams()
  return <ResponsesRoute key={formId} id={formId} />
}
