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
