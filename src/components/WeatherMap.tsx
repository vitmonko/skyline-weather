import {useCallback,useEffect,useMemo,useRef,useState,type ReactNode} from 'react';
import {cities,inLithuania,outlineParts,project,unproject,type Place} from '../api/places';
import {lakes,neighbours} from '../api/geo';
import {nextHours,snowWater,waterTotal,weather,type Country,type Day,type Forecast,type Hour} from '../api/forecast';
import {stationName,type ObservationSet,type Observation,type Station} from '../api/observations';
import {hourAt,type Sea} from '../api/marine';
import {amount,compass,speed,STALE_FEED,temp,clock as clockIn,date as dateIn,HOME_ZONE} from '../format';
/** This file shows Lithuanian data (map, airports): its times are always Lithuanian time. */
const clock=(unix:number,setting:'12'|'24')=>clockIn(unix,setting,HOME_ZONE);
const date=(unix:number,options:Intl.DateTimeFormatOptions)=>dateIn(unix,options,HOME_ZONE);
/** "UTC+2" / "UTC+3" for Lithuanian time at a moment: the overview names its clock beside its answer (15 Dec 07:39 review). */
export const homeOffset=(unix:number)=>new Intl.DateTimeFormat('en-GB',{timeZone:HOME_ZONE,timeZoneName:'shortOffset'}).formatToParts(unix*1000).find(p=>p.type==='timeZoneName')?.value.replace('GMT','UTC')??'';
/** A Lithuanian clock time, with the weekday when it is not the same calendar day as `now` (e.g. "Thu 23:40"). */
const stamp=(unix:number,now:number,setting:'12'|'24')=>(date(unix,{weekday:'short',day:'numeric'})===date(now,{weekday:'short',day:'numeric'})?'':capital(date(unix,{weekday:'short'}))+' ')+clock(unix,setting);
/** "10:00–12:15", or one time when every reading shares it; a day other than today is named once per day ("Wed 20:00–21:55"). */
const timeRange=(from:number,to:number,now:number,setting:'12'|'24')=>{
  if(from===to)return stamp(to,now,setting);
  const sameDay=date(from,{weekday:'short',day:'numeric'})===date(to,{weekday:'short',day:'numeric'});
  return sameDay?stamp(from,now,setting)+'–'+clock(to,setting):stamp(from,now,setting)+'–'+stamp(to,now,setting);
};

import type {Settings} from '../hooks/useSettings';
import {Icon} from './Icon';
import {airports,type Airport} from '../api/airports';
import {counties} from '../api/counties';
import {mainRoads,roadLabels} from '../api/mainroads';
import {activeWarnings as nationalWarnings,areaLabel,atDay,countyAt,countyLevels,levelName,SEA_AREA,warningFeed,warningFeedNote,warningKinds,warningsForPlace,type Warning,type WarningFeedState,type WarningSet} from '../api/warnings';
import {summarizePrecip} from '../api/mapSummary';
import {gripLabel,hazardous,nearestRoad,roadCategories,roadColor,roadLabel,roadsLatest,roadsSpan,type RoadSet} from '../api/roads';
import {loadMosaic,mosaicX,mosaicY,RADAR_BOUNDS,type RadarSet} from '../api/radar';
import {PlaneIcon} from './AirportPopup';
import {decision,fullSlot,type Activity} from '../api/plan';
import {capital,count,genitive,lang,locale,t,windFrom} from '../i18n';
import {FieldRenderer,rainStops,tempColor,tempStops,windStops,type FieldLayer,type FieldSample} from './fieldRenderer';

/** `live` is the observed (LHMT stations) layer; the others are forecast layers. */
export type Layer='live'|'radar'|'roads'|'temperature'|'precipitation'|'wind';
/** Layers of observations: their timeline ends at the latest report. */
const observedLayer=(layer:Layer)=>layer==='live'||layer==='radar'||layer==='roads';
export interface MapOptions { values:boolean; labels:boolean; animate:boolean; airports?:boolean; warnings?:boolean; roads?:boolean; }
const phoneQuery='(max-width:760px)';
// Phones start calmer: no contour labels, airports or road lines until asked for.
const phone=typeof matchMedia!=='undefined'&&matchMedia(phoneQuery).matches;
export const defaultMapOptions:MapOptions={values:true,labels:!phone,animate:true,airports:!phone,warnings:true,roads:!phone};
function usePhone(){
  const [is,setIs]=useState(()=>matchMedia(phoneQuery).matches);
  useEffect(()=>{const m=matchMedia(phoneQuery);const on=()=>setIs(m.matches);m.addEventListener('change',on);return ()=>m.removeEventListener('change',on);},[]);
  return is;
}
type Props={
  country?:Country;observations?:ObservationSet;sea?:Sea;forecast?:Forecast;settings:Settings;selected:Place;onSelect:(place:Place)=>void;onAdvice:()=>void;onAirport:(airport:Airport)=>void;warnings?:WarningSet;radar?:RadarSet;roads?:RoadSet;
  layer:Layer;onLayer:(layer:Layer)=>void;time:number|null;onTime:(time:number|null|((previous:number|null)=>number|null))=>void;now?:number;options:MapOptions;setOptions:(options:MapOptions)=>void;
  saved:boolean;toggleSave:()=>void;status:ReactNode;notice?:ReactNode;
  /** The warnings request failed and nothing is saved: the card's answer is forecast-only and says so. */
  warningsFailed?:boolean;
  /** The map is a Lithuania overview below another place's forecast: links into that forecast would point at the wrong place. */
  overview?:boolean;
  /** The activity chosen in Plan: the card's answer is scored for it and names it, so the two never disagree. */
  activity?:Activity;
};
const layers:{id:Layer;label:string;full:string;short:string;icon:string;group:'Live'|'Forecast'}[]=[
  {id:'temperature',label:'Temperature',full:'Temperature',short:'Temp.',icon:'temp',group:'Forecast'},
  {id:'precipitation',label:'Rain & snow',full:'Rain & snow',short:'Rain/snow',icon:'drop',group:'Forecast'},
  {id:'wind',label:'Wind',full:'Wind',short:'Wind',icon:'wind',group:'Forecast'},
  {id:'live',label:'Observed temperature',full:'Stations',short:'Stations',icon:'pin',group:'Live'},
  {id:'radar',label:'Precipitation radar',full:'Radar',short:'Radar',icon:'radar',group:'Live'},
  {id:'roads',label:'Road conditions',full:'Roads',short:'Roads',icon:'road',group:'Live'},
];
// The Lithuanian Baltic coast and Curonian Lagoon, as a band for marine warnings.
const seaStrip='M'+[[20.5,56.07],[21.0,56.07],[21.02,55.92],[21.03,55.75],[21.0,55.6],[20.96,55.45],[20.92,55.3],[20.6,55.3],[20.42,55.6],[20.42,56.0]].map(([lon,lat])=>project(lon,lat).map(v=>v.toFixed(1)).join(',')).join('L')+'Z';
const roadLine=(pts:[number,number][])=>'M'+pts.map(([lon,lat])=>project(lon,lat).map(v=>v.toFixed(1)).join(',')).join('L');
const majorRoadPath=mainRoads.filter(r=>r.major).map(r=>roadLine(r.pts)).join('');
const otherRoadPath=mainRoads.filter(r=>!r.major).map(r=>roadLine(r.pts)).join('');
// Shields stay clear of city markers and their labels (which sit to the right of and below the dot).
const cityPoints=cities.map(c=>project(c.lon,c.lat));
const clear=(x:number,y:number)=>cityPoints.every(([cx,cy])=>!(x>cx-16&&x<cx+72&&y>cy-14&&y<cy+30));
const roadShields=roadLabels.flatMap(l=>{const spot=l.at.map(([lon,lat])=>project(lon,lat)).find(([x,y])=>clear(x,y));return spot?[{ref:l.ref,x:spot[0],y:spot[1]}]:[];});
const countyPaths=counties.map(c=>({id:c.id,d:'M'+c.rings.map(r=>r.map(([lon,lat])=>project(lon,lat).map(v=>v.toFixed(1)).join(',')).join('L')).join('ZM')+'Z'}));
const toPath=(rings:[number,number][][])=>rings.map(ring=>'M'+ring.map(([lon,lat])=>project(lon,lat).map(v=>v.toFixed(1)).join(',')).join('L')+'Z').join('');
/** Lithuania (mainland + Curonian Spit), neighbours and lakes from Natural Earth 1:10m. */
const countryPath=toPath(outlineParts);
const neighbourPaths=Object.entries(neighbours).map(([name,rings])=>({name,d:toPath(rings)}));
const lakePath=toPath(lakes);
const MW=800,MH=600;
const outlinePoints=outlineParts.map(part=>part.map(([lon,lat])=>project(lon,lat) as [number,number]));
const km=(a:{lat:number;lon:number},b:{lat:number;lon:number})=>{const r=Math.PI/180,dLat=(b.lat-a.lat)*r,dLon=(b.lon-a.lon)*r;return 12742*Math.asin(Math.sqrt(Math.sin(dLat/2)**2+Math.cos(a.lat*r)*Math.cos(b.lat*r)*Math.sin(dLon/2)**2));};
/** "12 km NW of Kaunas" for a tapped point, or the city itself when within 4 km. */
function pointPlace(lat:number,lon:number):Place{
  const nearest=[...cities].sort((a,b)=>km(a,{lat,lon})-km(b,{lat,lon}))[0];
  const distance=km(nearest,{lat,lon});
  if(distance<4)return nearest;
  const bearing=(Math.atan2((lon-nearest.lon)*Math.cos(lat*Math.PI/180),lat-nearest.lat)*180/Math.PI+360)%360;
  const r=(v:number)=>Math.round(v*1000)/1000;
  const rel={km:Math.round(distance),bearing,of:nearest.name};
  return {id:'pt-'+r(lat)+','+r(lon),name:pointName(rel),rel,lat:r(lat),lon:r(lon),region:'Selected point'};
}

/** "12 km NW of Kaunas" / "12 km į ŠV nuo Kauno" — rebuilt when the language changes. */
export const pointName=(rel:{km:number;bearing:number;of:string})=>t('{km} km {dir} of {city}',{km:rel.km,dir:compass(rel.bearing),city:genitive(rel.of)});
/* ---------- Legends: one readable key per layer ---------- */
const tempLegend=tempStops.filter(([value])=>value!==0.5).map(([value])=>value===-0.5?0:value);
const tempGradient='linear-gradient(90deg,'+tempLegend.map((value,i)=>'rgb('+tempColor(value).map(Math.round).join(',')+') '+(i/(tempLegend.length-1)*100).toFixed(1)+'%').join(',')+')';
function tickPosition(value:number){const i=tempLegend.findIndex(stop=>value<=stop);if(i<=0)return 0;return (i-1+(value-tempLegend[i-1])/(tempLegend[i]-tempLegend[i-1]))/(tempLegend.length-1)*100;}
const rainGradient='linear-gradient(90deg,'+rainStops.map(([,c],i)=>'rgb('+c.join(',')+') '+(i/(rainStops.length-1)*100).toFixed(1)+'%').join(',')+')';
const windMax=windStops[windStops.length-1][0];
const windGradient='linear-gradient(90deg,'+windStops.map(([v,c])=>'rgb('+c.join(',')+') '+(v/windMax*100).toFixed(1)+'%').join(',')+')';
const radarRain='linear-gradient(90deg,#88ddee,#00a3e0 25%,#005588 45%,#ffee00 55%,#ff8100 68%,#c10000 82%,#ff77ff)';
const radarSnow='linear-gradient(90deg,#bfffff,#7fbfff 45%,#2f6fff 75%,#0000ff)';
function Legend({layer,settings,roadsAt,roadsFrom,roadsStale,points,now}:{layer:Layer;settings:Settings;roadsAt?:number;roadsFrom?:number;roadsStale?:boolean;points:number;now:number}){
  const smooth=<span className="key-note">{t(layer==='live'?'Smoothed between {n} stations':'Smoothed between {n} forecast points',{n:points})}</span>;
  if(layer==='radar')return <div className="map-key radar-key"><span className="key-title">{t('Radar: rain')}</span><span className="key-scale" style={{background:radarRain}}/>
    <div className="key-ticks"><span style={{left:0,translate:'0'}}>{t('light')}</span><span style={{left:'50%'}}>{t('heavy')}</span><span style={{left:'100%',translate:'-100%'}}>{t('extreme')}</span></div>
    <span className="key-title key-sub">{t('Snow|radar')}</span><span className="key-scale thin" style={{background:radarSnow}}/>
    <span className="key-line"><a href="https://www.rainviewer.com/" target="_blank" rel="noreferrer">{t('Radar data by RainViewer')}</a></span></div>;
  if(layer==='roads')return <div className="map-key road-key"><span className="key-title">{t('Road surface')}</span>
    <ul>{roadCategories.filter(c=>c.id!=='unknown').map(c=><li key={c.id}><i className={hazardous(c.id)?'diamond':''} style={{background:c.color}}/>{t(c.label)}</li>)}</ul>
    <span className="key-line">{t('Road weather stations · eismoinfo.lt')}{roadsAt&&<> · <span className={roadsStale?'key-stale':''}>{roadsStale?t('data from {time}, may be out of date',{time:timeRange(roadsFrom??roadsAt,roadsAt,now,settings.clock)}):timeRange(roadsFrom??roadsAt,roadsAt,now,settings.clock)}</span></>}</span></div>;
  if(layer==='precipitation')return <div className="map-key"><span className="key-title">{t('Rain in the hour, mm')}</span><span className="key-scale" style={{background:rainGradient}}/>
    <div className="key-ticks">{[[0.1,0],[1,40],[5,80]].map(([value,left])=><span key={value} style={{left:left+'%',translate:left?undefined:'0'}}>{amount(value,'')}</span>)}</div>
    <span className="key-line"><i className="snow"/> {t('Snow in the hour, cm')}</span>{smooth}</div>;
  if(layer==='wind')return <div className="map-key"><span className="key-title">{t('Wind speed')}, {settings.wind}</span><span className="key-scale" style={{background:windGradient}}/>
    <div className="key-ticks">{[0,15,30,50].map(v=><span key={v} style={{left:v/windMax*100+'%',translate:v?undefined:'0'}}>{speed(v,settings.wind).split(' ')[0]}</span>)}</div>
    <span className="key-line"><i className="flow"/> {t('Lines follow the wind')}</span>{smooth}</div>;
  return <div className="map-key"><span className="key-title">{t(layer==='live'?'Observed air temperature':'Air temperature')}, {settings.temperature==='F'?'°F':'°C'}</span><span className="key-scale" style={{background:tempGradient}}/>
    <div className="key-ticks">{[-15,0,10,20].map(value=><span key={value} style={{left:tickPosition(value)+'%'}}>{temp(value,settings.temperature)}</span>)}</div>
    <span className="key-line">{layer==='live'?<><i className="station"/> {t('LHMT station')}</>:<><i className="freeze"/> {t('{z} line',{z:settings.temperature==='F'?'32°F':'0°C'})}</>}</span>{smooth}</div>;
}

/* ---------- Canvas field ---------- */
function usePrefersMotion(){
  const [motion,setMotion]=useState(()=>!matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(()=>{const media=matchMedia('(prefers-reduced-motion: reduce)');const on=()=>setMotion(!media.matches);media.addEventListener('change',on);return ()=>media.removeEventListener('change',on);},[]);
  return motion;
}
function FieldCanvas({samples,layer,motion,labels,format,windFormat,avoid}:{samples:FieldSample[];layer:FieldLayer;motion:boolean;labels:boolean;format:(c:number)=>string;windFormat:(k:number)=>string;avoid:[number,number][]}){
  const canvas=useRef<HTMLCanvasElement>(null);
  const renderer=useRef<FieldRenderer|null>(null);
  useEffect(()=>{
    const element=canvas.current!;
    const instance=new FieldRenderer(element,outlinePoints);
    renderer.current=instance;
    const resize=new ResizeObserver(([entry])=>instance.resize(entry.contentRect.width,entry.contentRect.height,Math.min(2,devicePixelRatio||1)));
    resize.observe(element);
    // Pause animation when the map is off screen or the tab is hidden.
    let onScreen=true;
    const update=()=>instance.setVisible(onScreen&&document.visibilityState==='visible');
    const seen=new IntersectionObserver(([entry])=>{onScreen=entry.isIntersecting;update();});
    seen.observe(element);
    document.addEventListener('visibilitychange',update);
    return ()=>{resize.disconnect();seen.disconnect();document.removeEventListener('visibilitychange',update);instance.destroy();renderer.current=null;};
  },[]);
  const previous=useRef({layer,ids:''});
  useEffect(()=>{
    const instance=renderer.current;if(!instance)return;
    Object.assign(instance,{motion,labels,format,windFormat,avoid});
    const ids=samples.map(s=>s.id).join();
    instance.set(samples,layer,previous.current.layer===layer&&previous.current.ids===ids);
    previous.current={layer,ids};
  },[samples,layer,motion,labels,format,windFormat,avoid]);
  return <canvas ref={canvas} className="field-canvas" aria-hidden="true"/>;
}

/* ---------- Radar image, reprojected from Web Mercator tiles onto the map's projection ---------- */
const [RX0,RY0]=project(RADAR_BOUNDS.west,RADAR_BOUNDS.north),[RX1,RY1]=project(RADAR_BOUNDS.east,RADAR_BOUNDS.south);
function RadarCanvas({set,time}:{set:RadarSet;time?:number}){
  const canvas=useRef<HTMLCanvasElement>(null);
  const [error,setError]=useState(false);
  const frame=set.frames.find(f=>f.time===time)??set.frames[set.frames.length-1];
  useEffect(()=>{
    let alive=true;const element=canvas.current!;
    const draw=(mosaic:HTMLCanvasElement)=>{
      if(!alive)return;
      const dpr=Math.min(2,devicePixelRatio||1),w=Math.max(1,Math.round(element.clientWidth*dpr)),h=Math.max(1,Math.round(element.clientHeight*dpr));
      if(element.width!==w||element.height!==h){element.width=w;element.height=h;}
      const g=element.getContext('2d')!;g.clearRect(0,0,w,h);g.imageSmoothingEnabled=true;
      const sx0=mosaicX(RADAR_BOUNDS.west),sw=mosaicX(RADAR_BOUNDS.east)-sx0;
      // Longitude is linear in both projections; latitude is not, so copy one row at a time.
      for(let j=0;j<h;j+=1){
        const {lat}=unproject(RX0,RY0+(j+.5)/h*(RY1-RY0));
        g.drawImage(mosaic,sx0,mosaicY(lat),sw,1,0,j,w,1);
      }
    };
    let shown:HTMLCanvasElement|undefined;
    loadMosaic(set,frame).then(m=>{shown=m;setError(false);draw(m);}).catch(()=>setError(true));
    const resize=new ResizeObserver(()=>{if(shown)draw(shown);});resize.observe(element);
    return ()=>{alive=false;resize.disconnect();};
  },[set,frame]);
  // Fetch the rest of the hour one frame at a time, so playback is smooth without bursting requests.
  useEffect(()=>{
    let cancelled=false;
    (async()=>{for(const f of [...set.frames].reverse()){if(cancelled)return;await loadMosaic(set,f).catch(()=>undefined);await new Promise(r=>setTimeout(r,700));}})();
    return ()=>{cancelled=true;};
  },[set]);
  return <canvas ref={canvas} className={'radar-canvas'+(error?' failed':'')} aria-hidden="true" style={{left:RX0/MW*100+'%',top:RY0/MH*100+'%',width:(RX1-RX0)/MW*100+'%',height:(RY1-RY0)/MH*100+'%'}}/>;
}

/* ---------- Readings and summaries ---------- */
interface Reading { id:string; name:string; x:number; y:number; temp:number|null; rain:number; snow:number; wind:number|null; dir:number|null;
  /** False when the forecast left out this hour's precipitation: rain and snow are then placeholders, never "Dry". */
  precipKnown:boolean; }
const fromHour=(id:string,name:string,place:{lat:number;lon:number},h:Hour):Reading=>{const [x,y]=project(place.lon,place.lat);return {id,name,x,y,temp:h.temp,rain:h.rain,snow:h.snow,wind:h.wind??null,dir:h.windDir??null,precipKnown:!h.unknown};};
const fromObs=(s:Station,o:Observation):Reading=>{const [x,y]=project(s.lon,s.lat);return {id:s.code,name:stationName(s),x,y,temp:o.temp,rain:o.precip??0,snow:0,wind:o.wind!==null?o.wind*3.6:null,dir:o.dir,precipKnown:o.precip!==null&&o.precip!==undefined};};
function readingText(r:Reading|undefined,layer:Layer,settings:Settings){
  if(!r)return '';
  if(layer==='precipitation')return !r.precipKnown?t('No data'):[r.rain>=0.1?amount(r.rain,'mm'):null,r.snow>=0.1?amount(r.snow,'cm'):null].filter(Boolean).join(' / ')||t('Dry');
  if(layer==='wind')return r.wind!==null?speed(r.wind,settings.wind)+(r.dir!==null?' '+compass(r.dir):''):'';
  return r.temp!==null?temp(r.temp,settings.temperature):'';
}
function summarize(readings:Reading[],layer:Layer,settings:Settings){
  if(layer==='precipitation')return summarizePrecip(readings);
  const valid=readings.filter(r=>layer==='wind'?r.wind!==null:r.temp!==null);
  if(!valid.length)return '';
  if(layer==='temperature'||layer==='live'){
    const sorted=[...valid].sort((a,b)=>b.temp!-a.temp!);
    const vars={n:valid.length,a:sorted[0].name,b:temp(sorted[0].temp!,settings.temperature),c:sorted[sorted.length-1].name,d:temp(sorted[sorted.length-1].temp!,settings.temperature)};
    return t(layer==='live'?'Observed at {n} stations: warmest {a} at {b}, coldest {c} at {d}.':'Warmest in {a} at {b}, coldest in {c} at {d}.',vars);
  }
  if(layer==='wind'){
    const sorted=[...valid].sort((a,b)=>b.wind!-a.wind!);
    const top=sorted[0],low=sorted[sorted.length-1];
    return t('Strongest in {a}: {v} {from}; lightest in {b} ({w}).',{a:top.name,v:speed(top.wind!,settings.wind),from:top.dir!==null?windFrom(top.dir):'',b:low.name,w:speed(low.wind!,settings.wind)});
  }
  return '';
}


/* ---------- Swipeable timeline (Flowx-style), slider semantics for keyboard and screen readers ---------- */
/** Precipitation as liquid water, mm: rain and snow (converted from cm) are kept apart and stacked. */
interface TimelineCell { time:number; temp?:number; rain?:number; snowWater?:number; }
/** The whole range at a glance: a temperature curve, precipitation bars and night shading across the full width.
 *  Drag, click or use the arrow keys to pick a time; the map follows. */
function Timeline({cells,index,onIndex,playing,setPlaying,settings,mode,days}:{cells:TimelineCell[];index:number;onIndex:(i:number)=>void;playing:boolean;setPlaying:(p:boolean)=>void;settings:Settings;mode:'Observed'|'Forecast';days?:Day[]}){
  const nowIndex=mode==='Observed'?cells.length-1:0;
  const strip=useRef<HTMLDivElement>(null);
  const pressed=useRef(false);
  const count=cells.length;
  const go=(i:number)=>{const j=Math.max(0,Math.min(count-1,i));setPlaying(false);if(j!==index)onIndex(j);};
  const pick=(clientX:number)=>{const r=strip.current?.getBoundingClientRect();if(r&&r.width)go(Math.floor((clientX-r.left)/r.width*count));};
  function key(event:React.KeyboardEvent){
    const step={ArrowRight:1,ArrowLeft:-1,PageUp:6,PageDown:-6,ArrowUp:1,ArrowDown:-1}[event.key];
    if(step!==undefined){event.preventDefault();go(index+step);}
    else if(event.key==='Home'){event.preventDefault();go(0);}
    else if(event.key==='End'){event.preventDefault();go(count-1);}
    else if(event.key===' '||event.key==='k'){event.preventDefault();setPlaying(!playing);}
  }
  const time=cells[index]?.time;
  const first=cells[0]?.time;
  // Geometry depends only on the cells, so moving the selection re-renders cheaply.
  const geo=useMemo(()=>{
    const n=Math.max(1,cells.length),x=(i:number)=>(i+.5)/n*1000;
    const temps=cells.map(c=>c.temp).filter((v):v is number=>v!==undefined);
    const lo=Math.min(...temps),hi=Math.max(...temps),span=(hi-lo)||1;
    const y=(v:number)=>50-(v-lo)/span*30;
    const pts=cells.map((c,i)=>c.temp!==undefined?[x(i),y(c.temp)]:null);
    const line=pts.filter((p):p is number[]=>p!==null).map((p,i)=>(i?'L':'M')+p[0].toFixed(1)+' '+p[1].toFixed(1)).join('');
    const dayKey=(u:number)=>date(u,{day:'numeric',month:'numeric'});const byDay=new Map((days??[]).map(d=>[dayKey(d.time),d]));const sun=(u:number)=>byDay.get(dayKey(u));
    const night=cells.map(c=>{const d=sun(c.time);return d?c.time+1800<d.sunrise||c.time+1800>d.sunset:false;});
    const runs:[number,number][]=[];night.forEach((v,i)=>{if(!v)return;const last=runs[runs.length-1];if(last&&last[1]===i)last[1]=i+1;else runs.push([i,i+1]);});
    const hourly=n>12;
    const labels=cells.map((c,i)=>{
      const h=+clock(c.time,'24').slice(0,2),m=c.time%3600;
      const dayBreak=i>0&&date(c.time,{day:'numeric'})!==date(cells[i-1].time,{day:'numeric'});
      return {left:(i+.5)/n*100,edge:i/n*100,dayBreak,day:dayBreak?capital(date(c.time,{weekday:'short'})):'',
        hour:hourly?(m?'':String(h).padStart(2,'0')):clock(c.time,settings.clock),
        tier:!hourly||h%6===0?6:h%3===0?3:0,
        temp:c.temp!==undefined?temp(c.temp,settings.temperature):'',tempTier:!hourly?6:h%6===0?6:h%3===0?3:0,
        ty:c.temp!==undefined?y(c.temp):0,
        ...(()=>{const rn=c.rain??0,sn=c.snowWater??0,tot=rn+sn;const h=tot>=0.05?Math.min(24,3+tot*6):0;return {rainH:tot?h*rn/tot:0,snowH:tot?h*sn/tot:0};})()};
    });
    return {x,line,runs,n,labels};
  },[cells,days,settings.temperature,settings.clock]);
  const valueText=time?t(mode)+' '+date(time,{weekday:'long'})+' '+clock(time,settings.clock):t('Unavailable');
  const sel=geo.labels[index];
  // Nothing to pick: a status in the slider's place, so keyboard users meet no control that cannot move.
  if(!count)return <div className="timeline empty"><p className="tl-empty" role="status">{t(mode==='Observed'?'Observation timeline unavailable':'Forecast timeline unavailable')}</p></div>;
  return <div className="timeline">
    <button className="play icon-button" aria-label={playing?t('Pause'):t('Play through time')} disabled={count<2} onClick={()=>setPlaying(!playing)}><Icon name={playing?'pause':'play'} size={18}/></button>
    <div className="tl-readout" aria-hidden="true">
      <span className={'tl-mode '+mode.toLowerCase()}>{t(mode)}</span>
      <strong>{time?clock(time,settings.clock):'—'}</strong>
      <span>{time?(first&&date(time,{day:'numeric'})===date(first,{day:'numeric'})&&mode==='Forecast'?t('Today'):capital(date(time,{weekday:'short',day:'numeric',month:'short'}))):''}</span>
      {mode==='Forecast'&&geo.labels.some(l=>l.rainH+l.snowH>0)&&<span className="tl-key"><i className="rain"/>{t('Rain')} <i className="snow"/>{t('Snow, as water')}</span>}
    </div>
    <span className="tl-now-slot">{index!==nowIndex&&cells.length>1&&<button className="tl-now" onClick={()=>go(nowIndex)}>{t(mode==='Observed'?'Latest':'Now')}</button>}</span>
    <div className="tl-window">
      <div ref={strip} className={'tl-strip'+(count<=12?' few':'')} role="slider" tabIndex={0} aria-label={mode==='Observed'?t('Observation time'):t('Forecast time')}
        aria-valuemin={0} aria-valuemax={Math.max(0,count-1)} aria-valuenow={index} aria-valuetext={valueText} aria-keyshortcuts="ArrowLeft ArrowRight Home End Space"
        onKeyDown={key}
        onPointerDown={event=>{if(event.button>0)return;pressed.current=true;event.currentTarget.setPointerCapture(event.pointerId);pick(event.clientX);}}
        onPointerMove={event=>{if(pressed.current)pick(event.clientX);}}
        onPointerUp={()=>{pressed.current=false;}} onPointerCancel={()=>{pressed.current=false;}}>
        <svg className="tl-chart" viewBox="0 0 1000 80" preserveAspectRatio="none" aria-hidden="true">
          {geo.runs.map(([a,b])=><rect key={a} className="tl-night" x={a/geo.n*1000} width={(b-a)/geo.n*1000} y="0" height="80"/>)}
          {geo.labels.map((l,i)=>l.dayBreak&&<line key={'d'+i} className="tl-daybreak" x1={l.edge*10} x2={l.edge*10} y1="0" y2="80"/>)}
          {geo.labels.map((l,i)=>l.rainH+l.snowH>0&&<g key={'p'+i}>{l.rainH>0&&<rect className="tl-bar" x={geo.x(i)-Math.min(9,380/geo.n)} width={Math.min(18,760/geo.n)} y={78-l.rainH} height={l.rainH}/>}{l.snowH>0&&<rect className="tl-bar snow" x={geo.x(i)-Math.min(9,380/geo.n)} width={Math.min(18,760/geo.n)} y={78-l.rainH-l.snowH} height={l.snowH}/>}</g>)}
          {geo.line&&<path className="tl-line" d={geo.line}/>}
        </svg>
        {geo.labels.map((l,i)=>l.temp&&l.tempTier>0&&<span key={'t'+i} aria-hidden="true" className={'tl-t tier-'+l.tempTier} style={{left:l.left+'%',top:l.ty/80*100+'%'}}>{l.temp}</span>)}
        {sel&&<><i className="tl-sel" aria-hidden="true" style={{left:sel.left+'%'}}/>{sel.temp&&<i className="tl-knob" aria-hidden="true" style={{left:sel.left+'%',top:sel.ty/80*100+'%'}}/>}</>}
      </div>
      <div className="tl-hours" aria-hidden="true">{geo.labels.map((l,i)=>l.day?<span key={i} className="tl-wd tier-6" style={{left:l.left+'%'}}>{l.day}</span>:l.hour&&l.tier>0&&<span key={i} className={'tier-'+l.tier+(i===index?' on':'')} style={{left:l.left+'%'}}>{l.hour}</span>)}</div>
    </div>
  </div>;
}

/** Which activity the card's answer is scored for, named before it: "Walking: best time out 13:00–15:00". */
export const activityLabel:Record<Activity,string>={walk:'Walking|plan',run:'Running|plan',bike:'Cycling|plan',drive:'Driving|plan'};

/** The map card's one-line answer, e.g. "Rain likely from 18:00 · Walking: best time out 13:00–15:00". The time is scored
 *  for the activity chosen in Plan and names it, so a saved Drive choice is never shown a walking time unlabelled. */
/** `tz` is the clock the line is read in: Lithuanian time on the map card (the default, as for the rest of the map), the
 *  place's own zone in Today's line abroad, so it agrees with Plan and the hourly table beside it (Paris: "until 12:00",
 *  never Vilnius' 13:00). */
export function decisionText(forecast:Forecast,now:number,settings:Settings,warnings:Warning[]=[],activity:Activity='walk',tz:string=HOME_ZONE){
  const d=decision(forecast,now,warnings,activity);if(!d)return null;
  const at=(u:number)=>clockIn(u,settings.clock,tz);
  const dayOf=(u:number)=>dateIn(u,{weekday:'short',day:'numeric'},tz);
  // Every window names its day, "today" included, so the card's 07:00–09:00 today never reads as Plan's 07:00–09:00
  // tomorrow (15 Dec 13:37 review). Within 24 hours the only other day is tomorrow.
  const day=(u:number)=>(dateIn(u,{day:'numeric'},tz)===dateIn(now,{day:'numeric'},tz)?t('today'):t('tomorrow'))+' ';
  const stamp=(u:number)=>(dayOf(u)===dayOf(now)?'':capital(dateIn(u,{weekday:'short'},tz))+' ')+at(u);
  const lead=t(d.sky.key,d.sky.vars?.time!==undefined?{time:at(d.sky.vars.time as number)}:undefined)+' · '+t(activityLabel[activity])+': ';
  // An official warning over the next 24 hours caps the answer (as in Recommendations) and is named after it.
  const w=d.warning,level=w&&t(levelName[w.level]).toLocaleLowerCase(locale());
  const official=w?' · '+(w.onset<=now?t('{level} warning in force until {time}',{level:level!,time:atDay(w.expires,now,settings.clock,tz)}):t('{level} warning from {time}',{level:level!,time:atDay(w.onset,now,settings.clock,tz)})):'';
  if(d.fromNow)return lead+t('good to go now, until {time}',{time:at(d.fromNow.to)})+official;
  // Every window is blocked, but Plan offers the time before the warning: preview the same slot, named after the warning
  // that ends it. A later, more severe warning is still named after it; the one that ends the slot is not repeated.
  const slot=d.blocked?d.beforeWarning:undefined;
  if(slot){
    const name=t('{level} warning',{level:t(levelName[slot.level])}).toLocaleLowerCase(locale());
    const span=slot.from<=now?t('now until {time}',{time:at(slot.to)}):day(slot.from)+at(slot.from)+'–'+at(slot.to);
    const text=fullSlot(slot)
      ?t('time out {when} ({duration}), before the {warning} starts',{when:span,duration:t('{h} h {m} min',{h:Math.floor(slot.minutes/60),m:String(slot.minutes%60).padStart(2,'0')}),warning:name})
      :t('short slot {when}, before the {warning} starts',{when:span,warning:name});
    const same=w&&w.onset===slot.to&&w.level===slot.level;
    return lead+text+(same?'':official);
  }
  // Blocked for 24 hours, but Plan's 36 hours hold a window after the warning: name it, dated the same way as the warning
  // named after it ("Fri 09:00–11:00 · orange warning in force until Fri 09:00"), so the two times read together. It is
  // Plan's best window, which can start later than the first one allowed, so it is called the best, never the first.
  if(d.after)return lead+t('best window outside the warning {when}',{when:stamp(d.after.from)+'–'+at(d.after.to)})+official;
  // The card looks 24 hours ahead and Plan 36, so the card's own window and its "no window" say how far they looked.
  return (d.best?lead+t('best time out {when} (next {n} h)',{when:day(d.best.from)+at(d.best.from)+'–'+at(d.best.to),n:d.horizon}):lead+(d.blocked?t('no two-hour window outside the warning'):t('no good two-hour window in the next {n} h',{n:d.horizon})))+official;
}

/* ---------- Compact place card (Windy-style) ---------- */
function PlaceCard({activity,place,forecast,layer,time,live,road,settings,saved,toggleSave,onAdvice,now,covered,overview,onOpen,warnings,feedNote,feedPending}:{activity:Activity;warnings:Warning[];feedNote?:string|null;feedPending?:boolean;covered:boolean;overview?:boolean;onOpen:()=>void;place:Place;forecast?:Forecast;layer:Layer;time?:number;live?:{station:Station;obs:Observation;distance:number};road?:ReturnType<typeof nearestRoad>;settings:Settings;saved:boolean;toggleSave:()=>void;onAdvice:()=>void;now:number}){
  const line=forecast?decisionText(forecast,now,settings,warnings,activity):null;
  const hour=forecast&&time?forecast.hours.find(h=>h.time===time):undefined;
  const day=forecast&&time?forecast.days.find(d=>date(d.time,{day:'numeric',month:'numeric'})===date(time,{day:'numeric',month:'numeric'})):undefined;
  const condition=hour?weather(hour.code):undefined;
  const series=forecast?nextHours(forecast,24,time):[];
  const lo=Math.min(...series.map(h=>h.temp)),hi=Math.max(...series.map(h=>h.temp));
  const pts=series.map((h,i)=>[i*(220/Math.max(1,series.length-1)),36-(h.temp-lo)/((hi-lo)||1)*28]);
  let big='—',caption='';
  if(!covered&&observedLayer(layer)){big='—';caption=t('Live data covers Lithuania only');}
  else if(layer==='live'){big=live?.obs.temp!=null?temp(live.obs.temp,settings.temperature):'—';caption=live?t('Observed at {s} · {n} km',{s:stationName(live.station),n:Math.round(live.distance)}):t('No station data');}
  else if(layer==='roads'){const r=road?.station;big=r?.surface!=null?temp(r.surface,settings.temperature):'—';caption=r?t('{cond} · {name}, {n} km',{cond:t(roadLabel(r.cat)),name:r.name,n:Math.round(road!.distance)})+(r.friction!=null?' · '+t(gripLabel(r.friction)):''):t('No road station within 35 km');}
  else if(layer==='radar'){big=t('Radar');caption=time?t('Precipitation observed at {time}',{time:clock(time,settings.clock)}):t('Radar unavailable');}
  else if(hour){
    if(layer==='precipitation'&&hour.unknown){big='—';caption=t('Precipitation unavailable for this hour');}
    else if(layer==='precipitation'){big=hour.rain<0.1&&hour.snow<0.1?t('Dry'):[hour.rain>=0.1?amount(hour.rain,'mm'):'',hour.snow>=0.1?amount(hour.snow,'cm'):''].filter(Boolean).join(' · ');caption=t('{p} chance of precipitation',{p:hour.pop+'%'});}
    else if(layer==='wind'){big=hour.wind!==undefined?speed(hour.wind,settings.wind):'—';caption=(hour.windDir!==undefined?capital(t('From {dir}',{dir:compass(hour.windDir),from:windFrom(hour.windDir)})):'')+(hour.gust!==undefined?' · '+t('gusts {v}',{v:speed(hour.gust,settings.wind)}):'');}
    else {big=temp(hour.temp,settings.temperature);caption=condition?.label??'';}
  }
  return <aside className="place-card" aria-label={t('Forecast: {name}',{name:place.name})}>
    <div className="pc-head">
      <div><h2>{place.name}</h2><p>{place.tz?place.region??place.country:t(place.region??'Lithuania')} · {time?capital(date(time,{weekday:'short'}))+' '+clock(time,settings.clock):'—'}{overview&&<> · {t('Lithuanian time')}{'\u00a0('+homeOffset(time??now)+')'}</>}</p></div>
      <button className="icon-button favorite" aria-label={saved?t('Remove saved location'):t('Save location')} aria-pressed={saved} onClick={toggleSave}><Icon name="star" size={17} filled={saved}/></button>
    </div>
    <div className="pc-main">
      {layer==='temperature'&&condition?<Icon name={condition.kind==='clear'&&day&&time&&(time<day.sunrise||time>day.sunset)?'moon':condition.kind} size={34}/>:layer==='roads'&&road?<span className="pc-road" style={{background:roadColor(road.station.cat)}}><Icon name="road" size={22}/></span>:<Icon name={layer==='precipitation'?'drop':layer==='wind'?'wind':layer==='radar'?'radar':'pin'} size={30}/>}
      <div><strong>{big}</strong><span>{caption}</span>{layer==='roads'&&road&&<small className="pc-sub">{t('Road surface temperature')} · {now-road.station.t>STALE_FEED?<span className="key-stale">{t('observed {time}, out of date',{time:clock(road.station.t,settings.clock)})}</span>:clock(road.station.t,settings.clock)}</small>}</div>
    </div>
    {line&&(overview?<p className="pc-decision">{line}{feedNote&&<small className={'pc-feed'+(feedPending?'':' key-stale')}>{feedNote}</small>}</p>:<a className="pc-decision" href="#plan">{line}{feedNote&&<small className={'pc-feed'+(feedPending?'':' key-stale')}>{feedNote}</small>}<small className="pc-go">{t('Open the 36-hour Plan')}<span aria-hidden="true"> →</span></small></a>)}
    {series.length>1&&<svg className="pc-spark" viewBox="0 0 220 52" role="img" aria-label={t('Next 24 hours: {a} to {b}',{a:temp(lo,settings.temperature),b:temp(hi,settings.temperature)})}>
      {series.map((h,i)=>{const w=waterTotal(h);if(w<0.05)return null;const ht=Math.min(12,2+w*4);return <rect key={h.time} x={pts[i][0]-2.5} y={52-ht} width="5" height={ht} rx="1.5" className={'pc-precip'+(snowWater(h.snow)>h.rain?' snow':'')}/>;})}
      <path d={'M'+pts.map(p=>p.join(',')).join(' L')} className="pc-line"/>
      <circle cx={pts[0][0]} cy={pts[0][1]} r="3" className="pc-dot"/>
    </svg>}
    <div className="pc-foot">
      {day&&<span>{t('High {a} · Low {b}',{a:temp(day.max,settings.temperature),b:temp(day.min,settings.temperature)})}</span>}
      {overview?<button className="text-button pc-open" onClick={onOpen}>{t('Open forecast: {name}',{name:place.name})}</button>:<>
      <button className="pc-advice" onClick={onAdvice}><Icon name="spark" size={15}/>{t('Recommendations')}</button>
      <a href="#forecast" className="text-button">{t('Full forecast')}</a></>}
    </div>
  </aside>;
}

/* ---------- Map options (secondary control) ---------- */
function OptionsMenu({options,setOptions,systemReduced}:{options:MapOptions;setOptions:(o:MapOptions)=>void;systemReduced:boolean}){
  const [open,setOpen]=useState(false);
  const root=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    if(!open)return;
    const close=(event:Event)=>{if(event instanceof KeyboardEvent?event.key==='Escape':!root.current?.contains(event.target as Node))setOpen(false);};
    document.addEventListener('pointerdown',close);document.addEventListener('keydown',close);
    return ()=>{document.removeEventListener('pointerdown',close);document.removeEventListener('keydown',close);};
  },[open]);
  const row=(key:keyof MapOptions,label:string,note?:string,disabled=false)=><label className="option-row"><input type="checkbox" checked={options[key]!==false&&!disabled} disabled={disabled} onChange={event=>setOptions({...options,[key]:event.target.checked})}/><span>{t(label)}{note&&<small>{t(note)}</small>}</span></label>;
  return <div className="options" ref={root}>
    <button className="map-options-button" aria-label={t('Map options')} aria-expanded={open} onClick={()=>setOpen(!open)}><Icon name="layers" size={17}/><span>{t('Map')}</span></button>
    {open&&<div className="options-panel" role="group" aria-label={t('Map options')}>
      {row('values','Values on the map','City readings beside each marker')}
      {row('labels','Contour labels','Values on isotherms and wind lines')}
      {row('roads','Main roads','A roads (motorways and main national roads)')}
      {row('warnings','Warning areas','Counties and sea areas under a weather warning')}
      {row('airports','Airports','Flights and airport weather')}
      {row('animate','Animation','Moving rain, snow and wind; smooth hour changes',systemReduced)}
      {systemReduced&&<p className="option-note">{t('Animation is off because your device asks for reduced motion.')}</p>}
    </div>}
  </div>;
}

/* ---------- Road conditions summary ---------- */
function RoadSummary({set,settings,now}:{set:RoadSet;settings:Settings;now:number}){
  const counts=roadCategories.map(c=>({...c,n:set.stations.filter(s=>s.cat===c.id).length})).filter(c=>c.n>0);
  // Stations report at different times: date the counts with the range of readings, not just the newest one.
  const span=roadsSpan(set,STALE_FEED,now);
  // "Icy now" only from readings recent enough to vouch for now; older ice is listed with each station's own time.
  const icy=[...set.stations].filter(s=>s.cat==='ice').sort((a,b)=>(a.friction??1)-(b.friction??1));
  const fresh=icy.filter(s=>now-s.t<=STALE_FEED),old=icy.filter(s=>now-s.t>STALE_FEED).sort((a,b)=>b.t-a.t);
  const names=(list:typeof icy,timed=false)=>list.slice(0,4).map(s=>s.name+' ('+[s.surface!=null?temp(s.surface,settings.temperature):'',timed?stamp(s.t,now,settings.clock):''].filter(Boolean).join(', ')+')').map(x=>x.replace(' ()','')).join(', ')+(list.length>4?' '+t('and {n} more',{n:list.length-4}):'');
  return <div className="map-summary road-summary">
    <p><strong>{t('Roads')}</strong> {count(span.count,['station','stations'],['stotelė','stotelės','stotelių'])} · <span className={now-span.to>STALE_FEED?'key-stale':''}>{t('observations {range}',{range:timeRange(span.from,span.to,now,settings.clock)})}</span>{span.stale>0&&<> · <span className="key-stale">{span.stale===span.count?t('all readings older than 3 h'):t('older than 3 h: {n} of {total}',{n:span.stale,total:span.count})}</span></>}</p>
    <p className="road-counts">{counts.map(c=>t('{label}: {n}',{label:t(c.label),n:c.n})).join(' · ')}</p>
    {fresh.length>0&&<p className="road-worst">{t('Icy now')}: {names(fresh)}</p>}
    {old.length>0&&<p className="road-worst stale">{t('Earlier ice reports, latest conditions unconfirmed')}: {names(old,true)}. <a href="https://eismoinfo.lt/" target="_blank" rel="noreferrer">eismoinfo.lt</a></p>}
  </div>;
}

/* ---------- National warnings list ---------- */
/** How the badge and list describe the feed: '' when current, else the short words shown beside the warnings. Pending and
 *  unavailable never reach here (the badge needs a copy to count), so only stale and unrefreshed copies are flagged. */
export function warningAge(state:WarningFeedState){
  return state==='stale'?t('may be out of date'):state==='unrefreshed'?t('couldn’t refresh'):'';
}
/** The badge's accessible name: the count, then the feed's state when the copy is old or could not be refreshed. */
export function warningBadgeLabel(count:number,note:string|null){
  const base=count===1?t('1 weather warning in Lithuania, in force or in the next 24 hours. Show affected areas'):t('{n} weather warnings in Lithuania, in force or in the next 24 hours. Show affected areas',{n:count});
  return note?base+'. '+note:base;
}
/** The warnings the map badge counts, with their areas, validity and source, in Lithuanian time. When every warning in it
 *  ends while it is open, it says so (a polite status) instead of vanishing under the reader's focus. */
export function WarningList({list,set,feed,settings,now,close,headingRef}:{list:Warning[];set:WarningSet;feed:WarningFeedState;settings:Settings;now:number;close:()=>void;headingRef?:React.RefObject<HTMLHeadingElement|null>}){
  const day=(unix:number)=>date(unix,{weekday:'short',day:'numeric'});
  const at=(unix:number)=>(day(unix)===day(now)?'':capital(date(unix,{weekday:'short'}))+' ')+clock(unix,settings.clock);
  const stale=feed==='stale';
  const failed=set.fallback||feed==='unrefreshed';
  return <div className="warn-list" id="warn-list" role="region" aria-labelledby="warn-list-title" onKeyDown={event=>{if(event.key==='Escape'){event.stopPropagation();close();}}}>
    <div className="warn-list-head">
      <h3 id="warn-list-title" tabIndex={-1} ref={headingRef}>{t('Weather warnings in Lithuania')}</h3>
      <button type="button" className="warn-list-close" aria-label={t('Close the warnings list')} onClick={close}><Icon name="close" size={16}/></button>
    </div>
    {/* An empty list only says what the copy shows: an old or unrefreshed copy can't vouch that nothing new was issued. */}
    <p className="warn-list-empty" role="status">{list.length?'':stale||failed?t('No warnings in force or in the next 24 hours are listed in the copy checked {time}. New or updated warnings may be missing.',{time:at(set.fetched)}):t('The latest feed lists no warnings in force or starting in the next 24 hours.')}</p>
    {list.length>0&&<ul>{list.map(w=>{const kind=warningKinds[w.type];const tx=lang()==='lt'&&w.lt?w.lt:w.en;return <li key={w.id} className={'level-'+w.level}>
      <span className="warning-level">{t(levelName[w.level])} · {t(kind?.label??'Warning')}</span>
      <strong>{capital(tx.event)}</strong>
      <span className="warn-areas">{w.areas.length?w.areas.map(areaLabel).join(', '):t('Area not stated')}</span>
      <small>{w.onset<=now?t('In force until {time}',{time:at(w.expires)}):t('From {from} to {to}',{from:at(w.onset),to:at(w.expires)})}</small>
    </li>;})}</ul>}
    <p className="warn-list-source">{t('Warnings: LHMT via')} <a href="https://meteoalarm.org/en/live/region/LT" target="_blank" rel="noreferrer">MeteoAlarm</a> · <span className={stale||failed?'feed-stale':''}>{t('checked {time}',{time:at(set.fetched)})}</span>{failed&&<span className="feed-stale"> · {t('Couldn’t refresh')}</span>}{stale&&<span className="feed-stale"> · {t('may be out of date')}</span>}</p>
  </div>;
}

/* ---------- The map explorer ---------- */
export function WeatherMap({country,observations,sea,forecast,settings,selected,onSelect,onAdvice,onAirport,warnings,warningsFailed=false,radar,roads,layer,onLayer,now,options,setOptions,saved,toggleSave,status,notice,time,onTime:setTime,overview,activity='walk'}:Props){
  const systemMotion=usePrefersMotion();
  const motion=systemMotion&&options.animate;
  const isPhone=usePhone();
  // On narrow screens the layer row scrolls; a fade at an edge says there is more.
  const bar=useRef<HTMLDivElement>(null);
  const [fade,setFade]=useState('');
  const edges=useCallback(()=>{const el=bar.current;if(!el)return;const more=el.scrollWidth-el.clientWidth>2;setFade(!more?'':(el.scrollLeft>2?' fade-l':'')+(el.scrollLeft<el.scrollWidth-el.clientWidth-2?' fade-r':''));},[]);
  useEffect(()=>{edges();window.addEventListener('resize',edges);return ()=>window.removeEventListener('resize',edges);},[edges]);
  const [legendOpen,setLegendOpen]=useState(false);
  const nowSec=now??forecast?.current.time??Math.floor(Date.now()/1000);
  const tint=useMemo(()=>countyLevels(warnings,nowSec),[warnings,nowSec]);
  const seaWarning=tint[SEA_AREA]??0;
  const activeWarnings=useMemo(()=>nationalWarnings(warnings,nowSec),[warnings,nowSec]);
  // The card's place is always in Lithuania (abroad it is the Vilnius overview), so its county's warnings apply.
  const placeWarnings=useMemo(()=>warningsForPlace(warnings,countyAt(selected.lat,selected.lon),nowSec),[warnings,selected,nowSec]);
  // The answer follows official warnings, so say beside it when they are missing or old.
  const feedState=warningFeed(warnings,warningsFailed,nowSec);
  const feedNote=warningFeedNote(feedState,warnings?.fetched,nowSec,settings.clock,HOME_ZONE);
  // The badge counts warnings across Lithuania, so it opens that same list (not the selected place's Today card).
  const [warnOpen,setWarnOpen]=useState(false);
  const warnBadge=useRef<HTMLButtonElement>(null);
  const warnHeading=useRef<HTMLHeadingElement>(null);
  useEffect(()=>{if(warnOpen)warnHeading.current?.focus();},[warnOpen]);
  const mapTitle=useRef<HTMLHeadingElement>(null);
  // Focus returns to the badge; if its warnings have all ended, the badge is gone, so to the map's heading instead.
  const closeWarnings=useCallback(()=>{setWarnOpen(false);(warnBadge.current??mapTitle.current)?.focus();},[]);
  // The list stays open while it is in use, even when its warnings end (it then says so); it never reopens by itself.
  const showWarnList=warnOpen&&Boolean(warnings);
  const [playing,setPlaying]=useState(false);
  const forecasts=useMemo(()=>country?cities.filter(city=>country[city.id]).map(city=>({city,hours:nextHours(country[city.id],49,now)})):[],[country,now]);
  const forecastTimes=useMemo(()=>forecasts[0]?.hours.map(h=>h.time)??[],[forecasts]);
  const liveTimes=useMemo(()=>{
    if(!observations)return [];
    const all=new Set<number>();observations.stations.forEach(s=>s.obs.forEach(o=>{if(o.temp!==null)all.add(o.t);}));
    return [...all].sort((a,b)=>a-b).slice(-24);
  },[observations]);
  const radarTimes=useMemo(()=>radar?.frames.map(f=>f.time)??[],[radar]);
  const roadTimes=useMemo(()=>roads?.stations.length?[roadsLatest(roads)]:[],[roads]);
  const times=layer==='live'?liveTimes:layer==='radar'?radarTimes:layer==='roads'?roadTimes:forecastTimes;
  // The selected time is shared by every layer; when it is outside a layer's range, the nearest end is used.
  let index=time===null?(observedLayer(layer)?times.length-1:0):times.indexOf(time);
  if(index<0)index=observedLayer(layer)?times.length-1:times.reduce((best,t,i)=>Math.abs(t-time!)<Math.abs(times[best]-time!)?i:best,0);
  index=Math.max(0,Math.min(index,times.length-1));
  const current=times[index];
  const setIndex=useCallback((i:number)=>setTime(times[i]??null),[times]);
  useEffect(()=>{
    if(!playing||times.length<2)return;
    const timer=window.setInterval(()=>setTime(previous=>{const i=previous===null?0:times.indexOf(previous);return times[(i+1)%times.length];}),layer==='precipitation'?650:850);
    return ()=>window.clearInterval(timer);
  },[playing,times,layer]);
  const readings=useMemo<Reading[]>(()=>{
    if(layer==='live')return observations?observations.stations.flatMap(s=>{const o=s.obs.find(x=>x.t===current);return o&&o.temp!==null?[fromObs(s,o)]:[];}):[];
    if(layer==='radar'||layer==='roads')return [];
    return forecasts.flatMap(({city,hours})=>{const h=hours.find(x=>x.time===current);return h&&Number.isFinite(h.temp)?[fromHour(city.id,city.name,city,h)]:[];});
  },[layer,observations,forecasts,current]);
  const samples=useMemo<FieldSample[]>(()=>readings.filter(r=>r.temp!==null&&(layer!=='precipitation'||r.precipKnown)).map(r=>({id:r.id,x:r.x,y:r.y,temp:r.temp!,rain:r.rain,snow:r.snow,wind:r.wind??0,dir:r.dir??0})),[readings,layer]);
  const fieldLayer:FieldLayer=layer==='precipitation'||layer==='wind'?layer:'temperature';
  const avoid=useMemo<[number,number][]>(()=>cities.map(c=>{const [x,y]=project(c.lon,c.lat);return c.id==='klaipeda'?[x-90,y]:[x,y];}),[]);
  const format=useCallback((c:number)=>temp(c,settings.temperature),[settings.temperature]);
  const windFormat=useCallback((k:number)=>speed(k,settings.wind),[settings.wind]);
  const summary=summarize(readings,layer,settings);
  // Each city marker shows the layer's value; on the live layer, the nearest station within 25 km.
  const cityReading=(city:Place)=>{
    if(layer!=='live')return readings.find(r=>r.id===city.id);
    let best:Reading|undefined,bestD=25;
    for(const r of readings){const p=unproject(r.x,r.y);const d=km(city,p);if(d<bestD){best=r;bestD=d;}}
    return best;
  };
  const covered=inLithuania(selected);
  const liveForSelected=useMemo(()=>{
    if(!observations||!covered)return undefined;
    let best:{station:Station;obs:Observation;distance:number}|undefined;
    for(const s of observations.stations){const o=s.obs.find(x=>x.t===current);if(!o||o.temp===null)continue;const d=km(selected,s);if(!best||d<best.distance)best={station:s,obs:o,distance:d};}
    return best;
  },[observations,current,selected]);
  const roadForSelected=useMemo(()=>nearestRoad(roads,selected),[roads,selected]);
  const cells=useMemo<TimelineCell[]>(()=>times.map(t=>{
    if(layer==='radar'||layer==='roads')return {time:t};
    if(layer==='live'){const s=liveForSelected?.station;const o=s?.obs.find(x=>x.t===t);return {time:t,temp:o?.temp??undefined,rain:o?.precip??undefined};}
    const h=forecast?.hours.find(x=>x.time===t);return {time:t,temp:h?.temp,rain:h?.rain,snowWater:h?snowWater(h.snow):undefined};
  }),[times,layer,forecast,liveForSelected]);
  const [sx,sy]=project(selected.lon,selected.lat);
  const isCity=cities.some(c=>c.id===selected.id);
  function tapMap(event:React.MouseEvent<HTMLDivElement>){
    if((event.target as HTMLElement).closest('button,a'))return;
    const rect=event.currentTarget.getBoundingClientRect();
    const x=(event.clientX-rect.left)/rect.width*MW,y=(event.clientY-rect.top)/rect.height*MH;
    const {lat,lon}=unproject(x,y);
    if(lat<53.85||lat>56.5||lon<20.9||lon>26.9)return;
    onSelect(pointPlace(lat,lon));
  }
  const layerMeta=layers.find(l=>l.id===layer)!;
  // Sea conditions off Klaipėda at the selected time, shown on the Baltic.
  const seaHour=sea&&current?(()=>{const p=sea.points.find(x=>x.id==='klaipeda');return p?hourAt(p,current):undefined;})():undefined;
  const seaNow=seaHour&&seaHour.sst!==null&&seaHour.wave!==null?{water:amount(settings.temperature==='F'?Math.round(seaHour.sst*1.8+32):Math.round(seaHour.sst*10)/10,'')+'°',wave:amount(seaHour.wave,'m')}:null;
  // On phones the timeline sits right under the map, so scrubbing and the map stay on screen together.
  const roadsTimes=roads?.stations.length?roadsSpan(roads,STALE_FEED):undefined;
  const roadsAt=roadsTimes?.to;
  const legend=<Legend layer={layer} settings={settings} roadsAt={roadsAt} roadsFrom={roadsTimes?.from} now={nowSec} roadsStale={roadsAt!==undefined&&nowSec-roadsAt>STALE_FEED} points={layer==='live'?readings.length:forecasts.length}/>;
  const timeline=<Timeline cells={cells} index={index} onIndex={setIndex} playing={playing} setPlaying={setPlaying} settings={settings} mode={observedLayer(layer)?'Observed':'Forecast'} days={forecast?.days}/>;
  return <section className="map-shell" aria-labelledby="map-title">
    <h1 id="map-title" className="sr-only" tabIndex={-1} ref={mapTitle}>{t('Lithuania weather map')}</h1>
    <div className="map-toolbar">
      <div className={'layer-bar'+fade} role="group" aria-label={t('Map layer')} ref={bar} onScroll={edges}>
        {(['Forecast','Live'] as const).map(group=><div key={group} className="layer-group">
          <span className="group-label">{t(group)}</span>
          {layers.filter(l=>l.group===group).map(l=><button key={l.id} aria-pressed={layer===l.id} aria-label={l.group==='Live'?t('Live')+': '+t(l.label):t('Forecast')+': '+t(l.label)} onClick={event=>{onLayer(l.id);event.currentTarget.scrollIntoView({block:'nearest',inline:'nearest'});}} disabled={(l.id==='live'&&!observations)||(l.id==='radar'&&!radar)||(l.id==='roads'&&!roads)}><Icon name={l.icon} size={15}/><span className="lbl-full">{t(l.full)}</span><span className="lbl-short">{t(l.short)}</span></button>)}
        </div>)}
      </div>
      <div className="toolbar-end">{status}<OptionsMenu options={options} setOptions={setOptions} systemReduced={!systemMotion}/></div>
    </div>
    {notice}
    <div className="map-body">
      <div className="map-viewport">
        <div className="map-stage" onClick={tapMap}>
          <svg className="terrain" viewBox="0 0 800 600" role="img" aria-label={t('{layer} map of Lithuania',{layer:t(layerMeta.label)})+(current?(observedLayer(layer)?t(', observed {time}',{time:clock(current,settings.clock)}):t(', forecast for {time}',{time:clock(current,settings.clock)})):'')+'. '+summary}>
            <defs>
              <pattern id="map-grid" width="56" height="48" patternUnits="userSpaceOnUse"><path d="M56 0H0V48" fill="none" stroke="#90b6c8" strokeOpacity=".13" strokeWidth="1" strokeDasharray="2 5"/></pattern>
              <linearGradient id="land" x2="1" y2="1"><stop stopColor="#284756"/><stop offset="1" stopColor="#213947"/></linearGradient>
            </defs>
            <rect x={-MW} y={-MH} width={MW*3} height={MH*3} fill="url(#map-grid)"/>
            {neighbourPaths.map(n=><path key={n.name} d={n.d} className="neighbour-land"/>)}
            <path d={countryPath} fill="url(#land)"/>
          </svg>
          <FieldCanvas samples={samples} layer={fieldLayer} motion={motion} labels={options.labels} format={format} windFormat={windFormat} avoid={avoid}/>
          {layer==='radar'&&radar&&<RadarCanvas set={radar} time={current}/>}
          <svg className="terrain overlay" viewBox="0 0 800 600" aria-hidden="true">
            {(options.roads!==false||layer==='roads')&&<g className={'main-roads'+(layer==='roads'?' strong':'')}><path d={otherRoadPath} className="road-minor"/><path d={majorRoadPath} className="road-major"/></g>}
            {options.warnings!==false&&countyPaths.filter(c=>tint[c.id]).map(c=><path key={c.id} d={c.d} className={'warn-area level-'+tint[c.id]}/>)}
            <path d={lakePath} className="lakes"/>
            <path d={countryPath} fill="none" stroke="#bce2dc" strokeOpacity=".85" strokeWidth="1.3" strokeLinejoin="round"/>
            {layer==='live'&&readings.map(r=><circle key={r.id} cx={r.x} cy={r.y} r="3.2" className="station-dot"/>)}
            {options.warnings!==false&&seaWarning>0&&<path d={seaStrip} className={'warn-sea level-'+seaWarning}/>}
            {layer==='roads'&&roads?.stations.map(r=>{const [x,y]=project(r.lon,r.lat);const near=r.id===roadForSelected?.station.id;const k=near?1.4:1;
              // Hazardous surfaces are diamonds, the rest circles: shape carries the meaning as well as colour.
              return hazardous(r.cat)?<path key={r.id} d={`M${x} ${y-6*k}L${x+6*k} ${y}L${x} ${y+6*k}L${x-6*k} ${y}Z`} className={'road-dot'+(near?' near':'')} style={{fill:roadColor(r.cat)}}/>
                :<circle key={r.id} cx={x} cy={y} r={4.4*k} className={'road-dot'+(near?' near':'')} style={{fill:roadColor(r.cat)}}/>;})}
            <g className="geo-labels"><text x="458" y="58">{t('LATVIA')}</text><text x="658" y="435">{t('BELARUS')}</text><text x="207" y="544">{t('POLAND')}</text><text x="44" y="372" transform="rotate(-90 44 372)" className="sea-label">{t('BALTIC SEA')}</text><text x="117" y="494">{t('KALININGRAD')}</text></g>
            {(options.roads!==false||layer==='roads')&&<g className="road-shields">{roadShields.map(r=><g key={r.ref+r.x} transform={`translate(${r.x} ${r.y})`}><rect x={-r.ref.length*3.6-4} y="-7" width={r.ref.length*7.2+8} height="14" rx="3"/><text textAnchor="middle" y="3.6">{r.ref}</text></g>)}</g>}
            <g className="compass" transform="translate(760 560)"><text textAnchor="middle" y="-19">{t('N')}</text><path d="m0-10 7 19-7-4-7 4Z" fill="none" stroke="currentColor"/><path d="m0-10 0 15-7 4Z" fill="currentColor"/></g>
            {!isCity&&covered&&<g className="map-pin" transform={`translate(${sx} ${sy})`}><path d="M0 0C-7-10-11-15-11-21a11 11 0 0 1 22 0c0 6-4 11-11 21Z"/><circle cy="-21" r="4"/></g>}
          </svg>
          {cities.map(city=>{
            const [x,y]=project(city.lon,city.lat);
            const reading=cityReading(city);
            const text=readingText(reading,layer,settings);
            return <button key={city.id} className={'map-city '+(selected.id===city.id?'selected ':'')+(city.id==='klaipeda'?'coastal ':'')+(city.id==='birzai'||city.id==='rokiskis'?'minor':'')} aria-pressed={selected.id===city.id} aria-label={[city.name,text].filter(Boolean).join(', ')} style={{left:x/MW*100+'%',top:y/MH*100+'%'}} onClick={()=>onSelect(city)}>
              <span className="city-dot"/><span className="city-info"><span>{city.name}</span>{options.values&&text&&<strong>{layer==='wind'&&reading?.dir!=null&&<i className="wind-arrow" style={{rotate:reading.dir+180+'deg'}}>↑</i>}{text}</strong>}</span>
            </button>;
          })}
          {options.airports!==false&&airports.map(airport=>{
            const [x,y]=project(airport.lon,airport.lat);
            // Badges near a city marker are pulled aside (offsets in CSS), with a leader line to the true location.
            // The wrapper only positions the anchor and leader; the visible badge is the button, so it has real bounds for touch, keyboard and focus.
            return <div key={airport.id} className={'map-airport ap-'+airport.id} style={{left:x/MW*100+'%',top:y/MH*100+'%'}}>
              {airport.id!=='plq'&&<><span className="ap-leader"/><span className="ap-anchor"/></>}
              <button type="button" className="ap-pin" aria-label={t('{name} ({code}): flights and weather',{name:t(airport.name),code:airport.iata})} title={t(airport.name)} onClick={event=>{event.stopPropagation();onAirport(airport);}}><span className="airport-badge"><PlaneIcon size={14}/></span><span className="airport-code">{airport.iata}</span></button>
            </div>;
          })}
        </div>
      </div>
      {isPhone&&timeline}
      {activeWarnings.length>0&&(()=>{const top=activeWarnings[0];const kind=warningKinds[top.type];const age=warningAge(feedState);
        return <button type="button" ref={warnBadge} className={'warn-badge level-'+top.level+(age?' is-stale':'')} aria-label={warningBadgeLabel(activeWarnings.length,age?feedNote:null)} aria-expanded={showWarnList} aria-controls={showWarnList?'warn-list':undefined} onClick={()=>showWarnList?closeWarnings():setWarnOpen(true)}>
          <Icon name={kind?.icon??'spark'} size={14}/><span><strong>{t(levelName[top.level])}</strong> · {t(kind?.label??'Warning')}</span>{activeWarnings.length>1&&<span className="warn-more">+{activeWarnings.length-1}</span>}{age&&<span className="warn-age">{age}</span>}
        </button>;})()}
      {showWarnList&&<WarningList list={activeWarnings} set={warnings!} feed={feedState} settings={settings} now={nowSec} close={closeWarnings} headingRef={warnHeading}/>}
      {seaNow&&!overview&&<a className="sea-badge" href="#sea" aria-label={t('Baltic Sea off Klaipėda: water {w}, waves {h}. Open the Baltic coast section',{w:seaNow.water,h:seaNow.wave})}>
        <Icon name="wave" size={14}/><span><strong>{seaNow.water}</strong> {t('water')}</span><span><strong>{seaNow.wave}</strong> {t('waves')}</span>
      </a>}
      <PlaceCard activity={activity} warnings={placeWarnings} feedNote={feedNote} feedPending={feedState==='unknown'} covered={covered} overview={overview} onOpen={()=>onSelect(selected)} now={nowSec} place={selected} forecast={forecast} layer={layer} time={current} live={liveForSelected} road={roadForSelected} settings={settings} saved={saved} toggleSave={toggleSave} onAdvice={onAdvice}/>
      {isPhone?<details className="legend-chip" open={legendOpen} onToggle={event=>setLegendOpen((event.currentTarget as HTMLDetailsElement).open)}>
        <summary>{t('Legend')}</summary>{legend}
      </details>:legend}
      <p className="map-hint" aria-hidden="true">{t('Tap anywhere for a point forecast')}</p>
    </div>
    {!isPhone&&timeline}
    {layer==='roads'&&(roads?.stations.length?<RoadSummary set={roads} settings={settings} now={nowSec}/>:<div className="map-summary"><p>{t('Road station data is unavailable right now.')} <a href="https://eismoinfo.lt/" target="_blank" rel="noreferrer">eismoinfo.lt</a></p></div>)}
    {layer==='radar'&&<div className="map-summary"><p><strong>{current?t('Observed')+' '+clock(current,settings.clock):''}</strong> {radar?t('Radar precipitation over the last hour in 10-minute steps; press play to see it move.'):t('Radar is unavailable right now.')}</p></div>}
    {readings.length>0&&<div className="map-summary">
      <p><strong>{current?(layer==='live'?t('Observed')+' ':'')+clock(current,settings.clock):''}</strong> {summary}</p>
      <details>
        <summary>{t('All')} {layer==='live'?count(readings.length,['station','stations'],['stotis','stotys','stočių']):count(readings.length,['location','locations'],['vietovė','vietovės','vietovių'])}</summary>
        <div className="map-table-scroll"><table className="map-table">
          <caption className="sr-only">{t(layerMeta.label)} · {current?clock(current,settings.clock):''}</caption>
          <thead><tr><th scope="col">{t(layer==='live'?'Station':'Location')}</th><th scope="col">{t('Temp.')}</th><th scope="col">{t(layer==='live'?'Precip., mm':'Rain, mm')}</th>{layer!=='live'&&<th scope="col">{t('Snow, cm')}</th>}<th scope="col">{t('Wind')}</th></tr></thead>
          <tbody>{[...readings].sort((a,b)=>a.name.localeCompare(b.name,'lt')).map(r=>{const city=cities.find(c=>c.id===r.id);return <tr key={r.id} aria-current={selected.id===r.id?'true':undefined}>
            <th scope="row">{city?<button onClick={()=>onSelect(city)}>{r.name}</button>:r.name}</th>
            <td>{r.temp!==null?temp(r.temp,settings.temperature):'—'}</td>
            <td>{!r.precipKnown?'—':r.rain>=0.1?amount(r.rain,''):'0'}</td>
            {layer!=='live'&&<td>{!r.precipKnown?'—':r.snow>=0.1?amount(r.snow,''):'0'}</td>}
            <td>{r.wind!==null?speed(r.wind,settings.wind)+(r.dir!==null?' '+compass(r.dir):''):'—'}</td>
          </tr>;})}</tbody>
        </table></div>
      </details>
    </div>}
  </section>;
}
