import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useBlocker, useParams } from 'react-router-dom'
import { isStatus, rateLimitMessage } from '../../api'
import { ConfirmDialog, Icon, StatusPanel } from '../../ui'
import { useSession } from '../auth/session'
import { WorkspaceHeader } from '../auth/Workspace'
import { getForm, limits } from './api'
import type { OwnerForm, Question } from './api'
import { FormStatusBadge } from './FormStatusBadge'
import { FixedForm } from './FixedForm'
import { useEditorFlow } from './useEditorFlow'
import { QuestionCard } from './QuestionCard'

type EditorState =
  | { status: 'loading' | 'error' | 'missing' | 'expired' | 'limited' }
  | { status: 'ready'; form: OwnerForm }

function validateDraftText(form: HTMLFormElement) {
  for (const input of form.querySelectorAll<HTMLInputElement>('input[data-character-limit]')) {
    const value = input.value.trim()
    const limit = Number(input.dataset.characterLimit)
    if (Array.from(value).length > limit) {
      input.setCustomValidity(`Допустимая длина — до ${limit} символов.`)
    } else if (value.includes('\0') || /\p{Cs}/u.test(value)) {
      input.setCustomValidity('Удалите неподдерживаемые символы.')
    }
    if (!input.reportValidity()) return false
  }
  return true
}

function Editor({ initialForm }: { initialForm: OwnerForm }) {
  const { onExpire } = useSession()
  const { form, content, dirty, pending, statusUnconfirmed, problem, notice, edit, save, transition, checkStatus } =
    useEditorFlow(initialForm)
  const [confirmation, setConfirmation] = useState<'publish' | 'close' | null>(null)
  const [focusTarget, setFocusTarget] = useState<{ id: string }>()
  const page = useRef<HTMLElement>(null)
  const addQuestion = useRef<HTMLButtonElement>(null)
  const errorSummary = useRef<HTMLDivElement>(null)
  const statusHeading = useRef<HTMLHeadingElement>(null)
  const allowNavigation = useRef(false)
  const isDraft = form.status === 'draft'
  const busy = pending !== null
  const blocker = useBlocker(({ currentLocation, nextLocation }) => (
    dirty && !allowNavigation.current && currentLocation.pathname !== nextLocation.pathname
  ))

  useEffect(() => {
    if (!dirty) return
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault()
      event.returnValue = true
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  useLayoutEffect(() => {
    if (focusTarget?.id === 'add-question') addQuestion.current?.focus()
  }, [focusTarget])

  useLayoutEffect(() => {
    if (!problem || busy) return
    const firstInvalid = page.current?.querySelector<HTMLElement>('[aria-invalid="true"]:not(:disabled)')
    const target = firstInvalid ?? errorSummary.current
    target?.focus()
  }, [busy, problem])

  useEffect(() => {
    if (!isDraft && notice) statusHeading.current?.focus()
  }, [isDraft, notice])

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!busy && dirty && validateDraftText(event.currentTarget)) void save()
  }

  function editFields(fields: Question[]) {
    edit({ ...content, fields })
  }

  function focusAfterEdit(id: string) {
    setFocusTarget({ id })
  }

  function moveQuestion(index: number, direction: -1 | 1) {
    const destination = index + direction
    const fields = [...content.fields]
    const [field] = fields.splice(index, 1)
    fields.splice(destination, 0, field)
    const atEdge = destination === 0 || destination === fields.length - 1
    focusAfterEdit(atEdge ? field.id : `${direction < 0 ? 'up' : 'down'}-${field.id}`)
    editFields(fields)
  }

  return (
    <>
      <WorkspaceHeader dirty={dirty} busy={busy} onLogoutSuccess={() => { allowNavigation.current = true }} />
      <main className="page page-editor" ref={page}>
        <Link to="/forms" className="back-link"><Icon name="back" size={17} /> Мои формы</Link>
        {problem && (
          <div className="notice notice-error" role="alert" tabIndex={-1} ref={errorSummary}>
            <p>{problem.message}</p>
            {problem.expired ? (
              <button type="button" className="button button-secondary" disabled={busy} onClick={() => {
                if (dirty && !window.confirm('Войти заново? Несохранённые изменения будут потеряны.')) return
                allowNavigation.current = true
                onExpire()
              }}>Войти снова</button>
            ) : statusUnconfirmed && (
              <button type="button" className="button button-secondary" disabled={busy} onClick={checkStatus}>
                Проверить статус
              </button>
            )}
          </div>
        )}
        {pending === 'check' && <p className="notice" role="status">Проверяем статус формы…</p>}
        {!isDraft && (
          <FixedForm form={form} headingRef={statusHeading} notice={notice} busy={busy}
            showClose={!statusUnconfirmed} onClose={() => setConfirmation('close')} />
        )}
        {isDraft && <form onSubmit={submit} aria-busy={busy} onInput={(event) => {
          if (event.target instanceof HTMLInputElement) event.target.setCustomValidity('')
        }}>
          <div className="editor-heading">
            <div className="editor-title">
              <h1>Редактор формы</h1>
              <FormStatusBadge status={form.status} />
            </div>
            <div className="save-actions">
              <p className={`save-state${dirty ? ' save-state-dirty' : ''}`} role="status">
                {pending === 'save' ? 'Сохранение…' : dirty ? 'Есть несохранённые изменения' : (
                  <><Icon name="check" size={16} />{notice || 'Все изменения сохранены'}</>
                )}
              </p>
              <button type="submit" className="button button-secondary" disabled={!dirty || busy}>
                Сохранить
              </button>
              <button type="button" className="button button-primary" disabled={dirty || busy || statusUnconfirmed}
                onClick={() => setConfirmation('publish')}>
                {pending === 'publish' ? 'Публикация…' : 'Опубликовать'}
              </button>
            </div>
          </div>
          <fieldset className="editor-fields" aria-label="Содержание формы" disabled={busy || statusUnconfirmed}>
            <div className="title-card">
              <label className="field">
                <span>Название формы</span>
                <input value={content.title} data-character-limit={limits.title} placeholder="Без названия"
                  aria-invalid={!!problem?.issues?.title || undefined}
                  aria-describedby={problem?.issues?.title ? 'title-issue' : undefined}
                  onChange={(event) => edit({ ...content, title: event.target.value })} />
              </label>
              {problem?.issues?.title && <p className="error-text" id="title-issue">{problem.issues.title}</p>}
            </div>
            <section className="question-section" aria-labelledby="question-heading">
              <h2 id="question-heading">Вопросы <span>{content.fields.length} / {limits.fields}</span></h2>
              {content.fields.length === 0
                ? <p className="editor-empty">В форме пока нет вопросов.</p>
                : (
                  <ol className="question-list">
                    {content.fields.map((field, index) => (
                      <QuestionCard key={field.id} field={field} index={index} total={content.fields.length}
                        focusTarget={focusTarget} onFocus={focusAfterEdit} issues={problem?.issues}
                        onChange={(next) => editFields(content.fields.map((item) => item.id === next.id ? next : item))}
                        onMove={(direction) => moveQuestion(index, direction)}
                        onRemove={() => {
                          const neighbor = content.fields[index + 1] ?? content.fields[index - 1]
                          focusAfterEdit(neighbor?.id ?? 'add-question')
                          editFields(content.fields.filter((item) => item.id !== field.id))
                        }} />
                    ))}
                  </ol>
                )}
              {problem?.issues?.['add-question'] && (
                <p className="error-text" id="fields-issue">{problem.issues['add-question']}</p>
              )}
              <button ref={addQuestion} type="button" className="button button-add"
                aria-invalid={!!problem?.issues?.['add-question'] || undefined}
                aria-describedby={problem?.issues?.['add-question'] ? 'fields-issue' : undefined}
                disabled={content.fields.length >= limits.fields}
                onClick={() => {
                  const id = crypto.randomUUID()
                  focusAfterEdit(id)
                  editFields([...content.fields, { id, type: 'text', label: '', required: false }])
                }}>
                <Icon name="plus" size={20} /> Добавить вопрос
              </button>
            </section>
          </fieldset>
        </form>}
      </main>
      {confirmation && (
        <ConfirmDialog title={confirmation === 'publish' ? 'Опубликовать форму?' : 'Закрыть приём ответов?'}
          description={confirmation === 'publish'
            ? 'После публикации название, вопросы и варианты ответа изменить нельзя.'
            : 'По этой ссылке больше нельзя будет отправлять ответы. Полученные ответы останутся доступны.'}
          confirm={confirmation === 'publish' ? 'Опубликовать' : 'Закрыть приём'}
          danger={confirmation === 'close'} onCancel={() => setConfirmation(null)} onConfirm={() => {
            setConfirmation(null)
            void transition(confirmation)
          }} />
      )}
      {blocker.state === 'blocked' && (
        <ConfirmDialog title="Уйти без сохранения?"
          description="Правки, внесённые после последнего сохранения, будут потеряны."
          cancel="Остаться" confirm="Уйти" danger onCancel={blocker.reset} onConfirm={blocker.proceed} />
      )}
    </>
  )
}

function EditorRoute({ id }: { id: string }) {
  const { onExpire } = useSession()
  const [state, setState] = useState<EditorState>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    getForm(id, controller.signal).then(
      (form) => {
        if (!controller.signal.aborted) setState({ status: 'ready', form })
      },
      (failure: unknown) => {
        if (controller.signal.aborted) return
        if (isStatus(failure, 404) || isStatus(failure, 400)) setState({ status: 'missing' })
        else if (isStatus(failure, 401)) setState({ status: 'expired' })
        else setState({ status: isStatus(failure, 429) ? 'limited' : 'error' })
      },
    )
    return () => controller.abort()
  }, [attempt, id])

  if (state.status === 'ready') return <Editor initialForm={state.form} />

  return (
    <>
      <WorkspaceHeader />
      <main className="page page-editor">
        <Link to="/forms" className="back-link"><Icon name="back" size={17} /> Мои формы</Link>
        <StatusPanel>
          {state.status === 'loading' && <p role="status">Загрузка формы…</p>}
          {state.status === 'missing' && <h1>Форма не найдена</h1>}
          {state.status === 'expired' && (
            <>
              <h1>Сессия завершилась</h1>
              <button className="button button-secondary" type="button" onClick={onExpire}>Войти снова</button>
            </>
          )}
          {(state.status === 'error' || state.status === 'limited') && (
            <>
              <h1>Не удалось загрузить форму</h1>
              {state.status === 'limited' && <p role="alert">{rateLimitMessage}</p>}
              <button className="button button-secondary" type="button" onClick={() => {
                setState({ status: 'loading' })
                setAttempt((value) => value + 1)
              }}>Повторить</button>
            </>
          )}
        </StatusPanel>
      </main>
    </>
  )
}

export function FormEditor() {
  const { formId = '' } = useParams()
  return <EditorRoute key={formId} id={formId} />
}
