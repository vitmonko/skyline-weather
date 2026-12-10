/** Past 1 hour of precipitation radar (RainViewer, free tier: Universal Blue colours, zoom ≤ 7). */
export interface RadarFrame { time:number; path:string; }
export interface RadarSet { host:string; frames:RadarFrame[]; }

export async function fetchRadar(signal:AbortSignal):Promise<RadarSet>{
  const response=await fetch('https://api.rainviewer.com/public/weather-maps.json',{signal});
  if(!response.ok)throw new Error('Radar unavailable');
  const json=await response.json() as {host?:string;radar?:{past?:RadarFrame[]}};
  const frames=(json.radar?.past??[]).filter(f=>typeof f.time==='number'&&typeof f.path==='string');
  if(!json.host||!frames.length)throw new Error('Radar unavailable');
  // The last hour, 10-minute steps: enough to see movement while staying well inside the rate limit.
  return {host:json.host,frames:frames.slice(-7)};
}

export const RADAR_ZOOM=7;
/** The radar image covers Lithuania with a margin (lon/lat). */
export const RADAR_BOUNDS={west:20.6,east:27.0,south:53.6,north:56.7};
const tileX=(lon:number)=>(lon+180)/360*2**RADAR_ZOOM;
const tileY=(lat:number)=>{const r=lat*Math.PI/180;return (1-Math.log(Math.tan(r)+1/Math.cos(r))/Math.PI)/2*2**RADAR_ZOOM;};
export const radarTiles={x0:Math.floor(tileX(RADAR_BOUNDS.west)),x1:Math.floor(tileX(RADAR_BOUNDS.east)),y0:Math.floor(tileY(RADAR_BOUNDS.north)),y1:Math.floor(tileY(RADAR_BOUNDS.south))};
/** Pixel position (256 px tiles) inside the tile mosaic. */
export const mosaicX=(lon:number)=>(tileX(lon)-radarTiles.x0)*256;
export const mosaicY=(lat:number)=>(tileY(lat)-radarTiles.y0)*256;
export const tileUrl=(set:RadarSet,frame:RadarFrame,x:number,y:number)=>`${set.host}${frame.path}/256/${RADAR_ZOOM}/${x}/${y}/2/1_1.png`;

/**
 * Universal Blue draws the weakest echoes (below ~15 dBZ: drizzle, ground clutter) in translucent beige,
 * which reads as dirt on Skyline's dark map. Recolour them as a faint light blue so they sit in the rain scale.
 */
function soften(g:CanvasRenderingContext2D,w:number,h:number){
  let image:ImageData;
  try{image=g.getImageData(0,0,w,h);}catch{return;}
  const d=image.data;
  for(let i=0;i<d.length;i+=4){
    const a=d[i+3];
    if(a>0&&a<200&&d[i]-d[i+2]>12){d[i]=136;d[i+1]=221;d[i+2]=238;d[i+3]=Math.round(a*.6);}
  }
  g.putImageData(image,0,0);
}

const mosaics=new Map<string,Promise<HTMLCanvasElement>>();
/** Loads one frame's tiles into a single canvas (cached). Failed tiles are left transparent. */
export function loadMosaic(set:RadarSet,frame:RadarFrame):Promise<HTMLCanvasElement>{
  const hit=mosaics.get(frame.path);if(hit)return hit;
  const {x0,x1,y0,y1}=radarTiles;
  const canvas=document.createElement('canvas');canvas.width=(x1-x0+1)*256;canvas.height=(y1-y0+1)*256;
  const g=canvas.getContext('2d')!;
  const jobs:Promise<void>[]=[];
  for(let x=x0;x<=x1;x++)for(let y=y0;y<=y1;y++)jobs.push(new Promise(resolve=>{
    const img=new Image();img.decoding='async';img.crossOrigin='anonymous';
    img.onload=()=>{g.drawImage(img,(x-x0)*256,(y-y0)*256);resolve();};
    img.onerror=()=>resolve();
    img.src=tileUrl(set,frame,x,y);
  }));
  const promise=Promise.all(jobs).then(()=>{soften(g,canvas.width,canvas.height);return canvas;});
  mosaics.set(frame.path,promise);
  if(mosaics.size>12)mosaics.delete(mosaics.keys().next().value!);
  return promise;
}
