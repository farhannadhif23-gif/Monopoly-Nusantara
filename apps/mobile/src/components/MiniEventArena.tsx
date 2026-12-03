import { useEffect, useRef, useState } from 'react';
import { formatRupiah } from '@monopoli/shared';
import { Trophy, Zap } from 'lucide-react';
import { useGameStore } from '../store/gameStore';
import { sfx } from '../audio/sfx';
import { getPlayerCorner, isTopPartySeat, type PartyCorner } from '../utils/partyLayout';

const CORNER_POS: Record<PartyCorner, string> = {
  'bottom-left': 'bottom-3 left-3',
  'bottom-right': 'bottom-3 right-3',
  'top-left': 'top-3 left-3',
  'top-right': 'top-3 right-3',
};

const DURATION_MS = 5000;

export function MiniEventArena() {
  const { gameState, activeMiniEvent, completeMiniEvent } = useGameStore();
  const [stage, setStage] = useState<'countdown' | 'active' | 'result'>('countdown');
  const [countdown, setCountdown] = useState(3);
  const [timeLeftMs, setTimeLeftMs] = useState(DURATION_MS);
  const [taps, setTaps] = useState<Record<string, number>>({});
  const [winnerId, setWinnerId] = useState<string | null>(null);

  const tapsRef = useRef<Record<string, number>>({});
  const lastSoundRef = useRef(0);

  // Reset state whenever a new Mini-Event triggers
  useEffect(() => {
    if (!activeMiniEvent || !gameState) return;
    const init: Record<string, number> = {};
    for (const p of gameState.players) {
      if (!p.bankrupt) init[p.id] = 0;
    }
    tapsRef.current = init;
    setTaps(init);
    setWinnerId(null);
    setStage('countdown');
    setCountdown(3);
    setTimeLeftMs(DURATION_MS);
  }, [activeMiniEvent?.id]);

  // Countdown 3 -> 2 -> 1 -> Active
  useEffect(() => {
    if (!activeMiniEvent || stage !== 'countdown') return;
    if (countdown <= 0) {
      setStage('active');
      sfx.playAuctionGavel();
      return;
    }
    const t = window.setTimeout(() => {
      setCountdown((c) => c - 1);
      sfx.playAuctionBid();
    }, 750);
    return () => window.clearTimeout(t);
  }, [activeMiniEvent, stage, countdown]);

  // 5-second active phase timer + fair Bot AI tapping
  useEffect(() => {
    if (!activeMiniEvent || !gameState || stage !== 'active') return;
    const endAt = Date.now() + DURATION_MS;

    const timer = window.setInterval(() => {
      const rem = Math.max(0, endAt - Date.now());
      setTimeLeftMs(rem);
      if (rem <= 0) {
        window.clearInterval(timer);
        // Determine highest taps winner
        let bestId: string | null = null;
        let bestScore = -1;
        for (const p of gameState.players) {
          if (p.bankrupt) continue;
          const score = tapsRef.current[p.id] ?? 0;
          if (score > bestScore) {
            bestScore = score;
            bestId = p.id;
          }
        }
        setWinnerId(bestId);
        setStage('result');
        window.setTimeout(() => {
          completeMiniEvent(bestId);
        }, 2100);
      }
    }, 60);

    // Fair Bot AI auto-tappers
    const aiIntervals: number[] = [];
    for (const p of gameState.players) {
      if (!p.isAI || p.bankrupt) continue;
      const intervalMs = p.aiDifficulty === 'taipan' ? 132 : p.aiDifficulty === 'santai' ? 225 : 168;
      const iv = window.setInterval(() => {
        tapsRef.current = { ...tapsRef.current, [p.id]: (tapsRef.current[p.id] ?? 0) + 1 };
        setTaps({ ...tapsRef.current });
      }, intervalMs);
      aiIntervals.push(iv);
    }

    return () => {
      window.clearInterval(timer);
      aiIntervals.forEach((iv) => window.clearInterval(iv));
    };
  }, [activeMiniEvent, gameState, stage, completeMiniEvent]);

  if (!activeMiniEvent || !gameState) return null;

  const isThr = activeMiniEvent.kind === 'rebutan_thr';
  const title = isThr ? '🧧 REBUTAN THR NUSANTARA!' : '🎋 LOMBA PANJAT PINANG!';
  const actionVerb = isThr ? 'AMBIL THR!' : 'PANJAT!';
  const maxTaps = Math.max(10, ...Object.values(taps));
  const winner = winnerId ? gameState.players.find((p) => p.id === winnerId) : null;

  const handleTap = (playerId: string) => {
    if (stage !== 'active') return;
    tapsRef.current = { ...tapsRef.current, [playerId]: (tapsRef.current[playerId] ?? 0) + 1 };
    setTaps({ ...tapsRef.current });
    const now = performance.now();
    if (now - lastSoundRef.current > 75) {
      lastSoundRef.current = now;
      sfx.playAuctionBid();
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm select-none touch-none">
      {/* Center Dual-Orientation Arena Hub */}
      <div className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[275px] sm:w-[340px] rounded-3xl bg-[#132623]/98 border-2 border-amber-400 shadow-2xl overflow-hidden animate-pop-in text-center">
        {/* Top Mirrored Banner for P3/P4 */}
        <div className="px-4 py-2 rotate-180 bg-gradient-to-r from-amber-500/25 via-emerald-500/20 to-amber-500/25 border-t border-white/10">
          <div className="font-display text-xs font-extrabold text-amber-200">{title}</div>
          <div className="text-[11px] font-bold text-white">
            {stage === 'countdown'
              ? `SIAP... ${countdown > 0 ? countdown : 'MULAI!'}`
              : stage === 'active'
                ? `TAP SECEPATNYA! ${(timeLeftMs / 1000).toFixed(1)}d`
                : `🏆 ${winner?.name ?? 'Pemenang'} +${formatRupiah(activeMiniEvent.reward, true)}`}
          </div>
        </div>

        {/* Countdown Progress Bar */}
        <div className="w-full h-2 bg-[#0C1917]">
          <div
            className="h-full bg-gradient-to-r from-amber-400 to-emerald-400 transition-all duration-75"
            style={{
              width: stage === 'active' ? `${(timeLeftMs / DURATION_MS) * 100}%` : stage === 'countdown' ? '100%' : '0%',
            }}
          />
        </div>

        {/* Bottom Normal Banner for P1/P2 */}
        <div className="px-4 py-3 space-y-1">
          <div className="font-display text-sm sm:text-base font-extrabold text-amber-300">{title}</div>
          {stage === 'countdown' && (
            <div className="font-display text-5xl font-extrabold text-white animate-pop-in">
              {countdown > 0 ? countdown : 'MULAI!'}
            </div>
          )}
          {stage === 'active' && (
            <div className="flex items-center justify-center gap-2">
              <Zap className="w-5 h-5 text-amber-300 animate-pulse" />
              <span className="font-mono text-3xl font-extrabold text-white">{(timeLeftMs / 1000).toFixed(1)}d</span>
            </div>
          )}
          {stage === 'result' && (
            <div className="space-y-0.5 animate-pop-in">
              <div className="inline-flex items-center gap-1.5 text-emerald-300 font-display text-lg font-extrabold">
                <Trophy className="w-5 h-5 text-amber-300" /> {winner?.name ?? 'Pemenang'}!
              </div>
              <div className="text-xs font-bold text-amber-200">
                Hadiah {formatRupiah(activeMiniEvent.reward, true)} dari Bank Nusantara!
              </div>
            </div>
          )}
          <div className="text-[11px] text-emerald-100/75">
            Hadiah Pemenang: <b className="text-amber-300">{formatRupiah(activeMiniEvent.reward, true)}</b>
          </div>
        </div>
      </div>

      {/* 2–4 Simultaneous Multi-Touch Tap Pads */}
      {gameState.players.map((p, idx) => {
        if (p.bankrupt) return null;
        const corner = getPlayerCorner(idx, gameState.players.length);
        const topSeat = isTopPartySeat(idx, gameState.players.length);
        const count = taps[p.id] ?? 0;
        const pct = Math.min(100, (count / maxTaps) * 100);
        const isWinner = stage === 'result' && winnerId === p.id;

        return (
          <div key={p.id} className={`fixed safe-pad ${CORNER_POS[corner]}`}>
            <div
              className={`w-[210px] sm:w-[244px] rounded-2xl border-2 p-2.5 shadow-2xl backdrop-blur-md transition ${
                topSeat ? 'rotate-180' : ''
              } ${
                isWinner
                  ? 'bg-emerald-950/95 border-amber-300 ring-2 ring-amber-300/60 scale-105'
                  : 'bg-[#132623]/95 border-white/25'
              }`}
              style={!isWinner ? { borderColor: p.color } : undefined}
            >
              <div className="flex items-center justify-between text-xs mb-1.5">
                <span className="font-extrabold text-white flex items-center gap-1.5 truncate">
                  <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: p.color }} />
                  <span className="truncate">{p.name}</span>
                </span>
                <span className="font-mono font-extrabold text-amber-300 text-sm">{count} tap</span>
              </div>

              <div className="w-full h-2 rounded-full bg-[#0C1917] overflow-hidden mb-2">
                <div
                  className="h-full transition-all duration-75"
                  style={{ width: `${pct}%`, backgroundColor: p.color }}
                />
              </div>

              {p.isAI ? (
                <div className="py-3 rounded-xl bg-sky-500/15 border border-sky-400/35 text-center text-xs font-bold text-sky-200">
                  🤖 AI Sedang Berebut...
                </div>
              ) : (
                <button
                  type="button"
                  disabled={stage !== 'active'}
                  onPointerDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    handleTap(p.id);
                  }}
                  className="w-full py-3.5 rounded-xl font-display text-base font-extrabold text-slate-950 disabled:opacity-40 active:scale-95 transition shadow-lg cursor-pointer"
                  style={{ backgroundColor: stage === 'active' ? '#FACC15' : '#94A3B8' }}
                >
                  {stage === 'countdown' ? 'SIAP-SIAP...' : stage === 'active' ? `⚡ ${actionVerb}` : isWinner ? '🏆 JUARA!' : 'SELESAI'}
                </button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
