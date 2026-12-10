import {useEffect,useState} from 'react';
export interface Settings { temperature:'C'|'F'; wind:'km/h'|'mph'|'m/s'; clock:'24'|'12'; theme:'auto'|'light'|'dark'; lang?:'en'|'lt'; }
/** Lithuanian by default when the browser prefers it. */
const browserLang:'en'|'lt'=typeof navigator!=='undefined'&&navigator.language?.toLowerCase().startsWith('lt')?'lt':'en';
export const defaults:Settings={temperature:'C',wind:'km/h',clock:'24',theme:'auto',lang:browserLang};
export function load<T>(key:string,fallback:T):T {
  try {const value=localStorage.getItem('skyline:'+key);return value?JSON.parse(value) as T:fallback;} catch{return fallback;}
}
export function save<T>(key:string,value:T) {try{localStorage.setItem('skyline:'+key,JSON.stringify(value));}catch{/* Storage may be disabled or full. */}}
export function useStored<T>(key:string,initial:T){
  const [value,setValue]=useState(()=>load(key,initial));
  useEffect(()=>{save(key,value);},[key,value]);
  return [value,setValue] as const;
}
export function useSettings(){return useStored('settings',defaults);}
