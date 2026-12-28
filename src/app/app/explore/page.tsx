'use client';

import { Heart, SkipForward, Zap, Bell } from "lucide-react";
import DiscoverMedia from "@/components/DiscoverMedia";
import { createClient } from "@/lib/supabase/client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";

// Mock fallbacks for visuals until DB is populated
const MOCK_PROFILE = {
    id: 'mock',
    display_name: 'Novo Usuário',
    bio: 'Carregando...',
    avatar_url: null
};

export default function ExplorePage() {
    const verticalStart = useRef<number|null>(null);
    const [profiles, setProfiles] = useState<any[]>([]);
    const [matchModal, setMatchModal] = useState<any>(null); // { profile: ... }
    const [currentIndex, setCurrentIndex] = useState(0);
    const [loading, setLoading] = useState(true);
    const [swipeDirection, setSwipeDirection] = useState<'left' | 'right' | null>(null);

    const supabase = createClient();

    // Fetch Candidates
    useEffect(() => {
        const fetchCandidates = async () => {
            setLoading(true);
            const { data: { user } } = await supabase.auth.getUser();
            if (!user) return;

            // Use server-side filtering for scalability
            const { data, error } = await supabase
                .rpc('get_candidates', { limit_count: 10 });

            if (data) {
                setProfiles(data);
            } else {
                console.error("Error fetching profiles:", error);
            }
            setLoading(false);
        };

        fetchCandidates();
    }, [supabase]);

    const handleSwipe = async (direction: 'left' | 'right' | 'superlike') => {
        if (profiles.length === 0 || currentIndex >= profiles.length) return;

        const target = profiles[currentIndex];
        const action = direction === 'right' ? 'like' : direction === 'superlike' ? 'superlike' : 'pass';

        setSwipeDirection(direction as any);

        // OPTIMISTIC UPDATE:
        // 1. Move to next card immediately (for UX speed)
        // 2. Process database in background
        const currentSwipeIndex = currentIndex;
        setCurrentIndex(prev => prev + 1);
        setSwipeDirection(null);

        // Background Processing
        setTimeout(async () => {
            const { data: { user } } = await supabase.auth.getUser();

            if (user) {
                // Call server-side match logic
                const { data, error } = await supabase.rpc('handle_new_swipe', {
                    target_id: target.id,
                    interaction_type: action
                });

                // Check for MATCH!
                if (data && data.is_match) {
                    setMatchModal(target);
                }
            }
        }, 300); // Small delay to sync with animation if needed
    };

    // Current card to display
    const currentProfile = profiles[currentIndex];

    // Fallback if no more profiles
    if (!loading && (!currentProfile)) {
        return (
            <div className="flex h-full flex-col items-center justify-center bg-background-light dark:bg-black text-center px-6">
                <div className="w-20 h-20 bg-surface-accent/20 rounded-full flex items-center justify-center mb-6 animate-pulse">
                    <span className="material-symbols-outlined text-primary text-4xl">radar</span>
                </div>
                <h2 className="text-xl font-bold mb-2 text-slate-900 dark:text-white">Não há mais ninguém por perto.</h2>
                <p className="text-gray-500 mb-8">Volte mais tarde para ver novas pessoas.</p>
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
                        IT'S A MATCH!
                    </h2>

                    <div className="flex items-center justify-center gap-4 mb-12">
                        {/* My Avatar (Placeholder current user) */}
                        <div className="w-24 h-24 rounded-full border-4 border-white/20 overflow-hidden relative">
                            <div className="absolute inset-0 bg-gray-800 animate-pulse"></div>
                            {/* In real app, fetch my avatar here too */}
                        </div>

                        <div className="flex items-center justify-center text-primary text-3xl font-bold">
                            X
                        </div>

                        <div className="w-24 h-24 rounded-full border-4 border-primary overflow-hidden shadow-[0_0_30px_rgba(84,155,140,0.6)]">
                            <img src={matchModal.avatar_url} className="w-full h-full object-cover" />
                        </div>
                    </div>

                    <p className="text-white text-lg mb-8 text-center max-w-xs font-medium">
                        You and <span className="text-primary font-bold">{matchModal.display_name || matchModal.couple_name}</span> liked each other.
                    </p>

                    <button
                        onClick={() => {
                            setMatchModal(null);
                            // In future: Redirect to chat
                        }}
                        className="w-64 py-4 rounded-full bg-primary text-background-dark font-bold text-lg hover:bg-green-500 transition-all active:scale-95 shadow-xl shadow-primary/20"
                    >
                        SEND MESSAGE
                    </button>

                    <button
                        onClick={() => setMatchModal(null)}
                        className="mt-6 text-gray-500 font-medium hover:text-white uppercase tracking-widest text-xs"
                    >
                        Keep Swiping
                    </button>

                </div>
            )}

            {/* Header */}
            <article className="vero-card vero-vertical-deck"
                onTouchStart={e=>{verticalStart.current=(e.target as HTMLElement).closest('button,a,input')?null:e.touches[0].clientY;}}
                onTouchEnd={e=>{if(verticalStart.current===null)return;const dy=e.changedTouches[0].clientY-verticalStart.current;verticalStart.current=null;if(dy < -55)void handleSwipe('left');}}
                onTouchCancel={()=>{verticalStart.current=null;}}>
                <DiscoverMedia key={currentProfile.id} uid={currentProfile.id} avatar={currentProfile.avatar_url}/>
                <Link className="absolute right-5 top-20" href="/app/notifications" aria-label="Notificações"><Bell/></Link>
                <div className="vero-card-copy">
                    <h1>{currentProfile.couple_name || currentProfile.display_name}</h1>
                    <p>{currentProfile.bio}</p>
                </div>
                <aside className="vero-card-actions">
                    <button onClick={()=>handleSwipe('right')}><Heart fill="currentColor" className="like"/>Like</button>
                    <button onClick={()=>handleSwipe('superlike')}><Zap/>Conectar</button>
                    <button onClick={()=>handleSwipe('left')}><SkipForward className="skip"/>Passar</button>
                </aside>
            </article>
        </>
    );
}
