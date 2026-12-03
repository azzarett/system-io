import { request } from '../../api'

export const limits = { title: 120, label: 200, option: 100, fields: 30, options: 20 }

type Option = { id: string; label: string }

type QuestionData = { id: string; label: string; required: boolean }

export type Question = QuestionData & (
  | { type: 'text' }
  | { type: 'single_choice'; options: Option[] }
)

export type FormStatus = 'draft' | 'published' | 'closed'
export type FormSummary = { id: string; title: string; status: FormStatus; updated_at: string }
export type DraftContent = { title: string; fields: Question[] }
export type OwnerForm = FormSummary & DraftContent & {
  public_id: string | null
  published_at: string | null
  closed_at: string | null
}

export const listForms = (signal: AbortSignal) =>
  request<{ items: FormSummary[] }>('/forms', { signal })

export const createForm = () =>
  request<OwnerForm>('/forms', { method: 'POST', body: {} })

export const getForm = (id: string, signal?: AbortSignal) =>
  request<OwnerForm>(`/forms/${encodeURIComponent(id)}`, { signal })

export const saveForm = (id: string, content: DraftContent) =>
  request<OwnerForm>(`/forms/${encodeURIComponent(id)}`, { method: 'PUT', body: content })

export const transitionForm = (id: string, action: 'publish' | 'close') =>
  request<OwnerForm>(`/forms/${encodeURIComponent(id)}/${action}`, { method: 'POST', body: {} })

export const formName = (title: string) => title.trim() || 'Без названия'
