import {useEffect,useState} from 'react';
import {t} from '../i18n';

const sections=[['today','Today'],['plan','Plan'],['now','Now|section'],['hours','Hours'],['days','Days'],['seasons','Seasons'],['sea','Coast'],['details','Details']] as const;
const OFFSET=96;

/** Sticky jump links for the long forecast page; the section being read is marked as current. */
/** Calendar seasons are northern-hemisphere; `hide` drops links to sections that are not shown. */
export function SectionNav({hide=[]}:{hide?:string[]}){
  const [active,setActive]=useState<string>('today');
  useEffect(()=>{
    let frame=0;
    const update=()=>{
      cancelAnimationFrame(frame);
      frame=requestAnimationFrame(()=>{
        const doc=document.documentElement;
        // At the very bottom the last sections cannot reach the top, so the last one wins.
        if(window.scrollY+window.innerHeight>=doc.scrollHeight-4){setActive(sections[sections.length-1][0]);return;}
        let current:string=sections[0][0];
        for(const [id] of sections){const el=document.getElementById(id);if(el&&el.getBoundingClientRect().top<=OFFSET)current=id;}
        setActive(current);
      });
    };
    update();
    window.addEventListener('scroll',update,{passive:true});window.addEventListener('resize',update);
    return ()=>{cancelAnimationFrame(frame);window.removeEventListener('scroll',update);window.removeEventListener('resize',update);};
  },[]);
  function go(event:React.MouseEvent<HTMLAnchorElement>,id:string){
    const el=document.getElementById(id);if(!el)return;
    event.preventDefault();
    const reduce=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView({behavior:reduce?'auto':'smooth',block:'start'});
    history.replaceState(null,'','#'+id);
  }
  return <nav className="section-nav" aria-label={t('Page sections')}>
    {sections.filter(([id])=>!hide.includes(id)).map(([id,label])=><a key={id} href={'#'+id} aria-current={active===id?'location':undefined} onClick={event=>go(event,id)}>{t(label)}</a>)}
  </nav>;
}
