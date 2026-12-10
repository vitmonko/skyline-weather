import {inLithuania} from '../api/places';
import {canonicalZone} from '../format';
import {useState} from 'react';
import type {Place} from '../api/places';
export function useGeolocation(){
  const [locating,setLocating]=useState(false);
  const [locationError,setError]=useState('');
  function locate(onPlace:(place:Place)=>void){
    setError('');
    if(!navigator.geolocation){setError('Location is unavailable in this browser. Search for a city instead.');return;}
    setLocating(true);
    navigator.geolocation.getCurrentPosition(({coords})=>{
      setLocating(false);
      const lat=Math.round(coords.latitude*10000)/10000;
      const lon=Math.round(coords.longitude*10000)/10000;
      onPlace({id:'location-'+lat+':'+lon,name:'My location',lat,lon,...(inLithuania({lat,lon})?{}:{tz:canonicalZone(Intl.DateTimeFormat().resolvedOptions().timeZone)})});
    },error=>{
      setLocating(false);
      setError(error.code===1?'Location access is blocked. Allow it in your browser settings or search for a city.':'Your location could not be found. Try again or search for a city.');
    },{timeout:10000,maximumAge:300000});
  }
  return {locate,locating,locationError};
}
