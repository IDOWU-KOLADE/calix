import { createRoot } from 'react-dom/client';
import History from '/home/claude/p6/calix/app/history/page';
import Progress from '/home/claude/p6/calix/app/progress/page';
const page = new URLSearchParams(location.search).get('page');
createRoot(document.getElementById('r')!).render(page === 'history' ? <History /> : <Progress />);
