import { create } from 'zustand';
import { io, type Socket } from 'socket.io-client';
import {
  BOARD_TILES,
  COLOR_GROUP_HEX,
  COLOR_GROUP_TILES,
  DEFAULT_HOUSE_RULES,
  TOKEN_DEFS,
  applyAction,
  createInitialGameState,
  decideAIAction,
  ownsFullColorGroup,
  type AIDifficulty,
  type ChatMessage,
  type ColorGroup,
  type CreatePlayerInput,
  type GameAction,
  type GameEvent,
  type GameMode,
  type GameState,
  type HouseRules,
  type RoomState,
  type TokenId,
} from '@monopoli/shared';
import { sfx } from '../audio/sfx';
import type { CameraMode } from '../scene/CameraRig';
import { addCameraTrauma, triggerBuildBurst } from '../scene/sceneEffects';

const SAVE_KEY = 'monopoli_nusantara_save_v1';
const PROFILE_KEY = 'monopoli_nusantara_profile_v1';

interface SavedMatch {
  playType: 'solo' | 'pass_and_play';
  gameState: GameState;
  savedAt: number;
}

interface Profile {
  playerId: string;
  playerName: string;
  token: TokenId;
}

function loadProfile(): Profile {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (raw) return JSON.parse(raw) as Profile;
  } catch {
    // ignore storage errors
  }
  const fresh: Profile = {
    playerId: `u_${Math.random().toString(36).slice(2, 10)}`,
    playerName: 'Pemain Nusantara',
    token: 'bajaj',
  };
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(fresh));
  } catch {
    // ignore
  }
  return fresh;
}

function loadSavedMatch(): SavedMatch | null {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedMatch;
    if (parsed?.gameState && parsed.gameState.phase !== 'GAME_OVER') return parsed;
  } catch {
    // ignore
  }
  return null;
}

function persistMatch(playType: 'solo' | 'pass_and_play', gameState: GameState) {
  try {
    if (gameState.phase === 'GAME_OVER') {
      localStorage.removeItem(SAVE_KEY);
    } else {
      localStorage.setItem(SAVE_KEY, JSON.stringify({ playType, gameState, savedAt: Date.now() }));
    }
  } catch {
    // ignore
  }
}

type DeferredImpactKind = 'jail' | 'card' | 'bankrupt' | 'win';
let queuedImpactSfx: DeferredImpactKind[] = [];

function playDeferredImpacts() {
  if (queuedImpactSfx.length === 0) return;
  const items = new Set(queuedImpactSfx);
  queuedImpactSfx = [];
  if (items.has('card')) sfx.playCard();
  if (items.has('jail')) {
    sfx.playJail();
    addCameraTrauma(0.65);
  }
  if (items.has('bankrupt')) {
    addCameraTrauma(0.75);
  }
  if (items.has('win')) {
    sfx.playWin();
    addCameraTrauma(0.8);
  }
}

function triggerEventSfx(events: GameEvent[], deferImpact = false) {
  let playedCash = false;
  let playedPay = false;
  for (const ev of events) {
    if (ev.type === 'DICE_ROLLED') {
      sfx.playDiceRoll();
    } else if (ev.type === 'CASH_CHANGED') {
      if (!deferImpact) {
        if (ev.delta > 0 && !playedCash) {
          sfx.playCash();
          playedCash = true;
        } else if (ev.delta < 0 && !playedPay) {
          sfx.playPay();
          playedPay = true;
        }
        if (ev.delta <= -1_500_000) addCameraTrauma(0.55);
      }
    } else if (ev.type === 'HOUSE_BUILT') {
      sfx.playBuild();
      triggerBuildBurst(ev.tileIndex, ev.houses >= 5);
      addCameraTrauma(ev.houses >= 5 ? 0.36 : 0.24);
    } else if (ev.type === 'AUCTION_STARTED' || ev.type === 'AUCTION_ENDED') {
      sfx.playAuctionGavel();
    } else if (ev.type === 'SENT_TO_JAIL') {
      if (deferImpact) {
        queuedImpactSfx.push('jail');
      } else {
        sfx.playJail();
        addCameraTrauma(0.65);
      }
    } else if (ev.type === 'CARD_DRAWN') {
      if (deferImpact) {
        queuedImpactSfx.push('card');
      } else {
        sfx.playCard();
      }
    } else if (ev.type === 'PLAYER_BANKRUPT') {
      if (deferImpact) {
        queuedImpactSfx.push('bankrupt');
      } else {
        addCameraTrauma(0.75);
      }
    } else if (ev.type === 'GAME_OVER') {
      if (deferImpact) {
        queuedImpactSfx.push('win');
      } else {
        sfx.playWin();
        addCameraTrauma(0.8);
      }
    }
  }
}

export interface CashPopup {
  id: number;
  playerName: string;
  delta: number;
  reason: string;
}

export interface MoveLeg {
  to: number;
  backward?: boolean;
  teleport?: boolean;
}

export interface DiceRevealInfo {
  dice: [number, number];
  playerName: string;
  playerColor: string;
  isDouble: boolean;
  sentToJail: boolean;
  freedFromJail: boolean;
  stayedInJail: boolean;
  destTileName: string | null;
  revealDurationMs: number;
}

export interface TurnBannerInfo {
  playerName: string;
  playerColor: string;
  isMyTurn: boolean;
}

let popupSeq = 1;
let moveAnimSeq = 1;
let monopolySeq = 1;
let rollSeq = 1;
let turnBannerSeq = 1;

function extractDiceRevealInfo(
  events: GameEvent[],
  state: GameState | null,
  hasMoved: boolean,
  revealDurationMs: number,
): DiceRevealInfo | null {
  const rollEv = events.find((e): e is Extract<GameEvent, { type: 'DICE_ROLLED' }> => e.type === 'DICE_ROLLED');
  if (!rollEv) return null;
  const pl = state?.players.find((p) => p.id === rollEv.playerId);
  const sentToJail = events.some((e) => e.type === 'SENT_TO_JAIL' && e.playerId === rollEv.playerId);
  const freedFromJail = events.some((e) => e.type === 'LEFT_JAIL' && e.playerId === rollEv.playerId);
  const stayedInJail = Boolean(pl?.inJail && !hasMoved && !sentToJail && !freedFromJail);
  const firstMove = events.find(
    (e): e is Extract<GameEvent, { type: 'PLAYER_MOVED' }> =>
      e.type === 'PLAYER_MOVED' && e.playerId === rollEv.playerId && e.from !== e.to,
  );
  const destTileName = firstMove ? (BOARD_TILES[firstMove.to]?.name ?? null) : null;
  return {
    dice: rollEv.dice,
    playerName: pl?.name ?? 'Pemain',
    playerColor: pl?.color ?? '#F59E0B',
    isDouble: rollEv.isDouble,
    sentToJail,
    freedFromJail,
    stayedInJail,
    destTileName,
    revealDurationMs,
  };
}

export type TimeOfDay = 'day' | 'sunset' | 'night';

export interface MonopolyBanner {
  playerName: string;
  groupName: string;
  colorHex: string;
}

const COLOR_GROUP_REGION_NAME: Record<ColorGroup, string> = {
  brown: 'Sumatera',
  light_blue: 'Jawa Barat',
  magenta: 'Jawa Tengah & DIY',
  orange: 'Jawa Timur',
  red: 'Kalimantan & Sulawesi',
  yellow: 'Nusa Tenggara & Papua',
  green: 'Bali',
  dark_blue: 'DKI Jakarta',
};

function findNewMonopoly(prevState: GameState | null, nextState: GameState): MonopolyBanner | null {
  if (!prevState) return null;
  for (const group of Object.keys(COLOR_GROUP_TILES) as ColorGroup[]) {
    for (const player of nextState.players) {
      if (player.bankrupt) continue;
      const ownsNow = ownsFullColorGroup(nextState, player.id, group);
      if (!ownsNow) continue;
      const ownedBefore = ownsFullColorGroup(prevState, player.id, group);
      if (!ownedBefore) {
        return {
          playerName: player.name,
          groupName: COLOR_GROUP_REGION_NAME[group],
          colorHex: COLOR_GROUP_HEX[group],
        };
      }
    }
  }
  return null;
}

function extractMoveLegs(events: GameEvent[]): Record<string, MoveLeg[]> {
  const legs: Record<string, MoveLeg[]> = {};
  for (const ev of events) {
    if (ev.type === 'PLAYER_MOVED' && ev.from !== ev.to) {
      if (!legs[ev.playerId]) legs[ev.playerId] = [];
      legs[ev.playerId].push({ to: ev.to, backward: ev.backward });
    } else if (ev.type === 'SENT_TO_JAIL') {
      const list = legs[ev.playerId] ?? [];
      if (list[list.length - 1]?.to !== 10) {
        list.push({ to: 10, teleport: true });
        legs[ev.playerId] = list;
      }
    }
  }
  return legs;
}

export type ScreenName = 'home' | 'lobby' | 'game';
export type PlayType = 'solo' | 'pass_and_play' | 'online';

interface GameStore {
  screen: ScreenName;
  playType: PlayType;
  profile: Profile;
  serverUrl: string;
  socket: Socket | null;
  connected: boolean;
  room: RoomState | null;
  gameState: GameState | null;
  savedMatch: SavedMatch | null;
  cameraMode: CameraMode;
  timeOfDay: TimeOfDay;
  rolling: boolean;
  diceReveal: boolean;
  lastDiceInfo: DiceRevealInfo | null;
  isAnimatingMove: boolean;
  pendingMoveLegs: Record<string, MoveLeg[]>;
  monopolyBanner: MonopolyBanner | null;
  turnBanner: TurnBannerInfo | null;
  muted: boolean;
  bgmOn: boolean;
  masterVolume: number;
  sfxVolume: number;
  bgmVolume: number;
  toast: string | null;
  inspectedTile: number | null;
  showManageModal: boolean;
  showTradeModal: boolean;
  showChatDrawer: boolean;
  passAndPlayHandoff: string | null;
  chatMessages: ChatMessage[];
  unreadChat: number;
  aiSpeed: 1 | 2;
  cashPopups: CashPopup[];
  queuedCashPopups: CashPopup[];

  // Setup config for offline lobby
  offlineMode: GameMode;
  offlineHouseRules: HouseRules;
  offlineAICount: number;
  offlineAIDifficulty: AIDifficulty;
  passPlayers: Array<{ name: string; token: TokenId }>;

  setProfile: (patch: Partial<Profile>) => void;
  setServerUrl: (url: string) => void;
  setCameraMode: (mode: CameraMode) => void;
  cycleTimeOfDay: () => void;
  clearMonopolyBanner: () => void;
  clearTurnBanner: () => void;
  dismissDiceReveal: () => void;
  setAnimatingMove: (v: boolean) => void;
  consumeMoveLegs: (playerId: string) => MoveLeg[] | undefined;
  toggleMute: () => void;
  toggleBgm: () => void;
  setMasterVolume: (v: number) => void;
  setSfxVolume: (v: number) => void;
  setBgmVolume: (v: number) => void;
  flushQueuedCashPopups: () => void;
  toggleAiSpeed: () => void;
  setToast: (msg: string | null) => void;
  setInspectedTile: (idx: number | null) => void;
  setShowManageModal: (v: boolean) => void;
  setShowTradeModal: (v: boolean) => void;
  setShowChatDrawer: (v: boolean) => void;
  dismissHandoff: () => void;

  openLobby: (playType: PlayType) => void;
  goHome: () => void;
  resumeSavedMatch: () => void;

  setOfflineConfig: (patch: {
    mode?: GameMode;
    houseRules?: Partial<HouseRules>;
    aiCount?: number;
    aiDifficulty?: AIDifficulty;
    passPlayers?: Array<{ name: string; token: TokenId }>;
  }) => void;
  startOfflineMatch: () => void;

  // Online actions
  ensureSocket: () => Socket;
  createPrivateRoom: () => Promise<void>;
  joinRoomByCode: (code: string) => Promise<void>;
  startQuickMatch: (mode: GameMode) => Promise<void>;
  updateOnlineConfig: (patch: { mode?: GameMode; houseRules?: Partial<HouseRules>; maxPlayers?: number }) => void;
  addOnlineAI: (difficulty?: AIDifficulty) => void;
  removeOnlinePlayer: (targetId: string) => void;
  startOnlineMatch: () => void;
  leaveOnlineRoom: () => void;
  sendChat: (text: string, isEmote?: boolean) => void;

  dispatchAction: (action: GameAction) => boolean;
  stepLocalAI: () => void;
}

const DEFAULT_SERVER_URL =
  (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_SERVER_URL ?? 'http://localhost:3001';

const INITIAL_AUDIO = sfx.getVolumes();

export const useGameStore = create<GameStore>((set, get) => ({
  screen: 'home',
  playType: 'solo',
  profile: loadProfile(),
  serverUrl: DEFAULT_SERVER_URL,
  socket: null,
  connected: false,
  room: null,
  gameState: null,
  savedMatch: loadSavedMatch(),
  cameraMode: 'cinematic',
  timeOfDay: 'day',
  rolling: false,
  diceReveal: false,
  lastDiceInfo: null,
  isAnimatingMove: false,
  pendingMoveLegs: {},
  monopolyBanner: null,
  turnBanner: null,
  muted: INITIAL_AUDIO.muted,
  bgmOn: false,
  masterVolume: INITIAL_AUDIO.master,
  sfxVolume: INITIAL_AUDIO.sfx,
  bgmVolume: INITIAL_AUDIO.bgm,
  toast: null,
  inspectedTile: null,
  showManageModal: false,
  showTradeModal: false,
  showChatDrawer: false,
  passAndPlayHandoff: null,
  chatMessages: [],
  unreadChat: 0,
  aiSpeed: 1,
  cashPopups: [],
  queuedCashPopups: [],

  offlineMode: 'classic',
  offlineHouseRules: { ...DEFAULT_HOUSE_RULES },
  offlineAICount: 3,
  offlineAIDifficulty: 'pintar',
  passPlayers: [
    { name: 'Pemain 1', token: 'bajaj' },
    { name: 'Pemain 2', token: 'komodo' },
  ],

  setProfile: (patch) =>
    set((s) => {
      const next = { ...s.profile, ...patch };
      try {
        localStorage.setItem(PROFILE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return { profile: next };
    }),

  setServerUrl: (url) => set({ serverUrl: url }),
  setCameraMode: (cameraMode) => set({ cameraMode }),
  cycleTimeOfDay: () =>
    set((s) => ({
      timeOfDay: s.timeOfDay === 'day' ? 'sunset' : s.timeOfDay === 'sunset' ? 'night' : 'day',
    })),
  clearMonopolyBanner: () => set({ monopolyBanner: null }),
  clearTurnBanner: () => set({ turnBanner: null }),
  dismissDiceReveal: () => {
    if (!get().diceReveal) return;
    rollSeq++;
    set({ diceReveal: false });
    if (!get().isAnimatingMove) {
      get().flushQueuedCashPopups();
    }
  },
  setAnimatingMove: (isAnimatingMove) => {
    set({ isAnimatingMove });
    if (!isAnimatingMove) {
      get().flushQueuedCashPopups();
    }
  },
  consumeMoveLegs: (playerId) => {
    const legs = get().pendingMoveLegs[playerId];
    if (!legs) return undefined;
    set((s) => {
      const rest = { ...s.pendingMoveLegs };
      delete rest[playerId];
      return { pendingMoveLegs: rest };
    });
    return legs;
  },

  flushQueuedCashPopups: () => {
    playDeferredImpacts();
    const queued = get().queuedCashPopups;
    if (queued.length === 0) return;
    let hasPositive = false;
    let hasNegative = false;
    let maxNeg = 0;
    for (const p of queued) {
      if (p.delta > 0) hasPositive = true;
      else if (p.delta < 0) {
        hasNegative = true;
        if (p.delta < maxNeg) maxNeg = p.delta;
      }
    }
    if (hasNegative) sfx.playPay();
    else if (hasPositive) sfx.playCash();
    if (maxNeg <= -1_500_000) addCameraTrauma(0.55);

    const ids = new Set(queued.map((f) => f.id));
    set((st) => ({
      queuedCashPopups: [],
      cashPopups: [...st.cashPopups, ...queued].slice(-4),
    }));
    setTimeout(() => {
      set((st) => ({ cashPopups: st.cashPopups.filter((c) => !ids.has(c.id)) }));
    }, 2300);
  },

  toggleMute: () =>
    set((s) => {
      const muted = !s.muted;
      sfx.setMuted(muted);
      return { muted, bgmOn: muted ? false : s.bgmOn };
    }),

  toggleBgm: () =>
    set(() => {
      const bgmOn = sfx.toggleBgm();
      return { bgmOn };
    }),

  setMasterVolume: (v) => {
    sfx.setMasterVolume(v);
    set({ masterVolume: sfx.getVolumes().master });
  },

  setSfxVolume: (v) => {
    sfx.setSfxVolume(v);
    set({ sfxVolume: sfx.getVolumes().sfx });
  },

  setBgmVolume: (v) => {
    sfx.setBgmVolume(v);
    set({ bgmVolume: sfx.getVolumes().bgm });
  },

  toggleAiSpeed: () =>
    set((s) => ({
      aiSpeed: s.aiSpeed === 1 ? 2 : 1,
    })),

  setToast: (toast) => set({ toast }),
  setInspectedTile: (inspectedTile) => set({ inspectedTile }),
  setShowManageModal: (showManageModal) => set({ showManageModal }),
  setShowTradeModal: (showTradeModal) => set({ showTradeModal }),
  setShowChatDrawer: (showChatDrawer) => set((s) => ({ showChatDrawer, unreadChat: showChatDrawer ? 0 : s.unreadChat })),
  dismissHandoff: () => set({ passAndPlayHandoff: null }),

  openLobby: (playType) => set({ screen: 'lobby', playType, room: null, chatMessages: [], toast: null }),

  goHome: () => {
    const s = get();
    if (s.playType === 'online' && s.room) {
      s.leaveOnlineRoom();
    }
    rollSeq++;
    queuedImpactSfx = [];
    set({
      screen: 'home',
      gameState: null,
      room: null,
      savedMatch: loadSavedMatch(),
      inspectedTile: null,
      showManageModal: false,
      showTradeModal: false,
      showChatDrawer: false,
      passAndPlayHandoff: null,
      isAnimatingMove: false,
      rolling: false,
      diceReveal: false,
      lastDiceInfo: null,
      pendingMoveLegs: {},
      cashPopups: [],
      queuedCashPopups: [],
    });
  },

  resumeSavedMatch: () => {
    const saved = loadSavedMatch();
    if (!saved) return;
    rollSeq++;
    queuedImpactSfx = [];
    set({
      screen: 'game',
      playType: saved.playType,
      gameState: saved.gameState,
      savedMatch: saved,
      isAnimatingMove: false,
      rolling: false,
      diceReveal: false,
      lastDiceInfo: null,
      pendingMoveLegs: {},
      cashPopups: [],
      queuedCashPopups: [],
    });
  },

  setOfflineConfig: (patch) =>
    set((s) => ({
      offlineMode: patch.mode ?? s.offlineMode,
      offlineHouseRules: patch.houseRules ? { ...s.offlineHouseRules, ...patch.houseRules } : s.offlineHouseRules,
      offlineAICount: patch.aiCount ?? s.offlineAICount,
      offlineAIDifficulty: patch.aiDifficulty ?? s.offlineAIDifficulty,
      passPlayers: patch.passPlayers ?? s.passPlayers,
    })),

  startOfflineMatch: () => {
    const s = get();
    let players: CreatePlayerInput[];

    if (s.playType === 'solo') {
      const used = new Set<TokenId>([s.profile.token]);
      const aiTokens = TOKEN_DEFS.map((t) => t.id).filter((id) => !used.has(id));
      const aiNames = ['Bot Garuda', 'Bot Komodo', 'Bot Pinisi'];
      players = [
        {
          id: s.profile.playerId,
          name: s.profile.playerName.trim() || 'Pemain Nusantara',
          token: s.profile.token,
          isAI: false,
        },
        ...Array.from({ length: s.offlineAICount }, (_, i) => ({
          id: `ai_${i + 1}`,
          name: aiNames[i] ?? `Bot ${i + 1}`,
          token: aiTokens[i % aiTokens.length],
          isAI: true,
          aiDifficulty: s.offlineAIDifficulty,
        })),
      ];
    } else {
      players = s.passPlayers.map((p, idx) => ({
        id: `local_${idx + 1}`,
        name: p.name.trim() || `Pemain ${idx + 1}`,
        token: p.token,
        isAI: false,
      }));
    }

    const gameState = createInitialGameState({
      mode: s.offlineMode,
      houseRules: s.offlineHouseRules,
      players,
    });
    persistMatch(s.playType === 'solo' ? 'solo' : 'pass_and_play', gameState);
    rollSeq++;
    queuedImpactSfx = [];
    set({
      screen: 'game',
      gameState,
      savedMatch: loadSavedMatch(),
      toast: null,
      isAnimatingMove: false,
      rolling: false,
      diceReveal: false,
      lastDiceInfo: null,
      pendingMoveLegs: {},
      cashPopups: [],
      queuedCashPopups: [],
    });
  },

  ensureSocket: () => {
    const existing = get().socket;
    if (existing) return existing;

    const sock = io(get().serverUrl, { transports: ['websocket', 'polling'] });
    sock.on('connect', () => {
      set({ connected: true });
      const currentRoom = get().room;
      if (currentRoom) {
        sock.emit('room:reconnect', { code: currentRoom.code, playerId: get().profile.playerId });
      }
    });
    sock.on('disconnect', () => set({ connected: false }));
    sock.on('room:updated', (room: RoomState) => {
      set((s) => ({
        room,
        gameState: room.status === 'playing' ? (s.gameState ?? room.gameState) : (room.gameState ?? s.gameState),
        screen: room.status === 'playing' || room.status === 'finished' ? 'game' : s.screen,
      }));
    });
    sock.on('game:state', (gameState: GameState) => {
      const prev = get().gameState;
      const banner = findNewMonopoly(prev, gameState);
      if (banner) {
        const seq = ++monopolySeq;
        sfx.playBuild();
        set({ monopolyBanner: banner });
        setTimeout(() => {
          if (monopolySeq === seq) set({ monopolyBanner: null });
        }, 3600);
      }
      set({ gameState, screen: 'game' });
    });
    sock.on('game:events', (events: GameEvent[]) => {
      const gs = get().gameState ?? get().room?.gameState ?? null;
      const legs = extractMoveLegs(events);
      const hasLegs = Object.keys(legs).length > 0;
      const onlineRevealMs = 1550;
      const diceInfo = extractDiceRevealInfo(events, gs, hasLegs, onlineRevealMs);
      const rolled = diceInfo !== null;
      const deferCash = rolled || hasLegs || get().rolling || get().diceReveal || get().isAnimatingMove;

      triggerEventSfx(events, deferCash);

      if (gs) {
        const fresh: CashPopup[] = [];
        for (const ev of events) {
          if (ev.type === 'CASH_CHANGED' && ev.delta !== 0) {
            const p = gs.players.find((pl) => pl.id === ev.playerId);
            fresh.push({ id: popupSeq++, playerName: p?.name ?? 'Pemain', delta: ev.delta, reason: ev.reason });
          }
        }
        if (fresh.length > 0) {
          if (deferCash) {
            set((st) => ({ queuedCashPopups: [...st.queuedCashPopups, ...fresh].slice(-4) }));
          } else {
            set((st) => ({ cashPopups: [...st.cashPopups, ...fresh].slice(-4) }));
            const ids = new Set(fresh.map((f) => f.id));
            setTimeout(() => {
              set((st) => ({ cashPopups: st.cashPopups.filter((c) => !ids.has(c.id)) }));
            }, 2300);
          }
        }
      }
      if (hasLegs || rolled) {
        set((st) => ({
          isAnimatingMove: hasLegs ? true : st.isAnimatingMove,
          pendingMoveLegs: hasLegs ? { ...st.pendingMoveLegs, ...legs } : st.pendingMoveLegs,
          rolling: rolled ? true : st.rolling,
          diceReveal: rolled ? false : st.diceReveal,
          lastDiceInfo: diceInfo ?? st.lastDiceInfo,
        }));
      }
      if (hasLegs) {
        const animId = ++moveAnimSeq;
        setTimeout(() => {
          if (moveAnimSeq === animId && get().isAnimatingMove) {
            set({ isAnimatingMove: false });
            get().flushQueuedCashPopups();
          }
        }, 15000);
      }
      if (rolled && diceInfo) {
        const seq = ++rollSeq;
        setTimeout(() => {
          if (rollSeq !== seq) return;
          sfx.playDiceLand();
          if (diceInfo.isDouble) {
            sfx.playDoubleDice();
            addCameraTrauma(0.35);
          }
          set({ rolling: false, diceReveal: true });
        }, 760);
        setTimeout(() => {
          if (rollSeq !== seq) return;
          set({ diceReveal: false });
          if (!get().isAnimatingMove) {
            get().flushQueuedCashPopups();
          }
        }, 760 + onlineRevealMs);
      }
      const turnEv = events.find((e): e is Extract<GameEvent, { type: 'TURN_CHANGED' }> => e.type === 'TURN_CHANGED');
      if (turnEv && gs) {
        const nextPl = gs.players.find((p) => p.id === turnEv.nextPlayerId);
        if (nextPl) {
          const tbSeq = ++turnBannerSeq;
          set({
            turnBanner: {
              playerName: nextPl.name,
              playerColor: nextPl.color,
              isMyTurn: nextPl.id === get().profile.playerId && !nextPl.isAI,
            },
          });
          setTimeout(() => {
            if (turnBannerSeq === tbSeq) set({ turnBanner: null });
          }, 1600);
        }
      }
    });
    sock.on('game:error', (err: string) => set({ toast: err }));
    sock.on('chat:message', (msg: ChatMessage) => {
      set((s) => ({
        chatMessages: [...s.chatMessages.slice(-49), msg],
        unreadChat: s.showChatDrawer ? 0 : s.unreadChat + 1,
      }));
    });
    sock.on('room:closed', () => {
      set({ room: null, gameState: null, screen: 'home', toast: 'Room ditutup.' });
    });

    set({ socket: sock });
    return sock;
  },

  createPrivateRoom: async () => {
    const s = get();
    const sock = s.ensureSocket();
    sock.emit(
      'room:create',
      {
        playerId: s.profile.playerId,
        name: s.profile.playerName,
        token: s.profile.token,
        mode: s.offlineMode,
        houseRules: s.offlineHouseRules,
      },
      (resp: { ok: boolean; room?: RoomState; error?: string }) => {
        if (resp?.ok && resp.room) set({ room: resp.room, toast: `Room ${resp.room.code} dibuat!` });
        else set({ toast: resp?.error ?? 'Gagal membuat room. Pastikan server berjalan.' });
      },
    );
  },

  joinRoomByCode: async (code: string) => {
    const s = get();
    const sock = s.ensureSocket();
    sock.emit(
      'room:join',
      { code: code.trim().toUpperCase(), playerId: s.profile.playerId, name: s.profile.playerName, token: s.profile.token },
      (resp: { ok: boolean; room?: RoomState; error?: string }) => {
        if (resp?.ok && resp.room) set({ room: resp.room, toast: `Berhasil gabung room ${resp.room.code}` });
        else set({ toast: resp?.error ?? 'Gagal gabung room.' });
      },
    );
  },

  startQuickMatch: async (mode: GameMode) => {
    const s = get();
    const sock = s.ensureSocket();
    sock.emit(
      'room:quickmatch',
      { playerId: s.profile.playerId, name: s.profile.playerName, token: s.profile.token, mode },
      (resp: { ok: boolean; room?: RoomState; error?: string }) => {
        if (resp?.ok && resp.room) set({ room: resp.room, toast: `Masuk antrean Quick Match (${mode})` });
        else set({ toast: resp?.error ?? 'Gagal mencari lawan.' });
      },
    );
  },

  updateOnlineConfig: (patch) => {
    const s = get();
    if (!s.socket || !s.room) return;
    s.socket.emit('room:updateConfig', { code: s.room.code, ...patch });
  },

  addOnlineAI: (difficulty = 'pintar') => {
    const s = get();
    if (!s.socket || !s.room) return;
    s.socket.emit('room:addAI', { code: s.room.code, difficulty });
  },

  removeOnlinePlayer: (targetId) => {
    const s = get();
    if (!s.socket || !s.room) return;
    s.socket.emit('room:removePlayer', { code: s.room.code, targetId });
  },

  startOnlineMatch: () => {
    const s = get();
    if (!s.socket || !s.room) return;
    s.socket.emit('room:start', { code: s.room.code });
  },

  leaveOnlineRoom: () => {
    const s = get();
    if (s.socket && s.room) {
      s.socket.emit('room:leave', { code: s.room.code });
    }
    set({ room: null });
  },

  sendChat: (text, isEmote = false) => {
    const s = get();
    if (!s.socket || !s.room || !text.trim()) return;
    s.socket.emit('chat:send', { code: s.room.code, text, isEmote });
  },

  dispatchAction: (action) => {
    const s = get();
    if (!s.gameState) return false;

    if (s.playType === 'online' && s.socket && s.room) {
      s.socket.emit('game:action', { code: s.room.code, action });
      return true;
    }

    const res = applyAction(s.gameState, action);
    if (res.error) {
      set({ toast: res.error });
      return false;
    }

    const legs = extractMoveLegs(res.events);
    const moved = Object.keys(legs).length > 0;
    const isFastAI =
      s.playType === 'solo' && s.aiSpeed === 2 && Boolean(res.state.players[res.state.currentPlayerIndex]?.isAI);
    const rollMs = isFastAI ? 460 : 760;
    const revealMs = isFastAI ? 720 : 1550;
    const diceInfo = extractDiceRevealInfo(res.events, res.state, moved, revealMs);
    const rolled = diceInfo !== null;
    const deferCash = rolled || moved || s.rolling || s.diceReveal || s.isAnimatingMove;

    triggerEventSfx(res.events, deferCash);
    const freshPopups: CashPopup[] = [];
    for (const ev of res.events) {
      if (ev.type === 'CASH_CHANGED' && ev.delta !== 0) {
        const pl = res.state.players.find((p) => p.id === ev.playerId);
        freshPopups.push({ id: popupSeq++, playerName: pl?.name ?? 'Pemain', delta: ev.delta, reason: ev.reason });
      }
    }
    if (freshPopups.length > 0) {
      if (deferCash) {
        set((st) => ({ queuedCashPopups: [...st.queuedCashPopups, ...freshPopups].slice(-4) }));
      } else {
        set((st) => ({ cashPopups: [...st.cashPopups, ...freshPopups].slice(-4) }));
        const ids = new Set(freshPopups.map((f) => f.id));
        setTimeout(() => {
          set((st) => ({ cashPopups: st.cashPopups.filter((c) => !ids.has(c.id)) }));
        }, 2300);
      }
    }

    if (moved) {
      const animId = ++moveAnimSeq;
      setTimeout(() => {
        if (moveAnimSeq === animId && get().isAnimatingMove) {
          set({ isAnimatingMove: false });
          get().flushQueuedCashPopups();
        }
      }, 15000);
    }
    if (rolled && diceInfo) {
      const seq = ++rollSeq;
      setTimeout(() => {
        if (rollSeq !== seq) return;
        sfx.playDiceLand();
        if (diceInfo.isDouble) {
          sfx.playDoubleDice();
          addCameraTrauma(0.35);
        }
        set({ rolling: false, diceReveal: true });
      }, rollMs);
      setTimeout(() => {
        if (rollSeq !== seq) return;
        set({ diceReveal: false });
        if (!get().isAnimatingMove) {
          get().flushQueuedCashPopups();
        }
      }, rollMs + revealMs);
    }

    let nextTurnBanner: TurnBannerInfo | null = null;
    if (res.events.some((e) => e.type === 'TURN_CHANGED') && res.state.phase !== 'GAME_OVER') {
      const nextPl = res.state.players[res.state.currentPlayerIndex];
      if (nextPl && s.playType !== 'pass_and_play') {
        const tbSeq = ++turnBannerSeq;
        nextTurnBanner = {
          playerName: nextPl.name,
          playerColor: nextPl.color,
          isMyTurn: nextPl.id === s.profile.playerId && !nextPl.isAI,
        };
        setTimeout(() => {
          if (turnBannerSeq === tbSeq) set({ turnBanner: null });
        }, 1600);
      }
    }

    persistMatch(s.playType === 'solo' ? 'solo' : 'pass_and_play', res.state);

    const banner = findNewMonopoly(s.gameState, res.state);
    if (banner) {
      const seq = ++monopolySeq;
      sfx.playBuild();
      setTimeout(() => {
        if (monopolySeq === seq) set({ monopolyBanner: null });
      }, 3600);
    }

    let handoff: string | null = null;
    if (
      s.playType === 'pass_and_play' &&
      res.events.some((e) => e.type === 'TURN_CHANGED') &&
      res.state.phase !== 'GAME_OVER'
    ) {
      handoff = res.state.players[res.state.currentPlayerIndex]?.name ?? null;
    }

    const closeModals = action.type === 'ROLL_DICE' || action.type === 'END_TURN';

    set((st) => ({
      gameState: res.state,
      toast: null,
      passAndPlayHandoff: handoff,
      rolling: rolled ? true : st.rolling,
      diceReveal: rolled ? false : st.diceReveal,
      lastDiceInfo: diceInfo ?? st.lastDiceInfo,
      isAnimatingMove: moved ? true : st.isAnimatingMove,
      pendingMoveLegs: moved ? { ...st.pendingMoveLegs, ...legs } : st.pendingMoveLegs,
      monopolyBanner: banner ?? st.monopolyBanner,
      turnBanner: nextTurnBanner ?? st.turnBanner,
      showManageModal: closeModals ? false : st.showManageModal,
      showTradeModal: closeModals ? false : st.showTradeModal,
    }));
    return true;
  },

  stepLocalAI: () => {
    const s = get();
    if (s.playType !== 'solo' || !s.gameState || s.gameState.phase === 'GAME_OVER') return;
    if (s.rolling || s.diceReveal || s.isAnimatingMove) return;

    for (const p of s.gameState.players) {
      if (!p.isAI || p.bankrupt) continue;
      const action = decideAIAction(s.gameState, p.id);
      if (action) {
        s.dispatchAction(action);
        return;
      }
    }
  },
}));
