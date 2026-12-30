'use client';

import { useT } from '@/components/LocaleProvider';
import { Children, useRef, useState, type ReactNode } from 'react';
import { ChevronUp, SkipForward } from 'lucide-react';

export default function DiscoverDeck({children,action}:{children:ReactNode;action?:ReactNode}) {
  const t=useT();
  const cards = Children.toArray(children);
  const [index,setIndex] = useState(0);
  const start = useRef<number|null>(null);
  const lastWheel = useRef(0);
  const go = (step:number) => setIndex(i=>Math.max(0,Math.min(cards.length-1,i+step)));
  if (!cards.length) return <div className="vero-panel"><h1>Discover</h1><p>{t("Ainda não há perfis disponíveis.")}</p></div>;
  const shown = Math.min(index,cards.length-1);
  return <article className="vero-card vero-vertical-deck"
    onTouchStart={e=>{start.current=(e.target as HTMLElement).closest('button,a,input,textarea')?null:e.touches[0].clientY;}}
    onTouchEnd={e=>{if(start.current===null)return;const dy=e.changedTouches[0].clientY-start.current;start.current=null;if(Math.abs(dy)>55)go(dy<0?1:-1);}}
    onTouchCancel={()=>{start.current=null;}}
    onWheel={e=>{if(Math.abs(e.deltaY)>25&&Date.now()-lastWheel.current>450){lastWheel.current=Date.now();go(e.deltaY>0?1:-1);}}}>
    {action&&<div className="vero-deck-filter">{action}</div>}
    {cards[shown]}
    <div className="vero-card-actions">
      {shown>0&&<button aria-label={t("Perfil anterior")} onClick={()=>go(-1)}><ChevronUp/>{t("Anterior")}</button>}
      {shown<cards.length-1&&<button onClick={()=>go(1)}><SkipForward className="skip"/>{t("Passar")}</button>}
    </div>
  </article>;
}
