'use server';

import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { usesConnectedSchema } from '@/lib/supabase/schema-mode';
import regions from '../../../../vero-live/regions.json';

const genders = ['woman', 'man', 'nonbinary', 'other'];
const countryCodes = new Set<string>(regions);
export async function saveDiscovery(form: FormData) {
  const db = await createClient();
  const { data: {user} } = await db.auth.getUser();
  if (!user) redirect('/auth/login');
  const {data: verified} = await db.rpc('is_verified', {profile_id:user.id});
  if (!verified) redirect('/verification/required');
  const fail = () => redirect('/app/filters?result=invalid');
  const field = (name:string) => {
    const value=form.get(name);
    return typeof value==='string'?value.trim():'';
  };
  const age = (name:string) => {
    const raw=field(name);
    if(!raw) return null;
    const value=Number(raw);
    if(!/^\d{2,3}$/.test(raw)||!Number.isInteger(value)||value<18||value>120) fail();
    return value;
  };
  const birth=field('birth_date'), gender=field('gender'), country=field('country'), city=field('city');
  const kind=field('want_kind'), wantedGender=field('want_gender'), region=field('region');
  const min=age('age_min'),max=age('age_max');
  const countries=[...new Set(form.getAll('countries'))].filter((v):v is string=>typeof v==='string');
  if (birth && !/^\d{4}-\d{2}-\d{2}$/.test(birth)) fail();
  if ((gender&&!genders.includes(gender)) || (country&&!countryCodes.has(country))
    || city.length>100 || (city&&!country) || !['all','single','couple'].includes(kind)
    || !['all',...genders].includes(wantedGender) || !['global','countries','city'].includes(region)
    || countries.some(c=>!countryCodes.has(c)) || (region==='countries'&&!countries.length)
    || (region==='city'&&(!country||!city)) || (min!==null&&max!==null&&min>max)) fail();
  const {error}=await db.from('vero_discovery_settings').upsert({
    user_id:user.id,birth_date:birth||null,gender:gender||null,country:country||null,city:city||null,
    want_kind:kind,want_gender:wantedGender,age_min:min,age_max:max,region,countries,
  });
  if(error) redirect('/app/filters?result='+ (error.code==='23514'||error.code==='22008'||error.code==='22007'?'invalid':'error'));
  redirect('/app/filters?result=saved');
}

export async function setDiscoveryVisibility(form:FormData) {
  if(!usesConnectedSchema()) redirect('/app/filters');
  const db=await createClient();
  const {data:{user}}=await db.auth.getUser();
  if(!user)redirect('/auth/login');
  const {data:verified}=await db.rpc('is_verified',{profile_id:user.id});
  if(!verified)redirect('/verification/required');
  const value=form.get('enabled');
  if(value!=='yes'&&value!=='no')redirect('/app/filters?result=invalid');
  const {error}=await db.from('profiles').update({vero_discoverable:value==='yes'}).eq('id',user.id).select('id').single();
  redirect('/app/filters?result='+(error?'error':'saved'));
}
