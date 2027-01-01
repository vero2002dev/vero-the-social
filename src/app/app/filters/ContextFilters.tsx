import { createClient } from '@/lib/supabase/server';
import { getTranslator } from '@/lib/i18n/server';
import { usesConnectedSchema } from '@/lib/supabase/schema-mode';
import { cookies } from 'next/headers';
import FilterControls from './FilterControls';
import FilterSheet from './FilterSheet';

export default async function ContextFilters(){
  const t=await getTranslator();
  const db=await createClient();
  const {data:{user}}=await db.auth.getUser();
  if(!user)return null;
  const {data,error}=await db.from('vero_discovery_settings').select('*').eq('user_id',user.id).maybeSingle();
  const oldKind=(await cookies()).get('vero-discover-kind-'+user.id)?.value;
  let fallbackKind=usesConnectedSchema()&&(oldKind==='single'||oldKind==='couple')?oldKind:'all';
  if(!usesConnectedSchema()&&!data){
    const {data:profile}=await db.from('profiles').select('preferences').eq('id',user.id).single();
    const p=profile?.preferences;
    if(p&&typeof p==='object'&&!Array.isArray(p))fallbackKind=p.show_singles===false&&p.show_couples!==false?'couple':p.show_couples===false&&p.show_singles!==false?'single':'all';
  }
  return <FilterSheet available={!error}>
    {error?<p role="alert">{t("Os filtros de conta estão temporariamente indisponíveis.")}</p>:
      <FilterControls settings={data} fallbackKind={fallbackKind}/>}
  </FilterSheet>;
}
