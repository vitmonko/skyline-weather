import {placeZone,type Place} from './places';
import {sampleIndex,startLabelled} from './forecast';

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
  return decodeEnsemble(await response.json() as RawEnsemble);
}
export type RawEnsemble={hourly:Record<string,(number|null)[]>&{time:number[]}};
/** Temperature is instantaneous; precipitation is the provider's sum over the hour *ending* at each timestamp, so each
 *  sample reads the bucket stamped one hour later (NaN, never 0, when that bucket is missing). */
export function decodeEnsemble(raw:RawEnsemble):Ensemble{
  const next=startLabelled(raw.hourly.time);
  const series=models.map(({id})=>{
    const temps=raw.hourly['temperature_2m_'+id]??[],precip=raw.hourly['precipitation_'+id]??[];
    return {id,hours:raw.hourly.time.map((time,i)=>({time,temp:temps[i]??NaN,precip:next[i]<0?NaN:precip[next[i]]??NaN})).filter(h=>Number.isFinite(h.temp))};
  }).filter(s=>s.hours.length>0);
  if(series.length<2)throw new Error('Too few models');
  return {models:series};
}

/** `precip` is null when the model's precipitation is incomplete for the window, so it is not counted. */
export interface ModelSummary { id:ModelId; label:string; provider:string; high:number; low:number; precip:number|null; }
export interface Agreement {
  /** The one range every row covers: `hours` consecutive hourly samples from `from` to `to` (unix seconds). */
  from:number; to:number; hours:number;
  /** Per hour: min/median/max across models, for the spread band. */
  band:{time:number;min:number;median:number;max:number}[];
  /** Mean of (max − min) over the window, °C. */
  spread:number;
  /** Temperature agreement only; precipitation is summarised separately below. */
  confidence:'High'|'Medium'|'Low';
  wetModels:number;
  /** Models with complete precipitation for the window. */
  rainModels:number;
  summaries:ModelSummary[];
}
const median=(values:number[])=>{const s=[...values].sort((a,b)=>a-b),m=s.length>>1;return s.length%2?s[m]:(s[m-1]+s[m])/2;};

/** Summarise up to `span` hours from the one under way at `now` (unix seconds). Every model is compared over the same
 *  unbroken run of hours; when fewer than `span` are shared, the result says so in `hours` rather than claiming the span. */
export function agreement(ensemble:Ensemble,now:number,span=24):Agreement|null{
  const minimum=Math.min(12,span);
  const first=ensemble.models[0]?.hours??[];
  const i0=sampleIndex(first,now);if(i0<0)return null;
  const start=first[i0].time;
  const expected=Array.from({length:span},(_,k)=>start+k*3600);
  const temp=(m:ModelSeries,time:number)=>m.hours.find(h=>h.time===time);
  // Models that miss the first hours entirely drop out; the rest share the longest run every one of them covers.
  const usable=ensemble.models.filter(m=>expected.slice(0,minimum).every(time=>temp(m,time)));
  if(usable.length<2)return null;
  let n=0;while(n<span&&usable.every(m=>temp(m,expected[n])))n++;
  if(n<minimum)return null;
  const times=expected.slice(0,n);
  const windows=usable.map(m=>({id:m.id,hours:times.map(time=>temp(m,time)!)}));
  const band=times.map((time,k)=>{
    const values=windows.map(m=>m.hours[k].temp);
    return {time,min:Math.min(...values),median:median(values),max:Math.max(...values)};
  });
  const spread=band.reduce((sum,b)=>sum+(b.max-b.min),0)/band.length;
  const summaries=windows.map(m=>{
    const meta=models.find(x=>x.id===m.id)!;
    return {id:m.id,label:meta.label,provider:meta.provider,high:Math.max(...m.hours.map(h=>h.temp)),low:Math.min(...m.hours.map(h=>h.temp)),precip:m.hours.every(h=>Number.isFinite(h.precip))?m.hours.reduce((s,h)=>s+h.precip,0):null};
  });
  return {from:start,to:start+n*3600,hours:n,band,spread,confidence:spread<=1.5?'High':spread<=3?'Medium':'Low',wetModels:summaries.filter(s=>s.precip!==null&&s.precip>=0.5).length,rainModels:summaries.filter(s=>s.precip!==null).length,summaries};
}
