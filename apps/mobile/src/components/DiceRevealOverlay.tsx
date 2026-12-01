import { useEffect, useId, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { useGameStore } from '../store/gameStore';

const PIP_POSITIONS: Record<number, Array<[number, number]>> = {
  1: [[50, 50]],
  2: [
    [28, 28],
    [72, 72],
  ],
  3: [
    [28, 28],
    [50, 50],
    [72, 72],
  ],
  4: [
    [28, 28],
    [72, 28],
    [28, 72],
    [72, 72],
  ],
  5: [
    [28, 28],
    [72, 28],
    [50, 50],
    [28, 72],
    [72, 72],
  ],
  6: [
    [28, 24],
    [72, 24],
    [28, 50],
    [72, 50],
    [28, 76],
    [72, 76],
  ],
};

export function DieFaceSVG({
  value,
  size = 64,
  highlight = false,
  shaking = false,
}: {
  value: number;
  size?: number;
  highlight?: boolean;
  shaking?: boolean;
}) {
  const pips = PIP_POSITIONS[value] ?? PIP_POSITIONS[1];
  const isRed = value === 1 || value === 4;
  const pipRadius = value === 1 ? 12.5 : 8.5;
  const gradId = useId();

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      aria-label={`Dadu ${value}`}
      className={`shrink-0 drop-shadow-[0_8px_16px_rgba(0,0,0,0.45)] ${shaking ? 'animate-dice-shake' : 'animate-dice-land'}`}
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={highlight ? '#FEF9C3' : '#FFFDF7'} />
          <stop offset="100%" stopColor={highlight ? '#FDE68A' : '#F1E8D6'} />
        </linearGradient>
      </defs>
      {/* Outer beveled body */}
      <rect
        x="4"
        y="4"
        width="92"
        height="92"
        rx="20"
        fill={`url(#${gradId})`}
        stroke={highlight ? '#F59E0B' : '#B45309'}
        strokeWidth="5"
      />
      {/* Subtle inner highlight rim */}
      <rect
        x="11"
        y="11"
        width="78"
        height="78"
        rx="14"
        fill="none"
        stroke="rgba(255,255,255,0.75)"
        strokeWidth="2.5"
      />
      {pips.map(([cx, cy], idx) => (
        <g key={idx}>
          <circle cx={cx} cy={cy + 1.5} r={pipRadius + 1.5} fill={isRed ? 'rgba(220,38,38,0.22)' : 'rgba(15,23,42,0.16)'} />
          <circle cx={cx} cy={cy} r={pipRadius} fill={isRed ? '#DC2626' : '#0F172A'} />
          <circle cx={cx - pipRadius * 0.28} cy={cy - pipRadius * 0.28} r={pipRadius * 0.26} fill="rgba(255,255,255,0.35)" />
        </g>
      ))}
    </svg>
  );
}

export function DiceRevealOverlay() {
  const { rolling, diceReveal, isAnimatingMove, lastDiceInfo, gameState } = useGameStore();
  const [shuffleFaces, setShuffleFaces] = useState<[number, number]>([1, 6]);

  useEffect(() => {
    if (!rolling) return;
    const t = window.setInterval(() => {
      setShuffleFaces([Math.floor(Math.random() * 6) + 1, Math.floor(Math.random() * 6) + 1]);
    }, 85);
    return () => window.clearInterval(t);
  }, [rolling]);

  if (!gameState) return null;

  const info = lastDiceInfo;
  const activePlayer = gameState.players[gameState.currentPlayerIndex];

  // Phase 1: Rolling anticipation badge (never spoils the final roll!)
  if (rolling) {
    return (
      <div className="pointer-events-none fixed inset-x-0 top-[calc(var(--sat)+10rem)] sm:top-28 z-30 flex justify-center px-4">
        <div className="px-5 py-3.5 rounded-3xl bg-[#0C1917]/92 border border-amber-400/45 shadow-2xl backdrop-blur-md flex items-center gap-4 animate-pop-in">
          <div className="flex items-center gap-2.5">
            <DieFaceSVG value={shuffleFaces[0]} size={46} shaking />
            <DieFaceSVG value={shuffleFaces[1]} size={46} shaking />
          </div>
          <div className="text-left">
            <div className="flex items-center gap-1.5">
              <span
                className="w-2.5 h-2.5 rounded-sm shrink-0"
                style={{ backgroundColor: info?.playerColor ?? activePlayer?.color ?? '#F59E0B' }}
              />
              <span className="text-xs font-bold text-amber-300 truncate max-w-[140px]">
                {info?.playerName ?? activePlayer?.name ?? 'Pemain'}
              </span>
            </div>
            <div className="font-display text-sm font-bold text-white mt-0.5">Mengocok Dadu...</div>
          </div>
        </div>
      </div>
    );
  }

  // Phase 2: Prominent Dice Reveal Hold (user clearly sees exact dice values before token moves!)
  if (diceReveal && info) {
    const total = info.dice[0] + info.dice[1];
    const isDouble = info.isDouble;

    let badgeText: string | null = null;
    let badgeClass = 'bg-amber-400 text-slate-950';
    if (info.sentToJail) {
      badgeText = '3x KEMBAR • MASUK PENJARA!';
      badgeClass = 'bg-rose-500 text-white';
    } else if (info.freedByFine) {
      badgeText = 'DENDA PENJARA • BEBAS!';
      badgeClass = 'bg-emerald-400 text-slate-950';
    } else if (info.freedFromJail) {
      badgeText = 'KEMBAR • BEBAS PENJARA!';
      badgeClass = 'bg-emerald-400 text-slate-950';
    } else if (info.stayedInJail) {
      badgeText = 'BELUM KEMBAR • TETAP DI PENJARA';
      badgeClass = 'bg-orange-500 text-slate-950';
    } else if (isDouble) {
      badgeText = 'KEMBAR! LEMPAR LAGI!';
      badgeClass = 'bg-gradient-to-r from-amber-300 via-yellow-300 to-amber-400 text-slate-950';
    }

    return (
      <div className="pointer-events-none fixed inset-x-0 top-[calc(var(--sat)+10rem)] sm:top-24 z-30 flex justify-center px-4">
        <div
          className={`relative px-6 py-4 rounded-3xl backdrop-blur-md shadow-[0_20px_50px_rgba(0,0,0,0.65)] border-2 animate-pop-in flex flex-col items-center gap-2.5 ${
            info.sentToJail
              ? 'bg-gradient-to-b from-rose-950/95 to-[#0C1917]/95 border-rose-400/80'
              : isDouble
                ? 'bg-gradient-to-b from-[#2A1A06]/95 to-[#0C1917]/95 border-amber-400 shadow-amber-500/25'
                : 'bg-gradient-to-b from-[#132623]/95 to-[#0C1917]/95 border-amber-400/55'
          }`}
        >
          <div className="flex items-center gap-2 text-xs font-bold text-emerald-100/90">
            <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: info.playerColor }} />
            <span>{info.playerName}</span>
            <span className="text-amber-300/70">•</span>
            <span className="text-amber-200 uppercase tracking-wider text-[10px]">Hasil Dadu</span>
          </div>

          <div className="flex items-center gap-3.5">
            <DieFaceSVG value={info.dice[0]} size={64} highlight={isDouble} />
            <span className="font-display text-2xl font-bold text-amber-300/90">+</span>
            <DieFaceSVG value={info.dice[1]} size={64} highlight={isDouble} />
            <span className="font-display text-2xl font-bold text-amber-300/90">=</span>
            <div
              className={`min-w-[54px] h-[54px] px-2.5 rounded-2xl flex items-center justify-center font-display text-3xl font-extrabold shadow-inner border ${
                isDouble
                  ? 'bg-amber-400 text-slate-950 border-amber-200'
                  : 'bg-[#0C1917] text-amber-300 border-amber-400/40'
              }`}
            >
              {total}
            </div>
          </div>

          {badgeText ? (
            <div
              className={`inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full text-[11px] font-extrabold tracking-wide shadow-lg ${badgeClass}`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              {badgeText}
            </div>
          ) : (
            <div className="text-[11px] font-semibold text-emerald-200/85">
              Maju <strong className="text-amber-300">{total} petak</strong>
            </div>
          )}
        </div>
      </div>
    );
  }

  // Phase 3: Compact Dice Pill while token is hopping across tiles
  if (isAnimatingMove && gameState.lastDice) {
    const [d1, d2] = gameState.lastDice;
    const isDouble = d1 === d2;
    return (
      <div className="pointer-events-none fixed top-[calc(var(--sat)+9rem)] sm:top-20 left-1/2 -translate-x-1/2 z-30 animate-pop-in">
        <div
          className={`flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-extrabold shadow-xl backdrop-blur-md border ${
            isDouble
              ? 'bg-amber-400/95 text-slate-950 border-amber-200'
              : 'bg-[#0C1917]/92 text-white border-amber-400/35'
          }`}
        >
          <DieFaceSVG value={d1} size={22} highlight={isDouble} />
          <DieFaceSVG value={d2} size={22} highlight={isDouble} />
          <span className="font-display text-sm">
            {d1 + d2}
            {isDouble ? ' • KEMBAR!' : ''}
          </span>
        </div>
      </div>
    );
  }

  return null;
}
