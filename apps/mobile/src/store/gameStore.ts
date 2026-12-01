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
  type AtomicGameUpdate,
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
const TAB_PLAYER_ID_KEY = 'monopoli_nusantara_tab_player_id_v1';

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

function getOrCreateTabPlayerId(): string {
  try {
    const existing = sessionStorage.getItem(TAB_PLAYER_ID_KEY);
    if (existing && existing.trim().length > 0) {
      return existing;
    }
  } catch {
    // ignore storage errors
  }
  const freshId = `u_${Math.random().toString(36).slice(2, 10)}`;
  try {
    sessionStorage.setItem(TAB_PLAYER_ID_KEY, freshId);
  } catch {
    // ignore storage errors
  }
  return freshId;
}

function loadProfile(): Profile {
  const tabPlayerId = getOrCreateTabPlayerId();
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<Profile>;
      const validToken = TOKEN_DEFS.some((t) => t.id === parsed?.token);
      if (parsed && typeof parsed.playerName === 'string' && validToken) {
        return {
          playerId: tabPlayerId,
          playerName: parsed.playerName,
          token: parsed.token as TokenId,
        };
      }
    }
  } catch {
    // ignore storage errors
  }
  const fresh: Profile = {
    playerId: tabPlayerId,
    playerName: 'Pemain Nusantara',
    token: 'bajaj',
  };
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify({ playerName: fresh.playerName, token: fresh.token }));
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
  playerId: string;
  playerName: string;
  delta: number;
  reason: string;
}

export interface RentNotice {
  id: number;
  kind: 'paid' | 'debt' | 'waived';
  fromPlayerId: string;
  fromPlayerName: string;
  toPlayerId: string;
  toPlayerName: string;
  tileIndex: number;
  tileName: string;
  amount: number;
  detail?: string;
  waivedReason?: 'mortgaged' | 'owner_in_jail';
}

export interface MoveLeg {
  to: number;
  backward?: boolean;
  teleport?: boolean;
}

export interface PendingMoveBatch {
  seq: number;
  legs: MoveLeg[];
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
let rentNoticeSeq = 1;
let moveBatchSeq = 1;
let moveAnimSeq = 1;
let monopolySeq = 1;
let rollSeq = 1;
let rentDismissSeq = 1;
let lastAppliedOnlineSeq = 0;
let queuedOnlineEvents: GameEvent[] = [];

function resetTransientMatchState() {
  rollSeq++;
  moveAnimSeq++;
  monopolySeq++;
  rentDismissSeq++;
  lastAppliedOnlineSeq = 0;
  queuedOnlineEvents = [];
  return {
    inspectedTile: null,
    highlightedOwnerId: null,
    showManageModal: false,
    showTradeModal: false,
    showChatDrawer: false,
    passAndPlayHandoff: null,
    pendingRollActionId: null,
    isAnimatingMove: false,
    rolling: false,
    diceReveal: false,
    lastDiceInfo: null,
    pendingMoveLegs: {} as Record<string, PendingMoveBatch>,
    monopolyBanner: null,
    infoToast: null,
    cashPopups: [] as CashPopup[],
    queuedCashPopups: [] as CashPopup[],
    activeRentNotice: null as RentNotice | null,
    queuedRentNotices: [] as RentNotice[],
  };
}

function extractRentNotices(events: GameEvent[], state: GameState): RentNotice[] {
  const notices: RentNotice[] = [];
  for (const ev of events) {
    if (ev.type === 'RENT_PAID') {
      const from = state.players.find((p) => p.id === ev.fromPlayerId);
      const to = state.players.find((p) => p.id === ev.toPlayerId);
      const tile = BOARD_TILES[ev.tileIndex];
      notices.push({
        id: rentNoticeSeq++,
        kind: 'paid',
        fromPlayerId: ev.fromPlayerId,
        fromPlayerName: from?.name ?? 'Pemain',
        toPlayerId: ev.toPlayerId,
        toPlayerName: to?.name ?? 'Pemain',
        tileIndex: ev.tileIndex,
        tileName: tile?.name ?? `Petak #${ev.tileIndex}`,
        amount: ev.amount,
        detail: ev.detail,
      });
    } else if (ev.type === 'DEBT_STARTED' && ev.debt.rentTileIndex !== undefined && ev.debt.creditorId) {
      const from = state.players.find((p) => p.id === ev.debt.debtorId);
      const to = state.players.find((p) => p.id === ev.debt.creditorId);
      const tile = BOARD_TILES[ev.debt.rentTileIndex];
      notices.push({
        id: rentNoticeSeq++,
        kind: 'debt',
        fromPlayerId: ev.debt.debtorId,
        fromPlayerName: from?.name ?? 'Pemain',
        toPlayerId: ev.debt.creditorId,
        toPlayerName: to?.name ?? 'Pemain',
        tileIndex: ev.debt.rentTileIndex,
        tileName: tile?.name ?? `Petak #${ev.debt.rentTileIndex}`,
        amount: ev.debt.amount,
        detail: ev.debt.rentDetail,
      });
    } else if (ev.type === 'RENT_WAIVED') {
      const from = state.players.find((p) => p.id === ev.playerId);
      const to = state.players.find((p) => p.id === ev.ownerId);
      const tile = BOARD_TILES[ev.tileIndex];
      notices.push({
        id: rentNoticeSeq++,
        kind: 'waived',
        fromPlayerId: ev.playerId,
        fromPlayerName: from?.name ?? 'Pemain',
        toPlayerId: ev.ownerId,
        toPlayerName: to?.name ?? 'Pemain',
        tileIndex: ev.tileIndex,
        tileName: tile?.name ?? `Petak #${ev.tileIndex}`,
        amount: 0,
        waivedReason: ev.reason,
      });
    }
  }
  return notices;
}

function extractCashPopups(events: GameEvent[], state: GameState): CashPopup[] {
  const fresh: CashPopup[] = [];
  for (const ev of events) {
    if (ev.type === 'CASH_CHANGED' && ev.delta !== 0) {
      const p = state.players.find((pl) => pl.id === ev.playerId);
      fresh.push({
        id: popupSeq++,
        playerId: ev.playerId,
        playerName: p?.name ?? 'Pemain',
        delta: ev.delta,
        reason: ev.reason,
      });
    }
  }
  return fresh;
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
  cameraFocusTrigger: number;
  timeOfDay: TimeOfDay;
  pendingRollActionId: string | null;
  rolling: boolean;
  diceReveal: boolean;
  lastDiceInfo: DiceRevealInfo | null;
  isAnimatingMove: boolean;
  pendingMoveLegs: Record<string, PendingMoveBatch>;
  monopolyBanner: MonopolyBanner | null;
  muted: boolean;
  bgmOn: boolean;
  toast: string | null;
  infoToast: string | null;
  inspectedTile: number | null;
  highlightedOwnerId: string | null;
  showManageModal: boolean;
  showTradeModal: boolean;
  showChatDrawer: boolean;
  passAndPlayHandoff: string | null;
  chatMessages: ChatMessage[];
  unreadChat: number;
  aiSpeed: 1 | 2;
  cashPopups: CashPopup[];
  queuedCashPopups: CashPopup[];
  activeRentNotice: RentNotice | null;
  queuedRentNotices: RentNotice[];

  // Setup config for offline lobby
  offlineMode: GameMode;
  offlineHouseRules: HouseRules;
  offlineAICount: number;
  offlineAIDifficulty: AIDifficulty;
  passPlayers: Array<{ name: string; token: TokenId }>;

  setProfile: (patch: Partial<Profile>) => void;
  setServerUrl: (url: string) => void;
  setCameraMode: (mode: CameraMode) => void;
  triggerCameraFocus: () => void;
  cycleTimeOfDay: () => void;
  clearMonopolyBanner: () => void;
  setAnimatingMove: (v: boolean) => void;
  consumeMoveLegs: (playerId: string) => PendingMoveBatch | undefined;
  flushPostMoveFeedback: () => void;
  dismissRentNotice: () => void;
  toggleMute: () => void;
  toggleBgm: () => void;
  toggleAiSpeed: () => void;
  setToast: (msg: string | null) => void;
  setInfoToast: (msg: string | null) => void;
  setInspectedTile: (idx: number | null) => void;
  setHighlightedOwnerId: (playerId: string | null) => void;
  toggleHighlightedOwner: (playerId: string) => void;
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
  extendOnlineTradeTime: () => void;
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
  cameraFocusTrigger: 0,
  timeOfDay: 'day',
  pendingRollActionId: null,
  rolling: false,
  diceReveal: false,
  lastDiceInfo: null,
  isAnimatingMove: false,
  pendingMoveLegs: {},
  monopolyBanner: null,
  muted: false,
  bgmOn: false,
  toast: null,
  infoToast: null,
  inspectedTile: null,
  highlightedOwnerId: null,
  showManageModal: false,
  showTradeModal: false,
  showChatDrawer: false,
  passAndPlayHandoff: null,
  chatMessages: [],
  unreadChat: 0,
  aiSpeed: 1,
  cashPopups: [],
  queuedCashPopups: [],
  activeRentNotice: null,
  queuedRentNotices: [],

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
  triggerCameraFocus: () => set((s) => ({ cameraFocusTrigger: s.cameraFocusTrigger + 1 })),
  cycleTimeOfDay: () =>
    set((s) => ({
      timeOfDay: s.timeOfDay === 'day' ? 'sunset' : s.timeOfDay === 'sunset' ? 'night' : 'day',
    })),
  clearMonopolyBanner: () => set({ monopolyBanner: null }),
  setAnimatingMove: (isAnimatingMove) => set({ isAnimatingMove }),
  consumeMoveLegs: (playerId) => {
    const batch = get().pendingMoveLegs[playerId];
    if (!batch) return undefined;
    set((s) => {
      const rest = { ...s.pendingMoveLegs };
      delete rest[playerId];
      return { pendingMoveLegs: rest };
    });
    return batch;
  },
  flushPostMoveFeedback: () => {
    const s = get();
    if (s.queuedCashPopups.length > 0) {
      const fresh = s.queuedCashPopups;
      set((st) => ({
        queuedCashPopups: [],
        cashPopups: [...st.cashPopups, ...fresh].slice(-4),
      }));
      const ids = new Set(fresh.map((f) => f.id));
      setTimeout(() => {
        set((st) => ({ cashPopups: st.cashPopups.filter((c) => !ids.has(c.id)) }));
      }, 2800);
    }

    const latest = get();
    if (!latest.activeRentNotice && latest.queuedRentNotices.length > 0) {
      const [nextNotice, ...rest] = latest.queuedRentNotices;
      const mySeq = ++rentDismissSeq;
      set({ activeRentNotice: nextNotice, queuedRentNotices: rest });
      setTimeout(() => {
        if (rentDismissSeq !== mySeq) return;
        get().dismissRentNotice();
      }, 4200);
    }
  },
  dismissRentNotice: () => {
    const s = get();
    if (s.queuedRentNotices.length > 0) {
      const [nextNotice, ...rest] = s.queuedRentNotices;
      const mySeq = ++rentDismissSeq;
      set({ activeRentNotice: nextNotice, queuedRentNotices: rest });
      setTimeout(() => {
        if (rentDismissSeq !== mySeq) return;
        get().dismissRentNotice();
      }, 4200);
    } else {
      rentDismissSeq++;
      set({ activeRentNotice: null });
    }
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
  setInfoToast: (infoToast) => set({ infoToast }),
  setInspectedTile: (inspectedTile) => set({ inspectedTile }),
  setHighlightedOwnerId: (highlightedOwnerId) => set({ highlightedOwnerId }),
  toggleHighlightedOwner: (playerId) =>
    set((s) => ({ highlightedOwnerId: s.highlightedOwnerId === playerId ? null : playerId })),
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
    const savedHuman = saved.playType === 'solo' ? gs.players.find((p) => !p.isAI) : undefined;
    if (savedHuman) {
      try {
        sessionStorage.setItem(TAB_PLAYER_ID_KEY, savedHuman.id);
      } catch {
        // ignore
      }
    }
    set((s) => ({
      screen: 'game',
      playType: saved.playType,
      profile: savedHuman ? { ...s.profile, playerId: savedHuman.id } : s.profile,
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
    sock.on('disconnect', () => set({ connected: false, pendingRollActionId: null }));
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
    sock.on(
      'turn:tradeTimeExtended',
      (payload: { playerId: string; playerName: string; turnDeadline: number | null }) => {
        set((s) => ({
          room: s.room
            ? { ...s.room, tradeTimeExtended: true, turnDeadline: payload.turnDeadline ?? s.room.turnDeadline }
            : s.room,
          infoToast: `+1 menit tambahan waktu trade aktif (${payload.playerName})`,
        }));
      },
    );

    const applyIncomingOnlineUpdate = (
      gameState: GameState,
      events: GameEvent[],
      incomingRoom?: RoomState,
      seq?: number,
    ) => {
      if (typeof seq === 'number' && seq > 0) {
        if (seq <= lastAppliedOnlineSeq) return;
        lastAppliedOnlineSeq = seq;
      }

      const prev = get().gameState;
      const freshPopups = events.length > 0 ? extractCashPopups(events, gameState) : [];
      const freshRentNotices = events.length > 0 ? extractRentNotices(events, gameState) : [];

      if (events.length > 0) {
        triggerEventSfx(events);
      }

      const legs = events.length > 0 ? extractMoveLegs(events) : {};
      const hasLegs = Object.keys(legs).length > 0;
      const diceInfo = events.length > 0 ? extractDiceRevealInfo(events, gameState, hasLegs) : null;
      const rolled = diceInfo !== null;
      const deferFeedback = rolled || hasLegs;

      if (hasLegs) {
        const animId = ++moveAnimSeq;
        setTimeout(() => {
          if (moveAnimSeq === animId && get().isAnimatingMove) set({ isAnimatingMove: false });
        }, 15000);
      }
      if (rolled && diceInfo) {
        const rSeq = ++rollSeq;
        setTimeout(() => {
          if (rollSeq !== rSeq) return;
          sfx.playDiceLand();
          if (diceInfo.isDouble) sfx.playDoubleDice();
          set({ rolling: false, diceReveal: true });
        }, 760);
        setTimeout(() => {
          if (rollSeq !== rSeq) return;
          set({ diceReveal: false });
        }, 760 + 1150);
      }

      const banner = findNewMonopoly(prev, gameState);
      if (banner) {
        const mSeq = ++monopolySeq;
        sfx.playBuild();
        setTimeout(() => {
          if (monopolySeq === mSeq) set({ monopolyBanner: null });
        }, 3600);
      }

      const turnOrPhaseChanged =
        prev !== null &&
        (prev.currentPlayerIndex !== gameState.currentPlayerIndex ||
          (gameState.phase !== 'WAITING_ROLL' && gameState.phase !== 'TURN_END'));

      const batchSeq = hasLegs ? ++moveBatchSeq : 0;

      set((st) => {
        let mergedLegs = st.pendingMoveLegs;
        if (hasLegs) {
          mergedLegs = { ...st.pendingMoveLegs };
          for (const [pid, list] of Object.entries(legs)) {
            const existing = mergedLegs[pid];
            mergedLegs[pid] = {
              seq: batchSeq,
              legs: existing ? [...existing.legs, ...list] : list,
            };
          }
        }
        return {
          room: incomingRoom ?? st.room,
          gameState,
          screen: 'game',
          pendingRollActionId: null,
          isAnimatingMove: hasLegs ? true : st.isAnimatingMove,
          pendingMoveLegs: mergedLegs,
          rolling: rolled ? true : st.rolling,
          diceReveal: rolled ? false : st.diceReveal,
          lastDiceInfo: diceInfo ?? st.lastDiceInfo,
          monopolyBanner: banner ?? st.monopolyBanner,
          queuedCashPopups: freshPopups.length > 0 ? [...st.queuedCashPopups, ...freshPopups] : st.queuedCashPopups,
          queuedRentNotices:
            freshRentNotices.length > 0 ? [...st.queuedRentNotices, ...freshRentNotices] : st.queuedRentNotices,
          showManageModal: turnOrPhaseChanged ? false : st.showManageModal,
          showTradeModal: turnOrPhaseChanged ? false : st.showTradeModal,
        };
      });

      if (!deferFeedback && (freshPopups.length > 0 || freshRentNotices.length > 0)) {
        get().flushPostMoveFeedback();
      }
    };

    sock.on('game:update', (payload: AtomicGameUpdate) => {
      if (!payload || !payload.state) return;
      applyIncomingOnlineUpdate(payload.state, Array.isArray(payload.events) ? payload.events : [], payload.room, payload.seq);
    });
    sock.on('game:events', (events: GameEvent[]) => {
      if (Array.isArray(events) && events.length > 0) {
        queuedOnlineEvents.push(...events);
      }
    });
    sock.on('game:state', (gameState: GameState) => {
      const events = queuedOnlineEvents.splice(0);
      applyIncomingOnlineUpdate(gameState, events);
    });
    sock.on('game:error', (err: string) => set({ toast: err, pendingRollActionId: null }));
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
    lastAppliedOnlineSeq = 0;
    set({ room: null, sessionToken: null, ...resetTransientMatchState() });
  },

  extendOnlineTradeTime: () => {
    const s = get();
    if (s.playType !== 'online' || !s.socket || !s.room || s.room.tradeTimeExtended) return;
    s.socket.emit(
      'turn:extendTradeTime',
      { code: s.room.code },
      (resp?: { ok?: boolean; extended?: boolean; room?: RoomState }) => {
        if (resp?.ok && resp.room) {
          set({ room: resp.room });
        }
      },
    );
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
      if (action.type === 'ROLL_DICE') {
        if (s.rolling || s.diceReveal || s.isAnimatingMove || s.pendingRollActionId) {
          return false;
        }
        const actionId =
          action.actionId ??
          (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? crypto.randomUUID()
            : `roll_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`);
        set({ pendingRollActionId: actionId });
        const payloadAction: GameAction = { ...action, actionId };
        s.socket.emit(
          'game:action',
          { code: s.room.code, action: payloadAction },
          (resp?: { ok?: boolean; deduplicated?: boolean; error?: string }) => {
            if (!resp?.ok || resp?.deduplicated) {
              if (get().pendingRollActionId === actionId) {
                set({ pendingRollActionId: null });
              }
            }
          },
        );
        // Fail-safe unlock if network drops ack without emitting disconnect
        setTimeout(() => {
          if (get().pendingRollActionId === actionId) {
            set({
              pendingRollActionId: null,
              toast: 'Koneksi melambat saat melempar dadu. Silakan coba lagi.',
            });
          }
        }, 6000);
        return true;
      }

      s.socket.emit('game:action', { code: s.room.code, action });
      return true;
    }

    if (action.type === 'ROLL_DICE' && (s.rolling || s.diceReveal || s.isAnimatingMove)) {
      return false;
    }

    const res = applyAction(s.gameState, action);
    if (res.error) {
      set({ toast: res.error });
      return false;
    }

    triggerEventSfx(res.events);
    const freshPopups = extractCashPopups(res.events, res.state);
    const freshRentNotices = extractRentNotices(res.events, res.state);

    const legs = extractMoveLegs(res.events);
    const moved = Object.keys(legs).length > 0;
    const diceInfo = extractDiceRevealInfo(res.events, res.state, moved);
    const rolled = diceInfo !== null;
    const deferFeedback = rolled || moved;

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
    const batchSeq = moved ? ++moveBatchSeq : 0;

    set((st) => {
      let mergedLegs = st.pendingMoveLegs;
      if (moved) {
        mergedLegs = { ...st.pendingMoveLegs };
        for (const [pid, list] of Object.entries(legs)) {
          const existing = mergedLegs[pid];
          mergedLegs[pid] = {
            seq: batchSeq,
            legs: existing ? [...existing.legs, ...list] : list,
          };
        }
      }
      return {
        gameState: res.state,
        toast: null,
        passAndPlayHandoff: handoff,
        rolling: rolled ? true : st.rolling,
        diceReveal: rolled ? false : st.diceReveal,
        lastDiceInfo: diceInfo ?? st.lastDiceInfo,
        isAnimatingMove: moved ? true : st.isAnimatingMove,
        pendingMoveLegs: mergedLegs,
        monopolyBanner: banner ?? st.monopolyBanner,
        queuedCashPopups: freshPopups.length > 0 ? [...st.queuedCashPopups, ...freshPopups] : st.queuedCashPopups,
        queuedRentNotices:
          freshRentNotices.length > 0 ? [...st.queuedRentNotices, ...freshRentNotices] : st.queuedRentNotices,
        inspectedTile: clearInspected ? null : st.inspectedTile,
        showManageModal: closeModals ? false : st.showManageModal,
        showTradeModal: closeModals ? false : st.showTradeModal,
      };
    });

    if (!deferFeedback && (freshPopups.length > 0 || freshRentNotices.length > 0)) {
      get().flushPostMoveFeedback();
    }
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
