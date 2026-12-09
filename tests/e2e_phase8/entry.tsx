import React from 'react'; import { createRoot } from 'react-dom/client';
import AudioSettings from '@/components/AudioSettings'; import NotificationSettings from '@/components/NotificationSettings';
import { WorkoutDefaults, DeleteCard, DataCard, InstallCard, NameCard } from '@/components/ProfileExtras';
const App=()=>{const [,f]=React.useState(0);(window as any).__rerender=()=>f(n=>n+1);return <div><NameCard/><InstallCard/><AudioSettings/><NotificationSettings/><WorkoutDefaults/><DataCard/><DeleteCard/></div>};
createRoot(document.getElementById('r')!).render(<App/>);
