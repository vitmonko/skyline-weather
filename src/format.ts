import type {Settings} from './hooks/useSettings';
export const zone='Europe/Vilnius';
export const round=(value:number)=>String(Math.round(value)).replace('-','−');
export const temp=(value:number,unit:Settings['temperature'])=>round(unit==='F'?value*1.8+32:value)+'°';
export const percent=(value:number)=>Number.isFinite(value)?round(value)+'%':'—';
export const speed=(value:number,unit:Settings['wind'])=>round(value*(unit==='mph'?0.621371:unit==='m/s'?1/3.6:1))+' '+unit;
export const compass=(value:number)=>['N','NE','E','SE','S','SW','W','NW'][Math.round(value/45)%8];
/** Intl formatters are costly to construct; cache one per option set (the timeline formats ~150 labels per hour change). */
const formatters=new Map<string,Intl.DateTimeFormat>();
const formatter=(options:Intl.DateTimeFormatOptions)=>{const key=JSON.stringify(options);let f=formatters.get(key);if(!f){f=new Intl.DateTimeFormat('en-GB',{timeZone:zone,...options});formatters.set(key,f);}return f;};
export const clock=(unix:number,setting:Settings['clock'])=>formatter({hour:'2-digit',minute:'2-digit',hourCycle:setting==='24'?'h23':'h12'}).format(unix*1000);
export const date=(unix:number,options:Intl.DateTimeFormatOptions)=>formatter(options).format(unix*1000);
const numberFormat=new Intl.NumberFormat('en',{maximumFractionDigits:1});
export const amount=(n:number,unit:string)=>numberFormat.format(n)+(unit?' '+unit:'');
export const staleAfterMinutes=180;
export function ago(minutes:number){
  if(minutes<1)return 'just now';
  if(minutes<60)return minutes+' min ago';
  const hours=Math.floor(minutes/60);
  if(hours<48)return hours+' h ago';
  return Math.floor(hours/24)+' days ago';
}
export function uvBand(uv:number){return uv<3?'Low':uv<6?'Moderate':uv<8?'High':uv<11?'Very high':'Extreme';}
export function aqiBand(aqi:number){return aqi<=20?'Good':aqi<=40?'Fair':aqi<=60?'Moderate':aqi<=80?'Poor':aqi<=100?'Very poor':'Extremely poor';}
