import { useEffect, useState } from 'react';
import {
  BOARD_TILES,
  COLOR_GROUP_HEX,
  COLOR_GROUP_TILES,
  JAIL_FINE,
  TRANSPORT_TILES,
  calculateNetWorth,
  canUseGarudaReroll,
  formatRupiah,
  getCorruptionTier,
  getPlayerCoalition,
  ownsFullColorGroup,
  type ColorGroup,
  type TokenId,
} from '@monopoli/shared';
import {
  Building2,
  Camera,
  Clock,
  Dices,
  FastForward,
  Handshake,
  Home,
  Landmark,
  Moon,
  Music,
  RotateCw,
  SkipForward,
  SlidersHorizontal,
  Sun,
  Sunset,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { TABLE_EMOTES, useGameStore } from '../store/gameStore';
import { MUSIC_TRACKS, type JukeboxSelection } from '../audio/sfx';
import { getPlayerCorner, isTopPartySeat, type PartyCorner } from '../utils/partyLayout';
import { useModalA11y } from '../hooks/useModalA11y';

const TOKEN_BADGE: Record<TokenId, string> = {
  bajaj: '🛺',
  komodo: '🦎',
  pinisi: '⛵',
  garuda: '🦅',
  monas: '🗼',
  wayang: '🎭',
  angklung: '🎋',
  becak: '🚲',
};

const CORNER_POSITION_CLASS: Record<PartyCorner, string> = {
  'bottom-left': 'bottom-2 left-2 items-start',
  'bottom-right': 'bottom-2 right-2 items-end',
  'top-left': 'top-2 left-2 items-start',
  'top-right': 'top-2 right-2 items-end',
};

function formatCountdown(ms: number): string {
  const sec = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export function PartyTabletopHUD() {
  const {
    gameState,
    rolling,
    diceReveal,
    isAnimatingMove,
    preMoveSnapshot,
    partyTurnTimerSec,
    partyCameraFollow,
    togglePartyCameraFollow,
    timeOfDay,
    cycleTimeOfDay,
    muted,
    toggleMute,
    bgmOn,
    toggleBgm,
    jukebox,
    setJukebox,
    masterVolume,
    sfxVolume,
    bgmVolume,
    setMasterVolume,
    setSfxVolume,
    setBgmVolume,
    aiSpeed,
    toggleAiSpeed,
    graphicsQuality,
    toggleGraphicsQuality,
    playerBubbles,
    sendPlayerEmote,
    dispatchAction,
    setShowManageModal,
    setShowTradeModal,
    setShowOligarkiModal,
    goHome,
  } = useGameStore();

  const [showAudioModal, setShowAudioModal] = useState(false);
  const [confirmExit, setConfirmExit] = useState(false);
  const [nowMs, setNowMs] = useState(Date.now());
  const [turnRemainingSec, setTurnRemainingSec] = useState<number | null>(null);
  const [isPortraitMobile, setIsPortraitMobile] = useState(false);
  const [dismissPortraitHint, setDismissPortraitHint] = useState(false);

  const audioDialogRef = useModalA11y({ active: showAudioModal, onClose: () => setShowAudioModal(false) });
  const exitDialogRef = useModalA11y({ active: confirmExit, onClose: () => setConfirmExit(false) });

  // Attempt landscape orientation lock on mobile devices + track portrait fallback hint
  useEffect(() => {
    const orient = window.screen?.orientation as (ScreenOrientation & { lock?: (o: string) => Promise<void> }) | undefined;
    if (orient?.lock) {
      void orient.lock('landscape').catch(() => {});
    }
    const checkViewport = () => {
      setIsPortraitMobile(window.innerHeight > window.innerWidth && window.innerWidth < 768);
    };
    checkViewport();
    window.addEventListener('resize', checkViewport);
    return () => window.removeEventListener('resize', checkViewport);
  }, []);

  // Express Party 15-minute countdown + auto-finish by Net Worth when timer expires
  useEffect(() => {
    if (!gameState || gameState.phase === 'GAME_OVER' || !gameState.partyDeadline) return;
    const t = window.setInterval(() => {
      const now = Date.now();
      setNowMs(now);
      if (now >= gameState.partyDeadline! && !useGameStore.getState().isAnimatingMove) {
        dispatchAction({ type: 'FINISH_BY_NET_WORTH', reason: 'Waktu Express Party 15 menit selesai' });
      }
    }, 500);
    return () => window.clearInterval(t);
  }, [gameState?.partyDeadline, gameState?.phase, dispatchAction]);

  // Optional Party Turn Timer (25s / 40s) for human turns
  const activePlayerId = gameState?.players[gameState.currentPlayerIndex]?.id;
  const activePlayerIsAI = gameState?.players[gameState.currentPlayerIndex]?.isAI ?? false;
  const phase = gameState?.phase;
  const turnNumber = gameState?.turnNumber ?? 1;

  useEffect(() => {
    if (
      !partyTurnTimerSec ||
      !gameState ||
      activePlayerIsAI ||
      (phase !== 'WAITING_ROLL' && phase !== 'TURN_END')
    ) {
      setTurnRemainingSec(null);
      return;
    }
    let remainingMs = partyTurnTimerSec * 1000;
    let lastTick = Date.now();
    setTurnRemainingSec(partyTurnTimerSec);
    const t = window.setInterval(() => {
      const now = Date.now();
      const dt = Math.min(1000, Math.max(0, now - lastTick));
      lastTick = now;
      const st = useGameStore.getState();
      if (st.rolling || st.diceReveal || st.isAnimatingMove || st.activeMiniEvent) return;
      remainingMs = Math.max(0, remainingMs - dt);
      const left = Math.ceil(remainingMs / 1000);
      setTurnRemainingSec(left);
      if (remainingMs <= 0 && activePlayerId) {
        window.clearInterval(t);
        if (st.gameState?.phase === 'WAITING_ROLL') {
          st.dispatchAction({ type: 'ROLL_DICE', playerId: activePlayerId });
        } else if (st.gameState?.phase === 'TURN_END') {
          st.dispatchAction({ type: 'END_TURN', playerId: activePlayerId });
        }
      }
    }, 250);
    return () => window.clearInterval(t);
  }, [partyTurnTimerSec, activePlayerId, activePlayerIsAI, phase, turnNumber]);

  if (!gameState) return null;

  const isBusy = rolling || diceReveal || isAnimatingMove;
  const hideLiveSpoilers = Boolean(preMoveSnapshot && isBusy);
  const hasAnyAI = gameState.players.some((p) => p.isAI);
  const currentPlayer = gameState.players[gameState.currentPlayerIndex];
  const displayTileIdx = hideLiveSpoilers
    ? (preMoveSnapshot!.posByPlayer[currentPlayer.id] ?? currentPlayer.position)
    : currentPlayer.position;
  const currentTile = BOARD_TILES[displayTileIdx];
  const partyRemainingMs = gameState.partyDeadline ? Math.max(0, gameState.partyDeadline - nowMs) : null;

  return (
    <>
      {/* Gentle Rotate-to-Landscape Suggestion on Portrait Phones */}
      {isPortraitMobile && !dismissPortraitHint && (
        <div className="fixed inset-0 z-50 bg-[#0C1917]/95 backdrop-blur-md flex flex-col items-center justify-center p-6 text-center gap-4">
          <div className="w-16 h-16 rounded-3xl bg-amber-400/20 border border-amber-400 flex items-center justify-center text-amber-300">
            <RotateCw className="w-8 h-8 animate-spin" style={{ animationDuration: '4s' }} />
          </div>
          <div className="space-y-1.5 max-w-xs">
            <h3 className="font-display text-xl font-bold text-amber-300">Putar HP ke Mode Landscape</h3>
            <p className="text-xs text-emerald-100/85 leading-relaxed">
              Mode <b>Mabar 1 HP (2–4 Orang)</b> dirancang optimal di layar mendatar agar 2 pemain atas (180°) &amp; 2
              pemain bawah (0°) sama-sama leluasa.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setDismissPortraitHint(true)}
            className="px-5 py-2.5 rounded-2xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs shadow-lg"
          >
            Tetap Lanjut Main
          </button>
        </div>
      )}

      {/* Slim Center-Top Status & Quick Utility Bar (leaves ~70% center board unobstructed) */}
      <div className="pointer-events-none fixed top-2 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5 safe-pad">
        <div className="pointer-events-auto flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#0C1917]/90 border border-amber-400/30 backdrop-blur-md text-[11px] shadow-xl">
          {gameState.mode === 'express_party' && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 font-bold">
              R{gameState.roundNumber ?? 1}/{gameState.maxRounds ?? 12}
              {partyRemainingMs !== null && (
                <>
                  <span>•</span>
                  <Clock className="w-3 h-3" />
                  <span className="font-mono">{formatCountdown(partyRemainingMs)}</span>
                </>
              )}
            </span>
          )}
          {gameState.mode === 'oligarki' && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-950/90 border border-rose-400/55 text-amber-200 font-bold">
              🏛️ {(gameState.inflationMultiplier ?? 1).toFixed(2)}×
            </span>
          )}
          {gameState.activeEvent && (
            <span
              title={gameState.activeEvent.description}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-400/20 border border-amber-400/50 text-amber-200 font-bold truncate max-w-[175px]"
            >
              📣 {gameState.activeEvent.title} ({gameState.activeEvent.remainingRounds}R)
            </span>
          )}
          <span className="hidden md:inline text-slate-300 truncate max-w-[140px]">{currentTile.name}</span>

          <button
            type="button"
            onClick={togglePartyCameraFollow}
            title={partyCameraFollow ? 'Kamera: Auto-Fokus Bidak' : 'Kamera: Tetap (Tabletop)'}
            className={`px-2 py-1 rounded-full border text-[10px] font-bold flex items-center gap-1 transition ${
              partyCameraFollow
                ? 'bg-sky-500/20 border-sky-400/60 text-sky-200'
                : 'bg-amber-400/15 border-amber-400/40 text-amber-200'
            }`}
          >
            <Camera className="w-3 h-3" />
            <span>{partyCameraFollow ? 'Ikut' : 'Tabletop'}</span>
          </button>

          {hasAnyAI && (
            <button
              type="button"
              onClick={toggleAiSpeed}
              title={`Kecepatan AI: ${aiSpeed}x`}
              className={`px-2 py-1 rounded-full border text-[10px] font-bold flex items-center gap-0.5 ${
                aiSpeed === 3
                  ? 'bg-amber-400/30 border-amber-400 text-amber-200'
                  : aiSpeed === 2
                    ? 'bg-emerald-500/25 border-emerald-400 text-emerald-200'
                    : 'bg-white/5 border-white/15 text-slate-200'
              }`}
            >
              <FastForward className="w-3 h-3" />
              {aiSpeed === 3 ? '3x⚡' : `${aiSpeed}x`}
            </button>
          )}

          <button
            type="button"
            onClick={cycleTimeOfDay}
            aria-label="Ganti suasana waktu"
            className="p-1.5 rounded-full bg-white/5 hover:bg-white/10 text-amber-300"
          >
            {timeOfDay === 'day' ? (
              <Sun className="w-3.5 h-3.5" />
            ) : timeOfDay === 'sunset' ? (
              <Sunset className="w-3.5 h-3.5" />
            ) : (
              <Moon className="w-3.5 h-3.5" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setShowAudioModal(true)}
            aria-label="Mixer audio & Jukebox"
            className={`p-1.5 rounded-full transition ${
              bgmOn && !muted ? 'bg-amber-400/20 text-amber-200' : 'bg-white/5 text-slate-300'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={toggleMute}
            aria-label={muted ? 'Nyalakan suara' : 'Bisukan suara'}
            className="p-1.5 rounded-full bg-white/5 hover:bg-white/10 text-slate-200"
          >
            {muted ? <VolumeX className="w-3.5 h-3.5 text-rose-400" /> : <Volume2 className="w-3.5 h-3.5" />}
          </button>

          <button
            type="button"
            onClick={() => setConfirmExit(true)}
            aria-label="Keluar ke menu utama"
            className="p-1.5 rounded-full bg-white/5 hover:bg-rose-500/30 text-slate-200"
          >
            <Home className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* 4 Tabletop Corner Player Zones (2 Top Rotated 180°, 2 Bottom Normal 0°) */}
      {gameState.players.map((p, idx) => {
        const corner = getPlayerCorner(idx, gameState.players.length);
        const topSeat = isTopPartySeat(idx, gameState.players.length);
        const isActive = idx === gameState.currentPlayerIndex && !p.bankrupt;
        const isHumanActive = isActive && !p.isAI;
        const pProps = Object.values(gameState.properties).filter((pr) => pr.ownerId === p.id);
        const monopolyCount = (Object.keys(COLOR_GROUP_TILES) as ColorGroup[]).filter((g) =>
          ownsFullColorGroup(gameState, p.id, g),
        ).length;
        const netWorth = p.bankrupt ? 0 : calculateNetWorth(gameState, p.id);
        const activeBubble = playerBubbles.find((b) => b.playerId === p.id);
        const canManageOrTrade =
          isHumanActive && !isBusy && (gameState.phase === 'WAITING_ROLL' || gameState.phase === 'TURN_END');
        const isOligarki = gameState.mode === 'oligarki';
        const pCorruption = p.corruption ?? 0;
        const pTier = isOligarki ? getCorruptionTier(pCorruption) : null;
        const pHasCoalition = isOligarki && Boolean(getPlayerCoalition(gameState, p.id));

        return (
          <div
            key={p.id}
            className={`pointer-events-none fixed z-20 flex flex-col gap-1 safe-pad ${CORNER_POSITION_CLASS[corner]}`}
          >
            {/* Rotated Container so top players read everything right-side up! */}
            <div className={`pointer-events-auto flex flex-col gap-1 transition-all duration-200 ${topSeat ? 'rotate-180' : ''}`}>
              {/* Floating Emote / Banter Bubble */}
              {activeBubble && (
                <div
                  className={`self-start px-2.5 py-1 rounded-xl border font-bold shadow-lg backdrop-blur-md animate-pop-in max-w-[180px] truncate ${
                    activeBubble.tone === 'emote'
                      ? 'bg-amber-400/95 border-amber-200 text-slate-950 text-base px-3'
                      : 'bg-[#0C1917]/95 border-amber-400/50 text-amber-100 text-[11px]'
                  }`}
                >
                  {activeBubble.text}
                </div>
              )}

              {/* Player Corner Panel */}
              <div
                className={`rounded-2xl backdrop-blur-md border-2 shadow-2xl transition-all duration-200 overflow-hidden ${
                  p.bankrupt
                    ? 'bg-[#0C1917]/55 border-white/5 opacity-45 line-through w-[164px]'
                    : isActive
                      ? 'bg-[#132623]/96 border-amber-400 shadow-amber-500/25 ring-2 ring-amber-400/35 w-[238px] sm:w-[276px]'
                      : 'bg-[#0C1917]/86 border-white/15 w-[170px] sm:w-[196px]'
                }`}
                style={isActive && !p.bankrupt ? { borderColor: p.color } : undefined}
              >
                {/* Top Identity Header */}
                <div className="px-2.5 py-1.5 flex items-center justify-between gap-1.5 border-b border-white/10">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className="w-6 h-6 rounded-lg shrink-0 flex items-center justify-center text-xs border border-white/30"
                      style={{ backgroundColor: `${p.color}66`, borderColor: p.color }}
                    >
                      {TOKEN_BADGE[p.token]}
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold text-white truncate flex items-center gap-1">
                        <span className="truncate">{p.name}</span>
                        {p.isAI && (
                          <span className="px-1 py-0.2 rounded bg-sky-500/25 text-sky-200 text-[9px] font-bold">AI</span>
                        )}
                        {p.inJail && (
                          <span className="text-[9px] px-1 rounded bg-orange-500/30 text-orange-200">⛓️{p.jailTurns}/3</span>
                        )}
                        {isOligarki && !p.bankrupt && pTier && (
                          <span
                            className={`text-[8px] px-1 rounded font-extrabold ${
                              pTier.isOTT
                                ? 'bg-rose-600 text-white motion-safe:animate-pulse'
                                : pTier.level >= 2
                                  ? 'bg-rose-500/30 text-rose-200'
                                  : 'bg-amber-400/20 text-amber-200'
                            }`}
                          >
                            {pTier.isOTT ? '🚨OTT' : `${pCorruption}`}
                          </span>
                        )}
                        {isOligarki && !p.bankrupt && (p.loanAmount ?? 0) > 0 && <span className="text-[9px]">🏦</span>}
                        {pHasCoalition && !p.bankrupt && <span className="text-[9px]">🤝</span>}
                      </div>
                      <div className="flex items-center gap-1.5 text-[11px]">
                        <span className="font-extrabold text-amber-300">
                          {formatRupiah(
                            hideLiveSpoilers ? (preMoveSnapshot!.cashByPlayer[p.id] ?? p.cash) : p.cash,
                            true,
                          )}
                        </span>
                        <span className="text-[10px] text-slate-300">🏠{pProps.length}</span>
                        {monopolyCount > 0 && <span className="text-[10px] text-amber-300 font-bold">★{monopolyCount}</span>}
                      </div>
                    </div>
                  </div>

                  {isActive && turnRemainingSec !== null && (
                    <span
                      className={`px-1.5 py-0.5 rounded-lg font-mono text-[10px] font-extrabold shrink-0 ${
                        turnRemainingSec <= 8 ? 'bg-rose-500/30 text-rose-200' : 'bg-amber-400/20 text-amber-200'
                      }`}
                    >
                      {turnRemainingSec}d
                    </span>
                  )}
                </div>

                {/* Active Turn Controls (Expanded smoothly inside active player's corner) */}
                {isActive && !p.bankrupt ? (
                  <div className="p-2 space-y-1.5">
                    {isHumanActive ? (
                      <>
                        {gameState.phase === 'WAITING_ROLL' && p.inJail && (
                          <div className="flex gap-1">
                            {p.freeJailCards > 0 && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => dispatchAction({ type: 'USE_JAIL_CARD', playerId: p.id })}
                                className="flex-1 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 text-[10px] font-bold text-white"
                              >
                                Kartu Bebas
                              </button>
                            )}
                            {((gameState.houseRules.tokenSkills && p.token === 'wayang' && !p.usedWayangEscape) ||
                              p.cash >= JAIL_FINE) && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => dispatchAction({ type: 'PAY_JAIL_FINE', playerId: p.id })}
                                className="flex-1 py-1.5 rounded-xl bg-orange-500 hover:bg-orange-400 disabled:opacity-45 text-[10px] font-bold text-slate-950"
                              >
                                {gameState.houseRules.tokenSkills && p.token === 'wayang' && !p.usedWayangEscape
                                  ? '🎭 Bebas GRATIS'
                                  : `Denda ${formatRupiah(JAIL_FINE, true)}`}
                              </button>
                            )}
                          </div>
                        )}

                        {!isBusy && canUseGarudaReroll(gameState, p.id) && (
                          <button
                            type="button"
                            onClick={() => dispatchAction({ type: 'GARUDA_REROLL', playerId: p.id })}
                            className="w-full py-1.5 rounded-xl bg-amber-300 hover:bg-amber-200 text-slate-950 font-bold text-[10px] shadow"
                          >
                            🦅 Skill Garuda: Lempar Ulang
                          </button>
                        )}

                        {!isBusy &&
                          gameState.activeEvent?.id === 'festival_mudik' &&
                          !gameState.usedMudikTravelThisTurn &&
                          (gameState.phase === 'WAITING_ROLL' || gameState.phase === 'TURN_END') &&
                          TRANSPORT_TILES.includes(p.position as (typeof TRANSPORT_TILES)[number]) &&
                          gameState.properties[p.position]?.ownerId === p.id && (() => {
                            const target = TRANSPORT_TILES.find(
                              (idx) => idx !== p.position && gameState.properties[idx]?.ownerId === p.id,
                            );
                            if (target === undefined) return null;
                            return (
                              <button
                                type="button"
                                onClick={() =>
                                  dispatchAction({ type: 'FAST_TRAVEL_TRANSPORT', playerId: p.id, targetTileIndex: target })
                                }
                                className="w-full py-1.5 rounded-xl bg-sky-400 hover:bg-sky-300 text-slate-950 font-bold text-[10px] shadow"
                              >
                                🚆 Mudik → {BOARD_TILES[target].name}
                              </button>
                            );
                          })()}

                        {!isBusy &&
                          gameState.mode === 'oligarki' &&
                          gameState.pendingTakeoverOffer &&
                          (gameState.phase === 'TURN_END' || gameState.phase === 'WAITING_ROLL') && (() => {
                            const offer = gameState.pendingTakeoverOffer!;
                            return (
                              <button
                                type="button"
                                disabled={p.cash < offer.offerAmount}
                                onClick={() =>
                                  dispatchAction({
                                    type: 'INITIATE_TAKEOVER',
                                    playerId: p.id,
                                    tileIndex: offer.tileIndex,
                                  })
                                }
                                className="w-full py-1.5 rounded-xl bg-gradient-to-r from-rose-600 to-amber-500 hover:from-rose-500 hover:to-amber-400 disabled:opacity-45 text-white font-extrabold text-[10px] shadow"
                              >
                                📜 Rebut {BOARD_TILES[offer.tileIndex]?.name} ({formatRupiah(offer.offerAmount, true)})
                              </button>
                            );
                          })()}

                        <div className="flex items-center gap-1.5">
                          {gameState.phase === 'WAITING_ROLL' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => dispatchAction({ type: 'ROLL_DICE', playerId: p.id })}
                              className="flex-1 py-2.5 px-3 rounded-xl bg-gradient-to-r from-amber-300 via-amber-400 to-amber-500 hover:from-amber-200 hover:to-amber-400 disabled:opacity-45 text-slate-950 font-display font-bold text-xs flex items-center justify-center gap-1.5 shadow-lg active:scale-95 transition"
                            >
                              <Dices className="w-4 h-4 shrink-0" />
                              <span className="truncate">
                                {rolling
                                  ? 'MENGOCOK...'
                                  : diceReveal
                                    ? 'HASIL...'
                                    : isAnimatingMove
                                      ? 'JALAN...'
                                      : p.consecutiveDoubles > 0
                                        ? 'LEMPAR LAGI!'
                                        : 'LEMPAR DADU'}
                              </span>
                            </button>
                          )}

                          {gameState.phase === 'TURN_END' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => dispatchAction({ type: 'END_TURN', playerId: p.id })}
                              className="flex-1 py-2.5 px-3 rounded-xl bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-400 hover:to-emerald-500 disabled:opacity-45 text-white font-display font-bold text-xs flex items-center justify-center gap-1.5 shadow-lg active:scale-95 transition"
                            >
                              <SkipForward className="w-4 h-4 shrink-0" />
                              <span>{isBusy ? 'JALAN...' : 'SELESAI'}</span>
                            </button>
                          )}

                          {canManageOrTrade && (
                            <>
                              <button
                                type="button"
                                onClick={() => setShowManageModal(true)}
                                title="Kelola Properti"
                                aria-label="Kelola Properti"
                                className="p-2.5 rounded-xl bg-[#0C1917] hover:bg-[#19332F] border border-emerald-400/40 text-emerald-300"
                              >
                                <Building2 className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setShowTradeModal(true)}
                                title="Trade"
                                aria-label="Trade"
                                className="p-2.5 rounded-xl bg-[#0C1917] hover:bg-[#19332F] border border-sky-400/40 text-sky-300"
                              >
                                <Handshake className="w-4 h-4" />
                              </button>
                              {gameState.mode === 'oligarki' && (
                                <button
                                  type="button"
                                  onClick={() => setShowOligarkiModal(true)}
                                  title="Ruang Lobi Gelap"
                                  aria-label="Ruang Lobi Gelap"
                                  className="p-2.5 rounded-xl bg-rose-950/90 hover:bg-rose-900 border border-rose-400/55 text-amber-300"
                                >
                                  <Landmark className="w-4 h-4" />
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </>
                    ) : (
                      <div className="text-[11px] font-semibold text-sky-200 text-center py-1">
                        🤖 {p.name} sedang berpikir...
                      </div>
                    )}
                  </div>
                ) : (
                  /* Compact Inactive Corner: Property Color Dots + 4 Live Multi-Touch Emote Buttons */
                  !p.bankrupt && (
                    <div className="px-2 py-1.5 flex items-center justify-between gap-1">
                      <div className="flex flex-col gap-0.5 min-w-0">
                        <span className="text-[9px] text-emerald-200/80 font-semibold truncate">
                          Aset {formatRupiah(netWorth, true)}
                        </span>
                        {pProps.length > 0 && (
                          <div className="flex flex-wrap gap-0.5 max-w-[66px]">
                            {pProps.slice(0, 6).map((pr) => {
                              const t = BOARD_TILES[pr.tileIndex];
                              return (
                                <span
                                  key={pr.tileIndex}
                                  className={`w-1.5 h-1.5 rounded-xs ${pr.mortgaged ? 'opacity-35' : ''}`}
                                  style={{ backgroundColor: t.group ? COLOR_GROUP_HEX[t.group] : '#94A3B8' }}
                                />
                              );
                            })}
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-0.5 shrink-0">
                        {TABLE_EMOTES.map((emoji, eIdx) => (
                          <button
                            key={emoji}
                            type="button"
                            aria-label={`${p.name} kirim emote ${emoji}`}
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              sendPlayerEmote(p.id, eIdx as 0 | 1 | 2 | 3);
                            }}
                            className="w-6 h-6 rounded-lg bg-white/5 hover:bg-white/15 active:scale-90 transition text-xs flex items-center justify-center cursor-pointer"
                          >
                            {emoji}
                          </button>
                        ))}
                      </div>
                    </div>
                  )
                )}
              </div>
            </div>
          </div>
        );
      })}

      {/* Audio Mixer & Jukebox Modal */}
      {showAudioModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div
            ref={audioDialogRef}
            role="dialog"
            aria-modal="true"
            aria-label="Mixer Audio & Jukebox"
            tabIndex={-1}
            className="w-full max-w-xs bg-[#132623] border border-amber-400/35 rounded-3xl p-4 space-y-3 shadow-2xl animate-pop-in focus:outline-none max-h-[88dvh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-amber-300 flex items-center gap-1.5">
                <Music className="w-4 h-4" /> Mixer &amp; Jukebox
              </h3>
              <button
                type="button"
                aria-label="Tutup mixer audio"
                onClick={() => setShowAudioModal(false)}
                className="p-1.5 rounded-xl bg-[#0C1917] hover:bg-[#19332F]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2.5 text-xs">
              <div>
                <div className="flex justify-between mb-0.5">
                  <label htmlFor="p-vol-master">Master</label>
                  <span className="font-mono text-amber-300">{Math.round(masterVolume * 100)}%</span>
                </div>
                <input
                  id="p-vol-master"
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(masterVolume * 100)}
                  onChange={(e) => setMasterVolume(Number(e.target.value) / 100)}
                  className="w-full accent-amber-400"
                />
              </div>
              <div>
                <div className="flex justify-between mb-0.5">
                  <label htmlFor="p-vol-sfx">SFX</label>
                  <span className="font-mono text-amber-300">{Math.round(sfxVolume * 100)}%</span>
                </div>
                <input
                  id="p-vol-sfx"
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(sfxVolume * 100)}
                  onChange={(e) => setSfxVolume(Number(e.target.value) / 100)}
                  className="w-full accent-emerald-400"
                />
              </div>
              <div>
                <div className="flex justify-between mb-0.5">
                  <label htmlFor="p-vol-bgm">Musik</label>
                  <span className="font-mono text-amber-300">{Math.round(bgmVolume * 100)}%</span>
                </div>
                <input
                  id="p-vol-bgm"
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(bgmVolume * 100)}
                  onChange={(e) => setBgmVolume(Number(e.target.value) / 100)}
                  className="w-full accent-sky-400"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={toggleBgm}
                className={`py-1.5 rounded-xl border text-xs font-bold ${
                  bgmOn ? 'bg-amber-400/20 border-amber-400 text-amber-200' : 'bg-[#0C1917] border-white/15 text-slate-300'
                }`}
              >
                {bgmOn ? 'BGM: Aktif' : 'BGM: Mati'}
              </button>
              <button
                type="button"
                onClick={toggleMute}
                className={`py-1.5 rounded-xl border text-xs font-bold ${
                  muted ? 'bg-rose-500/20 border-rose-400 text-rose-200' : 'bg-[#0C1917] border-white/15 text-slate-300'
                }`}
              >
                {muted ? 'Suara: Bisu' : 'Suara: Aktif'}
              </button>
            </div>
            <button
              type="button"
              onClick={toggleGraphicsQuality}
              className={`w-full py-1.5 px-2.5 rounded-xl border text-[11px] font-bold flex items-center justify-between ${
                graphicsQuality === 'eco'
                  ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                  : 'bg-[#0C1917] border-white/15 text-slate-200'
              }`}
            >
              <span>Grafis 3D</span>
              <span>{graphicsQuality === 'eco' ? '🔋 Hemat Baterai' : '✨ Tinggi'}</span>
            </button>
            <div className="space-y-1 pt-1 border-t border-white/10">
              {(
                [
                  { id: 'auto' as JukeboxSelection, title: 'Otomatis (Adaptif)' },
                  ...MUSIC_TRACKS.map((t) => ({ id: t.id as JukeboxSelection, title: t.title })),
                ]
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setJukebox(item.id)}
                  className={`w-full text-left px-2.5 py-1.5 rounded-xl border text-[11px] font-bold ${
                    jukebox === item.id
                      ? 'bg-amber-400/20 border-amber-400 text-amber-100'
                      : 'bg-[#0C1917] border-white/10 text-slate-300'
                  }`}
                >
                  {item.title}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Confirm Exit Modal */}
      {confirmExit && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div
            ref={exitDialogRef}
            role="dialog"
            aria-modal="true"
            aria-label="Konfirmasi keluar ke menu utama"
            tabIndex={-1}
            className="w-full max-w-xs bg-[#132623] border border-amber-400/35 rounded-3xl p-5 space-y-4 text-center shadow-2xl animate-pop-in focus:outline-none"
          >
            <h3 className="font-display text-lg font-bold text-amber-300">Keluar ke Menu Utama?</h3>
            <p className="text-xs text-emerald-100/75">
              Progres sesi Mabar 1 HP tersimpan otomatis dan bisa dilanjutkan kapan saja.
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setConfirmExit(false)}
                className="py-2.5 rounded-2xl bg-[#0C1917] hover:bg-[#19332F] border border-white/10 text-xs font-bold"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmExit(false);
                  goHome();
                }}
                className="py-2.5 rounded-2xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold"
              >
                Keluar
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
