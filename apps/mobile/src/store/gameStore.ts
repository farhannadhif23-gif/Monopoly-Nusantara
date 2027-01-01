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
  formatRupiah,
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
  type PlayerPresenceEvent,
  type RoomState,
  type TokenId,
} from '@monopoli/shared';
import { sfx, type JukeboxSelection } from '../audio/sfx';
import type { CameraMode } from '../scene/CameraRig';
import { addCameraTrauma, triggerBuildBurst, triggerCoinBurst, triggerConfetti3D } from '../scene/sceneEffects';

const SAVE_KEY = 'monopoli_nusantara_save_v1';
const PROFILE_KEY = 'monopoli_nusantara_profile_v1';
const TAB_PLAYER_ID_KEY = 'monopoli_nusantara_tab_player_id_v1';
const ONLINE_SESSION_KEY = 'monopoli_nusantara_online_session_v1';
const GRAPHICS_KEY = 'monopoli_nusantara_gfx_v1';

export type GraphicsQuality = 'high' | 'eco';

export interface ActiveMiniEvent {
  id: number;
  kind: 'rebutan_thr' | 'panjat_pinang';
  reward: number;
}

function loadGraphicsQuality(): GraphicsQuality {
  try {
    const raw = localStorage.getItem(GRAPHICS_KEY);
    if (raw === 'eco' || raw === 'high') return raw;
  } catch {
    // ignore
  }
  return 'high';
}

interface SavedOnlineSession {
  code: string;
  sessionToken: string;
  savedAt: number;
}

function saveOnlineSession(code: string, sessionToken: string | null) {
  if (!code || !sessionToken) return;
  try {
    sessionStorage.setItem(
      ONLINE_SESSION_KEY,
      JSON.stringify({ code: code.toUpperCase(), sessionToken, savedAt: Date.now() } satisfies SavedOnlineSession),
    );
  } catch {
    // ignore storage errors
  }
}

function loadOnlineSession(): SavedOnlineSession | null {
  try {
    const raw = sessionStorage.getItem(ONLINE_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedOnlineSession>;
    if (typeof parsed.code === 'string' && parsed.code.trim() && typeof parsed.sessionToken === 'string' && parsed.sessionToken.trim()) {
      return {
        code: parsed.code.trim().toUpperCase(),
        sessionToken: parsed.sessionToken,
        savedAt: typeof parsed.savedAt === 'number' ? parsed.savedAt : Date.now(),
      };
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function clearOnlineSession() {
  try {
    sessionStorage.removeItem(ONLINE_SESSION_KEY);
  } catch {
    // ignore storage errors
  }
}

interface SavedMatch {
  playType: 'solo' | 'party_local';
  gameState: GameState;
  savedAt: number;
  lastMiniEventRound?: number;
}

export interface PartySlotConfig {
  id: string;
  name: string;
  token: TokenId;
  isAI: boolean;
  aiDifficulty: AIDifficulty;
}

function createDefaultPartySlots(profile: Profile): PartySlotConfig[] {
  const otherTokens = TOKEN_DEFS.map((t) => t.id).filter((id) => id !== profile.token);
  return [
    {
      id: profile.playerId,
      name: profile.playerName.trim() || 'Pemain 1',
      token: profile.token,
      isAI: false,
      aiDifficulty: 'pintar',
    },
    {
      id: 'local_p2',
      name: 'Pemain 2',
      token: otherTokens[0] ?? 'komodo',
      isAI: false,
      aiDifficulty: 'pintar',
    },
    {
      id: 'local_p3',
      name: 'Pemain 3',
      token: otherTokens[1] ?? 'garuda',
      isAI: false,
      aiDifficulty: 'pintar',
    },
    {
      id: 'local_p4',
      name: 'Pemain 4',
      token: otherTokens[2] ?? 'pinisi',
      isAI: false,
      aiDifficulty: 'pintar',
    },
  ];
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
      (parsed.playType === 'solo' || parsed.playType === 'party_local') &&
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

function persistMatch(playType: 'solo' | 'party_local', gameState: GameState, lastMiniEventRound = 0) {
  try {
    if (gameState.phase === 'GAME_OVER') {
      localStorage.removeItem(SAVE_KEY);
    } else {
      const savedMatch: SavedMatch = { playType, gameState, savedAt: Date.now(), lastMiniEventRound };
      localStorage.setItem(SAVE_KEY, JSON.stringify(savedMatch));
    }
  } catch {
    // ignore
  }
}

type DeferredImpactKind = 'jail' | 'card' | 'bankrupt' | 'win';
let queuedImpactSfx: DeferredImpactKind[] = [];
let queuedCoinTiles: number[] = [];

export const TABLE_EMOTES = ['😈', '😂', '💸', '🔥'] as const;

const AI_BANTER_BUY = ['Aset baru! 🏠', 'Investasi cerdas! 💼', 'Beli dulu, cuan nanti 💸', 'Kota ini milikku!'];
const AI_BANTER_RENT_WIN = ['Terima kasih sewanya! 😎', 'Lumayan buat jajan 💸', 'Mampir lagi ya! 😈', 'Cuan lancar! 🔥'];
const AI_BANTER_RENT_PAY = ['Aduh, mahal amat! 😱', 'Dompet menjerit... 😭', 'Awas balas dendam! 😈', 'Waduh boncos! 💸'];
const AI_BANTER_MONOPOLY = ['MONOPOLI! Siap-siap! 🔥', 'Wilayah ini kuasaku! 👑'];
const AI_BANTER_JAIL = ['Lho kok masuk sel?! 😂', 'Istirahat dulu di penjara... ⛓️'];
const AI_BANTER_DOUBLE = ['KEMBAR! Hoki nih! 🎲', 'Gas lempar lagi! 🔥'];
const AI_BANTER_HOTEL = ['Hotel bintang 5 berdiri! 🏨', 'Sewa makin pedas! 🔥'];
const AI_BANTER_TRICK = [
  'Ini bukan pungli, ini penyesuaian tarif! 💼',
  'Anggaran siluman cair, mohon maklum! 🏛️',
  'Birokrasi memang butuh pelicin! 😈',
];
const AI_BANTER_TAKEOVER = [
  'Sertifikat kamu ganda, tanah ini milik saya! 📜',
  'Siap-siap sidang sengketa ya! ⚖️',
];
const AI_BANTER_BETRAY = [
  'Maaf, koalisi kita di-reshuffle! 🗡️',
  'Tidak ada teman abadi, hanya kepentingan abadi! 😈',
];
const AI_BANTER_OTT = [
  'Waduh! Kena OTT juga akhirnya! 🚨',
  'Saya hanya menjalankan prosedur... 😭',
];

function pickOne<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function playDeferredImpacts() {
  if (queuedCoinTiles.length > 0) {
    const tiles = [...new Set(queuedCoinTiles)];
    queuedCoinTiles = [];
    for (const tileIdx of tiles) {
      triggerCoinBurst(tileIdx, 18);
    }
  }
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
    triggerConfetti3D(0, 0, 'victory');
  }
}

function triggerEventSfx(events: GameEvent[], state: GameState | null, deferImpact = false) {
  let playedCash = false;
  let playedPay = false;
  for (const ev of events) {
    if (ev.type === 'DICE_ROLLED') {
      sfx.playDiceRoll();
    } else if (ev.type === 'CASH_CHANGED') {
      const ownerTile = state?.players.find((p) => p.id === ev.playerId)?.position ?? 0;
      if (ev.delta >= 200_000) {
        if (deferImpact) {
          queuedCoinTiles.push(ownerTile);
        } else {
          triggerCoinBurst(ownerTile, ev.delta >= 1_500_000 ? 26 : 16);
        }
      }
      if (!deferImpact) {
        if (ev.delta > 0 && !playedCash) {
          sfx.playCash();
          playedCash = true;
        } else if (ev.delta < 0 && !playedPay) {
          sfx.playPay(ev.delta <= -1_500_000);
          playedPay = true;
        }
        if (ev.delta <= -1_500_000) addCameraTrauma(0.55);
      }
    } else if (ev.type === 'HOUSE_BUILT') {
      sfx.playBuild(ev.houses >= 5);
      triggerBuildBurst(ev.tileIndex, ev.houses >= 5);
      addCameraTrauma(ev.houses >= 5 ? 0.38 : 0.24);
    } else if (ev.type === 'AUCTION_BID') {
      sfx.playAuctionBid();
    } else if (ev.type === 'AUCTION_STARTED') {
      sfx.playAuctionGavel();
    } else if (ev.type === 'AUCTION_ENDED') {
      sfx.playAuctionGavel();
      addCameraTrauma(0.32);
    } else if (ev.type === 'WORLD_EVENT_STARTED') {
      sfx.playEventHorn();
      addCameraTrauma(0.28);
    } else if (ev.type === 'DIRTY_TRICK_USED') {
      sfx.playEventHorn();
      addCameraTrauma(0.38);
      if (ev.targetTileIndex !== undefined) {
        triggerBuildBurst(ev.targetTileIndex, false);
      }
    } else if (ev.type === 'TAKEOVER_STARTED') {
      sfx.playAuctionGavel();
      addCameraTrauma(0.35);
    } else if (ev.type === 'TAKEOVER_RESOLVED') {
      sfx.playAuctionGavel();
      addCameraTrauma(0.48);
      if (!ev.defended) {
        triggerCoinBurst(ev.tileIndex, 22);
      }
    } else if (ev.type === 'COALITION_FORMED') {
      sfx.playCash();
    } else if (ev.type === 'COALITION_BETRAYED') {
      sfx.playJail();
      addCameraTrauma(0.65);
    } else if (ev.type === 'OTT_BUST') {
      if (deferImpact) {
        queuedImpactSfx.push('jail');
      } else {
        sfx.playJail();
        addCameraTrauma(0.75);
      }
    } else if (ev.type === 'LOAN_SEIZED') {
      sfx.playAuctionGavel();
      addCameraTrauma(0.58);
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
        triggerConfetti3D(0, 0, 'victory');
      }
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
  waivedReason?: 'mortgaged' | 'owner_in_jail' | 'coalition';
}

export interface OligarkiBanner {
  id: number;
  title: string;
  subtitle: string;
  tone: 'crimson' | 'gold' | 'emerald';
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
  destTileName: string | null;
  revealDurationMs: number;
}

export interface PresenceNotice {
  id: number;
  playerId: string;
  playerName: string;
  status: 'offline' | 'online';
  message: string;
}

export interface TurnToast {
  id: number;
  playerName: string;
  playerColor: string;
  isMine: boolean;
  isOffline: boolean;
}

export interface PlayerBubble {
  id: number;
  playerId: string;
  text: string;
  tone: 'emote' | 'banter';
}

export interface PreMoveSnapshot {
  cashByPlayer: Record<string, number>;
  posByPlayer: Record<string, number>;
  lastLog: string;
}

function capturePreMoveSnapshot(state: GameState | null): PreMoveSnapshot | null {
  if (!state) return null;
  const cashByPlayer: Record<string, number> = {};
  const posByPlayer: Record<string, number> = {};
  for (const p of state.players) {
    cashByPlayer[p.id] = p.cash;
    posByPlayer[p.id] = p.position;
  }
  const cur = state.players[state.currentPlayerIndex];
  return {
    cashByPlayer,
    posByPlayer,
    lastLog: state.logs[state.logs.length - 1] ?? `Giliran ${cur?.name ?? 'Pemain'}`,
  };
}

let popupSeq = 1;
let bubbleSeq = 1;
let miniEventSeq = 1;
let rentNoticeSeq = 1;
let presenceNoticeSeq = 1;
let turnToastSeq = 1;
let moveBatchSeq = 1;
let moveAnimSeq = 1;
let monopolySeq = 1;
let oligarkiBannerSeq = 1;
let rollSeq = 1;
let rentDismissSeq = 1;
let lastAppliedOnlineSeq = 0;
let queuedOnlineEvents: GameEvent[] = [];
let unloadHookRegistered = false;

function resetTransientMatchState() {
  rollSeq++;
  moveAnimSeq++;
  monopolySeq++;
  oligarkiBannerSeq++;
  rentDismissSeq++;
  turnToastSeq++;
  lastAppliedOnlineSeq = 0;
  queuedOnlineEvents = [];
  queuedImpactSfx = [];
  queuedCoinTiles = [];
  return {
    inspectedTile: null,
    highlightedOwnerId: null,
    showManageModal: false,
    showTradeModal: false,
    showOligarkiModal: false,
    showChatDrawer: false,
    pendingRollActionId: null,
    isAnimatingMove: false,
    rolling: false,
    diceReveal: false,
    lastDiceInfo: null,
    preMoveSnapshot: null as PreMoveSnapshot | null,
    pendingMoveLegs: {} as Record<string, PendingMoveBatch>,
    monopolyBanner: null,
    oligarkiBanner: null as OligarkiBanner | null,
    infoToast: null,
    turnToast: null as TurnToast | null,
    presenceNotices: [] as PresenceNotice[],
    cashPopups: [] as CashPopup[],
    queuedCashPopups: [] as CashPopup[],
    activeRentNotice: null as RentNotice | null,
    queuedRentNotices: [] as RentNotice[],
    playerBubbles: [] as PlayerBubble[],
    activeMiniEvent: null as ActiveMiniEvent | null,
    lastMiniEventRound: 0,
  };
}

function extractAIBanter(
  events: GameEvent[],
  state: GameState,
  monopolyFormed: boolean,
): Array<{ playerId: string; text: string }> {
  const out: Array<{ playerId: string; text: string }> = [];
  const added = new Set<string>();
  const push = (playerId: string, text: string) => {
    if (added.has(playerId)) return;
    const pl = state.players.find((p) => p.id === playerId);
    if (!pl || !pl.isAI || pl.bankrupt) return;
    added.add(playerId);
    out.push({ playerId, text });
  };

  for (const ev of events) {
    if (ev.type === 'RENT_PAID' && ev.amount >= 450_000) {
      push(ev.fromPlayerId, pickOne(AI_BANTER_RENT_PAY));
      push(ev.toPlayerId, pickOne(AI_BANTER_RENT_WIN));
    } else if (ev.type === 'SENT_TO_JAIL') {
      push(ev.playerId, pickOne(AI_BANTER_JAIL));
    } else if (ev.type === 'HOUSE_BUILT' && ev.houses >= 5) {
      push(ev.playerId, pickOne(AI_BANTER_HOTEL));
    } else if (ev.type === 'PROPERTY_BOUGHT') {
      if (monopolyFormed) {
        push(ev.playerId, pickOne(AI_BANTER_MONOPOLY));
      } else if (Math.random() < 0.45) {
        push(ev.playerId, pickOne(AI_BANTER_BUY));
      }
    } else if (ev.type === 'DICE_ROLLED' && ev.isDouble && Math.random() < 0.65) {
      push(ev.playerId, pickOne(AI_BANTER_DOUBLE));
    } else if (ev.type === 'DIRTY_TRICK_USED') {
      push(ev.playerId, pickOne(AI_BANTER_TRICK));
    } else if (ev.type === 'TAKEOVER_STARTED') {
      push(ev.takeover.attackerId, pickOne(AI_BANTER_TAKEOVER));
    } else if (ev.type === 'COALITION_BETRAYED') {
      push(ev.betrayerId, pickOne(AI_BANTER_BETRAY));
    } else if (ev.type === 'OTT_BUST') {
      push(ev.playerId, pickOne(AI_BANTER_OTT));
    }
  }
  return out;
}

function extractOligarkiBanner(events: GameEvent[], state: GameState): OligarkiBanner | null {
  for (const ev of events) {
    if (ev.type === 'OTT_BUST') {
      const target = state.players.find((p) => p.id === ev.playerId);
      const bountyWinner = ev.bountyWinnerId ? state.players.find((p) => p.id === ev.bountyWinnerId) : null;
      return {
        id: oligarkiBannerSeq + 1,
        title: '🚨 OPERASI TANGKAP TANGAN (OTT)!',
        subtitle: bountyWinner
          ? `${target?.name ?? 'Pejabat'} digrebek! ${bountyWinner.name} klaim Bounty Whistleblower +Rp 2 jt!`
          : `${target?.name ?? 'Pejabat'} kena denda ${formatRupiah(ev.fine, true)} & masuk Rutan!`,
        tone: 'crimson',
      };
    }
    if (ev.type === 'COALITION_BETRAYED') {
      const betrayer = state.players.find((p) => p.id === ev.betrayerId);
      const victim = state.players.find((p) => p.id === ev.victimId);
      return {
        id: oligarkiBannerSeq + 1,
        title: '🗡️ PECAH KONGSI! PENGKHIANATAN KOALISI!',
        subtitle: `${betrayer?.name ?? 'Sekutu'} menusuk ${victim?.name ?? 'Korban'} dari belakang & menggasak ${formatRupiah(ev.stolenAmount, true)}!`,
        tone: 'crimson',
      };
    }
    if (ev.type === 'TAKEOVER_RESOLVED') {
      const attacker = state.players.find((p) => p.id === ev.attackerId);
      const defender = state.players.find((p) => p.id === ev.defenderId);
      const tileName = BOARD_TILES[ev.tileIndex]?.name ?? `Petak #${ev.tileIndex}`;
      return {
        id: oligarkiBannerSeq + 1,
        title: ev.defended ? '⚖️ BANDING BERHASIL!' : '📜 MAFIA TANAH MENANG SENGKETA!',
        subtitle: ev.defended
          ? `${defender?.name ?? 'Pemilik'} membayar ${formatRupiah(ev.amount, true)} & mempertahankan ${tileName}!`
          : `${attacker?.name ?? 'Penyerang'} merebut ${tileName} dari ${defender?.name ?? 'Pemilik'} (${formatRupiah(ev.amount, true)})!`,
        tone: ev.defended ? 'emerald' : 'crimson',
      };
    }
    if (ev.type === 'LOAN_SEIZED') {
      const debtor = state.players.find((p) => p.id === ev.playerId);
      const tileName = BOARD_TILES[ev.tileIndex]?.name ?? `Petak #${ev.tileIndex}`;
      return {
        id: oligarkiBannerSeq + 1,
        title: '🏦 SATGAS SITA ASET BERAKSI!',
        subtitle: `Gagal bayar Dana Talangan! ${tileName} milik ${debtor?.name ?? 'Pemain'} disita Bank!`,
        tone: 'crimson',
      };
    }
    if (ev.type === 'COALITION_FORMED') {
      const pA = state.players.find((p) => p.id === ev.playerIds[0]);
      const pB = state.players.find((p) => p.id === ev.playerIds[1]);
      return {
        id: oligarkiBannerSeq + 1,
        title: '🤝 KOALISI GEMUK TERBENTUK!',
        subtitle: `${pA?.name ?? 'P1'} & ${pB?.name ?? 'P2'} bebas sewa + diskon Lobi 20% (3 ronde)!`,
        tone: 'gold',
      };
    }
    if (ev.type === 'DIRTY_TRICK_USED') {
      const actor = state.players.find((p) => p.id === ev.playerId);
      const labels: Record<string, string> = {
        kriminalisasi: '🚨 Surat Panggilan / Kriminalisasi',
        proyek_mangkrak: '🚧 Segel Proyek Mangkrak',
        revisi_tarif: '📈 Revisi Tarif & Pungli 3×',
        studi_banding: '✈️ Studi Banding (Dadu Magnet)',
        bekingan: '🛡️ Bekingan Orang Dalam',
      };
      return {
        id: oligarkiBannerSeq + 1,
        title: labels[ev.trickId] ?? '🏛️ Manuver Lobi Gelap',
        subtitle: `${actor?.name ?? 'Pejabat'} memainkan Anggaran Siluman di Ruang Lobi Gelap!`,
        tone: 'gold',
      };
    }
  }
  return null;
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
  revealDurationMs = 1550,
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
    freedByFine,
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
export type PlayType = 'solo' | 'party_local' | 'online';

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
  preMoveSnapshot: PreMoveSnapshot | null;
  isAnimatingMove: boolean;
  pendingMoveLegs: Record<string, PendingMoveBatch>;
  monopolyBanner: MonopolyBanner | null;
  oligarkiBanner: OligarkiBanner | null;
  muted: boolean;
  bgmOn: boolean;
  jukebox: JukeboxSelection;
  masterVolume: number;
  sfxVolume: number;
  bgmVolume: number;
  toast: string | null;
  infoToast: string | null;
  turnToast: TurnToast | null;
  presenceNotices: PresenceNotice[];
  playerBubbles: PlayerBubble[];
  inspectedTile: number | null;
  highlightedOwnerId: string | null;
  showManageModal: boolean;
  showTradeModal: boolean;
  showOligarkiModal: boolean;
  showChatDrawer: boolean;
  chatMessages: ChatMessage[];
  unreadChat: number;
  aiSpeed: 1 | 2 | 3;
  cashPopups: CashPopup[];
  queuedCashPopups: CashPopup[];
  activeRentNotice: RentNotice | null;
  queuedRentNotices: RentNotice[];

  // Setup config for offline lobby
  offlineMode: GameMode;
  offlineHouseRules: HouseRules;
  offlineAICount: number;
  offlineAIDifficulty: AIDifficulty;

  // Setup config for Mode 1 HP 4 Orang (party_local)
  partySlotCount: 2 | 3 | 4;
  partySlots: PartySlotConfig[];
  partyTurnTimerSec: 0 | 25 | 40;
  partyCameraFollow: boolean;
  partyMiniEventsEnabled: boolean;
  activeMiniEvent: ActiveMiniEvent | null;
  lastMiniEventRound: number;
  graphicsQuality: GraphicsQuality;

  setProfile: (patch: Partial<Profile>) => void;
  setServerUrl: (url: string) => void;
  setCameraMode: (mode: CameraMode) => void;
  triggerCameraFocus: () => void;
  cycleTimeOfDay: () => void;
  clearMonopolyBanner: () => void;
  clearOligarkiBanner: () => void;
  dismissDiceReveal: () => void;
  setAnimatingMove: (v: boolean) => void;
  consumeMoveLegs: (playerId: string) => PendingMoveBatch | undefined;
  flushPostMoveFeedback: (fromImmediate?: boolean) => void;
  dismissRentNotice: () => void;
  dismissPresenceNotice: (id: number) => void;
  dismissTurnToast: () => void;
  toggleMute: () => void;
  toggleBgm: () => void;
  setJukebox: (selection: JukeboxSelection) => void;
  setMasterVolume: (v: number) => void;
  setSfxVolume: (v: number) => void;
  setBgmVolume: (v: number) => void;
  toggleAiSpeed: () => void;
  sendPlayerEmote: (playerId: string, emoteIndex: 0 | 1 | 2 | 3) => void;
  pushPlayerBubble: (playerId: string, text: string, tone: 'emote' | 'banter') => void;
  setToast: (msg: string | null) => void;
  setInfoToast: (msg: string | null) => void;
  setInspectedTile: (idx: number | null) => void;
  setHighlightedOwnerId: (playerId: string | null) => void;
  toggleHighlightedOwner: (playerId: string) => void;
  setShowManageModal: (v: boolean) => void;
  setShowTradeModal: (v: boolean) => void;
  setShowOligarkiModal: (v: boolean) => void;
  setShowChatDrawer: (v: boolean) => void;

  openLobby: (playType: PlayType) => void;
  goHome: () => void;
  resumeSavedMatch: () => void;
  restoreOnlineSession: () => void;

  setOfflineConfig: (patch: {
    mode?: GameMode;
    houseRules?: Partial<HouseRules>;
    aiCount?: number;
    aiDifficulty?: AIDifficulty;
  }) => void;
  setPartySlotCount: (count: 2 | 3 | 4) => void;
  updatePartySlot: (index: number, patch: Partial<PartySlotConfig>) => void;
  setPartyTurnTimerSec: (sec: 0 | 25 | 40) => void;
  togglePartyCameraFollow: () => void;
  setPartyMiniEventsEnabled: (v: boolean) => void;
  triggerMiniEvent: (kind?: 'rebutan_thr' | 'panjat_pinang', roundNumber?: number) => void;
  awardMiniEvent: (winnerIds: string[]) => boolean;
  closeMiniEvent: () => void;
  toggleGraphicsQuality: () => void;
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

const INITIAL_AUDIO = sfx.getVolumes();
const INITIAL_PROFILE = loadProfile();

export const useGameStore = create<GameStore>((set, get) => ({
  screen: 'home',
  playType: 'solo',
  profile: INITIAL_PROFILE,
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
  preMoveSnapshot: null,
  isAnimatingMove: false,
  pendingMoveLegs: {},
  monopolyBanner: null,
  oligarkiBanner: null,
  muted: INITIAL_AUDIO.muted,
  bgmOn: INITIAL_AUDIO.bgmOn,
  jukebox: INITIAL_AUDIO.jukebox,
  masterVolume: INITIAL_AUDIO.master,
  sfxVolume: INITIAL_AUDIO.sfx,
  bgmVolume: INITIAL_AUDIO.bgm,
  toast: null,
  infoToast: null,
  turnToast: null,
  presenceNotices: [],
  playerBubbles: [],
  inspectedTile: null,
  highlightedOwnerId: null,
  showManageModal: false,
  showTradeModal: false,
  showOligarkiModal: false,
  showChatDrawer: false,
  chatMessages: [],
  unreadChat: 0,
  aiSpeed: 1,
  cashPopups: [],
  queuedCashPopups: [],
  activeRentNotice: null,
  queuedRentNotices: [],

  offlineMode: 'classic',
  offlineHouseRules: { ...DEFAULT_HOUSE_RULES, nusantaraEvents: true, tokenSkills: true },
  offlineAICount: 3,
  offlineAIDifficulty: 'pintar',

  partySlotCount: 4,
  partySlots: createDefaultPartySlots(INITIAL_PROFILE),
  partyTurnTimerSec: 0,
  partyCameraFollow: false,
  partyMiniEventsEnabled: true,
  activeMiniEvent: null,
  lastMiniEventRound: 0,
  graphicsQuality: loadGraphicsQuality(),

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
  clearOligarkiBanner: () => set({ oligarkiBanner: null }),
  dismissDiceReveal: () => {
    if (!get().diceReveal) return;
    rollSeq++;
    set({ diceReveal: false });
    if (!get().isAnimatingMove) {
      get().flushPostMoveFeedback();
    }
  },
  setAnimatingMove: (isAnimatingMove) => {
    set({ isAnimatingMove });
    if (!isAnimatingMove) {
      get().flushPostMoveFeedback();
    }
  },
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
  flushPostMoveFeedback: (fromImmediate = false) => {
    playDeferredImpacts();
    const s = get();
    if (s.preMoveSnapshot) {
      set({ preMoveSnapshot: null });
    }
    if (s.queuedCashPopups.length > 0) {
      const fresh = s.queuedCashPopups;
      if (!fromImmediate) {
        let hasPositive = false;
        let hasNegative = false;
        let maxNeg = 0;
        for (const p of fresh) {
          if (p.delta > 0) hasPositive = true;
          else if (p.delta < 0) {
            hasNegative = true;
            if (p.delta < maxNeg) maxNeg = p.delta;
          }
        }
        if (hasNegative) sfx.playPay(maxNeg <= -1_500_000);
        else if (hasPositive) sfx.playCash();
        if (maxNeg <= -1_500_000) addCameraTrauma(0.55);
      }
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
  dismissPresenceNotice: (id) =>
    set((s) => ({ presenceNotices: s.presenceNotices.filter((n) => n.id !== id) })),
  dismissTurnToast: () => {
    turnToastSeq++;
    set({ turnToast: null });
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

  setJukebox: (jukebox) => {
    sfx.setJukeboxTrack(jukebox);
    set({ jukebox });
  },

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
      aiSpeed: s.aiSpeed === 1 ? 2 : s.aiSpeed === 2 ? 3 : 1,
    })),

  pushPlayerBubble: (playerId, text, tone) => {
    const id = ++bubbleSeq;
    set((s) => ({
      playerBubbles: [...s.playerBubbles.filter((b) => b.playerId !== playerId), { id, playerId, text, tone }].slice(-4),
    }));
    setTimeout(() => {
      set((s) => ({
        playerBubbles: s.playerBubbles.filter((b) => b.id !== id),
      }));
    }, 2300);
  },

  sendPlayerEmote: (playerId, emoteIndex) => {
    sfx.playEmote(emoteIndex);
    get().pushPlayerBubble(playerId, TABLE_EMOTES[emoteIndex], 'emote');
  },

  setToast: (toast) => set({ toast }),
  setInfoToast: (infoToast) => set({ infoToast }),
  setInspectedTile: (inspectedTile) => set({ inspectedTile }),
  setHighlightedOwnerId: (highlightedOwnerId) => set({ highlightedOwnerId }),
  toggleHighlightedOwner: (playerId) =>
    set((s) => ({ highlightedOwnerId: s.highlightedOwnerId === playerId ? null : playerId })),
  setShowManageModal: (showManageModal) => set({ showManageModal }),
  setShowTradeModal: (showTradeModal) => set({ showTradeModal }),
  setShowOligarkiModal: (showOligarkiModal) => set({ showOligarkiModal }),
  setShowChatDrawer: (showChatDrawer) => set((s) => ({ showChatDrawer, unreadChat: showChatDrawer ? 0 : s.unreadChat })),

  openLobby: (playType) =>
    set((s) => {
      if (playType === 'party_local') {
        const syncedSlots = s.partySlots.map((slot, idx) =>
          idx === 0
            ? {
                ...slot,
                id: s.profile.playerId,
                name: s.profile.playerName.trim() || slot.name,
              }
            : slot,
        );
        return {
          screen: 'lobby',
          playType,
          room: null,
          chatMessages: [],
          toast: null,
          offlineMode: 'express_party',
          partySlots: syncedSlots,
        };
      }
      return {
        screen: 'lobby',
        playType,
        room: null,
        chatMessages: [],
        toast: null,
        offlineMode: s.offlineMode === 'express_party' ? 'quick' : s.offlineMode,
      };
    }),

  goHome: () => {
    const s = get();
    if (s.playType === 'online' && s.room) {
      s.leaveOnlineRoom();
    } else {
      clearOnlineSession();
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
    const savedHuman = gs.players.find((p) => !p.isAI);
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
      profile: savedHuman && saved.playType === 'solo' ? { ...s.profile, playerId: savedHuman.id } : s.profile,
      gameState: gs,
      savedMatch: saved,
      cameraMode: saved.playType === 'party_local' ? 'overview' : s.cameraMode,
      offlineMode: gs.mode,
      offlineHouseRules: { ...gs.houseRules },
      offlineAICount: aiPlayers.length > 0 ? aiPlayers.length : s.offlineAICount,
      offlineAIDifficulty: aiPlayers[0]?.aiDifficulty ?? s.offlineAIDifficulty,
      ...resetTransientMatchState(),
      lastMiniEventRound: saved.lastMiniEventRound ?? 0,
    }));
  },

  restoreOnlineSession: () => {
    const s = get();
    if (s.room || s.gameState) return;
    const saved = loadOnlineSession();
    if (!saved) return;

    set({ playType: 'online', sessionToken: saved.sessionToken });
    const sock = get().ensureSocket();
    sock.emit(
      'room:reconnect',
      {
        code: saved.code,
        playerId: get().profile.playerId,
        sessionToken: saved.sessionToken,
      },
      (resp?: { ok?: boolean; room?: RoomState; seq?: number; error?: string }) => {
        if (resp?.ok && resp.room) {
          if (typeof resp.seq === 'number' && resp.seq > 0) {
            lastAppliedOnlineSeq = Math.max(lastAppliedOnlineSeq, resp.seq);
          }
          set({
            playType: 'online',
            room: resp.room,
            sessionToken: saved.sessionToken,
            gameState: resp.room.gameState,
            screen: resp.room.status === 'lobby' ? 'lobby' : 'game',
          });
        } else {
          clearOnlineSession();
          set({ sessionToken: null });
        }
      },
    );
  },

  setOfflineConfig: (patch) =>
    set((s) => ({
      offlineMode: patch.mode ?? s.offlineMode,
      offlineHouseRules: patch.houseRules ? { ...s.offlineHouseRules, ...patch.houseRules } : s.offlineHouseRules,
      offlineAICount: patch.aiCount ?? s.offlineAICount,
      offlineAIDifficulty: patch.aiDifficulty ?? s.offlineAIDifficulty,
    })),

  setPartySlotCount: (partySlotCount) => set({ partySlotCount }),

  updatePartySlot: (index, patch) =>
    set((s) => {
      const next = s.partySlots.map((slot) => ({ ...slot }));
      const target = next[index];
      if (!target) return {};
      // Prevent duplicate tokens across slots by swapping if another slot holds the chosen token
      if (patch.token && patch.token !== target.token) {
        const holderIdx = next.findIndex((sl, idx) => idx !== index && sl.token === patch.token);
        if (holderIdx >= 0) {
          next[holderIdx].token = target.token;
        }
      }
      next[index] = { ...target, ...patch };
      return { partySlots: next };
    }),

  setPartyTurnTimerSec: (partyTurnTimerSec) => set({ partyTurnTimerSec }),

  togglePartyCameraFollow: () => set((s) => ({ partyCameraFollow: !s.partyCameraFollow })),

  setPartyMiniEventsEnabled: (partyMiniEventsEnabled) => set({ partyMiniEventsEnabled }),

  triggerMiniEvent: (kind, roundNumber) => {
    const s = get();
    if (s.activeMiniEvent) return;
    const chosen: 'rebutan_thr' | 'panjat_pinang' =
      kind ?? (miniEventSeq % 2 === 1 ? 'rebutan_thr' : 'panjat_pinang');
    sfx.playEventHorn();
    set({
      activeMiniEvent: { id: ++miniEventSeq, kind: chosen, reward: 1_000_000 },
      lastMiniEventRound: roundNumber ?? s.gameState?.roundNumber ?? s.lastMiniEventRound,
    });
  },

  awardMiniEvent: (winnerIds) => {
    const s = get();
    const ev = s.activeMiniEvent;
    if (!ev || !s.gameState || s.gameState.phase === 'GAME_OVER') return false;
    if (s.gameState.partyDeadline && Date.now() >= s.gameState.partyDeadline) return false;
    if (winnerIds.length === 0) return true;
    const share = Math.floor(ev.reward / winnerIds.length);
    if (share <= 0) return true;
    const isTie = winnerIds.length > 1;
    const baseTitle = ev.kind === 'rebutan_thr' ? 'Juara Rebutan THR' : 'Juara Panjat Pinang';
    const reason = isTie ? `${baseTitle} (Seri)` : baseTitle;
    const rewardLabel = `🏆 +${formatRupiah(share, true)}!`;
    for (const wId of winnerIds) {
      s.dispatchAction({ type: 'AWARD_BONUS_CASH', playerId: wId, amount: share, reason });
      const winner = s.gameState.players.find((p) => p.id === wId);
      if (winner) {
        triggerCoinBurst(winner.position, isTie ? 18 : 28);
        get().pushPlayerBubble(winner.id, rewardLabel, 'banter');
      }
    }
    triggerConfetti3D(0, 0, 'monopoly');
    addCameraTrauma(0.45);
    sfx.playWin();
    return true;
  },

  closeMiniEvent: () => set({ activeMiniEvent: null }),

  toggleGraphicsQuality: () =>
    set((s) => {
      const next: GraphicsQuality = s.graphicsQuality === 'high' ? 'eco' : 'high';
      try {
        localStorage.setItem(GRAPHICS_KEY, next);
      } catch {
        // ignore
      }
      return { graphicsQuality: next };
    }),

  startOfflineMatch: () => {
    const s = get();
    const isParty = s.playType === 'party_local';
    let players: CreatePlayerInput[];

    if (isParty) {
      const activeSlots = s.partySlots.slice(0, s.partySlotCount);
      const usedTokens = new Set<TokenId>();
      const allTokenIds = TOKEN_DEFS.map((t) => t.id);
      players = activeSlots.map((slot, idx) => {
        let token = slot.token;
        if (usedTokens.has(token)) {
          token = allTokenIds.find((t) => !usedTokens.has(t)) ?? allTokenIds[idx % allTokenIds.length];
        }
        usedTokens.add(token);
        const fallbackName = slot.isAI ? `Bot ${idx + 1}` : `Pemain ${idx + 1}`;
        return {
          id: slot.id || `local_p${idx + 1}`,
          name: slot.name.trim() || fallbackName,
          token,
          isAI: slot.isAI,
          aiDifficulty: slot.isAI ? slot.aiDifficulty : undefined,
        };
      });
    } else {
      const used = new Set<TokenId>([s.profile.token]);
      const aiTokens = TOKEN_DEFS.filter((t) => !used.has(t.id));
      players = [
        {
          id: s.profile.playerId,
          name: s.profile.playerName.trim() || 'Pemain Nusantara',
          token: s.profile.token,
          isAI: false,
        },
        ...Array.from({ length: s.offlineAICount }, (_, i) => {
          const tok = aiTokens[i % aiTokens.length];
          const shortTokenName = tok ? tok.name.replace(/^Perahu\s+/i, '').split(' ')[0] : `${i + 1}`;
          return {
            id: `ai_${i + 1}`,
            name: `Bot ${shortTokenName}`,
            token: tok?.id ?? 'garuda',
            isAI: true,
            aiDifficulty: s.offlineAIDifficulty,
          };
        }),
      ];
    }

    const gameState = createInitialGameState({
      mode: s.offlineMode,
      houseRules: s.offlineHouseRules,
      players,
    });
    const savedPlayType: 'solo' | 'party_local' = isParty ? 'party_local' : 'solo';
    persistMatch(savedPlayType, gameState);
    const transient = resetTransientMatchState();
    const firstPlayer = gameState.players[gameState.currentPlayerIndex];
    const tSeq = ++turnToastSeq;
    const initialTurnToast: TurnToast | null = firstPlayer
      ? {
          id: tSeq,
          playerName: firstPlayer.name,
          playerColor: firstPlayer.color,
          isMine: isParty ? !firstPlayer.isAI : firstPlayer.id === s.profile.playerId && !firstPlayer.isAI,
          isOffline: false,
        }
      : null;
    if (initialTurnToast) {
      setTimeout(() => {
        if (turnToastSeq === tSeq) set({ turnToast: null });
      }, 2400);
    }
    set({
      screen: 'game',
      gameState,
      savedMatch: loadSavedMatch(),
      cameraMode: isParty ? 'overview' : s.cameraMode,
      toast: null,
      ...transient,
      turnToast: initialTurnToast,
    });
  },

  ensureSocket: () => {
    const existing = get().socket;
    if (existing) return existing;

    const sock = io(get().serverUrl, {
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 3000,
    });

    if (typeof window !== 'undefined' && !unloadHookRegistered) {
      unloadHookRegistered = true;
      const disconnectOnExit = () => {
        const activeSock = get().socket;
        if (activeSock?.connected) {
          activeSock.disconnect();
        }
      };
      window.addEventListener('beforeunload', disconnectOnExit);
      window.addEventListener('pagehide', disconnectOnExit);
    }

    const showTurnToast = (state: GameState, roomForCheck: RoomState | null) => {
      if (state.phase === 'GAME_OVER') return;
      const cur = state.players[state.currentPlayerIndex];
      if (!cur) return;
      const rp = roomForCheck?.players.find((p) => p.id === cur.id);
      const isOffline = get().playType === 'online' && !cur.isAI && (!cur.connected || (rp ? !rp.connected : false));
      const tSeq = ++turnToastSeq;
      set({
        turnToast: {
          id: tSeq,
          playerName: cur.name,
          playerColor: cur.color,
          isMine: cur.id === get().profile.playerId && !cur.isAI,
          isOffline,
        },
      });
      setTimeout(() => {
        if (turnToastSeq === tSeq) set({ turnToast: null });
      }, 2400);
    };

    sock.on('connect', () => {
      set({ connected: true });
      const currentRoom = get().room;
      const savedSession = currentRoom
        ? { code: currentRoom.code, sessionToken: get().sessionToken ?? undefined }
        : loadOnlineSession();
      if (savedSession && (currentRoom || get().playType === 'online')) {
        sock.emit(
          'room:reconnect',
          {
            code: savedSession.code,
            playerId: get().profile.playerId,
            sessionToken: savedSession.sessionToken,
          },
          (resp?: { ok?: boolean; room?: RoomState; seq?: number; error?: string }) => {
            if (resp?.ok && resp.room) {
              if (typeof resp.seq === 'number' && resp.seq > 0) {
                lastAppliedOnlineSeq = Math.max(lastAppliedOnlineSeq, resp.seq);
              }
              set((st) => ({
                room: resp.room!,
                gameState: resp.room!.gameState ?? st.gameState,
                screen: resp.room!.status === 'lobby' ? 'lobby' : 'game',
              }));
            } else if (currentRoom) {
              clearOnlineSession();
              set({
                room: null,
                sessionToken: null,
                gameState: null,
                screen: 'lobby',
                toast: resp?.error ?? 'Sesi room telah berakhir.',
                ...resetTransientMatchState(),
              });
            }
          },
        );
      }
    });
    sock.on('connect_error', () => {
      set({
        connected: false,
        toast: `Tidak dapat terhubung ke server (${get().serverUrl}). Periksa URL server atau jaringan.`,
      });
    });
    sock.on('disconnect', () => set({ connected: false, pendingRollActionId: null }));
    sock.on('player:presence', (ev: PlayerPresenceEvent) => {
      if (!ev || !ev.playerName) return;
      const id = ++presenceNoticeSeq;
      const message =
        ev.status === 'offline'
          ? `${ev.playerName} sedang offline / koneksi terputus.`
          : `${ev.playerName} kembali online.`;
      const notice: PresenceNotice = {
        id,
        playerId: ev.playerId,
        playerName: ev.playerName,
        status: ev.status,
        message,
      };
      set((s) => ({
        presenceNotices: [...s.presenceNotices.filter((n) => n.playerId !== ev.playerId), notice].slice(-3),
      }));
      setTimeout(() => {
        set((s) => ({
          presenceNotices: s.presenceNotices.filter((n) => n.id !== id),
        }));
      }, 4500);
    });
    sock.on('room:kicked', () => {
      clearOnlineSession();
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
        clearOnlineSession();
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
      if (room.status === 'finished') {
        clearOnlineSession();
      }
      set((s) => {
        let nextGameState =
          room.status === 'playing' ? (s.gameState ?? room.gameState) : (room.gameState ?? s.gameState);
        // Keep player connection & AI takeover flags synced immediately even if room:updated arrives before game:update
        if (nextGameState) {
          const roomPlayersById = new Map(room.players.map((rp) => [rp.id, rp]));
          let changed = false;
          const syncedPlayers = nextGameState.players.map((gp) => {
            const rp = roomPlayersById.get(gp.id);
            if (!rp) return gp;
            if (gp.connected !== rp.connected || gp.isAI !== rp.isAI || gp.aiDifficulty !== rp.aiDifficulty) {
              changed = true;
              return { ...gp, connected: rp.connected, isAI: rp.isAI, aiDifficulty: rp.aiDifficulty };
            }
            return gp;
          });
          if (changed) {
            nextGameState = { ...nextGameState, players: syncedPlayers };
          }
        }
        return {
          room,
          gameState: nextGameState,
          screen: room.status === 'playing' || room.status === 'finished' ? 'game' : s.screen,
        };
      });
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

      const onlineRevealMs = 1550;
      const legs = events.length > 0 ? extractMoveLegs(events) : {};
      const hasLegs = Object.keys(legs).length > 0;
      const diceInfo = events.length > 0 ? extractDiceRevealInfo(events, gameState, hasLegs, onlineRevealMs) : null;
      const rolled = diceInfo !== null;
      const deferFeedback = rolled || hasLegs || get().rolling || get().diceReveal || get().isAnimatingMove;

      if (events.length > 0) {
        triggerEventSfx(events, gameState, deferFeedback);
      }

      if (hasLegs) {
        const animId = ++moveAnimSeq;
        setTimeout(() => {
          if (moveAnimSeq === animId && get().isAnimatingMove) {
            set({ isAnimatingMove: false });
            get().flushPostMoveFeedback();
          }
        }, 15000);
      }
      if (rolled && diceInfo) {
        const rSeq = ++rollSeq;
        setTimeout(() => {
          if (rollSeq !== rSeq) return;
          sfx.playDiceLand();
          if (diceInfo.isDouble) {
            sfx.playDoubleDice();
            addCameraTrauma(0.35);
          }
          set({ rolling: false, diceReveal: true });
        }, 760);
        setTimeout(() => {
          if (rollSeq !== rSeq) return;
          set({ diceReveal: false });
          if (!get().isAnimatingMove) {
            get().flushPostMoveFeedback();
          }
        }, 760 + onlineRevealMs);
      }

      const banner = findNewMonopoly(prev, gameState);
      if (banner) {
        const mSeq = ++monopolySeq;
        sfx.playMonopolyGong();
        triggerConfetti3D(0, 0, 'monopoly');
        addCameraTrauma(0.45);
        setTimeout(() => {
          if (monopolySeq === mSeq) set({ monopolyBanner: null });
        }, 3600);
      }
      const oBanner = events.length > 0 ? extractOligarkiBanner(events, gameState) : null;
      if (oBanner) {
        const oSeq = ++oligarkiBannerSeq;
        oBanner.id = oSeq;
        setTimeout(() => {
          if (oligarkiBannerSeq === oSeq) set({ oligarkiBanner: null });
        }, 3600);
      }
      if (events.length > 0) {
        for (const b of extractAIBanter(events, gameState, Boolean(banner))) {
          get().pushPlayerBubble(b.playerId, b.text, 'banter');
        }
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
          preMoveSnapshot: rolled || hasLegs ? (st.preMoveSnapshot ?? capturePreMoveSnapshot(prev)) : st.preMoveSnapshot,
          monopolyBanner: banner ?? st.monopolyBanner,
          oligarkiBanner: oBanner ?? st.oligarkiBanner,
          queuedCashPopups: freshPopups.length > 0 ? [...st.queuedCashPopups, ...freshPopups] : st.queuedCashPopups,
          queuedRentNotices:
            freshRentNotices.length > 0 ? [...st.queuedRentNotices, ...freshRentNotices] : st.queuedRentNotices,
          showManageModal: turnOrPhaseChanged ? false : st.showManageModal,
          showTradeModal: turnOrPhaseChanged ? false : st.showTradeModal,
          showOligarkiModal: turnOrPhaseChanged ? false : st.showOligarkiModal,
        };
      });

      if (!deferFeedback && (freshPopups.length > 0 || freshRentNotices.length > 0)) {
        get().flushPostMoveFeedback(true);
      }

      if (gameState.phase === 'GAME_OVER') {
        clearOnlineSession();
      } else if (!prev || events.some((e) => e.type === 'TURN_CHANGED')) {
        showTurnToast(gameState, incomingRoom ?? get().room);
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
      clearOnlineSession();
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
          saveOnlineSession(resp.room.code, resp.sessionToken ?? null);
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
    const normalizedCode = code.trim().toUpperCase();
    const savedSession = loadOnlineSession();
    const tokenToUse =
      s.sessionToken ?? (savedSession && savedSession.code === normalizedCode ? savedSession.sessionToken : undefined);
    sock.emit(
      'room:join',
      {
        code: normalizedCode,
        playerId: s.profile.playerId,
        name: s.profile.playerName,
        token: s.profile.token,
        sessionToken: tokenToUse,
      },
      (resp: { ok: boolean; room?: RoomState; sessionToken?: string; seq?: number; error?: string }) => {
        if (resp?.ok && resp.room) {
          const finalToken = resp.sessionToken ?? tokenToUse ?? null;
          saveOnlineSession(resp.room.code, finalToken);
          if (typeof resp.seq === 'number' && resp.seq > 0) {
            lastAppliedOnlineSeq = Math.max(lastAppliedOnlineSeq, resp.seq);
          }
          set({
            room: resp.room,
            sessionToken: finalToken,
            gameState: resp.room.gameState ?? null,
            screen: resp.room.status === 'lobby' ? 'lobby' : 'game',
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
          saveOnlineSession(resp.room.code, resp.sessionToken ?? null);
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
    clearOnlineSession();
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

    // awardMiniEvent checks the deadline once before crediting all tied winners.
    if (
      s.gameState.partyDeadline && Date.now() >= s.gameState.partyDeadline &&
      action.type !== 'FINISH_BY_NET_WORTH' && action.type !== 'AWARD_BONUS_CASH'
    ) {
      return false;
    }
    const res = applyAction(s.gameState, action);
    if (res.error) {
      set({ toast: res.error });
      return false;
    }

    const legs = extractMoveLegs(res.events);
    const moved = Object.keys(legs).length > 0;
    const activeIsAI = Boolean(res.state.players[res.state.currentPlayerIndex]?.isAI);
    const speedTier = (s.playType === 'solo' || s.playType === 'party_local') && activeIsAI ? s.aiSpeed : 1;
    const rollMs = speedTier === 3 ? 240 : speedTier === 2 ? 420 : activeIsAI ? 640 : 700;
    const revealMs = speedTier === 3 ? 340 : speedTier === 2 ? 680 : activeIsAI ? 1150 : 1350;
    const diceInfo = extractDiceRevealInfo(res.events, res.state, moved, revealMs);
    const rolled = diceInfo !== null;
    const deferFeedback = rolled || moved || s.rolling || s.diceReveal || s.isAnimatingMove;

    triggerEventSfx(res.events, res.state, deferFeedback);
    const freshPopups = extractCashPopups(res.events, res.state);
    const freshRentNotices = extractRentNotices(res.events, res.state);

    if (moved) {
      const animId = ++moveAnimSeq;
      setTimeout(() => {
        if (moveAnimSeq === animId && get().isAnimatingMove) {
          set({ isAnimatingMove: false });
          get().flushPostMoveFeedback();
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
          get().flushPostMoveFeedback();
        }
      }, rollMs + revealMs);
    }

    persistMatch(s.playType === 'party_local' ? 'party_local' : 'solo', res.state, s.lastMiniEventRound);

    const banner = findNewMonopoly(s.gameState, res.state);
    if (banner) {
      const seq = ++monopolySeq;
      sfx.playMonopolyGong();
      triggerConfetti3D(0, 0, 'monopoly');
      addCameraTrauma(0.45);
      setTimeout(() => {
        if (monopolySeq === seq) set({ monopolyBanner: null });
      }, 3600);
    }
    const oBanner = extractOligarkiBanner(res.events, res.state);
    if (oBanner) {
      const oSeq = ++oligarkiBannerSeq;
      oBanner.id = oSeq;
      setTimeout(() => {
        if (oligarkiBannerSeq === oSeq) set({ oligarkiBanner: null });
      }, 3600);
    }
    for (const b of extractAIBanter(res.events, res.state, Boolean(banner))) {
      get().pushPlayerBubble(b.playerId, b.text, 'banter');
    }

    let nextTurnToast: TurnToast | undefined;
    if (res.events.some((e) => e.type === 'TURN_CHANGED') && res.state.phase !== 'GAME_OVER') {
      const nextPl = res.state.players[res.state.currentPlayerIndex];
      if (nextPl) {
        const tSeq = ++turnToastSeq;
        nextTurnToast = {
          id: tSeq,
          playerName: nextPl.name,
          playerColor: nextPl.color,
          isMine: s.playType === 'party_local' ? !nextPl.isAI : nextPl.id === s.profile.playerId && !nextPl.isAI,
          isOffline: false,
        };
        setTimeout(() => {
          if (turnToastSeq === tSeq) set({ turnToast: null });
        }, 2400);
      }
    }

    const closeModals = res.state.phase === 'GAME_OVER' || action.type === 'ROLL_DICE' || action.type === 'END_TURN';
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
        activeMiniEvent: res.state.phase === 'GAME_OVER' ? null : st.activeMiniEvent,
        toast: null,
        turnToast: nextTurnToast !== undefined ? nextTurnToast : st.turnToast,
        rolling: rolled ? true : st.rolling,
        diceReveal: rolled ? false : st.diceReveal,
        lastDiceInfo: diceInfo ?? st.lastDiceInfo,
        preMoveSnapshot: rolled || moved ? (st.preMoveSnapshot ?? capturePreMoveSnapshot(s.gameState)) : st.preMoveSnapshot,
        isAnimatingMove: moved ? true : st.isAnimatingMove,
        pendingMoveLegs: mergedLegs,
        monopolyBanner: banner ?? st.monopolyBanner,
        oligarkiBanner: oBanner ?? st.oligarkiBanner,
        queuedCashPopups: freshPopups.length > 0 ? [...st.queuedCashPopups, ...freshPopups] : st.queuedCashPopups,
        queuedRentNotices:
          freshRentNotices.length > 0 ? [...st.queuedRentNotices, ...freshRentNotices] : st.queuedRentNotices,
        inspectedTile: clearInspected ? null : st.inspectedTile,
        showManageModal: closeModals ? false : st.showManageModal,
        showTradeModal: closeModals ? false : st.showTradeModal,
        showOligarkiModal: closeModals ? false : st.showOligarkiModal,
      };
    });

    if (!deferFeedback && (freshPopups.length > 0 || freshRentNotices.length > 0)) {
      get().flushPostMoveFeedback(true);
    }
    return true;
  },

  stepLocalAI: () => {
    const s = get();
    if ((s.playType !== 'solo' && s.playType !== 'party_local') || !s.gameState || s.gameState.phase === 'GAME_OVER') return;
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
