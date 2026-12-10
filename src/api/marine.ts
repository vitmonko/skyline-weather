/** Open-Meteo Marine API: waves, water temperature and sea level along the Lithuanian coast. */
export const seaPoints = [
  {id:'palanga', name:'Palanga', note:'offshore', lat:55.92, lon:20.95},
  {id:'klaipeda', name:'Klaipėda', note:'offshore', lat:55.72, lon:20.95},
  {id:'nida', name:'Nida', note:'offshore', lat:55.30, lon:20.85},
  {id:'lagoon', name:'Curonian Lagoon', note:'near Juodkrantė', lat:55.45, lon:21.15},
] as const;
export interface SeaHour { time:number; wave:number|null; dir:number|null; period:number|null; swell:number|null; sst:number|null; level:number|null; }
export interface SeaPoint { id:string; name:string; note:string; hours:SeaHour[]; }
export interface Sea { points:SeaPoint[]; }

export async function fetchMarine(signal:AbortSignal):Promise<Sea>{
  const params=new URLSearchParams({
    latitude:seaPoints.map(p=>p.lat).join(','),longitude:seaPoints.map(p=>p.lon).join(','),
    hourly:'wave_height,wave_direction,wave_period,swell_wave_height,sea_surface_temperature,sea_level_height_msl',
    forecast_days:'3',timeformat:'unixtime',timezone:'Europe/Vilnius',cell_selection:'sea',
  });
  const response=await fetch('https://marine-api.open-meteo.com/v1/marine?'+params,{signal});
  if(!response.ok)throw new Error('Marine forecast unavailable');
  const raw=await response.json() as {hourly:Record<string,(number|null)[]>&{time:number[]}}[];
  const list=Array.isArray(raw)?raw:[raw];
  return {points:seaPoints.map((p,i)=>{
    const h=list[i]?.hourly;
    return {id:p.id,name:p.name,note:p.note,hours:h?h.time.map((time,k)=>({time,wave:h.wave_height?.[k]??null,dir:h.wave_direction?.[k]??null,period:h.wave_period?.[k]??null,swell:h.swell_wave_height?.[k]??null,sst:h.sea_surface_temperature?.[k]??null,level:h.sea_level_height_msl?.[k]??null})):[]};
  })};
}
/** Douglas sea-state wording for significant wave height (m). */
import {t} from '../i18n';
export function seaState(wave:number){
  return t((wave<0.1?'Calm':wave<0.5?'Smooth':wave<1.25?'Slight':wave<2.5?'Moderate':wave<4?'Rough':wave<6?'Very rough':'High')+'|sea');
}
export const hourAt=(point:SeaPoint,time:number)=>point.hours.find(h=>h.time===Math.floor(time/3600)*3600);
