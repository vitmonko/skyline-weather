import {useEffect,useState} from 'react';
import {t} from '../i18n';

const sections=[['today','Today'],['now','Now|section'],['hours','Hours'],['days','Days'],['sea','Coast'],['details','Details']] as const;

/** Sticky jump links for the long forecast page; the section in view is marked as current. */
export function SectionNav(){
  const [active,setActive]=useState<string>('today');
  useEffect(()=>{
    const els=sections.map(([id])=>document.getElementById(id)).filter((e):e is HTMLElement=>Boolean(e));
    if(!els.length||!('IntersectionObserver' in window))return;
    const seen=new Map<string,boolean>();
    const io=new IntersectionObserver(entries=>{
      entries.forEach(e=>seen.set(e.target.id,e.isIntersecting));
      const first=sections.find(([id])=>seen.get(id));
      if(first)setActive(first[0]);
    },{rootMargin:'-56px 0px -55% 0px'});
    els.forEach(e=>io.observe(e));
    return ()=>io.disconnect();
  },[]);
  function go(event:React.MouseEvent<HTMLAnchorElement>,id:string){
    const el=document.getElementById(id);if(!el)return;
    event.preventDefault();
    const reduce=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView({behavior:reduce?'auto':'smooth',block:'start'});
    history.replaceState(null,'','#'+id);
    setActive(id);
  }
  return <nav className="section-nav" aria-label={t('Page sections')}>
    {sections.map(([id,label])=><a key={id} href={'#'+id} aria-current={active===id?'location':undefined} onClick={event=>go(event,id)}>{t(label)}</a>)}
  </nav>;
}
