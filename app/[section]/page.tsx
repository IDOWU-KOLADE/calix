import Shell from '@/components/Shell';
const INFO: Record<string, [string, string]> = {
  schedule: ['Schedule', 'Phase 6'], progress: ['Progress', 'Phase 7'], history: ['History', 'Phase 7'],
};
export const dynamicParams = false;
export function generateStaticParams() { return Object.keys(INFO).map(section => ({ section })); }
export default function Section({ params }: { params: { section: string } }) {
  const [title, phase] = INFO[params.section];
  return (<Shell><h1>{title}</h1>
    <div className="sec card"><p className="muted">Not built yet. This section arrives in {phase}.</p></div></Shell>);
}
