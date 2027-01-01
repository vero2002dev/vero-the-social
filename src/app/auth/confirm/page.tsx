'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useT } from '@/components/LocaleProvider';
import { emailLinkDestination, parseEmailLink, type EmailLink } from '@/lib/auth/email-link';

export default function ConfirmEmailPage() {
  const t = useT();
  const link = useRef<EmailLink | null>(null);
  const initialized = useRef(false);
  const [kind, setKind] = useState<EmailLink['type'] | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;
    link.current = parseEmailLink(location.search, location.hash);
    // Remove the secret before rendering links or changing routes.
    history.replaceState(history.state, '', location.pathname + location.search);
    if (link.current) setKind(link.current.type);
    else setFailed(true);
  }, []);

  async function confirm() {
    if (!link.current || busy) return;
    const value = link.current;
    setBusy(true);
    try {
      // Only a deliberate user action consumes the one-time token.
      const { data, error } = await createClient().auth.verifyOtp(value);
      if (error || !data.session || !data.user) { setFailed(true); return; }
      link.current = null;
      location.replace(emailLinkDestination(value.type));
    } catch { setFailed(true); }
    finally { setBusy(false); }
  }
  return <main className="min-h-[100dvh] flex items-center justify-center bg-[#080808] px-6 text-white">
    <section className="w-full max-w-md space-y-5">
      <h1 className="text-4xl font-bold">VERO</h1>
      {failed ? <>
        <p role="alert">{t('O link é inválido ou expirou. Pede um novo link.')}</p>
        <Link href="/auth/resend-confirmation" className="block underline">{t('Reenviar email de confirmação')}</Link>
        <Link href="/auth/forgot-password" className="block underline">{t('Recuperar palavra-passe')}</Link>
        <Link href="/auth/login" className="block underline">{t('Voltar ao login')}</Link>
      </> : kind ? <>
        <p>{t(kind === 'recovery' ? 'Confirma que pretendes recuperar a tua palavra-passe.' : 'Confirma que pretendes ativar a tua conta VERO.')}</p>
        <button type="button" disabled={busy} onClick={confirm} className="w-full rounded-lg bg-primary p-3.5 font-bold disabled:opacity-50">{t(busy ? 'A confirmar…' : kind === 'recovery' ? 'Continuar' : 'Confirmar email')}</button>
      </> : <p role="status">{t('A preparar…')}</p>}
    </section>
  </main>;
}
