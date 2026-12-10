import type {Current,Day} from '../api/forecast';
import {weather} from '../api/forecast';
export const atmospheres={
  morning:['#c9dce7','#eaf1f2','#a8c4ce','#12625c'],
  noon:['#d4e5e9','#eef4f3','#b2cfd6','#12625c'],
  golden:['#e4d7bf','#f2ebe0','#cfb99f','#65511f'],
  overcast:['#d5e0e5','#edf2f2','#bccbd3','#12625c'],
  night:['#152637','#1e3341','#132231','#91ded2'],
  rain:['#aebfce','#d7e3e8','#839eaf','#174d63'],
  snow:['#dae6ee','#f0f3f5','#bed2df','#245878'],
  storm:['#223749','#314759','#1b2b3c','#9adbd8'],
} as const;
export type Atmosphere=keyof typeof atmospheres;
export function getAtmosphere(current?:Current,today?:Day):Atmosphere{
  if(!current)return 'overcast';
  const {kind}=weather(current.code);
  if(kind==='rain'||kind==='snow'||kind==='storm')return kind;
  if(!current.day)return 'night';
  if(kind==='cloud'||kind==='fog')return 'overcast';
  if(today && today.sunset-current.time<5400)return 'golden';
  if(today && current.time-today.sunrise<7200)return 'morning';
  return 'noon';
}
function luminance(hex:string){
  const [r,g,b]=(hex.match(/[\da-f]{2}/gi)??[]).map(part=>parseInt(part,16)/255).map(v=>v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4);
  return 0.2126*r+0.7152*g+0.0722*b;
}
export const isDark=(hex:string)=>luminance(hex)<0.32;
