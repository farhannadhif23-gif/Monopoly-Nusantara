import { useEffect, useState } from 'react';
import { BOARD_TILES, COLOR_GROUP_HEX, COLOR_GROUP_TILES, formatRupiah } from '@monopoli/shared';
import { ArrowLeftRight, Clock, WifiOff, X } from 'lucide-react';
import { useGameStore } from '../store/gameStore';
import { useModalA11y } from '../hooks/useModalA11y';
import { getPlayerRotationDeg, isLocalHumanControlled } from '../utils/partyLayout';

const CASH_CHIPS = [100_000, 500_000, 1_000_000] as const;

export function TradeModal() {
  const { gameState, playType, profile, room, showTradeModal, setShowTradeModal, dispatchAction } = useGameStore();
  const [targetId, setTargetId] = useState<string>('');
  const [offerCash, setOfferCash] = useState(0);
  const [requestCash, setRequestCash] = useState(0);
  const [offerProps, setOfferProps] = useState<number[]>([]);
  const [requestProps, setRequestProps] = useState<number[]>([]);
  const [offerJailCards, setOfferJailCards] = useState(0);
  const [requestJailCards, setRequestJailCards] = useState(0);
  const [counterMode, setCounterMode] = useState(false);
  const [nowMs, setNowMs] = useState(Date.now());

  useEffect(() => {
    if (playType !== 'online' || !room?.turnDeadline) return;
    if (!showTradeModal && gameState?.phase !== 'TRADE_PENDING') return;
    setNowMs(Date.now());
    const t = window.setInterval(() => setNowMs(Date.now()), 500);
    return () => window.clearInterval(t);
  }, [playType, room?.turnDeadline, showTradeModal, gameState?.phase]);

  const turnSecondsLeft =
    playType === 'online' && room?.turnDeadline
      ? Math.max(0, Math.ceil((room.turnDeadline - nowMs) / 1000))
      : null;

  const resetBuilder = () => {
    setOfferCash(0);
    setRequestCash(0);
    setOfferProps([]);
    setRequestProps([]);
    setOfferJailCards(0);
    setRequestJailCards(0);
    setCounterMode(false);
  };

  useEffect(() => {
    if (!showTradeModal && gameState?.phase !== 'TRADE_PENDING') {
      resetBuilder();
    }
  }, [showTradeModal, gameState?.phase]);

  const isReviewingIncoming = Boolean(gameState && gameState.phase === 'TRADE_PENDING' && gameState.activeTrade && !counterMode);
  const isBuilderOpen = Boolean(
    gameState && (showTradeModal || (counterMode && gameState.phase === 'TRADE_PENDING' && Boolean(gameState.activeTrade))),
  );
  const reviewDialogRef = useModalA11y({ active: isReviewingIncoming });
  const builderDialogRef = useModalA11y({
    active: isBuilderOpen,
    onClose: () => {
      resetBuilder();
      setShowTradeModal(false);
    },
  });

  if (!gameState) return null;

  const isGroupFreeOfBuildings = (tileIndex: number) => {
    const t = BOARD_TILES[tileIndex];
    if (!t?.group) return true;
    return !COLOR_GROUP_TILES[t.group].some((idx) => (gameState.properties[idx]?.houses ?? 0) > 0);
  };

  // 1. Incoming Trade Offer Review (activeTrade)
  if (gameState.phase === 'TRADE_PENDING' && gameState.activeTrade && !counterMode) {
    const offer = gameState.activeTrade;
    const from = gameState.players.find((p) => p.id === offer.fromPlayerId)!;
    const to = gameState.players.find((p) => p.id === offer.toPlayerId)!;
    const canRespond = isLocalHumanControlled(playType, to, profile.playerId);
    const receiverRotateDeg = getPlayerRotationDeg(playType, gameState, to.id);
    const isTargetOffline = playType === 'online' && !to.isAI && !to.connected;

    const openCounter = () => {
      // Pre-fill counter from receiver's perspective (swap sides)
      setTargetId(from.id);
      setOfferCash(offer.requestCash);
      setRequestCash(offer.offerCash);
      setOfferProps([...offer.requestProperties]);
      setRequestProps([...offer.offerProperties]);
      setOfferJailCards(offer.requestJailCards);
      setRequestJailCards(offer.offerJailCards);
      setCounterMode(true);
    };

    return (
      <div className="fixed inset-0 z-30 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
        <div
          ref={reviewDialogRef}
          role="dialog"
          aria-modal="true"
          aria-label="Tawaran Trade Masuk"
          tabIndex={-1}
          className={`w-full max-w-md bg-[#132623] border border-amber-400/40 rounded-3xl p-5 space-y-4 shadow-2xl animate-pop-in focus:outline-none ${
            receiverRotateDeg === 180 ? 'rotate-180' : ''
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-amber-300 font-display text-lg font-bold">
              <ArrowLeftRight className="w-5 h-5" /> Tawaran Trade
            </div>
            <div className="flex items-center gap-1.5">
              {turnSecondsLeft !== null && (
                <span
                  className={`px-2 py-0.5 rounded-full font-mono text-xs font-bold flex items-center gap-1 ${
                    turnSecondsLeft <= 8
                      ? 'bg-rose-500/25 text-rose-200'
                      : turnSecondsLeft <= 15
                        ? 'bg-amber-500/25 text-amber-200'
                        : 'bg-sky-500/20 text-sky-200'
                  }`}
                >
                  <Clock className="w-3 h-3" />
                  {turnSecondsLeft}s
                </span>
              )}
              {offer.counterCount > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-amber-400/20 text-amber-300 text-[10px] font-bold">
                  Counter #{offer.counterCount}
                </span>
              )}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="bg-[#0C1917]/85 border border-white/10 rounded-2xl p-3 space-y-1">
              <div className="font-bold text-amber-300">{from.name} Memberi:</div>
              {offer.offerCash > 0 && <div>💵 {formatRupiah(offer.offerCash, true)}</div>}
              {offer.offerProperties.map((idx) => (
                <div key={idx} className="flex items-center gap-1.5">
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: BOARD_TILES[idx].group ? COLOR_GROUP_HEX[BOARD_TILES[idx].group!] : '#94A3B8' }}
                  />
                  <span className="truncate">
                    {BOARD_TILES[idx].name}
                    {gameState.properties[idx]?.mortgaged ? ' (Digadai)' : ''}
                  </span>
                </div>
              ))}
              {offer.offerJailCards > 0 && <div>🪪 {offer.offerJailCards}x Bebas Penjara</div>}
            </div>
            <div className="bg-[#0C1917]/85 border border-white/10 rounded-2xl p-3 space-y-1">
              <div className="font-bold text-emerald-300">{to.name} Memberi:</div>
              {offer.requestCash > 0 && <div>💵 {formatRupiah(offer.requestCash, true)}</div>}
              {offer.requestProperties.map((idx) => (
                <div key={idx} className="flex items-center gap-1.5">
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: BOARD_TILES[idx].group ? COLOR_GROUP_HEX[BOARD_TILES[idx].group!] : '#94A3B8' }}
                  />
                  <span className="truncate">
                    {BOARD_TILES[idx].name}
                    {gameState.properties[idx]?.mortgaged ? ' (Digadai)' : ''}
                  </span>
                </div>
              ))}
              {offer.requestJailCards > 0 && <div>🪪 {offer.requestJailCards}x Bebas Penjara</div>}
            </div>
          </div>

          {canRespond ? (
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => dispatchAction({ type: 'REJECT_TRADE', playerId: to.id })}
                className="py-3 rounded-2xl bg-rose-600/85 hover:bg-rose-500 font-bold text-xs"
              >
                Tolak
              </button>
              <button
                type="button"
                onClick={openCounter}
                disabled={offer.counterCount >= 1}
                className="py-3 rounded-2xl bg-amber-400 hover:bg-amber-300 disabled:opacity-35 text-slate-950 font-bold text-xs"
              >
                Tawar Balik
              </button>
              <button
                type="button"
                onClick={() => dispatchAction({ type: 'ACCEPT_TRADE', playerId: to.id })}
                className="py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-500 font-bold text-xs"
              >
                Terima!
              </button>
            </div>
          ) : (
            <div className="text-center text-xs text-slate-300 flex items-center justify-center gap-1.5">
              {isTargetOffline ? (
                <>
                  <WifiOff className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                  <span className="text-rose-200">
                    Menunggu {to.name} kembali online... (otomatis batal saat timer habis)
                  </span>
                </>
              ) : (
                <span className="text-slate-400">Menunggu keputusan {to.name}...</span>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  // 2. Propose or Counter Trade Builder
  const isCountering = counterMode && gameState.phase === 'TRADE_PENDING' && Boolean(gameState.activeTrade);
  if (!showTradeModal && !isCountering) return null;

  const actor = isCountering
    ? gameState.players.find((p) => p.id === gameState.activeTrade!.toPlayerId)!
    : gameState.players[gameState.currentPlayerIndex];
  const builderRotateDeg = getPlayerRotationDeg(playType, gameState, actor.id);

  const opponents = gameState.players.filter((p) => !p.bankrupt && p.id !== actor.id);
  const selectedTargetId = isCountering
    ? gameState.activeTrade!.fromPlayerId
    : targetId && opponents.some((o) => o.id === targetId)
      ? targetId
      : opponents[0]?.id ?? '';
  const targetPlayer = gameState.players.find((p) => p.id === selectedTargetId);

  const myProps = Object.values(gameState.properties).filter(
    (p) => p.ownerId === actor.id && p.houses === 0 && isGroupFreeOfBuildings(p.tileIndex),
  );
  const theirProps = Object.values(gameState.properties).filter(
    (p) => p.ownerId === selectedTargetId && p.houses === 0 && isGroupFreeOfBuildings(p.tileIndex),
  );

  const toggleIdx = (list: number[], setList: (v: number[]) => void, idx: number) => {
    setList(list.includes(idx) ? list.filter((x) => x !== idx) : [...list, idx]);
  };

  const hasAnything =
    offerCash > 0 ||
    requestCash > 0 ||
    offerProps.length > 0 ||
    requestProps.length > 0 ||
    offerJailCards > 0 ||
    requestJailCards > 0;

  const handleSubmit = () => {
    if (!selectedTargetId || !hasAnything) return;
    const ok = isCountering
      ? dispatchAction({
          type: 'COUNTER_TRADE',
          playerId: actor.id,
          offerCash,
          offerProperties: offerProps,
          offerJailCards,
          requestCash,
          requestProperties: requestProps,
          requestJailCards,
        })
      : dispatchAction({
          type: 'PROPOSE_TRADE',
          playerId: actor.id,
          toPlayerId: selectedTargetId,
          offerCash,
          offerProperties: offerProps,
          offerJailCards,
          requestCash,
          requestProperties: requestProps,
          requestJailCards,
        });
    if (ok) {
      resetBuilder();
      setShowTradeModal(false);
    }
  };

  return (
    <div className="fixed inset-0 z-30 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div
        ref={builderDialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={isCountering ? 'Tawar Balik Trade' : 'Ajukan Trade'}
        tabIndex={-1}
        className={`w-full max-w-lg max-h-[88vh] bg-[#132623] border border-amber-400/25 rounded-3xl flex flex-col overflow-hidden shadow-2xl animate-pop-in focus:outline-none ${
          builderRotateDeg === 180 ? 'rotate-180' : ''
        }`}
      >
        <div className="p-4 border-b border-white/10 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h3 className="font-display text-lg font-bold text-amber-300 truncate">
              {isCountering ? `Tawar Balik ke ${targetPlayer?.name ?? ''}` : 'Ajukan Trade'}
            </h3>
            {playType === 'online' && room && !isCountering && (
              <div className="text-[11px] font-semibold text-sky-300/90 mt-0.5">
                {room.tradeTimeExtended
                  ? 'Bonus +1 menit giliran ini sudah aktif'
                  : 'Bonus +1 menit tersedia (1× per giliran)'}
              </div>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {turnSecondsLeft !== null && (
              <span
                className={`px-2.5 py-1 rounded-xl font-mono text-xs font-bold flex items-center gap-1 border ${
                  turnSecondsLeft <= 8
                    ? 'bg-rose-500/25 border-rose-400/50 text-rose-200'
                    : turnSecondsLeft <= 15
                      ? 'bg-amber-500/25 border-amber-400/50 text-amber-200'
                      : 'bg-sky-500/20 border-sky-400/40 text-sky-200'
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                {turnSecondsLeft}s
              </span>
            )}
            <button
              type="button"
              aria-label="Tutup modal trade"
              onClick={() => {
                resetBuilder();
                setShowTradeModal(false);
              }}
              className="min-w-11 min-h-11 flex items-center justify-center rounded-xl bg-[#0C1917] hover:bg-[#19332F]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-4 overflow-y-auto space-y-4 text-xs">
          {/* Select Target */}
          {!isCountering && (
            <div className="flex gap-2">
              {opponents.map((o) => {
                const isOffline = playType === 'online' && !o.isAI && !o.connected;
                return (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => {
                      setTargetId(o.id);
                      setRequestCash(0);
                      setRequestProps([]);
                      setRequestJailCards(0);
                    }}
                    className={`flex-1 py-2 px-3 rounded-xl border font-bold flex items-center justify-center gap-1.5 ${
                      selectedTargetId === o.id
                        ? 'bg-amber-400/20 border-amber-400 text-amber-200'
                        : 'bg-[#0C1917] border-white/10 text-slate-300'
                    } ${isOffline ? 'opacity-65' : ''}`}
                  >
                    <span className="truncate">{o.name}</span>
                    {isOffline && <WifiOff className="w-3 h-3 text-rose-400 shrink-0" />}
                  </button>
                );
              })}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            {/* My Offer */}
            <div className="bg-[#0C1917]/80 border border-white/10 rounded-2xl p-3 space-y-2">
              <div className="font-bold text-amber-300">Kamu Tawarkan</div>
              <input
                aria-label="Uang yang ditawarkan"
                type="number"
                min={0}
                max={actor.cash}
                step={100_000}
                value={offerCash || ''}
                onChange={(e) => {
                  const num = Number(e.target.value);
                  setOfferCash(Number.isFinite(num) ? Math.max(0, Math.min(actor.cash, num)) : 0);
                }}
                className="w-full px-2.5 py-1.5 rounded-lg bg-[#132623] border border-white/15"
                placeholder="Uang (Rp)"
              />
              <div className="flex flex-wrap gap-1">
                {CASH_CHIPS.map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => setOfferCash((c) => Math.min(actor.cash, c + amt))}
                    className="px-1.5 py-0.5 rounded-md bg-[#132623] border border-white/10 text-[10px] hover:border-amber-400"
                  >
                    +{formatRupiah(amt, true).replace('Rp ', '')}
                  </button>
                ))}
                {offerCash > 0 && (
                  <button
                    type="button"
                    onClick={() => setOfferCash(0)}
                    className="px-1.5 py-0.5 rounded-md bg-rose-950/60 border border-rose-500/30 text-[10px] text-rose-300"
                  >
                    0
                  </button>
                )}
              </div>
              {actor.freeJailCards > 0 && (
                <button
                  type="button"
                  onClick={() => setOfferJailCards((c) => (c + 1) % (actor.freeJailCards + 1))}
                  className={`w-full py-1.5 px-2 rounded-lg border text-[11px] font-semibold ${
                    offerJailCards > 0
                      ? 'bg-amber-400/20 border-amber-400 text-amber-200'
                      : 'bg-[#132623]/80 border-white/10 text-slate-300'
                  }`}
                >
                  🪪 Kartu Bebas Penjara ({offerJailCards}/{actor.freeJailCards})
                </button>
              )}
              <div className="space-y-1 max-h-36 overflow-y-auto">
                {myProps.map((p) => {
                  const t = BOARD_TILES[p.tileIndex];
                  return (
                    <button
                      key={p.tileIndex}
                      type="button"
                      onClick={() => toggleIdx(offerProps, setOfferProps, p.tileIndex)}
                      className={`w-full text-left px-2 py-1.5 rounded-lg border flex items-center gap-1.5 ${
                        offerProps.includes(p.tileIndex)
                          ? 'bg-amber-400/20 border-amber-400 text-amber-200'
                          : 'bg-[#132623]/80 border-white/10'
                      }`}
                    >
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: t.group ? COLOR_GROUP_HEX[t.group] : '#94A3B8' }}
                      />
                      <span className="truncate">
                        {t.name}
                        {p.mortgaged ? ' (Gadai)' : ''}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Their Offer */}
            <div className="bg-[#0C1917]/80 border border-white/10 rounded-2xl p-3 space-y-2">
              <div className="font-bold text-emerald-300">Kamu Minta</div>
              <input
                aria-label="Uang yang diminta"
                type="number"
                min={0}
                max={targetPlayer?.cash ?? 0}
                step={100_000}
                value={requestCash || ''}
                onChange={(e) => {
                  const num = Number(e.target.value);
                  setRequestCash(Number.isFinite(num) ? Math.max(0, Math.min(targetPlayer?.cash ?? 0, num)) : 0);
                }}
                className="w-full px-2.5 py-1.5 rounded-lg bg-[#132623] border border-white/15"
                placeholder="Uang (Rp)"
              />
              <div className="flex flex-wrap gap-1">
                {CASH_CHIPS.map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => setRequestCash((c) => Math.min(targetPlayer?.cash ?? 0, c + amt))}
                    className="px-1.5 py-0.5 rounded-md bg-[#132623] border border-white/10 text-[10px] hover:border-emerald-400"
                  >
                    +{formatRupiah(amt, true).replace('Rp ', '')}
                  </button>
                ))}
                {requestCash > 0 && (
                  <button
                    type="button"
                    onClick={() => setRequestCash(0)}
                    className="px-1.5 py-0.5 rounded-md bg-rose-950/60 border border-rose-500/30 text-[10px] text-rose-300"
                  >
                    0
                  </button>
                )}
              </div>
              {(targetPlayer?.freeJailCards ?? 0) > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setRequestJailCards((c) => (c + 1) % ((targetPlayer?.freeJailCards ?? 0) + 1))
                  }
                  className={`w-full py-1.5 px-2 rounded-lg border text-[11px] font-semibold ${
                    requestJailCards > 0
                      ? 'bg-emerald-400/20 border-emerald-400 text-emerald-200'
                      : 'bg-[#132623]/80 border-white/10 text-slate-300'
                  }`}
                >
                  🪪 Kartu Bebas Penjara ({requestJailCards}/{targetPlayer?.freeJailCards ?? 0})
                </button>
              )}
              <div className="space-y-1 max-h-36 overflow-y-auto">
                {theirProps.map((p) => {
                  const t = BOARD_TILES[p.tileIndex];
                  return (
                    <button
                      key={p.tileIndex}
                      type="button"
                      onClick={() => toggleIdx(requestProps, setRequestProps, p.tileIndex)}
                      className={`w-full text-left px-2 py-1.5 rounded-lg border flex items-center gap-1.5 ${
                        requestProps.includes(p.tileIndex)
                          ? 'bg-emerald-400/20 border-emerald-400 text-emerald-200'
                          : 'bg-[#132623]/80 border-white/10'
                      }`}
                    >
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: t.group ? COLOR_GROUP_HEX[t.group] : '#94A3B8' }}
                      />
                      <span className="truncate">
                        {t.name}
                        {p.mortgaged ? ' (Gadai)' : ''}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <button
            type="button"
            disabled={!hasAnything}
            onClick={handleSubmit}
            className="w-full py-3 rounded-2xl bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white font-bold text-sm"
          >
            {isCountering ? 'Kirim Tawar Balik' : 'Kirim Tawaran Trade'}
          </button>
        </div>
      </div>
    </div>
  );
}
