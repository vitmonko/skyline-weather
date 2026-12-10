import {placeZone,type Place} from './places';

/** Independent global/regional models served by Open-Meteo. Comparing them shows how certain the forecast is. */
export const models = [
  {id:'ecmwf_ifs025', label:'ECMWF IFS', provider:'European Centre (ECMWF)'},
  {id:'icon_eu', label:'ICON-EU', provider:'Deutscher Wetterdienst (DWD)'},
  {id:'gfs_seamless', label:'GFS', provider:'NOAA, United States'},
  {id:'metno_seamless', label:'MET Nordic', provider:'MET Norway'},
] as const;
export type ModelId = typeof models[number]['id'];
export interface ModelSeries { id:ModelId; hours:{time:number;temp:number;precip:number}[]; }
export interface Ensemble { models:ModelSeries[]; }

export async function fetchEnsemble(place:Place,signal:AbortSignal):Promise<Ensemble>{
  const params=new URLSearchParams({
    latitude:String(place.lat),longitude:String(place.lon),hourly:'temperature_2m,precipitation',
    models:models.map(m=>m.id).join(','),forecast_days:'3',timeformat:'unixtime',timezone:placeZone(place),
  });
  const response=await fetch('https://api.open-meteo.com/v1/forecast?'+params,{signal});
  if(!response.ok)throw new Error('Model comparison unavailable');
  const raw=await response.json() as {hourly:Record<string,(number|null)[]>&{time:number[]}};
  const series=models.map(({id})=>{
    const temps=raw.hourly['temperature_2m_'+id]??[],precip=raw.hourly['precipitation_'+id]??[];
    return {id,hours:raw.hourly.time.map((time,i)=>({time,temp:temps[i]??NaN,precip:precip[i]??NaN})).filter(h=>Number.isFinite(h.temp))};
  }).filter(s=>s.hours.length>0);
  if(series.length<2)throw new Error('Too few models');
  return {models:series};
}

export interface ModelSummary { id:ModelId; label:string; provider:string; high:number; low:number; precip:number; }
export interface Agreement {
  /** Per hour: min/median/max across models, for the spread band. */
  band:{time:number;min:number;median:number;max:number}[];
  /** Mean of (max − min) over the window, °C. */
  spread:number;
  confidence:'High'|'Medium'|'Low';
  wetModels:number;
  summaries:ModelSummary[];
}
const median=(values:number[])=>{const s=[...values].sort((a,b)=>a-b),m=s.length>>1;return s.length%2?s[m]:(s[m-1]+s[m])/2;};

/** Summarise the next `span` hours from `now` (unix seconds). */
export function agreement(ensemble:Ensemble,now:number,span=24):Agreement|null{
  const start=Math.floor(now/3600)*3600;
  const windows=ensemble.models.map(m=>({id:m.id,hours:m.hours.filter(h=>h.time>=start).slice(0,span)})).filter(m=>m.hours.length>=Math.min(12,span));
  if(windows.length<2)return null;
  const times=windows[0].hours.map(h=>h.time);
  const band=times.map(time=>{
    const values=windows.map(m=>m.hours.find(h=>h.time===time)?.temp).filter((v):v is number=>Number.isFinite(v));
    return {time,min:Math.min(...values),median:median(values),max:Math.max(...values)};
  });
  const spread=band.reduce((sum,b)=>sum+(b.max-b.min),0)/band.length;
  const summaries=windows.map(m=>{
    const meta=models.find(x=>x.id===m.id)!;
    return {id:m.id,label:meta.label,provider:meta.provider,high:Math.max(...m.hours.map(h=>h.temp)),low:Math.min(...m.hours.map(h=>h.temp)),precip:m.hours.reduce((s,h)=>s+(Number.isFinite(h.precip)?h.precip:0),0)};
  });
  return {band,spread,confidence:spread<=1.5?'High':spread<=3?'Medium':'Low',wetModels:summaries.filter(s=>s.precip>=0.5).length,summaries};
}
