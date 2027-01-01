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
const MIN_TAP_INTERVAL_MS = 45;

export function MiniEventArena() {
  const { gameState, activeMiniEvent, awardMiniEvent, closeMiniEvent } = useGameStore();
  const [stage, setStage] = useState<'countdown' | 'active' | 'result'>('countdown');
  const [countdown, setCountdown] = useState(3);
  const [timeLeftMs, setTimeLeftMs] = useState(DURATION_MS);
  const [taps, setTaps] = useState<Record<string, number>>({});
  const [winnerIds, setWinnerIds] = useState<string[]>([]);

  const tapsRef = useRef<Record<string, number>>({});
  const lastTapAtRef = useRef<Record<string, number>>({});
  const lastSoundRef = useRef(0);

  // Reset state whenever a new Mini-Event triggers
  useEffect(() => {
    if (!activeMiniEvent || !gameState) return;
    const init: Record<string, number> = {};
    for (const p of gameState.players) {
      if (!p.bankrupt) init[p.id] = 0;
    }
    tapsRef.current = init;
    lastTapAtRef.current = {};
    setTaps(init);
    setWinnerIds([]);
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
        // Determine highest taps winner(s) fairly (ties split the reward)
        let bestScore = 0;
        let bestIds: string[] = [];
        for (const p of gameState.players) {
          if (p.bankrupt) continue;
          const score = tapsRef.current[p.id] ?? 0;
          if (score > bestScore) {
            bestScore = score;
            bestIds = [p.id];
          } else if (score > 0 && score === bestScore) {
            bestIds.push(p.id);
          }
        }
        // Credit earned prizes before the result screen can be interrupted by the match deadline.
        if (!awardMiniEvent(bestIds)) return;
        setWinnerIds(bestIds);
        setStage('result');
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
  }, [activeMiniEvent, gameState, stage, awardMiniEvent]);

  // Auto-complete mini-event 2.1s after entering result stage (cleaned up safely on unmount)
  useEffect(() => {
    if (!activeMiniEvent || stage !== 'result') return;
    const t = window.setTimeout(closeMiniEvent, 2100);
    return () => window.clearTimeout(t);
  }, [activeMiniEvent, stage, closeMiniEvent]);

  if (!activeMiniEvent || !gameState) return null;

  const isThr = activeMiniEvent.kind === 'rebutan_thr';
  const title = isThr ? '🧧 REBUTAN THR NUSANTARA!' : '🎋 LOMBA PANJAT PINANG!';
  const actionVerb = isThr ? 'AMBIL THR!' : 'PANJAT!';
  const maxTaps = Math.max(10, ...Object.values(taps));
  const winners = winnerIds
    .map((id) => gameState.players.find((p) => p.id === id))
    .filter((p): p is NonNullable<typeof p> => Boolean(p));
  const isTie = winners.length > 1;
  const rewardShare = winners.length > 0 ? Math.floor(activeMiniEvent.reward / winners.length) : 0;
  const resultSummary =
    winners.length === 0
      ? 'Belum ada tap!'
      : isTie
        ? `🤝 SERI (${winners.map((w) => w.name).join(' & ')}) +${formatRupiah(rewardShare, true)}`
        : `🏆 ${winners[0].name} +${formatRupiah(activeMiniEvent.reward, true)}`;

  const handleTap = (playerId: string) => {
    if (stage !== 'active') return;
    const now = performance.now();
    // Anti multi-finger simultaneous tap exploit (~22 taps/sec cap per player)
    if (now - (lastTapAtRef.current[playerId] ?? 0) < MIN_TAP_INTERVAL_MS) return;
    lastTapAtRef.current[playerId] = now;

    tapsRef.current = { ...tapsRef.current, [playerId]: (tapsRef.current[playerId] ?? 0) + 1 };
    setTaps({ ...tapsRef.current });
    if (now - lastSoundRef.current > 75) {
      lastSoundRef.current = now;
      sfx.playAuctionBid();
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm select-none touch-none"
    >
      {/* Center Dual-Orientation Arena Hub */}
      <div className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[min(72vw,280px)] sm:w-[340px] max-h-[42vh] rounded-3xl bg-[#132623]/98 border-2 border-amber-400 shadow-2xl overflow-hidden animate-pop-in text-center">
        {/* Top Mirrored Banner for P3/P4 */}
        <div className="px-3 sm:px-4 py-1.5 sm:py-2 [@media(max-height:420px)]:py-1 rotate-180 bg-gradient-to-r from-amber-500/25 via-emerald-500/20 to-amber-500/25 border-t border-white/10">
          <div className="font-display text-[11px] sm:text-xs font-extrabold text-amber-200 truncate">{title}</div>
          <div className="text-[10px] sm:text-[11px] font-bold text-white truncate">
            {stage === 'countdown'
              ? `SIAP... ${countdown > 0 ? countdown : 'MULAI!'}`
              : stage === 'active'
                ? `TAP SECEPATNYA! ${(timeLeftMs / 1000).toFixed(1)}d`
                : resultSummary}
          </div>
        </div>

        {/* Countdown Progress Bar */}
        <div className="w-full h-1.5 sm:h-2 bg-[#0C1917]">
          <div
            className="h-full bg-gradient-to-r from-amber-400 to-emerald-400 transition-all duration-75"
            style={{
              width: stage === 'active' ? `${(timeLeftMs / DURATION_MS) * 100}%` : stage === 'countdown' ? '100%' : '0%',
            }}
          />
        </div>

        {/* Bottom Normal Banner for P1/P2 */}
        <div className="px-3 sm:px-4 py-2 sm:py-3 [@media(max-height:420px)]:py-1.5 space-y-0.5 sm:space-y-1">
          <div className="font-display text-xs sm:text-base font-extrabold text-amber-300 truncate">{title}</div>
          {stage === 'countdown' && (
            <div className="font-display text-4xl sm:text-5xl [@media(max-height:420px)]:text-3xl font-extrabold text-white animate-pop-in">
              {countdown > 0 ? countdown : 'MULAI!'}
            </div>
          )}
          {stage === 'active' && (
            <div className="flex items-center justify-center gap-2">
              <Zap className="w-4 h-4 sm:w-5 sm:h-5 text-amber-300 animate-pulse" />
              <span className="font-mono text-2xl sm:text-3xl font-extrabold text-white">{(timeLeftMs / 1000).toFixed(1)}d</span>
            </div>
          )}
          {stage === 'result' && (
            <div className="space-y-0.5 animate-pop-in">
              <div className="inline-flex items-center gap-1.5 text-emerald-300 font-display text-sm sm:text-lg font-extrabold">
                <Trophy className="w-4 h-4 sm:w-5 sm:h-5 text-amber-300 shrink-0" />
                <span className="truncate">
                  {winners.length === 0
                    ? 'Tidak Ada Pemenang'
                    : isTie
                      ? `SERI! ${winners.map((w) => w.name).join(' & ')}`
                      : `${winners[0].name}!`}
                </span>
              </div>
              {winners.length > 0 && (
                <div className="text-[11px] sm:text-xs font-bold text-amber-200">
                  {isTie
                    ? `Hadiah dibagi rata: ${formatRupiah(rewardShare, true)} / pemain!`
                    : `Hadiah ${formatRupiah(activeMiniEvent.reward, true)} dari Bank Nusantara!`}
                </div>
              )}
            </div>
          )}
          <div className="text-[10px] sm:text-[11px] text-emerald-100/75">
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
        const isWinner = stage === 'result' && winnerIds.includes(p.id);

        return (
          <div key={p.id} className={`fixed safe-pad ${CORNER_POS[corner]}`}>
            <div
              className={`w-[min(44vw,220px)] sm:w-[244px] rounded-2xl border-2 p-2 sm:p-2.5 shadow-2xl backdrop-blur-md transition ${
                topSeat ? 'rotate-180' : ''
              } ${
                isWinner
                  ? 'bg-emerald-950/95 border-amber-300 ring-2 ring-amber-300/60 scale-105'
                  : 'bg-[#132623]/95 border-white/25'
              }`}
              style={!isWinner ? { borderColor: p.color } : undefined}
            >
              <div className="flex items-center justify-between text-[11px] sm:text-xs mb-1 sm:mb-1.5">
                <span className="font-extrabold text-white flex items-center gap-1.5 truncate">
                  <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: p.color }} />
                  <span className="truncate">{p.name}</span>
                </span>
                <span className="font-mono font-extrabold text-amber-300 text-xs sm:text-sm shrink-0">{count} tap</span>
              </div>

              <div className="w-full h-1.5 sm:h-2 rounded-full bg-[#0C1917] overflow-hidden mb-1.5 sm:mb-2">
                <div
                  className="h-full transition-all duration-75"
                  style={{ width: `${pct}%`, backgroundColor: p.color }}
                />
              </div>

              {p.isAI ? (
                <div className="min-h-[44px] flex items-center justify-center py-2 sm:py-3 rounded-xl bg-sky-500/15 border border-sky-400/35 text-center text-[11px] sm:text-xs font-bold text-sky-200">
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
                  className="w-full min-h-[44px] py-2.5 sm:py-3.5 rounded-xl font-display text-sm sm:text-base font-extrabold text-slate-950 disabled:opacity-40 active:scale-95 transition shadow-lg cursor-pointer"
                  style={{ backgroundColor: stage === 'active' ? '#FACC15' : '#94A3B8' }}
                >
                  {stage === 'countdown' ? 'SIAP-SIAP...' : stage === 'active' ? `⚡ ${actionVerb}` : isWinner ? (isTie ? '🤝 SERI!' : '🏆 JUARA!') : 'SELESAI'}
                </button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
