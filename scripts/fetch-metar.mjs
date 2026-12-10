// Fetches the latest METAR and TAF for Lithuania's passenger airports from the NOAA Aviation Weather Center
// and writes public/data/metar.json. Run by the Pages workflow, because aviationweather.gov does not allow
// requests from browsers.
import {mkdir, writeFile} from 'node:fs/promises';

const ids = ['EYVI', 'EYKA', 'EYPA'];
const url = 'https://aviationweather.gov/api/data/metar?format=json&taf=true&ids=' + ids.join(',');
let rows;
for (let attempt = 1; attempt <= 3; attempt++) {
  try {
    const response = await fetch(url, {headers: {'User-Agent': 'skyline-weather (github.com/vitmonko/skyline-weather)'}, signal: AbortSignal.timeout(15000)});
    if (!response.ok) throw new Error('HTTP ' + response.status);
    rows = await response.json();
    break;
  } catch (error) {
    if (attempt === 3) throw error;
    await new Promise(resolve => setTimeout(resolve, attempt * 2000));
  }
}
const num = value => (typeof value === 'number' && Number.isFinite(value) ? value : undefined);
// Visibility in metres from the raw report (the JSON gives statute miles, capped as "6+").
function visibility(raw) {
  if (/\bCAVOK\b/.test(raw)) return 10000;
  const match = raw.match(/\s(\d{4})(?:NDV)?\s/);
  return match ? Number(match[1]) : undefined;
}
const reports = rows.filter(r => r && typeof r.rawOb === 'string').map(r => {
  const clouds = (Array.isArray(r.clouds) ? r.clouds : []).map(c => ({cover: String(c.cover), base: num(c.base)}));
  const ceiling = clouds.filter(c => ['BKN', 'OVC', 'OVX', 'VV'].includes(c.cover) && c.base !== undefined).map(c => c.base).sort((a, b) => a - b)[0];
  return {
    icao: r.icaoId, obsTime: r.obsTime, raw: r.rawOb, taf: typeof r.rawTaf === 'string' ? r.rawTaf : undefined,
    category: typeof r.fltCat === 'string' ? r.fltCat : undefined,
    temp: num(r.temp), dew: num(r.dewp), wdir: r.wdir === 'VRB' ? 'VRB' : num(r.wdir), wspd: num(r.wspd), wgst: num(r.wgst),
    qnh: num(r.altim), visibility: visibility(r.rawOb), ceiling, clouds, wx: typeof r.wxString === 'string' ? r.wxString : undefined,
  };
});
if (!reports.length) throw new Error('No METAR reports');
await mkdir('public/data', {recursive: true});
await writeFile('public/data/metar.json', JSON.stringify({fetched: Math.floor(Date.now() / 1000), reports}));
console.log('METAR: wrote', reports.map(r => r.icao).join(', '));
