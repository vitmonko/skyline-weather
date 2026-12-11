import {useEffect,useRef,useState} from 'react';
import {airportPlace,fetchFlights,type Airport,type FlightBoard,type FlightType,type Metar,type MetarSet,type Tone} from '../api/airports';
import {fetchPlace,nextHours,weather,type Forecast} from '../api/forecast';
import {ago,amount,compass,percent,speed,temp,clock as clockIn,HOME_ZONE} from '../format';
/** This file shows Lithuanian data (map, airports): its times are always Lithuanian time. */
const clock=(unix:number,setting:'12'|'24')=>clockIn(unix,setting,HOME_ZONE);

import type {Settings} from '../hooks/useSettings';
import {lang,t} from '../i18n';
import {Glyph} from './AdvicePopup';
import {Icon} from './Icon';

const plane='M12 2c.8 0 1.4.7 1.4 1.6V9l7.6 4.6v2l-7.6-2.3v5.1l2 1.5V21L12 20l-3.4 1v-1.1l2-1.5v-5.1L3 15.6v-2L10.6 9V3.6C10.6 2.7 11.2 2 12 2Z';
export function PlaneIcon({size=16}:{size?:number}){return <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true"><path d={plane} fill="currentColor"/></svg>;}

const zoneParts=(unix:number)=>Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Vilnius',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(unix*1000).map(p=>[p.type,p.value]));
/** Wall-clock "YYYY-MM-DDTHH:MM" (Vilnius) shown in the user's clock style. */
function wallClock(text:string,setting:Settings['clock']){
  const [h,m]=text.slice(11,16).split(':').map(Number);
  if(setting==='24')return text.slice(11,16);
  return `${(h%12)||12}:${String(m).padStart(2,'0')} ${h<12?'AM':'PM'}`;
}
const categoryText:Record<string,string>={VFR:'Good visibility',MVFR:'Marginal',IFR:'Low cloud or visibility',LIFR:'Very low cloud or visibility'};

function Metric({icon,label,value,note}:{icon:string;label:string;value:string;note?:string}){
  return <div className="ap-metric"><span className="ap-metric-icon"><Glyph name={icon} size={17}/></span><div><span>{t(label)}</span><strong>{value}</strong>{note&&<small>{note}</small>}</div></div>;
}

export function AirportPopup({airport,settings,metars,now,close}:{airport:Airport;settings:Settings;metars?:MetarSet;now:number;close:()=>void}){
  const dialog=useRef<HTMLDialogElement>(null);
  // The dialog unmounts on close, so focus goes back to the control that opened it.
  useEffect(()=>{const opener=document.activeElement as HTMLElement|null;dialog.current?.showModal();return ()=>{if(opener?.isConnected)opener.focus({preventScroll:true});};},[]);
  const [type,setType]=useState<FlightType>('departure');
  const [board,setBoard]=useState<{type:FlightType;data?:FlightBoard;error?:boolean}>({type});
  const [reload,setReload]=useState(0);
  const [forecast,setForecast]=useState<Forecast|null|undefined>();
  const language=lang();

  useEffect(()=>{
    const controller=new AbortController();
    fetchPlace(airportPlace(airport),controller.signal).then(setForecast).catch(()=>{if(!controller.signal.aborted)setForecast(null);});
    return ()=>controller.abort();
  },[airport]);
  useEffect(()=>{
    const controller=new AbortController();
    const load=()=>fetchFlights(airport,type,language,controller.signal)
      .then(data=>setBoard({type,data}))
      .catch(()=>{if(!controller.signal.aborted)setBoard(b=>b.type===type&&b.data?b:{type,error:true});});
    setBoard(b=>b.type===type?b:{type});
    load();
    const timer=window.setInterval(load,60_000);
    return ()=>{controller.abort();window.clearInterval(timer);};
  },[airport,type,language,reload]);

  const metar:Metar|undefined=metars?.reports.find(r=>r.icao===airport.icao);
  const metarAge=metar?Math.round((now-metar.obsTime)/60):undefined;
  const fresh=metar&&metarAge!==undefined&&metarAge<=90;
  const current=forecast?.current;
  const condition=current?weather(current.code):undefined;
  const hours=forecast?nextHours(forecast,7,now).slice(1,7):[];
  const gust=forecast?nextHours(forecast,1,now)[0]?.gust:undefined;
  const nowParts=zoneParts(now);
  const today=`${nowParts.year}-${nowParts.month}-${nowParts.day}`;
  const kt=(v:number)=>v*1.852;
  const flights=board.type===type?board.data?.flights:undefined;
  const officialBoard=`${airport.site}/${language==='lt'?'':'en/'}flights/flight-schedule/?type=${type}`;

  const statusChip=(tone:Tone,label:string)=><span className={'ap-status '+tone}>{label}</span>;

  return <dialog ref={dialog} className="advice airport" aria-labelledby="airport-title" onCancel={event=>{event.preventDefault();close();}} onClick={event=>{if(event.target===event.currentTarget)close();}}>
    <div className="adv-body">
      <header className="adv-head">
        <span className="adv-hero-icon ap-hero"><PlaneIcon size={28}/></span>
        <div>
          <p className="eyebrow">{t('Airport')}</p>
          <h2 id="airport-title">{t(airport.name)}</h2>
          <p className="adv-sub">{airport.iata} · {airport.icao} · {t('local time {time}',{time:clock(now,settings.clock)})}</p>
        </div>
        <button className="icon-button adv-close" aria-label={t('Close airport information')} onClick={close}><Glyph name="close" size={20}/></button>
      </header>
      <div className="ap-grid">
        <section className="adv-card ap-weather" aria-labelledby="ap-weather-title">
          <header><span className="adv-icon"><Glyph name="cloudbase" size={22}/></span><h3 id="ap-weather-title">{t('Weather at the airport')}</h3>
            {fresh&&metar.category&&<span className={'ap-cat '+metar.category.toLowerCase()} title={t(categoryText[metar.category]??'')}>{metar.category}</span>}
          </header>
          {current&&condition?<>
            <div className="ap-now">
              <Icon name={!current.day&&condition.kind==='clear'?'moon':condition.kind} size={40}/>
              <strong>{temp(fresh&&metar.temp!==undefined?metar.temp:current.temp,settings.temperature)}</strong>
              <div><span>{condition.label}</span><small>{t('Feels like {temp}',{temp:temp(current.feels,settings.temperature)})}</small></div>
            </div>
            <div className="ap-metrics">
              {fresh&&metar.wspd!==undefined
                ?<Metric icon="wind" label="Wind" value={speed(kt(metar.wspd),settings.wind)} note={[metar.wdir==='VRB'?t('variable'):metar.wdir!==undefined?compass(metar.wdir):'',metar.wgst?t('gusts {v}',{v:speed(kt(metar.wgst),settings.wind)}):''].filter(Boolean).join(' · ')}/>
                :<Metric icon="wind" label="Wind" value={speed(current.wind,settings.wind)} note={[compass(current.direction),gust?t('gusts {v}',{v:speed(gust,settings.wind)}):''].filter(Boolean).join(' · ')}/>}
              <Metric icon="eye" label="Visibility" value={(()=>{const m=fresh&&metar.visibility!==undefined?metar.visibility:current.visibility;return !Number.isFinite(m)?'—':m>=10000?t('10 km or more'):m>=5000?amount(Math.round(m/1000),'km'):amount(Math.round(m/100)*100,'m');})()}/>
              <Metric icon="cloudbase" label="Cloud base" value={fresh?metar.ceiling!==undefined?amount(Math.round(metar.ceiling*0.3048/10)*10,'m'):t('No low cloud'):percent(forecast?.hours.find(h=>h.time===current.time-current.time%3600)?.cloud??NaN)} note={fresh&&metar.ceiling!==undefined?amount(metar.ceiling,'ft'):fresh?undefined:t('Cloud cover')}/>
              <Metric icon="gauge" label="Pressure" value={amount(Math.round(fresh&&metar.qnh?metar.qnh:current.pressure),'hPa')} note={fresh&&metar.qnh?'QNH':undefined}/>
            </div>
            {hours.length>0&&<ol className="ap-hours" aria-label={t('Next hours')}>{hours.map(h=>{const c=weather(h.code);return <li key={h.time}>
              <span>{clock(h.time,settings.clock)}</span><Icon name={c.kind} size={20}/><strong>{temp(h.temp,settings.temperature)}</strong><small>{h.pop>=20?percent(h.pop):' '}</small>
            </li>;})}</ol>}
            {metar&&<details className="ap-metar">
              <summary>{fresh?t('METAR {time} · {ago}',{time:clock(metar.obsTime,settings.clock),ago:ago(metarAge!)}):t('METAR is out of date; showing the forecast')}</summary>
              <code>{metar.raw}</code>{metar.taf&&<code>{metar.taf}</code>}
            </details>}
          </>:forecast===null?<p className="ap-empty">{t('Weather is unavailable right now.')}</p>:<div className="skeleton skeleton-chart"/>}
        </section>

        <section className="adv-card ap-flights" aria-labelledby="ap-flights-title">
          <header>
            <h3 id="ap-flights-title" className="sr-only">{t('Flights')}</h3>
            <div className="ap-tabs" role="tablist" aria-label={t('Flights')} onKeyDown={event=>{if(event.key==='ArrowLeft'||event.key==='ArrowRight'){const next=type==='departure'?'arrival':'departure';setType(next);(event.currentTarget.querySelector(`[data-kind="${next}"]`) as HTMLElement|null)?.focus();}}}>
              {(['departure','arrival'] as FlightType[]).map(kind=><button key={kind} data-kind={kind} role="tab" tabIndex={type===kind?0:-1} aria-selected={type===kind} className={type===kind?'active':''} onClick={()=>setType(kind)}>
                <Glyph name={kind==='departure'?'takeoff':'landing'} size={18}/>{t(kind==='departure'?'Departures':'Arrivals')}
              </button>)}
            </div>
          </header>
          {flights?flights.length?<ul className="ap-list" role="tabpanel" aria-label={t(type==='departure'?'Departures':'Arrivals')}>
            {flights.map(f=>{
              const day=f.scheduled.slice(0,10)!==today;
              return <li key={f.id} className={'tone-'+f.tone}>
                <div className="ap-time">
                  <strong className={f.estimated?'changed':''}>{wallClock(f.estimated??f.scheduled,settings.clock)}</strong>
                  {f.estimated&&<s aria-label={t('scheduled {time}',{time:wallClock(f.scheduled,settings.clock)})}>{wallClock(f.scheduled,settings.clock)}</s>}
                  {day&&<small>{t('tomorrow')}</small>}
                </div>
                <div className="ap-route">
                  <strong>{f.city}{f.code&&<span> {f.code}</span>}</strong>
                  <span>{f.number}{f.airline&&' · '+f.airline.split(' ').map(w=>w.length<=2||['SAS','LOT','KLM','TAP','UIA','LOT'].includes(w)?w:w[0]+w.slice(1).toLowerCase()).join(' ')}</span>
                </div>
                <div className="ap-meta">
                  {statusChip(f.tone,f.status||t('Scheduled'))}
                  {type==='departure'&&f.gate&&<small>{t('Gate {g}',{g:f.gate})}</small>}
                  {type==='arrival'&&f.belt&&<small>{t('Belt {b}',{b:f.belt})}</small>}
                </div>
              </li>;
            })}
          </ul>:<p className="ap-empty">{t(type==='departure'?'No more departures listed today.':'No more arrivals listed today.')}</p>
          :board.error?<div className="ap-empty"><p>{t('The flight board could not be loaded.')}</p><button className="adv-done" onClick={()=>setReload(r=>r+1)}>{t('Try again')}</button></div>
          :<div className="ap-list">{[0,1,2,3,4].map(i=><div key={i} className="skeleton ap-skel"/>)}</div>}
          <p className="ap-source">{board.data?.synced&&flights&&t('Updated {time}',{time:clock(Date.parse(board.data.synced)/1000,settings.clock)})+' · '}
            <a href={officialBoard} target="_blank" rel="noreferrer">{t('Full board at Lithuanian Airports')}</a></p>
        </section>
      </div>
      <footer className="adv-foot">
        <p>{t('Flight times are local. Always check with your airline.')} {fresh&&t('METAR: NOAA Aviation Weather Center.')}</p>
        <button className="adv-done" onClick={close}>{t('Close')}</button>
      </footer>
    </div>
  </dialog>;
}
