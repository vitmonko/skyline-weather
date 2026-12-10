import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {cities,outline,project,type Place} from '../api/places';
import {nextHours,type Country,type Hour} from '../api/forecast';
import {amount,clock,date,temp} from '../format';
import type {Settings} from '../hooks/useSettings';
import {Icon} from './Icon';
import {FieldRenderer,rainStops,tempColor,tempStops,type FieldSample} from './fieldRenderer';

export type Layer='temperature'|'precipitation';
type Props={country?:Country;settings:Settings;selected:Place;onSelect:(place:Place)=>void;layer:Layer;onLayer:(layer:Layer)=>void;now?:number};
const polygon=outline.map(([lon,lat])=>project(lon,lat).join(',')).join(' ');
const [width,height]=[800,600];
const contextPaths=[
  'M90 -10 C102 47 104 70 95 108 S75 183 84 219 S95 250 93 284 S80 327 94 360 S108 409 79 447 S66 495 67 600',
  'M96 276 C119 315 130 347 117 386 S107 435 99 481',
  'M89 454 C122 447 169 458 205 492 S245 523 274 532 S311 544 324 600',
  'M714 0 C704 83 768 119 750 206 S745 286 800 340',
];
const outlinePoints=outline.map(([lon,lat])=>project(lon,lat) as [number,number]);
type Sample={x:number;y:number;point:Hour;city:Place};
/** The legend spaces scale stops evenly (0 °C stands in for the ±0.5 pair), and ticks are placed by interpolation. */
const tempLegend=tempStops.filter(([value])=>value!==0.5).map(([value])=>value===-0.5?0:value);
const tempGradient='linear-gradient(90deg,'+tempLegend.map((value,i)=>'rgb('+tempColor(value).map(Math.round).join(',')+') '+(i/(tempLegend.length-1)*100).toFixed(1)+'%').join(',')+')';
const tempTicks=[-15,0,10,20];
function tickPosition(value:number){
  const i=tempLegend.findIndex(stop=>value<=stop);
  if(i<=0)return 0;
  return (i-1+(value-tempLegend[i-1])/(tempLegend[i]-tempLegend[i-1]))/(tempLegend.length-1)*100;
}
const rainGradient='linear-gradient(90deg,'+rainStops.map(([,c],i)=>'rgb('+c.join(',')+') '+(i/(rainStops.length-1)*100).toFixed(1)+'%').join(',')+')';
function usePrefersMotion(){
  const [motion,setMotion]=useState(()=>!matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(()=>{const media=matchMedia('(prefers-reduced-motion: reduce)');const on=()=>setMotion(!media.matches);media.addEventListener('change',on);return ()=>media.removeEventListener('change',on);},[]);
  return motion;
}
function FieldCanvas({samples,layer,format}:{samples:Sample[];layer:Layer;format:(celsius:number)=>string}){
  const canvas=useRef<HTMLCanvasElement>(null);
  const renderer=useRef<FieldRenderer|null>(null);
  const motion=usePrefersMotion();
  useEffect(()=>{
    const element=canvas.current!;
    const instance=new FieldRenderer(element,outlinePoints);
    renderer.current=instance;
    const resize=new ResizeObserver(([entry])=>instance.resize(entry.contentRect.width,entry.contentRect.height,Math.min(2,devicePixelRatio||1)));
    resize.observe(element);
    // Pause the rain/snow texture loop when the map is off screen or the tab is hidden.
    let onScreen=true;
    const update=()=>instance.setVisible(onScreen&&document.visibilityState==='visible');
    const seen=new IntersectionObserver(([entry])=>{onScreen=entry.isIntersecting;update();});
    seen.observe(element);
    document.addEventListener('visibilitychange',update);
    return ()=>{resize.disconnect();seen.disconnect();document.removeEventListener('visibilitychange',update);instance.destroy();renderer.current=null;};
  },[]);
  const previousLayer=useRef(layer);
  useEffect(()=>{
    const instance=renderer.current;if(!instance)return;
    instance.motion=motion;
    instance.format=format;
    // Klaipėda's label sits to the left of its dot; hidden phone labels are still avoided to keep spacing consistent.
    instance.avoid=samples.map(({x,y,city})=>city.id==='klaipeda'?[x-90,y]:[x,y]);
    instance.set(samples.map(({x,y,point,city})=>({id:city.id,x,y,temp:point.temp,rain:point.rain,snow:point.snow})),layer,previousLayer.current===layer);
    previousLayer.current=layer;
  },[samples,layer,motion,format]);
  return <canvas ref={canvas} className="field-canvas" aria-hidden="true"/>;
}
const heaviest=(samples:Sample[],key:'rain'|'snow')=>samples.filter(s=>s.point[key]>=0.1).sort((a,b)=>b.point[key]-a.point[key]);
function summarize(samples:Sample[],layer:Layer,settings:Settings){
  if(!samples.length)return '';
  if(layer==='temperature'){
    const sorted=[...samples].sort((a,b)=>b.point.temp-a.point.temp);
    const warm=sorted[0],cold=sorted[sorted.length-1];
    return 'Warmest in '+warm.city.name+' at '+temp(warm.point.temp,settings.temperature)+', coldest in '+cold.city.name+' at '+temp(cold.point.temp,settings.temperature)+'.';
  }
  const rain=heaviest(samples,'rain'),snow=heaviest(samples,'snow');
  if(!rain.length&&!snow.length)return 'Dry at all '+samples.length+' forecast locations.';
  const parts=[];
  if(rain.length)parts.push('Rain at '+rain.length+' of '+samples.length+' locations, heaviest in '+rain[0].city.name+' ('+amount(rain[0].point.rain,'mm')+')');
  if(snow.length)parts.push('snow at '+snow.length+', heaviest in '+snow[0].city.name+' ('+amount(snow[0].point.snow,'cm')+')');
  const text=parts.join('; ');
  return text[0].toUpperCase()+text.slice(1)+'.';
}
export function WeatherMap({country,settings,selected,onSelect,layer,onLayer:setLayer,now}:Props){
  const [hour,setHour]=useState(0);
  const [playing,setPlaying]=useState(false);
  const forecasts=useMemo(()=>country?cities.filter(city=>country[city.id]).map(city=>({city,hours:nextHours(country[city.id],25,now)})):[],[country,now]);
  const frameCount=forecasts[0]?.hours.length??0;
  const frame=Math.min(hour,Math.max(0,frameCount-1));
  useEffect(()=>{
    if(!playing||frameCount<2)return;
    const timer=window.setInterval(()=>setHour(previous=>(previous+1)%frameCount),850);
    return ()=>window.clearInterval(timer);
  },[playing,frameCount]);
  const samples=useMemo(()=>forecasts.flatMap(({city,hours})=>{
    const point=hours[frame];
    if(!point||!Number.isFinite(point.temp))return [];
    const [x,y]=project(city.lon,city.lat);
    return [{x,y,point,city}];
  }),[forecasts,frame]);
  const summary=summarize(samples,layer,settings);
  const isothermFormat=useCallback((celsius:number)=>temp(celsius,settings.temperature),[settings.temperature]);
  const hourTime=forecasts[0]?.hours[frame]?.time;
  const nextDay=hourTime&&forecasts[0]?.hours[0]&&date(hourTime,{day:'numeric'})!==date(forecasts[0].hours[0].time,{day:'numeric'});
  function showReading(point:Hour){
    if(layer==='temperature')return temp(point.temp,settings.temperature);
    return [point.rain>=0.1?amount(point.rain,'mm'):null,point.snow>=0.1?amount(point.snow,'cm'):null].filter(Boolean).join(' / ')||'Dry';
  }
  return <section className="panel map-panel" aria-labelledby="map-title">
    <div className="map-header">
      <div><p className="eyebrow map-kicker"><span className="signal"/> Regional forecast</p><h1 id="map-title">Lithuania</h1></div>
      <div className="segmented map-toggle" role="group" aria-label="Map layer">
        <button aria-pressed={layer==='temperature'} onClick={()=>setLayer('temperature')}><Icon name="temp" size={16}/> <span>Temperature</span></button>
        <button aria-pressed={layer==='precipitation'} onClick={()=>setLayer('precipitation')}><Icon name="drop" size={15}/> <span>Rain / Snow</span></button>
      </div>
    </div>
    <div className="map-stage">
      <svg className="terrain" viewBox="0 0 800 600" role="img" aria-label={(layer==='temperature'?'Map of Lithuania showing interpolated air temperature':'Map of Lithuania showing hourly rain and snow')+(hourTime?' at '+clock(hourTime,settings.clock):'')+'. '+summary}>
        <defs>
          <pattern id="map-grid" width="56" height="48" patternUnits="userSpaceOnUse"><path d="M56 0H0V48" fill="none" stroke="#90b6c8" strokeOpacity=".13" strokeWidth="1" strokeDasharray="2 5"/></pattern>
          <linearGradient id="land" x2="1" y2="1"><stop stopColor="#284756"/><stop offset="1" stopColor="#213947"/></linearGradient>
        </defs>
        <rect width={width} height={height} fill="url(#map-grid)"/>
        {contextPaths.map(path=><path key={path} d={path} fill="none" stroke="#567989" strokeOpacity=".36" strokeWidth="1.1"/>)}
        <polygon points={polygon} fill="url(#land)" stroke="#aac8c8" strokeWidth="1.6"/>
      </svg>
      <FieldCanvas samples={samples} layer={layer} format={isothermFormat}/>
      <svg className="terrain overlay" viewBox="0 0 800 600" aria-hidden="true">
        <polygon points={polygon} fill="none" stroke="#bce2dc" strokeOpacity=".82" strokeWidth="1.5"/>
        <g className="geo-labels"><text x="458" y="58">LATVIA</text><text x="658" y="435">BELARUS</text><text x="207" y="544">POLAND</text><text x="24" y="407">BALTIC SEA</text><text x="117" y="494">KALININGRAD</text></g>
        <g className="compass" transform="translate(744 84)"><text textAnchor="middle" y="-19">N</text><path d="m0-10 7 19-7-4-7 4Z" fill="none" stroke="currentColor"/><path d="m0-10 0 15-7 4Z" fill="currentColor"/></g>
      </svg>
      {cities.map(city=>{
        const [x,y]=project(city.lon,city.lat);
        const point=samples.find(sample=>sample.city.id===city.id)?.point;
        const reading=point?showReading(point):'';
        return <button key={city.id} className={'map-city '+(selected.id===city.id?'selected ':'')+(city.id==='klaipeda'?'coastal ':'')+(city.id==='birzai'||city.id==='rokiskis'?'minor':'')} aria-pressed={selected.id===city.id} aria-label={[city.name,reading].filter(Boolean).join(', ')} style={{left:x/width*100+'%',top:y/height*100+'%'}} onClick={()=>onSelect(city)}>
          <span className="city-dot"/><span className="city-info"><span>{city.name}</span>{reading&&<strong>{reading}</strong>}</span>
        </button>;
      })}
      <div className="map-key">
        {layer==='temperature'?<>
          <span className="key-title">Air temperature, {settings.temperature==='F'?'°F':'°C'}</span>
          <span className="key-scale" style={{background:tempGradient}}/>
          <div className="key-ticks">{tempTicks.map(value=><span key={value} style={{left:tickPosition(value)+'%'}}>{temp(value,settings.temperature)}</span>)}</div>
          <span className="key-line"><i className="freeze"/> {settings.temperature==='F'?'32°F':'0°C'} line</span>
        </>:<>
          <span className="key-title">Rain in the hour, mm</span>
          <span className="key-scale rain" style={{background:rainGradient}}/>
          <div className="key-ticks">{[[0.1,0],[1,40],[5,80]].map(([value,left])=><span key={value} style={{left:left+'%',translate:left?undefined:'0'}}>{value}</span>)}</div>
          <span className="key-line"><i className="snow"/> Snow in the hour, cm</span>
        </>}
      </div>
    </div>
    <div className="map-timeline">
      <button className="play icon-button" aria-label={playing?'Pause forecast':'Play forecast'} disabled={frameCount<2} onClick={()=>setPlaying(!playing)}><Icon name={playing?'pause':'play'} size={17}/></button>
      <div className="timeline-track"><input type="range" min="0" max={Math.max(1,frameCount-1)} value={frame} disabled={frameCount<2} aria-label="Forecast hour" aria-valuetext={hourTime?clock(hourTime,settings.clock):'Unavailable'} onChange={event=>{setPlaying(false);setHour(Number(event.target.value));}}/><div className="timeline-labels"><span>Now</span><span>+6h</span><span>+12h</span><span>+18h</span><span>+24h</span></div></div>
      <output>{hourTime?clock(hourTime,settings.clock):'—'}{nextDay&&hourTime?<small>{date(hourTime,{weekday:'short'})}</small>:null}</output>
    </div>
    {samples.length>0&&<div className="map-summary">
      <p><strong>{hourTime?(nextDay?date(hourTime,{weekday:'short'})+' ':'')+clock(hourTime,settings.clock):''}</strong> {summary}</p>
      <details>
        <summary>All {samples.length} locations</summary>
        <div className="map-table-scroll"><table className="map-table">
          <caption className="sr-only">Forecast for {hourTime?clock(hourTime,settings.clock):'the selected hour'} at every map location</caption>
          <thead><tr><th scope="col">Location</th><th scope="col">Temp.</th><th scope="col">Rain, mm</th><th scope="col">Snow, cm</th></tr></thead>
          <tbody>{[...samples].sort((a,b)=>a.city.name.localeCompare(b.city.name,'lt')).map(({city,point})=><tr key={city.id} aria-current={selected.id===city.id?'true':undefined}>
            <th scope="row"><button onClick={()=>onSelect(city)}>{city.name}</button></th>
            <td>{temp(point.temp,settings.temperature)}</td>
            <td>{point.rain>=0.1?amount(point.rain,''):'0'}</td>
            <td>{point.snow>=0.1?amount(point.snow,''):'0'}</td>
          </tr>)}</tbody>
        </table></div>
      </details>
    </div>}
  </section>;
}
