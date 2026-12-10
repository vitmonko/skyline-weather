import {cities} from './places';
import type {Country, Forecast} from './forecast';
const sampleTime=Date.UTC(2026,11,10,10)/1000;
export function sampleCountry(scene=''):Country {
  const night=scene==='night';
  const base=sampleTime+(night?36000:0);
  return Object.fromEntries(cities.map((city,index)=>{
    const temp=[4,5,7,3,2,1,5,6,4,5,2,0][index];
    const code=scene==='rain'?61:night?0:3;
    const forecast:Forecast={
      current:{time:base,temp,feels:temp-4,code,day:!night,wind:17,direction:247,humidity:82,pressure:1018,visibility:16000},
      hours:Array.from({length:48},(_,i)=>({time:base+i*3600,temp:temp+Math.round(Math.sin(i/4)*3-(i/31)),rain:index<6?Math.max(0, Math.sin((i+index)/5)*1.5):0,snow:index>=4?Math.max(0,Math.sin((i+index)/4)*0.8):0,pop:Math.round(20+Math.abs(Math.sin(i/5))*62),code:i%7>3?61:code,gust:28+Math.round(Math.sin(i/3)*9),wind:Math.round(12+index*1.6+Math.sin(i/4+index)*6+(index===2?10:0)),windDir:Math.round((235+index*6+i*2.5)%360),dew:temp-3,cloud:70+Math.round(Math.sin(i/6)*25),snowDepth:index>=4?0.04:0,pressure:1018-i*0.35})),
      days:Array.from({length:10},(_,i)=>({time:sampleTime+i*86400,min:temp-6+Math.round(Math.sin(i)*4),max:temp+1+Math.round(Math.cos(i)*3),pop:[42,70,65,20,15,40,47,50,21,17][i],code:[code,61,71,2,0,3,61,3,2,0][i],sunrise:sampleTime+i*86400-12600,sunset:sampleTime+i*86400+14400,uv:1,sunshine:[1.2,0,0.4,3.1,4.6,2,0,0.8,2.5,4][i]*3600,daylight:(7*60+5-i*1.1)*60,precipSum:[1.2,6.4,4.1,0.3,0,1.5,3.2,2.2,0.2,0][i],gustMax:[38,52,46,30,24,35,44,40,29,22][i]}))
    };
    return [city.id,forecast];
  }));
}

import type {Ensemble} from './ensemble';
import type {Climate} from './climate';
import type {ObservationSet} from './observations';
import {models} from './ensemble';

/** Four model runs that scatter around the sample forecast, widening with lead time. */
export function sampleEnsemble(forecast:Forecast):Ensemble{
  return {models:models.map((m,k)=>({id:m.id,hours:forecast.hours.map((h,i)=>({time:h.time,temp:h.temp+Math.sin(i/5+k*1.7)*(0.4+i*0.035)+(k-1.5)*0.3,precip:Math.max(0,h.rain+h.snow*10/7+(k===2?0.2:k===3?-0.15:0)*Math.sin(i/3))}))}))};
}
export function sampleClimate():Climate{
  const days=Array.from({length:366},(_,d)=>{
    const season=Math.cos((d-200)/366*2*Math.PI);
    return {max:9.5+12.5*season,min:1.2+10*season,precip:1.6+0.6*Math.sin(d/366*2*Math.PI*2),recordMax:21+13*season,recordMaxYear:2000+(d*7)%25,recordMin:-15+15*season,recordMinYear:1995+(d*11)%30};
  });
  return {days,monthPrecip:[40,33,36,38,52,66,78,72,58,55,52,48]};
}
const sampleStations:[string,string,number,number][]=[
  ['vilniaus-ams','Vilniaus AMS',54.626,25.107],['kauno-ams','Kauno AMS',54.884,23.836],['klaipedos-ams','Klaipėdos AMS',55.731,21.091],
  ['nidos-ams','Nidos AMS',55.302,21.006],['siauliu-ams','Šiaulių AMS',55.942,23.326],['panevezio-ams','Panevėžio AMS',55.738,24.416],
  ['utenos-ams','Utenos AMS',55.511,25.609],['zarasu-ams','Zarasų AMS',55.733,26.247],['alytaus-ams','Alytaus AMS',54.412,24.063],
  ['taurages-ams','Tauragės AMS',55.249,22.29],['birzu-ams','Biržų AMS',56.197,24.769],['varenos-ams','Varėnos AMS',54.243,24.553],
];
export function sampleObservations(scene=''):ObservationSet{
  const end=sampleTime+(scene==='night'?36000:0)-3600;
  return {fetched:end+1500,stations:sampleStations.map(([code,name,lat,lon],k)=>({code,name,lat,lon,obs:Array.from({length:24},(_,i)=>{
    const base=[3.2,4.4,6.1,6.8,2.6,1.9,0.8,-0.6,3.4,5.2,1.1,2.4][k];
    return {t:end-(23-i)*3600,temp:Math.round((base+Math.sin(i/4)*1.6-1)*10)/10,feels:Math.round((base-4)*10)/10,wind:3+k%4,gust:7+(k*3)%9+(i%5),dir:240,cloud:90,pressure:1019-i*0.2,rh:84,precip:scene==='rain'&&i>16?0.4:i%9===0?0.2:0,snow:k>=6?2:0,cond:scene==='rain'?'light-rain':'cloudy'};
  })}))};
}

import type {Sea} from './marine';
import {seaPoints} from './marine';
export function sampleSea():Sea{
  return {points:seaPoints.map((p,k)=>({id:p.id,name:p.name,note:p.note,hours:Array.from({length:72},(_,i)=>{
    const lagoon=p.id==='lagoon';
    const wave=lagoon?0.35+0.25*Math.sin(i/7):0.9+0.8*Math.sin((i+6)/9)+k*0.12;
    return {time:sampleTime-12*3600+i*3600,wave:Math.round(Math.max(0.1,wave)*100)/100,dir:235+k*4+Math.round(Math.sin(i/10)*25),period:lagoon?2.4:4.6+Math.sin(i/9)*0.9,swell:lagoon?0:Math.max(0,wave*0.6),sst:lagoon?3.4:[6.4,7.2,6.8][k],level:0.18+0.22*Math.sin(i/11)};
  })}))};
}

/** Demo 2-hour nowcast: rain arriving in about half an hour in the rain scene, dry otherwise. */
export function sampleNowcast(now:number,scene:string){
  const start=now-now%900;
  return Array.from({length:9},(_,i)=>({time:start+i*900,precip:scene==='rain'&&i>=2?[0,0,0.2,0.6,1.1,1.4,0.9,0.5,0.3][i]:0,snow:0,code:scene==='rain'&&i>=2?61:3}));
}
