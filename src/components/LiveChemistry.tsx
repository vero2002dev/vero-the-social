'use client';

import { useT } from '@/components/LocaleProvider';

import { useEffect, useRef, useState } from 'react';
import { Dices, Heart, Sparkles } from 'lucide-react';
import Link from 'next/link';

const questions = [
  'Qual é a música que te faz sair da mesa para dançar?',
  'Qual seria o teu domingo perfeito?',
  'Qual foi a última coisa que te fez rir?',
  'Em que cidade gostarias de viver durante um ano?',
  'Qual é o teu programa ideal para um primeiro encontro?',
];
type Result={state:'unavailable'|'available'|'waiting'|'declined'|'match'; href?:string};

export default function LiveChemistry({room}:{room:string}) {
  const t=useT();
  const [question,setQuestion]=useState(-1);
  const [result,setResult]=useState<Result>({state:'unavailable'});
  const [elapsed,setElapsed]=useState(false);
  const [error,setError]=useState('');
  const [working,setWorking]=useState(false);
  const pending=useRef(false);
  const current=useRef(true);
  async function send(action:'poll'|'like'|'decline') {
    if(pending.current)return;
    pending.current=true;
    if(action!=='poll'){setWorking(true);setError('');}
    try {
      const response=await fetch('/api/video/chemistry',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({room,action}),cache:'no-store'});
      if(!response.ok)throw Error();
      const data:Result=await response.json();
      if(current.current)setResult(data);
    } catch { if(current.current&&action!=='poll')setError('Não foi possível guardar a resposta. Tenta novamente.'); }
    finally{pending.current=false;if(current.current)setWorking(false);}
  }
  useEffect(()=>{
    current.current=true;
    setElapsed(false);
    const start=window.setTimeout(()=>setElapsed(true),30000);
    return()=>{current.current=false;clearTimeout(start);};
  },[room]);
  useEffect(()=>{
    if(!elapsed||!['unavailable','waiting'].includes(result.state))return;
    void send('poll');
    const timer=window.setInterval(()=>void send('poll'),2500);
    return()=>clearInterval(timer);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[elapsed,result.state,room]);
  return <div className="vero-chemistry relative z-10 w-full space-y-2 rounded-xl bg-black/70 p-3 text-white">
    <button className="flex items-center gap-2" onClick={()=>setQuestion(i=>(i+1)%questions.length)}><Dices size={18}/> {t("Quebra-gelo")}</button>
    {question>=0&&<p>{t(questions[question])}</p>}
    {result.state==='available'&&<>
      <h3 className="flex items-center gap-2 font-bold"><Sparkles size={17}/> Chemistry</h3>
      <p>{t("Queres voltar a falar?")}</p>
      <div className="flex gap-3">
        <button disabled={working} className="underline" onClick={()=>send('decline')}>{t("Agora não")}</button>
        <button disabled={working} className="rounded-full bg-primary px-4 py-2 font-bold" onClick={()=>send('like')}><Heart size={16} className="inline"/> {t("Sim")}</button>
      </div>
    </>}
    {result.state==='waiting'&&<p>{t("Gostaste. Só aparece um match se ambos quiserem voltar a falar.")}</p>}
    {result.state==='match'&&<><h3 className="font-bold text-primary">{t("É match!")}</h3><Link href={result.href|| '/app/chats'} className="vero-link">{t("Abrir conversa")}</Link></>}
    {error&&<p role="alert">{t(error)}</p>}
  </div>;
}
