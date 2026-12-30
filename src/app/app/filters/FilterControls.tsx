import CountryFilters from './CountryFilters';
import { getLocale, getTranslator } from '@/lib/i18n/server';
import { Database } from '@/types/database.types';
import regions from '../../../../vero-live/regions.json';

type Settings=Database['public']['Tables']['vero_discovery_settings']['Row'];
const genders=[['woman','Mulheres'],['man','Homens'],['nonbinary','Não binário'],['other','Outro']];

export default async function FilterControls({settings:s,fallbackKind='all'}:{settings:Settings|null;fallbackKind?:string}) {
  const [t,locale]=await Promise.all([getTranslator(),getLocale()]);
  const names=new Intl.DisplayNames([locale],{type:'region'});
  const countries=regions.map(code=>({code,name:names.of(code)||code})).sort((a,b)=>a.name.localeCompare(b.name,locale));
  return <>
    <fieldset className="vero-filter-group"><legend>{t("Quero conhecer")}</legend>
      <div className="vero-filter-options">{[['all','Todos'],['single','Individuais'],['couple','Casais']].map(([v,label])=>
        <label key={v}><input type="radio" name="want_kind" value={v} defaultChecked={(s?.want_kind||fallbackKind)===v}/><span>{t(label)}</span></label>)}</div>
      <label className="vero-filter-label">{t("Género")}<select name="want_gender" defaultValue={s?.want_gender||'all'}>
        <option value="all">{t("Todos")}</option>{genders.map(([v,label])=><option key={v} value={v}>{t(label)}</option>)}</select></label>
    </fieldset>
    <fieldset className="vero-filter-group"><legend>{t("Idade")}</legend>
      <div className="vero-form-two"><label className="vero-filter-label">{t("Mínima (18+)")}<input type="number" name="age_min" min={18} max={120} placeholder={t("Sem mínimo")} defaultValue={s?.age_min??''}/></label>
      <label className="vero-filter-label">{t("Máxima")}<input type="number" name="age_max" min={18} max={120} placeholder={t("Sem máximo")} defaultValue={s?.age_max??''}/></label></div>
    </fieldset>
    <CountryFilters countries={countries} initialRegion={s?.region||'global'} initialSelection={s?.countries||[]}/>
  </>;
}
