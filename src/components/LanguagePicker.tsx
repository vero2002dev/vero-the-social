'use client';
import { useState,useTransition } from 'react';
import { Globe2 } from 'lucide-react';
import { useLocale,useT } from './LocaleProvider';
import { setLocale } from '@/lib/i18n/actions';
export default function LanguagePicker(){
  const locale=useLocale(),t=useT();
  const [pending,start]=useTransition();
  const [error,setError]=useState(false);
  return <div className="my-3">
    <label className="flex items-center gap-3 text-sm text-white"><Globe2 size={20}/>{t('Idioma')}
      <select className="ml-auto rounded-lg border border-white/25 bg-black p-2 text-white" aria-label={t('Idioma')} disabled={pending} value={locale} onChange={e=>{
        const next=e.target.value;setError(false);start(async()=>{try{if(!await setLocale(next))setError(true)}catch{setError(true)}});
      }}>
        <option value="pt">Português</option><option value="en">English</option><option value="es">Español</option><option value="fr">Français</option>
      </select>
    </label>{error&&<p role="alert">{t('Não foi possível alterar o idioma.')}</p>}
  </div>;
}
