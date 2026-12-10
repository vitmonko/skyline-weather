/**
 * Minimal translation layer. English strings are the keys; `lt` holds Lithuanian translations.
 * Templates use {name} placeholders. Lithuanian sentences are phrased to avoid declining
 * place names, except where a genitive is grammatically required (see `genitive`).
 */
import {lt} from './i18n-lt';
export type Lang='en'|'lt';
let current:Lang='en';
export const lang=()=>current;
export function setLang(next:Lang){current=next;if(typeof document!=='undefined')document.documentElement.lang=next;}
export const locale=()=>current==='lt'?'lt-LT':'en-GB';
const missing=new Set<string>();
export function t(text:string,vars?:Record<string,string|number>):string{
  // "Word|context" keys disambiguate identical English words; the context never shows in English.
  let out=text.includes('|')?text.slice(0,text.indexOf('|')):text;
  if(current==='lt'){
    const hit=lt[text];
    if(hit===undefined){if(!missing.has(text)){missing.add(text);(globalThis as {__skylineMissing?:string[]}).__skylineMissing=[...missing];}}
    else out=hit;
  }
  if(vars)for(const [key,value] of Object.entries(vars))out=out.split('{'+key+'}').join(String(value));
  return out;
}
/** First letter upper-cased (for labels that start a sentence). */
export const capital=(text:string)=>text?text[0].toLocaleUpperCase(locale())+text.slice(1):text;

const compassEn=['N','NE','E','SE','S','SW','W','NW'];
const compassLt=['Š','ŠR','R','PR','P','PV','V','ŠV'];
/** Genitive direction words for "<direction> wind" in Lithuanian: pietų vėjas = southerly wind. */
const fromLt=['šiaurės','šiaurės rytų','rytų','pietryčių','pietų','pietvakarių','vakarų','šiaurės vakarų'];
const sector=(degrees:number)=>Math.round(((degrees%360)+360)%360/45)%8;
export const compassLabel=(degrees:number)=>(current==='lt'?compassLt:compassEn)[sector(degrees)];
/** "from the SW" / "pietvakarių" — use inside templates that place it correctly for each language. */
export const windFrom=(degrees:number)=>current==='lt'?fromLt[sector(degrees)]:'from the '+compassEn[sector(degrees)];

/** Lithuanian genitive of mapped city names (needed after "nuo"). */
const genitives:Record<string,string>={Vilnius:'Vilniaus',Kaunas:'Kauno','Klaipėda':'Klaipėdos','Šiauliai':'Šiaulių','Panevėžys':'Panevėžio',Utena:'Utenos','Telšiai':'Telšių','Tauragė':'Tauragės',Alytus:'Alytaus','Marijampolė':'Marijampolės','Biržai':'Biržų','Rokiškis':'Rokiškio',Palanga:'Palangos',Nida:'Nidos'};
export const genitive=(name:string)=>current==='lt'?genitives[name]??name:name;

/** Count with the right plural: English one/other; Lithuanian one (1, 21…), few (2–9, 22–29…), many (0, 10–20…). */
export function count(n:number,en:[string,string],ltForms:[string,string,string]){
  if(current!=='lt')return n+' '+(n===1?en[0]:en[1]);
  const mod10=n%10,mod100=n%100;
  const form=mod10===1&&mod100!==11?ltForms[0]:mod10>=2&&mod10<=9&&(mod100<12||mod100>19)?ltForms[1]:ltForms[2];
  return n+' '+form;
}
