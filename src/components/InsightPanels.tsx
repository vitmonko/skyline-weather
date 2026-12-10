import type {Forecast} from '../api/forecast';
import {nextHours} from '../api/forecast';
import type {Place} from '../api/places';
import type {Agreement} from '../api/ensemble';
import {climatePeriod,dayOfYear,type Climate} from '../api/climate';
import {latest,nationalSummary,nearestStation,stationName,type ObservationSet} from '../api/observations';
import {ago,amount,clock,date,round,speed,temp,zone} from '../format';
import type {Settings} from '../hooks/useSettings';
import {Icon} from './Icon';
import {capital,count,genitive,lang,locale,t,windFrom} from '../i18n';
const tr=t;
import {tempColor} from './fieldRenderer';
import {cities} from '../api/places';
import {hourAt,seaState,type Sea} from '../api/marine';
import {compass} from '../format';

type Phase='loading'|'ready'|'error';
const signed=(value:number)=>(value>0?'+':value<0?'−':'±')+Math.abs(Math.round(value*10)/10).toLocaleString(locale(),{maximumFractionDigits:1});
/** Temperature difference in the user's unit (a °F difference is ×1.8, without the +32 offset). */
const tempDelta=(celsius:number,settings:Settings)=>signed(settings.temperature==='F'?celsius*1.8:celsius)+'°';
const conditionLabel=(code:string|null)=>code?t(code.replace(/-/g,' ').replace(/^./,c=>c.toUpperCase())):'';
const localParts=(unix:number)=>{
  const [month,day]=new Intl.DateTimeFormat('en-GB',{timeZone:zone,month:'numeric',day:'numeric'}).formatToParts(unix*1000).filter(p=>p.type!=='literal').map(p=>Number(p.value)).reverse();
  return {month,day};
};
function PanelState({phase,what}:{phase:Phase;what:string}){
  return phase==='error'?<p className="panel-empty">{t('{what} are unavailable right now. They will load on the next refresh.',{what:t(what)})}</p>:<div className="skeleton skeleton-chart"/>;
}
function Stat({label,value,note}:{label:string;value:string;note?:string}){
  return <div className="mini-stat"><span className="eyebrow">{label}</span><strong>{value}</strong>{note&&<small>{note}</small>}</div>;
}

export function ObservedPanel({set,phase,place,forecast,settings,now}:{set?:ObservationSet;phase:Phase;place:Place;forecast?:Forecast;settings:Settings;now:number}){
  const nearest=set?nearestStation(set,place):null;
  const reading=nearest?latest(nearest.station):null;
  const forecastHour=reading&&forecast?forecast.hours.find(h=>h.time===reading.t):undefined;
  const obs=nearest?.station.obs??[];
  const temps=obs.map(o=>o.temp).filter((v):v is number=>v!==null);
  const gusts=obs.map(o=>o.gust).filter((v):v is number=>v!==null);
  const precip=obs.reduce((sum,o)=>sum+(o.precip??0),0);
  const pressureThen=reading?obs.find(o=>o.t===reading.t-3*3600)?.pressure:undefined;
  const age=reading?Math.max(0,Math.floor((now-reading.t)/60)):0;
  return <section className="panel forecast-panel insight-panel" aria-labelledby="observed-title">
    <div className="section-title"><Icon name="pin" size={19}/><h3 id="observed-title">{t('Observed now')}</h3><span>{t('LHMT stations')}</span></div>
    {!set||!nearest||!reading||reading.temp===null?<PanelState phase={set&&!nearest?'error':phase} what="Station observations"/>:<>
      <p className="source-line"><strong>{stationName(nearest.station)}</strong> · {cities.some(c=>c.id===place.id)?t('{n} km from {place}',{n:Math.round(nearest.distance),place:genitive(place.name)}):t('{n} km away',{n:Math.round(nearest.distance)})} · {clock(reading.t,settings.clock)}{age>=150&&<span className="stale-tag"> · {ago(age)}</span>}</p>
      <div className="observed-main">
        <span className="observed-temp">{temp(reading.temp,settings.temperature)}</span>
        <div>
          <p className="observed-cond">{conditionLabel(reading.cond)||t('Latest reading')}</p>
          {forecastHour&&<p className="muted-line">{Math.abs(reading.temp-forecastHour.temp)<0.5?t('Forecast for {time} was {f}; observed matches it',{time:clock(reading.t,settings.clock),f:temp(forecastHour.temp,settings.temperature)}):t(reading.temp>forecastHour.temp?'Forecast for {time} was {f}; observed {d} warmer':'Forecast for {time} was {f}; observed {d} colder',{time:clock(reading.t,settings.clock),f:temp(forecastHour.temp,settings.temperature),d:tempDelta(Math.abs(reading.temp-forecastHour.temp),settings).replace('+','')})}</p>}
        </div>
      </div>
      <div className="mini-grid">
        <Stat label={t('Last 24 h range')} value={temps.length?temp(Math.min(...temps),settings.temperature)+' / '+temp(Math.max(...temps),settings.temperature):'—'}/>
        <Stat label={t('24 h precipitation')} value={amount(precip,'mm')}/>
        <Stat label={t('Wind · gust')} value={reading.wind!==null?speed(reading.wind*3.6,settings.wind):'—'} note={gusts.length?t('24 h max gust {v}',{v:speed(Math.max(...gusts)*3.6,settings.wind)}):undefined}/>
        <Stat label={t('Snow depth')} value={reading.snow!==null?amount(reading.snow,'cm'):t('Not measured')}/>
        <Stat label={t('Humidity')} value={reading.rh!==null?round(reading.rh)+'%':'—'}/>
        <Stat label={t('Pressure · 3 h')} value={reading.pressure!==null?amount(reading.pressure,'hPa'):'—'} note={reading.pressure!==null&&pressureThen!=null?(Math.abs(reading.pressure-pressureThen)<0.5?t('Steady'):t(reading.pressure>pressureThen?'Rising {v}':'Falling {v}',{v:amount(Math.abs(reading.pressure-pressureThen),'hPa')})):undefined}/>
      </div>
      <p className="attribution">{t('Data:')} <a href="https://www.meteo.lt/">{t('Lithuanian Hydrometeorological Service')}</a> (LHMT), <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>. {t('Snapshot {age}.',{age:ago(Math.max(0,Math.floor((now-set.fetched)/60)))})}</p>
    </>}
  </section>;
}

export function ModelsPanel({agreement,phase,forecast,settings}:{agreement:Agreement|null;phase:Phase;forecast?:Forecast;settings:Settings}){
  const ours=forecast?nextHours(forecast,24):[];
  const ourPrecip=ours.reduce((s,h)=>s+h.rain+h.snow*0.7,0);
  return <section className="panel forecast-panel insight-panel" aria-labelledby="models-title">
    <div className="section-title"><Icon name="gauge" size={19}/><h3 id="models-title">{t('Model agreement')}</h3><span>{t('Next 24 h')}</span></div>
    {!agreement?<PanelState phase={phase} what="Model comparisons"/>:<>
      <div className={'confidence '+agreement.confidence.toLowerCase()}>
        <strong>{t(agreement.confidence+' confidence')}</strong>
        <span>{t('{n} models differ by {d} on average.',{n:agreement.summaries.length,d:tempDelta(agreement.spread,settings).replace(/^[+−±]/,'')})} {agreement.wetModels===0?t('None expect precipitation (≥ 0.5 mm).'):agreement.wetModels===agreement.summaries.length?t('All expect precipitation (≥ 0.5 mm).'):t('{k} of {n} expect precipitation (≥ 0.5 mm).',{k:agreement.wetModels,n:agreement.summaries.length})}</span>
      </div>
      <div className="table-scroll"><table className="data-table">
        <caption className="sr-only">{t('Next 24 hours by forecast model')}</caption>
        <thead><tr><th scope="col">{t('Model')}</th><th scope="col">{t('Low|col')}</th><th scope="col">{t('High|col')}</th><th scope="col">{t('Precip.')}</th></tr></thead>
        <tbody>
          {agreement.summaries.map(s=><tr key={s.id}><th scope="row">{s.label}<small>{t(s.provider)}</small></th><td>{temp(s.low,settings.temperature)}</td><td>{temp(s.high,settings.temperature)}</td><td>{amount(s.precip,'mm')}</td></tr>)}
          {ours.length>0&&<tr className="ours"><th scope="row">{t('Skyline forecast')}<small>{t('Open-Meteo best match')}</small></th><td>{temp(Math.min(...ours.map(h=>h.temp)),settings.temperature)}</td><td>{temp(Math.max(...ours.map(h=>h.temp)),settings.temperature)}</td><td>{amount(ourPrecip,'mm')}</td></tr>}
        </tbody>
      </table></div>
      <p className="attribution">{t('Precipitation is liquid equivalent. The shaded band in the hourly chart shows the same model range.')}</p>
    </>}
  </section>;
}

export function ClimatePanel({climate,phase,forecast,settings}:{climate?:Climate;phase:Phase;forecast?:Forecast;settings:Settings}){
  const today=forecast?.days[0];
  if(!climate||!today||!forecast)return <section className="panel forecast-panel insight-panel" aria-labelledby="climate-title">
    <div className="section-title"><Icon name="calendar" size={19}/><h3 id="climate-title">{t('Climate context')}</h3><span>{climatePeriod.start}–{climatePeriod.end}</span></div>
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
  const word=(v:number)=>Math.abs(v)<0.5?t('near normal'):t(v>0?'{d} above normal':'{d} below normal',{d:tempDelta(Math.abs(v),settings).replace('+','')});
  return <section className="panel forecast-panel insight-panel" aria-labelledby="climate-title">
    <div className="section-title"><Icon name="calendar" size={19}/><h3 id="climate-title">{t('Climate context')}</h3><span>{climatePeriod.start}–{climatePeriod.end}</span></div>
    <div className="mini-grid">
      <Stat label={t('Today’s high')} value={temp(today.max,settings.temperature)} note={t('Normal {v}',{v:temp(normal.max,settings.temperature)})+' · '+word(highDiff)}/>
      <Stat label={t('Today’s low')} value={temp(today.min,settings.temperature)} note={t('Normal {v}',{v:temp(normal.min,settings.temperature)})+' · '+word(lowDiff)}/>
      <Stat label={t('Record high')+' · '+date(today.time,{day:'numeric',month:'short'})} value={temp(normal.recordMax,settings.temperature)} note={t('in {y}',{y:normal.recordMaxYear})}/>
      <Stat label={t('Record low')+' · '+date(today.time,{day:'numeric',month:'short'})} value={temp(normal.recordMin,settings.temperature)} note={t('in {y}',{y:normal.recordMinYear})}/>
    </div>
    <div className="anomaly">
      <p className="muted-line"><strong>{t('Next {n} days:',{n:anomalies.length})}</strong> {t('{w} on average.',{w:word(mean)})} {t('Precipitation {f} forecast vs {n} normal; a typical {month} brings {m}.',{f:amount(tenDayPrecip,'mm'),n:amount(tenDayNormal,'mm'),month:date(today.time,{month:'long'}),m:amount(climate.monthPrecip[month-1],'mm')})}</p>
      <svg className="anomaly-chart" viewBox={'0 0 '+anomalies.length*30+' 88'} role="img" aria-label={t('Daily mean temperature versus normal: ')+anomalies.map(a=>date(a.time,{weekday:'short'})+' '+tempDelta(a.diff,settings)).join(', ')}>
        <line x1="0" x2={anomalies.length*30} y1="40" y2="40" className="zero"/>
        {anomalies.map((a,i)=>{const h=Math.abs(a.diff)/scale*34;return <g key={a.time}>
          <rect x={i*30+7} width="16" y={a.diff>=0?40-h:40} height={Math.max(1,h)} rx="3" className={a.diff>=0?'warm':'cool'}/>
          <text x={i*30+15} y="86" textAnchor="middle">{i===0?t('Today'):capital(date(a.time,{weekday:'narrow'}))}</text>
        </g>;})}
      </svg>
      <div className="anomaly-key"><span><i className="warm"/>{t('Warmer than normal')}</span><span><i className="cool"/>{t('Colder')}</span></div>
    </div>
    <p className="attribution">{t('Normals and records: ERA5 reanalysis via')} <a href="https://open-meteo.com/en/docs/historical-weather-api">Open-Meteo</a>, {t('~25 km grid')}, {climatePeriod.start}–{climatePeriod.end}. {t('Records are for this calendar date in that period.')}</p>
  </section>;
}

export function NationalPanel({set,phase,settings,now}:{set?:ObservationSet;phase:Phase;settings:Settings;now:number}){
  const national=set?nationalSummary(set):null;
  return <section className="panel forecast-panel insight-panel" aria-labelledby="national-title">
    <div className="section-title"><Icon name="gauge" size={19}/><h3 id="national-title">{t('Across Lithuania')}</h3><span>{national?count(national.count,['station','stations'],['stotis','stotys','stočių']):'LHMT'}</span></div>
    {!set||!national?<PanelState phase={phase} what="Station observations"/>:<>
      <p className="source-line">{t('Latest reports, {time}',{time:clock(national.latestTime,settings.clock)})}</p>
      <StationSpread set={set} settings={settings}/>
      <div className="national">
        <ul>
          <li><span>{t('Warmest')}</span><strong>{temp(national.warmest.obs.temp!,settings.temperature)}</strong><small>{stationName(national.warmest.station)}</small></li>
          <li><span>{t('Coldest')}</span><strong>{temp(national.coldest.obs.temp!,settings.temperature)}</strong><small>{stationName(national.coldest.station)}</small></li>
          {national.windiest&&<li><span>{t('Strongest gust')}</span><strong>{speed(national.windiest.obs.gust!*3.6,settings.wind)}</strong><small>{stationName(national.windiest.station)}</small></li>}
          <li><span>{t('Wettest, 24 h')}</span><strong>{national.wettest.total>=0.1?amount(national.wettest.total,'mm'):t('Dry')}</strong><small>{national.wettest.total>=0.1?stationName(national.wettest.station):t('everywhere')}</small></li>
          {national.snowReported>0&&<li><span>{t('Snow cover')}</span><strong>{t('{k} of {n}',{k:national.snowCover,n:national.snowReported})}</strong><small>{t('stations ≥ 1 cm')}</small></li>}
        </ul>
      </div>
      <p className="attribution">{t('Data:')} <a href="https://www.meteo.lt/">{t('Lithuanian Hydrometeorological Service')}</a> (LHMT), <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>. {t('Snapshot {age}.',{age:ago(Math.max(0,Math.floor((now-set.fetched)/60)))})}</p>
    </>}
  </section>;
}

/** Baltic coast: water temperature, waves and sea level at three offshore points and the Curonian Lagoon. */
export function SeaPanel({sea,phase,settings,now,coastWind}:{sea?:Sea;phase:Phase;settings:Settings;now:number;coastWind?:{speed:number;dir:number;gust?:number;air:number}}){
  const head=<div className="section-title"><Icon name="wave" size={19}/><h3 id="sea-title">{t('Baltic Sea & Curonian Lagoon')}</h3><span>{t('Next 48 h')}</span></div>;
  if(!sea)return <section className="panel forecast-panel sea-panel" aria-labelledby="sea-title">{head}<PanelState phase={phase} what="Marine forecasts"/></section>;
  const start=Math.floor(now/3600)*3600;
  const offshore=sea.points.filter(p=>p.id!=='lagoon');
  const window=(p:typeof sea.points[number])=>p.hours.filter(h=>h.time>=start).slice(0,48);
  const all=offshore.flatMap(p=>window(p).map(h=>({p,h}))).filter(x=>x.h.wave!==null);
  const peak=all.sort((a,b)=>b.h.wave!-a.h.wave!)[0];
  const max=Math.max(1.5,...offshore.flatMap(p=>window(p).map(h=>h.wave??0)));
  const series=offshore.map(p=>window(p));
  const W=480,H=120,x=(i:number)=>i/47*W,y=(v:number)=>H-6-(v/max)*(H-18);
  const thresholds=[1.25,2.5,4].filter(level=>level<max);
  const klaipeda=sea.points.find(p=>p.id==='klaipeda');
  const nowK=klaipeda?hourAt(klaipeda,now):undefined;
  const seaLabel=(v:number)=>amount(settings.temperature==='F'?Math.round(v*1.8+32):Math.round(v*10)/10,'')+'°';
  return <section className="panel forecast-panel sea-panel" aria-labelledby="sea-title">
    {head}
    <div className="sea-layout">
      <div className="sea-points">
        {sea.points.map(p=>{const h=hourAt(p,now);return <div key={p.id} className={'sea-point'+(p.id==='lagoon'?' lagoon':'')}>
          <p className="eyebrow">{t(p.name)}<small>{t(p.note)}</small></p>
          <strong>{h?.sst!=null?seaLabel(h.sst):'—'}<span>{t('water')}</span></strong>
          <dl>
            <div><dt>{t('Waves')}</dt><dd>{h?.wave!=null?amount(h.wave,'m'):'—'}{h?.dir!=null&&<i className="wave-arrow" style={{rotate:h.dir+180+'deg'}} title={t('Waves {from}',{from:windFrom(h.dir)})}>↑</i>}</dd></div>
            <div><dt>{t('Period')}</dt><dd>{h?.period!=null?amount(Math.round(h.period*10)/10,'s'):'—'}</dd></div>
            <div><dt>{t('Sea state')}</dt><dd>{h?.wave!=null?seaState(h.wave):'—'}</dd></div>
          </dl>
        </div>;})}
      </div>
      <div className="sea-chart-wrap">
        <p className="muted-line">{peak?<><strong>{t('Highest waves:')}</strong> {t('{h} off {place}, {when} ({state} sea).',{h:amount(peak.h.wave!,'m'),place:genitive(peak.p.name),when:date(peak.h.time,{weekday:'short'})+' '+clock(peak.h.time,settings.clock),state:seaState(peak.h.wave!).toLowerCase()})}</>:t('Wave forecast unavailable.')}
          {coastWind&&<> {t('Coastal wind {v} {from}',{v:speed(coastWind.speed,settings.wind),from:windFrom(coastWind.dir)})}{coastWind.gust!==undefined?', '+t('gusts {v}',{v:speed(coastWind.gust,settings.wind)}):''}; {t('air {v}',{v:temp(coastWind.air,settings.temperature)})}{nowK?.sst!=null?', '+t('water {v}',{v:seaLabel(nowK.sst)}):''}.</>}
          {nowK?.level!=null&&<> {t('Sea level {v} cm vs mean.',{v:(nowK.level>=0?'+':'−')+Math.abs(Math.round(nowK.level*100))})}</>}</p>
        <svg className="sea-chart" viewBox={'0 0 '+W+' '+(H+16)} role="img" aria-label={t('Wave height, next 48 hours: ')+offshore.map((p,i)=>t('{place} up to {v}',{place:t(p.name),v:amount(Math.max(...series[i].map(h=>h.wave??0)),'m')})).join(', ')}>
          {thresholds.map(level=><g key={level}><line x1="0" x2={W} y1={y(level)} y2={y(level)} className="sea-threshold"/><text x="2" y={y(level)+12} className="sea-threshold-label">{seaState(level+0.01)} ≥ {amount(level,'m')}</text></g>)}
          <line x1="0" x2={W} y1={y(0)} y2={y(0)} className="sea-axis"/>
          {series.map((hours,k)=><path key={k} className={'sea-line l'+k} d={'M'+hours.map((h,i)=>x(i)+','+y(h.wave??0)).join(' L')}/>)}
          {series[0]?.filter((_,i)=>i%12===0).map((h,i)=><text key={h.time} x={x(i*12)} y={H+13} className="sea-tick">{i===0?tr('Now'):capital(date(h.time,{weekday:'short'}))+' '+clock(h.time,'24').slice(0,2)+(lang()==='lt'?' val.':'h')}</text>)}
        </svg>
        <div className="sea-key">{offshore.map((p,k)=><span key={p.id}><i className={'l'+k}/>{tr(p.name)}</span>)}</div>
      </div>
    </div>
    <p className="attribution">{t('Marine forecast:')} <a href="https://open-meteo.com/en/docs/marine-weather-api">Open-Meteo Marine</a>. {t('Wave height is significant height (average of the highest third); arrows show where waves travel. Sea level is relative to mean sea level.')}</p>
  </section>;
}

/** Every station's latest temperature on one scale, coloured with the map palette: shows the national spread at a glance. */
function StationSpread({set,settings}:{set:ObservationSet;settings:Settings}){
  const values=set.stations.map(s=>latest(s)?.temp).filter((v):v is number=>typeof v==='number').sort((a,b)=>a-b);
  if(values.length<3)return null;
  const lo=Math.floor(values[0]),hi=Math.ceil(values[values.length-1]),span=Math.max(1,hi-lo);
  const median=values[Math.floor(values.length/2)],belowZero=values.filter(v=>v<0).length;
  // Dot plot that always fits its box: one column per dot width; when a column is tall,
  // dots shrink and pack closer so the tallest stack still fits above the axis.
  const W=300,H=78,AXIS=60,TOP=4,x=(v:number)=>10+(v-lo)/span*(W-20);
  // Half-degree bins; two dots per row when bins are wide enough, so crowded bins keep full-size dots.
  const binPx=(W-20)/(span*2),perRow=binPx>=14?2:1,columns=new Map<number,number[]>();
  values.forEach(v=>{const c=Math.floor(v*2);columns.set(c,[...(columns.get(c)??[]),v]);});
  const tallest=Math.max(...[...columns.values()].map(c=>Math.ceil(c.length/perRow)));
  const step=Math.min(7,(AXIS-TOP-4)/tallest),r=Math.max(1.4,Math.min(3,step*.46));
  const dots=[...columns.entries()].flatMap(([c,vs])=>vs.map((v,k)=>{
    const centre=x((c+.5)/2),offset=perRow===2?(k%2?1:-1)*(r+.6):0;
    return {v,cx:Math.max(10,Math.min(W-10,centre+offset)),cy:AXIS-4-r-Math.floor(k/perRow)*step};
  }));
  return <div className="spread">
    <svg viewBox={'0 0 '+W+' '+H} role="img" aria-label={t('Latest temperatures at {n} stations, from {a} to {b}, median {m}',{n:values.length,a:temp(values[0],settings.temperature),b:temp(values[values.length-1],settings.temperature),m:temp(median,settings.temperature)})}>
      <line x1="10" x2={W-10} y1={AXIS} y2={AXIS} className="spread-axis"/>
      {lo<0&&hi>0&&<line x1={x(0)} x2={x(0)} y1={TOP} y2={AXIS+4} className="spread-zero"/>}
      <line x1={x(median)} x2={x(median)} y1={AXIS-2} y2={AXIS+6} className="spread-median"/>
      {dots.map((d,i)=><circle key={i} cx={d.cx} cy={d.cy} r={r} style={{fill:'rgb('+tempColor(d.v).map(Math.round).join(',')+')'}}/>)}
      <text x="10" y={H-2}>{temp(lo,settings.temperature)}</text>
      {lo<0&&hi>0&&x(0)>40&&x(0)<W-40&&<text x={x(0)} y={H-2} textAnchor="middle">{settings.temperature==='F'?'32°':'0°'}</text>}
      <text x={W-10} y={H-2} textAnchor="end">{temp(hi,settings.temperature)}</text>
    </svg>
    <p className="muted-line">{t('Median')} <strong>{temp(median,settings.temperature)}</strong>{belowZero>0&&<> · {t('{k} of {n} stations below {z}',{k:belowZero,n:values.length,z:settings.temperature==='F'?'32°F':'0°C'})}</>}</p>
  </div>;
}
