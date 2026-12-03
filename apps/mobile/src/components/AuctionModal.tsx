import { useEffect, useState } from 'react';
import {
  AUCTION_MIN_INCREMENT,
  AUCTION_START_BID,
  BOARD_TILES,
  COLOR_GROUP_HEX,
  formatRupiah,
} from '@monopoli/shared';
import { Gavel, WifiOff } from 'lucide-react';
import { useGameStore } from '../store/gameStore';
import { useModalA11y } from '../hooks/useModalA11y';

export function AuctionModal() {
  const { gameState, playType, profile, dispatchAction } = useGameStore();
  const [now, setNow] = useState(Date.now());
  const isOpen = Boolean(gameState && gameState.phase === 'AUCTION' && gameState.auction);
  const dialogRef = useModalA11y({ active: isOpen });

  useEffect(() => {
    if (gameState?.phase !== 'AUCTION') return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [gameState?.phase]);

  // Offline auto-resolve when auction timer hits 0
  useEffect(() => {
    if (
      playType !== 'online' &&
      gameState?.phase === 'AUCTION' &&
      gameState.auction &&
      now >= gameState.auction.expiresAt
    ) {
      dispatchAction({ type: 'RESOLVE_AUCTION' });
    }
  }, [now, playType, gameState?.phase, gameState?.auction, dispatchAction]);

  if (!gameState || gameState.phase !== 'AUCTION' || !gameState.auction) return null;

  const auction = gameState.auction;
  const tile = BOARD_TILES[auction.tileIndex];
  const headerColor = tile.group ? COLOR_GROUP_HEX[tile.group] : '#1E293B';
  const highestBidder = auction.highestBidderId
    ? gameState.players.find((p) => p.id === auction.highestBidderId)
    : null;
  const remainingSec = Math.max(0, Math.ceil((auction.expiresAt - now) / 1000));
  const progressPct = Math.min(100, Math.max(0, (remainingSec / 15) * 100));
  const minBid = auction.highestBidderId ? auction.currentBid + AUCTION_MIN_INCREMENT : AUCTION_START_BID;
  const activePlayers = gameState.players.filter((p) => !p.bankrupt);
  const priceDiff = tile.price && auction.currentBid > 0 ? tile.price - auction.currentBid : null;

  const eligibleHumans = gameState.players.filter(
    (p) =>
      !p.bankrupt &&
      !p.isAI &&
      !auction.passedPlayerIds.includes(p.id) &&
      p.id === profile.playerId,
  );

  return (
    <div className="fixed inset-0 z-30 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={`Lelang ${tile.name}`}
        tabIndex={-1}
        className="w-full max-w-md bg-[#132623] border border-amber-400/45 rounded-3xl overflow-hidden shadow-2xl animate-pop-in focus:outline-none"
      >
        {/* Color Group Strip Header */}
        <div className="px-5 py-3 flex items-center justify-between" style={{ backgroundColor: headerColor }}>
          <div className="flex items-center gap-2 text-white font-display text-lg font-bold drop-shadow-sm">
            <Gavel className="w-5 h-5" /> Lelang: {tile.name}
          </div>
          <span className="px-3 py-1 rounded-full bg-slate-950/70 text-amber-300 font-mono font-bold text-sm">
            {remainingSec}s
          </span>
        </div>

        {/* Countdown Progress Bar */}
        <div className="w-full h-1.5 bg-[#0C1917]">
          <div
            className={`h-full transition-all duration-200 ${remainingSec <= 4 ? 'bg-rose-500' : 'bg-amber-400'}`}
            style={{ width: `${progressPct}%` }}
          />
        </div>

        <div className="p-5 space-y-4">
          <div className="bg-[#0C1917]/85 border border-white/10 rounded-2xl p-4 text-center space-y-1">
            <div className="text-xs text-emerald-100/70">Tawaran Tertinggi Saat Ini</div>
            <div className="font-display text-3xl font-bold text-amber-300">
              {auction.currentBid > 0 ? formatRupiah(auction.currentBid, true) : 'Belum Ada'}
            </div>
            <div className="text-xs text-slate-300 flex items-center justify-center gap-2 flex-wrap">
              <span>
                {highestBidder ? `Oleh ${highestBidder.name}` : `Harga Normal: ${formatRupiah(tile.price ?? 0, true)}`}
              </span>
              {priceDiff !== null && (
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                    priceDiff >= 0 ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'
                  }`}
                >
                  {priceDiff >= 0
                    ? `Hemat ${formatRupiah(priceDiff, true)}`
                    : `+${formatRupiah(Math.abs(priceDiff), true)} di atas harga`}
                </span>
              )}
            </div>
          </div>

          {/* All-Player Live Auction Status Grid */}
          <div className="grid grid-cols-2 gap-1.5 text-[11px]">
            {activePlayers.map((p) => {
              const isLeader = auction.highestBidderId === p.id;
              const passed = auction.passedPlayerIds.includes(p.id);
              const isOffline = playType === 'online' && !p.isAI && !p.connected;
              return (
                <div
                  key={p.id}
                  className={`flex items-center justify-between px-2.5 py-1.5 rounded-xl border ${
                    isOffline
                      ? 'bg-[#0C1917]/40 border-rose-400/35 opacity-60'
                      : isLeader
                        ? 'bg-emerald-500/15 border-emerald-400/50'
                        : passed
                          ? 'bg-[#0C1917]/40 border-white/5 opacity-55'
                          : 'bg-[#0C1917]/80 border-white/10'
                  }`}
                >
                  <span className="flex items-center gap-1.5 truncate font-semibold">
                    <span className="w-2 h-2 rounded-sm shrink-0" style={{ backgroundColor: p.color }} />
                    <span className="truncate">{p.name}</span>
                  </span>
                  <span
                    className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[10px] font-bold shrink-0 ${
                      isOffline
                        ? 'bg-rose-500/25 text-rose-200'
                        : isLeader
                          ? 'bg-emerald-500/25 text-emerald-300'
                          : passed
                            ? 'bg-slate-700 text-slate-400'
                            : 'bg-amber-400/20 text-amber-300'
                    }`}
                  >
                    {isOffline ? (
                      <>
                        <WifiOff className="w-2.5 h-2.5" /> Offline
                      </>
                    ) : isLeader ? (
                      'Tertinggi'
                    ) : passed ? (
                      'Mundur'
                    ) : (
                      'Menunggu'
                    )}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Eligible Human Bidders */}
          <div className="space-y-3">
            {eligibleHumans.map((p) => {
              const isLeader = auction.highestBidderId === p.id;
              return (
                <div key={p.id} className="bg-[#0C1917]/75 border border-white/10 rounded-2xl p-3 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: p.color }} />
                      {p.name}
                    </span>
                    <span className="text-amber-300 font-semibold">Saldo: {formatRupiah(p.cash, true)}</span>
                  </div>
                  {isLeader ? (
                    <div className="text-center text-xs text-emerald-300 font-semibold py-1">
                      Kamu penawar tertinggi saat ini!
                    </div>
                  ) : (
                    <div className="grid grid-cols-4 gap-1.5">
                      {[0, 400_000, 900_000].map((extra) => {
                        const bidAmt = minBid + extra;
                        const label = extra === 0 ? formatRupiah(bidAmt, true) : `+${formatRupiah(extra + 100_000, true)}`;
                        return (
                          <button
                            key={extra}
                            type="button"
                            disabled={p.cash < bidAmt}
                            onClick={() => dispatchAction({ type: 'PLACE_BID', playerId: p.id, amount: bidAmt })}
                            className="py-2 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-35 text-slate-950 font-bold text-[11px]"
                          >
                            {label}
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() => dispatchAction({ type: 'PASS_AUCTION', playerId: p.id })}
                        className="py-2 rounded-xl bg-[#132623] hover:bg-[#19332F] border border-white/15 text-slate-200 font-bold text-[11px]"
                      >
                        Mundur
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
