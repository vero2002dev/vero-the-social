import 'server-only';
import { redirect } from 'next/navigation';
import { createClient } from './server';
import { appHome } from './schema-mode';

// Check the current authenticated admin on every privileged page, not just its layout.
export async function requireAdmin(){
  const db=await createClient();
  const {data:{user},error:authError}=await db.auth.getUser();
  if(authError||!user)redirect('/auth/login');
  const {data:admin,error}=await db.rpc('is_admin');
  if(error||admin!==true)redirect(appHome());
  return {db,user};
}

export function validReportId(value:unknown):value is string {
  return typeof value==='string' && /^[1-9]\d{0,18}$/.test(value) && BigInt(value)<=BigInt("9223372036854775807");
}
