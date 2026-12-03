import { useState } from 'react'
import type { FormEvent } from 'react'
import { isStatus, rateLimitMessage } from '../../api'
import { Brand, Icon } from '../../ui'
import { signIn } from './api'
import type { User } from './api'

export function Login({ onSignIn, expired }: { onSignIn: (user: User) => void; expired: boolean }) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const form = new FormData(event.currentTarget)
    setPending(true)
    setError('')
    try {
      onSignIn(await signIn(String(form.get('email')).trim(), String(form.get('password'))))
    } catch (failure) {
      if (isStatus(failure, 429)) setError(rateLimitMessage)
      else if (isStatus(failure, 401) || isStatus(failure, 422)) setError('Проверьте почту и пароль.')
      else setError('Не удалось войти. Попробуйте ещё раз.')
    } finally {
      setPending(false)
    }
  }

  return (
    <main className="login-layout">
      <section className="login-panel">
        <Brand />
        <div className="login-card">
          <h1>Вход в кабинет</h1>
          {expired && <p className="login-note">Сессия завершилась. Войдите снова.</p>}
          <form className="login-form" onSubmit={submit} aria-busy={pending}>
            <label className="field">
              <span>Электронная почта</span>
              <input name="email" type="email" autoComplete="username" required placeholder="name@example.com" />
            </label>
            <label className="field">
              <span>Пароль</span>
              <input name="password" type="password" autoComplete="current-password" required />
            </label>
            {error && <p className="error-text" role="alert">{error}</p>}
            <button className="button button-primary" disabled={pending} type="submit">
              {pending ? 'Входим…' : 'Войти'}
              <Icon name="right" size={17} />
            </button>
          </form>
        </div>
      </section>
      <div className="login-illustration" aria-hidden="true">
        <div className="paper paper-back" />
        <div className="paper paper-front">
          <div className="paper-icon"><Icon name="form" size={28} /></div>
          <div className="paper-heading" />
          <div className="paper-line paper-line-short" />
          <div className="paper-option"><i /><span /></div>
          <div className="paper-option paper-option-selected"><Icon name="check" size={14} /><span /></div>
          <div className="paper-option"><i /><span /></div>
          <div className="paper-line paper-line-long" />
          <div className="paper-input" />
        </div>
      </div>
    </main>
  )
}
