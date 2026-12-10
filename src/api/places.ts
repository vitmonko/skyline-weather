export interface Place { id: string; name: string; lat: number; lon: number; region?: string; }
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
export const outline = [[22.731099,54.327537],[22.651052,54.582741],[22.757764,54.856574],[22.315724,55.015299],[21.268449,55.190482],[21.0558,56.031076],[22.201157,56.337802],[23.878264,56.273671],[24.860684,56.372528],[25.000934,56.164531],[25.533047,56.100297],[26.494331,55.615107],[26.588279,55.167176],[25.768433,54.846963],[25.536354,54.282423],[24.450684,53.905702],[23.484128,53.912498],[23.243987,54.220567]];
export const project = (lon: number, lat: number) => [(lon - 20.25) * 112, (56.85 - lat) * 192];
const normalize = (value:string) => value.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase();
export function localPlaces(query: string) { return cities.filter(city => normalize(city.name).includes(normalize(query.trim()))); }
export async function searchPlaces(query: string, signal: AbortSignal): Promise<Place[]> {
  const params = new URLSearchParams({ name:query, count:'8', language:'en', countryCode:'LT' });
  const response = await fetch('https://geocoding-api.open-meteo.com/v1/search?' + params, {signal});
  if (!response.ok) throw new Error('Search is unavailable');
  const data = await response.json() as {results?: {id:number;name:string;latitude:number;longitude:number;admin1?:string}[]};
  const known = localPlaces(query);
  return [...known, ...(data.results ?? []).filter(result => !known.some(city => Math.hypot(city.lat-result.latitude,city.lon-result.longitude)<0.12)).map(result => ({id:String(result.id),name:result.name,lat:result.latitude,lon:result.longitude,region:result.admin1}))].slice(0,8);
}
