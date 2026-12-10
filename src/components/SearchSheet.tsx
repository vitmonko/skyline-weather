import {useEffect,useRef,useState} from 'react';
import {localPlaces,searchPlaces,type Place} from '../api/places';
import {useGeolocation} from '../hooks/useGeolocation';
import type {Settings} from '../hooks/useSettings';
import {Icon} from './Icon';
import {t} from '../i18n';

function Sheet({title,close,children}:{title:string;close:()=>void;children:React.ReactNode}){
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    dialog.current?.showModal();
  },[]);
  return <dialog ref={dialog} className="sheet" aria-labelledby="sheet-title" onCancel={event=>{event.preventDefault();close();}} onClick={event=>{if(event.target===event.currentTarget)close();}}>
    <div className="sheet-body"><div className="sheet-title"><h2 id="sheet-title">{title}</h2><button className="icon-button" aria-label={t('Close dialog')} onClick={close}><Icon name="close"/></button></div>{children}</div>
  </dialog>;
}
export function SearchSheet({close,onSelect,saved,setSaved}:{close:()=>void;onSelect:(place:Place)=>void;saved:Place[];setSaved:(places:Place[])=>void}){
  const [query,setQuery]=useState('');
  const [results,setResults]=useState<Place[]>([]);
  const [status,setStatus]=useState('');
  const [failed,setFailed]=useState(false);
  const [attempt,setAttempt]=useState(0);
  const {locate,locating,locationError}=useGeolocation();
  const select=(place:Place)=>{onSelect(place);close();};
  useEffect(()=>{
    const text=query.trim();
    setFailed(false);
    if(text.length<2){setResults([]);setStatus('');return;}
    const controller=new AbortController();
    setResults(localPlaces(text));setStatus(t('Searching…'));
    const timer=window.setTimeout(async()=>{
      try{const matches=await searchPlaces(text,controller.signal);if(!controller.signal.aborted){setResults(matches);setStatus(matches.length?'':t('No Lithuanian cities found.'));}}
      catch{if(!controller.signal.aborted){setFailed(true);setStatus(t('Online search is unavailable. Choose a listed city or try again.'));}}
    },280);
    return ()=>{clearTimeout(timer);controller.abort();};
  },[query,attempt]);
  function move(index:number,offset:number){
    const changed=[...saved];
    [changed[index],changed[index+offset]]=[changed[index+offset],changed[index]];
    setSaved(changed);
  }
  return <Sheet title={t('Locations')} close={close}>
    <label className="search-field"><Icon name="search"/><input autoFocus value={query} onChange={event=>setQuery(event.target.value)} placeholder={t('Search Lithuanian cities')} aria-label={t('Search Lithuanian cities')}/></label>
    <button className="locate-button" disabled={locating} onClick={()=>locate(select)}><Icon name="locate"/> {locating?t('Finding location…'):t('Use my location')}</button>
    {locationError&&<p className="sheet-status" role="status">{locationError}</p>}
    {query.trim().length>=2?<><p className="sheet-status" role="status">{status}{failed&&<> <button className="text-button" onClick={()=>setAttempt(value=>value+1)}>{t('Try again')}</button></>}</p><ul className="place-list">{results.map(place=><li key={place.id}><button className="place-result" onClick={()=>select(place)}>{place.name}{place.region&&<small>{place.region}</small>}</button></li>)}</ul></>:<>
    <h3 className="eyebrow">{t('Saved locations')}</h3>
    {saved.length===0?<p className="sheet-status">{t('Save a city with the star beside its forecast.')}</p>:<ul className="place-list">{saved.map((place,i)=><li key={place.id}>
      <button className="place-result" onClick={()=>select(place)}>{place.name}</button>
      <button className="icon-button" aria-label={t('Move {name} up',{name:place.name})} disabled={i===0} onClick={()=>move(i,-1)}><Icon name="arrow" size={16}/></button>
      <button className="icon-button down" aria-label={t('Move {name} down',{name:place.name})} disabled={i===saved.length-1} onClick={()=>move(i,1)}><Icon name="arrow" size={16}/></button>
      <button className="icon-button" aria-label={t('Remove {name}',{name:place.name})} onClick={()=>setSaved(saved.filter(city=>city.id!==place.id))}><Icon name="close" size={16}/></button>
    </li>)}</ul>}
    </>}
  </Sheet>;
}
const fields:{[K in keyof Settings]-?:{label:string;choices:Record<string,string>}}={
  lang:{label:'Language',choices:{en:'English',lt:'Lietuvių'}},
  temperature:{label:'Temperature',choices:{C:'Celsius (°C)',F:'Fahrenheit (°F)'}},
  wind:{label:'Wind speed',choices:{'km/h':'km/h',mph:'mph','m/s':'m/s'}},
  clock:{label:'Clock',choices:{'24':'24 hours','12':'12 hours'}},
  theme:{label:'Appearance',choices:{auto:'Automatic',light:'Light',dark:'Dark'}}
};
export function SettingsSheet({settings,setSettings,close}:{settings:Settings;setSettings:(value:Settings)=>void;close:()=>void}){
  return <Sheet title={t('Settings')} close={close}>{(Object.keys(fields) as (keyof Settings)[]).map(key=><label className="settings-row" key={key}><span>{t(fields[key].label)}</span><select value={settings[key]??'en'} onChange={event=>setSettings({...settings,[key]:event.target.value})}>{Object.entries(fields[key].choices).map(([value,label])=><option key={value} value={value}>{key==='lang'||key==='wind'?label:t(label)}</option>)}</select></label>)}</Sheet>;
}
