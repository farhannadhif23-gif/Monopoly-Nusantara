import { useEffect, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { useGameStore } from '../store/gameStore';
import { getPlayerRotationDeg, isLocalHumanControlled } from '../utils/partyLayout';

export function CardModal() {
  const { gameState, playType, profile, dispatchAction } = useGameStore();
  const [dismissedId, setDismissedId] = useState<string | null>(null);

  const card = gameState?.lastCard ?? null;
  const key = card ? `${card.id}_${gameState?.turnNumber}` : null;

  useEffect(() => {
    if (!key) return;
    const t = setTimeout(() => setDismissedId(key), 4200);
    return () => clearTimeout(t);
  }, [key]);

  if (!gameState) return null;

  const currentPlayer = gameState.players[gameState.currentPlayerIndex];
  const rotateDeg = getPlayerRotationDeg(playType, gameState, currentPlayer?.id);

  // Angklung Skill: Interactive 2-Card Choice Modal
  if (
    gameState.phase === 'CHOOSE_CARD' &&
    gameState.pendingCardChoices &&
    isLocalHumanControlled(playType, currentPlayer, profile.playerId)
  ) {
    const [c1, c2] = gameState.pendingCardChoices;
    const isDanaUmum = c1.deck === 'dana_umum';
    return (
      <div className="fixed inset-0 z-40 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Skill Angklung - Pilih 1 dari 2 Kartu"
          className={`w-full max-w-md bg-[#132623] border-2 border-amber-400/70 rounded-3xl p-4 space-y-3 shadow-2xl animate-pop-in ${
            rotateDeg === 180 ? 'rotate-180' : ''
          }`}
        >
          <div className="text-center space-y-0.5">
            <div className="text-[11px] uppercase tracking-widest font-extrabold text-amber-300">
              🎋 Skill Angklung — Harmoni Ganda
            </div>
            <div className="font-display text-lg font-bold text-white">
              {currentPlayer.name}, Pilih 1 Kartu {isDanaUmum ? 'Dana Umum' : 'Kesempatan'}!
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {[c1, c2].map((option) => (
              <button
                key={option.id}
                type="button"
                onClick={() =>
                  dispatchAction({ type: 'CHOOSE_CARD', playerId: currentPlayer.id, cardId: option.id })
                }
                className={`text-left p-3.5 rounded-2xl border-2 transition hover:scale-[1.02] active:scale-[0.98] cursor-pointer ${
                  isDanaUmum
                    ? 'bg-gradient-to-br from-sky-950 to-[#0C1917] border-sky-400/65 hover:border-amber-300 text-sky-50'
                    : 'bg-gradient-to-br from-amber-950 to-[#1E1006] border-amber-400/65 hover:border-emerald-300 text-amber-50'
                }`}
              >
                <div className="font-display text-base font-bold text-amber-200">{option.title}</div>
                <div className="text-xs opacity-90 mt-1 leading-relaxed">{option.description}</div>
                <div className="mt-2.5 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-400 text-slate-950 text-[10px] font-extrabold">
                  Pilih Kartu Ini
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (!card || !key || dismissedId === key) return null;

  const isDanaUmum = card.deck === 'dana_umum';

  return (
    <div
      className={`fixed inset-x-0 z-30 flex justify-center px-4 pointer-events-none ${
        playType === 'party_local' ? 'top-1/2 -translate-y-1/2' : 'top-[calc(var(--hud-top-height,168px)+8px)]'
      }`}
    >
      <button
        type="button"
        onClick={() => setDismissedId(key)}
        className={`pointer-events-auto text-left w-full max-w-sm rounded-3xl p-4 border-2 shadow-2xl animate-pop-in cursor-pointer focus:outline-none focus:ring-2 focus:ring-amber-400 ${
          rotateDeg === 180 ? 'rotate-180' : ''
        } ${
          isDanaUmum
            ? 'bg-gradient-to-br from-sky-950 to-[#0C1917] border-sky-400/65 text-sky-50'
            : 'bg-gradient-to-br from-amber-950 to-[#1E1006] border-amber-400/65 text-amber-50'
        }`}
      >
        <div className="flex items-center justify-between text-[11px] uppercase tracking-wider font-bold opacity-85">
          <span className="flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-amber-300" />
            {isDanaUmum ? 'Kartu Dana Umum' : 'Kartu Kesempatan'}
          </span>
          <span className="text-[10px] opacity-65">Ketuk untuk tutup</span>
        </div>
        <div className="font-display text-lg font-bold mt-1 text-amber-200">{card.title}</div>
        <div className="text-xs opacity-90 mt-1 leading-relaxed">{card.description}</div>
      </button>
    </div>
  );
}
