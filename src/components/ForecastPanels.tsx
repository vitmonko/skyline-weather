import {motion} from 'framer-motion';
import type {Day,Forecast} from '../api/forecast';
import {isHourNow,nextHours,snowWater,waterTotal,outlook,precipOver,restOfToday,weather,wetCell} from '../api/forecast';
import {amount,aqiBand,clock,compass,date,percent,round,speed,temp,uvBand} from '../format';
import type {Settings} from '../hooks/useSettings';
import {Icon} from './Icon';
import {t,windFrom,capital} from '../i18n';
import {SunMoon} from './SunMoon';
import type {Place} from '../api/places';
import type {Agreement} from '../api/ensemble';

/** True when `time` falls outside that day's sunrise–sunset. */
function isNight(forecast:Forecast,time:number){const day=forecast.days.find(d=>time>=d.time&&time<d.time+86400);return day?time<day.sunrise||time>day.sunset:false;}
export function Hero({forecast,place,settings,saved,toggleSave,now,stale}:{forecast?:Forecast;place:Place;settings:Settings;saved:boolean;toggleSave:()=>void;now?:number;stale?:boolean}){
  const current=forecast?.current,today=forecast?.days[0],condition=current&&weather(current.code);
  return <section className="panel hero" aria-label={t('Current conditions: {name}',{name:place.name})}>
    <div className="hero-head"><p className="eyebrow"><Icon name="pin" size={16}/> {stale?t('Last reported conditions'):t('Current conditions')}</p><button className="icon-button favorite" aria-label={saved?t('Remove saved location'):t('Save location')} aria-pressed={saved} onClick={toggleSave}><Icon name="star" size={19} filled={saved}/></button></div>
    <h3 className="hero-place">{place.name}</h3><p className="hero-date">{current?date(now??current.time,{weekday:'long',day:'numeric',month:'long'})+(stale?' · '+t('last reported {time}',{time:(now!==undefined&&date(now,{day:'numeric'})!==date(current.time,{day:'numeric'})?capital(date(current.time,{weekday:'short'}))+' ':'')+clock(current.time,settings.clock)}):''):t('Forecast location')}</p>
    <div className="hero-center">
      {current&&condition?<><motion.div className="temperature" key={place.id+current.temp+settings.temperature} initial={{opacity:.35,y:6}} animate={{opacity:1,y:0}} transition={{duration:.26}}>{temp(current.temp,settings.temperature)}</motion.div><Icon name={!current.day&&condition.kind==='clear'?'moon':condition.kind} size={66}/></>:<div className="skeleton hero-temp"/>}
    </div>
    <p className="condition">{condition?.label??t('Forecast unavailable')}</p>
    {current&&<p className="feels">{t('Feels like {v}',{v:temp(current.feels,settings.temperature)})}</p>}
    <div className="hero-summary"><div><span className="eyebrow">{t('High / Low')}</span><strong>{today?temp(today.max,settings.temperature)+' / '+temp(today.min,settings.temperature):'—'}</strong></div><div><span className="eyebrow">{t('Precipitation')}</span><strong><Icon name="drop" size={17}/>{today?percent(today.pop):'—'}</strong></div></div>
  </section>;
}
/** Wind chill (Environment Canada / JAG-TI) where it applies, otherwise the air temperature. */
const feelsLike=(t:number,wind?:number)=>wind!==undefined&&t<=10&&wind>4.8?13.12+.6215*t-11.37*wind**.16+.3965*t*wind**.16:t;
const STRONG_GUST=50;
/** 48 hours as a compact table: what the map timeline does not show, hour by hour. Rows are labelled; columns scroll. */
export function HourlyStrip({forecast,settings,now}:{forecast?:Forecast;settings:Settings;now?:number;band?:Agreement['band']}){
  const hours=forecast?nextHours(forecast,48,now):[];
  const temps=hours.map(h=>h.temp),loI=temps.indexOf(Math.min(...temps)),hiI=temps.indexOf(Math.max(...temps));
  // The bar scale comes from the bars actually drawn: an hour shown as unknown ("—") or dry cannot compress the rest.
  const maxWet=Math.max(1,...hours.filter(h=>{const k=wetCell(h).kind;return k!=='unknown'&&k!=='dry';}).map(waterTotal));
  const unit=settings.wind;
  const num=(v:number)=>speed(v,unit).replace(' '+unit,'');
  const newDay=(i:number)=>i>0&&date(hours[i].time,{day:'numeric'})!==date(hours[i-1].time,{day:'numeric'});
  const cls=(i:number,extra='')=>(newDay(i)?'day-start ':'')+extra;
  const strong=hours.some(h=>(h.gust??0)>=STRONG_GUST);
  // "Now" only on the hour under way; when the feed lacks it, the first column shows its own time (and day).
  const nowCol=now===undefined||isHourNow(hours[0],now);
  return <section className="panel forecast-panel" aria-labelledby="hourly-title">
    <div className="section-title"><Icon name="clock" size={19}/><h3 id="hourly-title">{t('Hourly forecast')}</h3><span>{t('Next 48 hours')}</span></div>
    {hours.length>0?<div className="met-scroll" tabIndex={0} role="region" aria-label={t('Scrollable hourly forecast')}>
      <table className="met">
        <thead><tr><th scope="row">{t('Time')}</th>{hours.map((h,i)=><th scope="col" key={h.time} className={cls(i)}>{(newDay(i)||(i===0&&!nowCol&&now!==undefined&&date(h.time,{day:'numeric'})!==date(now,{day:'numeric'})))&&<b>{capital(date(h.time,{weekday:'short'}))}</b>}{i===0&&nowCol?t('Now'):clock(h.time,settings.clock)}</th>)}</tr></thead>
        <tbody>
          <tr className="met-icons"><th scope="row">{t('Sky')}</th>{hours.map((h,i)=>{const w=weather(h.code);return <td key={h.time} className={cls(i)} title={w.label}><Icon name={w.kind==='clear'&&forecast&&isNight(forecast,h.time)?'moon':w.kind} size={18}/><span className="sr-only">{w.label}</span></td>;})}</tr>
          <tr className="met-temp"><th scope="row">{t('Temperature')}</th>{hours.map((h,i)=><td key={h.time} className={cls(i,i===loI?'low':i===hiI?'high':'')}>{temp(h.temp,settings.temperature)}</td>)}</tr>
          <tr className="met-feels"><th scope="row">{t('Feels like')}</th>{hours.map((h,i)=><td key={h.time} className={cls(i)}>{temp(feelsLike(h.temp,h.wind),settings.temperature)}</td>)}</tr>
          <tr className="met-wet"><th scope="row">{t('Rain · snow')}</th>{hours.map((h,i)=>{const c=wetCell(h);if(c.kind==='unknown')return <td key={h.time} className={cls(i)}><span>—</span><span className="sr-only">{t('Unavailable')}</span></td>;
            if(c.kind==='dry')return <td key={h.time} className={cls(i)}><span>–</span></td>;
            // Bar height is one quantity (water equivalent); a mixed bar splits by each kind's share of it, snow on top.
            const water=waterTotal(h),snowShare=c.kind==='mixed'?Math.round(snowWater(c.snow!)/water*100):0;
            const bar=<i style={{height:Math.max(3,water/maxWet*14)+'px',...(c.kind==='mixed'?{background:`linear-gradient(#9fb8cc ${snowShare}%,#4b9bd1 ${snowShare}%)`}:{})}} aria-hidden="true"/>;
            // A mixed hour names both amounts with their units; single-kind cells keep the row's mm/cm note visually and
            // give screen readers the kind and unit.
            const spoken=c.kind==='mixed'?t('Rain {rain}, snowfall {snow}',{rain:amount(c.rain!,'mm'),snow:amount(c.snow!,'cm')}):c.kind==='snow'?t('Snowfall {v}',{v:amount(c.snow!,'cm')}):t('Rain {v}',{v:amount(c.rain!,'mm')});
            return <td key={h.time} className={cls(i,c.kind)}>{bar}<span aria-hidden="true">{c.kind==='mixed'?amount(c.rain!,'mm')+' + '+amount(c.snow!,'cm'):(c.kind==='snow'?amount(c.snow!,'cm'):amount(c.rain!,'mm')).replace(/\s?(mm|cm)$/,'')}</span><span className="sr-only">{spoken}</span></td>;})}</tr>
          <tr className="met-pop"><th scope="row">{t('Chance')}</th>{hours.map((h,i)=><td key={h.time} className={cls(i,h.pop>=50?'likely':'')}>{h.unknown?'—':h.pop>=10?percent(h.pop):'–'}</td>)}</tr>
          <tr className="met-wind"><th scope="row">{t('Wind')}, {unit}</th>{hours.map((h,i)=><td key={h.time} className={cls(i)}>{h.wind!==undefined?<>{h.windDir!==undefined&&<i className="met-arrow" style={{rotate:h.windDir+180+'deg'}} aria-hidden="true">↑</i>}{num(h.wind)}{h.windDir!==undefined&&<span className="sr-only"> {t('From {dir}',{dir:compass(h.windDir),from:windFrom(h.windDir)})}</span>}</>:'—'}</td>)}</tr>
          <tr className="met-gust"><th scope="row">{t('Gusts')}, {unit}</th>{hours.map((h,i)=><td key={h.time} className={cls(i,(h.gust??0)>=STRONG_GUST?'strong':'')}>{h.gust!==undefined?num(h.gust):'—'}</td>)}</tr>
        </tbody>
      </table>
    </div>:<div className="skeleton skeleton-chart"/>}
    {hours.length>0&&<p className="met-note">{t('Rain in mm, snow in cm, for the hour starting at the time shown.')} {t('Bars show the total as water (7 cm of snow ≈ 10 mm).')}{strong?' '+t('Gusts of {v} or more are highlighted.',{v:speed(STRONG_GUST,unit)}):''}</p>}
  </section>;
}
export function RangeBar({day,low,high,todayTemp}:{day:Day;low:number;high:number;todayTemp?:number}){
  const range=high-low||1;
  return <span className="range-track" aria-hidden="true"><span className="range-segment" style={{left:(day.min-low)/range*100+'%',width:(day.max-day.min)/range*100+'%'}}/>{todayTemp!==undefined&&<i style={{left:Math.max(0,Math.min(100,(todayTemp-low)/range*100))+'%'}}/>}</span>;
}
export function DailyList({forecast,settings,now}:{forecast?:Forecast;settings:Settings;now?:number}){
  const today=forecast?restOfToday(forecast,now):undefined;
  const days=forecast?forecast.days.map((d,i)=>i===0&&today?today:d):[];
  const low=Math.min(...days.map(day=>day.min)),high=Math.max(...days.map(day=>day.max));
  return <section className="panel forecast-panel" aria-labelledby="daily-title">
    <div className="section-title"><Icon name="calendar" size={19}/><h3 id="daily-title">{t('10-day forecast')}</h3></div>
    {days.length?<ul className="daily-list">{days.map((day,i)=><li key={day.time}><strong>{i===0?t('Today'):capital(date(day.time,{weekday:'short'}))}</strong><span title={weather(day.code).label}><Icon name={weather(day.code).kind} size={19}/><span className="sr-only">{weather(day.code).label}</span></span><span className="daily-pop" aria-label={t('{p} chance of precipitation',{p:percent(day.pop)})}>{percent(day.pop)}</span><span className="min">{temp(day.min,settings.temperature)}</span><RangeBar day={day} low={low} high={high} todayTemp={i===0?forecast?.current.temp:undefined}/><span>{temp(day.max,settings.temperature)}</span></li>)}</ul>:<div className="skeleton skeleton-chart"/>}
  </section>;
}
export function SunArc({today,time,settings}:{today:Day;time:number;settings:Settings}){
  const progress=Math.max(0,Math.min(1,(time-today.sunrise)/(today.sunset-today.sunrise||1)));
  const x=8+progress*104,y=42-136*progress*(1-progress);
  return <><svg className="sun-arc" viewBox="0 0 120 48" aria-hidden="true"><path d="M8 42Q60-26 112 42" stroke="currentColor" strokeDasharray="3 4" fill="none"/><path d="M2 42h116" stroke="currentColor" opacity=".45"/><circle cx={x} cy={y} r="4" fill="currentColor"/></svg><div className="sun-times"><span>{t('Rise')} {clock(today.sunrise,settings.clock)}</span><span>{t('Set')} {clock(today.sunset,settings.clock)}</span></div></>;
}
export function DetailTile({label,icon,value,extra}:{label:string;icon:string;value:string;extra?:React.ReactNode}){
  return <div className="detail-tile"><p className="eyebrow"><Icon name={icon} size={17}/>{label}</p><strong>{value}</strong>{extra}</div>;
}
export function Details({forecast,settings,air,now,place}:{forecast?:Forecast;settings:Settings;air:number|null;now?:number;place?:Place}){
  const current=forecast?.current,today=forecast?.days[0],tomorrow=forecast?.days[1];
  const upcoming=forecast?nextHours(forecast,24,now):[];
  const hour=upcoming[0];
  const earlier=hour&&forecast?forecast.hours.find(h=>h.time===hour.time-3*3600):undefined;
  const pressureChange=hour?.pressure!==undefined&&earlier?.pressure!==undefined?hour.pressure-earlier.pressure:undefined;
  // Null when any of the 24 hours is missing or unknown, or the feed ends early: then no total and no "Dry".
  const next24=forecast?precipOver(forecast,now,24):null;
  const rain24=next24?.rain??0,snow24=next24?.snow??0;
  const duration=(seconds:number)=>Math.floor(seconds/3600)+' h '+String(Math.round(seconds%3600/60)).padStart(2,'0')+' min';
  const daylightChange=today?.daylight!==undefined&&tomorrow?.daylight!==undefined?Math.round((tomorrow.daylight-today.daylight)/60):undefined;
  return <section className="panel forecast-panel details-panel" aria-labelledby="details-title">
    <div className="section-title"><Icon name="gauge" size={19}/><h3 id="details-title">{t('Weather details')}</h3></div>
    {current&&today?<div className="details-grid">
      <DetailTile label={t('Wind')} icon="wind" value={speed(current.wind,settings.wind)} extra={<span className="wind-direction"><span style={{rotate:current.direction+180+'deg'}}><Icon name="arrow" size={14}/></span> {capital(t('From {dir}',{dir:compass(current.direction),from:windFrom(current.direction)}))}</span>}/>
      <DetailTile label={t('Gusts · this hour')} icon="wind" value={hour?.gust!==undefined?speed(hour.gust,settings.wind):'—'} extra={today?.gustMax!==undefined?<span className="tile-note">{t('Today’s max {v}',{v:speed(today.gustMax,settings.wind)})}</span>:undefined}/>
      <DetailTile label={t('Humidity')} icon="drop" value={percent(current.humidity)} extra={hour?.dew!==undefined?<span className="tile-note">{t('Dew point {v}',{v:temp(hour.dew,settings.temperature)})}</span>:undefined}/>
      <DetailTile label={t('Next 24 h precip.')} icon="rain" value={!next24?'—':rain24<0.1&&snow24<0.1?t('Dry'):[rain24>=0.1?amount(rain24,'mm'):'',snow24>=0.1?amount(snow24,'cm')+' '+t('snow'):''].filter(Boolean).join(' + ')} extra={<span className="tile-note">{!next24?t('Unavailable for part of this period'):t('From {time}, whole hours',{time:clock(next24.from,settings.clock)})+(today?.precipSum!==undefined?' · '+t('Today {v} in total',{v:amount(today.precipSum,'mm')}):'')}</span>}/>
      <DetailTile label={t('Cloud cover')} icon="cloud" value={hour?.cloud!==undefined?percent(hour.cloud):'—'} extra={today?.sunshine!==undefined?<span className="tile-note">{t('Sunshine today {v} h',{v:amount(today.sunshine/3600,'')})}</span>:undefined}/>
      {hour?.snowDepth!==undefined&&<DetailTile label={t('Snow on ground')} icon="snow" value={hour.snowDepth>=0.005?amount(hour.snowDepth*100,'cm'):t('None')} extra={<span className="tile-note">{t('Modelled depth')}</span>}/>}
      <DetailTile label={t('Pressure')} icon="gauge" value={amount(current.pressure,'hPa')} extra={pressureChange!==undefined?<span className="tile-note">{Math.abs(pressureChange)<0.5?t('Steady over 3 h'):t(pressureChange>0?'Rising {v} over 3 h':'Falling {v} over 3 h',{v:amount(Math.abs(pressureChange),'hPa')})}</span>:undefined}/>
      <DetailTile label={t('Visibility')} icon="eye" value={Number.isFinite(current.visibility)?amount(current.visibility/1000,'km'):'—'}/>
      <DetailTile label={t('UV index · daily max')} icon="clear" value={round(today.uv)} extra={<span className="tile-note">{uvBand(today.uv)}</span>}/>
      <DetailTile label={t('Air quality · EU AQI')} icon="wind" value={air!==null?round(air):'—'} extra={<span className="tile-note">{air!==null?aqiBand(air):t('Unavailable')}</span>}/>
      <div className="detail-tile sun-tile"><p className="eyebrow"><Icon name="clear" size={17}/> {t('Sun & moon')}<span className="eyebrow-note">{place?.name??''}</span></p>{place?<SunMoon place={place} today={today} tomorrow={tomorrow} time={current.time} settings={settings}/>:<SunArc today={today} time={current.time} settings={settings}/>}</div>
    </div>:<div className="skeleton skeleton-chart"/>}
  </section>;
}
