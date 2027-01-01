'use server';
import { cookies } from 'next/headers';
import { isLocale } from './index';
export async function setLocale(locale:string){
  if(!isLocale(locale))return false;
  (await cookies()).set('vero_locale',locale,{path:'/',httpOnly:true,sameSite:'lax',secure:process.env.NODE_ENV==='production',maxAge:31536000});
  return true;
}
