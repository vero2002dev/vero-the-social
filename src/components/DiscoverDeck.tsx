'use client';
import { Children, useState, type ReactNode } from 'react';
import { SkipForward } from 'lucide-react';

export default function DiscoverDeck({children}:{children:ReactNode}) {
  const cards = Children.toArray(children);
  const [index,setIndex] = useState(0);
  if (!cards.length) return <div className="vero-panel"><h1>Discover</h1><p>Ainda não há perfis disponíveis.</p></div>;
  return <article className="vero-card">{cards[index % cards.length]}
    {cards.length > 1 && <div className="vero-card-actions"><button onClick={()=>setIndex(index+1)}><SkipForward className="skip"/>Passar</button></div>}
  </article>;
}
