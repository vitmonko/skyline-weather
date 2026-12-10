export interface Place { id: string; name: string; lat: number; lon: number; region?: string; /** IANA time zone; places without one are in Lithuania. */ tz?: string; country?: string; /** For tapped map points: distance and bearing from the nearest city, so the name can be re-labelled per language. */ rel?: {km: number; bearing: number; of: string}; }
export const cities: Place[] = [
  {id:'vilnius',name:'Vilnius',lat:54.6872,lon:25.2797},
  {id:'kaunas',name:'Kaunas',lat:54.8985,lon:23.9036},
  {id:'klaipeda',name:'Klaipėda',lat:55.7033,lon:21.1443},
  {id:'siauliai',name:'Šiauliai',lat:55.9349,lon:23.3137},
  {id:'panevezys',name:'Panevėžys',lat:55.7333,lon:24.3589},
  {id:'utena',name:'Utena',lat:55.4976,lon:25.5992},
  {id:'telsiai',name:'Telšiai',lat:55.9814,lon:22.2474},
  {id:'taurage',name:'Tauragė',lat:55.2522,lon:22.2897},
  {id:'alytus',name:'Alytus',lat:54.3964,lon:24.0414},
  {id:'marijampole',name:'Marijampolė',lat:54.5599,lon:23.3541},
  {id:'birzai',name:'Biržai',lat:56.2,lon:24.75},
  {id:'rokiskis',name:'Rokiškis',lat:55.9587,lon:25.5892},
];
import {lithuania} from './geo';
import {lang} from '../i18n';
import {canonicalZone} from '../format';
/** Lithuania as polygons: [0] mainland, [1] Curonian Spit (Natural Earth 1:10m). */
export const outlineParts = lithuania;
export const outline = lithuania[0];
/** Equirectangular projection true to scale at 55.3°N (Lithuania's middle latitude), in 800×600 map units. */
export const LON_SCALE = 112, LAT_SCALE = 112 / Math.cos(55.3 * Math.PI / 180), MAP_LON0 = 20.25, MAP_LAT0 = 56.84;
export const project = (lon: number, lat: number) => [(lon - MAP_LON0) * LON_SCALE, (MAP_LAT0 - lat) * LAT_SCALE];
export const unproject = (x: number, y: number) => ({lon: x / LON_SCALE + MAP_LON0, lat: MAP_LAT0 - y / LAT_SCALE});
const normalize = (value:string) => value.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase();
/** Lithuania and its edges: where the map, stations, roads and warnings have coverage. */
export const inLithuania=(p:{lat:number;lon:number})=>p.lat>53.85&&p.lat<56.5&&p.lon>20.9&&p.lon<26.9;
export const placeZone=(p:Place)=>canonicalZone(p.tz)??'Europe/Vilnius';
export function localPlaces(query: string) { return cities.filter(city => normalize(city.name).includes(normalize(query.trim()))); }
export async function searchPlaces(query: string, signal: AbortSignal): Promise<Place[]> {
  const params = new URLSearchParams({ name:query, count:'10', language:lang()==='lt'?'lt':'en' });
  const response = await fetch('https://geocoding-api.open-meteo.com/v1/search?' + params, {signal});
  if (!response.ok) throw new Error('Search is unavailable');
  const data = await response.json() as {results?: {id:number;name:string;latitude:number;longitude:number;admin1?:string;country?:string;country_code?:string;timezone?:string}[]};
  const known = localPlaces(query);
  return [...known, ...(data.results ?? []).filter(result => !known.some(city => Math.hypot(city.lat-result.latitude,city.lon-result.longitude)<0.12)).map(result => {const home=result.country_code==='LT';return {id:String(result.id),name:result.name,lat:result.latitude,lon:result.longitude,region:home?result.admin1:[result.admin1,result.country].filter(Boolean).join(', '),...(home||!canonicalZone(result.timezone)?{}:{tz:canonicalZone(result.timezone),country:result.country})};})
    // Lithuanian places first: they get the full map and live coverage.
    .sort((a,b)=>Number(Boolean(a.tz))-Number(Boolean(b.tz)))].slice(0,8);
}
