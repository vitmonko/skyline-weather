// Fetches active weather warnings for Lithuania (issued by LHMT) from MeteoAlarm and writes a compact
// public/data/warnings.json. Run by the Pages workflow, because feeds.meteoalarm.org does not allow
// requests from browsers.
import {mkdir, writeFile} from 'node:fs/promises';

const url = 'https://feeds.meteoalarm.org/api/v1/warnings/feeds-lithuania';
import {readFile} from 'node:fs/promises';
// `node scripts/fetch-warnings.mjs feed.json` reads a saved feed instead (for testing).
let feed = process.argv[2] ? JSON.parse(await readFile(process.argv[2], 'utf8')) : undefined;
for (let attempt = 1; !feed && attempt <= 3; attempt++) {
  try {
    const response = await fetch(url, {headers: {'User-Agent': 'skyline-weather (github.com/vitmonko/skyline-weather)'}, signal: AbortSignal.timeout(20000)});
    if (!response.ok) throw new Error('HTTP ' + response.status);
    feed = await response.json();
    break;
  } catch (error) {
    if (attempt === 3) throw error;
    await new Promise(resolve => setTimeout(resolve, attempt * 2000));
  }
}
if (!Array.isArray(feed?.warnings)) throw new Error('Unexpected MeteoAlarm feed');
const unix = text => Math.floor(Date.parse(text) / 1000);
const now = Number(process.env.NOW) || Math.floor(Date.now() / 1000);
const alerts = feed.warnings.map(w => w.alert).filter(a => a && a.status === 'Actual');
// A message that a later Update or Cancel refers to has been superseded.
const superseded = new Set(alerts.flatMap(a => (a.references ?? '').split(/\s+/).map(r => r.split(',')[1]).filter(Boolean)));
const text = info => info && {event: info.event, headline: info.headline, description: info.description, instruction: info.instruction};
const warnings = alerts.flatMap(a => {
  if (a.msgType === 'Cancel' || superseded.has(a.identifier)) return [];
  const info = a.info ?? [];
  const en = info.find(i => i.language === 'en-GB') ?? info[0];
  const lt = info.find(i => i.language === 'lt-LT');
  if (!en || (en.responseType ?? []).includes('AllClear')) return [];
  const params = Object.fromEntries((en.parameter ?? []).map(p => [p.valueName, String(p.value)]));
  const level = parseInt(params.awareness_level, 10);
  const type = parseInt(params.awareness_type, 10);
  const expires = unix(en.expires);
  if (!(level >= 2) || !(expires > now)) return [];
  return [{
    id: a.identifier, level, type, sent: unix(a.sent), onset: unix(en.onset ?? en.effective), expires,
    areas: (en.area ?? []).flatMap(area => (area.geocode ?? []).filter(g => g.valueName === 'EMMA_ID').map(g => g.value)),
    en: text(en), lt: text(lt),
  }];
}).sort((a, b) => b.level - a.level || a.onset - b.onset);
await mkdir('public/data', {recursive: true});
await writeFile('public/data/warnings.json', JSON.stringify({fetched: now, warnings}));
console.log('Warnings: wrote', warnings.length, 'active of', alerts.length, 'messages');
