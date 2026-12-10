import {motion} from 'framer-motion';
import type {Day,Forecast} from '../api/forecast';
import {nextHours,outlook,restOfToday,weather} from '../api/forecast';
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
    <h3 className="hero-place">{place.name}</h3><p className="hero-date">{current?date(current.time,{weekday:'long',day:'numeric',month:'long'})+(stale?' · '+clock(current.time,settings.clock):''):t('Forecast location')}</p>
    <div className="hero-center">
      {current&&condition?<><motion.div className="temperature" key={place.id+current.temp+settings.temperature} initial={{opacity:.35,y:6}} animate={{opacity:1,y:0}} transition={{duration:.26}}>{temp(current.temp,settings.temperature)}</motion.div><Icon name={!current.day&&condition.kind==='clear'?'moon':condition.kind} size={66}/></>:<div className="skeleton hero-temp"/>}
    </div>
    <p className="condition">{condition?.label??t('Forecast unavailable')}</p>
    {current&&<p className="feels">{t('Feels like {v}',{v:temp(current.feels,settings.temperature)})}</p>}
    <div className="hero-summary"><div><span className="eyebrow">{t('High / Low')}</span><strong>{today?temp(today.max,settings.temperature)+' / '+temp(today.min,settings.temperature):'—'}</strong></div><div><span className="eyebrow">{t('Precipitation')}</span><strong><Icon name="drop" size={17}/>{today?percent(today.pop):'—'}</strong></div></div>
  </section>;
}
export function HourlyStrip({forecast,settings,now,band}:{forecast?:Forecast;settings:Settings;now?:number;band?:Agreement['band']}){
  const hours=forecast?nextHours(forecast,48,now):[];
  const spread=hours.map(hour=>band?.find(b=>b.time===hour.time));
  const low=Math.min(...hours.map(hour=>hour.temp),...spread.flatMap(b=>b?[b.min]:[])),high=Math.max(...hours.map(hour=>hour.temp),...spread.flatMap(b=>b?[b.max]:[]));
  const temps=hours.map(hour=>hour.temp),minIndex=temps.indexOf(Math.min(...temps)),maxIndex=temps.indexOf(Math.max(...temps));
  const y=(value:number)=>64-(value-low)/(high-low||1)*40;
  const points=hours.map((hour,i)=>[i*66+33,y(hour.temp)]);
  const banded=spread.map((b,i)=>b?{x:i*66+33,top:y(b.max),bottom:y(b.min)}:null).filter((b):b is {x:number;top:number;bottom:number}=>b!==null);
  const bandPath=banded.length>1?'M'+banded.map(b=>b.x+','+b.top).join(' L')+' L'+[...banded].reverse().map(b=>b.x+','+b.bottom).join(' L')+'Z':'';
  const curve=points.map(([x,y],i)=>i===0?'M'+x+','+y:'C'+(x-33)+','+points[i-1][1]+' '+(x-33)+','+y+' '+x+','+y).join(' ');
  return <section className="panel forecast-panel" aria-labelledby="hourly-title">
    <div className="section-title"><Icon name="clock" size={19}/><h3 id="hourly-title">{t('Hourly forecast')}</h3><span>{bandPath?<><i className="band-swatch" aria-hidden="true"/>{t('Model range')} · </>:null}{t('Next 48 hours')}</span></div>
    {hours.length>0?<div className="hourly-scroll" tabIndex={0} aria-label={t('Scrollable hourly forecast')}>
      <div className="hourly-content" style={{width:hours.length*66}}>
        <svg className="hour-chart" width={hours.length*66} height="76" aria-hidden="true"><defs><linearGradient id="hour-fill" x2="0" y2="1"><stop stopColor="currentColor" stopOpacity=".22"/><stop offset="1" stopColor="currentColor" stopOpacity="0"/></linearGradient></defs>{bandPath&&<path d={bandPath} className="model-band"/>}<path d={curve+' V76 H33Z'} fill="url(#hour-fill)"/><path d={curve} fill="none" stroke="currentColor" strokeWidth="2"/>{points.map(([x,y],i)=>(i===0||i===minIndex||i===maxIndex)&&<circle key={x} cx={x} cy={y} r="3" fill="currentColor"/>)}</svg>
        <div className="hour-list" role="list">{hours.map((hour,i)=><div className="hour-cell" role="listitem" key={hour.time}><span>{i===0?t('Now'):clock(hour.time,settings.clock)}</span><strong className={'hour-temp'+(i===minIndex?' low':i===maxIndex?' high':'')} aria-hidden="true">{temp(hour.temp,settings.temperature)}</strong><Icon name={weather(hour.code).kind==='clear'&&forecast&&isNight(forecast,hour.time)?'moon':weather(hour.code).kind} size={19}/><div className="bar-well"><span style={{height:percent(hour.pop)}}/></div><small className="hour-pop" aria-hidden="true">{hour.pop>=20?percent(hour.pop):'\u00a0'}</small><span className="sr-only">{temp(hour.temp,settings.temperature)}, {weather(hour.code).label}, {t('{p} chance of precipitation',{p:percent(hour.pop)})}</span></div>)}</div>
      </div>
    </div>:<div className="skeleton skeleton-chart"/>}
  </section>;
}
export function RangeBar({day,low,high,todayTemp}:{day:Day;low:number;high:number;todayTemp?:number}){
  const range=high-low||1;
  return <span className="range-track" aria-hidden="true"><span className="range-segment" style={{left:(day.min-low)/range*100+'%',width:(day.max-day.min)/range*100+'%'}}/>{todayTemp!==undefined&&<i style={{left:Math.max(0,Math.min(100,(todayTemp-low)/range*100))+'%'}}/>}</span>;
}
export function DailyList({forecast,settings}:{forecast?:Forecast;settings:Settings}){
  const today=forecast?restOfToday(forecast):undefined;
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
  const rain24=upcoming.reduce((sum,h)=>sum+h.rain,0),snow24=upcoming.reduce((sum,h)=>sum+h.snow,0);
  const duration=(seconds:number)=>Math.floor(seconds/3600)+' h '+String(Math.round(seconds%3600/60)).padStart(2,'0')+' min';
  const daylightChange=today?.daylight!==undefined&&tomorrow?.daylight!==undefined?Math.round((tomorrow.daylight-today.daylight)/60):undefined;
  return <section className="panel forecast-panel details-panel" aria-labelledby="details-title">
    <div className="section-title"><Icon name="gauge" size={19}/><h3 id="details-title">{t('Weather details')}</h3></div>
    {current&&today?<div className="details-grid">
      <DetailTile label={t('Wind')} icon="wind" value={speed(current.wind,settings.wind)} extra={<span className="wind-direction"><span style={{rotate:current.direction+180+'deg'}}><Icon name="arrow" size={14}/></span> {capital(t('From {dir}',{dir:compass(current.direction),from:windFrom(current.direction)}))}</span>}/>
      <DetailTile label={t('Gusts · this hour')} icon="wind" value={hour?.gust!==undefined?speed(hour.gust,settings.wind):'—'} extra={today?.gustMax!==undefined?<span className="tile-note">{t('Today’s max {v}',{v:speed(today.gustMax,settings.wind)})}</span>:undefined}/>
      <DetailTile label={t('Humidity')} icon="drop" value={percent(current.humidity)} extra={hour?.dew!==undefined?<span className="tile-note">{t('Dew point {v}',{v:temp(hour.dew,settings.temperature)})}</span>:undefined}/>
      <DetailTile label={t('Next 24 h precip.')} icon="rain" value={rain24<0.1&&snow24<0.1?t('Dry'):[rain24>=0.1?amount(rain24,'mm'):'',snow24>=0.1?amount(snow24,'cm')+' '+t('snow'):''].filter(Boolean).join(' + ')} extra={today?.precipSum!==undefined?<span className="tile-note">{t('Today {v} in total',{v:amount(today.precipSum,'mm')})}</span>:undefined}/>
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
