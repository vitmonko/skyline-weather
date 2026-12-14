import {useEffect,useState} from 'react';
import {load,save} from './useSettings';
import type {Cache} from '../api/forecast';
type Phase='loading'|'ready'|'error';
/** A cache saved under an older key, and how to make it safe to show until the first refresh replaces it. */
export interface Legacy<T> { key:string; upgrade:(data:T)=>T; }
/** The current save, else the newest older one (first match in `legacy`) made safe by its upgrade. */
function read<T>(key:string,legacy?:Legacy<T>|Legacy<T>[]):Cache<T>|null{
  const cache=load<Cache<T>|null>(key,null);
  if(cache||!legacy)return cache;
  for(const l of Array.isArray(legacy)?legacy:[legacy]){
    const old=load<Cache<T>|null>(l.key,null);
    if(old)try{return {data:l.upgrade(old.data),updated:old.updated};}catch{return null;}
  }
  return null;
}
/** How long a forecast request may run before it counts as failed. Browsers can leave a stalled request open for
 *  minutes; past this, the page says the forecast is unavailable and offers Retry, and any saved copy stays. */
export const FORECAST_DEADLINE=30_000;
/** A request that gives up after `ms`: the inner request is aborted and the promise rejects with a TimeoutError, so the
 *  hook records a failure. An abort from the caller (a retry, a new place, unmount) still only cancels: it is passed on
 *  to the inner request and never turns into an error that could overwrite a newer answer. */
export function withDeadline<T>(request:(signal:AbortSignal)=>Promise<T>,ms:number){
  return (signal:AbortSignal)=>new Promise<T>((resolve,reject)=>{
    const inner=new AbortController();
    const cancel=()=>inner.abort();
    if(signal.aborted)inner.abort();else signal.addEventListener('abort',cancel,{once:true});
    const timer=setTimeout(()=>{const error=new Error('The request timed out');error.name='TimeoutError';reject(error);inner.abort();},ms);
    request(inner.signal).then(resolve,reject).finally(()=>{clearTimeout(timer);signal.removeEventListener('abort',cancel);});
  });
}
export function useForecast<T>(key:string, request:((signal:AbortSignal)=>Promise<T>)|null, refresh:number, legacy?:Legacy<T>|Legacy<T>[]){
  const [state,setState]=useState<{key:string;cache:Cache<T>|null;phase:Phase}>(()=>({key,cache:read(key,legacy),phase:'loading'}));
  useEffect(()=>{
    if(!request)return;
    const controller=new AbortController();
    setState(previous=>({key,cache:previous.key===key?previous.cache:read(key,legacy),phase:'loading'}));
    request(controller.signal).then(data=>{
      if(controller.signal.aborted)return;
      const cache={data,updated:Date.now()};
      save(key,cache);
      setState({key,cache,phase:'ready'});
    }).catch(()=>{
      if(!controller.signal.aborted)setState(previous=>({...previous,phase:'error'}));
    });
    return ()=>controller.abort();
    // legacy is derived from key, so the key alone decides when to reload.
  },[key,request,refresh]);
  if(state.key!==key)return {cache:read(key,legacy),phase:'loading' as const};
  return state;
}
