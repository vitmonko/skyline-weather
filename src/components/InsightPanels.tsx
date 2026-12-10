import type {Forecast} from '../api/forecast';
import {nextHours} from '../api/forecast';
import type {Place} from '../api/places';
import type {Agreement} from '../api/ensemble';
import {climatePeriod,dayOfYear,type Climate} from '../api/climate';
import {latest,nationalSummary,nearestStation,stationName,type ObservationSet} from '../api/observations';
import {ago,amount,clock,date,round,speed,temp,zone} from '../format';
import type {Settings} from '../hooks/useSettings';
import {Icon} from './Icon';

type Phase='loading'|'ready'|'error';
const signed=(value:number)=>(value>0?'+':value<0?'−':'±')+Math.abs(Math.round(value*10)/10).toLocaleString('en',{maximumFractionDigits:1});
/** Temperature difference in the user's unit (a °F difference is ×1.8, without the +32 offset). */
const tempDelta=(celsius:number,settings:Settings)=>signed(settings.temperature==='F'?celsius*1.8:celsius)+'°';
const conditionLabel=(code:string|null)=>code?code.replace(/-/g,' ').replace(/^./,c=>c.toUpperCase()):'';
const localParts=(unix:number)=>{
  const [month,day]=new Intl.DateTimeFormat('en-GB',{timeZone:zone,month:'numeric',day:'numeric'}).formatToParts(unix*1000).filter(p=>p.type!=='literal').map(p=>Number(p.value)).reverse();
  return {month,day};
};
function PanelState({phase,what}:{phase:Phase;what:string}){
  return phase==='error'?<p className="panel-empty">{what} are unavailable right now. They will load on the next refresh.</p>:<div className="skeleton skeleton-chart"/>;
}
function Stat({label,value,note}:{label:string;value:string;note?:string}){
  return <div className="mini-stat"><span className="eyebrow">{label}</span><strong>{value}</strong>{note&&<small>{note}</small>}</div>;
}

export function ObservedPanel({set,phase,place,forecast,settings,now}:{set?:ObservationSet;phase:Phase;place:Place;forecast?:Forecast;settings:Settings;now:number}){
  const nearest=set?nearestStation(set,place):null;
  const reading=nearest?latest(nearest.station):null;
  const national=set?nationalSummary(set):null;
  const forecastHour=reading&&forecast?forecast.hours.find(h=>h.time===reading.t):undefined;
  const obs=nearest?.station.obs??[];
  const temps=obs.map(o=>o.temp).filter((v):v is number=>v!==null);
  const gusts=obs.map(o=>o.gust).filter((v):v is number=>v!==null);
  const precip=obs.reduce((sum,o)=>sum+(o.precip??0),0);
  const pressureThen=reading?obs.find(o=>o.t===reading.t-3*3600)?.pressure:undefined;
  const age=reading?Math.max(0,Math.floor((now-reading.t)/60)):0;
  return <section className="panel forecast-panel insight-panel" aria-labelledby="observed-title">
    <div className="section-title"><Icon name="pin" size={19}/><h2 id="observed-title">Observed now</h2><span>LHMT stations</span></div>
    {!set||!nearest||!reading||reading.temp===null?<PanelState phase={set&&!nearest?'error':phase} what="Station observations"/>:<>
      <p className="source-line"><strong>{stationName(nearest.station)}</strong> · {Math.round(nearest.distance)} km from {place.name} · {clock(reading.t,settings.clock)}{age>=150&&<span className="stale-tag"> · {ago(age)}</span>}</p>
      <div className="observed-main">
        <span className="observed-temp">{temp(reading.temp,settings.temperature)}</span>
        <div>
          <p className="observed-cond">{conditionLabel(reading.cond)||'Observed'}</p>
          {forecastHour&&<p className="muted-line">Forecast for {clock(reading.t,settings.clock)} was {temp(forecastHour.temp,settings.temperature)}; observed {Math.abs(reading.temp-forecastHour.temp)<0.5?'matches it':tempDelta(reading.temp-forecastHour.temp,settings)+(reading.temp>forecastHour.temp?' warmer':' colder')}</p>}
        </div>
      </div>
      <div className="mini-grid">
        <Stat label="Last 24 h range" value={temps.length?temp(Math.min(...temps),settings.temperature)+' / '+temp(Math.max(...temps),settings.temperature):'—'}/>
        <Stat label="24 h precipitation" value={amount(precip,'mm')}/>
        <Stat label="Wind · gust" value={reading.wind!==null?speed(reading.wind*3.6,settings.wind):'—'} note={gusts.length?'24 h max gust '+speed(Math.max(...gusts)*3.6,settings.wind):undefined}/>
        <Stat label="Snow depth" value={reading.snow!==null?amount(reading.snow,'cm'):'Not measured'}/>
        <Stat label="Humidity" value={reading.rh!==null?round(reading.rh)+'%':'—'}/>
        <Stat label="Pressure · 3 h" value={reading.pressure!==null?amount(reading.pressure,'hPa'):'—'} note={reading.pressure!==null&&pressureThen!=null?(Math.abs(reading.pressure-pressureThen)<0.5?'Steady':(reading.pressure>pressureThen?'Rising ':'Falling ')+signed(reading.pressure-pressureThen)+' hPa'):undefined}/>
      </div>
      {national&&<div className="national">
        <h3 className="eyebrow">Across Lithuania · {national.count} stations</h3>
        <ul>
          <li><span>Warmest</span><strong>{temp(national.warmest.obs.temp!,settings.temperature)}</strong><small>{stationName(national.warmest.station)}</small></li>
          <li><span>Coldest</span><strong>{temp(national.coldest.obs.temp!,settings.temperature)}</strong><small>{stationName(national.coldest.station)}</small></li>
          {national.windiest&&<li><span>Strongest gust</span><strong>{speed(national.windiest.obs.gust!*3.6,settings.wind)}</strong><small>{stationName(national.windiest.station)}</small></li>}
          {national.wettest.total>=0.1&&<li><span>Wettest, 24 h</span><strong>{amount(national.wettest.total,'mm')}</strong><small>{stationName(national.wettest.station)}</small></li>}
          {national.snowReported>0&&<li><span>Snow cover</span><strong>{national.snowCover} of {national.snowReported}</strong><small>stations reporting ≥ 1 cm</small></li>}
        </ul>
      </div>}
      <p className="attribution">Data: <a href="https://www.meteo.lt/">Lithuanian Hydrometeorological Service</a> (LHMT), <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>. Snapshot {ago(Math.max(0,Math.floor((now-set.fetched)/60)))}.</p>
    </>}
  </section>;
}

export function ModelsPanel({agreement,phase,forecast,settings}:{agreement:Agreement|null;phase:Phase;forecast?:Forecast;settings:Settings}){
  const ours=forecast?nextHours(forecast,24):[];
  const ourPrecip=ours.reduce((s,h)=>s+h.rain+h.snow*0.7,0);
  return <section className="panel forecast-panel insight-panel" aria-labelledby="models-title">
    <div className="section-title"><Icon name="gauge" size={19}/><h2 id="models-title">Model agreement</h2><span>Next 24 h</span></div>
    {!agreement?<PanelState phase={phase} what="Model comparisons"/>:<>
      <div className={'confidence '+agreement.confidence.toLowerCase()}>
        <strong>{agreement.confidence} confidence</strong>
        <span>{agreement.summaries.length} models differ by {tempDelta(agreement.spread,settings).replace(/^[+−±]/,'')} on average. {agreement.wetModels===0?'None expect':agreement.wetModels===agreement.summaries.length?'All expect':agreement.wetModels+' of '+agreement.summaries.length+' expect'} precipitation (≥ 0.5 mm).</span>
      </div>
      <div className="table-scroll"><table className="data-table">
        <caption className="sr-only">Next 24 hours by forecast model</caption>
        <thead><tr><th scope="col">Model</th><th scope="col">Low</th><th scope="col">High</th><th scope="col">Precip.</th></tr></thead>
        <tbody>
          {agreement.summaries.map(s=><tr key={s.id}><th scope="row">{s.label}<small>{s.provider}</small></th><td>{temp(s.low,settings.temperature)}</td><td>{temp(s.high,settings.temperature)}</td><td>{amount(s.precip,'mm')}</td></tr>)}
          {ours.length>0&&<tr className="ours"><th scope="row">Skyline forecast<small>Open-Meteo best match</small></th><td>{temp(Math.min(...ours.map(h=>h.temp)),settings.temperature)}</td><td>{temp(Math.max(...ours.map(h=>h.temp)),settings.temperature)}</td><td>{amount(ourPrecip,'mm')}</td></tr>}
        </tbody>
      </table></div>
      <p className="attribution">Precipitation is liquid equivalent. The shaded band in the hourly chart shows the same model range.</p>
    </>}
  </section>;
}

export function ClimatePanel({climate,phase,forecast,settings}:{climate?:Climate;phase:Phase;forecast?:Forecast;settings:Settings}){
  const today=forecast?.days[0];
  if(!climate||!today||!forecast)return <section className="panel forecast-panel insight-panel" aria-labelledby="climate-title">
    <div className="section-title"><Icon name="calendar" size={19}/><h2 id="climate-title">Climate context</h2><span>{climatePeriod.start}–{climatePeriod.end}</span></div>
    <PanelState phase={forecast?phase:'loading'} what="Climate statistics"/>
  </section>;
  const {month,day}=localParts(today.time);
  const normal=climate.days[dayOfYear(month,day)];
  const highDiff=today.max-normal.max,lowDiff=today.min-normal.min;
  const anomalies=forecast.days.map(d=>{const p=localParts(d.time);const n=climate.days[dayOfYear(p.month,p.day)];return {time:d.time,diff:(d.max+d.min)/2-(n.max+n.min)/2};});
  const scale=Math.max(3,...anomalies.map(a=>Math.abs(a.diff)));
  const tenDayPrecip=forecast.days.reduce((s,d)=>s+(d.precipSum??0),0);
  const tenDayNormal=forecast.days.reduce((s,d)=>{const p=localParts(d.time);return s+climate.days[dayOfYear(p.month,p.day)].precip;},0);
  const mean=anomalies.reduce((s,a)=>s+a.diff,0)/anomalies.length;
  const word=(v:number)=>Math.abs(v)<0.5?'near normal':tempDelta(v,settings)+(v>0?' above normal':' below normal');
  return <section className="panel forecast-panel insight-panel" aria-labelledby="climate-title">
    <div className="section-title"><Icon name="calendar" size={19}/><h2 id="climate-title">Climate context</h2><span>{climatePeriod.start}–{climatePeriod.end}</span></div>
    <div className="mini-grid">
      <Stat label="Today’s high" value={temp(today.max,settings.temperature)} note={'Normal '+temp(normal.max,settings.temperature)+' · '+word(highDiff)}/>
      <Stat label="Today’s low" value={temp(today.min,settings.temperature)} note={'Normal '+temp(normal.min,settings.temperature)+' · '+word(lowDiff)}/>
      <Stat label={'Record high · '+date(today.time,{day:'numeric',month:'short'})} value={temp(normal.recordMax,settings.temperature)} note={'in '+normal.recordMaxYear}/>
      <Stat label={'Record low · '+date(today.time,{day:'numeric',month:'short'})} value={temp(normal.recordMin,settings.temperature)} note={'in '+normal.recordMinYear}/>
    </div>
    <div className="anomaly">
      <p className="muted-line"><strong>Next {anomalies.length} days:</strong> {word(mean)} on average. Precipitation {amount(tenDayPrecip,'mm')} forecast vs {amount(tenDayNormal,'mm')} normal; a typical {date(today.time,{month:'long'})} brings {amount(climate.monthPrecip[month-1],'mm')}.</p>
      <svg className="anomaly-chart" viewBox={'0 0 '+anomalies.length*30+' 88'} role="img" aria-label={'Daily mean temperature versus normal: '+anomalies.map(a=>date(a.time,{weekday:'short'})+' '+tempDelta(a.diff,settings)).join(', ')}>
        <line x1="0" x2={anomalies.length*30} y1="40" y2="40" className="zero"/>
        {anomalies.map((a,i)=>{const h=Math.abs(a.diff)/scale*34;return <g key={a.time}>
          <rect x={i*30+7} width="16" y={a.diff>=0?40-h:40} height={Math.max(1,h)} rx="3" className={a.diff>=0?'warm':'cool'}/>
          <text x={i*30+15} y="86" textAnchor="middle">{i===0?'Today':date(a.time,{weekday:'narrow'})}</text>
        </g>;})}
      </svg>
      <div className="anomaly-key"><span><i className="warm"/>Warmer than normal</span><span><i className="cool"/>Colder</span></div>
    </div>
    <p className="attribution">Normals and records: ERA5 reanalysis via <a href="https://open-meteo.com/en/docs/historical-weather-api">Open-Meteo</a>, ~25 km grid, {climatePeriod.start}–{climatePeriod.end}. Records are for this calendar date in that period.</p>
  </section>;
}
