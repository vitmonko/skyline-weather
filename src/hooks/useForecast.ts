import {useEffect,useState} from 'react';
import {load,save} from './useSettings';
import type {Cache} from '../api/forecast';
type Phase='loading'|'ready'|'error';
export function useForecast<T>(key:string, request:((signal:AbortSignal)=>Promise<T>)|null, refresh:number){
  const [state,setState]=useState<{key:string;cache:Cache<T>|null;phase:Phase}>(()=>({key,cache:load(key,null),phase:'loading'}));
  useEffect(()=>{
    if(!request)return;
    const controller=new AbortController();
    setState(previous=>({key,cache:previous.key===key?previous.cache:load(key,null),phase:'loading'}));
    request(controller.signal).then(data=>{
      if(controller.signal.aborted)return;
      const cache={data,updated:Date.now()};
      save(key,cache);
      setState({key,cache,phase:'ready'});
    }).catch(()=>{
      if(!controller.signal.aborted)setState(previous=>({...previous,phase:'error'}));
    });
    return ()=>controller.abort();
  },[key,request,refresh]);
  if(state.key!==key)return {cache:load<Cache<T>|null>(key,null),phase:'loading' as const};
  return state;
}
