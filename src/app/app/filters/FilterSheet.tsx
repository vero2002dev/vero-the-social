'use client';
import { startTransition, useActionState, useEffect, useRef, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { SlidersHorizontal, X } from 'lucide-react';
import { useT } from '@/components/LocaleProvider';
import { saveContextFilters } from './actions';

function SheetContent({children,available,close,setPending}:{children:ReactNode;available:boolean;close:()=>void;setPending:(value:boolean)=>void}){
  const t=useT(), router=useRouter();
  const [result,action,pending]=useActionState(saveContextFilters,null);
  useEffect(()=>{setPending(pending);},[pending,setPending]);
  useEffect(()=>{
    if(result?.status==='saved'){router.refresh();close();}
  },[result,router,close]);
  return <div className="vero-filter-sheet-inner">
    <header><h2 id="context-filter-title">{t("Filtros")}</h2><button type="button" className="vero-icon-button" disabled={pending} aria-label={t("Fechar")} onClick={close}><X size={21}/></button></header>
    <form onSubmit={e=>{e.preventDefault();const form=new FormData(e.currentTarget);setPending(true);startTransition(()=>action(form));}} className="vero-filter-form">
      {children}
      <a className="vero-text-action" href="/app/filters">{t("Editar perfil de descoberta")}</a>
      <p className="vero-filter-note">{t("As preferências são partilhadas entre Live e Discover.")}</p>
      {result&&result.status!=='saved'&&<p role="alert" className="vero-filter-status">{t(result.status==='invalid'?"Confirma as idades, os países e a cidade.":"Não foi possível guardar. Tenta novamente.")}</p>}
      <button type="submit" className="vero-filter-apply" disabled={!available||pending}>{t(pending?"A guardar…":"Guardar filtros")}</button>
    </form>
  </div>;
}

export default function FilterSheet({children,available}:{children:ReactNode;available:boolean}){
  const t=useT();
  const dialog=useRef<HTMLDialogElement>(null);
  const [open,setOpen]=useState(false);
  const [pending,setPending]=useState(false);
  useEffect(()=>{if(open&&!dialog.current?.open)dialog.current?.showModal();},[open]);
  function close(){dialog.current?.close();setOpen(false);setPending(false);}
  return <>
    <button type="button" className="vero-icon-button" aria-label={t("Ajustar filtros")} onClick={()=>setOpen(true)}><SlidersHorizontal size={21}/></button>
    <dialog ref={dialog} className="vero-filter-sheet" aria-labelledby="context-filter-title" onClose={()=>{setOpen(false);setPending(false);}} onCancel={e=>{if(pending)e.preventDefault();}} onClick={e=>{if(e.target===e.currentTarget&&!pending)close();}} onTouchStart={e=>e.stopPropagation()} onTouchEnd={e=>e.stopPropagation()} onWheel={e=>e.stopPropagation()}>
      {open&&<SheetContent available={available} close={close} setPending={setPending}>{children}</SheetContent>}
    </dialog>
  </>;
}
