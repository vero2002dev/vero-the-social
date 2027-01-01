import { getTranslator,getLocale } from '@/lib/i18n/server';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import { usesConnectedSchema } from '@/lib/supabase/schema-mode';
import { saveDiscovery, saveDiscoveryProfile, setDiscoveryVisibility } from './actions';
import FilterControls from './FilterControls';
import { VeroPageHeader } from '@/components/VeroSurface';
import regions from '../../../../vero-live/regions.json';

const selfGenders=[['woman','Mulher'],['man','Homem'],['nonbinary','Não binário'],['other','Outro']];

export default async function FiltersPage({searchParams}:{searchParams:Promise<{result?:string}>}) {
  const t=await getTranslator();
  const locale=await getLocale();
  const names=new Intl.DisplayNames([locale],{type:"region"});
  const countries=regions.map(code=>({code,name:names.of(code)||code})).sort((a,b)=>a.name.localeCompare(b.name,locale));
  const db=await createClient();
  const {data:{user}}=await db.auth.getUser();
  if(!user)redirect('/auth/login');
  const {data:verified}=await db.rpc('is_verified',{profile_id:user.id});
  if(!verified)redirect('/verification/required');
  const connected=usesConnectedSchema();
  const [settings,profile,params]=await Promise.all([
    db.from('vero_discovery_settings').select('*').eq('user_id',user.id).maybeSingle(),
    connected?db.from('profiles').select('vero_discoverable').eq('id',user.id).single():db.from('profiles').select('preferences').eq('id',user.id).single(),
    searchParams,
  ]);
  if(settings.error)return <main className="vero-panel"><h1>{t("Filtros")}</h1><p role="alert">{t("Os filtros de conta estão temporariamente indisponíveis.")}</p><Link className="vero-link" href="/app/live">{t("Voltar ao Live")}</Link></main>;
  const s=settings.data;
  const oldKind=(await cookies()).get('vero-discover-kind-'+user.id)?.value;
  const legacy=profile.data&&'preferences' in profile.data?profile.data.preferences:null;
  const legacyKind=legacy&&typeof legacy==='object'&&!Array.isArray(legacy)?
    (legacy.show_singles===false&&legacy.show_couples!==false? 'couple':legacy.show_couples===false&&legacy.show_singles!==false? 'single': 'all'): 'all';
  const fallbackKind=connected&&(oldKind==='single'||oldKind==='couple')?oldKind:legacyKind;
  const discoverable=profile.data&&'vero_discoverable' in profile.data?profile.data.vero_discoverable===true:false;
  const today=new Date();
  const ageLimit=new Date(Date.UTC(today.getUTCFullYear()-18,today.getUTCMonth(),today.getUTCDate())).toISOString().slice(0,10);
  return <main className="vero-panel vero-filter-page">
    <VeroPageHeader title={t(connected?"Perfil de descoberta":"Filtros")}/>
    {params.result&&<p role={params.result==='saved'? 'status': 'alert'} className="vero-filter-status">{params.result==='saved'? t("Preferências guardadas."):params.result==='invalid'? t("Confirma as idades, os países e a cidade."):params.result==='city'?t("Altera primeiro o filtro de localização para Global."): t("Não foi possível guardar. Tenta novamente.")}</p>}
    <form action={connected?saveDiscoveryProfile:saveDiscovery} className="vero-filter-form">
      {!connected&&<FilterControls settings={s} fallbackKind={fallbackKind}/>}
      <fieldset className="vero-filter-group"><legend>{t("O meu perfil de descoberta")}</legend>
        <p className="vero-filter-note">{t("Dados opcionais, declarados por ti. A data de nascimento é privada. Nos casais, estes dados referem-se ao titular da conta.")}</p>
        <label className="vero-filter-label">{t("Data de nascimento")}<input name="birth_date" type="date" max={ageLimit} defaultValue={s?.birth_date||''}/></label>
        <label className="vero-filter-label">{t("O meu género")}<select name="gender" defaultValue={s?.gender||''}><option value="">{t("Não indicar")}</option>{selfGenders.map(([v,label])=><option key={v} value={v}>{t(label)}</option>)}</select></label>
        <label className="vero-filter-label">{t("País")}<select name="country" defaultValue={s?.country||''}><option value="">{t("Não indicar")}</option>{countries.map(c=><option key={c.code} value={c.code}>{c.name}</option>)}</select></label>
        <label className="vero-filter-label">{t("Cidade")}<input name="city" maxLength={100} placeholder={t("Ex.: Lisboa")} defaultValue={s?.city||''}/></label>
      </fieldset>
      {!connected&&<p className="vero-filter-note">{t("Os filtros são gratuitos. Aplicam-se ao Discover e, no Live, a procura respeita as preferências de ambas as pessoas. Perfis sem dados não aparecem quando restringes esse critério.")}</p>}
      <button className="vero-filter-apply" type="submit">{t(connected?"Guardar perfil":"Guardar filtros")}</button>
    </form>
    {connected&&!profile.error&&<form action={setDiscoveryVisibility} className="vero-filter-group"><h2>{t("Visibilidade no Discover")}</h2><p>{discoverable? t("O teu perfil aparece na descoberta."): t("O teu perfil está oculto na descoberta.")}</p>
      <button className="vero-link" name="enabled" value={discoverable? 'no': 'yes'}>{discoverable? t("Ocultar perfil"): t("Mostrar perfil")}</button></form>}
    <Link className="vero-link" href={connected? '/app/connect?view=profile': '/app/explore'}>{t(connected?"Voltar ao perfil":"Abrir Discover")}</Link>
  </main>;
}
