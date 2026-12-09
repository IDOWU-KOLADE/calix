const rows:any={workout_sessions:[],session_exercises:[],session_sets:[]};
const q=(t:string)=>{const o:any={select:()=>o,order:()=>o,range:()=>Promise.resolve({data:rows[t]??[],error:null}),eq:()=>o,delete:()=>o,upsert:()=>Promise.resolve({error:null}),update:()=>o,then:(f:any)=>f({data:[],error:null})};return o;};
export const configured=true;
export const supabase:any={from:q,rpc:(n:string,a:any)=>{(window as any).__rpc=(window as any).__rpc||[];(window as any).__rpc.push([n,a]);return Promise.resolve({error:null,data:null})},
 storage:{from:()=>({list:()=>Promise.resolve({data:[{name:'1.jpg'}],error:null}),remove:(p:any)=>{(window as any).__rm=p;return Promise.resolve({error:null})}})},auth:{signOut:()=>Promise.resolve({})}};
