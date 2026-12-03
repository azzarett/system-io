import { request } from '../../api'

export type Submission = { id: string; submitted_at: string; answers: Record<string, string> }

export const listResponses = (formId: string, signal: AbortSignal) =>
  request<{ items: Submission[] }>(`/forms/${encodeURIComponent(formId)}/submissions`, { signal })
