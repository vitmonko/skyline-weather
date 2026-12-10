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
      hours:Array.from({length:48},(_,i)=>({time:base+i*3600,temp:temp+Math.round(Math.sin(i/4)*3-(i/31)),rain:index<6?Math.max(0, Math.sin((i+index)/5)*1.5):0,snow:index>=4?Math.max(0,Math.sin((i+index)/4)*0.8):0,pop:Math.round(20+Math.abs(Math.sin(i/5))*62),code:i%7>3?61:code})),
      days:Array.from({length:10},(_,i)=>({time:sampleTime+i*86400,min:temp-6+Math.round(Math.sin(i)*4),max:temp+1+Math.round(Math.cos(i)*3),pop:[42,70,65,20,15,40,47,50,21,17][i],code:[code,61,71,2,0,3,61,3,2,0][i],sunrise:sampleTime+i*86400-12600,sunset:sampleTime+i*86400+14400,uv:1}))
    };
    return [city.id,forecast];
  }));
}
