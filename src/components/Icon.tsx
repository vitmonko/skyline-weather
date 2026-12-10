import type {Condition} from '../api/forecast';
const paths:Record<string,string>={
  logo:'M2 16c3.2 0 3.8-7 7-7 2.4 0 3.1 3.5 5.3 3.5 1.8 0 2.6-1.6 4.7-1.6H22M2 20c4 0 5-4 8-4 2 0 3 2 5 2h7M15 5h.01',
  cloud:'M6 17a4 4 0 1 1 1.1-7.8 5.2 5.2 0 0 1 10.1 1.3A3.3 3.3 0 1 1 18 17Z',
  clear:'M12 2v2m0 16v2M2 12h2m16 0h2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M4.9 19.1l1.4-1.4m11.4-11.4 1.4-1.4M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
  moon:'M20 15.4A8.4 8.4 0 0 1 8.6 4 8.4 8.4 0 1 0 20 15.4Z',
  rain:'M6 15a4 4 0 1 1 1.1-7.8 5.2 5.2 0 0 1 10.1 1.3A3.3 3.3 0 1 1 18 15ZM8 18l-1 3m6-3-1 3m6-3-1 3',
  snow:'M6 14a4 4 0 1 1 1.1-7.8 5.2 5.2 0 0 1 10.1 1.3A3.3 3.3 0 1 1 18 14ZM7 18h.01m5 3h.01m5-3h.01',
  fog:'M6 13a3.5 3.5 0 0 1 1-6.8 5 5 0 0 1 9.6 1.3 2.8 2.8 0 0 1 2.4 5.1M3 16h18M6 20h12',
  storm:'M6 15a4 4 0 1 1 1.1-7.8 5.2 5.2 0 0 1 10.1 1.3A3.3 3.3 0 1 1 18 15h-2m-3-3-3 5h4l-3 5',
  search:'M15.5 9.5a6 6 0 1 1-12 0 6 6 0 0 1 12 0Zm-1.7 4.3L20 20',
  settings:'M4 6h16M4 12h16M4 18h16M8 4v4m8 2v4m-6 2v4',
  pin:'M19 10c0 5-7 10-7 10s-7-5-7-10a7 7 0 1 1 14 0Zm-5 0a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z',
  temp:'M10 14.5V5a2 2 0 0 1 4 0v9.5a4 4 0 1 1-4 0ZM12 10v7',
  drop:'M12 3s-6 7-6 11a6 6 0 0 0 12 0c0-4-6-11-6-11Z',
  play:'m9 5 11 7-11 7Z',
  pause:'M9 5v14m6-14v14',
  clock:'M12 7v5l3 2m6-2a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
  calendar:'M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Zm2-2v5m10-5v5M3 10h18',
  wind:'M3 8h13a2.5 2.5 0 1 0-2.5-2.5M3 12h17a2 2 0 1 1-2 2M3 16h9a2 2 0 1 1-2 2',
  arrow:'M12 20V4m-5 5 5-5 5 5',
  eye:'M2 12s4-6 10-6 10 6 10 6-4 6-10 6-10-6-10-6Zm13 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  gauge:'M4 18a9 9 0 1 1 16 0H4Zm8-3 4-5',
  star:'m12 3 2.7 5.6 6.3.8-4.6 4.4 1.1 6.2-5.5-2.9L6.5 20l1.1-6.2L3 9.4l6.3-.8Z',
  close:'m6 6 12 12M18 6 6 18',
  refresh:'M20 7v5h-5m5 0a8 8 0 1 0-2 5',
  wave:'M2 8c2 0 2-2 4-2s2 2 4 2 2-2 4-2 2 2 4 2 2-2 4-2M2 13c2 0 2-2 4-2s2 2 4 2 2-2 4-2 2 2 4 2 2-2 4-2M2 18c2 0 2-2 4-2s2 2 4 2 2-2 4-2 2 2 4 2 2-2 4-2',
  spark:'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Zm7 11 .8 2.2L22 17l-2.2.8L19 20l-.8-2.2L16 17l2.2-.8L19 14Z',
  locate:'M12 2v4m0 12v4M2 12h4m12 0h4m-3 0a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-5 0a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z',
};
export function Icon({name,size=20,filled=false}:{name:string|Condition;size?:number;filled?:boolean}){
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill={filled?'currentColor':'none'} stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]??paths.cloud}/></svg>;
}
