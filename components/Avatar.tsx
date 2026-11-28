import { User } from 'lucide-react';
// Clean circular avatar. No picture -> the default profile silhouette.
export default function Avatar({ url, size = 44, loading = false }: { url: string | null; size?: number; loading?: boolean }) {
  return (<span className={'avatar' + (loading ? ' loading' : '')} style={{ width: size, height: size }} role="img" aria-label={url ? 'Your profile picture' : 'Default profile picture'}>
    {url ? <img src={url} alt="" draggable={false} /> : <User size={Math.round(size * 0.5)} strokeWidth={1.5} />}
  </span>);
}
