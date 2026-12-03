import { useEffect, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { useGameStore } from '../store/gameStore';
import { getPlayerRotationDeg } from '../utils/partyLayout';

export function CardModal() {
  const { gameState, playType } = useGameStore();
  const [dismissedId, setDismissedId] = useState<string | null>(null);

  const card = gameState?.lastCard ?? null;
  const key = card ? `${card.id}_${gameState?.turnNumber}` : null;

  useEffect(() => {
    if (!key) return;
    const t = setTimeout(() => setDismissedId(key), 4200);
    return () => clearTimeout(t);
  }, [key]);

  if (!card || !key || dismissedId === key) return null;

  const isDanaUmum = card.deck === 'dana_umum';
  const activePlayerId = gameState?.players[gameState.currentPlayerIndex]?.id;
  const rotateDeg = getPlayerRotationDeg(playType, gameState, activePlayerId);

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
