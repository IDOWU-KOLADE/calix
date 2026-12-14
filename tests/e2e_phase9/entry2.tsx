import React from 'react'; import { createRoot } from 'react-dom/client';
import DayComposer from '@/components/DayComposer'; import { DayDraft, dayProblem } from '@/lib/blocks';
const ex=(n:string)=>({id:n,name:n,type:'reps' as const,sets:[10],rest:null,notes:''});
const W=(id:string,name:string,n=1)=>({id,name,notes:'',exercises:Array.from({length:n},(_,i)=>ex('E'+i))});
const ws=[W('a','LEG A',3),W('b','LEG B'),W('c','CORE A',2),W('d','PUSH A',0),W('e','LEG AB',1)];
const App=()=>{const [d,setD]=React.useState<DayDraft>({rest:false,ids:[],text:''});const [show,setShow]=React.useState(false);
 (window as any).__d=d; return <div><DayComposer label="Tuesday" draft={d} onChange={setD} workouts={ws} showError={show}/><button id="chk" onClick={()=>setShow(true)}>check</button><span id="state">{JSON.stringify(d)}</span><span id="prob">{String(dayProblem(d,ws))}</span></div>};
createRoot(document.getElementById('r')!).render(<App/>);
