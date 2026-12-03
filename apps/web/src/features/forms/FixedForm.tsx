import { useRef, useState } from 'react'
import type { Ref } from 'react'
import { Link } from 'react-router-dom'
import { FormStatusBadge } from './FormStatusBadge'
import { formName } from './api'
import type { OwnerForm } from './api'

function PublicLink({ publicId }: { publicId: string }) {
  const input = useRef<HTMLInputElement>(null)
  const [notice, setNotice] = useState('')
  const url = new URL(`/f/${encodeURIComponent(publicId)}`, window.location.origin).href

  function select() {
    input.current?.focus()
    input.current?.select()
  }

  async function copy() {
    setNotice('')
    try {
      await navigator.clipboard.writeText(url)
      setNotice('Ссылка скопирована.')
    } catch {
      select()
      setNotice('Ссылка выделена. Скопируйте её вручную.')
    }
  }

  return (
    <div className="title-card link-card">
      <label className="field">
        <span>Публичная ссылка</span>
        <input ref={input} type="url" readOnly value={url} />
      </label>
      <div className="action-row">
        <button type="button" className="button button-secondary" onClick={copy}>Скопировать ссылку</button>
        <button type="button" className="button button-text" onClick={select}>Выделить ссылку</button>
      </div>
      {notice && <p role="status">{notice}</p>}
    </div>
  )
}

export function FixedForm({ form, headingRef, notice, busy, showClose, onClose }: {
  form: OwnerForm
  headingRef: Ref<HTMLHeadingElement>
  notice: string
  busy: boolean
  showClose: boolean
  onClose: () => void
}) {
  return (
    <>
      <div className="editor-heading">
        <div className="editor-title">
          <h1 tabIndex={-1} ref={headingRef}>{formName(form.title)}</h1>
          <FormStatusBadge status={form.status} />
        </div>
        <div className="action-row">
          <Link className="button button-primary" to={`/forms/${encodeURIComponent(form.id)}/responses`}>Ответы</Link>
          {form.status === 'published' && showClose && (
            <button type="button" className="button button-secondary" disabled={busy} onClick={onClose}>Закрыть приём</button>
          )}
        </div>
      </div>
      {notice && <p className="notice notice-success" role="status">{notice}</p>}
      {form.public_id && <PublicLink publicId={form.public_id} />}
      <section className="question-section" aria-labelledby="fixed-questions">
        <h2 id="fixed-questions">Вопросы</h2>
        <ol className="question-list">
          {form.fields.map((field) => (
            <li key={field.id} className="question-card">
              <h3 className="fixed-question-label">{field.label}</h3>
              {field.required && <p className="limit-note">Обязательный вопрос</p>}
              {field.type === 'single_choice'
                ? <ul className="fixed-options">{field.options.map((option) => <li key={option.id}>{option.label}</li>)}</ul>
                : <p className="fixed-options">Текстовый ответ</p>}
            </li>
          ))}
        </ol>
      </section>
    </>
  )
}
