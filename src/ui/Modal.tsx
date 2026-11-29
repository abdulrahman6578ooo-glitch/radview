import { ReactNode } from 'react'
import { Icon } from './Icon'
export function Modal({ title, onClose, children, width }: { title: string; onClose: () => void; children: ReactNode; width?: number }) {
  return (
    <div className="modal-bg" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" style={width ? { width } : undefined}>
        <h3>
          <span>{title}</span>
          <button className="ib" onClick={onClose} title="Close"><Icon name="x" /></button>
        </h3>
        <div className="body">{children}</div>
      </div>
    </div>
  )
}
export function Confirm({ title, text, ok, onOk, onCancel }: { title: string; text: string; ok: string; onOk: () => void; onCancel: () => void }) {
  return (
    <Modal title={title} onClose={onCancel} width={420}>
      <p style={{ marginTop: 0 }}>{text}</p>
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <button className="btn" onClick={onCancel}>Cancel</button>
        <button className="btn pri danger" onClick={onOk}>{ok}</button>
      </div>
    </Modal>
  )
}
