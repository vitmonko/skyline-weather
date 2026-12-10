import {motion} from 'framer-motion';
import type {Day,Forecast} from '../api/forecast';
import {nextHours,outlook,weather} from '../api/forecast';
import type {Place} from '../api/places';
import {amount,aqiBand,clock,compass,date,percent,round,speed,temp,uvBand} from '../format';
import type {Settings} from '../hooks/useSettings';
import {Icon} from './Icon';

export function Hero({forecast,place,settings,saved,toggleSave,now,stale}:{forecast?:Forecast;place:Place;settings:Settings;saved:boolean;toggleSave:()=>void;now?:number;stale?:boolean}){
  const current=forecast?.current,today=forecast?.days[0],condition=current&&weather(current.code);
  const summary=forecast?outlook(nextHours(forecast,12,now),time=>clock(time,settings.clock),12,forecast.current.code):'';
  return <section className="panel hero" aria-label={'Current conditions in '+place.name}>
    <div className="hero-head"><p className="eyebrow"><Icon name="pin" size={16}/> {stale?'Last reported conditions':'Current conditions'}</p><button className="icon-button favorite" aria-label={saved?'Remove saved location':'Save location'} aria-pressed={saved} onClick={toggleSave}><Icon name="star" size={19} filled={saved}/></button></div>
    <h2>{place.name}</h2><p className="hero-date">{current?date(current.time,{weekday:'long',day:'numeric',month:'long'})+(stale?' · '+clock(current.time,settings.clock):''):'Forecast location'}</p>
    {summary&&<p className="hero-outlook"><Icon name="clock" size={16}/>{summary}</p>}
    <div className="hero-center">
      {current&&condition?<><motion.div className="temperature" key={place.id+current.temp+settings.temperature} initial={{opacity:.35,y:6}} animate={{opacity:1,y:0}} transition={{duration:.26}}>{temp(current.temp,settings.temperature)}</motion.div><Icon name={!current.day&&condition.kind==='clear'?'moon':condition.kind} size={66}/></>:<div className="skeleton hero-temp"/>}
    </div>
    <p className="condition">{condition?.label??'Forecast unavailable'}</p>
    {current&&<p className="feels">Feels like {temp(current.feels,settings.temperature)}</p>}
    <div className="hero-summary"><div><span className="eyebrow">High / Low</span><strong>{today?temp(today.max,settings.temperature)+' / '+temp(today.min,settings.temperature):'—'}</strong></div><div><span className="eyebrow">Precipitation</span><strong><Icon name="drop" size={17}/>{today?percent(today.pop):'—'}</strong></div></div>
  </section>;
}
export function HourlyStrip({forecast,settings,now}:{forecast?:Forecast;settings:Settings;now?:number}){
  const hours=forecast?nextHours(forecast,36,now):[];
  const low=Math.min(...hours.map(hour=>hour.temp)),high=Math.max(...hours.map(hour=>hour.temp));
  const minIndex=hours.findIndex(hour=>hour.temp===low),maxIndex=hours.findIndex(hour=>hour.temp===high);
  const points=hours.map((hour,i)=>[i*66+33,64-(hour.temp-low)/(high-low||1)*40]);
  const curve=points.map(([x,y],i)=>i===0?'M'+x+','+y:'C'+(x-33)+','+points[i-1][1]+' '+(x-33)+','+y+' '+x+','+y).join(' ');
  return <section className="panel forecast-panel" aria-labelledby="hourly-title">
    <div className="section-title"><Icon name="clock" size={19}/><h2 id="hourly-title">Hourly forecast</h2><span>Next 36 hours</span></div>
    {hours.length>0?<div className="hourly-scroll" tabIndex={0} aria-label="Scrollable hourly forecast">
      <div className="hourly-content" style={{width:hours.length*66}}>
        <svg className="hour-chart" width={hours.length*66} height="76" aria-hidden="true"><defs><linearGradient id="hour-fill" x2="0" y2="1"><stop stopColor="currentColor" stopOpacity=".22"/><stop offset="1" stopColor="currentColor" stopOpacity="0"/></linearGradient></defs><path d={curve+' V76 H33Z'} fill="url(#hour-fill)"/><path d={curve} fill="none" stroke="currentColor" strokeWidth="2"/>{points.map(([x,y],i)=>(i===0||i===minIndex||i===maxIndex)&&<g key={x}><circle cx={x} cy={y} r="3" fill="currentColor"/><text x={x} y={Math.max(12,y-8)} textAnchor="middle" fill="currentColor">{temp(hours[i].temp,settings.temperature)}</text></g>)}</svg>
        <div className="hour-list" role="list">{hours.map((hour,i)=><div className="hour-cell" role="listitem" key={hour.time}><span>{i===0?'Now':clock(hour.time,settings.clock)}</span><Icon name={weather(hour.code).kind} size={19}/><div className="bar-well"><span style={{height:percent(hour.pop)}}/></div><span className="sr-only">{temp(hour.temp,settings.temperature)}, {weather(hour.code).label}, {percent(hour.pop)} chance of precipitation</span></div>)}</div>
      </div>
    </div>:<div className="skeleton skeleton-chart"/>}
  </section>;
}
export function RangeBar({day,low,high,todayTemp}:{day:Day;low:number;high:number;todayTemp?:number}){
  const range=high-low||1;
  return <span className="range-track" aria-hidden="true"><span className="range-segment" style={{left:(day.min-low)/range*100+'%',width:(day.max-day.min)/range*100+'%'}}/>{todayTemp!==undefined&&<i style={{left:Math.max(0,Math.min(100,(todayTemp-low)/range*100))+'%'}}/>}</span>;
}
export function DailyList({forecast,settings}:{forecast?:Forecast;settings:Settings}){
  const days=forecast?.days??[];
  const low=Math.min(...days.map(day=>day.min)),high=Math.max(...days.map(day=>day.max));
  return <section className="panel forecast-panel" aria-labelledby="daily-title">
    <div className="section-title"><Icon name="calendar" size={19}/><h2 id="daily-title">10-day forecast</h2></div>
    {days.length?<ul className="daily-list">{days.map((day,i)=><li key={day.time}><strong>{i===0?'Today':date(day.time,{weekday:'short'})}</strong><span title={weather(day.code).label}><Icon name={weather(day.code).kind} size={19}/><span className="sr-only">{weather(day.code).label}</span></span><span className="daily-pop" aria-label={percent(day.pop)+' chance of precipitation'}>{percent(day.pop)}</span><span className="min">{temp(day.min,settings.temperature)}</span><RangeBar day={day} low={low} high={high} todayTemp={i===0?forecast?.current.temp:undefined}/><span>{temp(day.max,settings.temperature)}</span></li>)}</ul>:<div className="skeleton skeleton-chart"/>}
  </section>;
}
export function SunArc({today,time,settings}:{today:Day;time:number;settings:Settings}){
  const progress=Math.max(0,Math.min(1,(time-today.sunrise)/(today.sunset-today.sunrise||1)));
  const x=8+progress*104,y=42-136*progress*(1-progress);
  return <><svg className="sun-arc" viewBox="0 0 120 48" aria-hidden="true"><path d="M8 42Q60-26 112 42" stroke="currentColor" strokeDasharray="3 4" fill="none"/><path d="M2 42h116" stroke="currentColor" opacity=".45"/><circle cx={x} cy={y} r="4" fill="currentColor"/></svg><div className="sun-times"><span>Rise {clock(today.sunrise,settings.clock)}</span><span>Set {clock(today.sunset,settings.clock)}</span></div></>;
}
export function DetailTile({label,icon,value,extra}:{label:string;icon:string;value:string;extra?:React.ReactNode}){
  return <div className="detail-tile"><p className="eyebrow"><Icon name={icon} size={17}/>{label}</p><strong>{value}</strong>{extra}</div>;
}
export function Details({forecast,settings,air}:{forecast?:Forecast;settings:Settings;air:number|null}){
  const current=forecast?.current,today=forecast?.days[0];
  return <section className="panel forecast-panel details-panel" aria-labelledby="details-title">
    <div className="section-title"><Icon name="gauge" size={19}/><h2 id="details-title">Weather details</h2></div>
    {current&&today?<div className="details-grid">
      <DetailTile label="Wind" icon="wind" value={speed(current.wind,settings.wind)} extra={<span className="wind-direction"><span style={{rotate:current.direction+180+'deg'}}><Icon name="arrow" size={14}/></span> From {compass(current.direction)}</span>}/>
      <DetailTile label="Humidity" icon="drop" value={percent(current.humidity)}/>
      <DetailTile label="Pressure" icon="gauge" value={amount(current.pressure,'hPa')}/>
      <DetailTile label="Visibility" icon="eye" value={Number.isFinite(current.visibility)?amount(current.visibility/1000,'km'):'—'}/>
      <DetailTile label="UV index · daily max" icon="clear" value={round(today.uv)} extra={<span className="tile-note">{uvBand(today.uv)}</span>}/>
      <DetailTile label="Air quality · EU AQI" icon="wind" value={air!==null?round(air):'—'} extra={<span className="tile-note">{air!==null?aqiBand(air):'Unavailable'}</span>}/>
      <div className="detail-tile sun-tile"><p className="eyebrow"><Icon name="clear" size={17}/> Sunlight</p><SunArc today={today} time={current.time} settings={settings}/></div>
    </div>:<div className="skeleton skeleton-chart"/>}
  </section>;
}
