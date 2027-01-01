'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useT } from '@/components/LocaleProvider';

export default function ResendConfirmation() {
  const t = useT();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [failed, setFailed] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setFailed(false);
    try {
      const { error } = await createClient().auth.resend({type: 'signup', email: email.trim(), options: {emailRedirectTo: location.origin + '/auth/callback'}});
      // Avoid revealing whether a given address exists or is already confirmed.
      if (error && !['user_not_found','email_exists','user_already_exists','email_already_confirmed'].includes(error.code ?? '')) setFailed(true);
      else setSent(true);
    } catch { setFailed(true); }
    finally { setBusy(false); }
  }
  return <main className="min-h-[100dvh] flex items-center justify-center bg-[#080808] px-6 text-white"><section className="w-full max-w-md space-y-5">
    <h1 className="text-4xl font-bold">VERO</h1>
    <h2 className="text-xl font-bold">{t('Reenviar email de confirmação')}</h2>
    {sent ? <p role="status">{t('Se a tua conta aguardar confirmação, receberás um novo email. Se já confirmaste o email, entra normalmente.')}</p> :
    <form className="space-y-4" onSubmit={submit}>
      {failed && <p role="alert">{t('Não foi possível fazer o pedido. Tenta novamente mais tarde.')}</p>}
      <label htmlFor="resend-email">Email</label>
      <input id="resend-email" required type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} className="block w-full rounded-lg bg-[#121212] p-3 border border-neutral-800"/>
      <button disabled={busy} className="w-full rounded-lg bg-primary p-3.5 font-bold disabled:opacity-50">{t(busy?'A enviar…':'Reenviar email de confirmação')}</button>
    </form>}
    <Link href="/auth/login" className="block underline">{t('Voltar ao login')}</Link>
  </section></main>;
}
