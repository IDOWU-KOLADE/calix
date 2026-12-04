'use client';
import { X } from 'lucide-react';
// Bottom sheet using the existing .overlay/.sheet styles.
export default function Sheet({ title, onClose, busy, children }: { title: string; onClose: () => void; busy?: boolean; children: React.ReactNode }) {
  return (<div className="overlay" onClick={busy ? undefined : onClose}><div className="sheet stack" role="dialog" aria-label={title} onClick={e => e.stopPropagation()}>
    <div className="row"><h2 className="grow">{title}</h2><button className="iconbtn" aria-label="Close" disabled={busy} onClick={onClose}><X size={20} strokeWidth={1.5} /></button></div>{children}</div></div>);
}
export const Lbl = ({ id, children }: { id: string; children: React.ReactNode }) => <label className="muted" style={{ fontSize: 12 }} htmlFor={id}>{children}</label>;
