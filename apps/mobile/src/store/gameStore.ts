import { create } from 'zustand';
import { io, type Socket } from 'socket.io-client';
import {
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
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<Profile>;
      const validToken = TOKEN_DEFS.some((t) => t.id === parsed?.token);
      if (
        parsed &&
        typeof parsed.playerId === 'string' &&
        parsed.playerId.trim().length > 0 &&
        typeof parsed.playerName === 'string' &&
        validToken
      ) {
        return {
          playerId: parsed.playerId,
          playerName: parsed.playerName,
          token: parsed.token as TokenId,
        };
      }
    }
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
    if (
      parsed &&
      (parsed.playType === 'solo' || parsed.playType === 'pass_and_play') &&
      parsed.gameState &&
      Array.isArray(parsed.gameState.players) &&
      parsed.gameState.players.length >= 2 &&
      typeof parsed.gameState.currentPlayerIndex === 'number' &&
      parsed.gameState.players[parsed.gameState.currentPlayerIndex] &&
      parsed.gameState.properties &&
      parsed.gameState.phase !== 'GAME_OVER'
    ) {
      return parsed;
    }
  } catch {
    // ignore corrupted storage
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

function triggerEventSfx(events: GameEvent[]) {
  for (const ev of events) {
    if (ev.type === 'DICE_ROLLED') {
      sfx.playDiceRoll();
    } else if (ev.type === 'CASH_CHANGED') {
      if (ev.delta > 0) sfx.playCash();
      else if (ev.delta < 0) sfx.playPay();
    } else if (ev.type === 'HOUSE_BUILT') {
      sfx.playBuild();
    } else if (ev.type === 'AUCTION_STARTED' || ev.type === 'AUCTION_ENDED') {
      sfx.playAuctionGavel();
    } else if (ev.type === 'SENT_TO_JAIL') {
      sfx.playJail();
    } else if (ev.type === 'CARD_DRAWN') {
      sfx.playCard();
    } else if (ev.type === 'GAME_OVER') {
      sfx.playWin();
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
  freedByFine?: boolean;
  stayedInJail: boolean;
}

let popupSeq = 1;
let moveAnimSeq = 1;
let monopolySeq = 1;
let rollSeq = 1;
let queuedOnlineEvents: GameEvent[] = [];

function resetTransientMatchState() {
  rollSeq++;
  moveAnimSeq++;
  monopolySeq++;
  queuedOnlineEvents = [];
  return {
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
    monopolyBanner: null,
    cashPopups: [] as CashPopup[],
  };
}

function extractDiceRevealInfo(
  events: GameEvent[],
  state: GameState | null,
  hasMoved: boolean,
): DiceRevealInfo | null {
  const rollEv = events.find((e): e is Extract<GameEvent, { type: 'DICE_ROLLED' }> => e.type === 'DICE_ROLLED');
  if (!rollEv) return null;
  const pl = state?.players.find((p) => p.id === rollEv.playerId);
  const movedEvent = events.some((e) => e.type === 'PLAYER_MOVED' && e.playerId === rollEv.playerId);
  // Only flag 3x-doubles jail on the dice reveal card; landing on Tile 30 or a Jail card is shown after hopping
  const sentToJail =
    rollEv.isDouble &&
    !movedEvent &&
    events.some((e) => e.type === 'SENT_TO_JAIL' && e.playerId === rollEv.playerId);
  const leftJailEv = events.find(
    (e): e is Extract<GameEvent, { type: 'LEFT_JAIL' }> => e.type === 'LEFT_JAIL' && e.playerId === rollEv.playerId,
  );
  const freedFromJail = Boolean(leftJailEv);
  const freedByFine = leftJailEv?.method === 'fine';
  const stayedInJail = Boolean(pl?.inJail && !hasMoved && !sentToJail && !freedFromJail);
  return {
    dice: rollEv.dice,
    playerName: pl?.name ?? 'Pemain',
    playerColor: pl?.color ?? '#F59E0B',
    isDouble: rollEv.isDouble,
    sentToJail,
    freedFromJail,
    freedByFine,
    stayedInJail,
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
    } else if (ev.type === 'LEFT_JAIL' && (ev.method === 'fine' || ev.method === 'card')) {
      // Lock animation while token hops out of the jail cell to Just Visiting
      const hasMove = events.some((e) => e.type === 'PLAYER_MOVED' && e.playerId === ev.playerId);
      if (!hasMove) {
        legs[ev.playerId] = [{ to: 10 }];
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
  sessionToken: string | null;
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
  muted: boolean;
  bgmOn: boolean;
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
  setAnimatingMove: (v: boolean) => void;
  consumeMoveLegs: (playerId: string) => MoveLeg[] | undefined;
  toggleMute: () => void;
  toggleBgm: () => void;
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

function resolveDefaultServerUrl(): string {
  const configured = import.meta.env.VITE_SERVER_URL?.trim();
  if (configured) return configured;

  if (typeof window !== 'undefined') {
    const isCapacitor = 'Capacitor' in window;
    const { protocol, hostname, port, origin } = window.location;
    if (!isCapacitor && (protocol === 'http:' || protocol === 'https:')) {
      // Local Vite dev server (:5173) -> connect to local/LAN Express server on :3001
      if (port === '5173') {
        return `${protocol}//${hostname}:3001`;
      }
      // Single-service hosted deployment (e.g. Render / Railway) -> same origin
      return origin;
    }
  }

  return 'http://localhost:3001';
}

const DEFAULT_SERVER_URL = resolveDefaultServerUrl();

export const useGameStore = create<GameStore>((set, get) => ({
  screen: 'home',
  playType: 'solo',
  profile: loadProfile(),
  serverUrl: DEFAULT_SERVER_URL,
  socket: null,
  sessionToken: null,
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
  muted: false,
  bgmOn: false,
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

  setServerUrl: (url) => {
    const trimmed = url.trim();
    const prev = get();
    if (prev.serverUrl === trimmed) return;
    if (prev.socket) {
      prev.socket.removeAllListeners();
      prev.socket.disconnect();
    }
    set({ serverUrl: trimmed, socket: null, connected: false, room: null, sessionToken: null });
  },
  setCameraMode: (cameraMode) => set({ cameraMode }),
  cycleTimeOfDay: () =>
    set((s) => ({
      timeOfDay: s.timeOfDay === 'day' ? 'sunset' : s.timeOfDay === 'sunset' ? 'night' : 'day',
    })),
  clearMonopolyBanner: () => set({ monopolyBanner: null }),
  setAnimatingMove: (isAnimatingMove) => set({ isAnimatingMove }),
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

  toggleMute: () =>
    set((s) => {
      const muted = !s.muted;
      sfx.setMuted(muted);
      return { muted, bgmOn: muted ? false : s.bgmOn };
    }),

  toggleBgm: () =>
    set(() => {
      const bgmOn = sfx.toggleBgm();
      return { bgmOn, muted: sfx.isMuted() };
    }),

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
    set({
      screen: 'home',
      gameState: null,
      room: null,
      sessionToken: null,
      savedMatch: loadSavedMatch(),
      ...resetTransientMatchState(),
    });
  },

  resumeSavedMatch: () => {
    const saved = loadSavedMatch();
    if (!saved) return;
    const gs = saved.gameState;
    const aiPlayers = gs.players.filter((p) => p.isAI);
    set((s) => ({
      screen: 'game',
      playType: saved.playType,
      gameState: gs,
      savedMatch: saved,
      offlineMode: gs.mode,
      offlineHouseRules: { ...gs.houseRules },
      offlineAICount: saved.playType === 'solo' && aiPlayers.length > 0 ? aiPlayers.length : s.offlineAICount,
      offlineAIDifficulty:
        saved.playType === 'solo' && aiPlayers[0]?.aiDifficulty ? aiPlayers[0].aiDifficulty : s.offlineAIDifficulty,
      passPlayers:
        saved.playType === 'pass_and_play'
          ? gs.players.map((p) => ({ name: p.name, token: p.token }))
          : s.passPlayers,
      ...resetTransientMatchState(),
    }));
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
    set({
      screen: 'game',
      gameState,
      savedMatch: loadSavedMatch(),
      toast: null,
      ...resetTransientMatchState(),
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
        sock.emit('room:reconnect', {
          code: currentRoom.code,
          playerId: get().profile.playerId,
          sessionToken: get().sessionToken ?? undefined,
        });
      }
    });
    sock.on('connect_error', () => {
      set({
        connected: false,
        toast: `Tidak dapat terhubung ke server (${get().serverUrl}). Periksa URL server atau jaringan.`,
      });
    });
    sock.on('disconnect', () => set({ connected: false }));
    sock.on('room:kicked', () => {
      set({
        room: null,
        sessionToken: null,
        gameState: null,
        screen: 'lobby',
        toast: 'Kamu dikeluarkan dari room oleh Host.',
        ...resetTransientMatchState(),
      });
    });
    sock.on('room:updated', (room: RoomState) => {
      const myId = get().profile.playerId;
      const stillInRoom = room.players.some((p) => p.id === myId);
      if (!stillInRoom) {
        set({
          room: null,
          sessionToken: null,
          gameState: null,
          screen: 'lobby',
          toast: 'Kamu tidak lagi berada di dalam room.',
          ...resetTransientMatchState(),
        });
        return;
      }
      set((s) => ({
        room,
        gameState: room.status === 'playing' ? (s.gameState ?? room.gameState) : (room.gameState ?? s.gameState),
        screen: room.status === 'playing' || room.status === 'finished' ? 'game' : s.screen,
      }));
    });
    sock.on('game:events', (events: GameEvent[]) => {
      // Buffer events until the paired `game:state` packet arrives right after so
      // `gameState` (new player.position/slot) and `pendingMoveLegs` commit atomically
      // in one React render — preventing Tokens3D from animating against stale positions.
      if (Array.isArray(events) && events.length > 0) {
        queuedOnlineEvents.push(...events);
      }
    });
    sock.on('game:state', (gameState: GameState) => {
      const prev = get().gameState;
      const events = queuedOnlineEvents.splice(0);

      if (events.length > 0) {
        triggerEventSfx(events);
        const fresh: CashPopup[] = [];
        for (const ev of events) {
          if (ev.type === 'CASH_CHANGED' && ev.delta !== 0) {
            const p = gameState.players.find((pl) => pl.id === ev.playerId);
            fresh.push({ id: popupSeq++, playerName: p?.name ?? 'Pemain', delta: ev.delta, reason: ev.reason });
          }
        }
        if (fresh.length > 0) {
          set((st) => ({ cashPopups: [...st.cashPopups, ...fresh].slice(-4) }));
          const ids = new Set(fresh.map((f) => f.id));
          setTimeout(() => {
            set((st) => ({ cashPopups: st.cashPopups.filter((c) => !ids.has(c.id)) }));
          }, 2300);
        }
      }

      const legs = events.length > 0 ? extractMoveLegs(events) : {};
      const hasLegs = Object.keys(legs).length > 0;
      const diceInfo = events.length > 0 ? extractDiceRevealInfo(events, gameState, hasLegs) : null;
      const rolled = diceInfo !== null;

      if (hasLegs) {
        const animId = ++moveAnimSeq;
        setTimeout(() => {
          if (moveAnimSeq === animId && get().isAnimatingMove) set({ isAnimatingMove: false });
        }, 15000);
      }
      if (rolled && diceInfo) {
        const seq = ++rollSeq;
        setTimeout(() => {
          if (rollSeq !== seq) return;
          sfx.playDiceLand();
          if (diceInfo.isDouble) sfx.playDoubleDice();
          set({ rolling: false, diceReveal: true });
        }, 760);
        setTimeout(() => {
          if (rollSeq !== seq) return;
          set({ diceReveal: false });
        }, 760 + 1150);
      }

      const banner = findNewMonopoly(prev, gameState);
      if (banner) {
        const seq = ++monopolySeq;
        sfx.playBuild();
        setTimeout(() => {
          if (monopolySeq === seq) set({ monopolyBanner: null });
        }, 3600);
      }

      const turnOrPhaseChanged =
        prev !== null &&
        (prev.currentPlayerIndex !== gameState.currentPlayerIndex ||
          (gameState.phase !== 'WAITING_ROLL' && gameState.phase !== 'TURN_END'));

      set((st) => {
        let mergedLegs = st.pendingMoveLegs;
        if (hasLegs) {
          mergedLegs = { ...st.pendingMoveLegs };
          for (const [pid, list] of Object.entries(legs)) {
            mergedLegs[pid] = mergedLegs[pid] ? [...mergedLegs[pid], ...list] : list;
          }
        }
        return {
          gameState,
          screen: 'game',
          isAnimatingMove: hasLegs ? true : st.isAnimatingMove,
          pendingMoveLegs: mergedLegs,
          rolling: rolled ? true : st.rolling,
          diceReveal: rolled ? false : st.diceReveal,
          lastDiceInfo: diceInfo ?? st.lastDiceInfo,
          monopolyBanner: banner ?? st.monopolyBanner,
          showManageModal: turnOrPhaseChanged ? false : st.showManageModal,
          showTradeModal: turnOrPhaseChanged ? false : st.showTradeModal,
        };
      });
    });
    sock.on('game:error', (err: string) => set({ toast: err }));
    sock.on('chat:message', (msg: ChatMessage) => {
      set((s) => ({
        chatMessages: [...s.chatMessages.slice(-49), msg],
        unreadChat: s.showChatDrawer ? 0 : s.unreadChat + 1,
      }));
    });
    sock.on('room:closed', () => {
      set({
        room: null,
        sessionToken: null,
        gameState: null,
        screen: 'home',
        toast: 'Room ditutup.',
        ...resetTransientMatchState(),
      });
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
      (resp: { ok: boolean; room?: RoomState; sessionToken?: string; error?: string }) => {
        if (resp?.ok && resp.room) {
          set({
            room: resp.room,
            sessionToken: resp.sessionToken ?? null,
            toast: `Room ${resp.room.code} dibuat!`,
          });
        } else {
          set({ toast: resp?.error ?? 'Gagal membuat room. Pastikan server berjalan.' });
        }
      },
    );
  },

  joinRoomByCode: async (code: string) => {
    const s = get();
    const sock = s.ensureSocket();
    sock.emit(
      'room:join',
      {
        code: code.trim().toUpperCase(),
        playerId: s.profile.playerId,
        name: s.profile.playerName,
        token: s.profile.token,
        sessionToken: s.sessionToken ?? undefined,
      },
      (resp: { ok: boolean; room?: RoomState; sessionToken?: string; error?: string }) => {
        if (resp?.ok && resp.room) {
          set({
            room: resp.room,
            sessionToken: resp.sessionToken ?? s.sessionToken,
            toast: `Berhasil gabung room ${resp.room.code}`,
          });
        } else {
          set({ toast: resp?.error ?? 'Gagal gabung room.' });
        }
      },
    );
  },

  startQuickMatch: async (mode: GameMode) => {
    const s = get();
    const sock = s.ensureSocket();
    sock.emit(
      'room:quickmatch',
      { playerId: s.profile.playerId, name: s.profile.playerName, token: s.profile.token, mode },
      (resp: { ok: boolean; room?: RoomState; sessionToken?: string; error?: string }) => {
        if (resp?.ok && resp.room) {
          set({
            room: resp.room,
            sessionToken: resp.sessionToken ?? null,
            toast: `Masuk antrean Quick Match (${mode})`,
          });
        } else {
          set({ toast: resp?.error ?? 'Gagal mencari lawan.' });
        }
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
    set({ room: null, sessionToken: null });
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

    triggerEventSfx(res.events);
    const freshPopups: CashPopup[] = [];
    for (const ev of res.events) {
      if (ev.type === 'CASH_CHANGED' && ev.delta !== 0) {
        const pl = res.state.players.find((p) => p.id === ev.playerId);
        freshPopups.push({ id: popupSeq++, playerName: pl?.name ?? 'Pemain', delta: ev.delta, reason: ev.reason });
      }
    }
    if (freshPopups.length > 0) {
      set((st) => ({ cashPopups: [...st.cashPopups, ...freshPopups].slice(-4) }));
      const ids = new Set(freshPopups.map((f) => f.id));
      setTimeout(() => {
        set((st) => ({ cashPopups: st.cashPopups.filter((c) => !ids.has(c.id)) }));
      }, 2300);
    }

    const legs = extractMoveLegs(res.events);
    const moved = Object.keys(legs).length > 0;
    const diceInfo = extractDiceRevealInfo(res.events, res.state, moved);
    const rolled = diceInfo !== null;
    if (moved) {
      const animId = ++moveAnimSeq;
      setTimeout(() => {
        if (moveAnimSeq === animId && get().isAnimatingMove) set({ isAnimatingMove: false });
      }, 15000);
    }
    if (rolled && diceInfo) {
      const seq = ++rollSeq;
      const isFastAI =
        s.playType === 'solo' && s.aiSpeed === 2 && Boolean(res.state.players[res.state.currentPlayerIndex]?.isAI);
      const rollMs = isFastAI ? 460 : 760;
      const revealMs = isFastAI ? 620 : 1180;
      setTimeout(() => {
        if (rollSeq !== seq) return;
        sfx.playDiceLand();
        if (diceInfo.isDouble) sfx.playDoubleDice();
        set({ rolling: false, diceReveal: true });
      }, rollMs);
      setTimeout(() => {
        if (rollSeq !== seq) return;
        set({ diceReveal: false });
      }, rollMs + revealMs);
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
    const clearInspected = action.type === 'BUY_PROPERTY' || action.type === 'DECLINE_PROPERTY';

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
      inspectedTile: clearInspected ? null : st.inspectedTile,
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
