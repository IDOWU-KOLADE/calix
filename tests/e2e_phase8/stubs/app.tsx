import React from 'react';
const st:any={defaults:{set:90,exercise:120},displayName:'',uid:'u1',email:'a@b.c',routine:[{kind:'workout',name:'Push'},{kind:'rest'},{kind:'rest'},{kind:'rest'},{kind:'rest'},{kind:'rest'},{kind:'rest'}],
 workouts:[{id:'w1',name:'Push',notes:'',exercises:[{id:'e',name:'Push-ups',type:'reps',sets:[10,10],rest:null,notes:''}]}],
 setRestDefaults:(a:number,b:number)=>{(window as any).__rest=[a,b]; st.defaults={set:a,exercise:b}; (window as any).__rerender?.()},setDisplayName:async(n:string)=>{(window as any).__name=n}};
export const useApp=()=>st;
