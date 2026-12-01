import { formatRupiah } from '@monopoli/shared';
import { RotateCcw, Trophy } from 'lucide-react';
import { useGameStore } from '../store/gameStore';

export function GameOverModal() {
  const { gameState, playType, startOfflineMatch, goHome } = useGameStore();
  if (!gameState || gameState.phase !== 'GAME_OVER') return null;

  const winner = gameState.players.find((p) => p.id === gameState.winnerId);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Permainan Selesai"
      className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4"
    >
      <div className="w-full max-w-md bg-[#132623] border border-amber-400/50 rounded-3xl p-6 text-center space-y-5 shadow-2xl animate-pop-in">
        <div className="mx-auto w-16 h-16 rounded-full bg-amber-400/20 border border-amber-400 flex items-center justify-center text-amber-300">
          <Trophy className="w-8 h-8" />
        </div>
        <div>
          <div className="text-xs uppercase tracking-widest text-amber-300 font-bold">Pemenang Monopoli Nusantara</div>
          <h2 className="font-display text-3xl font-bold mt-1">{winner?.name ?? 'Taipan Nusantara'}</h2>
          <div className="text-xs text-slate-400 mt-1">Total {gameState.turnNumber} giliran dimainkan</div>
        </div>

        <div className="space-y-2 text-left">
          {gameState.rankings.map((r, idx) => {
            const p = gameState.players.find((x) => x.id === r.playerId)!;
            const propCount = Object.values(gameState.properties).filter((pr) => pr.ownerId === p.id).length;
            return (
              <div
                key={r.playerId}
                className="flex items-center justify-between px-3.5 py-2.5 rounded-2xl bg-[#0C1917]/85 border border-white/10 text-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-bold text-amber-300">#{idx + 1}</span>
                  <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: p.color }} />
                  <div className="min-w-0">
                    <div className="font-bold truncate">{p.name}</div>
                    {!r.bankrupt && (
                      <div className="text-[10px] text-slate-400">
                        Kas {formatRupiah(p.cash, true)} • {propCount} Properti
                      </div>
                    )}
                  </div>
                </div>
                <span className="font-bold text-emerald-300 shrink-0">
                  {r.bankrupt ? 'Bangkrut' : formatRupiah(r.netWorth, true)}
                </span>
              </div>
            );
          })}
        </div>

        <div className="grid grid-cols-1 gap-2">
          {playType !== 'online' && (
            <button
              type="button"
              onClick={startOfflineMatch}
              className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 font-display font-bold text-base flex items-center justify-center gap-2"
            >
              <RotateCcw className="w-4 h-4" /> Main Lagi
            </button>
          )}
          <button
            type="button"
            onClick={goHome}
            className="w-full py-3 rounded-2xl bg-[#0C1917] hover:bg-[#19332F] border border-white/15 text-slate-200 font-bold text-sm"
          >
            Kembali ke Menu Utama
          </button>
        </div>
      </div>
    </div>
  );
}
