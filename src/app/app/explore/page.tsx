'use client';

import { Heart, SkipForward, Zap, Bell, CircleUserRound } from "lucide-react";
import DiscoverMedia from "@/components/DiscoverMedia";
import { createClient } from "@/lib/supabase/client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";

export default function ExplorePage() {
    const verticalStart = useRef<number|null>(null);
    const [profiles, setProfiles] = useState<any[]>([]);
    const [matchModal, setMatchModal] = useState<any>(null);
    const [myAvatar, setMyAvatar] = useState<string|null>(null);
    const [currentIndex, setCurrentIndex] = useState(0);
    const [loading, setLoading] = useState(true);
    const [swiping, setSwiping] = useState(false);
    const [errorText, setErrorText] = useState('');
    const submitting = useRef(false);

    const supabase = createClient();

    // Fetch Candidates
    useEffect(() => {
        const fetchCandidates = async () => {
            setLoading(true);
            const { data: { user } } = await supabase.auth.getUser();
            if (!user) { setErrorText('Inicia sessão para continuar.'); setLoading(false); return; }

            const { data: own } = await supabase.from("profiles").select("avatar_url").eq("id", user.id).maybeSingle();
            setMyAvatar(own?.avatar_url ?? null);

            // Use server-side filtering for scalability
            const { data, error } = await supabase
                .rpc('get_candidates', { limit_count: 10 });

            if (data) {
                setProfiles(data);
            } else {
                setErrorText("Não foi possível carregar os perfis.");
            }
            setLoading(false);
        };

        fetchCandidates();
    }, [supabase]);

    const handleSwipe = async (direction: 'left' | 'right' | 'superlike') => {
        if (submitting.current || currentIndex >= profiles.length) return;
        const target = profiles[currentIndex];
        const action = direction === 'right' ? 'like' : direction === 'superlike' ? 'superlike' : 'pass';
        submitting.current = true;
        setSwiping(true);
        setErrorText('');
        try {
            const { data, error } = await supabase.rpc('handle_new_swipe', {
                target_id: target.id,
                interaction_type: action
            });
            if (error || !data) throw Error();
            if (data.is_match && data.connection_id) {
                setMatchModal({ profile: target, room: data.connection_id });
            }
            setCurrentIndex(prev => prev + 1);
        } catch {
            setErrorText('Não foi possível guardar a ação. Tenta novamente.');
        } finally {
            submitting.current = false;
            setSwiping(false);
        }
    };

    // Current card to display
    const currentProfile = profiles[currentIndex];

    // Fallback if no more profiles
    if (!loading && (!currentProfile) && !matchModal) {
        return (
            <div className="flex h-full flex-col items-center justify-center bg-background-light dark:bg-black text-center px-6">
                <div className="w-20 h-20 bg-surface-accent/20 rounded-full flex items-center justify-center mb-6 animate-pulse">
                    <span className="material-symbols-outlined text-primary text-4xl">radar</span>
                </div>
                <h2 className="text-xl font-bold mb-2 text-slate-900 dark:text-white">{errorText || "Não há mais perfis disponíveis."}</h2>
                <p className="text-gray-500 mb-8">Ajusta os filtros ou volta mais tarde.</p>
                <button
                    onClick={() => window.location.reload()}
                    className="px-6 py-3 rounded-full bg-surface-accent/10 text-primary font-bold hover:bg-surface-accent/20 transition-colors"
                >
                    Atualizar Radar
                </button>
            </div>
        );
    }

    if (loading) {
        return (
            <div className="flex h-full items-center justify-center bg-black">
                <div className="w-12 h-12 border-4 border-primary border-t-transparent rounded-full animate-spin"></div>
            </div>
        );
    }

    return (
        <>
            {/* MATCH OVERLAY MODAL */}
            {matchModal && (
                <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/95 backdrop-blur-xl animate-in fade-in duration-500">
                    <h2 className="text-5xl font-black text-transparent bg-clip-text bg-gradient-to-r from-primary to-green-400 mb-8 tracking-tighter animate-bounce">
                        É match!
                    </h2>

                    <div className="flex items-center justify-center gap-4 mb-12">
                        <div className="w-24 h-24 rounded-full border-4 border-white/20 overflow-hidden grid place-items-center">
                            {myAvatar ? <img src={myAvatar} alt="" className="w-full h-full object-cover"/> : <CircleUserRound size={52}/>}
                        </div>

                        <div className="flex items-center justify-center text-primary text-3xl font-bold">
                            X
                        </div>

                        <div className="w-24 h-24 rounded-full border-4 border-primary overflow-hidden shadow-[0_0_30px_rgba(84,155,140,0.6)]">
                            {matchModal.profile.avatar_url ? <img src={matchModal.profile.avatar_url} alt="" className="w-full h-full object-cover"/> : <CircleUserRound size={52}/>}
                        </div>
                    </div>

                    <p className="text-white text-lg mb-8 text-center max-w-xs font-medium">
                        Tu e <span className="text-primary font-bold">{matchModal.profile.display_name || matchModal.profile.couple_name}</span> gostaram um do outro.
                    </p>

                    <Link href={'/app/chats/' + matchModal.room}
                        className="w-64 py-4 rounded-full bg-primary text-background-dark font-bold text-lg text-center"
                    >
                        Abrir conversa
                    </Link>

                    <button
                        onClick={() => setMatchModal(null)}
                        className="mt-6 text-gray-500 font-medium hover:text-white uppercase tracking-widest text-xs"
                    >
                        Continuar no Discover
                    </button>

                </div>
            )}

            {/* Header */}
            {currentProfile && <article className="vero-card vero-vertical-deck"
                onTouchStart={e=>{verticalStart.current=(e.target as HTMLElement).closest('button,a,input')?null:e.touches[0].clientY;}}
                onTouchEnd={e=>{if(verticalStart.current===null)return;const dy=e.changedTouches[0].clientY-verticalStart.current;verticalStart.current=null;if(dy < -55)void handleSwipe('left');}}
                onTouchCancel={()=>{verticalStart.current=null;}}>
                <DiscoverMedia key={currentProfile.id} uid={currentProfile.id} avatar={currentProfile.avatar_url}/>
                <Link className="absolute right-5 top-20" href="/app/notifications" aria-label="Notificações"><Bell/></Link>
                <div className="vero-card-copy">
                    <h1>{currentProfile.couple_name || currentProfile.display_name}</h1>
                    <p>{currentProfile.bio}</p>
                </div>
                {errorText && <p role="alert" className="absolute top-32 left-5 right-5 rounded-xl bg-black/80 p-3">{errorText}</p>}
                <aside className="vero-card-actions">
                    <button disabled={swiping} onClick={()=>handleSwipe('right')}><Heart fill="currentColor" className="like"/>Like</button>
                    <button disabled={swiping} onClick={()=>handleSwipe('superlike')}><Zap/>Conectar</button>
                    <button disabled={swiping} onClick={()=>handleSwipe('left')}><SkipForward className="skip"/>Passar</button>
                </aside>
            </article>}
        </>
    );
}
