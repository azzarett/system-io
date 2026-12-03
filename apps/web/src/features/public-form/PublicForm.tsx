import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { useParams } from 'react-router-dom'
import { ApiError, isStatus, rateLimitMessage } from '../../api'
import { Brand, Icon, StatusPanel } from '../../ui'
import type { Question } from '../forms/api'
import { getPublicForm, submitAnswers, textAnswerLimit } from './api'
import type { Answers, PublicForm as Definition } from './api'

type LoadState =
  | { status: 'loading' | 'error' | 'limited' | 'missing' | 'closed' }
  | { status: 'ready'; form: Definition }

const requiredMessage = 'Ответьте на этот вопрос.'
const lengthMessage = `Допустимая длина ответа — до ${textAnswerLimit} символов.`
const charactersMessage = 'Удалите неподдерживаемые символы.'
const answerMessages: Record<string, string> = {
  required: requiredMessage,
  too_big: lengthMessage,
  invalid_characters: charactersMessage,
  invalid_option: 'Выберите вариант ответа из списка.',
  invalid_type: 'Проверьте значение ответа.',
}

function validateAnswer(field: Question, value: string) {
  if (field.required && !value) return requiredMessage
  if (field.type === 'text' && Array.from(value).length > textAnswerLimit) return lengthMessage
  if (field.type === 'text' && (value.includes('\0') || /\p{Cs}/u.test(value))) return charactersMessage
  return ''
}

function AnswerField({ field, value, issue, readOnly, onChange }: {
  field: Question
  value: string
  issue?: string
  readOnly: boolean
  onChange: (value: string) => void
}) {
  const id = `answer-${field.id}`
  const issueId = `${id}-issue`
  const label = <>{field.label}{field.required && <span className="required-note">Обязательный вопрос</span>}</>
  const invalid = !!issue || undefined

  return (
    <div className="question-card answer-card">
      {field.type === 'text' ? (
        <label className="field">
          <span>{label}</span>
          <textarea name={id} value={value} rows={3} required={field.required} readOnly={readOnly}
            aria-invalid={invalid} aria-describedby={issue ? issueId : undefined}
            onChange={(event) => onChange(event.target.value)} />
        </label>
      ) : (
        <fieldset className="choice-group">
          <legend>{label}</legend>
          {field.options.map((option) => (
            <label className="choice-option" key={option.id}>
              <input type="radio" name={id} value={option.id} checked={value === option.id} required={field.required} disabled={readOnly}
                aria-invalid={invalid} aria-describedby={issue ? issueId : undefined}
                onChange={() => onChange(option.id)} />
              <span>{option.label}</span>
            </label>
          ))}
          {!readOnly && !field.required && value && (
            <button type="button" className="button button-text clear-choice"
              onClick={(event) => {
                const group = event.currentTarget.closest('fieldset')
                group?.querySelector<HTMLInputElement>('input:checked')?.focus()
                onChange('')
              }}>Сбросить выбор</button>
          )}
        </fieldset>
      )}
      {issue && <p id={issueId} className="error-text answer-issue">{issue}</p>}
    </div>
  )
}

function AnswerForm({ id, definition }: { id: string; definition: Definition }) {
  const [answers, setAnswers] = useState<Answers>({})
  const [issues, setIssues] = useState<Answers>({})
  const [problem, setProblem] = useState('')
  const [pending, setPending] = useState(false)
  const [focusAttempt, setFocusAttempt] = useState(0)
  const [outcome, setOutcome] = useState<'open' | 'closed' | 'missing' | 'sent'>('open')
  const form = useRef<HTMLFormElement>(null)
  const feedback = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    if (!focusAttempt || pending) return
    const invalid = form.current?.querySelector<HTMLElement>('[aria-invalid="true"]:not(:disabled)')
    const target = invalid ?? feedback.current
    target?.focus()
  }, [pending, focusAttempt])

  function setAnswer(field: Question, value: string) {
    setAnswers((current) => ({ ...current, [field.id]: value }))
    if (issues[field.id]) {
      const next = { ...issues }
      delete next[field.id]
      setIssues(next)
    }
    if (Object.keys(issues).length === 1 && issues[field.id]) setProblem('')
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending || outcome !== 'open') return
    const snapshot: Answers = {}
    const validation: Answers = {}
    for (const field of definition.fields) {
      const value = (answers[field.id] ?? '').trim()
      const message = validateAnswer(field, value)
      if (message) validation[field.id] = message
      if (value) snapshot[field.id] = value
    }

    setIssues(validation)
    if (Object.keys(validation).length) {
      setProblem('Проверьте ответы на отмеченные вопросы.')
      setFocusAttempt((value) => value + 1)
      return
    }

    setPending(true)
    setProblem('')
    try {
      await submitAnswers(id, snapshot)
      setOutcome('sent')
      setAnswers({})
    } catch (failure) {
      if (isStatus(failure, 410)) {
        setOutcome('closed')
      } else if (isStatus(failure, 400) || isStatus(failure, 404)) {
        setOutcome('missing')
      } else if (isStatus(failure, 429)) {
        setProblem(rateLimitMessage)
      } else if (failure instanceof ApiError && failure.status === 422) {
        const messages: Answers = {}
        for (const { path, code } of failure.issues) {
          const field = definition.fields.find((item) => path === `answers.${item.id}`)
          if (field) messages[field.id] ??= answerMessages[code] ?? 'Проверьте значение ответа.'
        }
        setIssues(messages)
        setProblem('Проверьте ответы и попробуйте ещё раз.')
      } else {
        setProblem('Не удалось подтвердить отправку. Ваши ответы остались на странице.')
      }
    } finally {
      setFocusAttempt((value) => value + 1)
      setPending(false)
    }
  }

  if (outcome === 'sent') {
    return (
      <StatusPanel>
        <div className="submission-success" role="status" ref={feedback} tabIndex={-1}>
          <span className="empty-icon"><Icon name="check" size={30} /></span>
          <h1>Ответ отправлен</h1>
          <p>Спасибо за участие!</p>
        </div>
      </StatusPanel>
    )
  }

  return (
    <>
      <div className="editor-title public-title"><h1>{definition.title}</h1></div>
      {outcome !== 'open' && (
        <div className="notice notice-error" role="alert" ref={feedback} tabIndex={-1}>
          <div>
            <h2>{outcome === 'closed' ? 'Приём завершён' : 'Форма не найдена'}</h2>
            <p>Ваши ответы остались на странице.</p>
          </div>
        </div>
      )}
      {problem && <div className="notice notice-error" role="alert" ref={feedback} tabIndex={-1}>{problem}</div>}
      <form ref={form} aria-busy={pending} noValidate onSubmit={submit}>
        <fieldset className="editor-fields public-fields" disabled={pending} aria-label="Вопросы формы">
          {definition.fields.map((field) => (
            <AnswerField key={field.id} field={field} value={answers[field.id] ?? ''} issue={issues[field.id]} readOnly={outcome !== 'open'}
              onChange={(value) => setAnswer(field, value)} />
          ))}
          {outcome === 'open' && (
            <button className="button button-primary" type="submit" disabled={pending}>
              {pending ? 'Отправляем…' : 'Отправить ответ'}
            </button>
          )}
        </fieldset>
      </form>
    </>
  )
}

function PublicFormRoute({ id }: { id: string }) {
  const [state, setState] = useState<LoadState>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    getPublicForm(id, controller.signal).then(
      (form) => {
        if (!controller.signal.aborted) setState({ status: 'ready', form })
      },
      (failure: unknown) => {
        if (controller.signal.aborted) return
        if (isStatus(failure, 410)) setState({ status: 'closed' })
        else if (isStatus(failure, 400) || isStatus(failure, 404)) setState({ status: 'missing' })
        else setState({ status: isStatus(failure, 429) ? 'limited' : 'error' })
      },
    )
    return () => controller.abort()
  }, [id, attempt])

  return (
    <main className="page page-editor page-public">
      <Brand />
      {state.status === 'ready' ? <AnswerForm id={id} definition={state.form} /> : (
        <StatusPanel>
          {state.status === 'loading' && <p role="status">Загрузка формы…</p>}
          {state.status === 'closed' && <h1>Приём завершён</h1>}
          {state.status === 'missing' && <h1>Форма не найдена</h1>}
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
      )}
    </main>
  )
}

export function PublicForm() {
  const { publicId = '' } = useParams()
  return <PublicFormRoute key={publicId} id={publicId} />
}
