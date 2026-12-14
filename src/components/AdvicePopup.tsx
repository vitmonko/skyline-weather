import {useEffect,useRef} from 'react';
import {buildAdvice,warningsInWindow,withWarnings,type Level,type Section,type Tip} from '../api/advice';
import {weather,type Forecast} from '../api/forecast';
import type {Place} from '../api/places';
import {amount,clock,speed,STALE_FEED,temp} from '../format';
import type {Settings} from '../hooks/useSettings';
import {capital,lang,t} from '../i18n';
import {Icon} from './Icon';
import {atDay,emptyWarningsText,levelName,validity,warningFeed,warningKinds,type Warning,type WarningFeedState} from '../api/warnings';
import {hazardous,roadLabel,type RoadStation} from '../api/roads';

/** 24×24 line icons for the recommendations (stroke, round caps). */
const glyphs:Record<string,string>={
  shirt:'M8 3 4 6l2 4 2-1v12h8V9l2 1 2-4-4-3c0 2-1.8 3-4 3S8 5 8 3Z',
  coat:'M9 3 5 6v15h5v-6m5-12 4 3v15h-5v-6m-5 0h4M9 3l3 4 3-4M12 7v6',
  hat:'M5 16c0-5 3-9 7-9s7 4 7 9M3 16h18v3H3zM12 4v3',
  raincoat:'M12 3a6 6 0 0 0-6 6v12h12V9a6 6 0 0 0-6-6Zm0 0v6M9 13h6',
  umbrella:'M3 12a9 9 0 0 1 18 0H3Zm9 0v7a2 2 0 0 1-4 0M12 3v0',
  boot:'M7 3h6v9l6 3v4H5V3h2m-2 13h14',
  glasses:'M3 11h18M5 11a3 3 0 0 0 6 0m2 0a3 3 0 0 0 6 0',
  reflector:'M12 3 4 7v6c0 4 3.5 7 8 8 4.5-1 8-4 8-8V7l-8-4Zm0 5v8m-4-4h8',
  ice:'M12 2v20M4 7l16 10M20 7 4 17M9 3l3 3 3-3M9 21l3-3 3 3',
  snow:'M12 3v18M5 7.5l14 9M19 7.5l-14 9',
  storm:'M7 15a5 5 0 1 1 9.8-1.6A3.5 3.5 0 1 1 17 20H7a5 5 0 0 1 0-10m6 3-3 5h4l-3 5',
  rain:'M7 14a5 5 0 1 1 9.8-1.6A3.5 3.5 0 1 1 17 17H7M9 20l-1 2m5-2-1 2m5-2-1 2',
  fog:'M4 9h16M3 13h18M5 17h14',
  wind:'M3 9h11a3 3 0 1 0-3-3M3 15h15a3 3 0 1 1-3 3M3 12h8',
  tyre:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 5a4 4 0 1 0 0 8 4 4 0 0 0 0-8Zm0-5v5m0 8v5M3 12h5m8 0h5',
  moon:'M20 15.4A8.4 8.4 0 0 1 8.6 4 8.4 8.4 0 1 0 20 15.4Z',
  check:'M5 12.5 10 17 19 7',
  clock:'M12 7v5l3 2m6-2a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
  sled:'M4 15h14a3 3 0 0 0 3-3M6 15l1 3m9-3-1 3M3 18h16M9 11h6',
  walk:'M13 4a1.5 1.5 0 1 0 0-.01M11 21l2-6-3-3 1-4 3 3h3M8 12l-2 3m7-3 1 3 2 6',
  home:'M4 11 12 4l8 7v9h-5v-6H9v6H4z',
  sunset:'M4 18h16M7 14a5 5 0 0 1 10 0M12 4v4m-6.4.6 1.8 1.8m11.2-1.8-1.8 1.8M9 21h6',
  run:'M15 4a1.5 1.5 0 1 0 0-.01M7 21l3-5 3 2 1-5 3 3h3M9 11l3-3 3 1',
  bike:'M6 18a3 3 0 1 0 0-.01M18 18a3 3 0 1 0 0-.01M6 18l4-8h5l3 8M10 10 9 7H7m8 3-2 8',
  ski:'M4 20 20 8M6 20l14-10M14 5a1.5 1.5 0 1 0 0-.01M10 14l2-5 4 2',
  swim:'M3 18c2 0 2-1.5 4-1.5S9 18 11 18s2-1.5 4-1.5 2 1.5 4 1.5M7 14l4-5 4 2-3 3M16 7a1.5 1.5 0 1 0 0-.01',
  car:'M5 16v3m14-3v3M3 16h18v-4l-2-5H5l-2 5v4ZM7 13h.01M17 13h.01M5 12h14',
  tree:'M12 3 6 11h3l-4 6h14l-4-6h3l-6-8Zm0 14v4',
  medal:'M8 3h3l1 5 1-5h3l-3 7M12 21a5 5 0 1 0 0-10 5 5 0 0 0 0 10Zm0-7v4',
  close:'M6 6l12 12M18 6 6 18',
  takeoff:'M3 20h18M4.5 14.5l2.6 1.1a2 2 0 0 0 1.6 0L20 10.8a1.6 1.6 0 0 0-1.2-3L14.6 9 8.7 5.6 6.9 6.4l3.6 4.1-3.4 1.4-2.2-1.5-1.6.7 1.2 3.4Z',
  landing:'M3 20h18M4 9.6l1.7-.5 2 2.3 3.6.9-1.9-5.4 1.9-.5 3.9 6.4 4.4 1.2a1.6 1.6 0 0 1-.8 3.1L6.2 14.1a2 2 0 0 1-1.3-1.1L4 9.6Z',
  eye:'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Zm10-3a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z',
  cloudbase:'M7 13a4.5 4.5 0 1 1 8.8-1.4A3.2 3.2 0 1 1 16.5 18H7a2.5 2.5 0 0 1 0-5ZM12 20v2m-4-2v2m8-2v2',
  gauge:'M12 21a9 9 0 1 1 0-18 9 9 0 0 1 0 18Zm0-9 4-4M7 15h10',
};
export function Glyph({name,size=18}:{name:string;size?:number}){
  return <svg className="glyph" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true"><path d={glyphs[name]??glyphs.check}/></svg>;
}
const levelText:Record<Level,string>={good:'Good|advice',fair:'Fair|advice',poor:'Poor|advice'};
function Chip({level}:{level:Level}){return <span className={'adv-chip '+level}><i aria-hidden="true"/>{t(levelText[level])}</span>;}

export function AdvicePopup({place,forecast,now,settings,sea,warnings=[],warningsAt,warningsFallback,warningState,covered=false,roads=[],close}:{place:Place;forecast?:Forecast;now:number;settings:Settings;sea?:{water:number};warnings?:Warning[];
  /** The shared warning-feed state; derived from `warningsAt` and `warningsFallback` when left out. */
  warningState?:WarningFeedState;
  /** When the warnings snapshot was fetched (unix s) and whether it is a fallback copy; `covered`: the place is in Lithuania. */
  warningsAt?:number;warningsFallback?:boolean;covered?:boolean;roads?:{station:RoadStation;distance:number}[];close:()=>void}){
  const dialog=useRef<HTMLDialogElement>(null);
  // The dialog unmounts on close, so focus goes back to the control that opened it.
  useEffect(()=>{const opener=document.activeElement as HTMLElement|null;dialog.current?.showModal();return ()=>{if(opener?.isConnected)opener.focus({preventScroll:true});};},[]);
  const built=forecast?buildAdvice(forecast,now,sea):null;
  // Only warnings that overlap the 12-hour period grade it (yellow → at best fair, orange/red → poor); later ones are
  // listed apart. Without a forecast the whole list counts as "during".
  const {during,later}=built?warningsInWindow(warnings,built.from,built.to):{during:warnings,later:[] as Warning[]};
  const worst=Math.max(0,...during.map(w=>w.level));
  const capped=built&&withWarnings(built,warnings,now);
  // Measured road surfaces nearby (eismoinfo road weather stations) lead the driving card.
  const bad=roads.filter(r=>hazardous(r.station.cat)&&now-r.station.t<3*3600);
  const roadTips:Tip[]=bad.slice(0,2).map(({station,distance})=>({icon:station.cat==='ice'||station.cat==='frost'?'ice':station.cat==='snow'?'snow':'ice',level:station.cat==='ice'||station.cat==='snow'?'poor':'fair',
    text:'Measured on the road at {name} ({km} km): {cond}, surface {temp}',vars:{name:station.name,km:Math.round(distance),cond:t(roadLabel(station.cat)).toLowerCase(),temp:station.surface??0}}));
  const roadLevel:Level|undefined=bad.some(r=>r.station.cat==='ice'||r.station.cat==='snow')?'poor':bad.length?'fair':undefined;
  const rank:Record<Level,number>={good:0,fair:1,poor:2};
  const advice=capped&&{...capped,driving:{...capped.driving,...(roadLevel==='poor'&&worst<3?{headline:'Slippery roads measured nearby — drive with extra care',vars:undefined}:{}),level:roadLevel&&rank[roadLevel]>rank[capped.driving.level]?roadLevel:capped.driving.level,tips:[...roadTips,...capped.driving.tips.filter(tip=>!(roadTips.length&&(tip.text==='No weather hazards expected'||tip.text==='No other hazards in the forecast')))]}};
  // Raw rule values → user units and language.
  const fmt=(vars?:Record<string,string|number>)=>{
    if(!vars)return undefined;
    const out:Record<string,string>={};
    for(const [k,v] of Object.entries(vars)){
      const n=Number(v);
      out[k]=k==='temp'||k==='water'?temp(n,settings.temperature):k==='mm'?amount(Math.round(n*10)/10,'mm'):k==='cm'?amount(Math.round(n),'cm'):k==='kmh'?speed(n,settings.wind):k==='time'||k==='from'||k==='to'?clock(n,settings.clock):String(v);
    }
    return out;
  };
  const tip=(item:Tip,i:number)=><li key={i} className={item.level?'lvl-'+item.level:undefined}><span className="adv-tip-icon"><Glyph name={item.icon}/></span><span>{capital(t(item.text,fmt(item.vars)))}</span></li>;
  const card=(id:string,icon:string,title:string,section:Section)=><section className={'adv-card '+id} aria-labelledby={'adv-'+id}>
    <header><span className="adv-icon"><Glyph name={icon} size={22}/></span><h3 id={'adv-'+id}>{t(title)}</h3><Chip level={section.level}/></header>
    <p className="adv-headline">{t(section.headline,fmt(section.vars))}</p>
    <ul>{section.tips.map(tip)}</ul>
  </section>;
  const condition=forecast?weather(forecast.current.code):undefined;
  const warningsStale=warningsAt!==undefined&&now-warningsAt>STALE_FEED;
  // The same feed state and empty wording as Today, so the two never disagree about one snapshot.
  const feed=warningState??warningFeed(warningsAt!==undefined?{fetched:warningsAt,fallback:warningsFallback}:undefined,false,now);
  const empty=emptyWarningsText(feed,warningsAt,now,settings.clock);
  // Each warning keeps its recorded validity, so an upcoming one never reads as "in force".
  const warningItem=(w:Warning)=><li key={w.id} className={'warning level-'+w.level}>
    <Icon name={warningKinds[w.type]?.icon??'spark'} size={16}/><span><strong>{t('{level} warning',{level:t(levelName[w.level])})}</strong> · {capital((lang()==='lt'&&w.lt?w.lt:w.en).event)}<small>{validity(w,now,settings.clock)}</small></span>
  </li>;
  return <dialog ref={dialog} className="advice" aria-labelledby="advice-title" onCancel={event=>{event.preventDefault();close();}} onClick={event=>{if(event.target===event.currentTarget)close();}}>
    <div className="adv-body">
      <header className="adv-head">
        <span className="adv-hero-icon">{condition?<Icon name={!forecast!.current.day&&condition.kind==='clear'?'moon':condition.kind} size={30}/>:<Glyph name="clock" size={26}/>}</span>
        <div>
          <p className="eyebrow">{t('Recommendations')}</p>
          <h2 id="advice-title">{place.name}</h2>
          <p className="adv-sub">{advice?t('Next 12 hours, {from}–{to} · feels like {a} to {b}',{from:clock(advice.from,settings.clock),to:clock(advice.to,settings.clock),a:temp(advice.feelsMin,settings.temperature),b:temp(advice.feelsMax,settings.temperature)}):t('Loading the forecast for this place…')}</p>
        </div>
        <button className="icon-button adv-close" aria-label={t('Close recommendations')} onClick={close}><Glyph name="close" size={20}/></button>
      </header>
      {during.length>0&&<ul className="adv-warnings">{during.map(warningItem)}</ul>}
      {later.length>0&&<><p className="adv-later">{t('Later warnings')}</p><ul className="adv-warnings later">{later.map(warningItem)}</ul></>}
      {covered&&(warningsAt!==undefined||empty)&&<p className="adv-warn-source">
        {!warnings.length&&<>{empty?<span className={empty.tone==='stale'?'feed-stale':undefined}>{empty.text}</span>:t('No official warnings for this place.')} </>}
        {t('Warnings: LHMT via')} <a href="https://meteoalarm.org/en/live/region/LT" target="_blank" rel="noreferrer">MeteoAlarm</a>{warningsAt!==undefined&&<> · <span className={warningsStale?'feed-stale':''}>{t('checked {time}',{time:atDay(warningsAt,now,settings.clock)})}</span></>}
        {(warningsFallback||feed==='unrefreshed')&&<span className="feed-stale"> · {t('Couldn’t refresh')}</span>}{warningsStale&&warnings.length>0&&<span className="feed-stale"> · {t('may be out of date')}</span>}
      </p>}
      {advice?<div className="adv-grid" tabIndex={0} role="region" aria-label={t('Recommendations')}>
        {card('wear','shirt','What to wear',advice.wear)}
        {card('drive','car','Driving',advice.driving)}
        {card('outdoor','tree','Outdoor activities',advice.outdoor)}
        <section className="adv-card sport" aria-labelledby="adv-sport">
          <header><span className="adv-icon"><Glyph name="medal" size={22}/></span><h3 id="adv-sport">{t('Sport')}</h3></header>
          <ul className="adv-sports">{advice.sports.map(s=><li key={s.id}>
            <span className="adv-tip-icon"><Glyph name={s.icon}/></span>
            <div><strong>{t(s.name)}</strong><span>{t(s.reason,fmt(s.vars))}</span></div>
            <Chip level={s.level}/>
          </li>)}</ul>
        </section>
      </div>:<div className="adv-grid">{[0,1,2,3].map(i=><div key={i} className="adv-card skeleton-card"><div className="skeleton skeleton-chart"/></div>)}</div>}
      <footer className="adv-foot">
        <p>{t('Guidance from the forecast only. Check official warnings at')} <a href="https://www.meteo.lt/" target="_blank" rel="noreferrer">meteo.lt</a>.</p>
        <button className="adv-done" onClick={close}>{t('Close')}</button>
      </footer>
    </div>
  </dialog>;
}
