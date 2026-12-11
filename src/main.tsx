import {SectionNav} from './components/SectionNav';
import {BestTime} from './components/BestTime';
import {useCallback,useEffect,useMemo,useRef,useState,type CSSProperties} from 'react';
import {createRoot} from 'react-dom/client';
import {MotionConfig,motion} from 'framer-motion';
import {fetchAir,fetchCountry,fetchNowcast,fetchPlace} from './api/forecast';
import {cities,inLithuania,placeZone,type Place} from './api/places';
import {sampleClimate,sampleCountry,sampleEnsemble,sampleObservations,sampleSea,sampleNowcast} from './api/sample';
import {fetchMarine} from './api/marine';
import {agreement,fetchEnsemble} from './api/ensemble';
import {fetchClimate,type Climate} from './api/climate';
import {fetchObservations} from './api/observations';
import {ClimatePanel,ModelsPanel,NationalPanel,SeaPanel} from './components/InsightPanels';
import {nextHours} from './api/forecast';
import {setLang,t,type Lang} from './i18n';
import {pointName} from './components/WeatherMap';
import {Seasons} from './components/Seasons';
import {AirportPopup} from './components/AirportPopup';
import {fetchMetars,type Airport} from './api/airports';
import {Today} from './components/Today';
import {countyAt,fetchWarnings,SEA_AREA,warningsFor} from './api/warnings';
import {fetchRadar} from './api/radar';
import {fetchRoads,roadsAround} from './api/roads';
import {AdvicePopup} from './components/AdvicePopup';
import {hourAt} from './api/marine';
import {Details,DailyList,HourlyStrip} from './components/ForecastPanels';
import {Icon} from './components/Icon';
import {SearchSheet,SettingsSheet} from './components/SearchSheet';
import {WeatherMap,defaultMapOptions,type Layer,type MapOptions} from './components/WeatherMap';
import {ago,canonicalZone,HOME_ZONE,setZone,staleAfterMinutes,zone} from './format';
import {useForecast} from './hooks/useForecast';
import {useSettings,useStored} from './hooks/useSettings';
import {atmospheres,getAtmosphere,isDark} from './theme/atmospheres';
import './style.css';

const demoSetting=new URLSearchParams(location.search).get('demo');
const demo=demoSetting&&['light','dark','rain','night'].includes(demoSetting)?demoSetting:null;
const sample=demo?sampleCountry(demo):undefined;
const sampleObs=demo?sampleObservations(demo):undefined;
/** Shareable state: ?city=<id> for mapped cities, plus name/lat/lon for searched places, and ?layer=precipitation. */
function placeFromUrl(params:URLSearchParams):Place|null{
  const id=params.get('city');
  if(!id)return null;
  const mapped=cities.find(city=>city.id===id);
  if(mapped)return mapped;
  const name=params.get('name'),lat=Number(params.get('lat')),lon=Number(params.get('lon')),tz=canonicalZone(params.get('tz'));
  if(!name||!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180)return null;
  return {id,name,lat,lon,...(tz&&!inLithuania({lat,lon})?{tz,country:params.get('country')??undefined}:{})};
}
const initialParams=new URLSearchParams(location.search);
const urlPlace=placeFromUrl(initialParams);
const layerParam=initialParams.get('layer');
const urlLayer:Layer|null=(['precipitation','temperature','wind','live','radar','roads'] as const).find(l=>l===layerParam)??null;

const urlLang=initialParams.get('lang');
const atParam=Number(initialParams.get('at'));
const urlTime=Number.isFinite(atParam)&&atParam>1e9?Math.floor(atParam/600)*600:null;
function App(){
  const [settings,setSettings]=useSettings();
  // Language: ?lang= overrides once, otherwise the stored setting (defaults to the browser language).
  const [langOverride,setLangOverride]=useState<Lang|null>(urlLang==='lt'||urlLang==='en'?urlLang:null);
  const lang:Lang=langOverride??settings.lang??'en';
  setLang(lang);
  const setLanguage=(next:Lang)=>{setLangOverride(null);setSettings({...settings,lang:next});};
  const [storedSelected,setSelected]=useStored<Place>(demo?'demo-selected':'selected',urlPlace??cities[0]);
  const [urlOverride,setUrlOverride]=useState(urlPlace);
  const rawSelected=urlOverride??storedSelected;
  // Tapped points keep their distance/bearing so their name follows the language.
  const selected=useMemo(()=>rawSelected.rel?{...rawSelected,name:pointName(rawSelected.rel)}:rawSelected,[rawSelected,lang]);
  // Every time on the page is in the selected place's own time zone (Lithuania for Lithuanian places).
  setZone(placeZone(selected));
  const covered=inLithuania(selected);
  const choose=useCallback((place:Place)=>{setUrlOverride(null);setSelected(place);},[setSelected]);
  const [adviceOpen,setAdviceOpen]=useState(false);
  const [airport,setAirport]=useState<Airport|null>(null);
  // Choosing a place on the map selects it; recommendations are one tap away on the place and Today cards.
  const pick=choose;
  const [mapTime,setMapTime]=useState<number|null>(urlTime);
  const [layer,setLayer]=useState<Layer>(urlLayer??(demo==='rain'?'precipitation':'temperature'));
  const [saved,setSaved]=useStored<Place[]>(demo?'demo-favorites':'favorites',[]);
  const [refresh,setRefresh]=useState(0);
  const [mapOptions,setMapOptions]=useStored<MapOptions>('map-options',defaultMapOptions);
  const [minutes,setMinutes]=useState(Date.now());
  const [online,setOnline]=useState(navigator.onLine);
  const [sheet,setSheet]=useState<'search'|'settings'|null>(null);
  const [systemDark,setSystemDark]=useState(()=>matchMedia('(prefers-color-scheme: dark)').matches);
  const [air,setAir]=useState<{id:string;value:number|null}>({id:'',value:null});
  const touch=useRef<{x:number;y:number}|null>(null);
  const [pull,setPull]=useState(0);
  const isMapped=cities.some(city=>city.id===selected.id);
  const countryState=useForecast('country-v3',demo?null:fetchCountry,refresh);
  const placeRequest=useCallback((signal:AbortSignal)=>fetchPlace(selected,signal),[selected]);
  const local=useForecast('place-v4-'+selected.id+'@'+placeZone(selected),demo||isMapped?null:placeRequest,refresh);
  const country=sample??countryState.cache?.data;
  const ensembleRequest=useCallback((signal:AbortSignal)=>fetchEnsemble(selected,signal),[selected]);
  const ensembleState=useForecast('models-v2-'+selected.id+'@'+placeZone(selected),demo?null:ensembleRequest,refresh);
  const observationState=useForecast('lhmt-v1',demo?null:fetchObservations,refresh);
  const marineState=useForecast('marine-v1',demo?null:fetchMarine,refresh);
  const metarState=useForecast('metar-v1',fetchMetars,refresh);
  const warningState=useForecast('warnings-v1',fetchWarnings,refresh);
  const radarState=useForecast('radar-v1',fetchRadar,refresh);
  const roadState=useForecast('roads-v1',fetchRoads,refresh);
  const nowcastRequest=useCallback((signal:AbortSignal)=>fetchNowcast(selected,signal),[selected]);
  const nowcastState=useForecast('nowcast-v2-'+selected.id+'@'+placeZone(selected),demo?null:nowcastRequest,refresh);
  const [climate,setClimate]=useState<{id:string;data?:Climate;phase:'loading'|'ready'|'error'}>({id:'',phase:'loading'});
  const forecast=isMapped?country?.[selected.id]:local.cache?.data;
  const ensemble=demo?(forecast?sampleEnsemble(forecast):undefined):ensembleState.cache?.data;
  const nowSeconds=demo?(forecast?.current.time??0):Math.floor(minutes/1000);
  const county=useMemo(()=>covered?countyAt(selected.lat,selected.lon):undefined,[selected,covered]);
  // Coastal (Klaipėda county) places also show the Baltic Sea and Curonian Lagoon warnings.
  const placeWarnings=useMemo(()=>{
    const at=nowSeconds||Math.floor(minutes/1000), set=warningState.cache?.data;
    const list=[...warningsFor(set,county,at),...(county==='LT003'?warningsFor(set,SEA_AREA,at):[])];
    return list.filter((w,i)=>list.findIndex(x=>x.id===w.id)===i);
  },[warningState.cache,county,nowSeconds,minutes]);
  const modelAgreement=ensemble?agreement(ensemble,nowSeconds,24):null;
  const modelBand=ensemble?agreement(ensemble,nowSeconds,48)?.band:undefined;
  const observations=sampleObs??observationState.cache?.data;
  const sea=demo?sampleSea():marineState.cache?.data;
  const seaKlaipeda=sea?.points.find(p=>p.id==='klaipeda');
  const seaSst=seaKlaipeda?hourAt(seaKlaipeda,nowSeconds||Math.floor(minutes/1000))?.sst:undefined;
  const seaWater=seaSst!=null?{water:seaSst}:undefined;
  const coastHour=country?.klaipeda?nextHours(country.klaipeda,1,nowSeconds)[0]:undefined;
  const coastWind=coastHour?.wind!==undefined&&coastHour.windDir!==undefined?{speed:coastHour.wind,dir:coastHour.windDir,gust:coastHour.gust,air:coastHour.temp}:undefined;
  const atmosphere=getAtmosphere(forecast?.current,forecast?.days[0]);
  const effectiveTheme=demo==='dark'||demo==='night'?'dark':demo?'light':settings.theme;
  const natural=atmospheres[atmosphere];
  const wantsDark=effectiveTheme==='dark'||(effectiveTheme==='auto'&&systemDark);
  const palette=wantsDark&&!isDark(natural[0])?atmospheres.night:effectiveTheme==='light'&&isDark(natural[0])?atmospheres.overcast:natural;
  const dark=isDark(palette[0]);
  const updated=(isMapped?countryState.cache:local.cache)?.updated;
  const age=updated?Math.max(0,Math.floor((minutes-updated)/60000)):0;
  const stale=!demo&&Boolean(updated)&&age>=staleAfterMinutes;
  const now=demo?undefined:Math.floor(minutes/1000);
  const retry=useCallback(()=>{setMinutes(Date.now());setRefresh(value=>value+1);},[]);
  const countryError=countryState.phase==='error';
  const placeError=!isMapped&&local.phase==='error';
  useEffect(()=>{
    const media=matchMedia('(prefers-color-scheme: dark)');
    const onTheme=()=>setSystemDark(media.matches);
    const onOnline=()=>{setOnline(true);retry();};
    const onOffline=()=>setOnline(false);
    const timer=window.setInterval(()=>setMinutes(Date.now()),30000);
    media.addEventListener('change',onTheme);
    window.addEventListener('online',onOnline);
    window.addEventListener('offline',onOffline);
    return ()=>{clearInterval(timer);media.removeEventListener('change',onTheme);window.removeEventListener('online',onOnline);window.removeEventListener('offline',onOffline);};
  },[retry]);
  useEffect(()=>{
    const params=new URLSearchParams(location.search);
    for(const key of ['city','name','lat','lon','tz','country','layer','lang','at'])params.delete(key);
    if(lang!==(settings.lang??'en'))params.set('lang',lang);
    if(selected.id!==cities[0].id||urlPlace)params.set('city',selected.id);
    if(!cities.some(city=>city.id===selected.id)){params.set('name',selected.name);params.set('lat',String(selected.lat));params.set('lon',String(selected.lon));if(selected.tz){params.set('tz',selected.tz);if(selected.country)params.set('country',selected.country);}}
    if(layer!=='temperature')params.set('layer',layer);
    if(mapTime!==null)params.set('at',String(mapTime));
    const query=params.toString();
    history.replaceState(null,'',location.pathname+(query?'?'+query:'')+location.hash);
  },[selected,layer,lang,settings.lang,mapTime]);
  useEffect(()=>{
    if(demo){setClimate({id:selected.id,data:sampleClimate(),phase:'ready'});return;}
    const controller=new AbortController();
    setClimate(previous=>previous.id===selected.id?previous:{id:selected.id,phase:'loading'});
    fetchClimate(selected,controller.signal).then(data=>{if(!controller.signal.aborted)setClimate({id:selected.id,data,phase:'ready'});}).catch(()=>{if(!controller.signal.aborted)setClimate({id:selected.id,phase:'error'});});
    return ()=>controller.abort();
  },[selected]);
  useEffect(()=>{
    if(demo)return;
    const controller=new AbortController();
    fetchAir(selected,controller.signal).then(value=>{if(!controller.signal.aborted)setAir({id:selected.id,value});}).catch(()=>{});
    return ()=>controller.abort();
  },[selected,refresh]);
  const status=demo?t('Sample forecast'):!online?t('Offline'):updated?t('Updated {age}',{age:ago(age)}):countryError||placeError?t('Forecast unavailable'):t('Updating forecast');
  const savedSelected=saved.some(place=>place.id===selected.id);
  function toggleSave(){setSaved(previous=>savedSelected?previous.filter(place=>place.id!==selected.id):[...previous,selected]);}
  // The map is Lithuania's: for a city elsewhere it shows Vilnius, in Lithuanian time.
  const mapPlace=covered?selected:cities[0];
  const mapForecast=covered?forecast:country?.[cities[0].id];
  const mapSaved=saved.some(place=>place.id===mapPlace.id);
  function toggleMapSave(){if(covered)toggleSave();else setSaved(previous=>mapSaved?previous.filter(place=>place.id!==mapPlace.id):[...previous,mapPlace]);}
  // Problems with the selected place's forecast sit beside its heading; the map keeps its own (Lithuania) notice.
  const cityProblem=!demo&&(!online||stale||placeError||(covered&&countryError));
  const cityNotice=cityProblem?<div className="notice" role="status"><span>{stale?t('This forecast was last updated {age} and may be out of date.',{age:ago(age)})+' ':''}{!online?t('You’re offline.')+' ':''}{covered&&(countryError||!online)&&country?t('Showing the last saved map forecast.')+' ':''}{covered&&(countryError||!online)&&!country?t('The Lithuania forecast is unavailable.')+' ':''}{placeError?(forecast?t('Showing the last saved forecast: {name}.',{name:selected.name}):t('Forecast unavailable: {name}.',{name:selected.name})):''}</span><button onClick={retry}>{t('Retry')}</button></div>:undefined;
  const mapNotice=!demo&&(countryError||!online)?<div className="notice" role="status"><span>{!online?t('You’re offline.')+' ':''}{country?t('Showing the last saved map forecast.'):t('The Lithuania forecast is unavailable.')}</span><button onClick={retry}>{t('Retry')}</button></div>:undefined;
  return <MotionConfig reducedMotion="user">
    <div className="app" data-theme={dark?'dark':'light'} style={{'--sky-a':palette[0],'--sky-b':palette[1],'--sky-c':palette[2],'--accent':palette[3]} as CSSProperties}
      onTouchStart={event=>{if(window.scrollY===0&&!sheet)touch.current={x:event.touches[0].clientX,y:event.touches[0].clientY};}}
      onTouchMove={event=>{if(!touch.current)return;const dy=event.touches[0].clientY-touch.current.y;if(dy>0&&Math.abs(event.touches[0].clientX-touch.current.x)<40)setPull(Math.min(dy,90));}}
      onTouchEnd={()=>{if(pull>=72)retry();touch.current=null;setPull(0);}} onTouchCancel={()=>{touch.current=null;setPull(0);}}>
      <div className="ambience" aria-hidden="true"><div className="atmosphere"/>{(atmosphere==='rain'||atmosphere==='snow')&&<div className={'particles '+atmosphere}>{Array.from({length:12},(_,i)=><i key={i} style={{left:(i*23%100)+'%',animationDelay:-(i*1.7)+'s',animationDuration:(6+i%5)+'s'}}/>)}</div>}</div>
      {pull>24&&<div className="pull-status" role="status">{pull>=72?t('Release to refresh'):t('Pull to refresh')}</div>}
      <header className="top-bar">
        <a href="./" className="wordmark" aria-label={t('Skyline home')}><span className="brand-icon"><Icon name="logo" size={26}/></span><span>Skyline</span></a>
        <div className="top-actions"><button className="search-trigger" aria-label={t('Find a city')} onClick={()=>setSheet('search')}><Icon name="search" size={19}/><span>{t('Find a city')}</span></button><div className="lang-switch" role="group" aria-label={t('Language')}>{(['en','lt'] as const).map(code=><button key={code} lang={code} aria-pressed={lang===code} aria-label={code==='en'?'English':'Lietuvių'} onClick={()=>setLanguage(code)}>{code.toUpperCase()}</button>)}</div><button className="icon-button settings-trigger" aria-label={t('Settings')} onClick={()=>setSheet('settings')}><Icon name="settings" size={21}/></button></div>
      </header>
      {/* A city outside Lithuania leads with its own forecast, in reading order too; the Lithuania map follows as an overview. */}
      <div className={'page-flow'+(covered?'':' forecast-first')}>
{covered?<>
      <motion.div key="map" className="map-block" initial={{opacity:0}} animate={{opacity:1}} transition={{duration:.3}}>
        {!covered&&<h2 className="dashboard overview-heading">{t('Lithuania overview')}</h2>}
        <WeatherMap country={country} observations={observations} sea={sea} forecast={mapForecast} settings={settings} selected={mapPlace} onSelect={pick} onAdvice={()=>setAdviceOpen(true)} onAirport={setAirport} warnings={warningState.cache?.data} radar={radarState.cache?.data} roads={roadState.cache?.data} layer={layer} onLayer={setLayer} time={mapTime} onTime={setMapTime} now={now}
          options={mapOptions} setOptions={setMapOptions} saved={mapSaved} toggleSave={toggleMapSave} overview={!covered}
          status={<div className="status" role="status"><span className={'status-dot '+(!online||countryError||placeError||stale?'warning':'')}/><span className="status-text">{status}</span><button className="icon-button refresh map-icon-button" aria-label={t('Refresh forecast')} onClick={retry} disabled={Boolean(demo)}><Icon name="refresh" size={17}/></button></div>}
          notice={covered?cityNotice:mapNotice}/>
      </motion.div>
      <main key="forecast" className="dashboard" id="forecast" tabIndex={-1}>
        <div className="context-row">
          <h2 className="section-heading">{t('Forecast for {name}',{name:selected.name})}</h2>
          {saved.length>0&&<div className="saved-strip" aria-label={t('Saved locations')}>{saved.map(place=><button key={place.id} aria-pressed={selected.id===place.id} onClick={()=>choose(place)}>{place.name}</button>)}</div>}
        </div>
        {!covered&&cityNotice}
        <SectionNav hide={[...(selected.lat<0?['seasons']:[]),...(covered?[]:['sea'])]}/>
        <Today place={selected} forecast={forecast} nowcast={demo?sampleNowcast(nowSeconds,demo):nowcastState.cache?.data} warnings={placeWarnings} county={county} covered={covered} warningsReady={Boolean(warningState.cache)} warningsAt={warningState.cache?.data.fetched} settings={settings} now={nowSeconds||Math.floor(minutes/1000)} onAdvice={()=>setAdviceOpen(true)} saved={savedSelected} toggleSave={toggleSave} stale={stale} observations={observations}/>
        <section className="page-section" id="plan" aria-labelledby="plan-heading">
          <h3 className="section-label" id="plan-heading">{t('Plan')}</h3>
          <BestTime forecast={forecast} now={nowSeconds||Math.floor(minutes/1000)} settings={settings}/>
        </section>
        <section className="page-section" id="now" aria-labelledby="now-heading">
          <h3 className="section-label" id="now-heading">{t('Right now')}</h3>
          <div className="row-national">
            <NationalPanel set={observations} phase={demo?'ready':observationState.phase} settings={settings} now={nowSeconds}/>
          </div>
        </section>
        <section className="page-section" id="hours" aria-labelledby="hours-heading">
          <h3 className="section-label" id="hours-heading">{t('Next 48 hours')}</h3>
          <HourlyStrip forecast={forecast} settings={settings} now={now} band={modelBand}/>
        </section>
        <section className="page-section" id="days" aria-labelledby="days-heading">
          <h3 className="section-label" id="days-heading">{t('Coming days')}</h3>
          <div className="row-3">
            <DailyList forecast={forecast} settings={settings}/>
            <ModelsPanel agreement={modelAgreement} phase={demo?'ready':ensembleState.phase} forecast={forecast} settings={settings}/>
            <ClimatePanel climate={climate.id===selected.id?climate.data:undefined} phase={climate.phase} forecast={forecast} settings={settings}/>
          </div>
        </section>
        {selected.lat>=0&&<section className="page-section" id="seasons" aria-labelledby="seasons-heading">
          <h3 className="section-label" id="seasons-heading">{t('Seasons')}</h3>
          <Seasons place={selected} now={nowSeconds||Math.floor(minutes/1000)} todayLength={forecast?.days[0]?.daylight} settings={settings}/>
        </section>}
        {covered&&<section className="page-section" id="sea" aria-labelledby="sea-heading">
          <h3 className="section-label" id="sea-heading">{t('Baltic coast')}</h3>
          <SeaPanel sea={sea} phase={demo?'ready':marineState.phase} settings={settings} now={nowSeconds} coastWind={coastWind}/>
        </section>}
        <section className="page-section" id="details" aria-labelledby="details-heading">
          <h3 className="section-label" id="details-heading">{t('All details')} · {selected.name}</h3>
          <Details forecast={forecast} settings={settings} air={air.id===selected.id?air.value:null} now={now} place={selected}/>
        </section>
      </main>
      </>:<>
      <main key="forecast" className="dashboard" id="forecast" tabIndex={-1}>
        <div className="context-row">
          <h2 className="section-heading">{t('Forecast for {name}',{name:selected.name})}</h2>
          {saved.length>0&&<div className="saved-strip" aria-label={t('Saved locations')}>{saved.map(place=><button key={place.id} aria-pressed={selected.id===place.id} onClick={()=>choose(place)}>{place.name}</button>)}</div>}
        </div>
        {!covered&&cityNotice}
        <SectionNav hide={[...(selected.lat<0?['seasons']:[]),...(covered?[]:['sea'])]}/>
        <Today place={selected} forecast={forecast} nowcast={demo?sampleNowcast(nowSeconds,demo):nowcastState.cache?.data} warnings={placeWarnings} county={county} covered={covered} warningsReady={Boolean(warningState.cache)} warningsAt={warningState.cache?.data.fetched} settings={settings} now={nowSeconds||Math.floor(minutes/1000)} onAdvice={()=>setAdviceOpen(true)} saved={savedSelected} toggleSave={toggleSave} stale={stale} observations={observations}/>
        <section className="page-section" id="plan" aria-labelledby="plan-heading">
          <h3 className="section-label" id="plan-heading">{t('Plan')}</h3>
          <BestTime forecast={forecast} now={nowSeconds||Math.floor(minutes/1000)} settings={settings}/>
        </section>
        <section className="page-section" id="now" aria-labelledby="now-heading">
          <h3 className="section-label" id="now-heading">{t('Right now')}</h3>
          <div className="row-national">
            <NationalPanel set={observations} phase={demo?'ready':observationState.phase} settings={settings} now={nowSeconds}/>
          </div>
        </section>
        <section className="page-section" id="hours" aria-labelledby="hours-heading">
          <h3 className="section-label" id="hours-heading">{t('Next 48 hours')}</h3>
          <HourlyStrip forecast={forecast} settings={settings} now={now} band={modelBand}/>
        </section>
        <section className="page-section" id="days" aria-labelledby="days-heading">
          <h3 className="section-label" id="days-heading">{t('Coming days')}</h3>
          <div className="row-3">
            <DailyList forecast={forecast} settings={settings}/>
            <ModelsPanel agreement={modelAgreement} phase={demo?'ready':ensembleState.phase} forecast={forecast} settings={settings}/>
            <ClimatePanel climate={climate.id===selected.id?climate.data:undefined} phase={climate.phase} forecast={forecast} settings={settings}/>
          </div>
        </section>
        {selected.lat>=0&&<section className="page-section" id="seasons" aria-labelledby="seasons-heading">
          <h3 className="section-label" id="seasons-heading">{t('Seasons')}</h3>
          <Seasons place={selected} now={nowSeconds||Math.floor(minutes/1000)} todayLength={forecast?.days[0]?.daylight} settings={settings}/>
        </section>}
        {covered&&<section className="page-section" id="sea" aria-labelledby="sea-heading">
          <h3 className="section-label" id="sea-heading">{t('Baltic coast')}</h3>
          <SeaPanel sea={sea} phase={demo?'ready':marineState.phase} settings={settings} now={nowSeconds} coastWind={coastWind}/>
        </section>}
        <section className="page-section" id="details" aria-labelledby="details-heading">
          <h3 className="section-label" id="details-heading">{t('All details')} · {selected.name}</h3>
          <Details forecast={forecast} settings={settings} air={air.id===selected.id?air.value:null} now={now} place={selected}/>
        </section>
      </main>
      <motion.div key="map" className="map-block" initial={{opacity:0}} animate={{opacity:1}} transition={{duration:.3}}>
        {!covered&&<h2 className="dashboard overview-heading">{t('Lithuania overview')}</h2>}
        <WeatherMap country={country} observations={observations} sea={sea} forecast={mapForecast} settings={settings} selected={mapPlace} onSelect={pick} onAdvice={()=>setAdviceOpen(true)} onAirport={setAirport} warnings={warningState.cache?.data} radar={radarState.cache?.data} roads={roadState.cache?.data} layer={layer} onLayer={setLayer} time={mapTime} onTime={setMapTime} now={now}
          options={mapOptions} setOptions={setMapOptions} saved={mapSaved} toggleSave={toggleMapSave} overview={!covered}
          status={<div className="status" role="status"><span className={'status-dot '+(!online||countryError||placeError||stale?'warning':'')}/><span className="status-text">{status}</span><button className="icon-button refresh map-icon-button" aria-label={t('Refresh forecast')} onClick={retry} disabled={Boolean(demo)}><Icon name="refresh" size={17}/></button></div>}
          notice={covered?cityNotice:mapNotice}/>
      </motion.div>
      </>}
      </div>
      <div className="dashboard">
        <footer>
            <span>{t('Forecasts:')} <a href="https://open-meteo.com/">Open-Meteo</a> {t('(best match; ECMWF, DWD ICON, NOAA GFS and MET Norway for comparison)')} · {t('Observations:')} <a href="https://www.meteo.lt/">LHMT</a>, CC BY-SA 4.0 · {t('Marine:')} Open-Meteo Marine · {t('Climate:')} {t('ERA5 via Open-Meteo')}</span>
            <span>{zone===HOME_ZONE?t('Times in {zone}',{zone:zone.replace(/_/g,' ')}):t('Times in {zone}; the Lithuania overview uses Lithuanian time',{zone:zone.replace(/_/g,' ')})}</span>
            <span className="credit">{t('Designed & developed by')} <strong>Opus Meum</strong></span>
          </footer>
      </div>
      {airport&&<AirportPopup airport={airport} settings={settings} metars={metarState.cache?.data} now={Math.floor(minutes/1000)} close={()=>setAirport(null)}/>}
      {adviceOpen&&<AdvicePopup warnings={placeWarnings} roads={roadsAround(roadState.cache?.data,selected)} place={selected} forecast={forecast} now={nowSeconds||Math.floor(minutes/1000)} settings={settings} sea={seaWater} close={()=>setAdviceOpen(false)}/>}
      {sheet==='search'&&<SearchSheet saved={saved} setSaved={setSaved} onSelect={choose} close={()=>setSheet(null)}/>}
      {sheet==='settings'&&<SettingsSheet settings={settings} setSettings={setSettings} close={()=>setSheet(null)}/>}
    </div>
  </MotionConfig>;
}
createRoot(document.getElementById('root')!).render(<App/>);
if('serviceWorker' in navigator&&import.meta.env.PROD){
  window.addEventListener('load',()=>{
    void navigator.serviceWorker.register('./sw.js').then(async()=>{
      const registration=await navigator.serviceWorker.ready;
      const urls=[...document.querySelectorAll<HTMLScriptElement>('script[src]')].map(script=>script.src).concat([...document.querySelectorAll<HTMLLinkElement>('link[rel=stylesheet]')].map(link=>link.href));
      registration.active?.postMessage({type:'CACHE_ASSETS',urls});
    }).catch(()=>{});
  });
}
