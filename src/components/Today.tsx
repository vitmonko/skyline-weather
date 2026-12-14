import {castMode,castVisible,castWet as wetStep,nextHours,nowcastClaim,outlook,weather,type Forecast,type NowcastStep} from '../api/forecast';
import type {Place} from '../api/places';
import {atDay,countyName,emptyWarningsText,levelName,validity,warningFeed,warningKinds,type Warning,type WarningFeedState} from '../api/warnings';
import {amount,clock,date,temp} from '../format';
import type {Settings} from '../hooks/useSettings';
import {capital,genitive,lang,t} from '../i18n';
import {Icon} from './Icon';
import {Glyph} from './AdvicePopup';
import {useState} from 'react';
import {changes,decision} from '../api/plan';
import {HOME_ZONE,STALE_FEED,zone,zoneOffset} from '../format';
import {StationStrip} from './InsightPanels';
import {latest,nearestStation,stationName,type ObservationSet} from '../api/observations';

const sameDay=(a:number,b:number)=>date(a,{weekday:'short',day:'numeric'})===date(b,{weekday:'short',day:'numeric'});
const span=validity;

/** One-line nowcast from 15-minute steps, plus the steps to draw. Claims stop where known, unbroken estimates stop. */
function nowcastText(steps:NowcastStep[],now:number,setting:Settings['clock']){
  const c=nowcastClaim(steps,now);
  if(!c)return null;
  const at=(u:number)=>clock(u,setting);
  const kind=(snow:boolean)=>snow?t('Snow'):t('Rain');
  const text=c.kind==='unavailable'?t('Short-term rain forecast unavailable')
    :c.kind==='dry'?(c.until===undefined?t('No rain or snow in the next 2 hours'):t('No rain or snow until {time} · later estimates unavailable',{time:at(c.until)}))
    :c.kind==='wetNow'?(c.easing!==undefined?t('{kind} now, easing around {time}',{kind:kind(c.snow),time:at(c.easing)}):c.limited?t('{kind} now · later estimates unavailable',{kind:kind(c.snow)}):t('{kind} for the next 2 hours',{kind:kind(c.snow)}))
    :t('{kind} from about {time} (in {n} min)',{kind:kind(c.snow),time:at(c.from),n:Math.max(5,Math.round((c.from-now)/300)*5)});
  return {text,ahead:c.steps,run:c.run};
}

export function Today({place,forecast,nowcast,nowcastFailed=false,nowcastAt,onRetry,warnings,county,warningsReady,warningState,settings,now,onAdvice,saved,toggleSave,stale,observations,warningsAt,warningsFallback,covered=true}:{
  /** The shared warning-feed state (as Best time gets it); derived from the other warning props when left out. */
  warningState?:WarningFeedState;
  place:Place;forecast?:Forecast;nowcast?:NowcastStep[];
  /** The latest 2-hour request failed; `nowcastAt` (ms) is when the saved estimates, if any, were fetched. */
  nowcastFailed?:boolean;nowcastAt?:number;onRetry?:()=>void;warnings:Warning[];county?:string;warningsReady:boolean;settings:Settings;now:number;onAdvice:()=>void;
  saved:boolean;toggleSave:()=>void;stale?:boolean;observations?:ObservationSet;warningsAt?:number;warningsFallback?:boolean;covered?:boolean;
}){
  const hours=forecast?nextHours(forecast,24,now):[];
  const current=forecast?.current;
  const cond=current?weather(current.code):undefined;
  // A nearby, recent station reading is the truest "now"; the forecast value then sits beside it.
  const near=observations?nearestStation(observations,place):null;
  const reading=covered&&near&&near.distance<=15?latest(near.station):null;
  const measured=reading&&reading.temp!==null&&now-reading.t<=90*60?{temp:reading.temp,feels:reading.feels,t:reading.t,name:stationName(near!.station),km:Math.round(near!.distance)}:null;
  // The 2-hour line only speaks when it adds something to a dry 12-hour outlook.
  const dry12=hours.slice(0,12).every(h=>!h.unknown&&h.code<51&&h.rain+h.snow<0.1);
  const tomorrow=forecast?.days[1];
  const cast=nowcast?nowcastText(nowcast,now,settings.clock):null;
  // When the 15-minute forecast sees rain or snow in the next 2 hours, it speaks for that window.
  const castWet=Boolean(cast&&cast.run.some(wetStep));
  // A failed request with nothing usable saved is a terminal state, not "checking"; usable saved estimates keep their age.
  const mode=castMode(nowcastFailed,nowcast?nowcastClaim(nowcast,now):null);
  const castDown=mode==='down';
  const castSaved=mode==='saved'&&nowcastAt!==undefined;
  const showCast=castVisible(mode,Boolean(cast),castWet,dry12);
  const maxBar=Math.max(0.5,...(cast?.run.map(s=>s.precip)??[0]));
  const text=(w:Warning)=>lang()==='lt'&&w.lt?w.lt:w.en;
  const area=county?countyName(county):undefined;
  // A warnings snapshot that is hours old cannot vouch for "no warnings".
  const warningsStale=warningsAt!==undefined&&now-warningsAt>STALE_FEED;
  // One feed state for every view (the app passes the shared one): an unrefreshed, fallback or old copy never reads as an
  // all-clear, and a first check still under way says so instead of "unavailable".
  const feed=warningState??warningFeed(warningsAt!==undefined?{fetched:warningsAt,fallback:warningsFallback}:undefined,!warningsReady,now);
  const empty=emptyWarningsText(feed,warningsAt,now,settings.clock);
  const trend=forecast?changes(forecast,observations,place):[];
  const trendText=trend.map(n=>t(n.key,{...n.vars,...(n.vars?.day!==undefined?{day:capital(date(n.vars.day as number,{weekday:'long'}))}:{}),...(n.vars?.temp!==undefined?{temp:temp(n.vars.temp as number,settings.temperature)}:{})}));
  // Outside Lithuania the map card shows Vilnius, so the city's one-line answer leads here instead.
  const d=!covered&&forecast?decision(forecast,now):null;
  const decisionLine=d?(()=>{const at=(u:number)=>clock(u,settings.clock);const sky=t(d.sky.key,d.sky.vars?.time!==undefined?{time:at(d.sky.vars.time as number)}:undefined);
    if(d.fromNow)return sky+' · '+t('good to go now, until {time}',{time:at(d.fromNow.to)});
    return d.best?sky+' · '+t('best time out {when}',{when:(date(d.best.from,{day:'numeric'})===date(now,{day:'numeric'})?'':t('tomorrow')+' ')+at(d.best.from)+'–'+at(d.best.to)}):sky+' · '+t('no good two-hour window');})():null;
  const [shared,setShared]=useState('');
  async function share(){
    // The address bar leaves out the default city, and a recipient's own saved place would then win: always name it.
    const link=new URL(location.href);
    if(!link.searchParams.has('city'))link.searchParams.set('city',place.id);
    const url=link.href;
    try{
      if(navigator.share){await navigator.share({title:t('Skyline weather: {name}',{name:place.name}),url});return;}
      await navigator.clipboard.writeText(url);setShared(t('Link copied: {name}',{name:place.name}));
    }catch(error){if((error as Error).name!=='AbortError')setShared(t('Copy the address from the browser bar to share'));}
    window.setTimeout(()=>setShared(''),2600);
  }
  return <section className="panel today" id="today" aria-labelledby="today-title">
    <div className="today-main">
      <div className="today-head">
        <div><p className="eyebrow">{t('Today')}{zone!==HOME_ZONE&&current&&<> · {t('local time')} ({zoneOffset(current.time)})</>}</p><h3 id="today-title">{current?capital(date(now,{weekday:'long',day:'numeric',month:'long'})):t('Today')}</h3>{current&&(stale?<p className="today-date">{t('last reported {time}',{time:atDay(current.time,now,settings.clock)})}</p>
          // A saved model value from another calendar day is dated even while the cache counts as fresh, so it never reads as today's.
          :!measured&&!sameDay(current.time,now)&&<p className="today-date">{t('Forecast estimate · {time}',{time:atDay(current.time,now,settings.clock)})}</p>)}</div>
        <div className="today-actions">
          <button className="icon-button" aria-label={t('Share this forecast')} onClick={share}><Icon name="share" size={17}/></button>
          <button className="icon-button favorite" aria-label={saved?t('Remove saved location'):t('Save location')} aria-pressed={saved} onClick={toggleSave}><Icon name="star" size={17} filled={saved}/></button>
          <span className="share-note" role="status">{shared}</span>
        </div>
      </div>
      {decisionLine&&<a className="today-decision" href="#plan">{decisionLine} <span aria-hidden="true">→</span></a>}
      {trendText.length>0&&<p className="today-trend">{trendText.join(' · ')}</p>}
      {forecast&&cond&&current?<>
        <div className="today-now">
          <Icon name={!current.day&&cond.kind==='clear'?'moon':cond.kind} size={46}/>
          <strong className="today-temp">{temp(measured?measured.temp:current.temp,settings.temperature)}</strong>
          <div className="today-cond"><span>{cond.label}</span><small>{t('Feels like {temp}',{temp:temp(measured?.feels??current.feels,settings.temperature)})}</small>
            {measured&&<small className="today-measured">{t('Measured {time} · {station}, {n} km',{time:atDay(measured.t,now,settings.clock),station:measured.name,n:measured.km})}{Math.round(measured.temp)!==Math.round(current.temp)&&' · '+t('forecast {temp}',{temp:temp(current.temp,settings.temperature)})}</small>}
            {forecast.days[0]&&<small>{t('High {a} · Low {b}',{a:temp(forecast.days[0].max,settings.temperature),b:temp(forecast.days[0].min,settings.temperature)})}</small>}</div>
        </div>
        {hours.length>0&&<p className="today-summary">{castWet?(hours.length>2?capital(t('later: {text}',{text:outlook(hours.slice(2),unix=>clock(unix,settings.clock),10).toLowerCase()})):''):outlook(hours,unix=>clock(unix,settings.clock),12,current.code)}</p>}
        {tomorrow&&<p className="today-next">{t('Tomorrow {min} to {max}, {cond}',{min:temp(tomorrow.min,settings.temperature),max:temp(tomorrow.max,settings.temperature),cond:weather(tomorrow.code).label.toLowerCase()})}</p>}
      </>:<div className="skeleton skeleton-line"/>}
      {showCast&&<div className="today-cast" aria-live="polite">
        {castDown?<p className="cast-failed"><Icon name="drop" size={15}/><span>{t('Two-hour rain and snow forecast unavailable.')} <a href="#hours">{t('See the hourly forecast')}</a></span>{onRetry&&<button type="button" className="cast-retry" onClick={onRetry}>{t('Retry')}</button>}</p>
        :<p><Icon name="drop" size={15}/>{cast?cast.text:nowcast===undefined?t('Checking the next 2 hours…'):t('Short-term rain forecast unavailable')}{castSaved&&<span className="cast-age"> · {t('estimates from {time}',{time:clock(Math.floor(nowcastAt!/1000),settings.clock)})}</span>}{castSaved&&onRetry&&<button type="button" className="cast-retry" onClick={onRetry}>{t('Retry')}</button>}</p>}
        {cast&&cast.run.some(s=>s.precip>0)&&<div className="cast-bars" role="img" aria-label={t('Precipitation in 15-minute steps for the next 2 hours, up to {mm}',{mm:amount(Math.round(maxBar*10)/10,'mm')})+(cast.run.length<cast.ahead.length?'. '+t('Later estimates unavailable'):'')}>
          {cast.ahead.map(s=>s.unknown?<span key={s.time} className="gap"/>:<span key={s.time} className={s.precip<0.05&&s.snow<0.02?'dry':s.snow>=0.02?'snow':''} style={{height:s.precip<0.05&&s.snow<0.02?'2px':Math.max(8,Math.round(s.precip/maxBar*100))+'%'}}/>)}
          <i>{t('now')}</i><i>+1 {t('h')}</i><i>+2 {t('h')}</i>
        </div>}
      </div>}
      <button className="pc-advice today-advice" onClick={onAdvice}><Icon name="spark" size={15}/>{t('Recommendations')}</button>
    </div>
    <div className="today-warnings">
      {!covered?<p className="no-warnings muted"><Icon name="pin" size={16}/>{t('Weather warnings, stations and road data cover Lithuania only.')}</p>
      :warnings.length?<ul>{warnings.map(w=>{const kind=warningKinds[w.type];const tx=text(w);return <li key={w.id} className={'warning level-'+w.level}>
        <details>
          <summary>
            <span className="warning-icon"><Icon name={kind?.icon??'spark'} size={18}/></span>
            <span className="warning-body"><span className="warning-level">{t(levelName[w.level])} · {t(kind?.label??'Warning')}</span><strong>{capital(tx.event)}</strong><small>{span(w,now,settings.clock)}</small></span>
          </summary>
          {tx.description&&<p>{tx.description}</p>}
          {tx.instruction&&<p className="warning-do">{tx.instruction}</p>}
        </details>
      </li>;})}</ul>
      :empty?<p className={'no-warnings '+(empty.tone==='stale'?'stale':'muted')}><Icon name="clock" size={16}/>{empty.text}</p>
      :<p className="no-warnings"><Glyph name="check" size={16}/>{area?t('No weather warnings for {county} county',{county:genitive(area)}):t('No weather warnings for this place')}</p>}
      {covered&&<p className="warning-source">{t('Warnings: LHMT via')} <a href="https://meteoalarm.org/en/live/region/LT" target="_blank" rel="noreferrer">MeteoAlarm</a>{warningsAt!==undefined&&<> · <span className={warningsStale?'feed-stale':''}>{t('checked {time}',{time:(sameDay(warningsAt,now)?'':capital(date(warningsAt,{weekday:'short'}))+' ')+clock(warningsAt,settings.clock)})}</span>{(warningsFallback||feed==='unrefreshed')&&<span className="feed-stale"> · {t('Couldn’t refresh')}</span>}{warningsStale&&warnings.length>0&&<span className="feed-stale"> · {t('may be out of date')}</span>}</>}</p>}
    </div>
    {covered&&<StationStrip set={observations} place={place} settings={settings} now={now}/>}
  </section>;
}
