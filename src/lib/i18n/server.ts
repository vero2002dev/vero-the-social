import 'server-only';
import { cookies } from 'next/headers';
import { isLocale, translator } from './index';
export async function getLocale(){
  const requested=(await cookies()).get('vero_locale')?.value;
  return isLocale(requested)?requested:'pt';
}
export async function getTranslator(){return translator(await getLocale())}
