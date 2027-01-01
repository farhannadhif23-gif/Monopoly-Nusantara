import { useEffect, useRef, useState } from 'react';
import {
  BOARD_TILES,
  COLOR_GROUP_HEX,
  COLOR_GROUP_TILES,
  JAIL_FINE,
  TOKEN_DEFS,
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
  Crosshair,
  Dices,
  FastForward,
  Handshake,
  Home,
  Landmark,
  MapPin,
  MessageCircle,
  Moon,
  Music,
  ScrollText,
  Settings,
  SkipForward,
  SlidersHorizontal,
  Smile,
  Sun,
  Sunset,
  Volume2,
  VolumeX,
  WifiOff,
  X,
} from 'lucide-react';
import { TABLE_EMOTES, useGameStore } from '../store/gameStore';
import { MUSIC_TRACKS, type JukeboxSelection } from '../audio/sfx';
import { DieFaceSVG } from './DiceRevealOverlay';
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

export function GameHUD() {
  const {
    gameState,
    playType,
    profile,
    room,
    pendingRollActionId,
    rolling,
    diceReveal,
    isAnimatingMove,
    preMoveSnapshot,
    cameraMode,
    setCameraMode,
    triggerCameraFocus,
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
    extendOnlineTradeTime,
    setShowManageModal,
    setShowTradeModal,
    setShowOligarkiModal,
    setShowChatDrawer,
    setInspectedTile,
    highlightedOwnerId,
    setHighlightedOwnerId,
    toggleHighlightedOwner,
    cashPopups,
    unreadChat,
    goHome,
  } = useGameStore();

  const [showLogDrawer, setShowLogDrawer] = useState(false);
  const [showAudioModal, setShowAudioModal] = useState(false);
  const [showEmotePicker, setShowEmotePicker] = useState(false);
  const [confirmExit, setConfirmExit] = useState(false);
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(Date.now());

  const topHudRef = useRef<HTMLDivElement>(null);
  const portfolioDialogRef = useModalA11y({
    active: Boolean(selectedPlayerId),
    onClose: () => setSelectedPlayerId(null),
  });
  const exitDialogRef = useModalA11y({
    active: confirmExit,
    onClose: () => setConfirmExit(false),
  });
  const audioDialogRef = useModalA11y({
    active: showAudioModal,
    onClose: () => setShowAudioModal(false),
  });

  // Dynamically expose permanent top HUD height to CSS so portrait overlays never overlap player strip
  // (excludes the expandable log drawer so opening history doesn't push DiceReveal/cards off-screen)
  useEffect(() => {
    const el = topHudRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const sync = () => {
      const h = Math.ceil(el.getBoundingClientRect().bottom);
      if (h > 0) {
        document.documentElement.style.setProperty('--hud-top-height', `${h}px`);
      }
    };
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => ro.disconnect();
  }, [gameState?.players.length]);

  useEffect(() => {
    if (!showLogDrawer) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowLogDrawer(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showLogDrawer]);

  useEffect(() => {
    if (playType !== 'online' || !room?.turnDeadline) return;
    const t = window.setInterval(() => setNowMs(Date.now()), 500);
    return () => window.clearInterval(t);
  }, [playType, room?.turnDeadline]);

  if (!gameState) return null;

  const currentPlayer = gameState.players[gameState.currentPlayerIndex];
  const isMyTurn = currentPlayer.id === profile.playerId && !currentPlayer.isAI;
  const isPlayerOffline = (p: (typeof gameState.players)[number]): boolean => {
    if (playType !== 'online' || p.isAI || p.bankrupt) return false;
    const roomPlayer = room?.players.find((rp) => rp.id === p.id);
    return !p.connected || (roomPlayer ? !roomPlayer.connected : false);
  };
  const isCurrentPlayerOffline = isPlayerOffline(currentPlayer);

  const isBusy = rolling || diceReveal || isAnimatingMove || Boolean(pendingRollActionId);
  const hideLiveSpoilers = Boolean(preMoveSnapshot && (rolling || diceReveal || isAnimatingMove));
  const turnSecondsLeft =
    playType === 'online' && room?.turnDeadline
      ? Math.max(0, Math.ceil((room.turnDeadline - nowMs) / 1000))
      : null;
  const highlightedOwner = highlightedOwnerId
    ? gameState.players.find((pl) => pl.id === highlightedOwnerId) ?? null
    : null;
  const highlightedOwnerCount = highlightedOwner
    ? Object.values(gameState.properties).filter((pr) => pr.ownerId === highlightedOwner.id).length
    : 0;

  const displayedPosition =
    hideLiveSpoilers && preMoveSnapshot?.posByPlayer[currentPlayer.id] !== undefined
      ? preMoveSnapshot.posByPlayer[currentPlayer.id]
      : currentPlayer.position;
  const currentTile = BOARD_TILES[displayedPosition];
  const canManageOrTrade =
    !isBusy && isMyTurn && (gameState.phase === 'WAITING_ROLL' || gameState.phase === 'TURN_END');
  const canGaruda = !isBusy && isMyTurn && canUseGarudaReroll(gameState, currentPlayer.id);
  const canWayangFreeJail = Boolean(
    gameState.houseRules.tokenSkills && currentPlayer.token === 'wayang' && !currentPlayer.usedWayangEscape,
  );
  const mudikTargets =
    !isBusy &&
    isMyTurn &&
    gameState.activeEvent?.id === 'festival_mudik' &&
    !gameState.usedMudikTravelThisTurn &&
    (gameState.phase === 'WAITING_ROLL' || gameState.phase === 'TURN_END') &&
    TRANSPORT_TILES.includes(currentPlayer.position as (typeof TRANSPORT_TILES)[number]) &&
    gameState.properties[currentPlayer.position]?.ownerId === currentPlayer.id
      ? TRANSPORT_TILES.filter(
          (idx) => idx !== currentPlayer.position && gameState.properties[idx]?.ownerId === currentPlayer.id,
        )
      : [];

  const cycleCamera = () => {
    const order: Array<typeof cameraMode> = ['cinematic', 'overview', 'follow', 'action'];
    const idx = order.indexOf(cameraMode);
    const next = order[(idx + 1) % order.length];
    setCameraMode(next);
  };

  const cameraLabel: Record<typeof cameraMode, string> = {
    cinematic: 'Auto',
    overview: 'Penuh',
    follow: 'Ikut',
    action: 'Aksi',
    tabletop: 'Meja',
  };

  const timeLabel = timeOfDay === 'day' ? 'Siang' : timeOfDay === 'sunset' ? 'Senja' : 'Malam';

  return (
    <>
      {/* Top Overlay: Compact Marmalade-style Player Strip + Essential Controls */}
      <div className="pointer-events-none fixed inset-x-0 top-0 z-20 pt-[max(0.375rem,var(--sat))] pl-[max(0.375rem,var(--sal))] pr-[max(0.375rem,var(--sar))] pb-1.5 sm:pt-[max(0.625rem,var(--sat))] sm:pl-[max(0.625rem,var(--sal))] sm:pr-[max(0.625rem,var(--sar))] sm:pb-2.5 flex flex-col gap-1 sm:gap-2">
        <div ref={topHudRef} className="flex flex-col gap-1 sm:gap-2">
          <div className="flex flex-row items-start justify-between gap-1.5 sm:gap-2">
          {/* 4 Player Strip (ultra-slim pills on mobile; richer portfolio preview on sm+) */}
          <div className="pointer-events-auto flex gap-1 sm:gap-1.5 overflow-x-auto no-scrollbar flex-1 min-w-0 sm:max-w-[70%] pb-0.5">
            {gameState.players.map((p, idx) => {
              const active = idx === gameState.currentPlayerIndex;
              const pProps = Object.values(gameState.properties).filter((pr) => pr.ownerId === p.id);
              const netWorth = p.bankrupt ? 0 : calculateNetWorth(gameState, p.id);
              const monopolyGroups = (Object.keys(COLOR_GROUP_TILES) as ColorGroup[]).filter((g) =>
                ownsFullColorGroup(gameState, p.id, g),
              );
              const isHighlighted = highlightedOwnerId === p.id;
              const isOffline = isPlayerOffline(p);
              const latestDelta = hideLiveSpoilers
                ? undefined
                : [...cashPopups].reverse().find((c) => c.playerId === p.id);
              const displayedCash =
                hideLiveSpoilers && preMoveSnapshot?.cashByPlayer[p.id] !== undefined
                  ? preMoveSnapshot.cashByPlayer[p.id]
                  : p.cash;
              const activeBubble = playerBubbles.find((b) => b.playerId === p.id);
              const isOligarki = gameState.mode === 'oligarki';
              const pCorruption = p.corruption ?? 0;
              const pTier = isOligarki ? getCorruptionTier(pCorruption) : null;
              const pHasCoalition = isOligarki && Boolean(getPlayerCoalition(gameState, p.id));
              return (
                <div key={p.id} className="relative shrink-0 flex flex-col items-start">
                <div
                  className={`relative shrink-0 rounded-lg sm:rounded-xl backdrop-blur-md border transition flex items-stretch overflow-hidden ${
                    p.bankrupt
                      ? 'bg-[#0C1917]/55 border-white/5 opacity-45 line-through'
                      : isOffline
                        ? active
                          ? 'bg-[#0C1917]/70 border-rose-400/75 opacity-60 ring-1 ring-rose-400/40'
                          : 'bg-[#0C1917]/65 border-rose-400/45 opacity-55 hover:opacity-80'
                        : isHighlighted
                          ? 'bg-[#132623]/95 border-2 shadow-lg ring-2 ring-white/40'
                          : active
                            ? 'bg-[#132623]/95 border-amber-400 shadow-md shadow-amber-500/20 ring-1 ring-amber-400/40'
                            : 'bg-[#0C1917]/80 border-white/15 hover:border-amber-400/40'
                  }`}
                  style={isHighlighted && !isOffline ? { borderColor: p.color } : undefined}
                >
                  {/* Solid vertical owner color identity bar */}
                  <span
                    className={`w-1 sm:w-1.5 shrink-0 ${isOffline ? 'grayscale opacity-70' : ''}`}
                    style={{ backgroundColor: p.color }}
                  />
                  <button
                    type="button"
                    onClick={() => setSelectedPlayerId(p.id)}
                    title={isOffline ? `${p.name} sedang offline — klik untuk lihat aset` : `Lihat aset ${p.name}`}
                    className="text-left px-1.5 py-1 sm:px-2 sm:py-1.5 cursor-pointer"
                  >
                    <div className="flex items-center gap-1 sm:gap-1.5">
                      <span
                        className={`w-3.5 h-3.5 sm:w-4 sm:h-4 rounded sm:rounded-md shrink-0 flex items-center justify-center text-[9px] sm:text-[10px] border border-white/25 ${
                          isOffline ? 'grayscale' : ''
                        }`}
                        style={{ backgroundColor: `${p.color}66`, borderColor: p.color }}
                      >
                        {TOKEN_BADGE[p.token]}
                      </span>
                      <span className="text-[10px] sm:text-xs font-bold truncate max-w-[52px] sm:max-w-[74px] leading-tight">
                        {p.name}
                      </span>
                      {isOffline && (
                        <span
                          className="inline-flex items-center gap-0.5 px-1 py-0.5 rounded-full bg-rose-500/30 border border-rose-400/70 text-rose-100 text-[8px] sm:text-[9px] font-extrabold uppercase shrink-0"
                          aria-label={`${p.name} sedang offline`}
                        >
                          <WifiOff className="w-2.5 h-2.5" />
                          <span className="hidden sm:inline">Offline</span>
                        </span>
                      )}
                      {active && !p.bankrupt && !isOffline && (
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-400 motion-safe:animate-pulse shrink-0" />
                      )}
                      {p.inJail && (
                        <span className="text-[8px] sm:text-[9px] px-0.5 sm:px-1 rounded bg-orange-500/25 text-orange-300 font-bold">
                          ⛓️{p.jailTurns}
                        </span>
                      )}
                      {p.freeJailCards > 0 && <span className="hidden sm:inline text-[9px]">🪪</span>}
                      {monopolyGroups.length > 0 && (
                        <span className="hidden sm:inline text-[9px] text-amber-300 font-extrabold">★{monopolyGroups.length}</span>
                      )}
                      {isOligarki && !p.bankrupt && pTier && (
                        <span
                          title={`Meteran Korupsi: ${pCorruption}/100 (${pTier.label})`}
                          className={`text-[8px] sm:text-[9px] px-1 rounded font-extrabold shrink-0 ${
                            pTier.isOTT
                              ? 'bg-rose-600 text-white motion-safe:animate-pulse'
                              : pTier.level >= 2
                                ? 'bg-rose-500/30 text-rose-200'
                                : pTier.level === 1
                                  ? 'bg-amber-500/25 text-amber-200'
                                  : 'bg-emerald-500/20 text-emerald-200'
                          }`}
                        >
                          {pTier.isOTT ? '🚨OTT' : `${pTier.level >= 2 ? '🏛️' : pTier.level === 1 ? '💼' : '🧼'}${pCorruption}`}
                        </span>
                      )}
                      {isOligarki && !p.bankrupt && (p.loanAmount ?? 0) > 0 && (
                        <span title={`Dana Talangan: ${formatRupiah(p.loanAmount ?? 0, true)}`} className="hidden sm:inline text-[9px]">
                          🏦
                        </span>
                      )}
                      {pHasCoalition && !p.bankrupt && (
                        <span title="Dalam Koalisi Gemuk" className="hidden sm:inline text-[9px]">
                          🤝
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1 mt-0.5">
                      <span className="text-[11px] font-extrabold text-amber-300 leading-tight">
                        {formatRupiah(displayedCash, true)}
                      </span>
                      {latestDelta && (
                        <span
                          className={`px-1 rounded-full text-[8px] sm:text-[9px] font-extrabold animate-pop-in ${
                            latestDelta.delta > 0
                              ? 'bg-emerald-500/25 text-emerald-300'
                              : 'bg-rose-500/25 text-rose-300'
                          }`}
                        >
                          {latestDelta.delta > 0 ? '+' : ''}
                          {formatRupiah(latestDelta.delta, true)}
                        </span>
                      )}
                    </div>
                    {!p.bankrupt && (
                      <div className="hidden sm:flex items-center gap-1.5 text-[9px] text-emerald-300/85 font-semibold">
                        <span>Bersih: {formatRupiah(netWorth, true)}</span>
                        <span className="text-slate-400">•</span>
                        <span className="text-slate-200 font-bold">🏠 {pProps.length}</span>
                      </div>
                    )}
                    {pProps.length > 0 && (
                      <div className="hidden sm:flex flex-wrap gap-0.5 mt-1 max-w-[96px]">
                        {pProps.slice(0, 10).map((pr) => {
                          const t = BOARD_TILES[pr.tileIndex];
                          return (
                            <span
                              key={pr.tileIndex}
                              title={t.name}
                              className={`w-2 h-2 rounded-sm ${pr.mortgaged ? 'opacity-35' : ''}`}
                              style={{ backgroundColor: t.group ? COLOR_GROUP_HEX[t.group] : '#94A3B8' }}
                            />
                          );
                        })}
                        {pProps.length > 10 && (
                          <span className="text-[8px] text-slate-400 leading-none">+{pProps.length - 10}</span>
                        )}
                      </div>
                    )}
                  </button>
                  {!p.bankrupt && pProps.length > 0 && (
                    <button
                      type="button"
                      onClick={() => toggleHighlightedOwner(p.id)}
                      title={isHighlighted ? `Hapus sorotan daerah ${p.name}` : `Sorot daerah ${p.name} di papan`}
                      aria-label={isHighlighted ? `Hapus sorotan daerah ${p.name}` : `Sorot daerah ${p.name} di papan`}
                      aria-pressed={isHighlighted}
                      className={`hidden sm:flex px-1.5 border-l border-white/10 items-center justify-center transition cursor-pointer ${
                        isHighlighted
                          ? 'bg-amber-400/25 text-amber-200'
                          : 'bg-white/5 hover:bg-white/10 text-slate-300'
                      }`}
                    >
                      <MapPin className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                {activeBubble && (
                  <div
                    className={`mt-1 px-2 py-0.5 rounded-lg border text-[10px] sm:text-[11px] font-bold shadow-lg backdrop-blur-md animate-pop-in max-w-[130px] sm:max-w-[155px] truncate ${
                      activeBubble.tone === 'emote'
                        ? 'bg-amber-400/95 border-amber-200 text-slate-950 text-xs sm:text-sm px-2.5'
                        : 'bg-[#0C1917]/95 border-amber-400/50 text-amber-100'
                    }`}
                  >
                    {activeBubble.text}
                  </div>
                )}
                </div>
              );
            })}
          </div>

          {/* Right Quick Controls: Minimal 2-3 icons on mobile, full toolbar on sm+ */}
          <div className="pointer-events-auto flex items-center justify-end gap-1 sm:gap-1.5 shrink-0">
            {playType === 'solo' && (
              <button
                type="button"
                onClick={toggleAiSpeed}
                title={`Kecepatan AI: ${aiSpeed === 3 ? '3x Turbo' : `${aiSpeed}x`}`}
                aria-label={`Ubah kecepatan AI, saat ini ${aiSpeed}x`}
                aria-pressed={aiSpeed > 1}
                className={`min-h-9 min-w-9 sm:min-h-0 sm:min-w-0 justify-center px-2 py-1.5 sm:px-2 sm:py-2 rounded-lg sm:rounded-xl border text-[10px] sm:text-[11px] font-bold flex items-center gap-0.5 ${
                  aiSpeed === 3
                    ? 'bg-amber-400/30 border-amber-400 text-amber-200 shadow-sm shadow-amber-500/20'
                    : aiSpeed === 2
                      ? 'bg-emerald-500/25 border-emerald-400 text-emerald-200'
                      : 'bg-[#0C1917]/85 border-white/15 text-slate-200'
                }`}
              >
                <FastForward className="w-3.5 h-3.5" />
                {aiSpeed === 3 ? '3x⚡' : `${aiSpeed}x`}
              </button>
            )}
            <button
              type="button"
              onClick={cycleTimeOfDay}
              title={`Suasana: ${timeLabel}`}
              aria-label={`Ganti suasana waktu, saat ini ${timeLabel}`}
              className={`hidden sm:flex px-2 py-2 rounded-xl border text-[11px] font-bold items-center gap-1 ${
                timeOfDay === 'night'
                  ? 'bg-[#0C1917]/95 border-sky-400/50 text-sky-200'
                  : timeOfDay === 'sunset'
                    ? 'bg-orange-950/85 border-orange-400/50 text-orange-200'
                    : 'bg-[#0C1917]/85 border-white/15 text-amber-300'
              }`}
            >
              {timeOfDay === 'day' ? (
                <Sun className="w-3.5 h-3.5" />
              ) : timeOfDay === 'sunset' ? (
                <Sunset className="w-3.5 h-3.5" />
              ) : (
                <Moon className="w-3.5 h-3.5" />
              )}
              <span>{timeLabel}</span>
            </button>
            <button
              type="button"
              onClick={triggerCameraFocus}
              title="Fokus ke Bidak Aktif"
              aria-label="Fokus kamera ke bidak aktif"
              className="hidden sm:flex p-2 rounded-xl bg-[#0C1917]/85 border border-white/15 text-amber-300 hover:bg-[#132623]"
            >
              <Crosshair className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={cycleCamera}
              title={`Kamera: ${cameraLabel[cameraMode]}`}
              aria-label={`Ganti sudut kamera, saat ini ${cameraLabel[cameraMode]}`}
              className="min-h-9 min-w-9 sm:min-h-0 sm:min-w-0 justify-center p-2 sm:px-2 sm:py-2 rounded-lg sm:rounded-xl bg-[#0C1917]/85 border border-white/15 text-slate-200 hover:bg-[#132623] flex items-center gap-1 text-[11px] font-bold"
            >
              <Camera className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
              <span className="hidden sm:inline">{cameraLabel[cameraMode]}</span>
            </button>
            <button
              type="button"
              onClick={toggleBgm}
              title="Musik Latar"
              aria-label={bgmOn ? 'Matikan musik latar' : 'Nyalakan musik latar'}
              aria-pressed={bgmOn}
              className={`hidden sm:flex p-2 rounded-xl border ${
                bgmOn ? 'bg-amber-400/25 border-amber-400 text-amber-200' : 'bg-[#0C1917]/85 border-white/15 text-slate-300'
              }`}
            >
              <Music className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={toggleMute}
              title="Suara"
              aria-label={muted ? 'Nyalakan suara' : 'Bisukan suara'}
              aria-pressed={muted}
              className="hidden sm:flex p-2 rounded-xl bg-[#0C1917]/85 border border-white/15 text-slate-200"
            >
              {muted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4" />}
            </button>
            {playType === 'online' && room && (
              <button
                type="button"
                onClick={() => setShowChatDrawer(true)}
                aria-label="Buka obrolan"
                className="relative min-h-9 min-w-9 sm:min-h-0 sm:min-w-0 flex items-center justify-center p-2 sm:p-2 rounded-lg sm:rounded-xl bg-[#0C1917]/85 border border-white/15 text-sky-300"
              >
                <MessageCircle className="w-4 h-4" />
                {unreadChat > 0 && (
                  <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-rose-500 text-[10px] font-bold flex items-center justify-center">
                    {unreadChat}
                  </span>
                )}
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowAudioModal(true)}
              title="Menu & Pengaturan"
              aria-label="Buka menu dan pengaturan"
              className="min-h-9 min-w-9 sm:min-h-0 sm:min-w-0 flex items-center justify-center p-2 sm:p-2 rounded-lg sm:rounded-xl bg-[#0C1917]/85 border border-white/15 text-amber-200 hover:bg-[#132623]"
            >
              <Settings className="w-4 h-4 sm:hidden" />
              <SlidersHorizontal className="w-4 h-4 hidden sm:block" />
            </button>
            <button
              type="button"
              onClick={() => setConfirmExit(true)}
              title="Menu Utama"
              aria-label="Keluar ke menu utama"
              className="hidden sm:flex p-2 rounded-xl bg-[#0C1917]/85 border border-white/15 text-slate-200"
            >
              <Home className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Live Ticker (desktop) & Compact Active Event / Pot Strip */}
        {(highlightedOwner ||
          gameState.mode === 'oligarki' ||
          gameState.activeEvent ||
          (gameState.houseRules.freeParkingPot && gameState.freeParkingPot > 0)) && (
          <div className="flex sm:hidden items-center gap-1 overflow-x-auto no-scrollbar pb-0.5">
            {highlightedOwner && (
              <button
                type="button"
                onClick={() => setHighlightedOwnerId(null)}
                className="pointer-events-auto shrink-0 flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#0C1917]/95 border text-[10px] font-bold text-white shadow cursor-pointer"
                style={{ borderColor: highlightedOwner.color }}
              >
                <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: highlightedOwner.color }} />
                <span>{highlightedOwner.name} ({highlightedOwnerCount})</span>
                <X className="w-2.5 h-2.5 text-slate-300" />
              </button>
            )}
            {gameState.mode === 'oligarki' && (
              <div className="pointer-events-auto shrink-0 px-2 py-0.5 rounded-full bg-rose-950/85 border border-rose-400/55 text-amber-200 text-[10px] font-bold">
                🏛️ Inflasi {(gameState.inflationMultiplier ?? 1).toFixed(2)}×
              </div>
            )}
            {gameState.activeEvent && (
              <div className="pointer-events-auto shrink-0 px-2 py-0.5 rounded-full bg-amber-400/20 border border-amber-400/55 text-amber-200 text-[10px] font-bold">
                📣 {gameState.activeEvent.title} ({gameState.activeEvent.remainingRounds}R)
              </div>
            )}
            {gameState.houseRules.freeParkingPot && gameState.freeParkingPot > 0 && (
              <div className="shrink-0 px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-[10px] font-bold">
                🅿️ {formatRupiah(gameState.freeParkingPot, true)}
              </div>
            )}
          </div>
        )}
        <div className="hidden sm:flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setShowLogDrawer((v) => !v)}
            className="pointer-events-auto flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#0C1917]/80 hover:bg-[#132623] border border-white/10 text-[11px] text-slate-200 truncate max-w-[75%]"
            title="Lihat riwayat kejadian"
          >
            <ScrollText className="w-3 h-3 text-amber-300 shrink-0" />
            <span className="truncate">
              {hideLiveSpoilers && preMoveSnapshot
                ? (preMoveSnapshot.lastLog ?? `Giliran ${currentPlayer.name}`)
                : (gameState.logs[gameState.logs.length - 1] ?? `Giliran ${currentPlayer.name}`)}
            </span>
          </button>
          <div className="flex items-center gap-1.5">
            {highlightedOwner && (
              <button
                type="button"
                onClick={() => setHighlightedOwnerId(null)}
                className="pointer-events-auto flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#0C1917]/95 border text-[11px] font-bold text-white shadow-lg cursor-pointer animate-pop-in"
                style={{ borderColor: highlightedOwner.color }}
              >
                <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: highlightedOwner.color }} />
                <span>
                  Sorot: {highlightedOwner.name} ({highlightedOwnerCount})
                </span>
                <X className="w-3 h-3 text-slate-300" />
              </button>
            )}
            {gameState.mode === 'oligarki' && (
              <div
                title="Inflasi APBN menaikkan seluruh sewa & pajak"
                className="pointer-events-auto px-2.5 py-1 rounded-full bg-rose-950/85 border border-rose-400/55 text-amber-200 text-[11px] font-bold"
              >
                🏛️ Oligarki • Inflasi {(gameState.inflationMultiplier ?? 1).toFixed(2)}×
              </div>
            )}
            {gameState.activeEvent && (
              <div
                title={gameState.activeEvent.description}
                className="pointer-events-auto px-2.5 py-1 rounded-full bg-amber-400/20 border border-amber-400/55 text-amber-200 text-[11px] font-bold animate-pop-in"
              >
                📣 {gameState.activeEvent.title} ({gameState.activeEvent.remainingRounds}R)
              </div>
            )}
            {gameState.houseRules.freeParkingPot && gameState.freeParkingPot > 0 && (
              <div className="px-2.5 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-[11px] font-bold">
                🅿️ Pot: {formatRupiah(gameState.freeParkingPot, true)}
              </div>
            )}
          </div>
        </div>
        </div>

        {/* Expandable Log History Panel */}
        {showLogDrawer && (
          <div className="pointer-events-auto max-w-md max-h-48 overflow-y-auto rounded-2xl bg-[#0C1917]/95 border border-amber-400/25 backdrop-blur-md p-3 space-y-1.5 shadow-2xl animate-pop-in">
            <div className="flex items-center justify-between pb-1 border-b border-white/10">
              <span className="text-[11px] font-bold text-amber-300">Riwayat Pertandingan</span>
              <button
                type="button"
                aria-label="Tutup riwayat"
                onClick={() => setShowLogDrawer(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            {[...gameState.logs].slice(-25).reverse().map((line, idx) => (
              <div key={idx} className="text-[11px] text-slate-300 leading-snug">
                • {line}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Player Portfolio Inspector Modal */}
      {selectedPlayerId && (() => {
        const target = gameState.players.find((pl) => pl.id === selectedPlayerId);
        if (!target) return null;
        const tokenName = TOKEN_DEFS.find((tk) => tk.id === target.token)?.name ?? target.token;
        const ownedList = Object.values(gameState.properties)
          .filter((pr) => pr.ownerId === target.id)
          .sort((a, b) => a.tileIndex - b.tileIndex);
        const netWorth = target.bankrupt ? 0 : calculateNetWorth(gameState, target.id);

        return (
          <div className="fixed inset-0 z-40 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
            <div
              ref={portfolioDialogRef}
              role="dialog"
              aria-modal="true"
              aria-label={`Profil aset ${target.name}`}
              tabIndex={-1}
              className="w-full max-w-md max-h-[82vh] bg-[#132623] border border-amber-400/35 rounded-3xl flex flex-col overflow-hidden shadow-2xl animate-pop-in focus:outline-none"
            >
              <div className="p-4 border-b border-white/10 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <span className="w-3.5 h-3.5 rounded-sm shrink-0" style={{ backgroundColor: target.color }} />
                  <div>
                    <div className="font-display text-lg font-bold flex items-center gap-2 flex-wrap">
                      <span>{target.name}</span>
                      {target.isAI && (
                        <span className="px-2 py-0.5 rounded-full bg-sky-500/20 text-sky-300 text-[10px] font-bold uppercase">
                          AI {target.aiDifficulty ?? 'pintar'}
                        </span>
                      )}
                      {isPlayerOffline(target) && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-500/25 border border-rose-400/60 text-rose-200 text-[10px] font-bold uppercase">
                          <WifiOff className="w-3 h-3" /> Offline / Terputus
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-emerald-100/70">
                      Bidak: {tokenName} • Bebas Penjara: {target.freeJailCards}x
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedPlayerId(null)}
                  aria-label="Tutup profil pemain"
                  className="p-2 rounded-xl bg-[#0C1917] hover:bg-[#19332F]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2 p-4 pb-2 text-xs">
                <div className="bg-[#0C1917]/85 border border-white/10 rounded-2xl p-3">
                  <div className="text-emerald-200/70 text-[10px] uppercase font-bold">Saldo Tunai</div>
                  <div className="font-display text-base font-bold text-amber-300 mt-0.5">
                    {formatRupiah(target.cash, true)}
                  </div>
                  {gameState.mode === 'oligarki' && (
                    <div className="text-[11px] text-rose-200">Pinjaman {formatRupiah(target.loanAmount ?? 0, true)}</div>
                  )}
                </div>
                <div className="bg-[#0C1917]/85 border border-white/10 rounded-2xl p-3">
                  <div className="text-emerald-200/70 text-[10px] uppercase font-bold">Kekayaan bersih</div>
                  <div className="font-display text-base font-bold text-emerald-300 mt-0.5">
                    {target.bankrupt ? 'Bangkrut' : formatRupiah(netWorth, true)}
                  </div>
                </div>
              </div>

              <div className="px-4 pb-4 pt-2 overflow-y-auto space-y-1.5 flex-1 text-xs">
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <div className="text-xs font-bold text-emerald-200/85">
                    Daftar Properti ({ownedList.length})
                  </div>
                  {ownedList.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        toggleHighlightedOwner(target.id);
                        setSelectedPlayerId(null);
                      }}
                      className="flex items-center gap-1 px-2.5 py-1 rounded-xl bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/40 text-amber-200 text-[11px] font-bold"
                    >
                      <MapPin className="w-3.5 h-3.5" />
                      {highlightedOwnerId === target.id ? 'Hapus Sorotan' : 'Sorot di Papan'}
                    </button>
                  )}
                </div>
                {ownedList.length === 0 ? (
                  <div className="text-center text-slate-400 py-6">Belum memiliki properti.</div>
                ) : (
                  ownedList.map((pr) => {
                    const t = BOARD_TILES[pr.tileIndex];
                    return (
                      <button
                        key={pr.tileIndex}
                        type="button"
                        onClick={() => {
                          setSelectedPlayerId(null);
                          setInspectedTile(pr.tileIndex);
                        }}
                        className="w-full flex items-center justify-between px-3 py-2 rounded-xl bg-[#0C1917]/80 hover:bg-[#19332F] border border-white/10 text-left"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-2.5 h-6 rounded-sm shrink-0"
                            style={{ backgroundColor: t.group ? COLOR_GROUP_HEX[t.group] : '#64748B' }}
                          />
                          <div className="min-w-0">
                            <div className="font-bold truncate">{t.name}</div>
                            <div className="text-[10px] text-slate-400">{t.region ?? t.type}</div>
                          </div>
                        </div>
                        <span className="text-[11px] font-semibold shrink-0">
                          {pr.mortgaged ? (
                            <span className="text-rose-400">Digadai</span>
                          ) : pr.houses === 5 ? (
                            <span className="text-amber-300">🏨 Hotel</span>
                          ) : pr.houses > 0 ? (
                            <span className="text-emerald-300">🏠 {pr.houses}</span>
                          ) : (
                            <span className="text-slate-400">Tanah</span>
                          )}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Audio Mixer Modal (Master / SFX / BGM) */}
      {showAudioModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div
            ref={audioDialogRef}
            role="dialog"
            aria-modal="true"
            aria-label="Pengaturan Audio"
            tabIndex={-1}
            className="w-full max-w-xs bg-[#132623] border border-amber-400/35 rounded-3xl p-5 space-y-4 shadow-2xl animate-pop-in focus:outline-none"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-amber-300">Menu & Pengaturan</h3>
              <button
                type="button"
                aria-label="Tutup pengaturan"
                onClick={() => setShowAudioModal(false)}
                className="p-1.5 rounded-xl bg-[#0C1917] hover:bg-[#19332F]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Mobile Quick Game Controls (moved out of top HUD to keep 3D board clean) */}
            <div className="grid grid-cols-3 gap-1.5 sm:hidden text-[11px] font-bold">
              <button
                type="button"
                onClick={cycleTimeOfDay}
                className="py-2 px-1.5 rounded-xl bg-[#0C1917] border border-white/15 text-amber-200 flex flex-col items-center gap-1"
              >
                {timeOfDay === 'day' ? <Sun className="w-4 h-4" /> : timeOfDay === 'sunset' ? <Sunset className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                <span>{timeLabel}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  triggerCameraFocus();
                  setShowAudioModal(false);
                }}
                className="py-2 px-1.5 rounded-xl bg-[#0C1917] border border-white/15 text-amber-200 flex flex-col items-center gap-1"
              >
                <Crosshair className="w-4 h-4" />
                <span>Fokus</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowAudioModal(false);
                  setShowLogDrawer(true);
                }}
                className="py-2 px-1.5 rounded-xl bg-[#0C1917] border border-white/15 text-slate-200 flex flex-col items-center gap-1"
              >
                <ScrollText className="w-4 h-4 text-amber-300" />
                <span>Riwayat</span>
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <div className="flex justify-between mb-1">
                  <label htmlFor="vol-master" className="font-semibold text-emerald-100">
                    Volume Master
                  </label>
                  <span className="font-mono text-amber-300">{Math.round(masterVolume * 100)}%</span>
                </div>
                <input
                  id="vol-master"
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(masterVolume * 100)}
                  onChange={(e) => setMasterVolume(Number(e.target.value) / 100)}
                  className="w-full accent-amber-400 cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between mb-1">
                  <label htmlFor="vol-sfx" className="font-semibold text-emerald-100">
                    Efek Suara (SFX)
                  </label>
                  <span className="font-mono text-amber-300">{Math.round(sfxVolume * 100)}%</span>
                </div>
                <input
                  id="vol-sfx"
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(sfxVolume * 100)}
                  onChange={(e) => setSfxVolume(Number(e.target.value) / 100)}
                  className="w-full accent-emerald-400 cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between mb-1">
                  <label htmlFor="vol-bgm" className="font-semibold text-emerald-100">
                    Musik Gamelan (BGM)
                  </label>
                  <span className="font-mono text-amber-300">{Math.round(bgmVolume * 100)}%</span>
                </div>
                <input
                  id="vol-bgm"
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(bgmVolume * 100)}
                  onChange={(e) => setBgmVolume(Number(e.target.value) / 100)}
                  className="w-full accent-sky-400 cursor-pointer"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={toggleBgm}
                className={`py-2 rounded-xl border text-xs font-bold ${
                  bgmOn
                    ? 'bg-amber-400/20 border-amber-400 text-amber-200'
                    : 'bg-[#0C1917] border-white/15 text-slate-300'
                }`}
              >
                {bgmOn ? 'BGM: Aktif' : 'BGM: Mati'}
              </button>
              <button
                type="button"
                onClick={toggleMute}
                className={`py-2 rounded-xl border text-xs font-bold ${
                  muted
                    ? 'bg-rose-500/20 border-rose-400 text-rose-200'
                    : 'bg-[#0C1917] border-white/15 text-slate-300'
                }`}
              >
                {muted ? 'Suara: Bisu' : 'Suara: Aktif'}
              </button>
            </div>

            {/* Graphics Quality Preset (High vs Battery Saver) */}
            <button
              type="button"
              onClick={toggleGraphicsQuality}
              className={`w-full py-2 px-3 rounded-xl border text-xs font-bold flex items-center justify-between ${
                graphicsQuality === 'eco'
                  ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                  : 'bg-[#0C1917] border-white/15 text-slate-200'
              }`}
            >
              <span>Kualitas Grafis 3D</span>
              <span>{graphicsQuality === 'eco' ? '🔋 Hemat Baterai' : '✨ Tinggi'}</span>
            </button>

            {/* Nusantara Jukebox Track Selector */}
            <div className="pt-2 border-t border-white/10 space-y-1.5">
              <div className="text-[11px] font-bold text-amber-300 uppercase tracking-wider">
                Jukebox Nusantara
              </div>
              <div className="space-y-1 max-h-44 overflow-y-auto pr-0.5">
                {(
                  [
                    { id: 'auto' as JukeboxSelection, title: 'Otomatis (Adaptif)', subtitle: 'Crossfade sesuai momen game' },
                    ...MUSIC_TRACKS.map((t) => ({ id: t.id as JukeboxSelection, title: t.title, subtitle: `${t.subtitle} • ${t.bpm} BPM` })),
                  ]
                ).map((item) => {
                  const active = jukebox === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setJukebox(item.id)}
                      className={`w-full text-left px-3 py-2 rounded-xl border transition text-xs ${
                        active
                          ? 'bg-amber-400/20 border-amber-400 text-amber-100'
                          : 'bg-[#0C1917]/80 border-white/10 text-slate-300 hover:bg-[#19332F]'
                      }`}
                    >
                      <div className="font-bold flex items-center justify-between gap-2">
                        <span className="truncate">{item.title}</span>
                        {active && <span className="text-[10px] text-amber-300 shrink-0">● Aktif</span>}
                      </div>
                      <div className="text-[10px] text-slate-400 truncate">{item.subtitle}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setShowAudioModal(false);
                setConfirmExit(true);
              }}
              className="sm:hidden w-full py-2.5 rounded-xl bg-rose-600/20 hover:bg-rose-600/35 border border-rose-400/50 text-rose-200 text-xs font-bold flex items-center justify-center gap-1.5"
            >
              <Home className="w-3.5 h-3.5" /> Keluar ke Menu Utama
            </button>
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
              {playType === 'online'
                ? 'Kamu akan meninggalkan room multiplayer saat ini.'
                : 'Progres permainan offline tersimpan otomatis dan bisa dilanjutkan nanti.'}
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

      {/* Bottom Action Bar (Compact Single-Row Thumb-Friendly Mobile Controls) */}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 pt-2 pl-[max(0.5rem,var(--sal))] pr-[max(0.5rem,var(--sar))] pb-[max(0.75rem,var(--sab))] sm:pt-3 sm:pl-[max(0.75rem,var(--sal))] sm:pr-[max(0.75rem,var(--sar))] sm:pb-[max(0.75rem,var(--sab))] flex flex-col sm:flex-row items-center justify-between gap-1.5 sm:gap-2">
        {/* Compact Active Tile & Dice Readout */}
        <div
          className={`pointer-events-auto flex items-center gap-1.5 sm:gap-2 px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-full sm:rounded-2xl bg-[#0C1917]/90 border backdrop-blur-md text-[11px] sm:text-xs shadow-lg max-w-[94vw] ${
            isCurrentPlayerOffline ? 'border-rose-400/60' : 'border-amber-400/25'
          }`}
        >
          <span className="hidden sm:inline px-1.5 py-0.5 rounded-md bg-amber-400/15 text-amber-300 text-[10px] font-bold">
            #{gameState.turnNumber}
          </span>
          <span className={`font-bold truncate max-w-[82px] sm:max-w-none ${isCurrentPlayerOffline ? 'text-rose-200' : 'text-amber-300'}`}>
            {currentPlayer.name}
          </span>
          {isCurrentPlayerOffline && (
            <span className="inline-flex items-center gap-0.5 px-1 py-0.5 rounded bg-rose-500/25 border border-rose-400/60 text-rose-100 text-[9px] font-extrabold uppercase shrink-0">
              <WifiOff className="w-2.5 h-2.5" />
            </span>
          )}
          <span className="text-slate-500">•</span>
          <span className="text-slate-200 truncate max-w-[105px] sm:max-w-[130px]">{currentTile.name}</span>
          {gameState.lastDice && (
            <span className="ml-0.5 px-1.5 py-0.5 rounded-md bg-white/10 font-mono font-bold text-white flex items-center gap-1 shrink-0">
              {rolling ? (
                <span className="text-amber-300">?+?</span>
              ) : (
                <>
                  <DieFaceSVG value={gameState.lastDice[0]} size={15} highlight={gameState.lastDice[0] === gameState.lastDice[1]} />
                  <DieFaceSVG value={gameState.lastDice[1]} size={15} highlight={gameState.lastDice[0] === gameState.lastDice[1]} />
                  <span className="text-[10px] sm:text-[11px] text-amber-200">
                    {gameState.lastDice[0] + gameState.lastDice[1]}
                  </span>
                </>
              )}
            </span>
          )}
          {turnSecondsLeft !== null && (
            <span
              className={`px-1.5 py-0.5 rounded-md font-mono font-bold flex items-center gap-0.5 shrink-0 ${
                turnSecondsLeft <= 8
                  ? 'bg-rose-500/25 text-rose-300'
                  : turnSecondsLeft <= 15
                    ? 'bg-amber-500/25 text-amber-300'
                    : 'bg-white/10 text-slate-200'
              }`}
            >
              <Clock className="w-3 h-3" />
              {turnSecondsLeft}s
            </span>
          )}
        </div>

        {/* Emote Popover Toggle + Primary Action Buttons */}
        <div className="pointer-events-auto relative flex items-center gap-1.5 sm:gap-2 flex-wrap justify-center">
          {showEmotePicker && (
            <div className="absolute bottom-full mb-1.5 left-0 flex items-center gap-1 px-1.5 py-1 rounded-2xl bg-[#0C1917]/95 border border-amber-400/40 backdrop-blur-md shadow-2xl animate-pop-in">
              {TABLE_EMOTES.map((emoji, idx) => (
                <button
                  key={emoji}
                  type="button"
                  aria-label={`Kirim emote ${emoji}`}
                  onClick={() => {
                    sendPlayerEmote(profile.playerId, idx as 0 | 1 | 2 | 3);
                    setShowEmotePicker(false);
                  }}
                  className="w-8 h-8 rounded-xl hover:bg-white/15 active:scale-90 transition text-base flex items-center justify-center cursor-pointer"
                >
                  {emoji}
                </button>
              ))}
            </div>
          )}
          <button
            type="button"
            onClick={() => setShowEmotePicker((v) => !v)}
            aria-label="Kirim reaksi emote"
            aria-expanded={showEmotePicker}
            className={`min-h-10 min-w-10 sm:min-h-0 sm:min-w-0 flex items-center justify-center p-2 sm:p-2.5 rounded-xl sm:rounded-2xl border backdrop-blur-md transition cursor-pointer ${
              showEmotePicker
                ? 'bg-amber-400/25 border-amber-400 text-amber-200'
                : 'bg-[#0C1917]/85 border-white/15 text-amber-200/90 hover:bg-[#132623]'
            }`}
          >
            <Smile className="w-4 h-4" />
          </button>
          {canManageOrTrade && (
            <>
              <button
                type="button"
                onClick={() => setShowManageModal(true)}
                className="min-h-10 sm:min-h-0 flex items-center gap-1 sm:gap-1.5 px-3 py-2 sm:px-3.5 sm:py-3 rounded-xl sm:rounded-2xl bg-[#132623]/95 hover:bg-[#19332F] border border-emerald-400/30 text-[11px] sm:text-xs font-bold shadow-lg"
              >
                <Building2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-400" /> Kelola
              </button>
              <button
                type="button"
                onClick={() => {
                  extendOnlineTradeTime();
                  setShowTradeModal(true);
                }}
                className="min-h-10 sm:min-h-0 flex items-center gap-1 sm:gap-1.5 px-3 py-2 sm:px-3.5 sm:py-3 rounded-xl sm:rounded-2xl bg-[#132623]/95 hover:bg-[#19332F] border border-sky-400/30 text-[11px] sm:text-xs font-bold shadow-lg"
              >
                <Handshake className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-sky-400" />
                <span>Trade</span>
                {playType === 'online' && room && !room.tradeTimeExtended && (
                  <span className="hidden sm:inline px-1.5 py-0.5 rounded-md bg-sky-500/25 border border-sky-400/40 text-[10px] font-extrabold text-sky-200">
                    +1m
                  </span>
                )}
              </button>
              {gameState.mode === 'oligarki' && (
                <button
                  type="button"
                  onClick={() => setShowOligarkiModal(true)}
                  className="min-h-10 sm:min-h-0 flex items-center gap-1 sm:gap-1.5 px-3 py-2 sm:px-3.5 sm:py-3 rounded-xl sm:rounded-2xl bg-gradient-to-r from-[#3B1D0E] to-rose-950 hover:from-rose-900 hover:to-rose-950 border border-rose-400/60 text-amber-200 text-[11px] sm:text-xs font-extrabold shadow-lg"
                >
                  <Landmark className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-rose-300" />
                  <span>Lobi</span>
                </button>
              )}
            </>
          )}

          {!isBusy &&
            isMyTurn &&
            gameState.mode === 'oligarki' &&
            gameState.pendingTakeoverOffer &&
            (gameState.phase === 'TURN_END' || gameState.phase === 'WAITING_ROLL') && (() => {
              const offer = gameState.pendingTakeoverOffer!;
              const canAfford = currentPlayer.cash >= offer.offerAmount;
              return (
                <button
                  type="button"
                  disabled={!canAfford}
                  onClick={() =>
                    dispatchAction({
                      type: 'INITIATE_TAKEOVER',
                      playerId: currentPlayer.id,
                      tileIndex: offer.tileIndex,
                    })
                  }
                  className="min-h-10 sm:min-h-0 px-3 py-2 sm:px-3.5 sm:py-3 rounded-xl sm:rounded-2xl bg-gradient-to-r from-rose-600 to-amber-500 hover:from-rose-500 hover:to-amber-400 disabled:opacity-45 text-white font-extrabold text-[11px] sm:text-xs shadow-xl border border-amber-200/50 animate-pop-in"
                >
                  📜 Takeover ({formatRupiah(offer.offerAmount, true)})
                </button>
              );
            })()}

          {isMyTurn && gameState.phase === 'WAITING_ROLL' && currentPlayer.inJail && (
            <>
              {currentPlayer.freeJailCards > 0 && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => dispatchAction({ type: 'USE_JAIL_CARD', playerId: currentPlayer.id })}
                  className="min-h-10 sm:min-h-0 px-3 py-2 sm:px-3.5 sm:py-3 rounded-xl sm:rounded-2xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-65 font-bold text-[11px] sm:text-xs shadow-lg"
                >
                  Kartu Bebas
                </button>
              )}
              {(canWayangFreeJail || currentPlayer.cash >= JAIL_FINE) && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => dispatchAction({ type: 'PAY_JAIL_FINE', playerId: currentPlayer.id })}
                  className="min-h-10 sm:min-h-0 px-3 py-2 sm:px-3.5 sm:py-3 rounded-xl sm:rounded-2xl bg-orange-500 hover:bg-orange-400 disabled:opacity-65 text-slate-950 font-bold text-[11px] sm:text-xs shadow-lg"
                >
                  {canWayangFreeJail ? '🎭 Bebas GRATIS' : `Denda ${formatRupiah(JAIL_FINE, true)}`}
                </button>
              )}
            </>
          )}

          {mudikTargets.length > 0 && (
            <button
              type="button"
              onClick={() =>
                dispatchAction({
                  type: 'FAST_TRAVEL_TRANSPORT',
                  playerId: currentPlayer.id,
                  targetTileIndex: mudikTargets[0],
                })
              }
              title={`Lompat cepat Mudik ke ${BOARD_TILES[mudikTargets[0]].name}`}
              className="min-h-10 sm:min-h-0 px-3 py-2 sm:px-3.5 sm:py-3 rounded-xl sm:rounded-2xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-[11px] sm:text-xs shadow-lg"
            >
              🚆 {BOARD_TILES[mudikTargets[0]].name.split(' ')[0]}
            </button>
          )}

          {canGaruda && (
            <button
              type="button"
              onClick={() => dispatchAction({ type: 'GARUDA_REROLL', playerId: currentPlayer.id })}
              className="min-h-10 sm:min-h-0 px-3 py-2 sm:px-3.5 sm:py-3 rounded-xl sm:rounded-2xl bg-amber-300 hover:bg-amber-200 text-slate-950 font-bold text-[11px] sm:text-xs shadow-lg"
            >
              🦅 Ulang
            </button>
          )}

          {isMyTurn && gameState.phase === 'WAITING_ROLL' && (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => dispatchAction({ type: 'ROLL_DICE', playerId: currentPlayer.id })}
              className="min-h-11 sm:min-h-0 flex items-center gap-1.5 sm:gap-2 px-4 py-2.5 sm:px-6 sm:py-3.5 rounded-xl sm:rounded-2xl bg-gradient-to-r from-amber-300 via-amber-400 to-amber-500 hover:from-amber-200 hover:to-amber-400 disabled:opacity-75 disabled:saturate-75 text-slate-950 font-display font-bold text-sm sm:text-base shadow-[0_8px_28px_rgba(245,158,11,0.35)] border border-amber-200/70 active:scale-95 transition"
            >
              <Dices className="w-4 h-4 sm:w-5 sm:h-5" />
              <span>
                {pendingRollActionId
                  ? 'MENGIRIM...'
                  : rolling
                    ? 'MENGOCOK...'
                    : diceReveal
                      ? 'HASIL...'
                      : isAnimatingMove
                        ? 'JALAN...'
                        : currentPlayer.consecutiveDoubles > 0
                          ? 'LEMPAR LAGI!'
                          : 'LEMPAR DADU'}
              </span>
              {!isBusy && (
                <kbd className="hidden sm:inline-block ml-1 px-1.5 py-0.5 rounded-md bg-slate-950/15 text-[10px] font-sans font-extrabold">
                  Spasi
                </kbd>
              )}
            </button>
          )}

          {isMyTurn && gameState.phase === 'TURN_END' && (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => dispatchAction({ type: 'END_TURN', playerId: currentPlayer.id })}
              className="min-h-11 sm:min-h-0 flex items-center gap-1.5 sm:gap-2 px-4 py-2.5 sm:px-6 sm:py-3.5 rounded-xl sm:rounded-2xl bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-400 hover:to-emerald-500 disabled:opacity-75 disabled:saturate-75 text-white font-display font-bold text-sm sm:text-base shadow-xl border border-emerald-300/40 active:scale-95 transition"
            >
              <SkipForward className="w-4 h-4 sm:w-5 sm:h-5" />
              <span>{isBusy ? 'JALAN...' : 'SELESAI'}</span>
              {!isBusy && (
                <kbd className="hidden sm:inline-block ml-1 px-1.5 py-0.5 rounded-md bg-black/25 text-[10px] font-sans font-bold">
                  Spasi
                </kbd>
              )}
            </button>
          )}

          {!isMyTurn && gameState.phase !== 'AUCTION' && gameState.phase !== 'TRADE_PENDING' && (
            isCurrentPlayerOffline ? (
              <div
                role="status"
                aria-live="polite"
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl sm:rounded-2xl bg-rose-950/90 border border-rose-400/65 text-[11px] sm:text-sm text-rose-100 font-semibold shadow-lg backdrop-blur-md max-w-[92vw]"
              >
                <WifiOff className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-rose-300 shrink-0" />
                <span className="truncate">
                  Menunggu <strong className="text-white">{currentPlayer.name}</strong>
                  {turnSecondsLeft !== null ? ` (${turnSecondsLeft}d)` : '...'}
                </span>
              </div>
            ) : (
              <div className="px-3 py-2 rounded-xl sm:rounded-2xl bg-[#0C1917]/85 border border-white/15 text-[11px] sm:text-xs text-emerald-100/85 shadow-lg">
                {gameState.phase === 'DEBT_RESOLUTION'
                  ? `${currentPlayer.name} melunasi utang...`
                  : `Giliran ${currentPlayer.name}...`}
              </div>
            )
          )}
        </div>
      </div>
    </>
  );
}
