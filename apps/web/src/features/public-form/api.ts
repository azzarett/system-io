import { request } from '../../api'
import type { DraftContent } from '../forms/api'

export type PublicForm = DraftContent
export type Answers = Record<string, string>
export const textAnswerLimit = 2000

export const getPublicForm = (id: string, signal: AbortSignal) =>
  request<PublicForm>(`/public/forms/${encodeURIComponent(id)}`, { signal, credentials: 'omit' })

export const submitAnswers = (id: string, answers: Answers) =>
  request<{ received: true }>(`/public/forms/${encodeURIComponent(id)}/submissions`, {
    method: 'POST',
    body: { answers },
    credentials: 'omit',
  })
