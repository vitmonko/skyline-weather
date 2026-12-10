// Fetches the last 24 h of observations from every LHMT automatic weather station and writes a compact
// snapshot to public/data/lhmt-observations.json. Run by the Pages workflow (hourly and on every push),
// because api.meteo.lt does not allow requests from browsers.
// Data: Lithuanian Hydrometeorological Service under the Ministry of Environment, CC BY-SA 4.0.
import {mkdir, writeFile} from 'node:fs/promises';

const API = 'https://api.meteo.lt/v1';
const headers = {'User-Agent': 'skyline-weather (github.com/vitmonko/skyline-weather)'};
async function get(path) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const response = await fetch(API + path, {headers, signal: AbortSignal.timeout(15000)});
      if (response.ok) return await response.json();
      if (response.status < 500 && response.status !== 429) throw new Error(path + ' → HTTP ' + response.status);
    } catch (error) { if (attempt === 3) throw error; }
    await new Promise(resolve => setTimeout(resolve, attempt * 2000));
  }
}
const unix = text => Date.parse(text.replace(' ', 'T') + 'Z') / 1000;
const num = value => (typeof value === 'number' && Number.isFinite(value) ? value : null);

const list = await get('/stations');
const stations = [];
// The API allows 180 requests per minute; 6 at a time keeps well under that.
for (let i = 0; i < list.length; i += 6) {
  const batch = await Promise.allSettled(list.slice(i, i + 6).map(s => get('/stations/' + s.code + '/observations/latest')));
  batch.forEach((result, k) => {
    const meta = list[i + k];
    if (result.status !== 'fulfilled') { console.warn('skip', meta.code, result.reason?.message); return; }
    stations.push({
      code: meta.code, name: meta.name, lat: meta.coordinates.latitude, lon: meta.coordinates.longitude,
      obs: result.value.observations.map(o => ({
        t: unix(o.observationTimeUtc), temp: num(o.airTemperature), feels: num(o.feelsLikeTemperature),
        wind: num(o.windSpeed), gust: num(o.windGust), dir: num(o.windDirection), cloud: num(o.cloudCover),
        pressure: num(o.seaLevelPressure), rh: num(o.relativeHumidity), precip: num(o.precipitation),
        snow: num(o.snowDepth), cond: o.conditionCode ?? null,
      })),
    });
  });
}
if (stations.length < 10) throw new Error('Only ' + stations.length + ' stations fetched');
await mkdir('public/data', {recursive: true});
await writeFile('public/data/lhmt-observations.json', JSON.stringify({fetched: Math.floor(Date.now() / 1000), stations}));
console.log('LHMT: wrote', stations.length, 'of', list.length, 'stations');
