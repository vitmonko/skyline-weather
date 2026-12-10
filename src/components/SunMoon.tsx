import {useId} from 'react';
import type {Day} from '../api/forecast';
import type {Place} from '../api/places';
import {clock,date,zone} from '../format';
import type {Settings} from '../hooks/useSettings';
import {t} from '../i18n';

/* ---------- Astronomy (NOAA solar position; mean synodic month for the moon) ---------- */
const rad=Math.PI/180;
/** Solar altitude in degrees at `unix` for a place. Accurate to well under a degree. */
export function solarAltitude(unix:number,lat:number,lon:number){
  const d=new Date(unix*1000);
  const start=Date.UTC(d.getUTCFullYear(),0,1);
  const doy=Math.floor((d.getTime()-start)/86400000)+1;
  const hour=d.getUTCHours()+d.getUTCMinutes()/60+d.getUTCSeconds()/3600;
  const g=2*Math.PI/365*(doy-1+(hour-12)/24);
  const eqtime=229.18*(0.000075+0.001868*Math.cos(g)-0.032077*Math.sin(g)-0.014615*Math.cos(2*g)-0.040849*Math.sin(2*g));
  const decl=0.006918-0.399912*Math.cos(g)+0.070257*Math.sin(g)-0.006758*Math.cos(2*g)+0.000907*Math.sin(2*g)-0.002697*Math.cos(3*g)+0.00148*Math.sin(3*g);
  const tst=hour*60+eqtime+4*lon;
  const ha=(tst/4-180)*rad;
  const cosZen=Math.sin(lat*rad)*Math.sin(decl)+Math.cos(lat*rad)*Math.cos(decl)*Math.cos(ha);
  return 90-Math.acos(Math.max(-1,Math.min(1,cosZen)))/rad;
}
const SYNODIC=29.530588853;
/** Moon age as a fraction of the synodic month (0 new, 0.5 full). */
export const moonAge=(unix:number)=>{const jd=unix/86400+2440587.5;const a=((jd-2451550.1)/SYNODIC)%1;return a<0?a+1:a;};
const moonName=(age:number)=>t(age<0.0339||age>0.9661?'New moon':age<0.2161?'Waxing crescent':age<0.2839?'First quarter':age<0.4661?'Waxing gibbous':age<0.5339?'Full moon':age<0.7161?'Waning gibbous':age<0.7839?'Last quarter':'Waning crescent');
/** Unix time of the next moment the moon reaches `targetAge`. */
const nextPhase=(unix:number,targetAge:number)=>{const age=moonAge(unix);let delta=targetAge-age;if(delta<=0.01)delta+=1;return unix+delta*SYNODIC*86400;};

/** Lit part of the moon as seen from the northern hemisphere: waxing lights the right side. */
export function MoonGlyph({age,size=40,className,x,y}:{age:number;size?:number;className?:string;x?:number;y?:number}){
  // A thin crescent keeps a minimum visible sliver so the glyph still reads as a moon near new moon.
  const r=size/2-1,rawRx=r*Math.abs(Math.cos(2*Math.PI*age)),crescentish=age<0.25||age>0.75,rx=crescentish?Math.min(rawRx,r-Math.max(1.6,size/22)):rawRx;
  const waxing=age<0.5,crescent=waxing?age<0.25:age>0.75;
  const lit=waxing
    ?`M0 ${-r}A${r} ${r} 0 0 1 0 ${r}A${rx} ${r} 0 0 ${crescent?0:1} 0 ${-r}Z`
    :`M0 ${-r}A${r} ${r} 0 0 0 0 ${r}A${rx} ${r} 0 0 ${crescent?1:0} 0 ${-r}Z`;
  return <svg className={'moon-glyph '+(className??'')} x={x} y={y} width={size} height={size} viewBox={`${-size/2} ${-size/2} ${size} ${size}`} aria-hidden="true">
    <circle r={r} className="moon-dark"/>
    <path d={lit} className="moon-lit"/>
    <circle r={r} className="moon-rim"/>
  </svg>;
}
function SunGlyph({x,y,glow}:{x:number;y:number;glow:string}){
  return <g transform={`translate(${x} ${y})`} className="sun-glyph">
    <circle r="22" fill={`url(#${glow})`}/>
    {Array.from({length:8},(_,i)=>{const a=i*Math.PI/4;return <line key={i} x1={Math.cos(a)*10} y1={Math.sin(a)*10} x2={Math.cos(a)*14} y2={Math.sin(a)*14}/>;})}
    <circle r="7"/>
  </g>;
}
/** Local (Europe/Vilnius) midnight for the day containing `unix`. */
function localMidnight(unix:number){
  const parts=new Intl.DateTimeFormat('en-GB',{timeZone:zone,hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(unix*1000);
  const get=(type:string)=>Number(parts.find(p=>p.type===type)?.value??0);
  return unix-get('hour')*3600-get('minute')*60-get('second');
}
const fmtDuration=(seconds:number)=>t('{h} h {m} min',{h:Math.floor(seconds/3600),m:String(Math.round(seconds%3600/60)).padStart(2,'0')});

/**
 * Sun path for the selected place: the sun's altitude through the local day with twilight bands,
 * sunrise/sunset, solar noon, golden hour, and the moon phase. The sun marks the current time; after
 * dark the moon (in its real phase) takes its place in the sky.
 */
export function SunMoon({place,today,tomorrow,time,settings}:{place:Place;today:Day;tomorrow?:Day;time:number;settings:Settings}){
  const id=useId().replace(/:/g,'');
  // Local midnight → midnight for the forecast day, sampled every 10 minutes.
  const startOfDay=localMidnight(today.time);
  const samples=Array.from({length:145},(_,i)=>{const t=startOfDay+i*600;return {t,alt:solarAltitude(t,place.lat,place.lon)};});
  const W=640,H=176,HORIZON=118,TOP=20,k=(HORIZON-TOP)/62,FLOOR=-20;
  const x=(t:number)=>(t-startOfDay)/86400*W;
  const y=(alt:number)=>HORIZON-Math.max(FLOOR,alt)*k;
  const path='M'+samples.map(s=>x(s.t).toFixed(1)+','+y(s.alt).toFixed(1)).join('L');
  const noon=samples.reduce((a,b)=>b.alt>a.alt?b:a);
  const nowAlt=solarAltitude(time,place.lat,place.lon);
  const isDay=nowAlt>-0.833;
  const inDay=time>=startOfDay&&time<startOfDay+86400;
  // Crossing times by linear interpolation between samples.
  const crossings=(level:number)=>{const out:{t:number;rising:boolean}[]=[];for(let i=1;i<samples.length;i++){const a=samples[i-1],b=samples[i];if((a.alt-level)*(b.alt-level)<0){const f=(level-a.alt)/(b.alt-a.alt);out.push({t:a.t+f*600,rising:b.alt>a.alt});}}return out;};
  const civil=crossings(-6),golden=crossings(6);
  const civilDawn=civil.find(c=>c.rising)?.t,civilDusk=civil.find(c=>!c.rising)?.t;
  const goldenMorningEnd=golden.find(c=>c.rising)?.t,goldenEveningStart=golden.find(c=>!c.rising)?.t;
  const change=tomorrow?.daylight!==undefined&&today.daylight!==undefined?Math.round((tomorrow.daylight-today.daylight)/60):undefined;
  const age=moonAge(time),illum=Math.round((1-Math.cos(2*Math.PI*age))/2*100);
  const nextFull=nextPhase(time,0.5),nextNew=nextPhase(time,0);
  const c=(t?:number)=>t?clock(t,settings.clock):'—';
  const hourTicks=[0,6,12,18,24];
  // A fixed scatter of stars for the night sky (deterministic, so it does not flicker between renders).
  const stars=Array.from({length:26},(_,i)=>[(i*97.3)%W,8+((i*53.7)%(HORIZON-26)),i%5===0?1.4:.8]);
  const sunX=x(time),sunY=y(nowAlt);
  const dayLabel=date(today.time,{weekday:'long',day:'numeric',month:'long'});
  return <div className={'sunmoon '+(isDay?'is-day':'is-night')}>
    <div className="sm-chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={t('Sun path for {place} on {day}: sunrise {rise}, solar noon {noon} at {alt}° above the horizon, sunset {set}.',{place:place.name,day:dayLabel,rise:c(today.sunrise),noon:c(noon.t),alt:Math.round(noon.alt),set:c(today.sunset)})+' '+t(isDay?'The sun is {d}° above the horizon now.':'The sun is {d}° below the horizon now.',{d:Math.round(Math.abs(nowAlt))})+' '+t('Moon: {name}, {p}% lit.',{name:moonName(age).toLowerCase(),p:illum})}>
        <defs>
          <linearGradient id={id+'sky'} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="var(--sm-sky-top)"/><stop offset="1" stopColor="var(--sm-sky-bottom)"/></linearGradient>
          <linearGradient id={id+'sunfill'} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#f6c25b" stopOpacity=".55"/><stop offset="1" stopColor="#f6c25b" stopOpacity=".05"/></linearGradient>
          <radialGradient id={id+'glow'}><stop offset="0" stopColor="#ffd77a" stopOpacity=".75"/><stop offset=".45" stopColor="#ffc24d" stopOpacity=".28"/><stop offset="1" stopColor="#ffc24d" stopOpacity="0"/></radialGradient>
          <clipPath id={id+'above'}><rect x="0" y="0" width={W} height={HORIZON}/></clipPath>
          <clipPath id={id+'below'}><rect x="0" y={HORIZON} width={W} height={H}/></clipPath>
        </defs>
        <rect x="0" y="0" width={W} height={HORIZON} fill={`url(#${id}sky)`} rx="10"/>
        {/* Twilight bands below the horizon: civil (0 to −6°), nautical (−6 to −12°), astronomical (−12 to −18°) */}
        <rect x="0" y={HORIZON} width={W} height={6*k} className="tw civil"/>
        <rect x="0" y={HORIZON+6*k} width={W} height={6*k} className="tw nautical"/>
        <rect x="0" y={HORIZON+12*k} width={W} height={8*k} className="tw astro"/>
        {['Civil','Nautical','Astronomical'].map((label,i)=><text key={label} x={W-8} y={HORIZON+(i*6+4)*k} textAnchor="end" dominantBaseline="middle" className="tw-label">{t(label)}</text>)}
        {!isDay&&inDay&&stars.map(([sx,sy,sr],i)=><circle key={i} cx={sx} cy={sy} r={sr} className="star"/>)}
        <path d={path+`L${W},${HORIZON}L0,${HORIZON}Z`} fill={`url(#${id}sunfill)`} clipPath={`url(#${id}above)`}/>
        <path d={path} className="sun-curve" clipPath={`url(#${id}above)`}/>
        <path d={path} className="sun-curve below" clipPath={`url(#${id}below)`}/>
        <line x1="0" x2={W} y1={HORIZON} y2={HORIZON} className="horizon"/>
        {hourTicks.map(h=><g key={h}><line x1={h/24*W} x2={h/24*W} y1={HORIZON+20*k} y2={HORIZON+20*k+5} className="tick"/><text x={Math.min(W-14,Math.max(14,h/24*W))} y={H-2} textAnchor="middle" className="tick-label">{String(h%24).padStart(2,'0')}:00</text></g>)}
        {/* Solar noon */}
        <line x1={x(noon.t)} x2={x(noon.t)} y1={y(noon.alt)} y2={HORIZON} className="noon-line"/>
        <text x={x(noon.t)} y={Math.max(12,y(noon.alt)-30)} textAnchor="middle" className="noon-label">{t('{alt}° at {time}',{alt:Math.round(noon.alt),time:c(noon.t)})}</text>
        {/* Sunrise and sunset on the horizon */}
        {[{t:today.sunrise,label:c(today.sunrise),up:true},{t:today.sunset,label:c(today.sunset),up:false}].map(m=><g key={m.label} transform={`translate(${x(m.t)} ${HORIZON})`} className="rise-set">
          <path d="M-9 0a9 9 0 0 1 18 0Z"/>
          <path d={m.up?'M0 -13v-8m-4 4 4-4 4 4':'M0 -21v8m-4-4 4 4 4-4'} className="rise-arrow"/>
          <text y="-27" textAnchor="middle">{m.label}</text>
        </g>)}
        {/* Now: the sun on its path by day; the moon in the sky by night */}
        {inDay&&<line x1={sunX} x2={sunX} y1="6" y2={HORIZON+20*k} className="now-line"/>}
        {inDay&&isDay&&<SunGlyph x={sunX} y={sunY} glow={id+'glow'}/>}
        {inDay&&!isDay&&<><circle cx={sunX} cy={sunY} r="3.5" className="sun-below"/><g transform={`translate(${Math.min(W-26,Math.max(26,sunX))} 36)`}><circle r="24" className="moon-halo"/><MoonGlyph age={age} size={34} x={-17} y={-17}/></g></>}
      </svg>
    </div>
    <div className="sm-stats">
      <div className="sm-row"><span className="sm-icon rise" aria-hidden="true"/><div><span className="eyebrow">{t('Sunrise')}</span><strong>{c(today.sunrise)}</strong></div><span className="sm-icon set" aria-hidden="true"/><div><span className="eyebrow">{t('Sunset')}</span><strong>{c(today.sunset)}</strong></div></div>
      <dl className="sm-list">
        <div><dt>{t('Daylight')}</dt><dd>{today.daylight!==undefined?fmtDuration(today.daylight):fmtDuration(today.sunset-today.sunrise)}{change!==undefined&&change!==0&&<small>{t('{v} min tomorrow',{v:(change>0?'+':'−')+Math.abs(change)})}</small>}</dd></div>
        <div><dt>{t('Solar noon')}</dt><dd>{c(noon.t)}<small>{t('sun {alt}° high',{alt:Math.round(noon.alt)})}</small></dd></div>
        <div><dt>{t('Golden hour')}</dt><dd>{noon.alt<6?t('All day — the sun stays low'):<>{c(today.sunrise)}–{c(goldenMorningEnd)}<small>{t('evening {a}–{b}',{a:c(goldenEveningStart),b:c(today.sunset)})}</small></>}</dd></div>
        <div><dt>{t('Civil twilight')}</dt><dd>{c(civilDawn)} · {c(civilDusk)}<small>{t('light enough outdoors without lamps')}</small></dd></div>
      </dl>
      <div className="sm-moon">
        <MoonGlyph age={age} size={46}/>
        <div><span className="eyebrow">{t('Moon')}</span><strong>{moonName(age)}</strong><small>{t('{p}% lit · full {full} · new {new}',{p:illum,full:date(nextFull,{day:'numeric',month:'short'}),new:date(nextNew,{day:'numeric',month:'short'})})}</small></div>
      </div>
    </div>
  </div>;
}
