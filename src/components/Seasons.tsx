import type {Place} from '../api/places';
import {clock,date,zone} from '../format';
import type {Settings} from '../hooks/useSettings';
import {count,lang,t} from '../i18n';
const seasonGenitive={spring:'pavasario',summer:'vasaros'};
import {solarAltitude} from './SunMoon';

/* ---------- Astronomy: equinox/solstice (Meeus, ch. 27) and day length ---------- */
const A=[485,203,199,182,156,136,77,74,70,58,52,50,45,44,29,18,17,16,14,12,12,12,9,8];
const B=[324.96,337.23,342.08,27.85,73.14,171.52,222.54,296.72,243.58,119.81,297.17,21.02,247.54,325.15,60.93,155.12,288.79,198.04,199.76,95.39,287.11,320.81,227.73,15.45];
const C=[1934.136,32964.467,20.186,445267.112,45036.886,22518.443,65928.934,3034.906,9037.513,33718.147,150.678,2281.226,29929.562,31555.956,4443.417,67555.328,4562.452,62894.029,31436.921,14577.848,31931.756,34777.259,1222.114,16859.074];
const rad=Math.PI/180;
/** Unix time of the March equinox or June solstice of `year` (±1 min for 2000–2100). */
export function seasonMoment(year:number,which:'march'|'june'){
  const Y=(year-2000)/1000;
  const jde0=which==='march'
    ?2451623.80984+365242.37404*Y+0.05169*Y**2-0.00411*Y**3-0.00057*Y**4
    :2451716.56767+365241.62603*Y+0.00325*Y**2+0.00888*Y**3-0.00030*Y**4;
  const T=(jde0-2451545)/36525,W=(35999.373*T-2.47)*rad,dl=1+0.0334*Math.cos(W)+0.0007*Math.cos(2*W);
  const S=A.reduce((sum,a,i)=>sum+a*Math.cos((B[i]+C[i]*T)*rad),0);
  const jde=jde0+0.00001*S/dl;
  return (jde-2440587.5)*86400-69; // TT → UT (ΔT ≈ 69 s)
}
/** Unix time of local (Europe/Vilnius) midnight on a calendar date. */
function localDate(year:number,month:number,day:number){
  const guess=Date.UTC(year,month-1,day)/1000;
  const hour=Number(new Intl.DateTimeFormat('en-GB',{timeZone:zone,hour:'2-digit',hourCycle:'h23'}).format(guess*1000));
  return guess-(hour>12?hour-24:hour)*3600;
}
const localYMD=(unix:number)=>{const p=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).format(unix*1000).split('-').map(Number);return {y:p[0],m:p[1],d:p[2]};};
/** Seconds the sun's upper limb is above the horizon on the local day starting at `midnight`. */
export function dayLength(place:Place,midnight:number){
  let above=0;
  for(let i=0;i<288;i++){if(solarAltitude(midnight+i*300+150,place.lat,place.lon)>-0.833)above+=300;}
  return above;
}
const fmtLength=(seconds:number)=>t('{h} h {m} min',{h:Math.floor(seconds/3600),m:String(Math.round(seconds%3600/60)).padStart(2,'0')});

interface Season { key:'spring'|'summer'; label:string; startMonth:number; endMonth:number; astro:'march'|'june'; }
const seasons:Season[]=[
  {key:'spring',label:'Spring',startMonth:3,endMonth:6,astro:'march'},
  {key:'summer',label:'Summer',startMonth:6,endMonth:9,astro:'june'},
];
function SeasonIcon({kind}:{kind:'spring'|'summer'}){
  return kind==='spring'
    ?<svg viewBox="0 0 32 32" className="season-icon spring" aria-hidden="true"><path d="M16 29V15"/><path d="M16 21c-5 0-8-3-8-8 5 0 8 3 8 8Z" className="leaf"/><path d="M16 17c0-5 3-8 8-8 0 5-3 8-8 8Z" className="leaf"/><circle cx="16" cy="8" r="3.4" className="bloom"/></svg>
    :<svg viewBox="0 0 32 32" className="season-icon summer" aria-hidden="true"><circle cx="16" cy="16" r="6.5" className="disc"/>{Array.from({length:8},(_,i)=>{const a=i*Math.PI/4;return <path key={i} d={`M${16+Math.cos(a)*10} ${16+Math.sin(a)*10}L${16+Math.cos(a)*13.5} ${16+Math.sin(a)*13.5}`}/>;})}</svg>;
}

/** Two small countdown widgets: days until calendar spring (1 March) and summer (1 June). */
export function Seasons({place,now,todayLength,settings}:{place:Place;now:number;todayLength?:number;settings:Settings}){
  const today=localYMD(now),todayMidnight=localDate(today.y,today.m,today.d);
  const lengthNow=todayLength??dayLength(place,todayMidnight);
  return <div className="seasons" role="list">
    {seasons.map(season=>{
      const inSeason=today.m>=season.startMonth&&today.m<season.endMonth;
      const startYear=today.m>=season.startMonth?today.y+1:today.y;
      const next=localDate(inSeason?today.y:startYear,season.startMonth,1);
      const thisStart=localDate(today.y,season.startMonth,1);
      const days=Math.round((next-todayMidnight)/86400);
      const dayOf=Math.round((todayMidnight-thisStart)/86400)+1;
      const seasonDays=Math.round((localDate(today.y,season.endMonth,1)-thisStart)/86400);
      // Ring: in season, how far through it; otherwise how far from the previous season's end (winter from 1 Dec, the cold half from 1 Sep).
      const from=localDate(startYear-1,season.key==='spring'?12:9,1);
      const progress=inSeason?dayOf/seasonDays:Math.max(0,Math.min(1,(todayMidnight-from)/(next-from)));
      const astroYear=today.y+(now>seasonMoment(today.y,season.astro)?1:0);
      const astro=seasonMoment(astroYear,season.astro);
      const astroDays=Math.ceil((astro-now)/86400);
      const gain=dayLength(place,next)-lengthNow;
      const R=26,circ=2*Math.PI*R;
      const label=t(season.label);
      const v={season:label,lower:label.toLowerCase(),gen:lang()==='lt'?seasonGenitive[season.key]:label.toLowerCase()};
      return <article key={season.key} className={'season-card '+season.key} role="listitem" aria-label={inSeason?t('{season} is here: day {n} of {total}',{...v,n:dayOf,total:seasonDays}):t('{days} until {gen}',{...v,days:count(days,['day','days'],['diena','dienos','dienų'])})}>
        <div className="season-ring" aria-hidden="true">
          <svg viewBox="0 0 64 64"><circle cx="32" cy="32" r={R} className="track"/><circle cx="32" cy="32" r={R} className="fill" style={{strokeDasharray:circ,strokeDashoffset:circ*(1-progress)}}/></svg>
          <SeasonIcon kind={season.key}/>
        </div>
        <div className="season-body">
          <p className="eyebrow">{inSeason?t('{season} is here',v):t('Days until {gen}',v)}</p>
          <strong className="season-count">{inSeason?t('Day {n}',{n:dayOf}):days}<span>{inSeason?t('of {n}',{n:seasonDays}):count(days,['day','days'],['diena','dienos','dienų']).replace(/^\d+ /,'')}</span></strong>
          <p className="season-note">{inSeason?t('Calendar {lower}, until {date}',{...v,date:date(localDate(today.y,season.endMonth,1)-1,{day:'numeric',month:'long'})}):t('Calendar {lower} · {date}',{...v,date:date(next,{day:'numeric',month:'long'})})}</p>
          <p className="season-note">{t(season.astro==='march'?'Equinox {date}, {time} · in {n} d':'Solstice {date}, {time} · in {n} d',{date:date(astro,{day:'numeric',month:'short'}),time:clock(astro,settings.clock),n:astroDays})}</p>
        </div>
        {!inSeason&&Math.abs(gain)>=60&&<div className="season-gain"><span className="eyebrow">{t('Daylight')}</span><strong>{gain>0?'+':'−'}{fmtLength(Math.abs(gain))}</strong><small>{fmtLength(lengthNow)} → {fmtLength(lengthNow+gain)}</small></div>}
      </article>;
    })}
  </div>;
}
