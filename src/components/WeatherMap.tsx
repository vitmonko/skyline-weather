import {useEffect,useMemo,useState} from 'react';
import {cities,outline,project,type Place} from '../api/places';
import {nextHours,type Country,type Hour} from '../api/forecast';
import {amount,clock,date,temp} from '../format';
import type {Settings} from '../hooks/useSettings';
import {Icon} from './Icon';

export type Layer='temperature'|'precipitation';
type Props={country?:Country;settings:Settings;selected:Place;onSelect:(place:Place)=>void;layer:Layer;onLayer:(layer:Layer)=>void;now?:number};
const polygon=outline.map(([lon,lat])=>project(lon,lat).join(',')).join(' ');
const [width,height]=[800,600];
const colors=[[58,98,161],[58,137,167],[63,161,153],[133,172,111],[218,171,105],[208,115,91]];
const stops=[-15,-5,0,10,20,30];
function colorAt(value:number){
  const upper=stops.findIndex(stop=>value<stop);
  if(upper<1)return 'rgb('+colors[upper===0?0:colors.length-1].join(',')+')';
  const position=(value-stops[upper-1])/(stops[upper]-stops[upper-1]);
  return 'rgb('+colors[upper].map((c,i)=>Math.round(colors[upper-1][i]+(c-colors[upper-1][i])*position)).join(',')+')';
}
const contextPaths=[
  'M90 -10 C102 47 104 70 95 108 S75 183 84 219 S95 250 93 284 S80 327 94 360 S108 409 79 447 S66 495 67 600',
  'M96 276 C119 315 130 347 117 386 S107 435 99 481',
  'M89 454 C122 447 169 458 205 492 S245 523 274 532 S311 544 324 600',
  'M714 0 C704 83 768 119 750 206 S745 286 800 340',
];
const grid=Array.from({length:43*34},(_,index)=>({x:(index%43)*19,y:Math.floor(index/43)*19}));
type Sample={x:number;y:number;point:Hour;city:Place};
function interpolate(samples:Sample[]){
  return grid.map(({x,y})=>{
    let total=0,weights=0;
    for(const sample of samples){
      const weight=1/Math.pow(Math.hypot(x+9.5-sample.x,y+9.5-sample.y)+22,2.4);
      total+=sample.point.temp*weight;weights+=weight;
    }
    return {x,y,fill:colorAt(total/weights)};
  });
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
  const field=useMemo(()=>layer==='temperature'&&samples.length?interpolate(samples):[],[layer,samples]);
  const summary=summarize(samples,layer,settings);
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
      <svg className="terrain" viewBox="0 0 800 600" role="img" aria-label={layer==='temperature'?'Map of Lithuania showing interpolated temperature':'Map of Lithuania showing rain and snow accumulation at forecast locations'}>
        <defs>
          <pattern id="map-grid" width="56" height="48" patternUnits="userSpaceOnUse"><path d="M56 0H0V48" fill="none" stroke="#90b6c8" strokeOpacity=".13" strokeWidth="1" strokeDasharray="2 5"/></pattern>
          <clipPath id="country-clip"><polygon points={polygon}/></clipPath>
          <linearGradient id="land" x2="1" y2="1"><stop stopColor="#284756"/><stop offset="1" stopColor="#213947"/></linearGradient>
        </defs>
        <rect width={width} height={height} fill="url(#map-grid)"/>
        {contextPaths.map(path=><path key={path} d={path} fill="none" stroke="#567989" strokeOpacity=".36" strokeWidth="1.1"/>)}
        <polygon points={polygon} fill="url(#land)" stroke="#aac8c8" strokeWidth="1.6"/>
        {field.length>0&&<g clipPath="url(#country-clip)" opacity=".84">
          {field.map(({x,y,fill})=><rect key={x+','+y} x={x} y={y} width="20" height="20" fill={fill}/>)}
        </g>}
        <polygon points={polygon} fill="none" stroke="#bce2dc" strokeOpacity=".82" strokeWidth="1.5"/>
        {layer==='precipitation'&&samples.map(({x,y,point,city})=><g key={city.id}>{point.rain>=0.1&&<circle cx={x} cy={y} r={13+Math.min(point.rain,8)*4} fill="#62bde4" fillOpacity=".42" stroke="#73ccf1" strokeOpacity=".8"/>}{point.snow>=0.1&&<circle cx={x} cy={y} r={9+Math.min(point.snow,6)*4} fill="#e1e9fa" fillOpacity=".50" stroke="#e1e9fa" strokeDasharray="3 3"/>}</g>)}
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
        {layer==='temperature'?<><span className="key-title">Air temperature</span><span className="temp-scale"/><div className="scale-labels">{[-15,0,15,30].map(value=><span key={value}>{temp(value,settings.temperature)}</span>)}</div></>:<><span className="key-title">Hourly accumulation</span><div className="precip-key"><span><i/> Rain · mm</span><span><i/> Snow · cm</span></div></>}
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
