import { useState } from 'react';
const w: any = window; w.__units = w.__units || 'metric';
export function useApp() { const [u, s] = useState(w.__units); return { uid: 'u1', units: u, setUnits: (x: string) => { w.__units = x; s(x); }, email: 'a@b.c' }; }
