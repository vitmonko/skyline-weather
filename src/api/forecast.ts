import {cities,placeZone,type Place} from './places';
import {capital as cap,t} from '../i18n';

export type Condition = 'clear' | 'cloud' | 'fog' | 'rain' | 'snow' | 'storm';
export function weather(code: number): {kind:Condition;label:string} {
  if(code >= 95) return {kind:'storm',label:t('Thunderstorms')};
  if([71,73,75,77,85,86].includes(code)) return {kind:'snow',label:t('Snow')};
  if(code >= 51) return {kind:'rain',label:t(code < 60 ? 'Drizzle' : [66,67].includes(code) ? 'Freezing rain' : 'Rain')};
  if(code >= 45) return {kind:'fog',label:t('Fog')};
  if(code >= 1) return {kind:'cloud',label:t(['','Mostly clear','Partly cloudy','Overcast'][code] ?? 'Cloudy')};
  return {kind:'clear',label:t('Clear')};
}
/** Open-Meteo snowfall is in cm of fresh snow; 7 cm is about 10 mm of water. */
export const snowWater=(cm:number)=>cm*10/7;
/** Rain plus snow as liquid water, mm: the only honest way to add them. */
export const waterTotal=(h:{rain:number;snow:number})=>h.rain+snowWater(h.snow);
/** One hourly slot starting at `time`. Instantaneous values (temp, wind, cloud…) are the provider's at `time`; rain,
 *  snow and pop cover the hour from `time` to `time + 1 h` (see `startLabelled`), and so does a rain, snow or storm
 *  `code` (see `slotCode`). */
export interface Hour { time:number; temp:number; rain:number; snow:number; pop:number; code:number; gust?:number; wind?:number; windDir?:number; dew?:number; cloud?:number; snowDepth?:number; pressure?:number;
  /** Precipitation amount or chance was missing from the feed: rain, snow and pop read 0 for drawing, but no dry or wet claim may rest on this hour. */
  unknown?:true; }
export interface Day { time:number; min:number; max:number; pop:number; code:number; sunrise:number; sunset:number; uv:number; sunshine?:number; daylight?:number; precipSum?:number; gustMax?:number; }
export interface Current { time:number; temp:number; feels:number; code:number; day:boolean; wind:number; direction:number; humidity:number; pressure:number; visibility:number; }
export interface Forecast { current:Current; hours:Hour[]; days:Day[]; }
export type Country = Record<string, Forecast>;
export type Cache<T> = {data:T; updated:number};
export interface RawForecast {
  current:{time:number;temperature_2m:number;apparent_temperature:number;weather_code:number;is_day:number;wind_speed_10m:number;wind_direction_10m:number;relative_humidity_2m:number;pressure_msl:number};
  hourly:{time:number[];temperature_2m:number[];rain:number[];showers:number[];snowfall:number[];precipitation_probability:number[];weather_code:number[];visibility:number[];wind_gusts_10m?:number[];wind_speed_10m?:number[];wind_direction_10m?:number[];dew_point_2m?:number[];cloud_cover?:number[];snow_depth?:number[];pressure_msl?:number[]};
  daily:{time:number[];temperature_2m_min:number[];temperature_2m_max:number[];precipitation_probability_max:number[];weather_code:number[];sunrise:number[];sunset:number[];uv_index_max:number[];sunshine_duration?:number[];daylight_duration?:number[];precipitation_sum?:number[];wind_gusts_10m_max?:number[]};
}
/** For each hourly timestamp, the index of the provider bucket that covers the hour *starting* there: Open-Meteo stamps
 *  accumulated values (precipitation, its probability) at the end of the preceding hour. -1 when that bucket is missing. */
export function startLabelled(times:number[]):number[]{
  return times.map((time,i)=>times[i+1]===time+3600?i+1:-1);
}
/** The condition for the slot starting at sample `i`, whose precipitation comes from bucket `j` (-1 if none). Open-Meteo's
 *  hourly code is derived from the preceding hour's precipitation when it reports rain, snow or storms, but is the
 *  instant's sky (clear, cloud, fog) otherwise. So a wet code at `j` belongs to this slot, and a wet code at `i`
 *  belongs to the slot before: then the sky at `j` is the nearest honest description. Keeps the icon, the outlook and
 *  the amounts on the same hour. */
export function slotCode(codes:(number|null|undefined)[],i:number,j:number):number{
  const here=codes[i],next=j>=0?codes[j]:undefined;
  const ok=(v:number|null|undefined):v is number=>typeof v==='number'&&Number.isFinite(v);
  if(ok(next)&&(next>=51||(ok(here)&&here>=51)))return next;
  return ok(here)?here:0;
}
export function decode(raw:RawForecast):Forecast {
  const {current:c,hourly:h,daily:d}=raw;
  // Visibility from the sample whose hour contains the current time (samples sit on :15 or :45 in some zones); unknown stays unknown.
  const index=sampleIndex(h.time.map(time=>({time})),c.time);
  const seen=index>=0&&h.time[index]<=c.time?h.visibility?.[index]:undefined;
  const num=(v:number|null|undefined)=>typeof v==='number'&&Number.isFinite(v);
  // Rain, showers, snowfall and their probability are for the hour *ending* at each timestamp: the slot starting at
  // h.time[i] reads the bucket stamped one hour later, and the last slot (no later bucket) stays unknown.
  const next=startLabelled(h.time);
  return {
    current:{time:c.time,temp:c.temperature_2m,feels:c.apparent_temperature,code:c.weather_code,day:c.is_day===1,wind:c.wind_speed_10m,direction:c.wind_direction_10m,humidity:c.relative_humidity_2m,pressure:c.pressure_msl,visibility:num(seen)?seen!:NaN},
    hours:h.time.map((time,i)=>{const j=next[i];return {time,temp:h.temperature_2m[i],rain:(h.rain[j]??0)+(h.showers[j]??0),snow:h.snowfall[j]??0,pop:h.precipitation_probability[j]??0,
      ...(j>=0&&num(h.rain[j])&&num(h.showers[j])&&num(h.snowfall[j])&&num(h.precipitation_probability[j])?{}:{unknown:true as const}),code:slotCode(h.weather_code,i,j),gust:h.wind_gusts_10m?.[i],wind:h.wind_speed_10m?.[i],windDir:h.wind_direction_10m?.[i],dew:h.dew_point_2m?.[i],cloud:h.cloud_cover?.[i],snowDepth:h.snow_depth?.[i],pressure:h.pressure_msl?.[i]};}),
    days:d.time.map((time,i)=>({time,min:d.temperature_2m_min[i],max:d.temperature_2m_max[i],pop:d.precipitation_probability_max[i],code:d.weather_code[i],sunrise:d.sunrise[i],sunset:d.sunset[i],uv:d.uv_index_max[i],sunshine:d.sunshine_duration?.[i],daylight:d.daylight_duration?.[i],precipSum:d.precipitation_sum?.[i],gustMax:d.wind_gusts_10m_max?.[i]}))
  };
}
/** The minimum a forecast needs to be shown at all: a dated current block and a non-empty hourly and daily timeline. */
export function usableRaw(raw:unknown):raw is RawForecast{
  const r=raw as RawForecast|null;
  return typeof r==='object'&&r!==null&&typeof r.current==='object'&&r.current!==null&&Number.isFinite(r.current.time)
    &&Array.isArray(r.hourly?.time)&&r.hourly.time.length>0&&Array.isArray(r.daily?.time)&&r.daily.time.length>0;
}
async function request(places:Place[],signal:AbortSignal,tz='Europe/Vilnius'):Promise<Forecast[]> {
  const params=new URLSearchParams({
    latitude:places.map(p=>p.lat).join(','),longitude:places.map(p=>p.lon).join(','),
    timezone:tz,timeformat:'unixtime',forecast_days:'10',
    current:'temperature_2m,apparent_temperature,weather_code,is_day,wind_speed_10m,wind_direction_10m,relative_humidity_2m,pressure_msl',
    hourly:'temperature_2m,rain,showers,snowfall,precipitation_probability,weather_code,visibility,wind_gusts_10m,wind_speed_10m,wind_direction_10m,dew_point_2m,cloud_cover,snow_depth,pressure_msl',
    daily:'temperature_2m_min,temperature_2m_max,precipitation_probability_max,weather_code,sunrise,sunset,uv_index_max,sunshine_duration,daylight_duration,precipitation_sum,wind_gusts_10m_max'
  });
  const response=await fetch('https://api.open-meteo.com/v1/forecast?'+params,{signal});
  if(!response.ok) throw new Error('Forecast request failed');
  const payload=await response.json() as RawForecast | RawForecast[];
  const results=Array.isArray(payload)?payload:[payload];
  if(results.length!==places.length) throw new Error('Incomplete forecast');
  // A 200 without a usable timeline must not replace the last saved forecast or look freshly updated.
  if(!results.every(usableRaw)) throw new Error('Incomplete forecast');
  return results.map(decode);
}
export async function fetchCountry(signal:AbortSignal):Promise<Country>{
  const forecasts=await request(cities,signal);
  return Object.fromEntries(cities.map((city,i)=>[city.id,forecasts[i]]));
}
export async function fetchPlace(place:Place,signal:AbortSignal):Promise<Forecast>{
  // Days (today, sunrise, highs and lows) follow the place's own calendar.
  return (await request([place],signal,placeZone(place)))[0];
}
export async function fetchAir(place:Place,signal:AbortSignal):Promise<number|null>{
  const query=new URLSearchParams({latitude:String(place.lat),longitude:String(place.lon),current:'european_aqi'});
  const response=await fetch('https://air-quality-api.open-meteo.com/v1/air-quality?'+query,{signal});
  if(!response.ok) return null;
  const value=(await response.json()).current?.european_aqi;
  return typeof value==='number'?value:null;
}
/** Index of the sample whose hour contains `at` (samples are hourly, sorted, and may sit on :15 or :45 in zones such
 *  as Asia/Kathmandu, so whole UTC hours cannot be assumed). Falls back to the first later sample. */
export function sampleIndex(hours:{time:number}[],at:number){
  let index=-1;
  for(let i=0;i<hours.length;i++){if(hours[i].time<=at)index=i;else break;}
  if(index>=0&&at<hours[index].time+3600)return index;
  return hours.findIndex(h=>h.time>at);
}
/** The leading run of samples exactly one hour apart: a gap ends what the forecast can honestly claim. */
export function contiguous<T extends {time:number}>(hours:T[]):T[]{
  const end=hours.findIndex((h,i)=>i>0&&h.time!==hours[i-1].time+3600);
  return end<0?hours:hours.slice(0,end);
}
/** The leading run of hours a weather claim can rest on: unbroken, with known precipitation. */
export function known<T extends {time:number;unknown?:true}>(hours:T[]):T[]{
  const run=contiguous(hours),end=run.findIndex(h=>h.unknown);
  return end<0?run:run.slice(0,end);
}
/** Hours from the one under way onward. `now` (unix seconds) keeps a stale cached forecast from labelling a past hour as "Now". */
export function nextHours(forecast:Forecast,count=36,now?:number) {
  const start=sampleIndex(forecast.hours,Math.max(forecast.current.time,now??0));
  return start<0?[]:forecast.hours.slice(start,start+count);
}

/** Rain and snow (mm, cm) over `span` whole hours from the start of the hour under way (`from`–`to`), or null when any
 *  of those hours is missing, has unknown precipitation or lies beyond the feed: an incomplete period must not read as
 *  dry. Whole hours, because the feed gives hourly totals and cannot say when inside an hour the rain fell. */
export function precipOver(forecast:Forecast,now?:number,span=24):{rain:number;snow:number;from:number;to:number}|null{
  const hours=nextHours(forecast,span,now);
  const start=Math.max(forecast.current.time,now??0);
  if(hours.length<span||hours[0].time>start)return null;
  if(hours.some((h,i)=>h.unknown||(i>0&&h.time-hours[i-1].time!==3600)))return null;
  return {rain:hours.reduce((sum,h)=>sum+h.rain,0),snow:hours.reduce((sum,h)=>sum+h.snow,0),from:hours[0].time,to:hours[span-1].time+3600};
}
/** A forecast saved before precipitation completeness was tracked (pre-Release E): a missing amount was stored as 0 and
 *  cannot be told from a real 0, so temperatures and wind are kept but every hour's precipitation is unknown until refreshed. */
export function upgradeLegacy(forecast:Forecast):Forecast{
  return {...forecast,hours:forecast.hours.map(h=>({...h,unknown:true as const}))};
}
/** A forecast saved before Release G kept each provider bucket at its end time. Move every bucket to the hour it covers;
 *  the last hour, and any hour whose following bucket is missing, become unknown. Instantaneous values stay put. */
export function upgradeEndStamped(forecast:Forecast):Forecast{
  const hours=forecast.hours;
  return {...forecast,hours:hours.map((h,i)=>{
    const b=hours[i+1]?.time===h.time+3600?hours[i+1]:undefined;
    const {unknown:_,...rest}=h;
    return b?{...rest,rain:b.rain,snow:b.snow,pop:b.pop,...(b.unknown?{unknown:true as const}:{})}:{...rest,rain:0,snow:0,pop:0,unknown:true as const};
  })};
}
/** A forecast saved by Release G kept every condition code at its sample time; move wet codes onto the hour they cover. */
export function upgradeCodes(forecast:Forecast):Forecast{
  const hours=forecast.hours,codes=hours.map(h=>h.code);
  return {...forecast,hours:hours.map((h,i)=>({...h,code:slotCode(codes,i,hours[i+1]?.time===h.time+3600?i+1:-1)}))};
}
export const upgradeCodesCountry=(country:Country):Country=>Object.fromEntries(Object.entries(country).map(([id,f])=>[id,upgradeCodes(f)]));
export const upgradeEndStampedCountry=(country:Country):Country=>Object.fromEntries(Object.entries(country).map(([id,f])=>[id,upgradeEndStamped(f)]));
export const upgradeLegacyCountry=(country:Country):Country=>Object.fromEntries(Object.entries(country).map(([id,f])=>[id,upgradeLegacy(f)]));

/** Index of the day (by the place's own calendar) that contains `now`, or -1 when `now` lies outside the daily rows.
 *  Days run from one row's midnight to the next row's, so 23- and 25-hour DST days are handled. */
export function todayIndex(forecast:Forecast,now:number):number{
  const days=forecast.days;
  for(let i=0;i<days.length;i++){const end=days[i+1]?.time??days[i].time+86400;if(now>=days[i].time&&now<end)return i;}
  return -1;
}
/** The forecast as seen at `now`: a forecast saved yesterday and shown after midnight must not call yesterday "Today".
 *  Days that have ended are dropped, so `days[0]` is always today and `days[1]` tomorrow, by the place's calendar.
 *  Returns the same object when nothing has ended (keeps React memoisation cheap). */
export function fromToday(forecast:Forecast,now:number):Forecast{
  const i=todayIndex(forecast,now);
  if(i>0)return {...forecast,days:forecast.days.slice(i)};
  // Every row has ended: no day can be called today. (Before the first row, e.g. a sample scene, nothing changes.)
  if(i<0&&forecast.days.length&&now>=forecast.days[0].time)return {...forecast,days:[]};
  return forecast;
}
/** True when `hour` is the hour under way at `now`: only that column may be labelled "Now". */
export const isHourNow=(hour:{time:number}|undefined,now:number)=>Boolean(hour&&now>=hour.time&&now<hour.time+3600);
/** How an hourly precipitation cell reads: both amounts when rain and snow both fall in the hour, so a mixed hour
 *  never hides its rain behind the snow (or the reverse). `kind` picks the cell's style. */
export function wetCell(h:{rain:number;snow:number;unknown?:true}):{kind:'unknown'|'dry'|'rain'|'snow'|'mixed';rain?:number;snow?:number}{
  if(h.unknown)return {kind:'unknown'};
  if(h.rain+h.snow<0.1)return {kind:'dry'};
  if(h.rain>=0.1&&h.snow>=0.1)return {kind:'mixed',rain:h.rain,snow:h.snow};
  return h.snow>=0.02&&h.snow*7>=h.rain?{kind:'snow',snow:h.snow}:{kind:'rain',rain:h.rain};
}

/** Today's row as it stands now: chance and condition from the hours still to come, so the morning's snow does not
 *  outlive itself in the 10-day list. Temperatures keep the whole day's range. */
export function restOfToday(forecast:Forecast,now?:number):Day|undefined{
  const day=forecast.days[0];if(!day)return undefined;
  const end=forecast.days[1]?.time??day.time+86400;
  const left=nextHours(forecast,48,now).filter(h=>h.time<end);
  if(!left.length)return day;
  const wet=left.filter(h=>h.code>=51);
  const code=wet.length?Math.max(...wet.map(h=>h.code)):Math.round(left.reduce((a,h)=>a+Math.min(3,h.code),0)/left.length);
  return {...day,pop:Math.max(...left.map(h=>h.pop??0)),code};
}

/** Plain-language outlook for the next `span` hours, used beside current conditions. */
const wetKinds:Condition[]=['rain','snow','storm'];
export function outlook(hours:Hour[],clockLabel:(unix:number)=>string,span=12,currentCode?:number):string {
  // Only hours with known precipitation can support "no precipitation expected".
  const window=known(hours.slice(0,span));
  if(!window.length)return '';
  if(currentCode!==undefined&&wetKinds.includes(weather(currentCode).kind)){
    const dry=window.find(hour=>!wetKinds.includes(weather(hour.code).kind));
    return dry?t('Easing around {time}',{time:clockLabel(dry.time)}):cap(t('{label} continuing for the next {n} hours',{label:weather(currentCode).label.toLowerCase(),n:window.length}));
  }
  const wet=window.find(hour=>hour.pop>=50&&wetKinds.includes(weather(hour.code).kind));
  if(wet){
    const label=weather(wet.code).label.toLowerCase();
    return cap(wet===window[0]?t('{label} likely now',{label}):t('{label} likely from {time}',{label,time:clockLabel(wet.time)}));
  }
  return t('No precipitation expected in the next {n} hours',{n:window.length});
}

/** 15-minute precipitation for the next 2 hours (Open-Meteo minutely_15). `precip` is liquid mm, `snow` cm, over the
 *  15 minutes starting at `time`. */
export interface NowcastStep { time:number; precip:number; snow:number; code:number;
  /** The feed left out this step's amount: precip and snow read 0 for drawing, but no claim may rest on it. */
  unknown?:true; }
export async function fetchNowcast(place:Place,signal:AbortSignal):Promise<NowcastStep[]>{
  const params=new URLSearchParams({latitude:String(place.lat),longitude:String(place.lon),timezone:placeZone(place),timeformat:'unixtime',
    minutely_15:'precipitation,snowfall,weather_code',forecast_minutely_15:'12',past_minutely_15:'1'});
  const response=await fetch('https://api.open-meteo.com/v1/forecast?'+params,{signal});
  if(!response.ok)throw new Error('Nowcast request failed');
  const m=(await response.json()).minutely_15 as {time:number[];precipitation:number[];snowfall:number[];weather_code:number[]}|undefined;
  if(!m?.time?.length)throw new Error('Nowcast unavailable');
  // Each value is the sum over the 15 minutes *before* its timestamp; steps are stamped at their start here.
  const num=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v);
  return m.time.map((time,i)=>{const p=m.precipitation?.[i],sn=m.snowfall?.[i],c=m.weather_code?.[i];
    return {time:time-900,precip:num(p)?p:0,snow:num(sn)?sn:0,code:num(c)?c:0,...(num(p)&&num(sn)?{}:{unknown:true as const})};});
}
export const castWet=(s:NowcastStep)=>!s.unknown&&(s.precip>=0.05||s.snow>=0.02);
/** What the 15-minute feed can honestly say about the next 2 hours. `steps` are the 8 starting with the quarter under
 *  way; `run` is the leading part with known amounts and no gap, starting at or before `now`. A claim only covers `run`:
 *  "dry until 14:15" when estimates stop there, "unavailable" when there are none. Keys are translated by the caller. */
export type NowcastClaim =
  | {kind:'unavailable';steps:NowcastStep[];run:NowcastStep[]}
  | {kind:'dry';until?:number;steps:NowcastStep[];run:NowcastStep[]}
  | {kind:'wetNow';snow:boolean;easing?:number;limited:boolean;steps:NowcastStep[];run:NowcastStep[]}
  | {kind:'wetLater';snow:boolean;from:number;steps:NowcastStep[];run:NowcastStep[]};
export function nowcastClaim(all:NowcastStep[],now:number):NowcastClaim|null{
  const steps=all.filter(s=>s.time+900>now).slice(0,8);
  if(!steps.length)return null;
  let end=steps[0].time<=now?steps.findIndex((s,i)=>s.unknown||(i>0&&s.time!==steps[i-1].time+900)):0;
  if(end<0)end=steps.length;
  const run=steps.slice(0,end);
  const full=run.length===8;
  const snowy=(s:NowcastStep)=>s.snow>=0.02&&s.snow*7>=s.precip;
  if(!run.length)return {kind:'unavailable',steps,run};
  const first=run.findIndex(castWet);
  if(first<0)return full?{kind:'dry',steps,run}:{kind:'dry',until:run[run.length-1].time+900,steps,run};
  if(first===0){const dry=run.findIndex(s=>!castWet(s));return {kind:'wetNow',snow:snowy(run[0]),...(dry>=0?{easing:run[dry].time}:{}),limited:dry<0&&!full,steps,run};}
  return {kind:'wetLater',snow:snowy(run[first]),from:run[first].time,steps,run};
}

/** How the 2-hour line should speak. `down`: the latest request failed and nothing usable is saved, a terminal state
 *  (never "checking"). `saved`: the request failed but saved estimates still cover from now; they show their age.
 *  `live`: the normal line (or "checking" while the first request is under way). */
export function castMode(failed:boolean,claim:NowcastClaim|null):'down'|'saved'|'live'{
  if(!failed)return 'live';
  return !claim||claim.run.length===0?'down':'saved';
}
/** Whether Today shows the 2-hour line. It stays quiet only when live estimates add nothing to a dry 12-hour outlook;
 *  a failed request (terminal or with saved estimates) always speaks, so its Retry can never be hidden. */
export function castVisible(mode:'down'|'saved'|'live',hasCast:boolean,wet:boolean,dry12:boolean){
  return mode!=='live'||!hasCast||wet||!dry12;
}
/** Liquid-equivalent millimetres for an hour: rain plus snowfall depth converted at Open-Meteo's 7 cm snow ≈ 10 mm
 *  water. One quantity, so bar heights compare across rainy, snowy and mixed hours. */
export const liquidMm=(h:{rain:number;snow:number})=>h.rain+h.snow*10/7;
