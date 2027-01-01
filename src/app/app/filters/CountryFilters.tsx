'use client';
import { useT } from '@/components/LocaleProvider';
import { useState } from 'react';
import { Check, Search } from 'lucide-react';

type Country={code:string;name:string};

export default function CountryFilters({countries,initialRegion,initialSelection}:{
  countries:Country[];initialRegion:string;initialSelection:string[];
}) {
  const t=useT();
  const [region,setRegion]=useState(initialRegion);
  const [selected,setSelected]=useState(initialSelection);
  const [search,setSearch]=useState('');
  const normalize=(text:string)=>text.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  const visible=countries.filter(c=>normalize(c.name+' '+c.code).includes(normalize(search)));
  return <fieldset className="vero-filter-group">
    <legend>{t("Localização")}</legend>
    <div className="vero-filter-options">
      {[['countries','Países'],['city','A minha cidade'],['global','Global']].map(([value,label])=><label key={value}>
        <input type="radio" name="region" value={value} checked={region===value} onChange={()=>setRegion(value)}/><span>{t(label)}</span>
      </label>)}
    </div>
    {selected.map(c=><input type="hidden" name="countries" value={c} key={c}/>)}
    {region==='city'&&<p className="vero-filter-note">{t("Usa o país e a cidade indicados no teu perfil de descoberta.")}</p>}
    {region==='countries'&&<>
      <div className="flex items-center justify-between gap-2"><p>{selected.length} {t("selecionados")}</p>
        <button type="button" className="vero-inline-button" onClick={()=>setSelected(['PT','BR','AO','CV','GW','MZ','ST','GQ'])}>PT + BR + PALOP</button>
        <button type="button" className="vero-inline-button" onClick={()=>setSelected([])}>{t("Limpar")}</button></div>
      <label className="vero-filter-search"><Search size={16}/><input type="search" aria-label={t("Pesquisar país")} placeholder={t("Pesquisar país ou território")} value={search} onChange={e=>setSearch(e.target.value)}/></label>
      <div className="vero-country-list">
        {visible.map(c=><button type="button" key={c.code} aria-pressed={selected.includes(c.code)}
          onClick={()=>setSelected(old=>old.includes(c.code)?old.filter(x=>x!==c.code):[...old,c.code])}>
          {c.name}{selected.includes(c.code)&&<Check size={16}/>}</button>)}
      </div>
    </>}
  </fieldset>;
}
