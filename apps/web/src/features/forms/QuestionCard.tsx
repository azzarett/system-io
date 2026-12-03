import { useLayoutEffect, useRef } from 'react'
import { Icon } from '../../ui'
import { limits } from './api'
import type { Question } from './api'
import { optionTarget } from './editorIssues'

type Props = {
  field: Question
  index: number
  total: number
  focusTarget?: { id: string }
  issues?: Record<string, string>
  onChange: (field: Question) => void
  onFocus: (target: string) => void
  onMove: (direction: -1 | 1) => void
  onRemove: () => void
}

export function QuestionCard({ field, index, total, focusTarget, issues, onChange, onFocus, onMove, onRemove }: Props) {
  const questionRef = useRef<HTMLInputElement>(null)
  const optionsRef = useRef<HTMLFieldSetElement>(null)
  const addOptionRef = useRef<HTMLButtonElement>(null)
  const moveUpRef = useRef<HTMLButtonElement>(null)
  const moveDownRef = useRef<HTMLButtonElement>(null)
  const number = index + 1
  const questionIssue = issues?.[`question-${field.id}`]
  const optionsIssue = issues?.[`add-${field.id}`]
  const typeIssue = issues?.[`type-${field.id}`]
  const requiredIssue = issues?.[`required-${field.id}`]

  useLayoutEffect(() => {
    const id = focusTarget?.id
    if (id === field.id) questionRef.current?.focus()
    else if (id === `add-${field.id}`) addOptionRef.current?.focus()
    else if (id === `up-${field.id}`) moveUpRef.current?.focus()
    else if (id === `down-${field.id}`) moveDownRef.current?.focus()
    else if (id?.startsWith('option-')) {
      optionsRef.current?.querySelector<HTMLInputElement>(`#${id}`)?.focus()
    }
  }, [field.id, focusTarget])

  function changeType(type: string) {
    const { id, label, required } = field
    onChange(type === 'single_choice'
      ? { id, label, required, type: 'single_choice', options: [{ id: crypto.randomUUID(), label: '' }] }
      : { id, label, required, type: 'text' })
  }

  return (
    <li className="question-card">
      <div className="question-header">
        <h3>Вопрос {number}</h3>
        <div className="question-actions">
          <button type="button" ref={moveUpRef} className="icon-button" aria-label={`Переместить вопрос ${number} выше`}
            title="Переместить выше" disabled={index === 0} onClick={() => onMove(-1)}>
            <Icon name="up" size={17} />
          </button>
          <button type="button" ref={moveDownRef} className="icon-button" aria-label={`Переместить вопрос ${number} ниже`}
            title="Переместить ниже" disabled={number === total} onClick={() => onMove(1)}>
            <Icon name="down" size={17} />
          </button>
          <button type="button" className="icon-button icon-button-danger" aria-label={`Удалить вопрос ${number}`}
            title="Удалить вопрос" onClick={onRemove}>
            <Icon name="trash" size={17} />
          </button>
        </div>
      </div>
      <div className="question-fields">
        <label className="field">
          <span>Текст вопроса</span>
          <input ref={questionRef} value={field.label} data-character-limit={limits.label} placeholder="Введите вопрос"
            aria-invalid={!!questionIssue || undefined} aria-describedby={questionIssue ? `question-issue-${field.id}` : undefined}
            onChange={(event) => onChange({ ...field, label: event.target.value })} />
          {questionIssue && <span className="error-text" id={`question-issue-${field.id}`}>{questionIssue}</span>}
        </label>
        <label className="field">
          <span>Тип ответа</span>
          <select value={field.type} aria-invalid={!!typeIssue || undefined}
            aria-describedby={typeIssue ? `type-issue-${field.id}` : undefined}
            onChange={(event) => changeType(event.target.value)}>
            <option value="text">Текст</option>
            <option value="single_choice">Один вариант</option>
          </select>
          {typeIssue && <span className="error-text" id={`type-issue-${field.id}`}>{typeIssue}</span>}
        </label>
      </div>
      {field.type === 'single_choice' && (
        <fieldset className="option-group" ref={optionsRef}>
          <legend>Варианты ответа</legend>
          {field.options.map((option, optionIndex) => {
            const target = optionTarget(field.id, option.id)
            const issue = issues?.[target]
            const issueId = `${target}-issue`
            return (
              <div className="option-row" key={option.id}>
                <span className="option-marker" aria-hidden="true" />
                <input id={target} aria-label={`Вариант ${optionIndex + 1}`}
                  value={option.label} data-character-limit={limits.option} placeholder={`Вариант ${optionIndex + 1}`}
                  aria-invalid={!!issue || undefined} aria-describedby={issue ? issueId : undefined}
                  onChange={(event) => {
                    const label = event.target.value
                    onChange({ ...field, options: field.options.map((item) => item.id === option.id ? { ...item, label } : item) })
                  }} />
                <button type="button" className="icon-button icon-button-danger" title="Удалить вариант"
                  aria-label={`Удалить вариант ${optionIndex + 1}`}
                  onClick={() => {
                    const nextOption = field.options[optionIndex + 1] ?? field.options[optionIndex - 1]
                    onFocus(nextOption ? optionTarget(field.id, nextOption.id) : `add-${field.id}`)
                    onChange({ ...field, options: field.options.filter((item) => item.id !== option.id) })
                  }}>
                  <Icon name="close" size={17} />
                </button>
                {issue && <p className="error-text option-error" id={issueId}>{issue}</p>}
              </div>
            )
          })}
          {optionsIssue && <p className="error-text" id={`options-issue-${field.id}`}>{optionsIssue}</p>}
          <button type="button" ref={addOptionRef} className="button button-text" disabled={field.options.length >= limits.options}
            aria-invalid={!!optionsIssue || undefined} aria-describedby={optionsIssue ? `options-issue-${field.id}` : undefined}
            onClick={() => {
              const id = crypto.randomUUID()
              onFocus(optionTarget(field.id, id))
              onChange({ ...field, options: [...field.options, { id, label: '' }] })
            }}>
            <Icon name="plus" size={17} /> Добавить вариант
          </button>
          {field.options.length >= limits.options && <p className="limit-note">Максимум {limits.options} вариантов.</p>}
        </fieldset>
      )}
      <label className="required-label">
        <input type="checkbox" checked={field.required} aria-invalid={!!requiredIssue || undefined}
          aria-describedby={requiredIssue ? `required-issue-${field.id}` : undefined}
          onChange={(event) => onChange({ ...field, required: event.target.checked })} />
        Обязательный вопрос
      </label>
      {requiredIssue && <p className="error-text" id={`required-issue-${field.id}`}>{requiredIssue}</p>}
    </li>
  )
}
