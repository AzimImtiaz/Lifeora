import { X } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { userMessage } from '../lib/useRemote'

/** While `locked`, the dialog stays open, so nobody misses how something important ended. */
export function Modal({ title, onClose, locked = false, children }: { title: string; onClose: () => void; locked?: boolean; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const element = dialog.current
    if (!element || element.open) return
    element.showModal()
    element.querySelector<HTMLElement>('form :is(input:not([type=hidden]), select, textarea)')?.focus()
  }, [])
  return (
    <dialog className="modal" ref={dialog} aria-label={title} onCancel={(event) => locked && event.preventDefault()} onClose={() => (locked ? dialog.current?.showModal() : onClose())}>
      <div className="modal-head">
        <h2>{title}</h2>
        <button className="icon-button" type="button" onClick={onClose} disabled={locked} aria-label="Close">
          <X aria-hidden="true" />
        </button>
      </div>
      {children}
    </dialog>
  )
}

/** A button that opens a dialog. The content gets a function that closes it. */
export function ModalButton({ label, title, className = 'button', ariaLabel, startOpen = false, children }: { label: ReactNode; title: string; className?: string; ariaLabel?: string; startOpen?: boolean; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(startOpen)
  const close = () => setOpen(false)
  return (
    <>
      <button className={className} type="button" aria-label={ariaLabel} onClick={() => setOpen(true)}>
        {label}
      </button>
      {open && (
        <Modal title={title} onClose={close}>
          {children(close)}
        </Modal>
      )}
    </>
  )
}

export function ConfirmButton({ label, title, message, ariaLabel, className, onConfirm }: { label: ReactNode; title: string; message: string; ariaLabel?: string; className?: string; onConfirm: () => Promise<void> }) {
  return (
    <ModalButton label={label} title={title} ariaLabel={ariaLabel} className={className}>
      {(close) => <Confirm message={message} label={title} close={close} onConfirm={onConfirm} />}
    </ModalButton>
  )
}

function Confirm({ message, label, close, onConfirm }: { message: string; label: string; close: () => void; onConfirm: () => Promise<void> }) {
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string>()
  const confirm = async () => {
    setBusy(true)
    setFailure(undefined)
    try {
      await onConfirm()
      close()
    } catch (error) {
      setFailure(userMessage(error))
      setBusy(false)
    }
  }
  return (
    <div className="form">
      <p>{message}</p>
      {failure && (
        <p className="error" role="alert">
          {failure}
        </p>
      )}
      <div className="actions">
        <button className="button danger" type="button" disabled={busy} onClick={confirm}>
          {label}
        </button>
        <button className="button" type="button" onClick={close}>
          Cancel
        </button>
      </div>
    </div>
  )
}
