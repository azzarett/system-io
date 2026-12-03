import type { FormStatus } from './api'

export function FormStatusBadge({ status }: { status: FormStatus }) {
  return (
    <span className={`badge badge-${status}`}><span />{{
      draft: 'Черновик',
      published: 'Опубликована',
      closed: 'Приём завершён',
    }[status]}</span>
  )
}
