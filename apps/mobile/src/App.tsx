import { formatRupiah } from '@monopoli/shared';
import { Suspense, lazy, useCallback, useEffect } from 'react';
import { useGameStore } from './store/gameStore';
import { HomeScreen } from './components/HomeScreen';
import { LobbyScreen } from './components/LobbyScreen';
import { GameHUD } from './components/GameHUD';
import { PropertyCardModal } from './components/PropertyCardModal';
import { AuctionModal } from './components/AuctionModal';
import { ManagePropertiesModal } from './components/ManagePropertiesModal';
import { TradeModal } from './components/TradeModal';
import { DebtModal } from './components/DebtModal';
import { CardModal } from './components/CardModal';
import { GameOverModal } from './components/GameOverModal';
import { ChatDrawer } from './components/ChatDrawer';
import { DiceRevealOverlay } from './components/DiceRevealOverlay';
import { hasActiveModal } from './hooks/useModalA11y';

const GameScene = lazy(() => import('./scene/GameScene').then((m) => ({ default: m.GameScene })));

export default function App() {
  const {
    screen,
    playType,
    gameState,
    cameraMode,
    timeOfDay,
    rolling,
    diceReveal,
    isAnimatingMove,
    monopolyBanner,
    clearMonopolyBanner,
    turnBanner,
    clearTurnBanner,
    setAnimatingMove,
    toast,
    setToast,
    aiSpeed,
    cashPopups,
    inspectedTile,
    setInspectedTile,
    stepLocalAI,
  } = useGameStore();

  const handleTileClick = useCallback((idx: number) => setInspectedTile(idx), [setInspectedTile]);
  const handleTokenMoveComplete = useCallback(() => setAnimatingMove(false), [setAnimatingMove]);

  // Auto-dismiss global toast after 3.5s
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3500);
    return () => window.clearTimeout(t);
  }, [toast, setToast]);

  // Relaxed, natural paced local AI loop: waits for dice + diceReveal + token hops to finish,
  // then pauses 1.8s (1x) or 0.85s (2x) so every move feels calm and readable.
  useEffect(() => {
    if (screen !== 'game' || playType !== 'solo' || !gameState || gameState.phase === 'GAME_OVER') return;
    if (rolling || diceReveal || isAnimatingMove) return;
    const delayMs = aiSpeed === 2 ? 850 : 1800;
    const timer = window.setTimeout(() => {
      stepLocalAI();
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [screen, playType, gameState, rolling, diceReveal, isAnimatingMove, aiSpeed, stepLocalAI]);

  // Keyboard shortcut for PC players: Space = Roll Dice / End Turn
  useEffect(() => {
    if (screen !== 'game' || !gameState) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const st = useGameStore.getState();
      if (st.diceReveal) {
        e.preventDefault();
        st.dismissDiceReveal();
        return;
      }
      if (hasActiveModal()) return;
      if (
        !st.gameState ||
        st.rolling ||
        st.isAnimatingMove ||
        st.passAndPlayHandoff ||
        st.showManageModal ||
        st.showTradeModal ||
        st.showChatDrawer ||
        st.inspectedTile !== null
      ) {
        return;
      }
      const cur = st.gameState.players[st.gameState.currentPlayerIndex];
      const isMine =
        st.playType === 'pass_and_play'
          ? !cur.isAI
          : cur.id === st.profile.playerId && !cur.isAI;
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
  }, [screen, gameState]);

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

  if (screen === 'home') {
    return (
      <>
        <HomeScreen />
        {toastBanner}
      </>
    );
  }
  if (screen === 'lobby') {
    return (
      <>
        <LobbyScreen />
        {toastBanner}
      </>
    );
  }
  if (!gameState) {
    return (
      <>
        <HomeScreen />
        {toastBanner}
      </>
    );
  }

  const currentPlayer = gameState.players[gameState.currentPlayerIndex];
  const speedMultiplier = playType === 'solo' && currentPlayer?.isAI ? aiSpeed : 1;
  const animationsSettled = !rolling && !diceReveal && !isAnimatingMove;

  return (
    <div className="relative w-full h-full bg-[#0C1917] overflow-hidden">
      <Suspense
        fallback={
          <div className="w-full h-full bg-[#0C1917] bg-nusantara-batik flex flex-col items-center justify-center gap-3 text-center p-6">
            <div className="w-12 h-12 rounded-2xl border-2 border-amber-400/70 border-t-transparent animate-spin" />
            <div className="font-display text-lg font-bold text-amber-300">Menyiapkan Papan Nusantara 3D...</div>
            <div className="text-xs text-emerald-100/70">Memuat aset diorama, bidak, dan pencahayaan</div>
          </div>
        }
      >
        <GameScene
          state={gameState}
          cameraMode={cameraMode}
          timeOfDay={timeOfDay}
          rolling={rolling}
          diceReveal={diceReveal}
          isAnimatingMove={isAnimatingMove}
          speedMultiplier={speedMultiplier}
          inspectedTile={inspectedTile}
          onTileClick={handleTileClick}
          onTokenMoveComplete={handleTokenMoveComplete}
        />
      </Suspense>
      <GameHUD />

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

      {/* Subtle Turn Transition Banner */}
      {turnBanner && !rolling && !diceReveal && !isAnimatingMove && !monopolyBanner && (
        <div className="pointer-events-none fixed inset-x-0 top-[calc(var(--hud-top-height,168px)+8px)] z-30 flex justify-center px-4">
          <button
            type="button"
            onClick={clearTurnBanner}
            className={`pointer-events-auto px-5 py-2 rounded-full backdrop-blur-md border shadow-xl animate-pop-in flex items-center gap-2 text-xs font-extrabold ${
              turnBanner.isMyTurn
                ? 'bg-gradient-to-r from-amber-400 to-amber-500 border-amber-200 text-slate-950 shadow-amber-500/25'
                : 'bg-[#0C1917]/92 border-amber-400/40 text-amber-200'
            }`}
          >
            <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: turnBanner.playerColor }} />
            <span>{turnBanner.isMyTurn ? 'GILIRAN KAMU! LEMPAR DADU' : `Giliran ${turnBanner.playerName}`}</span>
          </button>
        </div>
      )}

      {/* Visual Dice Roll & Reveal Overlay (shows exact rolled dice BEFORE token moves) */}
      <DiceRevealOverlay />

      {/* Floating Transaction Feedback (+Rp / -Rp) — right-aligned so it never overlaps CardModal */}
      {cashPopups.length > 0 && (
        <div className="pointer-events-none fixed top-[calc(var(--hud-top-height,168px)+8px)] right-3 sm:right-5 z-40 flex flex-col items-end gap-1.5">
          {cashPopups.map((p) => (
            <div
              key={p.id}
              className={`px-3.5 py-2 rounded-2xl text-right shadow-xl backdrop-blur-md border animate-pop-in ${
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
      {animationsSettled && <GameOverModal />}
      <ChatDrawer />
      {toastBanner}
    </div>
  );
}
