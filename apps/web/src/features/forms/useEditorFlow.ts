import { useState } from 'react'
import { ApiError, isStatus, rateLimitMessage } from '../../api'
import { getForm, saveForm, transitionForm } from './api'
import type { DraftContent, OwnerForm } from './api'
import { mapEditorIssues } from './editorIssues'

type Action = 'publish' | 'close'
type Problem = { message: string; expired?: boolean; issues?: Record<string, string> }

function contentOf({ title, fields }: DraftContent): DraftContent {
  return { title, fields }
}

export function useEditorFlow(initialForm: OwnerForm) {
  const [form, setForm] = useState(initialForm)
  const [content, setContent] = useState(contentOf(initialForm))
  const [pending, setPending] = useState<'save' | Action | 'check' | null>(null)
  const [statusUnconfirmed, setStatusUnconfirmed] = useState(false)
  const [problem, setProblem] = useState<Problem | null>(null)
  const [notice, setNotice] = useState('')
  const dirty = JSON.stringify(content) !== JSON.stringify(contentOf(form))

  function applyForm(next: OwnerForm) {
    setForm(next)
    setContent(contentOf(next))
  }

  function edit(next: DraftContent) {
    setNotice('')
    if (problem?.issues) setProblem(null)
    setContent(next)
  }

  function showFailure(failure: unknown, message: string, snapshot: DraftContent) {
    if (isStatus(failure, 401)) {
      setProblem({ message: 'Сессия завершилась.', expired: true })
    } else if (isStatus(failure, 404)) {
      setProblem({ message: 'Форма недоступна.' })
    } else if (isStatus(failure, 429)) {
      setProblem({ message: rateLimitMessage })
    } else if (failure instanceof ApiError && failure.status === 422) {
      setProblem({ message: 'Проверьте название формы и вопросы.', issues: mapEditorIssues(failure.issues, snapshot) })
    } else {
      setProblem({ message })
    }
  }

  async function save() {
    if (pending || !dirty || form.status !== 'draft') return
    const snapshot = content
    setPending('save')
    setProblem(null)
    setNotice('')
    try {
      applyForm(await saveForm(form.id, snapshot))
      setNotice('Черновик сохранён')
    } catch (failure) {
      showFailure(failure, isStatus(failure, 409)
        ? 'Статус формы изменился. Ваши правки остались на странице.'
        : 'Не удалось сохранить черновик. Попробуйте ещё раз.', snapshot)
    } finally {
      setPending(null)
    }
  }

  function reportStatus(next: OwnerForm) {
    setNotice({
      draft: 'Форма остаётся черновиком.',
      published: 'Форма опубликована. Приём ответов открыт.',
      closed: 'Приём ответов завершён.',
    }[next.status])
  }

  async function readStatus() {
    try {
      const next = await getForm(form.id)
      applyForm(next)
      reportStatus(next)
      setStatusUnconfirmed(false)
    } catch (failure) {
      showFailure(failure, 'Не удалось подтвердить статус формы. Проверьте его ещё раз.', content)
      setStatusUnconfirmed(true)
    }
  }

  async function transition(action: Action) {
    const expectedStatus = action === 'publish' ? 'draft' : 'published'
    if (pending || dirty || statusUnconfirmed || form.status !== expectedStatus) return
    setPending(action)
    setProblem(null)
    setNotice('')
    try {
      const next = await transitionForm(form.id, action)
      applyForm(next)
      reportStatus(next)
    } catch (failure) {
      if (!(failure instanceof ApiError) || failure.status === 409 || failure.status >= 500) {
        setPending('check')
        await readStatus()
      } else {
        showFailure(failure, action === 'publish'
          ? 'Не удалось опубликовать форму.'
          : 'Не удалось закрыть приём.', contentOf(form))
      }
    } finally {
      setPending(null)
    }
  }

  async function checkStatus() {
    if (pending || !statusUnconfirmed) return
    setPending('check')
    setProblem(null)
    await readStatus()
    setPending(null)
  }

  return { form, content, dirty, pending, statusUnconfirmed, problem, notice, edit, save, transition, checkStatus }
}
