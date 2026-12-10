import {placeZone,type Place} from './places';
import {load,save} from '../hooks/useSettings';

/** 30 complete years of ERA5 reanalysis, the baseline for "normal" and records. */
export const climatePeriod = {start:1995, end:2024};
export interface DayNormal { max:number; min:number; precip:number; recordMax:number; recordMaxYear:number; recordMin:number; recordMinYear:number; }
/** Index 0–365 by day of year (leap-year calendar, so 29 Feb is index 59). */
export interface Climate { days:DayNormal[]; monthPrecip:number[]; }

export const dayOfYear=(month:number,day:number)=>[0,31,60,91,121,152,182,213,244,274,305,335][month-1]+day-1;

export async function fetchClimate(place:Place,signal:AbortSignal):Promise<Climate>{
  const key='climate-v2-'+place.lat.toFixed(2)+','+place.lon.toFixed(2)+'@'+placeZone(place);
  const cached=load<Climate|null>(key,null);
  if(cached?.days?.length===366)return cached;
  const params=new URLSearchParams({
    latitude:String(place.lat),longitude:String(place.lon),
    start_date:climatePeriod.start+'-01-01',end_date:climatePeriod.end+'-12-31',
    daily:'temperature_2m_max,temperature_2m_min,precipitation_sum',timezone:placeZone(place),
  });
  const response=await fetch('https://archive-api.open-meteo.com/v1/archive?'+params,{signal});
  if(!response.ok)throw new Error('Climate data unavailable');
  const raw=await response.json() as {daily:{time:string[];temperature_2m_max:(number|null)[];temperature_2m_min:(number|null)[];precipitation_sum:(number|null)[]}};
  const buckets=Array.from({length:366},()=>({max:[] as number[],min:[] as number[],precip:[] as number[],years:[] as number[]}));
  const monthTotals=new Map<string,number>();
  raw.daily.time.forEach((date,i)=>{
    const [year,month,day]=date.split('-').map(Number);
    const b=buckets[dayOfYear(month,day)];
    const max=raw.daily.temperature_2m_max[i],min=raw.daily.temperature_2m_min[i],precip=raw.daily.precipitation_sum[i];
    if(max==null||min==null)return;
    b.max.push(max);b.min.push(min);b.years.push(year);b.precip.push(precip??0);
    monthTotals.set(year+'-'+month,(monthTotals.get(year+'-'+month)??0)+(precip??0));
  });
  const mean=(values:number[])=>values.reduce((a,b)=>a+b,0)/Math.max(1,values.length);
  // Means use a ±7-day window so the normal curve is smooth; records use the exact calendar date.
  const window=(index:number,field:'max'|'min'|'precip')=>{const out:number[]=[];for(let d=-7;d<=7;d++){out.push(...buckets[(index+d+366)%366][field]);}return out;};
  const days=buckets.map((b,index)=>{
    const hi=b.max.indexOf(Math.max(...b.max)),lo=b.min.indexOf(Math.min(...b.min));
    return {max:mean(window(index,'max')),min:mean(window(index,'min')),precip:mean(window(index,'precip')),recordMax:b.max[hi],recordMaxYear:b.years[hi],recordMin:b.min[lo],recordMinYear:b.years[lo]};
  });
  const years=climatePeriod.end-climatePeriod.start+1;
  const monthPrecip=Array.from({length:12},(_,m)=>{let total=0;for(let y=climatePeriod.start;y<=climatePeriod.end;y++)total+=monthTotals.get(y+'-'+(m+1))??0;return total/years;});
  const climate={days,monthPrecip};
  save(key,climate);
  return climate;
}
