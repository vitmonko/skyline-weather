import type {Place} from './places';

/** Lithuanian passenger airports run by Lietuvos oro uostai (LTOU). */
export interface Airport { id:'vno'|'kun'|'plq'; iata:string; icao:string; name:string; city:string; lat:number; lon:number; site:string; }
export const airports:Airport[]=[
  {id:'vno',iata:'VNO',icao:'EYVI',name:'Vilnius Airport',city:'Vilnius',lat:54.6369,lon:25.2878,site:'https://www.vilnius-airport.lt'},
  {id:'kun',iata:'KUN',icao:'EYKA',name:'Kaunas Airport',city:'Kaunas',lat:54.9639,lon:24.0848,site:'https://www.kaunas-airport.lt'},
  {id:'plq',iata:'PLQ',icao:'EYPA',name:'Palanga Airport',city:'Palanga',lat:55.9733,lon:21.0939,site:'https://www.palanga-airport.lt'},
];
export const airportPlace=(a:Airport):Place=>({id:'airport-'+a.id,name:a.name,lat:a.lat,lon:a.lon});

export type FlightType='departure'|'arrival';
export type Tone='ok'|'active'|'warn'|'bad'|'done';
export interface Flight {
  id:number; number:string; airline:string; city:string; code:string;
  /** Local Vilnius wall-clock times, "YYYY-MM-DDTHH:MM". */
  scheduled:string; estimated?:string;
  status:string; statusCode:string; tone:Tone; gate?:string; belt?:string;
}
export interface FlightBoard { flights:Flight[]; synced?:string; }

interface RawFlight {
  id:number; flight_number:string; airline:string|null; status:string|null; status_translated:string|null;
  departure_time:string|null; arrival_time:string|null; estimated_time:string|null;
  destination_city_short:string|null; destination_city_translated:string|null; origin_city_short:string|null; origin_city_translated:string|null;
  boarding_gate:string|null; bag_belts:string|null;
}

// The LTOU API labels local Vilnius times with a "Z" suffix; keep them as wall-clock text.
const wall=(text:string|null)=>text?text.slice(0,16):undefined;
const minutes=(text:string)=>Date.parse(text+':00Z')/60000;

function tone(code:string,label:string,scheduled:string,estimated?:string):Tone{
  const c=code.toUpperCase(), l=label.toLowerCase();
  if(/^(CNL|CNX|CAN|CX)$/.test(c)||/cancel|atšaukt/.test(l))return 'bad';
  if(/^(DEP|LND|ARR|AIR|BAG)$/.test(c)||/depart|landed|arrived|išskrid|nusileid|atskrid/.test(l))return 'done';
  if(/^(DEL|DLY|DIV)$/.test(c)||/delay|vėluo|divert/.test(l))return 'warn';
  if(estimated&&minutes(estimated)-minutes(scheduled)>=15)return 'warn';
  if(/^(BRD|GTO|FNL|LST|GCL)$/.test(c)||/board|gate|final|vartai|įlaipin/.test(l))return 'active';
  return 'ok';
}

export async function fetchFlights(airport:Airport,type:FlightType,lang:'en'|'lt',signal:AbortSignal):Promise<FlightBoard>{
  const query=new URLSearchParams({page:'1',perPage:'12',lang,airport:airport.id,type});
  const response=await fetch('https://vilnius-airport.lt/api/flights/airport-schedule?'+query,{signal});
  if(!response.ok)throw new Error('Flight board unavailable');
  const json=await response.json() as {data?:RawFlight[];last_sync_at?:string};
  if(!Array.isArray(json.data))throw new Error('Flight board unavailable');
  const flights=json.data.flatMap(raw=>{
    const scheduled=wall(type==='departure'?raw.departure_time:raw.arrival_time);
    if(!scheduled)return [];
    const estimated=wall(raw.estimated_time);
    const code=raw.status??'', status=raw.status_translated??'';
    return [{
      id:raw.id, number:raw.flight_number, airline:raw.airline??'',
      city:(type==='departure'?raw.destination_city_translated:raw.origin_city_translated)??'',
      code:(type==='departure'?raw.destination_city_short:raw.origin_city_short)??'',
      scheduled, estimated:estimated&&estimated!==scheduled?estimated:undefined,
      status, statusCode:code, tone:tone(code,status,scheduled,estimated),
      gate:raw.boarding_gate??undefined, belt:raw.bag_belts??undefined,
    }];
  });
  // The feed can list the same flight twice; keep the entry with more detail (a gate or belt).
  const best=new Map<string,Flight>();
  for(const f of flights){const key=f.number+f.scheduled,seen=best.get(key);if(!seen||(!(seen.gate||seen.belt)&&(f.gate||f.belt)))best.set(key,f);}
  const unique=[...best.values()];
  return {flights:unique, synced:typeof json.last_sync_at==='string'?json.last_sync_at:undefined};
}

/* ---------- METAR: published by the hourly Pages workflow (aviationweather.gov blocks browser requests) ---------- */
export interface Metar { icao:string; obsTime:number; raw:string; taf?:string; category?:string; temp?:number; dew?:number; wdir?:number|'VRB'; wspd?:number; wgst?:number; qnh?:number; visibility?:number; ceiling?:number; clouds:{cover:string;base?:number}[]; wx?:string; }
export interface MetarSet { fetched:number; reports:Metar[]; }

export async function fetchMetars(signal:AbortSignal):Promise<MetarSet>{
  const response=await fetch('./data/metar.json',{signal,cache:'no-cache'});
  if(!response.ok)throw new Error('METAR unavailable');
  const data=await response.json() as MetarSet;
  if(!Array.isArray(data.reports))throw new Error('METAR unavailable');
  return data;
}
