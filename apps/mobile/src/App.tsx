import { formatRupiah } from '@monopoli/shared';
import { Wifi, WifiOff } from 'lucide-react';
import { Component, Suspense, lazy, useCallback, useEffect, useState, type ReactNode } from 'react';
import { useGameStore } from './store/gameStore';
import { HomeScreen } from './components/HomeScreen';
import { LobbyScreen } from './components/LobbyScreen';
import { GameHUD } from './components/GameHUD';
import { PartyTabletopHUD } from './components/PartyTabletopHUD';
import { MiniEventArena } from './components/MiniEventArena';
import { PropertyCardModal } from './components/PropertyCardModal';
import { AuctionModal } from './components/AuctionModal';
import { ManagePropertiesModal } from './components/ManagePropertiesModal';
import { TradeModal } from './components/TradeModal';
import { DebtModal } from './components/DebtModal';
import { CardModal } from './components/CardModal';
import { GameOverModal } from './components/GameOverModal';
import { ChatDrawer } from './components/ChatDrawer';
import { DiceRevealOverlay } from './components/DiceRevealOverlay';
import { OligarkiModals } from './components/OligarkiModals';
import { hasActiveModal } from './hooks/useModalA11y';
import { sfx } from './audio/sfx';
import { triggerFastForwardHops } from './scene/sceneEffects';
import { isLocalHumanControlled } from './utils/partyLayout';

class SceneBoundary extends Component<{ children: ReactNode; onFailure: () => void }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onFailure();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

const loadScene = () => lazy(() => import('./scene/GameScene').then((m) => ({ default: m.GameScene })));

export default function App() {
  const screen = useGameStore((s) => s.screen);
  const playType = useGameStore((s) => s.playType);
  const profile = useGameStore((s) => s.profile);
  const gameState = useGameStore((s) => s.gameState);
  const cameraMode = useGameStore((s) => s.cameraMode);
  const cameraFocusTrigger = useGameStore((s) => s.cameraFocusTrigger);
  const partyCameraFollow = useGameStore((s) => s.partyCameraFollow);
  const partyMiniEventsEnabled = useGameStore((s) => s.partyMiniEventsEnabled);
  const activeMiniEvent = useGameStore((s) => s.activeMiniEvent);
  const lastMiniEventRound = useGameStore((s) => s.lastMiniEventRound);
  const triggerMiniEvent = useGameStore((s) => s.triggerMiniEvent);
  const graphicsQuality = useGameStore((s) => s.graphicsQuality);
  const timeOfDay = useGameStore((s) => s.timeOfDay);
  const rolling = useGameStore((s) => s.rolling);
  const diceReveal = useGameStore((s) => s.diceReveal);
  const isAnimatingMove = useGameStore((s) => s.isAnimatingMove);
  const monopolyBanner = useGameStore((s) => s.monopolyBanner);
  const clearMonopolyBanner = useGameStore((s) => s.clearMonopolyBanner);
  const oligarkiBanner = useGameStore((s) => s.oligarkiBanner);
  const clearOligarkiBanner = useGameStore((s) => s.clearOligarkiBanner);
  const setAnimatingMove = useGameStore((s) => s.setAnimatingMove);
  const toast = useGameStore((s) => s.toast);
  const setToast = useGameStore((s) => s.setToast);
  const infoToast = useGameStore((s) => s.infoToast);
  const setInfoToast = useGameStore((s) => s.setInfoToast);
  const turnToast = useGameStore((s) => s.turnToast);
  const presenceNotices = useGameStore((s) => s.presenceNotices);
  const dismissPresenceNotice = useGameStore((s) => s.dismissPresenceNotice);
  const restoreOnlineSession = useGameStore((s) => s.restoreOnlineSession);
  const aiSpeed = useGameStore((s) => s.aiSpeed);
  const cashPopups = useGameStore((s) => s.cashPopups);
  const queuedCashPopupsCount = useGameStore((s) => s.queuedCashPopups.length);
  const activeRentNotice = useGameStore((s) => s.activeRentNotice);
  const queuedRentNoticesCount = useGameStore((s) => s.queuedRentNotices.length);
  const flushPostMoveFeedback = useGameStore((s) => s.flushPostMoveFeedback);
  const dismissRentNotice = useGameStore((s) => s.dismissRentNotice);
  const inspectedTile = useGameStore((s) => s.inspectedTile);
  const setInspectedTile = useGameStore((s) => s.setInspectedTile);
  const highlightedOwnerId = useGameStore((s) => s.highlightedOwnerId);
  const stepLocalAI = useGameStore((s) => s.stepLocalAI);

  const [GameScene, setScene] = useState(loadScene);
  const [attempt, setAttempt] = useState(0);
  const [boardReady, setBoardReady] = useState(false);
  const [canRetry, setCanRetry] = useState(false);
  const [settling, setSettling] = useState(false);
  const handleReady = useCallback(() => setBoardReady(true), []);
  const showRecovery = () => {
    setBoardReady(false);
    setCanRetry(true);
  };
  const retry = (eco: boolean) => {
    if (eco && graphicsQuality !== 'eco') useGameStore.getState().toggleGraphicsQuality();
    setCanRetry(false);
    setScene(loadScene);
    setAttempt(value => value + 1);
  };

  useEffect(() => {
    if (screen !== 'game') {
      setBoardReady(false);
      setCanRetry(false);
      return;
    }
    if (boardReady) return;
    const timer = window.setTimeout(() => setCanRetry(true), 15_000);
    return () => window.clearTimeout(timer);
  }, [screen, boardReady, attempt]);

  // The match clock runs independently of the canvas, including on resume.
  const deadline = gameState?.partyDeadline;
  const finished = gameState?.phase === 'GAME_OVER';
  useEffect(() => {
    if (screen !== 'game' || playType === 'online' || !deadline || finished) {
      setSettling(false);
      return;
    }
    const timer = window.setTimeout(() => setSettling(true), Math.max(0, deadline - Date.now()));
    return () => window.clearTimeout(timer);
  }, [screen, playType, deadline, finished]);

  useEffect(() => {
    if (!settling || finished || screen !== 'game' || playType === 'online') return;
    const timer = window.setTimeout(() => {
      useGameStore.getState().dispatchAction({ type: 'FINISH_BY_NET_WORTH', reason: 'Waktu Express Party 15 menit selesai' });
    }, 350);
    return () => window.clearTimeout(timer);
  }, [settling, finished, screen, playType]);

  const controlsReady = boardReady && !settling;
  const handleTileClick = useCallback((idx: number) => setInspectedTile(idx), [setInspectedTile]);
  const handleTokenMoveComplete = useCallback(() => setAnimatingMove(false), [setAnimatingMove]);
  const handleFastForward = useCallback(() => {
    if (!useGameStore.getState().isAnimatingMove) return;
    triggerFastForwardHops();
    sfx.playFastForward();
  }, []);

  // Adaptive Nusantara soundtrack switcher (1.2s smooth crossfade in AudioManager)
  const activePlayerCount = gameState ? gameState.players.filter((p) => !p.bankrupt).length : 0;
  const totalPlayerCount = gameState?.players.length ?? 0;
  const gamePhase = gameState?.phase;
  useEffect(() => {
    if (screen === 'home' || screen === 'lobby' || !gamePhase) {
      sfx.setContextTrack('lobby');
      return;
    }
    if (gamePhase === 'GAME_OVER') {
      sfx.setContextTrack('victory');
      return;
    }
    const isFinalDuel = totalPlayerCount >= 3 && activePlayerCount <= 2;
    const hasOttTarget = Boolean(gameState?.players.some((p) => !p.bankrupt && (p.corruption ?? 0) >= 100));
    if (
      gamePhase === 'AUCTION' ||
      gamePhase === 'DEBT_RESOLUTION' ||
      gamePhase === 'AWAITING_TAKEOVER' ||
      isFinalDuel ||
      hasOttTarget ||
      Boolean(activeMiniEvent)
    ) {
      sfx.setContextTrack('tension');
      return;
    }
    sfx.setContextTrack('main');
  }, [screen, gamePhase, activePlayerCount, totalPlayerCount, activeMiniEvent, gameState]);

  // Auto-trigger 4-Corner Multi-Touch Mini-Event every 4 rounds in Mode 1 HP 4 Orang
  const roundNumber = gameState?.roundNumber ?? 1;
  useEffect(() => {
    if (
      !controlsReady || screen !== 'game' ||
      playType !== 'party_local' ||
      !partyMiniEventsEnabled ||
      activeMiniEvent ||
      !gameState ||
      gameState.phase !== 'WAITING_ROLL'
    ) {
      return;
    }
    if (rolling || diceReveal || isAnimatingMove) return;
    if (roundNumber >= 4 && roundNumber % 4 === 0 && roundNumber > lastMiniEventRound) {
      triggerMiniEvent(undefined, roundNumber);
    }
  }, [
    controlsReady,
    screen,
    playType,
    partyMiniEventsEnabled,
    activeMiniEvent,
    gameState,
    roundNumber,
    lastMiniEventRound,
    rolling,
    diceReveal,
    isAnimatingMove,
    triggerMiniEvent,
  ]);

  // NFR-02: Auto-reconnect to active online room after browser refresh within grace period
  useEffect(() => {
    restoreOnlineSession();
  }, [restoreOnlineSession]);

  // Auto-dismiss global error toast after 3.5s
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3500);
    return () => window.clearTimeout(t);
  }, [toast, setToast]);

  // Auto-dismiss positive info toast (e.g., +1 min trade extension) after 3.5s
  useEffect(() => {
    if (!infoToast) return;
    const t = window.setTimeout(() => setInfoToast(null), 3500);
    return () => window.clearTimeout(t);
  }, [infoToast, setInfoToast]);

  // FR-04: Flush rent notifications and landing cash popups right after dice + token animations settle
  useEffect(() => {
    if (rolling || diceReveal || isAnimatingMove) return;
    if (queuedCashPopupsCount > 0 || queuedRentNoticesCount > 0) {
      flushPostMoveFeedback();
    }
  }, [rolling, diceReveal, isAnimatingMove, queuedCashPopupsCount, queuedRentNoticesCount, flushPostMoveFeedback]);

  // Snappy, energetic local AI pacing (PRD v2.0): 1x=650ms, 2x=300ms, 3x Turbo=120ms
  // Runs in both 'solo' and 'party_local' (for mixed Human + Bot AI tabletop slots!)
  useEffect(() => {
    if (
      !controlsReady || screen !== 'game' ||
      (playType !== 'solo' && playType !== 'party_local') ||
      !gameState ||
      gameState.phase === 'GAME_OVER'
    ) {
      return;
    }
    if (rolling || diceReveal || isAnimatingMove || activeMiniEvent) return;
    const delayMs = aiSpeed === 3 ? 120 : aiSpeed === 2 ? 300 : 650;
    const timer = window.setTimeout(() => {
      stepLocalAI();
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [controlsReady, screen, playType, gameState, rolling, diceReveal, isAnimatingMove, activeMiniEvent, aiSpeed, stepLocalAI]);

  // Keyboard shortcut for PC players: Space = Roll Dice / End Turn
  useEffect(() => {
    if (!controlsReady || screen !== 'game') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON') return;
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      const st = useGameStore.getState();
      if (st.diceReveal) {
        e.preventDefault();
        st.dismissDiceReveal();
        return;
      }
      if (st.isAnimatingMove) {
        e.preventDefault();
        triggerFastForwardHops();
        sfx.playFastForward();
        return;
      }
      if (hasActiveModal()) return;
      if (
        !st.gameState ||
        st.rolling ||
        st.isAnimatingMove ||
        st.pendingRollActionId ||
        st.showManageModal ||
        st.showTradeModal ||
        st.showOligarkiModal ||
        st.showChatDrawer ||
        st.inspectedTile !== null
      ) {
        return;
      }
      const cur = st.gameState.players[st.gameState.currentPlayerIndex];
      const isMine = isLocalHumanControlled(st.playType, cur, st.profile.playerId);
      if (!isMine) return;
      if (st.gameState.phase === 'WAITING_ROLL') {
        e.preventDefault();
        st.dispatchAction({ type: 'ROLL_DICE', playerId: cur.id });
      } else if (st.gameState.phase === 'TURN_END') {
        e.preventDefault();
        st.dispatchAction({ type: 'END_TURN', playerId: cur.id });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [screen, controlsReady]);

  const toastBanner = toast ? (
    <button
      type="button"
      role="status"
      aria-live="polite"
      onClick={() => setToast(null)}
      className="fixed top-4 left-1/2 -translate-x-1/2 z-50 max-w-[92vw] px-4 py-2.5 rounded-2xl bg-[#132623]/95 border border-rose-400/60 text-rose-100 text-xs font-semibold shadow-2xl backdrop-blur-md cursor-pointer animate-pop-in focus:outline-none focus:ring-2 focus:ring-amber-400"
    >
      {toast}
    </button>
  ) : null;

  const infoToastBanner = infoToast ? (
    <button
      type="button"
      role="status"
      aria-live="polite"
      onClick={() => setInfoToast(null)}
      className="fixed top-4 left-1/2 -translate-x-1/2 z-50 max-w-[92vw] px-4 py-2.5 rounded-2xl bg-sky-950/95 border border-sky-400/70 text-sky-100 text-xs sm:text-sm font-bold shadow-2xl backdrop-blur-md cursor-pointer animate-pop-in focus:outline-none focus:ring-2 focus:ring-sky-300"
    >
      ⏱️ {infoToast}
    </button>
  ) : null;

  const presenceBanners =
    presenceNotices.length > 0 ? (
      <div className="pointer-events-none fixed top-[calc(var(--sat)+4.25rem)] sm:top-16 left-1/2 -translate-x-1/2 z-50 flex flex-col items-center gap-1.5 w-[92vw] max-w-md">
        {presenceNotices.map((n) => (
          <button
            key={n.id}
            type="button"
            role="status"
            aria-live="polite"
            onClick={() => dismissPresenceNotice(n.id)}
            className={`pointer-events-auto flex items-center gap-2 px-4 py-2.5 rounded-2xl border text-xs sm:text-sm font-bold shadow-2xl backdrop-blur-md cursor-pointer animate-pop-in focus:outline-none focus:ring-2 ${
              n.status === 'offline'
                ? 'bg-rose-950/95 border-rose-400/75 text-rose-100 focus:ring-rose-300'
                : 'bg-emerald-950/95 border-emerald-400/75 text-emerald-100 focus:ring-emerald-300'
            }`}
          >
            {n.status === 'offline' ? (
              <WifiOff className="w-4 h-4 text-rose-300 shrink-0" />
            ) : (
              <Wifi className="w-4 h-4 text-emerald-300 shrink-0" />
            )}
            <span>{n.message}</span>
          </button>
        ))}
      </div>
    ) : null;

  if (screen === 'home') {
    return (
      <>
        <HomeScreen />
        {toastBanner}
        {infoToastBanner}
        {presenceBanners}
      </>
    );
  }
  if (screen === 'lobby') {
    return (
      <>
        <LobbyScreen />
        {toastBanner}
        {infoToastBanner}
        {presenceBanners}
      </>
    );
  }
  if (!gameState) {
    return (
      <>
        <HomeScreen />
        {toastBanner}
        {infoToastBanner}
        {presenceBanners}
      </>
    );
  }

  const currentPlayer = gameState.players[gameState.currentPlayerIndex];
  const speedMultiplier = (playType === 'solo' || playType === 'party_local') && currentPlayer?.isAI ? aiSpeed : 1;
  const effectiveCameraMode =
    playType === 'party_local' ? (partyCameraFollow ? 'cinematic' : 'tabletop') : cameraMode;
  const animationsSettled = !rolling && !diceReveal && !isAnimatingMove;

  return (
    <div className="relative w-full h-full bg-[#0C1917] overflow-hidden">
      <SceneBoundary key={attempt} onFailure={showRecovery}>
        <Suspense fallback={null}>
          <GameScene
            onReady={handleReady}
            state={gameState}
            cameraMode={effectiveCameraMode}
            cameraFocusTrigger={cameraFocusTrigger}
            timeOfDay={timeOfDay}
            rolling={rolling}
            diceReveal={diceReveal}
            isAnimatingMove={isAnimatingMove}
            speedMultiplier={speedMultiplier}
            inspectedTile={inspectedTile}
            highlightedOwnerId={highlightedOwnerId}
            graphicsQuality={graphicsQuality}
            onTileClick={handleTileClick}
            onTokenMoveComplete={handleTokenMoveComplete}
            onFastForward={handleFastForward}
          />
        </Suspense>
      </SceneBoundary>
      {!controlsReady && !finished && (
        <div className="absolute inset-0 z-50 bg-[#0C1917] bg-nusantara-batik flex flex-col items-center justify-center gap-4 text-center p-6">
          <div role="status" className="font-display text-lg font-bold text-amber-300">
            {settling ? 'Waktu habis. Menghitung hasil akhir…' : 'Menyiapkan papan…'}
          </div>
          {canRetry && !settling && (
            <div className="flex flex-wrap justify-center gap-3">
              <button type="button" className="rounded-xl p-3 bg-amber-300 text-slate-950" onClick={() => retry(false)}>Coba lagi</button>
              <button type="button" className="rounded-xl p-3 border border-amber-300 text-amber-300" onClick={() => retry(true)}>Hemat Baterai</button>
              <button type="button" className="p-3 text-white" onClick={useGameStore.getState().goHome}>Beranda</button>
            </div>
          )}
        </div>
      )}
      {controlsReady && <>
      {playType === 'party_local' ? <PartyTabletopHUD /> : <GameHUD />}

      {/* Tap-to-Fast-Forward cue while token is hopping across tiles */}
      {isAnimatingMove && !rolling && !diceReveal && (
        <div className="pointer-events-none fixed bottom-24 sm:bottom-20 left-1/2 -translate-x-1/2 z-30">
          <button
            type="button"
            onClick={handleFastForward}
            className="pointer-events-auto px-3.5 py-1.5 rounded-full bg-[#0C1917]/88 hover:bg-[#132623] border border-amber-400/45 text-amber-200 text-[11px] font-bold shadow-xl backdrop-blur-md cursor-pointer animate-pop-in"
          >
            ⏩ Ketuk untuk percepat
          </button>
        </div>
      )}

      {/* FR-06: Lightweight non-blocking turn transition toast */}
      {turnToast && playType !== 'party_local' && !rolling && !diceReveal && !isAnimatingMove && !activeRentNotice && !monopolyBanner && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed inset-x-0 top-[calc(var(--hud-top-height,168px)+8px)] z-30 flex justify-center px-3"
        >
          <div
            className="flex items-center gap-2 px-4 py-1.5 rounded-full bg-[#0C1917]/90 border text-xs sm:text-sm font-bold text-white shadow-xl backdrop-blur-md animate-pop-in"
            style={{ borderColor: turnToast.isOffline ? '#FB7185' : turnToast.playerColor }}
          >
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0"
              style={{ backgroundColor: turnToast.playerColor }}
            />
            <span>
              {turnToast.isMine
                ? 'Giliran Kamu!'
                : turnToast.isOffline
                  ? `Giliran ${turnToast.playerName} (Offline)`
                  : `Giliran ${turnToast.playerName}`}
            </span>
          </div>
        </div>
      )}

      {/* FR-04: Real-time Rent Notification Banner (synchronized after token landing) */}
      {activeRentNotice && (() => {
        const isReceiver = activeRentNotice.toPlayerId === profile.playerId;
        const isPayer = activeRentNotice.fromPlayerId === profile.playerId;
        const toneClass =
          activeRentNotice.kind === 'waived'
            ? 'bg-slate-900/95 border-slate-400/60 text-slate-100'
            : isReceiver
              ? 'bg-emerald-950/95 border-emerald-400/80 text-emerald-50'
              : isPayer
                ? 'bg-rose-950/95 border-rose-400/80 text-rose-50'
                : 'bg-[#132623]/95 border-amber-400/70 text-amber-50';
        const badgeClass =
          activeRentNotice.kind === 'waived'
            ? 'bg-slate-700/80 text-slate-200'
            : isReceiver
              ? 'bg-emerald-500/25 text-emerald-200 border border-emerald-400/50'
              : isPayer
                ? 'bg-rose-500/25 text-rose-200 border border-rose-400/50'
                : 'bg-amber-400/20 text-amber-200 border border-amber-400/40';

        const headline =
          activeRentNotice.kind === 'paid'
            ? `${activeRentNotice.fromPlayerName} mendarat di ${activeRentNotice.tileName} milik ${activeRentNotice.toPlayerName} dan membayar sewa sebesar ${formatRupiah(activeRentNotice.amount)}.`
            : activeRentNotice.kind === 'debt'
              ? `${activeRentNotice.fromPlayerName} mendarat di ${activeRentNotice.tileName} milik ${activeRentNotice.toPlayerName} — tagihan sewa ${formatRupiah(activeRentNotice.amount)} (sedang melunasi utang).`
              : `${activeRentNotice.fromPlayerName} mendarat di ${activeRentNotice.tileName} milik ${activeRentNotice.toPlayerName} — bebas sewa (${
                  activeRentNotice.waivedReason === 'mortgaged'
                    ? 'Sedang Digadai'
                    : activeRentNotice.waivedReason === 'coalition'
                      ? 'Koalisi Gemuk'
                      : 'Pemilik di Penjara'
                }).`;

        return (
          <div className="pointer-events-none fixed inset-x-0 top-[calc(var(--hud-top-height,168px)+8px)] z-40 flex justify-center px-3">
            <button
              type="button"
              role="status"
              aria-live="polite"
              onClick={dismissRentNotice}
              className={`pointer-events-auto w-full max-w-lg px-4 py-3 rounded-2xl border-2 shadow-2xl backdrop-blur-md text-left animate-pop-in cursor-pointer ${toneClass}`}
            >
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="text-[11px] uppercase tracking-wider font-extrabold opacity-85">
                  {activeRentNotice.kind === 'waived'
                    ? 'Bebas Sewa Daerah'
                    : isReceiver
                      ? '💰 Pemasukan Sewa!'
                      : isPayer
                        ? '💸 Pembayaran Sewa'
                        : '🏠 Transaksi Sewa'}
                </span>
                {activeRentNotice.amount > 0 && (
                  <span className={`px-2 py-0.5 rounded-full text-xs font-extrabold ${badgeClass}`}>
                    {isReceiver ? '+' : isPayer ? '-' : ''}
                    {formatRupiah(activeRentNotice.amount, true)}
                  </span>
                )}
              </div>
              <div className="text-sm font-bold leading-snug">{headline}</div>
              {activeRentNotice.detail && (
                <div className="text-xs opacity-80 mt-1">
                  Tarif aktif: {activeRentNotice.detail} • Ketuk untuk menutup
                </div>
              )}
            </button>
          </div>
        );
      })()}

      {/* Color Monopoly Celebration Banner */}
      {monopolyBanner && (
        <div className="pointer-events-none fixed inset-x-0 top-[calc(var(--hud-top-height,168px)+8px)] z-40 flex justify-center px-4">
          <button
            type="button"
            onClick={clearMonopolyBanner}
            className="pointer-events-auto max-w-md px-5 py-3 rounded-2xl bg-[#0C1917]/95 border-2 shadow-2xl text-center animate-pop-in"
            style={{ borderColor: monopolyBanner.colorHex }}
          >
            <div className="text-[10px] uppercase tracking-widest font-extrabold text-amber-300">
              MONOPOLI WARNA TERBENTUK!
            </div>
            <div className="font-display text-base sm:text-lg font-bold text-white mt-0.5">
              {monopolyBanner.playerName} menguasai {monopolyBanner.groupName}!
            </div>
            <div className="text-[11px] text-emerald-300 mt-0.5">
              Sewa tanah kosong 2x lipat &amp; siap bangun Rumah/Hotel
            </div>
          </button>
        </div>
      )}

      {/* Mode Oligarki Dramatic Event Banner */}
      {oligarkiBanner && !monopolyBanner && (
        <div className="pointer-events-none fixed inset-x-0 top-[calc(var(--hud-top-height,168px)+8px)] z-40 flex justify-center px-4">
          <button
            type="button"
            onClick={clearOligarkiBanner}
            className={`pointer-events-auto max-w-md px-5 py-3 rounded-2xl border-2 shadow-2xl text-center animate-pop-in backdrop-blur-md ${
              oligarkiBanner.tone === 'crimson'
                ? 'bg-rose-950/95 border-rose-400 text-rose-50'
                : oligarkiBanner.tone === 'emerald'
                  ? 'bg-emerald-950/95 border-emerald-400 text-emerald-50'
                  : 'bg-[#3B1D0E]/95 border-amber-400 text-amber-50'
            }`}
          >
            <div className="text-xs sm:text-sm font-display font-extrabold text-amber-300">
              {oligarkiBanner.title}
            </div>
            <div className="text-xs font-semibold mt-0.5 leading-snug">{oligarkiBanner.subtitle}</div>
          </button>
        </div>
      )}

      {/* Visual Dice Roll & Reveal Overlay (shows exact rolled dice BEFORE token moves) */}
      <DiceRevealOverlay />

      {/* Floating Transaction Feedback (+Rp / -Rp with reason) — synchronized after animations settle */}
      {cashPopups.length > 0 && (
        <div className="pointer-events-none fixed top-[calc(var(--hud-top-height,168px)+8px)] right-3 sm:right-5 z-40 flex flex-col items-end gap-1.5 max-w-[82vw]">
          {cashPopups.map((p) => (
            <div
              key={p.id}
              className={`px-3.5 py-2 rounded-2xl text-right shadow-xl backdrop-blur-md border animate-pop-in max-w-full ${
                p.delta > 0
                  ? 'bg-emerald-950/95 border-emerald-400/60 text-emerald-200'
                  : 'bg-rose-950/95 border-rose-400/60 text-rose-200'
              }`}
            >
              <div className="text-xs font-extrabold">
                {p.playerName}: {p.delta > 0 ? '+' : ''}
                {formatRupiah(p.delta, true)}
              </div>
              {p.reason && <div className="text-[10px] opacity-80 font-medium">{p.reason}</div>}
            </div>
          ))}
        </div>
      )}

      {animationsSettled && <CardModal />}
      <PropertyCardModal />
      {animationsSettled && <AuctionModal />}
      <ManagePropertiesModal />
      <TradeModal />
      {animationsSettled && <DebtModal />}
      <OligarkiModals animationsSettled={animationsSettled} />
      <MiniEventArena />
      <ChatDrawer />
      </>}
      {finished && (animationsSettled || !boardReady) && <GameOverModal />}
      {toastBanner}
      {infoToastBanner}
      {presenceBanners}
    </div>
  );
}
