import {amount} from '../format';
import {capital,t} from '../i18n';

/** Precipitation across the forecast points. Only points with known amounts count; the rest are named as unavailable,
 *  so a partial feed never reads as dry everywhere. */
export function summarizePrecip(readings:{name:string;rain:number;snow:number;precipKnown:boolean}[]){
  if(!readings.length)return '';
  const valid=readings.filter(r=>r.precipKnown),missing=readings.length-valid.length;
  if(!valid.length)return t('Precipitation unavailable at all {n} forecast locations.',{n:readings.length});
  const gap=missing?' '+t('Precipitation unavailable at {k} of {n} locations.',{k:missing,n:readings.length}):'';
  const rain=valid.filter(r=>r.rain>=0.1).sort((a,b)=>b.rain-a.rain),snow=valid.filter(r=>r.snow>=0.1).sort((a,b)=>b.snow-a.snow);
  if(!rain.length&&!snow.length)return missing?t('Dry at {k} of {n} forecast locations.',{k:valid.length,n:readings.length})+gap:t('Dry at all {n} forecast locations.',{n:valid.length});
  const parts=[];
  if(rain.length)parts.push(t('Rain at {k} of {n} locations, heaviest in {a} ({v})',{k:rain.length,n:readings.length,a:rain[0].name,v:amount(rain[0].rain,'mm')}));
  if(snow.length)parts.push(t('snow at {k}, heaviest in {a} ({v})',{k:snow.length,a:snow[0].name,v:amount(snow[0].snow,'cm')}));
  const text=parts.join('; ');return capital(text)+'.'+gap;
}
