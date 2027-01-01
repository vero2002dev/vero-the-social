import Link from 'next/link';
import { getTranslator } from '@/lib/i18n/server';
export default async function AuthCodeErrorPage() {
  const t = await getTranslator();
  return <main className="min-h-[100dvh] flex items-center justify-center bg-[#080808] px-6 text-white"><section className="w-full max-w-md space-y-5">
    <h1 className="text-4xl font-bold">VERO</h1>
    <h2 className="text-xl font-bold">{t('Entra na tua conta')}</h2>
    <p className="text-gray-300">{t('O email pode já estar confirmado. Não foi possível iniciar sessão automaticamente; entra com o teu email e palavra-passe.')}</p>
    <Link href="/auth/login" className="block rounded-lg bg-primary p-3.5 text-center font-bold">{t('Entrar')}</Link>
    <p className="text-sm text-gray-400">{t('Se o login indicar que o email ainda não foi confirmado, pede um novo link.')}</p>
    <Link href="/auth/resend-confirmation" className="block underline">{t('Reenviar email de confirmação')}</Link>
    <Link href="/auth/forgot-password" className="block underline">{t('Recuperar palavra-passe')}</Link>
  </section></main>;
}
