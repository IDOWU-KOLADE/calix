'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Minus, Plus, X } from 'lucide-react';
import { clampPos, sourceRect } from '@/lib/avatar';
const VIEW = 280, OUT = 512, MAX_ZOOM = 4;   // on-screen circle, saved picture size, zoom range (1 = photo just covers the circle)
type Pt = { x: number; y: number };
export default function AvatarCropper({ file, onCancel, onSave }: { file: File; onCancel: () => void; onSave: (b: Blob) => Promise<void> }) {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [zoom, setZoom] = useState(1); const [pos, setPos] = useState<Pt>({ x: 0, y: 0 });
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const url = useMemo(() => URL.createObjectURL(file), [file]);
  const box = useRef<HTMLDivElement>(null); const pointers = useRef(new Map<number, Pt>()); const pinch = useRef<{ d: number; z: number } | null>(null);
  const live = useRef({ zoom: 1, pos: { x: 0, y: 0 } }); live.current = { zoom, pos };
  useEffect(() => { const i = new Image(); i.onload = () => setImg(i); i.onerror = () => setErr('This image couldn’t be read. Try a JPG, PNG or WebP photo.'); i.src = url; return () => URL.revokeObjectURL(url); }, [url]);
  const base = img ? Math.max(VIEW / img.naturalWidth, VIEW / img.naturalHeight) : 1, scale = base * zoom;
  const setZ = (z: number) => { if (!img) return; const nz = Math.min(MAX_ZOOM, Math.max(1, z)); setZoom(nz); setPos(p => clampPos(img.naturalWidth, img.naturalHeight, VIEW, base * nz, p)); };
  const move = (dx: number, dy: number) => { if (!img) return; setPos(p => clampPos(img.naturalWidth, img.naturalHeight, VIEW, scale, { x: p.x + dx, y: p.y + dy })); };
  useEffect(() => {          // mouse wheel zoom (needs a non-passive listener so the page does not scroll)
    const el = box.current; if (!el || !img) return;
    const h = (e: WheelEvent) => { e.preventDefault(); const d = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY; setZ(live.current.zoom * Math.exp(-d * 0.0015)); };   // proportional: a mouse notch (about 100) is a clear step, trackpad flicks are smooth
    el.addEventListener('wheel', h, { passive: false }); return () => el.removeEventListener('wheel', h);
  }, [img]);   // eslint-disable-line react-hooks/exhaustive-deps
  const down = (e: React.PointerEvent) => { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (pointers.current.size === 2) { const [a, b] = [...pointers.current.values()]; pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y), z: zoom }; } };
  const mv = (e: React.PointerEvent) => {
    const p = pointers.current.get(e.pointerId); if (!p) return;
    if (pointers.current.size === 2 && pinch.current) { pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); const [a, b] = [...pointers.current.values()]; setZ(pinch.current.z * Math.hypot(a.x - b.x, a.y - b.y) / pinch.current.d); return; }
    move(e.clientX - p.x, e.clientY - p.y); pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
  };
  const up = (e: React.PointerEvent) => { pointers.current.delete(e.pointerId); if (pointers.current.size < 2) pinch.current = null; };
  const key = (e: React.KeyboardEvent) => { const s = 12; if (e.key === 'ArrowLeft') move(-s, 0); else if (e.key === 'ArrowRight') move(s, 0); else if (e.key === 'ArrowUp') move(0, -s); else if (e.key === 'ArrowDown') move(0, s); else if (e.key === '+' || e.key === '=') setZ(zoom + 0.25); else if (e.key === '-') setZ(zoom - 0.25); else return; e.preventDefault(); };
  async function save() {
    if (!img || busy) return; setBusy(true); setErr('');
    try {
      const r = sourceRect(img.naturalWidth, img.naturalHeight, VIEW, scale, pos);
      const c = document.createElement('canvas'); c.width = c.height = OUT; const g = c.getContext('2d')!; g.imageSmoothingQuality = 'high';
      g.drawImage(img, r.sx, r.sy, r.size, r.size, 0, 0, OUT, OUT);
      const blob = await new Promise<Blob | null>(res => c.toBlob(res, 'image/jpeg', 0.9));
      if (!blob) throw new Error('Could not prepare the image.');
      await onSave(blob);
    } catch (e: any) { setErr(e?.message || 'Could not save the picture.'); setBusy(false); }
  }
  return (<div className="overlay" onClick={busy ? undefined : onCancel}>
    <div className="sheet stack" role="dialog" aria-label="Adjust profile picture" onClick={e => e.stopPropagation()}>
      <div className="row"><h2 className="grow">Adjust your picture</h2><button className="iconbtn" aria-label="Close" disabled={busy} onClick={onCancel}><X size={20} strokeWidth={1.5} /></button></div>
      <p className="muted" style={{ fontSize: 13 }}>Drag to move the photo and zoom to resize it. The circle is what everyone sees.</p>
      <div className="crop" ref={box} tabIndex={0} aria-label="Photo position. Use arrow keys to move, plus and minus to zoom."
        onPointerDown={down} onPointerMove={mv} onPointerUp={up} onPointerCancel={up} onKeyDown={key}>
        {img && <img src={url} alt="" draggable={false} style={{ width: img.naturalWidth * scale, height: img.naturalHeight * scale, left: VIEW / 2 + pos.x, top: VIEW / 2 + pos.y, transform: 'translate(-50%,-50%)' }} />}
        {!img && !err && <span className="muted" style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center' }}>Loading photo…</span>}
        <div className="mask" />
      </div>
      <div className="zoom">
        <button className="iconbtn" aria-label="Zoom out" disabled={!img || busy || zoom <= 1} onClick={() => setZ(zoom - 0.25)}><Minus size={18} strokeWidth={1.5} /></button>
        <input type="range" aria-label="Zoom" min={1} max={MAX_ZOOM} step={0.01} value={zoom} disabled={!img || busy} onChange={e => setZ(Number(e.target.value))} />
        <button className="iconbtn" aria-label="Zoom in" disabled={!img || busy || zoom >= MAX_ZOOM} onClick={() => setZ(zoom + 0.25)}><Plus size={18} strokeWidth={1.5} /></button>
      </div>
      {err && <p role="alert" className="err">{err}</p>}
      <button className="btn primary" disabled={!img || busy} onClick={save}>{busy ? 'Saving…' : err && img ? 'Try again' : 'Save picture'}</button>
      <button className="btn" disabled={busy} onClick={onCancel}>Cancel</button>
    </div></div>);
}
