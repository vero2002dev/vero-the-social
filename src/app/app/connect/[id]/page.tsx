import { getTranslator,getLocale } from '@/lib/i18n/server';
import VideoCall from "@/components/VideoCall";
import { connectUser } from '@/lib/supabase/connect-user';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChevronLeft, RefreshCw, Send, ShieldCheck } from 'lucide-react';
import { VeroAvatar } from '@/components/VeroSurface';
import { changeRoom } from '../actions';

export default async function RoomPage({
  params, searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ result?: string }>;
}) {
  const t=await getTranslator();
  const { db } = await connectUser();
  const [{ id }, { result }] = await Promise.all([params, searchParams]);
  if (!/^[1-9]\d{0,18}$/.test(id) || BigInt(id) > BigInt('9223372036854775807')) notFound();
  const { data: room, error } = await db.rpc('vero_room', { p_room: id });
  if (error || !room) notFound();

  return (
    <main className="vero-chat">
      <header className="vero-chat-header"><Link href="/app/connect?view=matches" className="vero-icon-button" aria-label={t("Voltar às ligações")}><ChevronLeft/></Link><VeroAvatar name={room.name}/><h1>{room.name}</h1><a href={`/app/connect/${id}`} className="vero-icon-button" aria-label={t("Atualizar")}><RefreshCw size={18}/></a></header>
      {result === 'error' && <p role="alert">{t("Não foi possível concluir a operação.")}</p>}
      <VideoCall room={id} />
      {room.messages.length === 0 && <p>{t("A conversa está aberta.")}</p>}
      <ul className="vero-message-list">
        {room.messages.map(message => (
          <li key={message.id} className={`vero-message ${message.mine ? "mine" : "theirs"}`}>
            {message.body}
          </li>
        ))}
      </ul>
      <form action={changeRoom} className="vero-composer">
        <input type="hidden" name="room" value={id} />
        <label className="sr-only" htmlFor="message">{t("Mensagem")}</label>
        <textarea id="message" name="text" maxLength={1000} required placeholder={t("Mensagem")} rows={2} className="vero-message-input" />
        <button className="vero-send" type="submit" name="action" value="send" aria-label={t("Enviar")}><Send size={20}/></button>
      </form>
      <details className="vero-chat-safety">
        <summary><ShieldCheck size={16}/>{t("Bloquear ou denunciar")}</summary>
        <form action={changeRoom} className="mt-2 space-y-2">
          <input type="hidden" name="room" value={id} />
          <label htmlFor="reason">{t("Motivo da denúncia")}</label>
          <textarea id="reason" name="text" maxLength={500} required className="w-full rounded border border-white/25 bg-black p-2" />
          <button className="mr-3 underline" type="submit" name="action" value="report">{t("Denunciar e bloquear")}</button>
          <button className="underline" type="submit" name="action" value="block" formNoValidate>{t("Bloquear")}</button>
        </form>
      </details>
    </main>
  );
}
