import { useEffect, useId, useRef } from 'react'
import type { ReactNode } from 'react'

const icons = {
  form: <><rect x="5" y="3" width="14" height="18" rx="3" /><path d="M9 8h6m-6 4h6m-6 4h3" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  back: <path d="m12 5-7 7 7 7M5 12h14" />,
  right: <path d="m9 6 6 6-6 6" />,
  up: <path d="m6 11 6-6 6 6M12 5v14" />,
  down: <path d="m6 13 6 6 6-6M12 5v14" />,
  close: <path d="m6 6 12 12M18 6 6 18" />,
  trash: <><path d="M4 7h16m-10 4v5m4-5v5M6 7l1 13h10l1-13M9 7V4h6v3" /></>,
  logout: <path d="M10 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h5m5-4 4-4-4-4m4 4H9" />,
  check: <path d="m5 12 4 4L19 6" />,
}

export function Icon({ name, size = 20 }: { name: keyof typeof icons; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {icons[name]}
    </svg>
  )
}

export function StatusPanel({ children }: { children: ReactNode }) {
  return <div className="status-panel">{children}</div>
}

export function Brand() {
  return <span className="brand"><span className="brand-mark"><Icon name="form" size={22} /></span>Формы</span>
}

export function ConfirmDialog({ title, description, cancel = 'Отмена', confirm, danger, onCancel, onConfirm }: {
  title: string
  description: string
  cancel?: string
  confirm: string
  danger?: boolean
  onCancel: () => void
  onConfirm: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const id = useId()

  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  }, [])

  function dismiss(action: () => void) {
    dialog.current?.close()
    action()
  }

  return (
    <dialog ref={dialog} className="leave-dialog" aria-labelledby={id} aria-describedby={`${id}-description`}
      onCancel={(event) => {
        event.preventDefault()
        dismiss(onCancel)
      }}>
      <h2 id={id}>{title}</h2>
      <p id={`${id}-description`}>{description}</p>
      <div className="dialog-actions">
        <button type="button" className="button button-secondary" autoFocus onClick={() => dismiss(onCancel)}>{cancel}</button>
        <button type="button" className={`button button-${danger ? 'danger' : 'primary'}`}
          onClick={() => dismiss(onConfirm)}>{confirm}</button>
      </div>
    </dialog>
  )
}
