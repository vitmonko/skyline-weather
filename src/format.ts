import type {Settings} from './hooks/useSettings';
import {compassLabel,locale,t} from './i18n';
export const HOME_ZONE='Europe/Vilnius';
/** Display time zone: the selected place's own. A live binding, so modules importing `zone` see changes. */
export let zone=HOME_ZONE;
/** A valid, canonical IANA zone name, or undefined. Used once at every input boundary (links, search, device). */
export function canonicalZone(name?:string|null){
  if(!name)return undefined;
  try{return new Intl.DateTimeFormat('en',{timeZone:name}).resolvedOptions().timeZone;}catch{return undefined;}
}
export function setZone(next:string){zone=canonicalZone(next)??HOME_ZONE;}
/** "UTC+9" style offset of the display zone at a moment, for labels. */
export const zoneOffset=(unix:number)=>new Intl.DateTimeFormat('en-GB',{timeZone:zone,timeZoneName:'shortOffset'}).formatToParts(unix*1000).find(p=>p.type==='timeZoneName')?.value.replace('GMT','UTC')??'';
/** A real reading: null, undefined and NaN are missing, never 0 (Math.round(null) is 0, which would read as a measured 0°). */
export const finite=(value:unknown):value is number=>typeof value==='number'&&Number.isFinite(value);
export const round=(value:number)=>String(Math.round(value)).replace('-','−');
export const temp=(value:number|null|undefined,unit:Settings['temperature'])=>finite(value)?round(unit==='F'?value*1.8+32:value)+'°':'—';
export const percent=(value:number|null|undefined)=>finite(value)?round(value)+'%':'—';
export const speed=(value:number|null|undefined,unit:Settings['wind'])=>finite(value)?round(value*(unit==='mph'?0.621371:unit==='m/s'?1/3.6:1))+' '+unit:'—';
export const compass=(value:number)=>compassLabel(value);
/** Intl formatters are costly to construct; cache one per option set (the timeline formats ~150 labels per hour change). */
const formatters=new Map<string,Intl.DateTimeFormat>();
/** `tz` pins a format to one zone (Lithuanian map and airports); otherwise the display zone is used. */
const formatter=(options:Intl.DateTimeFormatOptions,tz=zone)=>{const loc=locale(),key=tz+loc+JSON.stringify(options);let f=formatters.get(key);if(!f){f=new Intl.DateTimeFormat(loc,{timeZone:tz,...options});formatters.set(key,f);}return f;};
export const clock=(unix:number,setting:Settings['clock'],tz?:string)=>formatter({hour:'2-digit',minute:'2-digit',hourCycle:setting==='24'?'h23':'h12'},tz).format(unix*1000);
export const date=(unix:number,options:Intl.DateTimeFormatOptions,tz?:string)=>{
  // Lithuanian short day+month renders numerically ("12-10"); use the written form ("gruodžio 10 d.") instead.
  if(locale()==='lt-LT'&&options.month==='short'&&options.day&&!options.weekday)return formatter({...options,month:'long'},tz).format(unix*1000);
  return formatter(options,tz).format(unix*1000);
};
const numberFormats=new Map<string,Intl.NumberFormat>();
const numberFormat=()=>{const loc=locale();let f=numberFormats.get(loc);if(!f){f=new Intl.NumberFormat(loc,{maximumFractionDigits:1});numberFormats.set(loc,f);}return f;};
export const amount=(n:number,unit:string)=>numberFormat().format(n).replace('-','−')+(unit?' '+t(unit):'');
export const staleAfterMinutes=180;
/** A published data snapshot (warnings, roads, stations) older than this, in seconds, is flagged as possibly out of date. */
export const STALE_FEED=3*3600;
export function ago(minutes:number){
  if(minutes<1)return t('just now');
  if(minutes<60)return t('{n} min ago',{n:minutes});
  const hours=Math.floor(minutes/60);
  if(hours<48)return t('{n} h ago',{n:hours});
  return t('{n} days ago',{n:Math.floor(hours/24)});
}
export function uvBand(uv:number){return t(uv<3?'Low':uv<6?'Moderate':uv<8?'High':uv<11?'Very high':'Extreme');}
export function aqiBand(aqi:number){return t(aqi<=20?'Good':aqi<=40?'Fair':aqi<=60?'Moderate':aqi<=80?'Poor':aqi<=100?'Very poor':'Extremely poor');}
