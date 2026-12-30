'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { createClient } from '@/lib/supabase/client';
import LanguagePicker from '@/components/LanguagePicker';
import { useT } from '@/components/LocaleProvider';

export default function ForgotPasswordPage() {
  const t = useT();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [failed, setFailed] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setFailed(false);
    try {
      const { error } = await createClient().auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}/auth/recovery/callback`,
      });
      // Do not reveal whether the address is registered.
      if (error && !['user_not_found', 'email_not_confirmed'].includes(error.code ?? '')) {
        setFailed(true);
      } else {
        setSent(true);
      }
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-[100dvh] flex items-center justify-center bg-[#080808] px-6 py-10 text-white">
      <section className="w-full max-w-md space-y-6">
        <Link href="/auth/login" className="block text-center text-4xl font-bold tracking-tight">VERO</Link>
        <LanguagePicker />
        <h1 className="text-2xl font-bold">{t('Recuperar palavra-passe')}</h1>
        {sent ? (
          <div className="space-y-4" role="status">
            <p className="text-sm text-gray-300">{t('Se existir uma conta com este email, receberás um link de recuperação. Verifica também o spam.')}</p>
            <p className="text-sm text-gray-400">{t('Abre o link no mesmo navegador em que pediste a recuperação.')}</p>
            <button type="button" onClick={() => setSent(false)} className="text-sm text-primary font-medium">{t('Tentar outro email')}</button>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-4">
            <p className="text-sm text-gray-400">{t('Indica o email associado à tua conta.')}</p>
            {failed && <p role="alert" className="rounded-lg bg-red-500/10 p-3 text-sm text-red-400">{t('Não foi possível fazer o pedido. Tenta novamente mais tarde.')}</p>}
            <label htmlFor="recovery-email" className="block text-sm text-gray-300">Email</label>
            <input id="recovery-email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="w-full rounded-lg bg-[#121212] border border-neutral-800 p-3.5 text-white focus:border-primary focus:outline-none" />
            <button type="submit" disabled={busy} className="w-full rounded-lg bg-primary p-3.5 font-bold text-white disabled:opacity-50">{t(busy ? 'A enviar…' : 'Enviar link de recuperação')}</button>
          </form>
        )}
        <Link href="/auth/login" className="block text-center text-sm text-gray-400 hover:text-white">{t('Voltar ao login')}</Link>
      </section>
    </main>
  );
}
