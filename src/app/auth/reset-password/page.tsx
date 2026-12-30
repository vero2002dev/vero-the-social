import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { getTranslator } from '@/lib/i18n/server';
import ResetPasswordForm from './ResetPasswordForm';
import LanguagePicker from '@/components/LanguagePicker';

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const t = await getTranslator();
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  return (
    <main className="min-h-[100dvh] flex items-center justify-center bg-[#080808] px-6 py-10 text-white">
      <section className="w-full max-w-md space-y-6">
        <Link href="/auth/login" className="block text-center text-4xl font-bold tracking-tight">VERO</Link>
        <LanguagePicker />
        <h1 className="text-2xl font-bold">{t('Definir nova palavra-passe')}</h1>
        {user && !error ? <ResetPasswordForm /> : (
          <div className="space-y-4">
            <p role="alert" className="text-sm text-gray-300">{t('O link é inválido ou expirou. Pede um novo link de recuperação.')}</p>
            <Link href="/auth/forgot-password" className="block rounded-lg bg-primary p-3.5 text-center font-bold">{t('Pedir novo link')}</Link>
          </div>
        )}
      </section>
    </main>
  );
}
