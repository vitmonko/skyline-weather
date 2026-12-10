import type {Place} from './places';

/**
 * LHMT (Lithuanian Hydrometeorological Service) station observations. api.meteo.lt does not allow browser
 * requests, so a scheduled GitHub Action (scripts/fetch-lhmt.mjs) publishes a snapshot with the site.
 */
export interface Observation { t:number; temp:number|null; feels:number|null; wind:number|null; gust:number|null; dir:number|null; cloud:number|null; pressure:number|null; rh:number|null; precip:number|null; snow:number|null; cond:string|null; }
export interface Station { code:string; name:string; lat:number; lon:number; obs:Observation[]; }
export interface ObservationSet { fetched:number; stations:Station[]; }

export async function fetchObservations(signal:AbortSignal):Promise<ObservationSet>{
  const response=await fetch('./data/lhmt-observations.json',{signal,cache:'no-cache'});
  if(!response.ok)throw new Error('Station observations unavailable');
  const data=await response.json() as ObservationSet;
  if(!Array.isArray(data.stations))throw new Error('Station observations unavailable');
  return data;
}

const km=(a:{lat:number;lon:number},b:{lat:number;lon:number})=>{
  const r=Math.PI/180,dLat=(b.lat-a.lat)*r,dLon=(b.lon-a.lon)*r;
  const h=Math.sin(dLat/2)**2+Math.cos(a.lat*r)*Math.cos(b.lat*r)*Math.sin(dLon/2)**2;
  return 12742*Math.asin(Math.sqrt(h));
};
export function nearestStation(set:ObservationSet,place:Place){
  let best:{station:Station;distance:number}|null=null;
  for(const station of set.stations){
    if(!station.obs.some(o=>o.temp!==null))continue;
    const distance=km(place,station);
    if(!best||distance<best.distance)best={station,distance};
  }
  return best;
}
export const latest=(station:Station)=>[...station.obs].reverse().find(o=>o.temp!==null)??null;

/** Readings across all stations at their latest report, for national "right now" statistics. */
export function nationalSummary(set:ObservationSet){
  const now=set.stations.map(station=>({station,obs:latest(station)})).filter((x):x is {station:Station;obs:Observation}=>x.obs!==null);
  if(!now.length)return null;
  const by=(field:'temp'|'gust',dir:1|-1)=>now.filter(x=>x.obs[field]!==null).sort((a,b)=>dir*((b.obs[field] as number)-(a.obs[field] as number)))[0];
  const total24=(s:Station)=>s.obs.reduce((sum,o)=>sum+(o.precip??0),0);
  const wettest=set.stations.map(s=>({station:s,total:total24(s)})).sort((a,b)=>b.total-a.total)[0];
  return {
    count:now.length,
    warmest:by('temp',1),coldest:by('temp',-1),windiest:by('gust',1),
    snowCover:now.filter(x=>(x.obs.snow??0)>=1).length,snowReported:now.filter(x=>x.obs.snow!==null).length,
    wettest,
    latestTime:Math.max(...now.map(x=>x.obs.t)),
  };
}
/** LHMT official station name, e.g. "Vilniaus AMS" (AMS = automatic weather station). */
export const stationName=(station:Station)=>station.name;
