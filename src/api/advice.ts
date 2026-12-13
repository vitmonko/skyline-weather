/**
 * Rule-based recommendations from a place's forecast. Deliberately simple and explainable: every
 * tip comes from a threshold on forecast values (feels-like temperature, precipitation, wind,
 * visibility, snow on the ground, UV and daylight) so the reason can be shown next to it.
 */
import {nextHours,weather,type Forecast,type Hour} from './forecast';

export type Level='good'|'fair'|'poor';
/** `text` is an English key. `vars` are raw values formatted by type at render: temp/water (°C), mm, cm, kmh, uv, time/from/to (unix). */
export interface Tip { icon:string; text:string; vars?:Record<string,string|number>; level?:Level; }
export interface Section { level:Level; headline:string; vars?:Record<string,string|number>; tips:Tip[]; }
export interface Sport { id:string; icon:string; name:string; level:Level; reason:string; vars?:Record<string,string|number>; }
export interface Advice {
  from:number; to:number;
  feelsMin:number; feelsMax:number;
  wear:Section; driving:Section; outdoor:Section&{best?:{from:number;to:number}}; sports:Sport[];
}

/** Wind chill (Environment Canada) below 10 °C with wind above 4.8 km/h; otherwise air temperature. */
export const feelsLike=(temp:number,wind=0)=>temp<=10&&wind>4.8?13.12+0.6215*temp-11.37*wind**0.16+0.3965*temp*wind**0.16:temp;
const precip=(h:Hour)=>h.rain+h.snow;
const worst=(levels:Level[]):Level=>levels.includes('poor')?'poor':levels.includes('fair')?'fair':'good';

export function buildAdvice(forecast:Forecast,now:number,sea?:{water:number}):Advice|null{
  const hours=nextHours(forecast,24,now);
  if(hours.length<6)return null;
  const span=hours.slice(0,12);
  const feels=span.map(h=>feelsLike(h.temp,h.wind));
  const feelsMin=Math.min(...feels),feelsMax=Math.max(...feels);
  const rain=span.reduce((s,h)=>s+h.rain,0),snow=span.reduce((s,h)=>s+h.snow,0);
  const maxRate=Math.max(...span.map(h=>h.rain));
  const pop=Math.max(...span.map(h=>h.pop));
  const gust=Math.max(...span.map(h=>h.gust??h.wind??0));
  const wind=Math.max(...span.map(h=>h.wind??0));
  const storm=span.some(h=>h.code>=95);
  const fog=span.some(h=>h.code===45||h.code===48);
  const freezingRain=span.some(h=>[56,57,66,67].includes(h.code));
  const snowDepth=Math.max(0,...span.map(h=>h.snowDepth??0))*100; // cm
  const today=forecast.days[0];
  const uv=today?.uv??0;
  // Ice: temperature near or below 0 °C with moisture (precipitation now or earlier in the window, or snow cover).
  const ice=freezingRain||span.some((h,i)=>h.temp<=1.5&&h.temp>=-6&&(precip(h)>=0.05||span.slice(0,i).some(p=>p.rain>=0.1)||(snowDepth>0&&h.temp>-1)));
  const visibility=forecast.current.visibility;
  const dayOf=(t:number)=>forecast.days.find(d=>t>=d.time&&t<d.time+86400);
  const isDark=(t:number)=>{const d=dayOf(t);return d?t<d.sunrise||t>=d.sunset:false;};
  const darkFrom=isDark(span[0].time)?undefined:span.find(h=>isDark(h.time));

  /* ---------- What to wear ---------- */
  const wearTips:Tip[]=[];
  let wearHeadline:string;
  if(feelsMin<=-15){wearHeadline='Heavy winter coat and thermal layers';wearTips.push({icon:'coat',text:'Thermal base layer, warm mid-layer and a down coat'},{icon:'hat',text:'Hat, scarf and insulated gloves; cover exposed skin'});}
  else if(feelsMin<=-5){wearHeadline='Winter coat, hat and gloves';wearTips.push({icon:'coat',text:'Insulated winter coat over a warm layer'},{icon:'hat',text:'Hat and gloves — feels like {temp}',vars:{temp:feelsMin}});}
  else if(feelsMin<=5){wearHeadline='Warm jacket and layers';wearTips.push({icon:'coat',text:'Warm jacket with a sweater underneath'},{icon:'hat',text:'Hat and light gloves for longer time outside'});}
  else if(feelsMin<=12){wearHeadline='Jacket or a warm sweater';wearTips.push({icon:'coat',text:'Light jacket or fleece; layers for the evening'});}
  else if(feelsMin<=18){wearHeadline='Light jacket';wearTips.push({icon:'shirt',text:'Long sleeves with a light jacket to hand'});}
  else if(feelsMax<=25){wearHeadline='T-shirt weather';wearTips.push({icon:'shirt',text:'T-shirt, with a light layer for the evening'});}
  else {wearHeadline='Light, breathable clothes';wearTips.push({icon:'shirt',text:'Loose, light-coloured clothes; drink water'});}
  if(rain>=0.5||pop>=60&&rain>=0.2)wearTips.push(gust>=40?{icon:'raincoat',text:'Waterproof jacket with a hood — too windy for an umbrella'}:{icon:'umbrella',text:'Umbrella or waterproof jacket ({mm} expected)',vars:{mm:rain}});
  if(snow>=0.2||snowDepth>=1)wearTips.push({icon:'boot',text:'Waterproof boots with good grip'});
  else if(ice)wearTips.push({icon:'boot',text:'Shoes with grip — slippery spots likely'});
  if(uv>=3)wearTips.push({icon:'glasses',text:'Sunglasses and sunscreen (UV {uv})',vars:{uv:Math.round(uv)}});
  if(darkFrom)wearTips.push({icon:'reflector',text:'Reflector or light colours after dark'});
  const wearLevel:Level=feelsMin<=-15||feelsMax>=30||storm?'poor':feelsMin<=0||rain>=2||snow>=1?'fair':'good';

  /* ---------- Driving ---------- */
  const drive:Tip[]=[];
  if(ice)drive.push({icon:'ice',text:freezingRain?'Freezing rain — roads and pavements may glaze':'Black ice possible around 0°',level:'poor'});
  if(snow>=1)drive.push({icon:'snow',text:'Snow on the roads ({cm}) — allow extra time',vars:{cm:snow},level:'poor'});
  else if(snow>=0.2)drive.push({icon:'snow',text:'Light snow — roads may be slippery',level:'fair'});
  if(storm)drive.push({icon:'storm',text:'Thunderstorms — heavy showers and gusts',level:'poor'});
  if(maxRate>=4)drive.push({icon:'rain',text:'Heavy rain — risk of aquaplaning',level:'fair'});
  else if(rain>=0.5)drive.push({icon:'rain',text:'Wet roads — longer braking distances',level:'fair'});
  if(fog||visibility<1000)drive.push({icon:'fog',text:visibility<500?'Dense fog — visibility under 500 m':'Fog — reduced visibility',level:visibility<500?'poor':'fair'});
  if(gust>=80)drive.push({icon:'wind',text:'Severe gusts ({kmh}) — crosswinds and fallen branches',vars:{kmh:gust},level:'poor'});
  else if(gust>=55)drive.push({icon:'wind',text:'Strong gusts ({kmh}) — crosswinds on open roads',vars:{kmh:gust},level:'fair'});
  if(feelsMin<=-5||ice||snow>=0.2)drive.push({icon:'tyre',text:'Winter tyres and a scraper for the windows',level:'fair'});
  if(darkFrom)drive.push({icon:'moon',text:'Dark from {time} — watch for pedestrians',vars:{time:darkFrom.time},level:'good'});
  const driveLevel=worst(drive.map(d=>d.level??'good'));
  if(!drive.some(d=>d.level!=='good'))drive.unshift({icon:'check',text:'No weather hazards expected',level:'good'});
  const driveHeadline=driveLevel==='poor'?'Hazardous — drive with extra care':driveLevel==='fair'?'Drive with care':'Good driving conditions';

  /* ---------- Outdoor: best daylight window in the next 24 h ---------- */
  const score=(h:Hour)=>{
    const f=feelsLike(h.temp,h.wind);let s=100;
    if(precip(h)>=0.1)s-=40+precip(h)*10;
    s-=Math.max(0,h.pop-30)*0.5;
    if(f<0)s-=-f*3; if(f>26)s-=(f-26)*4;
    if((h.wind??0)>20)s-=((h.wind??0)-20)*1.5;
    if(h.code>=95)s-=80;
    return Math.max(0,s);
  };
  const daylight=hours.filter(h=>!isDark(h.time));
  let best:{from:number;to:number;avg:number}|undefined;
  for(let i=0;i<daylight.length;i++){
    const block=[daylight[i]];
    for(let k=i+1;k<daylight.length&&block.length<3;k++){if(daylight[k].time===block[block.length-1].time+3600)block.push(daylight[k]);else break;}
    if(block.length<2)continue;
    const avg=block.reduce((s,h)=>s+score(h),0)/block.length;
    if(!best||avg>best.avg+2)best={from:block[0].time,to:block[block.length-1].time+3600,avg};
  }
  const outdoorLevel:Level=!best?'poor':best.avg>=70?'good':best.avg>=45?'fair':'poor';
  const outdoorTips:Tip[]=[];
  if(best){
    const bh=daylight.filter(h=>h.time>=best!.from&&h.time<best!.to);
    const bf=Math.min(...bh.map(h=>feelsLike(h.temp,h.wind)));
    outdoorTips.push({icon:'clock',text:'Feels like {temp} then, {cond}',vars:{temp:bf,cond:weather(bh[0].code).label.toLowerCase()}});
  }
  if(snowDepth>=5&&feelsMax<3)outdoorTips.push({icon:'sled',text:'Snow cover {cm} — good for sledding and winter walks',vars:{cm:snowDepth}});
  if(outdoorLevel!=='poor')outdoorTips.push({icon:'walk',text:feelsMax>=16&&rain<0.2?'Walks, picnics and park visits':'Walks and short outings'});
  else outdoorTips.push({icon:'home',text:'Better for indoor plans: museums, cafés, pools'});
  const sunset=today&&now<today.sunset?today.sunset:forecast.days[1]?.sunset;
  if(sunset)outdoorTips.push({icon:'sunset',text:'Daylight until {time}',vars:{time:sunset}});

  /* ---------- Sport ---------- */
  const dry=rain<0.3&&snow<0.1;
  const sports:Sport[]=[];
  sports.push(feelsMin>=0&&feelsMax<=18&&dry?{id:'run',icon:'run',name:'Running',level:'good',reason:'Cool and dry — ideal for running'}
    :ice?{id:'run',icon:'run',name:'Running',level:'poor',reason:'Slippery surfaces — choose a treadmill or a gritted route'}
    :feelsMin<-15||feelsMax>28||storm?{id:'run',icon:'run',name:'Running',level:'poor',reason:feelsMax>28?'Too hot — run early or late':'Very cold — keep it short and cover up'}
    :{id:'run',icon:'run',name:'Running',level:'fair',reason:dry?'Dress in layers for the cold':'Expect rain — wear a light waterproof'});
  sports.push(ice||snow>=0.5||snowDepth>=2?{id:'bike',icon:'bike',name:'Cycling',level:'poor',reason:'Ice or snow on roads and paths'}
    :!dry||wind>=30||gust>=50?{id:'bike',icon:'bike',name:'Cycling',level:'fair',reason:!dry?'Wet roads — mudguards and lights':'Strong wind ({kmh})',vars:{kmh:Math.max(wind,gust)}}
    :feelsMin<3?{id:'bike',icon:'bike',name:'Cycling',level:'fair',reason:'Cold — wind-proof gloves and layers'}
    :{id:'bike',icon:'bike',name:'Cycling',level:'good',reason:'Dry with light wind'});
  sports.push(snowDepth>=10&&feelsMax<2?{id:'ski',icon:'ski',name:'Skiing & sledding',level:'good',reason:'{cm} of snow',vars:{cm:snowDepth}}
    :snowDepth>=3?{id:'ski',icon:'ski',name:'Skiing & sledding',level:'fair',reason:'Thin snow cover ({cm})',vars:{cm:snowDepth}}
    :{id:'ski',icon:'ski',name:'Skiing & sledding',level:'poor',reason:'Not enough snow'});
  if(sea){
    const w=Math.round(sea.water*10)/10;
    sports.push(w>=18&&feelsMax>=20?{id:'swim',icon:'swim',name:'Sea swimming',level:'good',reason:'Water {water}',vars:{water:w}}
      :w>=15?{id:'swim',icon:'swim',name:'Sea swimming',level:'fair',reason:'Cool water ({water}) — short swims',vars:{water:w}}
      :{id:'swim',icon:'swim',name:'Sea swimming',level:'poor',reason:'Water {water} — only for experienced winter swimmers',vars:{water:w}});
  }
  return {
    from:span[0].time,to:span[span.length-1].time+3600,feelsMin,feelsMax,
    wear:{level:wearLevel,headline:wearHeadline,tips:wearTips},
    driving:{level:driveLevel,headline:driveHeadline,tips:drive},
    outdoor:{level:outdoorLevel,headline:best?'Best time {from}–{to}':'No good window in daylight',vars:best?{from:best.from,to:best.to}:undefined,tips:outdoorTips,best:best?{from:best.from,to:best.to}:undefined},
    sports,
  };
}

/** The part of an official warning that advice needs: its level and recorded validity (unix seconds). */
export interface WarningWindow { level:number; onset:number; expires:number; }
/** Splits warnings by the advice period [from, to): `during` overlap it and grade it; `later` start after it and only
 *  inform. Expired ones are dropped. Each list keeps the most severe first, then the earliest. */
export function warningsInWindow<W extends WarningWindow>(list:W[],from:number,to:number){
  const order=(a:W,b:W)=>b.level-a.level||a.onset-b.onset;
  return {during:list.filter(w=>w.onset<to&&w.expires>from).sort(order),later:list.filter(w=>w.onset>=to).sort(order)};
}
const NO_HAZARDS='No weather hazards expected';
/** Official warnings that overlap the advice period cap its grades (yellow → at best fair, orange/red → poor). The
 *  driving headline says whether the warning is in force now or from when, and the forecast's unconditional
 *  "no hazards" line gives way to one that leaves room for the warning. Warnings after the period change nothing. */
export function withWarnings(advice:Advice,list:WarningWindow[],now:number):Advice{
  const {during}=warningsInWindow(list,advice.from,advice.to);
  if(!during.length)return advice;
  const top=during[0],severe=top.level>=3,inForce=top.onset<=now;
  const cap=<S extends Section>(s:S):S=>severe?{...s,level:'poor'}:s.level==='good'?{...s,level:'fair'}:s;
  const driving=cap(advice.driving);
  const raised=driving.level!==advice.driving.level||severe;
  return {...advice,
    driving:{...driving,
      ...(raised?{headline:inForce?(severe?'Official warning in force — drive with extra care':'Official warning in force — drive with care'):(severe?'Official warning from {time} — drive with extra care':'Official warning from {time} — drive with care'),vars:inForce?undefined:{time:top.onset}}:{}),
      tips:driving.tips.map(tip=>tip.text===NO_HAZARDS?{icon:'check',text:'No other hazards in the forecast',level:'good' as Level}:tip)},
    outdoor:cap(advice.outdoor)};
}
