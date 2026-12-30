import Link from 'next/link';
import { getTranslator } from '@/lib/i18n/server';
export default async function AuthCodeErrorPage() {
  const t = await getTranslator();
  return <main className="min-h-[100dvh] flex items-center justify-center bg-[#080808] px-6 text-white"><section className="w-full max-w-md space-y-5"><h1 className="text-4xl font-bold">VERO</h1><p role="alert" className="text-gray-300">{t('Não foi possível confirmar o link. Pode ter expirado ou ter sido aberto noutro navegador.')}</p><Link href="/auth/login" className="block rounded-lg bg-primary p-3.5 text-center font-bold">{t('Voltar ao login')}</Link></section></main>;
}
