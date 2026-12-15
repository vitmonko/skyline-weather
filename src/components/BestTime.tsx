import {useEffect,useMemo,useRef,useState} from 'react';
import {waterTotal,type Forecast} from '../api/forecast';
import {feelsLike} from '../api/advice';
import {activities,factorText,fullSlot,level,plan,warningsOver,type Activity} from '../api/plan';
import {levelName,validity,warningFeedNote,warningKinds,type Warning,type WarningFeedState} from '../api/warnings';
import {amount,clock,date,speed,temp} from '../format';
import type {Settings} from '../hooks/useSettings';
import {useStored} from '../hooks/useSettings';
import {capital,t} from '../i18n';
import {Glyph} from './AdvicePopup';
import {Icon} from './Icon';

const names:Record<Activity,string>={walk:'Walk',run:'Run',bike:'Bike',drive:'Drive'};
const glyph:Record<Activity,string>={walk:'walk',run:'run',bike:'bike',drive:'car'};
const levelText={good:'Good|advice',fair:'Fair|advice',poor:'Poor|advice'} as const;

/** What Best time shows while it has no forecast at all. Offline needs no wait: reconnecting is the way forward even with
 *  a request still open. A request still running past `slowAfter` offers Retry beside it; a finished failure says so. */
export type FirstLoad='loading'|'slow'|'failed'|'offline';
export function firstLoad(o:{pending?:boolean;failed?:boolean;offline?:boolean;slow?:boolean}):FirstLoad{
  if(o.offline)return 'offline';
  if(o.pending)return o.slow?'slow':'loading';
  return o.failed?'failed':'loading';
}
/** How long the first load may show a skeleton before Retry appears beside it (the request keeps running). */
export const SLOW_FIRST_LOAD=8000;

/** Best two-hour window in the next 36 hours for a chosen activity, with the reasons behind it. */
export function BestTime({forecast,now,settings,pending,failed=false,offline=false,saved=false,onRetry,warnings=[],warningState='ok',warningsAt,slowAfter=SLOW_FIRST_LOAD,activity:shared,onActivity}:{forecast?:Forecast;now:number;settings:Settings;pending?:boolean;
  /** Milliseconds of loading with nothing to show before "taking longer than usual" and Retry appear. */
  slowAfter?:number;
  /** The forecast request has ended in failure (not loading): with nothing saved, say so with Retry instead of a skeleton. */
  failed?:boolean;offline?:boolean;onRetry?:()=>void;
  /** The forecast shown is a copy saved earlier whose refresh failed, not this session's reply: only then is it called saved. */
  saved?:boolean;
  /** The place's official warnings: hours under one are capped like Recommendations (yellow → fair, orange/red → poor). */
  warnings?:Warning[];
  /** Whether those warnings are current (Lithuanian places only; 'ok' elsewhere), and when they were checked. */
  warningState?:WarningFeedState;warningsAt?:number;
  /** The activity, when the app shares it with the map card's answer; Best time keeps its own saved choice otherwise. */
  activity?:Activity;onActivity?:(activity:Activity)=>void}){
  const [own,setOwn]=useStored<Activity>('plan-activity','walk');
  const activity=shared??own,setActivity=onActivity??setOwn;
  // A first load with nothing to show starts a clock; past slowAfter the skeleton gives way to Retry. Retrying restarts it.
  const waiting=!forecast&&Boolean(pending)&&!offline;
  const [slow,setSlow]=useState(()=>waiting&&slowAfter<=0);
  const [attempt,setAttempt]=useState(0);
  useEffect(()=>{
    setSlow(waiting&&slowAfter<=0);
    if(!waiting||slowAfter<=0)return;
    const timer=window.setTimeout(()=>setSlow(true),slowAfter);
    return ()=>clearTimeout(timer);
  },[waiting,attempt,slowAfter]);
  const heading=useRef<HTMLHeadingElement>(null);
  // With no forecast, Retry is replaced by the loading skeleton: keep keyboard focus in the section, on its heading.
  const retry=onRetry&&(()=>{if(!forecast)heading.current?.focus();setAttempt(n=>n+1);onRetry();});
  const first=firstLoad({pending,failed,offline,slow});
  const result=useMemo(()=>forecast?plan(forecast,now,activity,36,warnings):null,[forecast,now,activity,warnings]);
  const when=(u:number)=>(date(u,{day:'numeric'})===date(now,{day:'numeric'})?t('today'):date(u,{day:'numeric'})===date(now+86400,{day:'numeric'})?t('tomorrow'):capital(date(u,{weekday:'long'})))+' '+clock(u,settings.clock);
  const best=result?.best,fromNow=result?.fromNow;
  // When the best window starts inside the good stretch already under way, one answer says it: go now.
  const merged=Boolean(fromNow&&best&&best.from<fromNow.to);
  const bestHours=!result?[]:merged?result.hours.filter(h=>h.time<fromNow!.to):best?result.hours.filter(h=>h.time>=best.from&&h.time<best.to):[];
  const reasons:string[]=[];
  if(bestHours.length){
    const wet=bestHours.reduce((s,h)=>s+waterTotal(h.hour),0);
    reasons.push(wet<0.1?t('Dry'):t('{mm} of rain or snow',{mm:amount(Math.round(wet*10)/10,'mm')}));
    const f=Math.min(...bestHours.map(h=>feelsLike(h.hour.temp,h.hour.wind)));
    reasons.push(t('feels like {temp}',{temp:temp(f,settings.temperature)}));
    const w=Math.max(...bestHours.map(h=>h.hour.wind??0));
    reasons.push(t('wind {v}',{v:speed(w,settings.wind)}));
    if(bestHours.some(h=>h.dark))reasons.push(t('after dark'));
  }
  const lvl=best?level(best.score):'poor';
  // Say how far ahead the answer really reaches when the forecast is shorter than 36 hours.
  const reach=result?.until?Math.floor((result.until-now)/3600):36;
  // The warnings that shaped these hours, named with their validity, so a capped grade is never unexplained.
  const named=result&&result.hours.length?warningsOver(warnings,now,result.until??now):[];
  const feedNote=warningFeedNote(warningState,warningsAt,now,settings.clock);
  const blocked=Boolean(result?.noGood?.blocked);
  const slot=result?.beforeWarning;
  // "Short slot … under two hours" only when it is; two hours or more is presented as the answer, with its length.
  const longSlot=Boolean(blocked&&slot&&fullSlot(slot));
  const length=(m:number)=>t('{h} h {m} min',{h:Math.floor(m/60),m:String(m%60).padStart(2,'0')});
  // "the orange warning" / "oranžinis įspėjimas": the warning's own name, lower-cased to sit inside a sentence.
  const warningName=(l:number)=>t('{level} warning',{level:t(levelName[l])}).toLowerCase();
  const dayStart=(i:number)=>!!result&&i>0&&i<result.hours.length&&date(result.hours[i].time,{day:'numeric'})!==date(result.hours[i-1].time,{day:'numeric'});
  const horizon=reach<35?t('Next {n} hours',{n:Math.max(0,reach)}):t('Next 36 hours');
  return <section className="panel forecast-panel best-time" aria-labelledby="best-title">
    <div className="section-title"><Icon name="clock" size={19}/><h3 id="best-title" ref={heading} tabIndex={-1}>{t('Best time to go out')}</h3>{(result&&!result.hours.length)||(!forecast&&first!=='loading')?null:<span>{horizon}</span>}</div>
    <div className="bt-activities" role="group" aria-label={t('Activity')}>
      {activities.map(a=><button key={a} aria-pressed={activity===a} onClick={()=>setActivity(a)}><Glyph name={glyph[a]} size={17}/>{t(names[a])}</button>)}
    </div>
    {!result||!result.hours.length?(!forecast&&(first==='failed'||first==='offline')
      // The first request is over (or the device is offline) and nothing is saved: a skeleton would promise a load that is not coming.
      ?<div className="bt-answer bt-unavailable" role="status"><strong>{t('Forecast unavailable')}</strong><p>{first==='offline'?t('You’re offline. Reconnect to find a time to go out.'):t('Couldn’t load the forecast to find a time to go out.')}</p>{retry&&<button type="button" className="cast-retry" onClick={retry}>{t('Retry')}</button>}</div>
      // Still loading after a while: say so and offer Retry, while the request keeps going until its deadline.
      :!forecast&&first==='slow'?<div className="bt-answer bt-unavailable bt-slow" role="status"><strong>{t('Still loading the forecast')}</strong><p>{t('The forecast is taking longer than usual.')}</p>{retry&&<button type="button" className="cast-retry" onClick={retry}>{t('Retry')}</button>}</div>
      :pending||!forecast?<div className="skeleton skeleton-chart"/>
      // A forecast is here but no hour ahead has known precipitation (a saved copy awaiting refresh, or a broken feed): say so.
      // "Reconnect" only when offline; online, the fix is to try again.
      // "Saved" only when this copy is known to be one (the refresh failed); a fresh reply missing the next hour says so plainly.
      :<div className="bt-answer bt-unavailable" role="status"><strong>{t('Precipitation data unavailable')}</strong><p>{saved?(offline?t('Saved temperatures are available. Reconnect to check precipitation and find a time to go out.'):t('Saved temperatures are available. Try again to check precipitation and find a time to go out.'))
        :offline?t('Temperatures are available, but the next hour has no precipitation estimate. Reconnect to check again.'):t('Temperatures are available, but the next hour has no precipitation estimate, so there is no time to recommend yet. Try again later.')}</p>{retry&&<button type="button" className="cast-retry" onClick={retry}>{t('Retry')}</button>}</div>):<>
      <div className="bt-answer" aria-live="polite">
        {merged?<><span className="adv-chip good"><i aria-hidden="true"/>{t('Now|go')}</span><strong>{t('Good from now until {time} ({n} min left)',{time:clock(fromNow!.to,settings.clock),n:fromNow!.minutes})}</strong><p>{capital(reasons.join(' · '))}</p></>
          :<>{fromNow&&<p className="bt-now"><span className="adv-chip good"><i aria-hidden="true"/>{t('Now|go')}</span> {t('Good from now until {time} ({n} min left)',{time:clock(fromNow.to,settings.clock),n:fromNow.minutes})}</p>}
        {best?<><span className={'adv-chip '+lvl}><i aria-hidden="true"/>{t(levelText[lvl])}</span><strong>{capital(when(best.from))}–{clock(best.to,settings.clock)}</strong><p>{capital(reasons.join(' · '))}</p></>
          :result.noData?<><strong>{t('Not enough forecast hours for a two-hour window')}</strong><p>{result.incomplete!==undefined?t('Precipitation estimates are incomplete from {time}. Try again later for more hours.',{time:when(result.incomplete)}):t('The forecast ends at {time}. Refresh later for more hours.',{time:when(result.until??now)})}</p>{result.incomplete!==undefined&&retry&&<button type="button" className="cast-retry" onClick={retry}>{t('Retry')}</button>}</>
          // Two hours or more before the warning (now 10:10, orange from 12:30): that time is the answer, with its length.
          :longSlot&&slot?<><span className={'adv-chip '+level(slot.score)}><i aria-hidden="true"/>{t(levelText[level(slot.score)])}</span><strong>{slot.from<=now?t('Now until {time} ({duration})',{time:clock(slot.to,settings.clock),duration:length(slot.minutes)}):capital(when(slot.from))+'–'+clock(slot.to,settings.clock)+' ('+length(slot.minutes)+')'}</strong>
            <p>{t('Then the {warning} starts. Every later two-hour window overlaps an orange or red warning at least in part.',{warning:warningName(slot.level)})}</p></>
          :<><span className="adv-chip poor"><i aria-hidden="true"/>{t('Poor|advice')}</span><strong>{blocked?(reach<35?t('No two-hour window outside the official warning before {time}',{time:when(result.until??now)}):t('No two-hour window outside the official warning in the next 36 hours'))
            :reach<35?t('No good two-hour window before {time}',{time:when(result.until??now)}):t('No good two-hour window in the next 36 hours')}</strong>
            {blocked?<p>{t('Every two-hour window overlaps an orange or red warning at least in part.')}</p>:result.noGood?.why&&<p>{t('Mostly because of {factor}.',{factor:t(factorText[result.noGood.why])})}</p>}
            {slot&&<p className="bt-short"><span className={'adv-chip '+level(slot.score)}><i aria-hidden="true"/>{t(levelText[level(slot.score)])}</span> <span>{slot.from<=now?t('Short slot: now until {time}, before the {warning} starts.',{time:clock(slot.to,settings.clock),warning:warningName(slot.level)}):t('Short slot: {from}–{to}, before the {warning} starts.',{from:when(slot.from),to:clock(slot.to,settings.clock),warning:warningName(slot.level)})} {t('Under two hours, so only for a short trip.')}</span></p>}</>}</>}
        {result.incomplete!==undefined&&!result.noData&&<p className="bt-feed feed-stale"><Icon name="clock" size={15}/>{t('Precipitation estimates are incomplete from {time}, so later hours are not judged.',{time:when(result.incomplete)})}</p>}
        {feedNote&&<p className={'bt-feed'+(warningState==='unknown'?'':' feed-stale')}><Icon name="clock" size={15}/>{feedNote}</p>}
        {named.length>0&&<div className={'bt-warning level-'+named[0].level}><Icon name={warningKinds[named[0].type]?.icon??'spark'} size={15}/><div>
          <ul>{named.map(w=><li key={w.id}><strong>{t('{level} warning',{level:t(levelName[w.level])})} · {t(warningKinds[w.type]?.label??'Warning')}</strong> · {validity(w,now,settings.clock)}</li>)}</ul>
          <p>{t('A window under a yellow warning is fair at best; one that touches an orange or red warning is not suggested.')}</p></div></div>}
        {result.avoid&&<p className="bt-avoid">{t('Avoid {from}–{to}: rain or snow',{from:when(result.avoid.from),to:clock(result.avoid.to,settings.clock)})}</p>}
      </div>
      <div className="bt-bars" aria-hidden="true">
        {result.hours.map((h,i)=>{
          // The bars outline what the answer offers: the window, "from now", or else the time before the warning.
          const on=merged?h.time<fromNow!.to:best?h.time>=best.from&&h.time<best.to:slot?h.time<slot.to&&h.time+3600>slot.from:false;
          const newDay=dayStart(i);
          // A regular tick within two bars of a day label would overlap it at phone width ("22:0Tue"): the day label wins.
          const tick=i%6===0&&![i-2,i-1,i+1,i+2].some(dayStart);
          return <span key={h.time} className={'bt-bar '+level(h.score)+(on?' on':'')+(h.dark?' dark':'')+(newDay?' day-start':'')} title={clock(h.time,settings.clock)+' · '+Math.round(h.score)}>
            <i style={{height:Math.max(6,h.score*0.44)+'px'}}/>{(tick||newDay)&&<b>{newDay?capital(date(h.time,{weekday:'short'})):clock(h.time,settings.clock)}</b>}
          </span>;})}
      </div>
      <p className="bt-note">{t('Scores weigh rain and snow, feels-like temperature, wind, ice risk and darkness for the chosen activity. Shaded hours are dark.')}</p>
    </>}
  </section>;
}
