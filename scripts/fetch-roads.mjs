// Fetches the latest reading of every road weather station on national roads from eismoinfo.lt
// (Lithuanian Transport Administration) and writes public/data/roads.json. Run by the Pages workflow.
// The API is open to browsers, but reading 170 stations one by one is better done once per hour here
// than by every visitor.
import {mkdir, writeFile} from 'node:fs/promises';

const API = 'https://eismoinfo.lt/eismoinfo-backend-v2';
const headers = {'User-Agent': 'skyline-weather (github.com/vitmonko/skyline-weather)'};
async function get(path) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const response = await fetch(API + path, {headers, signal: AbortSignal.timeout(15000)});
      if (response.ok) return await response.json();
      if (response.status < 500 && response.status !== 429) throw new Error(path + ' → HTTP ' + response.status);
    } catch (error) { if (attempt === 3) throw error; }
    await new Promise(resolve => setTimeout(resolve, attempt * 1500));
  }
}
// "2026-12-10 21:40" is Vilnius wall-clock time.
function vilnius(text) {
  const [d, t] = text.split(' ');
  const guess = Date.parse(d + 'T' + t + ':00Z');
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {timeZone: 'Europe/Vilnius', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'}).formatToParts(guess).map(p => [p.type, p.value]));
  const offset = Date.parse(`${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:00Z`) - guess;
  return Math.floor((guess - offset) / 1000);
}
const num = v => (typeof v === 'number' && Number.isFinite(v) ? v : null);
/** Surface condition → ice | snow | frost | freezing | wet | dry | unknown (statuses come in English or Lithuanian). */
function surface(status, temp, friction) {
  const s = (status || '').toLowerCase();
  if (/ledas|ice|plikled|apled/.test(s) || (friction !== null && friction < 0.3)) return 'ice';
  if (/sniegas|snow|slush|pažliug|šlapdrib/.test(s)) return 'snow';
  if (/šerkšn|frost|hoar|rime/.test(s)) return 'frost';
  // A wet surface at or below 0° can freeze at any moment.
  if (/šlap|wet|drėgn|moist|damp/.test(s)) return temp !== null && temp <= 0 ? 'freezing' : 'wet';
  if (/saus|dry/.test(s)) return 'dry';
  return 'unknown';
}

const layers = await get('/layer-static-features/OSI');
const devices = layers.flatMap(l => l.features).filter(f => f.id.startsWith('WD:') && f.details !== false);
const now = Math.floor(Date.now() / 1000);
const stations = [];
for (let i = 0; i < devices.length; i += 6) {
  const batch = await Promise.allSettled(devices.slice(i, i + 6).map(d => get('/feature-info/OSI/' + d.id + '?id=-1&returnIcon=true')));
  batch.forEach((result, k) => {
    const device = devices[i + k];
    const w = result.status === 'fulfilled' ? result.value?.info?.[0]?.weatherConditionInfo : undefined;
    if (!w?.collectionDate) return;
    const t = vilnius(w.collectionDate);
    if (now - t > 3 * 3600) return; // stale device
    const [lat, lon] = device.points[0].point;
    const surfaceTemp = num(w.roadTemperature), friction = num(w.adhesionCoefficient);
    stations.push({
      id: device.id, name: device.name.replace(/\s+/g, ' ').trim(), lat: Math.round(lat * 1e4) / 1e4, lon: Math.round(lon * 1e4) / 1e4, t,
      air: num(w.weatherTemperature), surface: surfaceTemp, dew: num(w.dewPoint), status: w.roadStatus || null,
      cat: surface(w.roadStatus, surfaceTemp, friction), friction, precip: w.precipitationType && w.precipitationType !== 'null' ? w.precipitationType : null,
      wind: num(w.averageWindSpeed), gust: num(w.maxWindSpeed),
    });
  });
}
if (stations.length < 20) throw new Error('Only ' + stations.length + ' road stations fetched');
await mkdir('public/data', {recursive: true});
await writeFile('public/data/roads.json', JSON.stringify({fetched: now, stations}));
console.log('Roads: wrote', stations.length, 'of', devices.length, 'stations');
