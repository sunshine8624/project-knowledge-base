import { useId, useLayoutEffect, useRef, type ReactNode } from 'react'
import { ExclamationTriangleIcon, TrashIcon } from './icons'

type ConfirmDialogProps = {
  title: string
  description: ReactNode
  confirmLabel: string
  cancelLabel?: string
  destructive?: boolean
  busy?: boolean
  onConfirm: () => void
  onCancel: () => void
  children?: ReactNode
}

export default function ConfirmDialog({ title, description, confirmLabel, cancelLabel = '取消', destructive, busy, onConfirm, onCancel, children }: ConfirmDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const id = useId()
  const Icon = destructive ? TrashIcon : ExclamationTriangleIcon

  useLayoutEffect(() => {
    const dialog = dialogRef.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])

  return <dialog ref={dialogRef} className={`workspace-modal workspace-confirm${destructive ? ' is-destructive' : ''}`}
    role="alertdialog" aria-labelledby={`${id}-title`} aria-describedby={`${id}-description`}
    onCancel={event => { event.preventDefault(); if (!busy) onCancel() }}
    onClick={event => { if (!busy && event.target === event.currentTarget) onCancel() }}>
    <div className="workspace-confirm-body">
      <header><span className="workspace-confirm-icon" aria-hidden="true"><Icon /></span><h2 id={`${id}-title`}>{title}</h2></header>
      <p id={`${id}-description`}>{description}</p>
      {children}
    </div>
    <footer>
      <button type="button" className="workspace-secondary-button" disabled={busy} onClick={onCancel}>{cancelLabel}</button>
      <button type="button" className="workspace-primary-button" disabled={busy} onClick={onConfirm}>{confirmLabel}</button>
    </footer>
  </dialog>
}
