import {
  AUCTION_INITIAL_MS,
  AUCTION_MIN_INCREMENT,
  AUCTION_RESET_MS,
  AUCTION_START_BID,
  BOARD_TILES,
  COALITION_ROUNDS,
  COLOR_GROUP_TILES,
  DIRTY_TRICK_DEFS,
  JAIL_FINE,
  MAX_BANK_HOTELS,
  MAX_BANK_HOUSES,
  OTT_BOUNTY_AMOUNT,
  PASS_START_BONUS,
  PLAYER_COLORS,
  SIDE_BET_STAKE,
  STARTING_CASH,
  TAKEOVER_TIMEOUT_MS,
  TRADE_TIMEOUT_MS,
  TRANSPORT_TILES,
  UTILITY_TILES,
  formatRupiah,
  getUnmortgageCost,
  isOwnableTile,
} from './board.js';
import { ALL_CARDS_BY_ID, DANA_UMUM_CARDS, KESEMPATAN_CARDS } from './cards.js';
import { nextInt, shuffleArray } from './rng.js';
import type {
  ActionResult,
  ActiveWorldEvent,
  CardDef,
  ColorGroup,
  DebtState,
  DirtyTrickId,
  CreateGameConfig,
  GameAction,
  GameEvent,
  GameState,
  NusantaraEventId,
  PlayerState,
  PropertyState,
  TurnPhase,
} from './types.js';

const MAX_TRADE_PROPOSALS_PER_TURN = 3;

const COLOR_GROUP_REGION_LABEL: Record<ColorGroup, string> = {
  brown: 'Sumatera',
  light_blue: 'Jawa Barat',
  magenta: 'Jawa Tengah & DIY',
  orange: 'Jawa Timur',
  red: 'Kalimantan & Sulawesi',
  yellow: 'Nusa Tenggara & Papua',
  green: 'Bali',
  dark_blue: 'DKI Jakarta',
};

const ALL_COLOR_GROUPS: readonly ColorGroup[] = [
  'brown',
  'light_blue',
  'magenta',
  'orange',
  'red',
  'yellow',
  'green',
  'dark_blue',
];

const NUSANTARA_EVENT_POOL: readonly NusantaraEventId[] = [
  'festival_mudik',
  'bazar_umkm',
  'pekan_bebas_pajak',
  'booming_pariwisata',
];

const OLIGARKI_EVENT_POOL: readonly NusantaraEventId[] = [
  'tahun_pemilu',
  'razia_kpk',
  'efisiensi_anggaran',
  'booming_pariwisata',
  'festival_mudik',
];

function createWorldEvent(id: NusantaraEventId, targetGroup?: ColorGroup): ActiveWorldEvent {
  switch (id) {
    case 'festival_mudik':
      return {
        id,
        title: 'Festival Mudik Nusantara',
        description: 'Sewa Transportasi 2× lipat & pemilik bisa lompat cepat antar petak transportasinya!',
        remainingRounds: 2,
      };
    case 'bazar_umkm':
      return {
        id,
        title: 'Bazar UMKM Nusantara',
        description: 'Diskon 30% biaya bangun Rumah Joglo & Hotel selama 1 ronde!',
        remainingRounds: 1,
      };
    case 'pekan_bebas_pajak':
      return {
        id,
        title: 'Pekan Bebas Pajak',
        description: 'Mendarat di Pajak PPh / Pajak Mewah justru mendapat subsidi +Rp 500 rb!',
        remainingRounds: 1,
      };
    case 'booming_pariwisata': {
      const grp = targetGroup ?? 'green';
      return {
        id,
        title: `Booming Pariwisata ${COLOR_GROUP_REGION_LABEL[grp]}`,
        description: `Sewa seluruh kota wilayah ${COLOR_GROUP_REGION_LABEL[grp]} naik +50% selama 2 ronde!`,
        remainingRounds: 2,
        targetGroup: grp,
      };
    }
    case 'tahun_pemilu':
      return {
        id,
        title: 'Tahun Pemilu & Bansos',
        description: 'Semua pemain terima Bansos +Rp 1 jt, tapi Pajak naik 2× lipat selama 1 ronde!',
        remainingRounds: 1,
      };
    case 'razia_kpk':
      return {
        id,
        title: 'Razia Audit KPK',
        description: 'Semua pemain dengan Meteran Korupsi ≥ 50 langsung kena denda audit Rp 1 jt!',
        remainingRounds: 1,
      };
    case 'efisiensi_anggaran':
      return {
        id,
        title: 'Efisiensi Anggaran Proyek',
        description: 'Diskon 30% biaya bangun Rumah & Hotel selama 1 ronde!',
        remainingRounds: 1,
      };
  }
}

export function isOligarkiMode(state: GameState): boolean {
  return state.mode === 'oligarki';
}

export function getCorruptionTier(corruption = 0): {
  level: 0 | 1 | 2 | 3;
  label: string;
  rentMultiplier: number;
  taxMultiplier: number;
  isOTT: boolean;
} {
  if (corruption >= 100) {
    return { level: 3, label: 'TARGET OTT', rentMultiplier: 1.75, taxMultiplier: 2, isOTT: true };
  }
  if (corruption >= 75) {
    return { level: 2, label: 'Penguasa Anggaran', rentMultiplier: 1.6, taxMultiplier: 2, isOTT: false };
  }
  if (corruption >= 40) {
    return { level: 1, label: 'Makelar Proyek', rentMultiplier: 1.3, taxMultiplier: 1, isOTT: false };
  }
  return { level: 0, label: 'Pejabat Merakyat', rentMultiplier: 1, taxMultiplier: 1, isOTT: false };
}

export function areInCoalition(state: GameState, idA: string, idB: string): boolean {
  if (!state.coalitions || idA === idB) return false;
  return state.coalitions.some(
    (c) => (c.playerIds[0] === idA && c.playerIds[1] === idB) || (c.playerIds[0] === idB && c.playerIds[1] === idA),
  );
}

export function getPlayerCoalition(state: GameState, playerId: string) {
  return state.coalitions?.find((c) => c.playerIds[0] === playerId || c.playerIds[1] === playerId) ?? null;
}

export function getDirtyTrickCost(
  state: GameState,
  playerId: string,
  trickId: DirtyTrickId,
  targetPlayerId?: string,
): number {
  const def = DIRTY_TRICK_DEFS.find((d) => d.id === trickId);
  if (!def) return 0;
  let cost = def.cost;
  const player = state.players.find((p) => p.id === playerId);
  if (!player) return cost;
  if (targetPlayerId && player.vendettaAgainstId === targetPlayerId) {
    cost = Math.round((cost * 0.5) / 10_000) * 10_000;
  } else if (
    targetPlayerId &&
    getPlayerCoalition(state, playerId) &&
    !areInCoalition(state, playerId, targetPlayerId)
  ) {
    cost = Math.round((cost * 0.8) / 10_000) * 10_000;
  }
  return cost;
}

export function getTakeoverQuote(
  state: GameState,
  tileIndex: number,
): { offerAmount: number; defendCost: number } | null {
  const tile = BOARD_TILES[tileIndex];
  const prop = state.properties[tileIndex];
  if (!tile?.price || !prop || !prop.ownerId || prop.houses >= 5) return null;
  const buildingVal = prop.houses * (tile.houseCost ?? 0);
  const offerAmount = Math.round((tile.price * 1.6 + buildingVal) / 10_000) * 10_000;
  const defendCost = Math.max(200_000, Math.round((offerAmount * 0.3) / 10_000) * 10_000);
  return { offerAmount, defendCost };
}

function addCorruption(player: PlayerState, delta: number): void {
  player.corruption = Math.max(0, Math.min(100, (player.corruption ?? 0) + delta));
}

function cloneDebt(debt: DebtState): DebtState {
  return {
    ...debt,
    creditors: debt.creditors ? debt.creditors.map((c) => ({ ...c })) : undefined,
    pendingDebts: debt.pendingDebts ? debt.pendingDebts.map((d) => cloneDebt(d)) : undefined,
  };
}

function cloneState(state: GameState): GameState {
  return {
    ...state,
    houseRules: { ...state.houseRules },
    players: state.players.map((p) => ({
      ...p,
      dirtyTrickCooldowns: p.dirtyTrickCooldowns ? { ...p.dirtyTrickCooldowns } : undefined,
    })),
    properties: Object.fromEntries(
      Object.entries(state.properties).map(([k, v]) => [Number(k), { ...v }]),
    ),
    lastDice: state.lastDice ? [state.lastDice[0], state.lastDice[1]] : null,
    auction: state.auction
      ? { ...state.auction, passedPlayerIds: [...state.auction.passedPlayerIds] }
      : null,
    activeTrade: state.activeTrade
      ? {
          ...state.activeTrade,
          offerProperties: [...state.activeTrade.offerProperties],
          requestProperties: [...state.activeTrade.requestProperties],
        }
      : null,
    debt: state.debt ? cloneDebt(state.debt) : null,
    danaUmumDeck: [...state.danaUmumDeck],
    kesempatanDeck: [...state.kesempatanDeck],
    pendingCardChoices: state.pendingCardChoices
      ? [{ ...state.pendingCardChoices[0] }, { ...state.pendingCardChoices[1] }]
      : null,
    activeEvent: state.activeEvent ? { ...state.activeEvent } : null,
    pendingTakeover: state.pendingTakeover ? { ...state.pendingTakeover } : null,
    pendingTakeoverOffer: state.pendingTakeoverOffer ? { ...state.pendingTakeoverOffer } : null,
    pendingMagnetDice: state.pendingMagnetDice ? [state.pendingMagnetDice[0], state.pendingMagnetDice[1]] : null,
    coalitions: state.coalitions
      ? state.coalitions.map((c) => ({ playerIds: [c.playerIds[0], c.playerIds[1]], remainingRounds: c.remainingRounds }))
      : undefined,
    pendingCoalitionProposal: state.pendingCoalitionProposal ? { ...state.pendingCoalitionProposal } : null,
    sideBets: state.sideBets ? state.sideBets.map((b) => ({ ...b })) : undefined,
    rankings: state.rankings.map((r) => ({ ...r })),
    logs: [...state.logs],
  };
}

export function getEffectiveHouseCost(state: GameState, playerId: string, tileIndex: number): number {
  const tile = BOARD_TILES[tileIndex];
  const base = tile?.houseCost ?? 0;
  if (base <= 0) return 0;

  let cost = base;
  if (state.activeEvent?.id === 'bazar_umkm' || state.activeEvent?.id === 'efisiensi_anggaran') {
    cost = Math.round((cost * 0.7) / 10_000) * 10_000;
  }
  const player = state.players.find((p) => p.id === playerId);
  const prop = state.properties[tileIndex];
  if (state.houseRules.tokenSkills && player?.token === 'komodo' && prop && prop.houses === 0) {
    cost = Math.round((cost * 0.85) / 10_000) * 10_000;
  }
  return cost;
}

export function canUseGarudaReroll(state: GameState, playerId: string): boolean {
  if (!state.houseRules.tokenSkills) return false;
  const player = state.players[state.currentPlayerIndex];
  if (!player || player.id !== playerId || player.token !== 'garuda' || player.inJail || player.bankrupt) {
    return false;
  }
  if (state.phase !== 'TURN_END' && state.phase !== 'AWAITING_BUY_DECISION') return false;
  if (player.lastGarudaRerollTurn !== undefined && state.turnNumber - player.lastGarudaRerollTurn < 6) {
    return false;
  }
  return true;
}

function addLog(state: GameState, msg: string): void {
  state.logs.push(msg);
  if (state.logs.length > 80) {
    state.logs.shift();
  }
}

function getHousesPerHotel(state: GameState): number {
  return state.mode === 'quick' || state.mode === 'express_party' || state.mode === 'oligarki' ? 3 : 4;
}

export function ownsFullColorGroup(state: GameState, playerId: string, group: ColorGroup): boolean {
  const tiles = COLOR_GROUP_TILES[group];
  return tiles.every((idx) => state.properties[idx]?.ownerId === playerId);
}

export function calculateNetWorth(state: GameState, playerId: string): number {
  const player = state.players.find((p) => p.id === playerId);
  if (!player) return 0;

  let total = Math.max(0, player.cash);
  const housesPerHotel = getHousesPerHotel(state);

  for (const prop of Object.values(state.properties)) {
    if (prop.ownerId !== playerId) continue;
    const tile = BOARD_TILES[prop.tileIndex];
    const price = tile.price ?? 0;
    total += prop.mortgaged ? Math.floor(price * 0.5) : price;

    if (prop.houses > 0 && tile.houseCost) {
      const buildingUnits = prop.houses === 5 ? housesPerHotel + 1 : prop.houses;
      total += Math.floor(buildingUnits * tile.houseCost * 0.5);
    }
  }
  return total - (player.loanAmount ?? 0);
}

export function getEffectiveRent(
  state: GameState,
  tileIndex: number,
  diceTotal: number,
  overrides?: { transportMultiplier?: number; utilityDiceMultiplier?: number },
  payer?: PlayerState,
): number {
  const tile = BOARD_TILES[tileIndex];
  const prop = state.properties[tileIndex];
  if (!prop || !prop.ownerId || prop.mortgaged) return 0;

  const owner = state.players.find((p) => p.id === prop.ownerId);
  if (!owner || owner.bankrupt) return 0;
  if (state.houseRules.noRentInJail && owner.inJail) return 0;
  if (payer && areInCoalition(state, payer.id, owner.id)) return 0;

  let baseRent = 0;
  if (tile.type === 'property' && tile.rents && tile.group) {
    if (prop.houses === 5) baseRent = tile.rents[5];
    else if (prop.houses > 0) baseRent = tile.rents[prop.houses];
    else {
      const hasMonopoly = ownsFullColorGroup(state, owner.id, tile.group);
      baseRent = hasMonopoly ? tile.rents[0] * 2 : tile.rents[0];
    }
    if (state.activeEvent?.id === 'booming_pariwisata' && state.activeEvent.targetGroup === tile.group) {
      baseRent = Math.round(baseRent * 1.5);
    }
  } else if (tile.type === 'transport') {
    const ownedTransports = TRANSPORT_TILES.filter(
      (idx) => state.properties[idx]?.ownerId === owner.id && !state.properties[idx]?.mortgaged,
    ).length;
    const base = 250_000 * Math.pow(2, Math.max(0, ownedTransports - 1));
    const mudikMult = state.activeEvent?.id === 'festival_mudik' ? 2 : 1;
    baseRent = base * (overrides?.transportMultiplier ?? 1) * mudikMult;
    if (state.houseRules.tokenSkills && payer?.token === 'pinisi') {
      baseRent = Math.round(baseRent * 0.75);
    }
  } else if (tile.type === 'utility') {
    const ownedUtilities = UTILITY_TILES.filter(
      (idx) => state.properties[idx]?.ownerId === owner.id && !state.properties[idx]?.mortgaged,
    ).length;
    const mult = overrides?.utilityDiceMultiplier ?? (ownedUtilities >= 2 ? 10 : 4);
    baseRent = diceTotal * 10_000 * mult;
  }

  if (baseRent <= 0) return 0;

  if (isOligarkiMode(state)) {
    const inflation = state.inflationMultiplier ?? 1;
    const greedMult = getCorruptionTier(owner.corruption ?? 0).rentMultiplier;
    const pungliMult = prop.pungliBoostUntilTurn && state.turnNumber <= prop.pungliBoostUntilTurn ? 3 : 1;
    return Math.round((baseRent * inflation * greedMult * pungliMult) / 10_000) * 10_000;
  }

  return baseRent;
}

export function describeRentDetail(
  state: GameState,
  tileIndex: number,
  diceTotal: number,
  overrides?: { transportMultiplier?: number; utilityDiceMultiplier?: number },
): string {
  const tile = BOARD_TILES[tileIndex];
  const prop = state.properties[tileIndex];
  if (!prop || !prop.ownerId) return '';

  if (tile.type === 'property' && tile.group) {
    if (prop.houses === 5) return 'Hotel';
    if (prop.houses > 0) return `${prop.houses} Rumah`;
    return ownsFullColorGroup(state, prop.ownerId, tile.group) ? 'Monopoli 2×' : 'Tanah Kosong';
  }

  if (tile.type === 'transport') {
    const ownedTransports = TRANSPORT_TILES.filter(
      (idx) => state.properties[idx]?.ownerId === prop.ownerId && !state.properties[idx]?.mortgaged,
    ).length;
    const suffix = overrides?.transportMultiplier && overrides.transportMultiplier > 1 ? ` (${overrides.transportMultiplier}× Kartu)` : '';
    return `${ownedTransports}/4 Transportasi${suffix}`;
  }

  if (tile.type === 'utility') {
    const ownedUtilities = UTILITY_TILES.filter(
      (idx) => state.properties[idx]?.ownerId === prop.ownerId && !state.properties[idx]?.mortgaged,
    ).length;
    const mult = overrides?.utilityDiceMultiplier ?? (ownedUtilities >= 2 ? 10 : 4);
    return `${mult}× Dadu (${diceTotal})`;
  }

  return '';
}

export function canBuildHouse(
  state: GameState,
  playerId: string,
  tileIndex: number,
): { ok: boolean; reason?: string } {
  const tile = BOARD_TILES[tileIndex];
  const prop = state.properties[tileIndex];
  const player = state.players.find((p) => p.id === playerId);

  if (!player || player.bankrupt) return { ok: false, reason: 'Pemain tidak valid.' };
  if (state.players[state.currentPlayerIndex]?.id !== playerId) {
    return { ok: false, reason: 'Hanya bisa membangun pada giliran sendiri.' };
  }
  if (state.phase !== 'WAITING_ROLL' && state.phase !== 'TURN_END') {
    return { ok: false, reason: 'Tidak bisa membangun pada fase ini.' };
  }
  if (!tile || tile.type !== 'property' || !tile.group || !tile.houseCost || !prop) {
    return { ok: false, reason: 'Petak ini tidak bisa dibangun.' };
  }
  if (prop.ownerId !== playerId) return { ok: false, reason: 'Bukan pemilik properti.' };
  if (!ownsFullColorGroup(state, playerId, tile.group)) {
    return { ok: false, reason: 'Harus memiliki semua properti dalam satu warna.' };
  }

  const groupTiles = COLOR_GROUP_TILES[tile.group];
  if (groupTiles.some((idx) => state.properties[idx]?.mortgaged)) {
    return { ok: false, reason: 'Ada properti satu warna yang sedang digadai.' };
  }
  if (prop.houses >= 5) return { ok: false, reason: 'Sudah memiliki Hotel.' };

  const housesPerHotel = getHousesPerHotel(state);
  const currentLevel = prop.houses;
  const minInGroup = Math.min(...groupTiles.map((idx) => state.properties[idx].houses));
  if (currentLevel > minInGroup) {
    return { ok: false, reason: 'Pembangunan harus merata di seluruh warna yang sama.' };
  }

  const isHotelUpgrade = currentLevel === housesPerHotel;
  if (isHotelUpgrade) {
    if (state.bankHotels <= 0) return { ok: false, reason: 'Stok Hotel di Bank habis.' };
  } else {
    if (state.bankHouses <= 0) return { ok: false, reason: 'Stok Rumah di Bank habis.' };
  }

  const effectiveCost = getEffectiveHouseCost(state, playerId, tileIndex);
  if (player.cash < effectiveCost) {
    return { ok: false, reason: 'Saldo tidak cukup untuk membangun.' };
  }
  return { ok: true };
}

export function canSellHouse(
  state: GameState,
  playerId: string,
  tileIndex: number,
): { ok: boolean; reason?: string } {
  const tile = BOARD_TILES[tileIndex];
  const prop = state.properties[tileIndex];
  const player = state.players.find((p) => p.id === playerId);

  if (!player || player.bankrupt) return { ok: false, reason: 'Pemain tidak valid.' };
  const isDebtOwner = state.phase === 'DEBT_RESOLUTION' && state.debt?.debtorId === playerId;
  const isActiveTurn =
    state.players[state.currentPlayerIndex]?.id === playerId &&
    (state.phase === 'WAITING_ROLL' || state.phase === 'TURN_END');

  if (!isActiveTurn && !isDebtOwner) {
    return { ok: false, reason: 'Hanya bisa menjual bangunan pada giliran sendiri atau saat melunasi utang.' };
  }
  if (!tile || tile.type !== 'property' || !tile.group || !tile.houseCost || !prop) {
    return { ok: false, reason: 'Petak ini tidak memiliki bangunan.' };
  }
  if (prop.ownerId !== playerId) return { ok: false, reason: 'Bukan pemilik properti.' };
  if (prop.houses <= 0) return { ok: false, reason: 'Tidak ada bangunan untuk dijual.' };

  const groupTiles = COLOR_GROUP_TILES[tile.group];
  const maxInGroup = Math.max(...groupTiles.map((idx) => state.properties[idx].houses));
  if (prop.houses < maxInGroup) {
    return { ok: false, reason: 'Penjualan bangunan harus merata dari jumlah tertinggi.' };
  }
  if (prop.houses === 5 && !isDebtOwner) {
    const housesPerHotel = getHousesPerHotel(state);
    if (state.bankHouses < housesPerHotel) {
      return { ok: false, reason: 'Stok rumah di Bank tidak cukup untuk memecah Hotel.' };
    }
  }
  return { ok: true };
}

export function createInitialGameState(config: CreateGameConfig): GameState {
  if (config.players.length < 2 || config.players.length > 4) {
    throw new Error('Monopoli Nusantara membutuhkan 2 sampai 4 pemain.');
  }

  let seed = config.seed ?? Math.floor((config.now ?? Date.now()) % 2_147_483_647) + 1;

  const duShuffle = shuffleArray(
    DANA_UMUM_CARDS.map((c) => c.id),
    seed,
  );
  seed = duShuffle.nextSeed;

  const ksShuffle = shuffleArray(
    KESEMPATAN_CARDS.map((c) => c.id),
    seed,
  );
  seed = ksShuffle.nextSeed;

  const properties: Record<number, PropertyState> = {};
  for (const tile of BOARD_TILES) {
    if (isOwnableTile(tile)) {
      properties[tile.index] = {
        tileIndex: tile.index,
        ownerId: null,
        houses: 0,
        mortgaged: false,
      };
    }
  }

  const players: PlayerState[] = config.players.map((p, idx) => ({
    id: p.id,
    name: p.name,
    token: p.token,
    color: p.color ?? PLAYER_COLORS[idx % PLAYER_COLORS.length],
    isAI: p.isAI,
    aiDifficulty: p.aiDifficulty,
    connected: true,
    cash: STARTING_CASH,
    position: 0,
    inJail: false,
    jailTurns: 0,
    freeJailCards: 0,
    bankrupt: false,
    consecutiveDoubles: 0,
  }));

  const nowMs = config.now ?? Date.now();
  const state: GameState = {
    id: config.id ?? `game_${seed}`,
    mode: config.mode,
    houseRules: {
      ...config.houseRules,
      nusantaraEvents: config.mode === 'oligarki' ? true : config.houseRules.nusantaraEvents,
    },
    rngSeed: seed,
    turnNumber: 1,
    roundNumber: 1,
    maxRounds: config.mode === 'express_party' ? 12 : undefined,
    partyDeadline: config.mode === 'express_party' ? nowMs + 15 * 60_000 : undefined,
    currentPlayerIndex: 0,
    phase: 'WAITING_ROLL',
    players: config.mode === 'oligarki' ? players.map((p) => ({ ...p, corruption: 0, loanAmount: 0, loanLapsLeft: 0 })) : players,
    properties,
    bankHouses: MAX_BANK_HOUSES,
    bankHotels: MAX_BANK_HOTELS,
    freeParkingPot: 0,
    lastDice: null,
    hasRolledThisTurn: false,
    extraRollPending: false,
    pendingTileIndex: null,
    auction: null,
    activeTrade: null,
    tradeProposalsThisTurn: 0,
    debt: null,
    danaUmumDeck: duShuffle.value,
    kesempatanDeck: ksShuffle.value,
    lastCard: null,
    inflationMultiplier: config.mode === 'oligarki' ? 1 : undefined,
    coalitions: config.mode === 'oligarki' ? [] : undefined,
    sideBets: config.mode === 'oligarki' ? [] : undefined,
    pendingTakeover: null,
    pendingTakeoverOffer: null,
    pendingMagnetDice: null,
    pendingCoalitionProposal: null,
    usedDirtyTrickThisTurn: false,
    winnerId: null,
    rankings: [],
    logs: [
      config.mode === 'oligarki'
        ? '🏛️ MODE OLIGARKI: PERANG ANGGARAN NUSANTARA dimulai! Siapkan Lobi Gelap, Sertifikat Ganda & Koalisi!'
        : 'Permainan Monopoli Nusantara dimulai!',
    ],
  };

  // Quick, Express Party & Oligarki Mode: deal free random starting properties without creating turn-0 color monopolies
  if (config.mode === 'quick' || config.mode === 'express_party' || config.mode === 'oligarki') {
    const ownableIndices = BOARD_TILES.filter(isOwnableTile).map((t) => t.index);
    const shuffled = shuffleArray(ownableIndices, state.rngSeed);
    state.rngSeed = shuffled.nextSeed;
    const pool = [...shuffled.value];
    const startPropsPerPlayer = config.mode === 'oligarki' ? 2 : 3;

    for (let round = 0; round < startPropsPerPlayer; round++) {
      for (const player of state.players) {
        const pickIdx = pool.findIndex((tileIdx) => {
          const tile = BOARD_TILES[tileIdx];
          if (tile.type !== 'property' || !tile.group) return true;
          const groupTiles = COLOR_GROUP_TILES[tile.group];
          const alreadyOwned = groupTiles.filter((idx) => state.properties[idx].ownerId === player.id).length;
          return alreadyOwned + 1 < groupTiles.length;
        });

        if (pickIdx >= 0) {
          const [chosen] = pool.splice(pickIdx, 1);
          state.properties[chosen].ownerId = player.id;
        }
      }
    }
    addLog(
      state,
      config.mode === 'oligarki'
        ? '🏛️ Mode Oligarki: Tiap pemain dapat 2 Proyek Awal gratis — 3 Rumah = Hotel, Inflasi naik mulai Ronde 5!'
        : config.mode === 'express_party'
          ? 'Express Party (15 Menit / 12 Ronde): Setiap pemain mendapat 3 properti awal gratis!'
          : 'Quick Mode: Setiap pemain mendapat 3 properti awal gratis!',
    );
  }

  return state;
}

function getActivePlayers(state: GameState): PlayerState[] {
  return state.players.filter((p) => !p.bankrupt);
}

function finalizeGameByNetWorth(state: GameState, events: GameEvent[], reason?: string): void {
  const rankings = state.players
    .map((p) => ({
      playerId: p.id,
      netWorth: p.bankrupt ? 0 : calculateNetWorth(state, p.id),
      bankrupt: p.bankrupt,
    }))
    .sort((a, b) => {
      if (a.bankrupt !== b.bankrupt) return a.bankrupt ? 1 : -1;
      return b.netWorth - a.netWorth;
    });

  state.rankings = rankings;
  state.winnerId = rankings[0]?.playerId ?? null;
  state.phase = 'GAME_OVER';
  state.debt = null;
  state.auction = null;
  state.activeTrade = null;
  state.pendingTileIndex = null;

  if (state.winnerId) {
    const winner = state.players.find((p) => p.id === state.winnerId);
    addLog(
      state,
      reason
        ? `🏆 ${reason} — ${winner?.name ?? 'Pemain'} menang dengan kekayaan tertinggi!`
        : `🏆 ${winner?.name ?? 'Pemain'} memenangkan Monopoli Nusantara!`,
    );
    events.push({ type: 'GAME_OVER', winnerId: state.winnerId });
  }
}

function checkWinCondition(state: GameState, events: GameEvent[], bankruptcyJustOccurred: boolean): boolean {
  const alive = getActivePlayers(state);
  const isFastWinMode = state.mode === 'quick' || state.mode === 'express_party';
  const shouldEnd = alive.length <= 1 || (isFastWinMode && bankruptcyJustOccurred && alive.length > 0);

  if (!shouldEnd) return false;

  finalizeGameByNetWorth(state, events);
  return true;
}

function finishActionToNextPhase(state: GameState): void {
  if (state.phase === 'GAME_OVER' || state.phase === 'DEBT_RESOLUTION') return;
  const current = state.players[state.currentPlayerIndex];
  if (state.extraRollPending && !current.inJail && !current.bankrupt) {
    state.extraRollPending = false;
    state.hasRolledThisTurn = false;
    state.phase = 'WAITING_ROLL';
  } else {
    state.extraRollPending = false;
    state.phase = 'TURN_END';
  }
}

function returnFreeJailCardToDeck(state: GameState): void {
  if (!state.danaUmumDeck.includes('du_5')) {
    state.danaUmumDeck.push('du_5');
  } else if (!state.kesempatanDeck.includes('ks_7')) {
    state.kesempatanDeck.push('ks_7');
  }
}

function chargePlayer(
  state: GameState,
  events: GameEvent[],
  debtorId: string,
  creditorId: string | null,
  amount: number,
  reason: string,
  returnPhase: TurnPhase,
  addToFreeParking = false,
  extra?: {
    creditors?: Array<{ playerId: string; amount: number }>;
    pendingMoveTotal?: number;
    pendingDebts?: DebtState[];
    rentTileIndex?: number;
    rentDetail?: string;
  },
): boolean {
  if (amount <= 0) return true;
  const debtor = state.players.find((p) => p.id === debtorId)!;
  if (debtor.cash >= amount) {
    debtor.cash -= amount;
    events.push({ type: 'CASH_CHANGED', playerId: debtorId, delta: -amount, reason });
    if (extra?.creditors && extra.creditors.length > 0) {
      for (const c of extra.creditors) {
        const creditor = state.players.find((p) => p.id === c.playerId);
        if (creditor && !creditor.bankrupt) {
          creditor.cash += c.amount;
          events.push({ type: 'CASH_CHANGED', playerId: c.playerId, delta: c.amount, reason });
        }
      }
    } else if (creditorId) {
      const creditor = state.players.find((p) => p.id === creditorId);
      if (creditor && !creditor.bankrupt) {
        creditor.cash += amount;
        events.push({ type: 'CASH_CHANGED', playerId: creditorId, delta: amount, reason });
      }
    } else if (addToFreeParking && state.houseRules.freeParkingPot) {
      state.freeParkingPot += amount;
    }
    return true;
  }

  // Enter interactive DEBT_RESOLUTION phase
  state.debt = {
    debtorId,
    creditorId,
    creditors: extra?.creditors,
    addToFreeParking,
    pendingMoveTotal: extra?.pendingMoveTotal,
    pendingDebts: extra?.pendingDebts,
    rentTileIndex: extra?.rentTileIndex,
    rentDetail: extra?.rentDetail,
    amount,
    reason,
    returnPhase,
  };
  state.phase = 'DEBT_RESOLUTION';
  events.push({ type: 'DEBT_STARTED', debt: { ...state.debt } });
  addLog(state, `${debtor.name} kekurangan saldo untuk membayar ${formatRupiah(amount)} (${reason}).`);
  return false;
}

function sendToJail(state: GameState, events: GameEvent[], player: PlayerState, reason: string): void {
  player.position = 10;
  player.inJail = true;
  player.jailTurns = 0;
  player.consecutiveDoubles = 0;
  state.extraRollPending = false;
  state.pendingTileIndex = null;
  state.phase = 'TURN_END';
  events.push({ type: 'SENT_TO_JAIL', playerId: player.id, reason });
  addLog(state, `${player.name} masuk Penjara (${reason}).`);
}

function resolveLanding(
  state: GameState,
  events: GameEvent[],
  player: PlayerState,
  diceTotal: number,
  overrides?: { transportMultiplier?: number; utilityDiceMultiplier?: number },
): void {
  const tile = BOARD_TILES[player.position];
  const nextAfter = state.extraRollPending && !player.inJail ? 'WAITING_ROLL' : 'TURN_END';

  switch (tile.type) {
    case 'start': {
      // Exact landing bonus handled during movement
      finishActionToNextPhase(state);
      return;
    }
    case 'jail': {
      addLog(state, `${player.name} hanya berkunjung ke Penjara.`);
      finishActionToNextPhase(state);
      return;
    }
    case 'free_parking': {
      let gotSomething = false;
      if (state.houseRules.freeParkingPot && state.freeParkingPot > 0) {
        const pot = state.freeParkingPot;
        state.freeParkingPot = 0;
        player.cash += pot;
        events.push({ type: 'CASH_CHANGED', playerId: player.id, delta: pot, reason: 'Dana Parkir Bebas' });
        addLog(state, `${player.name} memborong Dana Parkir Bebas sebesar ${formatRupiah(pot)}!`);
        gotSomething = true;
      }
      if (state.houseRules.tokenSkills && player.token === 'becak') {
        const becakBonus = 500_000;
        player.cash += becakBonus;
        events.push({ type: 'CASH_CHANGED', playerId: player.id, delta: becakBonus, reason: 'Skill Becak (Parkir Bebas)' });
        addLog(state, `🚲 Skill Becak: ${player.name} mendapat bonus ${formatRupiah(becakBonus)} di Parkir Bebas!`);
        gotSomething = true;
      }
      if (!gotSomething) {
        addLog(state, `${player.name} beristirahat di Parkir Bebas.`);
      }
      finishActionToNextPhase(state);
      return;
    }
    case 'go_to_jail': {
      sendToJail(state, events, player, 'Mendarat di Masuk Penjara');
      return;
    }
    case 'tax': {
      if (state.activeEvent?.id === 'pekan_bebas_pajak') {
        const subsidy = 500_000;
        player.cash += subsidy;
        events.push({ type: 'CASH_CHANGED', playerId: player.id, delta: subsidy, reason: 'Subsidi Pekan Bebas Pajak' });
        addLog(state, `🎉 Pekan Bebas Pajak: ${player.name} justru menerima subsidi ${formatRupiah(subsidy)}!`);
        finishActionToNextPhase(state);
        return;
      }
      let tax = tile.taxAmount ?? 1_000_000;
      if (isOligarkiMode(state)) {
        const infl = state.inflationMultiplier ?? 1;
        const pemiluMult = state.activeEvent?.id === 'tahun_pemilu' ? 2 : 1;
        const corrTaxMult = getCorruptionTier(player.corruption ?? 0).taxMultiplier;
        tax = Math.round((tax * infl * pemiluMult * corrTaxMult) / 10_000) * 10_000;
      }
      addLog(state, `${player.name} membayar ${tile.name} sebesar ${formatRupiah(tax)}.`);
      const paid = chargePlayer(state, events, player.id, null, tax, tile.name, nextAfter, true);
      if (paid) finishActionToNextPhase(state);
      return;
    }
    case 'property':
    case 'transport':
    case 'utility': {
      const prop = state.properties[tile.index];
      if (!prop.ownerId) {
        state.pendingTileIndex = tile.index;
        state.phase = 'AWAITING_BUY_DECISION';
        return;
      }
      if (prop.ownerId === player.id) {
        addLog(state, `${player.name} mendarat di properti sendiri (${tile.name}).`);
        finishActionToNextPhase(state);
        return;
      }
      const owner = state.players.find((p) => p.id === prop.ownerId)!;
      if (areInCoalition(state, player.id, owner.id)) {
        addLog(state, `🤝 Koalisi Gemuk: ${player.name} bebas sewa di ${tile.name} milik sekutu ${owner.name}!`);
        events.push({
          type: 'RENT_WAIVED',
          playerId: player.id,
          ownerId: owner.id,
          tileIndex: tile.index,
          reason: 'coalition',
        });
        finishActionToNextPhase(state);
        return;
      }
      const rent = getEffectiveRent(state, tile.index, diceTotal, overrides, player);
      if (rent > 0) {
        const rentDetail = describeRentDetail(state, tile.index, diceTotal, overrides);
        const paid = chargePlayer(state, events, player.id, owner.id, rent, `Sewa ${tile.name}`, nextAfter, false, {
          rentTileIndex: tile.index,
          rentDetail,
        });
        if (paid) {
          addLog(
            state,
            `${player.name} mendarat di ${tile.name} milik ${owner.name} dan membayar sewa ${formatRupiah(rent)}.`,
          );
          events.push({
            type: 'RENT_PAID',
            fromPlayerId: player.id,
            toPlayerId: owner.id,
            tileIndex: tile.index,
            amount: rent,
            detail: rentDetail,
          });
          if (state.houseRules.tokenSkills && owner.token === 'monas' && !owner.bankrupt) {
            const monasBonus = 200_000;
            owner.cash += monasBonus;
            events.push({ type: 'CASH_CHANGED', playerId: owner.id, delta: monasBonus, reason: 'Skill Monas (Bonus Sewa)' });
            addLog(state, `🗼 Skill Monas: ${owner.name} menerima bonus wisata ${formatRupiah(monasBonus)}!`);
          }
          // Oligarki: Whistleblower Bounty if OTT target lands on opponent's property!
          if (isOligarkiMode(state) && (player.corruption ?? 0) >= 100 && !owner.bankrupt) {
            owner.cash += OTT_BOUNTY_AMOUNT;
            player.corruption = 0;
            events.push({ type: 'CASH_CHANGED', playerId: owner.id, delta: OTT_BOUNTY_AMOUNT, reason: `Bonus Pelapor OTT (${player.name})` });
            events.push({ type: 'OTT_BUST', playerId: player.id, fine: 0, bountyWinnerId: owner.id });
            addLog(state, `🚨 BONUS PELAPOR OTT! ${owner.name} melaporkan buronan ${player.name} & terima ${formatRupiah(OTT_BOUNTY_AMOUNT)}!`);
          }
          // Oligarki: Offer Hostile Takeover ("Sertifikat Ganda") if non-hotel & unshielded
          if (isOligarkiMode(state) && !player.bankrupt && prop.houses < 5) {
            const shielded = Boolean(prop.shieldedUntilRound && (state.roundNumber ?? 1) <= prop.shieldedUntilRound);
            const quote = !shielded ? getTakeoverQuote(state, tile.index) : null;
            if (quote) {
              state.pendingTakeoverOffer = {
                tileIndex: tile.index,
                ownerId: owner.id,
                offerAmount: quote.offerAmount,
                defendCost: quote.defendCost,
              };
            }
          }
          finishActionToNextPhase(state);
        }
      } else {
        if (prop.mortgaged) {
          addLog(state, `${player.name} mendarat di ${tile.name} milik ${owner.name} — bebas sewa (Sedang Digadai).`);
          events.push({
            type: 'RENT_WAIVED',
            playerId: player.id,
            ownerId: owner.id,
            tileIndex: tile.index,
            reason: 'mortgaged',
          });
        } else if (state.houseRules.noRentInJail && owner.inJail) {
          addLog(
            state,
            `${player.name} mendarat di ${tile.name} milik ${owner.name} — bebas sewa (Pemilik di Penjara).`,
          );
          events.push({
            type: 'RENT_WAIVED',
            playerId: player.id,
            ownerId: owner.id,
            tileIndex: tile.index,
            reason: 'owner_in_jail',
          });
        }
        if (isOligarkiMode(state) && !player.bankrupt && prop.houses < 5) {
          const shielded = Boolean(prop.shieldedUntilRound && (state.roundNumber ?? 1) <= prop.shieldedUntilRound);
          const quote = !shielded ? getTakeoverQuote(state, tile.index) : null;
          if (quote) {
            state.pendingTakeoverOffer = {
              tileIndex: tile.index,
              ownerId: owner.id,
              offerAmount: quote.offerAmount,
              defendCost: quote.defendCost,
            };
          }
        }
        finishActionToNextPhase(state);
      }
      return;
    }
    case 'dana_umum':
    case 'kesempatan': {
      const deck = tile.type === 'dana_umum' ? state.danaUmumDeck : state.kesempatanDeck;
      // Angklung Skill: draw 2 cards and let player choose 1
      if (state.houseRules.tokenSkills && player.token === 'angklung' && deck.length >= 2) {
        const id1 = deck.shift()!;
        const id2 = deck.shift()!;
        const c1 = ALL_CARDS_BY_ID[id1];
        const c2 = ALL_CARDS_BY_ID[id2];
        state.pendingCardChoices = [c1, c2];
        state.pendingCardDiceTotal = diceTotal;
        state.phase = 'CHOOSE_CARD';
        addLog(state, `🎋 Skill Angklung: ${player.name} menarik 2 kartu ${tile.name} — pilih 1!`);
        return;
      }
      const cardId = deck.shift();
      if (!cardId) {
        finishActionToNextPhase(state);
        return;
      }
      const card: CardDef = ALL_CARDS_BY_ID[cardId];
      // Put card back at bottom unless it's a FREE_JAIL card held by player
      if (card.effect.type !== 'FREE_JAIL') {
        deck.push(cardId);
      }
      state.lastCard = card;
      events.push({ type: 'CARD_DRAWN', playerId: player.id, card });
      addLog(state, `${player.name} mengambil kartu ${tile.name}: "${card.title}".`);
      applyCardEffect(state, events, player, card, diceTotal);
      return;
    }
  }
}

function movePlayerTo(
  state: GameState,
  events: GameEvent[],
  player: PlayerState,
  targetIndex: number,
  collectStart: boolean,
  diceTotal: number,
  overrides?: { transportMultiplier?: number; utilityDiceMultiplier?: number },
): void {
  const from = player.position;
  const passedStart = collectStart && (targetIndex < from || targetIndex === 0);
  player.position = targetIndex;

  events.push({ type: 'PLAYER_MOVED', playerId: player.id, from, to: targetIndex, passedStart });

  if (passedStart) {
    const exactStart = targetIndex === 0 && state.houseRules.doubleStartBonus;
    const baseBonus = exactStart ? PASS_START_BONUS * 2 : PASS_START_BONUS;
    const bajajExtra = state.houseRules.tokenSkills && player.token === 'bajaj' ? 300_000 : 0;
    const bonus = baseBonus + bajajExtra;
    player.cash += bonus;
    events.push({
      type: 'CASH_CHANGED',
      playerId: player.id,
      delta: bonus,
      reason: bajajExtra > 0 ? 'Melewati MULAI + Skill Bajaj' : 'Melewati MULAI',
    });
    addLog(
      state,
      bajajExtra > 0
        ? `🛺 ${player.name} menerima ${formatRupiah(bonus)} dari MULAI (+Rp 300 rb Skill Bajaj)!`
        : `${player.name} menerima ${formatRupiah(bonus)} dari MULAI!`,
    );

    // Oligarki: Dana Talangan loan accrues +25% interest on passing MULAI; after 2 laps -> Satgas Sita Aset!
    if (isOligarkiMode(state) && (player.loanAmount ?? 0) > 0) {
      const accrued = Math.round(((player.loanAmount ?? 0) * 1.25) / 10_000) * 10_000;
      player.loanAmount = accrued;
      player.loanLapsLeft = Math.max(0, (player.loanLapsLeft ?? 1) - 1);
      addLog(
        state,
        `🏦 Bunga Dana Talangan +25%: utang ${player.name} kini ${formatRupiah(accrued)} (sisa ${player.loanLapsLeft} putaran).`,
      );
      if (player.loanLapsLeft <= 0) {
        if (player.cash >= accrued) {
          player.cash -= accrued;
          player.loanAmount = 0;
          events.push({ type: 'CASH_CHANGED', playerId: player.id, delta: -accrued, reason: 'Pelunasan Paksa Dana Talangan' });
          addLog(state, `🏦 Dana Talangan ${player.name} (${formatRupiah(accrued)}) dipotong otomatis saat jatuh tempo!`);
        } else {
          // Satgas Sita Aset seizes the priciest property!
          const ownedProps = Object.values(state.properties)
            .filter((pr) => pr.ownerId === player.id)
            .sort((a, b) => (BOARD_TILES[b.tileIndex].price ?? 0) - (BOARD_TILES[a.tileIndex].price ?? 0));
          if (ownedProps.length > 0) {
            const seized = ownedProps[0];
            const seizedTile = BOARD_TILES[seized.tileIndex];
            const housesPerHotel = getHousesPerHotel(state);
            if (seized.houses > 0) {
              if (seized.houses === 5) state.bankHotels += 1;
              else state.bankHouses += Math.min(housesPerHotel, seized.houses);
              seized.houses = 0;
            }
            seized.ownerId = null;
            seized.mortgaged = false;
            seized.shieldedUntilRound = undefined;
            seized.pungliBoostUntilTurn = undefined;
            const seizedValue = seizedTile.price ?? 1_000_000;
            player.loanAmount = Math.max(0, accrued - seizedValue);
            player.loanLapsLeft = player.loanAmount > 0 ? 1 : 0;
            events.push({ type: 'LOAN_SEIZED', playerId: player.id, tileIndex: seized.tileIndex });
            addLog(
              state,
              `⚖️ SATGAS SITA ASET! ${seizedTile.name} milik ${player.name} disita negara karena gagal bayar Dana Talangan!`,
            );
          } else {
            const paidCash = Math.min(player.cash, accrued);
            player.cash -= paidCash;
            player.loanAmount = 0;
            if (paidCash > 0) {
              events.push({ type: 'CASH_CHANGED', playerId: player.id, delta: -paidCash, reason: 'Sita Kas Dana Talangan' });
            }
          }
        }
      }
    }
  }

  resolveLanding(state, events, player, diceTotal, overrides);
}

function applyCardEffect(
  state: GameState,
  events: GameEvent[],
  player: PlayerState,
  card: CardDef,
  diceTotal: number,
): void {
  const nextAfter = state.extraRollPending && !player.inJail ? 'WAITING_ROLL' : 'TURN_END';
  const eff = card.effect;

  switch (eff.type) {
    case 'GAIN_CASH': {
      player.cash += eff.amount;
      events.push({ type: 'CASH_CHANGED', playerId: player.id, delta: eff.amount, reason: card.title });
      finishActionToNextPhase(state);
      return;
    }
    case 'PAY_CASH': {
      const paid = chargePlayer(state, events, player.id, null, eff.amount, card.title, nextAfter, true);
      if (paid) finishActionToNextPhase(state);
      return;
    }
    case 'FREE_JAIL': {
      player.freeJailCards += 1;
      finishActionToNextPhase(state);
      return;
    }
    case 'GO_TO_JAIL': {
      sendToJail(state, events, player, card.title);
      return;
    }
    case 'MOVE_TO': {
      movePlayerTo(state, events, player, eff.tileIndex, eff.collectStart, diceTotal);
      return;
    }
    case 'MOVE_RELATIVE': {
      const from = player.position;
      const to = (from + eff.steps + 40) % 40;
      player.position = to;
      events.push({ type: 'PLAYER_MOVED', playerId: player.id, from, to, passedStart: false, backward: eff.steps < 0 });
      resolveLanding(state, events, player, diceTotal);
      return;
    }
    case 'MOVE_NEAREST_TRANSPORT': {
      const nextTransport =
        TRANSPORT_TILES.find((idx) => idx > player.position) ?? TRANSPORT_TILES[0];
      movePlayerTo(state, events, player, nextTransport, true, diceTotal, {
        transportMultiplier: eff.rentMultiplier,
      });
      return;
    }
    case 'MOVE_NEAREST_UTILITY': {
      const nextUtil = UTILITY_TILES.find((idx) => idx > player.position) ?? UTILITY_TILES[0];
      movePlayerTo(state, events, player, nextUtil, true, diceTotal, {
        utilityDiceMultiplier: eff.diceMultiplier,
      });
      return;
    }
    case 'COLLECT_FROM_ALL': {
      let collected = 0;
      const pendingDebts: DebtState[] = [];
      for (const other of state.players) {
        if (other.id === player.id || other.bankrupt) continue;
        if (other.cash >= eff.amount) {
          other.cash -= eff.amount;
          collected += eff.amount;
          events.push({ type: 'CASH_CHANGED', playerId: other.id, delta: -eff.amount, reason: card.title });
        } else {
          pendingDebts.push({
            debtorId: other.id,
            creditorId: player.id,
            amount: eff.amount,
            reason: card.title,
            returnPhase: nextAfter,
          });
        }
      }
      if (collected > 0) {
        player.cash += collected;
        events.push({ type: 'CASH_CHANGED', playerId: player.id, delta: collected, reason: card.title });
      }
      if (pendingDebts.length > 0) {
        const [first, ...rest] = pendingDebts;
        state.debt = { ...first, pendingDebts: rest.length > 0 ? rest : undefined };
        state.phase = 'DEBT_RESOLUTION';
        events.push({ type: 'DEBT_STARTED', debt: { ...state.debt } });
        const firstDebtor = state.players.find((p) => p.id === first.debtorId);
        addLog(
          state,
          `${firstDebtor?.name ?? 'Pemain'} kekurangan saldo untuk membayar ${formatRupiah(first.amount)} (${card.title}).`,
        );
      } else {
        finishActionToNextPhase(state);
      }
      return;
    }
    case 'PAY_ALL_PLAYERS': {
      const others = state.players.filter((p) => p.id !== player.id && !p.bankrupt);
      const total = others.length * eff.amount;
      if (total <= 0) {
        finishActionToNextPhase(state);
        return;
      }
      const paid = chargePlayer(state, events, player.id, null, total, card.title, nextAfter, false, {
        creditors: others.map((o) => ({ playerId: o.id, amount: eff.amount })),
      });
      if (paid) finishActionToNextPhase(state);
      return;
    }
    case 'REPAIRS': {
      let houses = 0;
      let hotels = 0;
      for (const prop of Object.values(state.properties)) {
        if (prop.ownerId !== player.id) continue;
        if (prop.houses === 5) hotels += 1;
        else houses += prop.houses;
      }
      const total = houses * eff.perHouse + hotels * eff.perHotel;
      if (total > 0) {
        const paid = chargePlayer(state, events, player.id, null, total, card.title, nextAfter, true);
        if (paid) finishActionToNextPhase(state);
      } else {
        finishActionToNextPhase(state);
      }
      return;
    }
  }
}

function resolveAuctionNow(state: GameState, events: GameEvent[]): void {
  const auction = state.auction;
  if (!auction) return;

  const tile = BOARD_TILES[auction.tileIndex];
  if (auction.highestBidderId) {
    const winner = state.players.find((p) => p.id === auction.highestBidderId)!;
    winner.cash -= auction.currentBid;
    state.properties[auction.tileIndex].ownerId = winner.id;
    events.push({
      type: 'AUCTION_ENDED',
      tileIndex: auction.tileIndex,
      winnerId: winner.id,
      amount: auction.currentBid,
    });
    events.push({
      type: 'CASH_CHANGED',
      playerId: winner.id,
      delta: -auction.currentBid,
      reason: `Menang Lelang ${tile.name}`,
    });
    addLog(state, `🔨 ${winner.name} memenangkan lelang ${tile.name} seharga ${formatRupiah(auction.currentBid)}!`);
  } else {
    events.push({ type: 'AUCTION_ENDED', tileIndex: auction.tileIndex, winnerId: null, amount: 0 });
    addLog(state, `Lelang ${tile.name} berakhir tanpa penawar.`);
  }

  state.auction = null;
  state.pendingTileIndex = null;
  finishActionToNextPhase(state);
}

function advanceTurn(state: GameState, events: GameEvent[]): void {
  const prevIdx = state.currentPlayerIndex;
  const total = state.players.length;
  let nextIdx = (prevIdx + 1) % total;
  let safety = 0;
  while (state.players[nextIdx].bankrupt && safety < total) {
    nextIdx = (nextIdx + 1) % total;
    safety++;
  }
  if (nextIdx <= prevIdx) {
    state.roundNumber = (state.roundNumber ?? 1) + 1;
    if (state.maxRounds && state.roundNumber > state.maxRounds) {
      state.roundNumber = state.maxRounds;
      finalizeGameByNetWorth(state, events, `${state.maxRounds} ronde Express Party selesai`);
      return;
    }
    // Tick & spawn Dynamic Nusantara World Events every 3 rounds
    if (state.activeEvent) {
      state.activeEvent.remainingRounds -= 1;
      if (state.activeEvent.remainingRounds <= 0) {
        addLog(state, `Event "${state.activeEvent.title}" telah berakhir.`);
        state.activeEvent = null;
      }
    }
    // Tick Oligarki Coalitions & Escalating Inflation ("Peraturan Menteri Baru")
    if (isOligarkiMode(state)) {
      if (state.coalitions && state.coalitions.length > 0) {
        const surviving = [];
        for (const c of state.coalitions) {
          c.remainingRounds -= 1;
          if (c.remainingRounds > 0) {
            surviving.push(c);
          } else {
            const pA = state.players.find((p) => p.id === c.playerIds[0]);
            const pB = state.players.find((p) => p.id === c.playerIds[1]);
            addLog(state, `🤝 Masa Koalisi ${pA?.name ?? 'Pemain'} & ${pB?.name ?? 'Pemain'} telah berakhir.`);
          }
        }
        state.coalitions = surviving;
      }
      if ((state.roundNumber ?? 1) >= 5 && ((state.roundNumber ?? 1) - 5) % 3 === 0) {
        const nextInfl = Math.min(2.5, Number(((state.inflationMultiplier ?? 1) + 0.25).toFixed(2)));
        if (nextInfl > (state.inflationMultiplier ?? 1)) {
          state.inflationMultiplier = nextInfl;
          addLog(
            state,
            `📜 PERATURAN MENTERI BARU (Ronde ${state.roundNumber}): Tarif Sewa & Pajak naik menjadi ${nextInfl.toFixed(2)}×!`,
          );
        }
      }
    }
    if (state.houseRules.nusantaraEvents && !state.activeEvent && state.roundNumber >= 3 && state.roundNumber % 3 === 0) {
      const pool = isOligarkiMode(state) ? OLIGARKI_EVENT_POOL : NUSANTARA_EVENT_POOL;
      const rEv = nextInt(state.rngSeed, 0, pool.length - 1);
      state.rngSeed = rEv.nextSeed;
      const evId = pool[rEv.value];
      let targetGroup: ColorGroup | undefined;
      if (evId === 'booming_pariwisata') {
        const rGrp = nextInt(state.rngSeed, 0, ALL_COLOR_GROUPS.length - 1);
        state.rngSeed = rGrp.nextSeed;
        targetGroup = ALL_COLOR_GROUPS[rGrp.value];
      }
      const worldEv = createWorldEvent(evId, targetGroup);
      state.activeEvent = worldEv;
      events.push({ type: 'WORLD_EVENT_STARTED', event: { ...worldEv } });
      addLog(state, `📣 EVENT NUSANTARA: ${worldEv.title} — ${worldEv.description}`);

      if (evId === 'tahun_pemilu') {
        for (const p of state.players) {
          if (p.bankrupt) continue;
          p.cash += 1_000_000;
          events.push({ type: 'CASH_CHANGED', playerId: p.id, delta: 1_000_000, reason: 'Bansos Tahun Pemilu' });
        }
      } else if (evId === 'razia_kpk') {
        for (const p of state.players) {
          if (p.bankrupt || (p.corruption ?? 0) < 50) continue;
          const fine = Math.min(p.cash, 1_000_000);
          if (fine > 0) {
            p.cash -= fine;
            if (state.houseRules.freeParkingPot) state.freeParkingPot += fine;
            events.push({ type: 'CASH_CHANGED', playerId: p.id, delta: -fine, reason: 'Denda Razia Audit KPK' });
            addLog(state, `🚨 Razia KPK: ${p.name} (Korupsi ${p.corruption}) didenda ${formatRupiah(fine)}!`);
          }
        }
      }
    }
  }
  // Refund any unsettled side bets if turn ends without a roll
  if (state.sideBets && state.sideBets.length > 0) {
    for (const bet of state.sideBets) {
      const bettor = state.players.find((p) => p.id === bet.bettorId);
      if (bettor && !bettor.bankrupt) {
        bettor.cash += bet.amount;
      }
    }
    state.sideBets = [];
  }
  state.currentPlayerIndex = nextIdx;
  state.turnNumber += 1;
  state.phase = 'WAITING_ROLL';
  state.hasRolledThisTurn = false;
  state.extraRollPending = false;
  state.pendingTileIndex = null;
  state.pendingCardChoices = null;
  state.pendingTakeover = null;
  state.pendingTakeoverOffer = null;
  state.pendingMagnetDice = null;
  state.pendingCoalitionProposal = null;
  state.usedMudikTravelThisTurn = false;
  state.usedDirtyTrickThisTurn = false;
  state.lastCard = null;
  state.tradeProposalsThisTurn = 0;
  state.players[nextIdx].consecutiveDoubles = 0;

  events.push({
    type: 'TURN_CHANGED',
    nextPlayerId: state.players[nextIdx].id,
    turnNumber: state.turnNumber,
  });
}

function executeBankruptcy(
  state: GameState,
  events: GameEvent[],
  debtorId: string,
  creditorId: string | null,
  settling = false,
): void {
  const debtor = state.players.find((p) => p.id === debtorId)!;
  const housesPerHotel = getHousesPerHotel(state);
  const currentDebt = state.debt;
  const pendingDebts = currentDebt?.pendingDebts ? [...currentDebt.pendingDebts] : [];
  const returnPhase = currentDebt?.returnPhase ?? 'TURN_END';
  const multiCreditors = currentDebt?.creditors;
  debtor.bankrupt = true;

  if (creditorId) {
    const creditor = state.players.find((p) => p.id === creditorId)!;
    if (debtor.cash > 0) {
      creditor.cash += debtor.cash;
      events.push({ type: 'CASH_CHANGED', playerId: creditorId, delta: debtor.cash, reason: 'Aset Bangkrut' });
      debtor.cash = 0;
    }
    creditor.freeJailCards += debtor.freeJailCards;
    debtor.freeJailCards = 0;

    let buildingResale = 0;
    for (const prop of Object.values(state.properties)) {
      if (prop.ownerId !== debtorId) continue;
      if (prop.houses > 0) {
        const tile = BOARD_TILES[prop.tileIndex];
        const units = prop.houses === 5 ? housesPerHotel + 1 : prop.houses;
        if (tile?.houseCost) {
          buildingResale += Math.floor(units * tile.houseCost * 0.5);
        }
        if (prop.houses === 5) state.bankHotels += 1;
        else state.bankHouses += prop.houses;
        prop.houses = 0;
      }
      prop.ownerId = creditorId;
    }
    if (buildingResale > 0) {
      creditor.cash += buildingResale;
      events.push({
        type: 'CASH_CHANGED',
        playerId: creditorId,
        delta: buildingResale,
        reason: 'Likuidasi Bangunan Bangkrut',
      });
    }
    addLog(state, `💸 ${debtor.name} bangkrut! Seluruh aset berpindah ke ${creditor.name}.`);
  } else {
    if (multiCreditors && multiCreditors.length > 0 && debtor.cash > 0) {
      const aliveCreds = multiCreditors.filter((c) => {
        const pl = state.players.find((x) => x.id === c.playerId);
        return Boolean(pl && !pl.bankrupt);
      });
      if (aliveCreds.length > 0) {
        const share = Math.floor(debtor.cash / aliveCreds.length);
        if (share > 0) {
          for (const c of aliveCreds) {
            const pl = state.players.find((x) => x.id === c.playerId)!;
            pl.cash += share;
            events.push({ type: 'CASH_CHANGED', playerId: c.playerId, delta: share, reason: currentDebt?.reason ?? 'Aset Bangkrut' });
          }
        }
      }
    }
    debtor.cash = 0;
    const returnedCards = debtor.freeJailCards;
    debtor.freeJailCards = 0;
    for (let i = 0; i < returnedCards; i++) returnFreeJailCardToDeck(state);
    for (const prop of Object.values(state.properties)) {
      if (prop.ownerId !== debtorId) continue;
      if (prop.houses > 0) {
        if (prop.houses === 5) state.bankHotels += 1;
        else state.bankHouses += Math.min(housesPerHotel, prop.houses);
        prop.houses = 0;
      }
      prop.ownerId = null;
      prop.mortgaged = false;
    }
    addLog(state, `💸 ${debtor.name} bangkrut ke Bank! Seluruh propertinya kembali kosong.`);
  }

  state.debt = null;
  if (state.coalitions && state.coalitions.length > 0) {
    state.coalitions = state.coalitions.filter((c) => c.playerIds[0] !== debtorId && c.playerIds[1] !== debtorId);
  }
  events.push({ type: 'PLAYER_BANKRUPT', playerId: debtorId, creditorId });

  if (settling) return;
  const ended = checkWinCondition(state, events, true);
  if (!ended) {
    if (pendingDebts.length > 0) {
      const [nextDebt, ...rest] = pendingDebts;
      state.debt = { ...nextDebt, pendingDebts: rest.length > 0 ? rest : undefined };
      state.phase = 'DEBT_RESOLUTION';
      events.push({ type: 'DEBT_STARTED', debt: { ...state.debt } });
    } else if (debtorId !== state.players[state.currentPlayerIndex]?.id) {
      state.phase = returnPhase;
      finishActionToNextPhase(state);
    } else {
      advanceTurn(state, events);
    }
  }
}

function settleSideBets(
  state: GameState,
  events: GameEvent[],
  rollerId: string,
  isDouble: boolean,
  eventsStartIdx: number,
): void {
  if (!state.sideBets || state.sideBets.length === 0) return;
  const rollEvents = events.slice(eventsStartIdx);
  const didPay = rollEvents.some(
    (e) =>
      (e.type === 'RENT_PAID' && e.fromPlayerId === rollerId) ||
      (e.type === 'CASH_CHANGED' && e.playerId === rollerId && e.delta < 0 && !e.reason.includes('Beli')),
  );
  const didJail = rollEvents.some((e) => e.type === 'SENT_TO_JAIL' && e.playerId === rollerId);

  const multipliers: Record<'pay' | 'double' | 'jail', number> = {
    pay: 2.2,
    double: 3.5,
    jail: 5.0,
  };

  const pendingBets = state.sideBets;
  state.sideBets = [];

  for (const bet of pendingBets) {
    const bettor = state.players.find((p) => p.id === bet.bettorId);
    if (!bettor || bettor.bankrupt) continue;
    const won =
      (bet.betType === 'pay' && didPay) ||
      (bet.betType === 'double' && isDouble) ||
      (bet.betType === 'jail' && didJail);
    if (won) {
      const payout = Math.round((bet.amount * multipliers[bet.betType]) / 10_000) * 10_000;
      bettor.cash += payout;
      events.push({
        type: 'CASH_CHANGED',
        playerId: bettor.id,
        delta: payout,
        reason: `Menang Taruhan Netizen (${bet.betType})`,
      });
      events.push({ type: 'SIDE_BET_SETTLED', bettorId: bettor.id, betType: bet.betType, won: true, delta: payout });
      addLog(state, `📺 Taruhan Netizen: ${bettor.name} menang tebak ${bet.betType.toUpperCase()} (+${formatRupiah(payout)})!`);
    } else {
      events.push({ type: 'SIDE_BET_SETTLED', bettorId: bettor.id, betType: bet.betType, won: false, delta: -bet.amount });
    }
  }
}

function resolveTakeoverNow(state: GameState, events: GameEvent[], defended: boolean): void {
  const tk = state.pendingTakeover;
  if (!tk) return;
  const tile = BOARD_TILES[tk.tileIndex];
  const prop = state.properties[tk.tileIndex];
  const attacker = state.players.find((p) => p.id === tk.attackerId)!;
  const defender = state.players.find((p) => p.id === tk.defenderId)!;

  if (defended && defender.cash >= tk.defendCost) {
    defender.cash -= tk.defendCost;
    if (state.houseRules.freeParkingPot) state.freeParkingPot += tk.defendCost;
    events.push({
      type: 'CASH_CHANGED',
      playerId: defender.id,
      delta: -tk.defendCost,
      reason: `Banding Sengketa ${tile.name}`,
    });
    events.push({
      type: 'TAKEOVER_RESOLVED',
      tileIndex: tk.tileIndex,
      attackerId: attacker.id,
      defenderId: defender.id,
      defended: true,
      amount: tk.defendCost,
    });
    addLog(
      state,
      `⚖️ ${defender.name} menang banding dan mempertahankan ${tile.name} (biaya pengacara ${formatRupiah(tk.defendCost)})!`,
    );
  } else {
    // Attacker seizes the property!
    const paidAmount = Math.min(attacker.cash, tk.offerAmount);
    attacker.cash -= paidAmount;
    defender.cash += paidAmount;
    prop.ownerId = attacker.id;
    prop.mortgaged = false;
    prop.pungliBoostUntilTurn = undefined;
    addCorruption(attacker, 25);
    events.push({
      type: 'CASH_CHANGED',
      playerId: attacker.id,
      delta: -paidAmount,
      reason: `Sertifikat Ganda ${tile.name}`,
    });
    events.push({
      type: 'CASH_CHANGED',
      playerId: defender.id,
      delta: paidAmount,
      reason: `Kompensasi Sengketa ${tile.name}`,
    });
    events.push({
      type: 'TAKEOVER_RESOLVED',
      tileIndex: tk.tileIndex,
      attackerId: attacker.id,
      defenderId: defender.id,
      defended: false,
      amount: paidAmount,
    });
    addLog(
      state,
      `📜 SERTIFIKAT GANDA SUKSES! ${attacker.name} merampas ${tile.name} dari ${defender.name} (${formatRupiah(paidAmount)}, +25 Korupsi)!`,
    );
  }

  state.pendingTakeover = null;
  state.pendingTakeoverOffer = null;
  state.phase = tk.returnPhase;
  finishActionToNextPhase(state);
}

function liquidateDebt(state: GameState, debtorId: string, settling = false): ActionResult {
  let working = state;
  const allEvents: GameEvent[] = [];

  // 1. Sell houses/hotels starting from cheapest houseCost
  for (let guard = 0; guard < 200; guard++) {
    const d = working.players.find((p) => p.id === debtorId)!;
    if (!working.debt || d.cash >= working.debt.amount) break;

    const sellable = Object.values(working.properties)
      .filter((pr) => pr.ownerId === debtorId && pr.houses > 0 && canSellHouse(working, debtorId, pr.tileIndex).ok)
      .sort((a, b) => (BOARD_TILES[a.tileIndex].houseCost ?? 0) - (BOARD_TILES[b.tileIndex].houseCost ?? 0));

    if (sellable.length > 0) {
      const r = applyAction(working, { type: 'SELL_HOUSE', playerId: debtorId, tileIndex: sellable[0].tileIndex });
      if (r.error) break;
      working = r.state;
      allEvents.push(...r.events);
      continue;
    }

    // 2. Mortgage cheapest unmortgaged property (skipping groups that still have buildings)
    const mortgageable = Object.values(working.properties)
      .filter((pr) => {
        if (pr.ownerId !== debtorId || pr.mortgaged || pr.houses > 0) return false;
        const t = BOARD_TILES[pr.tileIndex];
        if (t?.group && COLOR_GROUP_TILES[t.group].some((idx) => working.properties[idx].houses > 0)) {
          return false;
        }
        return true;
      })
      .sort((a, b) => (BOARD_TILES[a.tileIndex].price ?? 0) - (BOARD_TILES[b.tileIndex].price ?? 0));

    if (mortgageable.length > 0) {
      const r = applyAction(working, {
        type: 'MORTGAGE_PROPERTY',
        playerId: debtorId,
        tileIndex: mortgageable[0].tileIndex,
      });
      if (r.error) break;
      working = r.state;
      allEvents.push(...r.events);
      continue;
    }
    break;
  }

  const dAfter = working.players.find((p) => p.id === debtorId)!;
  if (working.debt && dAfter.cash >= working.debt.amount) {
    const payRes = applyAction(working, { type: 'PAY_DEBT', playerId: debtorId });
    return { state: payRes.state, events: [...allEvents, ...payRes.events] };
  }

  executeBankruptcy(working, allEvents, debtorId, working.debt!.creditorId, settling);
  return { state: working, events: allEvents };
}

export function applyAction(prevState: GameState, action: GameAction): ActionResult {
  if (prevState.phase === 'GAME_OVER') {
    return { state: prevState, events: [], error: 'Permainan sudah berakhir.' };
  }

  const state = cloneState(prevState);
  const events: GameEvent[] = [];
  const currentPlayer = state.players[state.currentPlayerIndex];
  const now =
    'now' in action && typeof action.now === 'number' && Number.isFinite(action.now)
      ? action.now
      : Date.now();

  switch (action.type) {
    case 'ROLL_DICE': {
      if (state.phase !== 'WAITING_ROLL') {
        return { state: prevState, events: [], error: 'Bukan fase lempar dadu.' };
      }
      if (currentPlayer.id !== action.playerId) {
        return { state: prevState, events: [], error: 'Bukan giliran pemain ini.' };
      }

      let d1: number;
      let d2: number;
      if (action.forcedDice) {
        if (
          !Array.isArray(action.forcedDice) ||
          action.forcedDice.length !== 2 ||
          !Number.isSafeInteger(action.forcedDice[0]) ||
          !Number.isSafeInteger(action.forcedDice[1]) ||
          action.forcedDice[0] < 1 ||
          action.forcedDice[0] > 6 ||
          action.forcedDice[1] < 1 ||
          action.forcedDice[1] > 6
        ) {
          return { state: prevState, events: [], error: 'Nilai dadu tidak valid.' };
        }
        [d1, d2] = action.forcedDice;
      } else {
        const r1 = nextInt(state.rngSeed, 1, 6);
        const r2 = nextInt(r1.nextSeed, 1, 6);
        state.rngSeed = r2.nextSeed;
        d1 = r1.value;
        d2 = r2.value;
      }

      const isDouble = d1 === d2;
      const total = d1 + d2;
      const rollEventStart = events.length;
      state.lastDice = [d1, d2];
      state.hasRolledThisTurn = true;
      state.lastCard = null;
      state.pendingTakeoverOffer = null;
      events.push({
        type: 'DICE_ROLLED',
        playerId: currentPlayer.id,
        dice: [d1, d2],
        isDouble,
        rollId: action.actionId,
      });

      if (currentPlayer.inJail) {
        if (isDouble) {
          currentPlayer.inJail = false;
          currentPlayer.jailTurns = 0;
          currentPlayer.consecutiveDoubles = 0;
          state.extraRollPending = false; // Exiting jail on doubles grants NO extra roll
          events.push({ type: 'LEFT_JAIL', playerId: currentPlayer.id, method: 'doubles' });
          addLog(state, `${currentPlayer.name} lempar dadu kembar [${d1}+${d2}] dan bebas dari Penjara!`);
          const target = (currentPlayer.position + total) % 40;
          movePlayerTo(state, events, currentPlayer, target, true, total);
          settleSideBets(state, events, currentPlayer.id, isDouble, rollEventStart);
          return { state, events };
        }

        currentPlayer.jailTurns += 1;
        if (currentPlayer.jailTurns >= 3) {
          currentPlayer.inJail = false;
          currentPlayer.jailTurns = 0;
          events.push({ type: 'LEFT_JAIL', playerId: currentPlayer.id, method: 'fine' });
          addLog(state, `${currentPlayer.name} gagal 3x di Penjara, wajib bayar denda ${formatRupiah(JAIL_FINE)}.`);
          const paid = chargePlayer(
            state,
            events,
            currentPlayer.id,
            null,
            JAIL_FINE,
            'Denda Penjara',
            'TURN_END',
            true,
            { pendingMoveTotal: total },
          );
          if (paid) {
            const target = (currentPlayer.position + total) % 40;
            movePlayerTo(state, events, currentPlayer, target, true, total);
          }
          settleSideBets(state, events, currentPlayer.id, isDouble, rollEventStart);
          return { state, events };
        }

        addLog(state, `${currentPlayer.name} belum dapat dadu kembar [${d1}+${d2}], tetap di Penjara.`);
        state.phase = 'TURN_END';
        settleSideBets(state, events, currentPlayer.id, isDouble, rollEventStart);
        return { state, events };
      }

      if (isDouble) {
        currentPlayer.consecutiveDoubles += 1;
        if (currentPlayer.consecutiveDoubles >= 3) {
          sendToJail(state, events, currentPlayer, '3x Dadu Kembar Berturut-turut');
          settleSideBets(state, events, currentPlayer.id, isDouble, rollEventStart);
          return { state, events };
        }
        state.extraRollPending = true;
      } else {
        currentPlayer.consecutiveDoubles = 0;
        state.extraRollPending = false;
      }

      // Oligarki: Target OTT rolling total 7 triggers Penggerebekan OTT!
      if (isOligarkiMode(state) && (currentPlayer.corruption ?? 0) >= 100 && total === 7) {
        const fine = Math.max(1_000_000, Math.round((currentPlayer.cash * 0.2) / 10_000) * 10_000);
        const actualFine = Math.min(currentPlayer.cash, fine);
        currentPlayer.cash -= actualFine;
        currentPlayer.corruption = 0;
        if (state.houseRules.freeParkingPot) state.freeParkingPot += actualFine;
        events.push({ type: 'CASH_CHANGED', playerId: currentPlayer.id, delta: -actualFine, reason: 'Penggerebekan OTT KPK' });
        events.push({ type: 'OTT_BUST', playerId: currentPlayer.id, fine: actualFine });
        addLog(
          state,
          `🚨 KENA OTT KPK! ${currentPlayer.name} lempar dadu 7 saat berstatus Target OTT — denda ${formatRupiah(actualFine)} & masuk Rutan!`,
        );
        sendToJail(state, events, currentPlayer, 'Penggerebekan OTT KPK (Dadu 7)');
        settleSideBets(state, events, currentPlayer.id, isDouble, rollEventStart);
        return { state, events };
      }

      // Oligarki: Studi Banding (Dadu Magnet ±1) pauses before movement so player can shift -1 / 0 / +1
      if (isOligarkiMode(state) && currentPlayer.hasMagnetReady) {
        currentPlayer.hasMagnetReady = false;
        state.pendingMagnetDice = [d1, d2];
        state.phase = 'AWAITING_MAGNET';
        addLog(state, `✈️ Studi Banding aktif! ${currentPlayer.name} boleh geser hasil dadu [${total}] sebanyak -1 / 0 / +1 petak.`);
        return { state, events };
      }

      const target = (currentPlayer.position + total) % 40;
      movePlayerTo(state, events, currentPlayer, target, true, total);
      settleSideBets(state, events, currentPlayer.id, isDouble, rollEventStart);
      return { state, events };
    }

    case 'PAY_JAIL_FINE': {
      if (state.phase !== 'WAITING_ROLL' || currentPlayer.id !== action.playerId) {
        return { state: prevState, events: [], error: 'Tidak bisa membayar denda penjara sekarang.' };
      }
      if (!currentPlayer.inJail) {
        return { state: prevState, events: [], error: 'Pemain tidak sedang di penjara.' };
      }
      const isFreeWayang = Boolean(
        state.houseRules.tokenSkills && currentPlayer.token === 'wayang' && !currentPlayer.usedWayangEscape,
      );
      if (!isFreeWayang && currentPlayer.cash < JAIL_FINE) {
        return { state: prevState, events: [], error: 'Saldo tidak cukup untuk membayar denda penjara.' };
      }
      if (isFreeWayang) {
        currentPlayer.usedWayangEscape = true;
      } else {
        currentPlayer.cash -= JAIL_FINE;
        if (state.houseRules.freeParkingPot) state.freeParkingPot += JAIL_FINE;
        events.push({ type: 'CASH_CHANGED', playerId: currentPlayer.id, delta: -JAIL_FINE, reason: 'Denda Penjara' });
      }
      currentPlayer.inJail = false;
      currentPlayer.jailTurns = 0;
      events.push({ type: 'LEFT_JAIL', playerId: currentPlayer.id, method: isFreeWayang ? 'card' : 'fine' });
      addLog(
        state,
        isFreeWayang
          ? `🎭 Skill Wayang: ${currentPlayer.name} lolos dari Penjara GRATIS (1× per game)!`
          : `${currentPlayer.name} membayar ${formatRupiah(JAIL_FINE)} untuk keluar Penjara.`,
      );
      return { state, events };
    }

    case 'USE_JAIL_CARD': {
      if (state.phase !== 'WAITING_ROLL' || currentPlayer.id !== action.playerId) {
        return { state: prevState, events: [], error: 'Tidak bisa memakai kartu penjara sekarang.' };
      }
      if (!currentPlayer.inJail || currentPlayer.freeJailCards <= 0) {
        return { state: prevState, events: [], error: 'Tidak memiliki kartu Bebas Penjara.' };
      }
      currentPlayer.freeJailCards -= 1;
      returnFreeJailCardToDeck(state);
      currentPlayer.inJail = false;
      currentPlayer.jailTurns = 0;
      events.push({ type: 'LEFT_JAIL', playerId: currentPlayer.id, method: 'card' });
      addLog(state, `${currentPlayer.name} menggunakan Surat Bebas Penjara!`);
      return { state, events };
    }

    case 'BUY_PROPERTY': {
      if (state.phase !== 'AWAITING_BUY_DECISION' || currentPlayer.id !== action.playerId) {
        return { state: prevState, events: [], error: 'Bukan fase beli properti.' };
      }
      const tileIndex = state.pendingTileIndex;
      if (tileIndex === null) return { state: prevState, events: [], error: 'Tidak ada properti tertunda.' };
      const tile = BOARD_TILES[tileIndex];
      const price = tile.price ?? 0;
      if (currentPlayer.cash < price) {
        return { state: prevState, events: [], error: 'Saldo tidak cukup untuk membeli properti ini.' };
      }
      currentPlayer.cash -= price;
      state.properties[tileIndex].ownerId = currentPlayer.id;
      state.pendingTileIndex = null;
      events.push({ type: 'PROPERTY_BOUGHT', playerId: currentPlayer.id, tileIndex, price });
      events.push({ type: 'CASH_CHANGED', playerId: currentPlayer.id, delta: -price, reason: `Beli ${tile.name}` });
      addLog(state, `${currentPlayer.name} membeli ${tile.name} seharga ${formatRupiah(price)}.`);
      finishActionToNextPhase(state);
      return { state, events };
    }

    case 'DECLINE_PROPERTY': {
      if (state.phase !== 'AWAITING_BUY_DECISION' || currentPlayer.id !== action.playerId) {
        return { state: prevState, events: [], error: 'Bukan fase beli properti.' };
      }
      const tileIndex = state.pendingTileIndex;
      if (tileIndex === null) return { state: prevState, events: [], error: 'Tidak ada properti tertunda.' };
      const tile = BOARD_TILES[tileIndex];

      if (state.houseRules.noAuction) {
        state.pendingTileIndex = null;
        addLog(state, `${currentPlayer.name} melewatkan ${tile.name} (Mode Tanpa Lelang).`);
        finishActionToNextPhase(state);
        return { state, events };
      }

      state.phase = 'AUCTION';
      state.auction = {
        tileIndex,
        currentBid: 0,
        highestBidderId: null,
        passedPlayerIds: [],
        startedAt: now,
        expiresAt: now + AUCTION_INITIAL_MS,
      };
      events.push({ type: 'AUCTION_STARTED', tileIndex });
      addLog(state, `🔨 Lelang ${tile.name} dimulai!`);
      return { state, events };
    }

    case 'PLACE_BID': {
      if (state.phase !== 'AUCTION' || !state.auction) {
        return { state: prevState, events: [], error: 'Tidak ada lelang aktif.' };
      }
      const bidder = state.players.find((p) => p.id === action.playerId);
      if (!bidder || bidder.bankrupt) {
        return { state: prevState, events: [], error: 'Penawar tidak valid.' };
      }
      if (state.auction.passedPlayerIds.includes(bidder.id)) {
        return { state: prevState, events: [], error: 'Kamu sudah mundur dari lelang ini.' };
      }
      if (state.auction.highestBidderId === bidder.id) {
        return { state: prevState, events: [], error: 'Kamu sudah penawar tertinggi.' };
      }
      const minBid =
        state.auction.highestBidderId === null
          ? AUCTION_START_BID
          : state.auction.currentBid + AUCTION_MIN_INCREMENT;
      if (!Number.isSafeInteger(action.amount)) {
        return { state: prevState, events: [], error: 'Nominal tawaran tidak valid.' };
      }
      if (action.amount < minBid) {
        return { state: prevState, events: [], error: `Tawaran minimal ${formatRupiah(minBid)}.` };
      }
      if (bidder.cash < action.amount) {
        return { state: prevState, events: [], error: 'Saldo tidak cukup untuk tawaran ini.' };
      }

      state.auction.currentBid = action.amount;
      state.auction.highestBidderId = bidder.id;
      state.auction.expiresAt = now + AUCTION_RESET_MS;
      events.push({ type: 'AUCTION_BID', playerId: bidder.id, amount: action.amount });
      addLog(state, `${bidder.name} menawar ${formatRupiah(action.amount)}!`);

      // Auto-resolve if all other active players have already passed
      const activeCount = getActivePlayers(state).length;
      if (state.auction.passedPlayerIds.length >= activeCount - 1) {
        resolveAuctionNow(state, events);
      }
      return { state, events };
    }

    case 'PASS_AUCTION': {
      if (state.phase !== 'AUCTION' || !state.auction) {
        return { state: prevState, events: [], error: 'Tidak ada lelang aktif.' };
      }
      const player = state.players.find((p) => p.id === action.playerId);
      if (!player || player.bankrupt) {
        return { state: prevState, events: [], error: 'Pemain tidak valid.' };
      }
      if (state.auction.highestBidderId === player.id) {
        return { state: prevState, events: [], error: 'Penawar tertinggi tidak bisa mundur.' };
      }
      if (!state.auction.passedPlayerIds.includes(player.id)) {
        state.auction.passedPlayerIds.push(player.id);
      }

      const alive = getActivePlayers(state);
      const remaining = alive.filter((p) => !state.auction!.passedPlayerIds.includes(p.id));
      if (
        remaining.length === 0 ||
        (remaining.length === 1 && state.auction.highestBidderId === remaining[0].id)
      ) {
        resolveAuctionNow(state, events);
      }
      return { state, events };
    }

    case 'RESOLVE_AUCTION': {
      if (state.phase !== 'AUCTION' || !state.auction) {
        return { state: prevState, events: [], error: 'Tidak ada lelang aktif.' };
      }
      resolveAuctionNow(state, events);
      return { state, events };
    }

    case 'BUILD_HOUSE': {
      const check = canBuildHouse(state, action.playerId, action.tileIndex);
      if (!check.ok) return { state: prevState, events: [], error: check.reason };

      const tile = BOARD_TILES[action.tileIndex];
      const prop = state.properties[action.tileIndex];
      const player = state.players.find((p) => p.id === action.playerId)!;
      const housesPerHotel = getHousesPerHotel(state);
      const isHotelUpgrade = prop.houses === housesPerHotel;
      const buildCost = getEffectiveHouseCost(state, player.id, tile.index);

      player.cash -= buildCost;
      if (isHotelUpgrade) {
        prop.houses = 5;
        state.bankHotels -= 1;
        state.bankHouses += housesPerHotel;
      } else {
        prop.houses += 1;
        state.bankHouses -= 1;
      }

      events.push({ type: 'HOUSE_BUILT', playerId: player.id, tileIndex: tile.index, houses: prop.houses });
      events.push({
        type: 'CASH_CHANGED',
        playerId: player.id,
        delta: -buildCost,
        reason: isHotelUpgrade ? `Bangun Hotel di ${tile.name}` : `Bangun Rumah di ${tile.name}`,
      });
      addLog(
        state,
        `🏗️ ${player.name} membangun ${isHotelUpgrade ? 'Hotel' : `Rumah #${prop.houses}`} di ${tile.name}.`,
      );
      return { state, events };
    }

    case 'SELL_HOUSE': {
      const check = canSellHouse(state, action.playerId, action.tileIndex);
      if (!check.ok) return { state: prevState, events: [], error: check.reason };

      const tile = BOARD_TILES[action.tileIndex];
      const prop = state.properties[action.tileIndex];
      const player = state.players.find((p) => p.id === action.playerId)!;
      const housesPerHotel = getHousesPerHotel(state);
      let refund = Math.floor(tile.houseCost! * 0.5);

      if (prop.houses === 5) {
        const targetHouses =
          state.bankHouses >= housesPerHotel
            ? housesPerHotel
            : Math.min(housesPerHotel, Math.max(0, state.bankHouses));
        const soldUnits = housesPerHotel + 1 - targetHouses;
        refund = Math.floor(tile.houseCost! * 0.5 * soldUnits);
        prop.houses = targetHouses;
        state.bankHotels += 1;
        state.bankHouses -= targetHouses;
      } else {
        prop.houses -= 1;
        state.bankHouses += 1;
      }

      player.cash += refund;
      events.push({ type: 'HOUSE_SOLD', playerId: player.id, tileIndex: tile.index, houses: prop.houses });
      events.push({ type: 'CASH_CHANGED', playerId: player.id, delta: refund, reason: `Jual Bangunan ${tile.name}` });
      addLog(state, `${player.name} menjual bangunan di ${tile.name} (+${formatRupiah(refund)}).`);
      return { state, events };
    }

    case 'MORTGAGE_PROPERTY': {
      const tile = BOARD_TILES[action.tileIndex];
      const prop = state.properties[action.tileIndex];
      const player = state.players.find((p) => p.id === action.playerId);
      const isDebtOwner = state.phase === 'DEBT_RESOLUTION' && state.debt?.debtorId === action.playerId;
      const isActiveTurn =
        currentPlayer.id === action.playerId && (state.phase === 'WAITING_ROLL' || state.phase === 'TURN_END');

      if (!player || (!isActiveTurn && !isDebtOwner)) {
        return { state: prevState, events: [], error: 'Tidak bisa menggadaikan properti sekarang.' };
      }
      if (!tile || !prop || prop.ownerId !== player.id || prop.mortgaged) {
        return { state: prevState, events: [], error: 'Properti tidak bisa digadai.' };
      }
      if (tile.group && COLOR_GROUP_TILES[tile.group].some((idx) => state.properties[idx].houses > 0)) {
        return { state: prevState, events: [], error: 'Jual semua bangunan di grup warna ini sebelum menggadai.' };
      }

      const mortgageValue = Math.floor((tile.price ?? 0) * 0.5);
      prop.mortgaged = true;
      player.cash += mortgageValue;
      events.push({ type: 'PROPERTY_MORTGAGED', playerId: player.id, tileIndex: tile.index });
      events.push({ type: 'CASH_CHANGED', playerId: player.id, delta: mortgageValue, reason: `Gadai ${tile.name}` });
      addLog(state, `${player.name} menggadaikan ${tile.name} (+${formatRupiah(mortgageValue)}).`);
      return { state, events };
    }

    case 'UNMORTGAGE_PROPERTY': {
      const tile = BOARD_TILES[action.tileIndex];
      const prop = state.properties[action.tileIndex];
      const player = state.players.find((p) => p.id === action.playerId);

      if (
        !player ||
        currentPlayer.id !== action.playerId ||
        (state.phase !== 'WAITING_ROLL' && state.phase !== 'TURN_END')
      ) {
        return { state: prevState, events: [], error: 'Tidak bisa menebus properti sekarang.' };
      }
      if (!tile || !prop || prop.ownerId !== player.id || !prop.mortgaged) {
        return { state: prevState, events: [], error: 'Properti tidak sedang digadai.' };
      }
      const unmortgageCost = getUnmortgageCost(tile.price ?? 0);
      if (player.cash < unmortgageCost) {
        return { state: prevState, events: [], error: `Butuh ${formatRupiah(unmortgageCost)} untuk menebus.` };
      }

      prop.mortgaged = false;
      player.cash -= unmortgageCost;
      events.push({ type: 'PROPERTY_UNMORTGAGED', playerId: player.id, tileIndex: tile.index });
      events.push({ type: 'CASH_CHANGED', playerId: player.id, delta: -unmortgageCost, reason: `Tebus ${tile.name}` });
      addLog(state, `${player.name} menebus hipotek ${tile.name} (-${formatRupiah(unmortgageCost)}).`);
      return { state, events };
    }

    case 'PROPOSE_TRADE': {
      if (currentPlayer.id !== action.playerId) {
        return { state: prevState, events: [], error: 'Hanya pemain aktif yang bisa mengajukan trade.' };
      }
      if (state.phase !== 'WAITING_ROLL' && state.phase !== 'TURN_END') {
        return { state: prevState, events: [], error: 'Trade hanya bisa diajukan sebelum lempar dadu atau di akhir giliran.' };
      }
      if (state.tradeProposalsThisTurn >= MAX_TRADE_PROPOSALS_PER_TURN) {
        return { state: prevState, events: [], error: 'Batas maksimal 3 tawaran trade per giliran.' };
      }
      const target = state.players.find((p) => p.id === action.toPlayerId);
      if (!target || target.bankrupt || target.id === currentPlayer.id) {
        return { state: prevState, events: [], error: 'Target trade tidak valid.' };
      }

      const valid = validateTradeAssets(
        state,
        currentPlayer,
        target,
        action.offerCash,
        action.offerProperties,
        action.offerJailCards,
        action.requestCash,
        action.requestProperties,
        action.requestJailCards,
      );
      if (!valid.ok) return { state: prevState, events: [], error: valid.reason };

      const offer = {
        id: `trade_${state.turnNumber}_${state.tradeProposalsThisTurn + 1}`,
        fromPlayerId: currentPlayer.id,
        toPlayerId: target.id,
        offerCash: action.offerCash,
        offerProperties: [...action.offerProperties],
        offerJailCards: action.offerJailCards,
        requestCash: action.requestCash,
        requestProperties: [...action.requestProperties],
        requestJailCards: action.requestJailCards,
        counterCount: 0,
        createdAt: now,
        expiresAt: now + TRADE_TIMEOUT_MS,
      };
      state.activeTrade = offer;
      state.tradeProposalsThisTurn += 1;
      state.phase = 'TRADE_PENDING';
      events.push({ type: 'TRADE_PROPOSED', offer });
      addLog(state, `🤝 ${currentPlayer.name} mengajukan tawaran trade ke ${target.name}.`);
      return { state, events };
    }

    case 'COUNTER_TRADE': {
      if (state.phase !== 'TRADE_PENDING' || !state.activeTrade) {
        return { state: prevState, events: [], error: 'Tidak ada trade aktif.' };
      }
      if (state.activeTrade.toPlayerId !== action.playerId) {
        return { state: prevState, events: [], error: 'Hanya penerima tawaran yang bisa counter-offer.' };
      }
      if (state.activeTrade.counterCount >= 1) {
        return { state: prevState, events: [], error: 'Counter-offer hanya diizinkan 1 kali per negosiasi.' };
      }
      const fromPlayer = state.players.find((p) => p.id === action.playerId)!;
      const toPlayer = state.players.find((p) => p.id === state.activeTrade!.fromPlayerId)!;

      const valid = validateTradeAssets(
        state,
        fromPlayer,
        toPlayer,
        action.offerCash,
        action.offerProperties,
        action.offerJailCards,
        action.requestCash,
        action.requestProperties,
        action.requestJailCards,
      );
      if (!valid.ok) return { state: prevState, events: [], error: valid.reason };

      const counterOffer = {
        ...state.activeTrade,
        fromPlayerId: fromPlayer.id,
        toPlayerId: toPlayer.id,
        offerCash: action.offerCash,
        offerProperties: [...action.offerProperties],
        offerJailCards: action.offerJailCards,
        requestCash: action.requestCash,
        requestProperties: [...action.requestProperties],
        requestJailCards: action.requestJailCards,
        counterCount: state.activeTrade.counterCount + 1,
        expiresAt: now + TRADE_TIMEOUT_MS,
      };
      state.activeTrade = counterOffer;
      events.push({ type: 'TRADE_PROPOSED', offer: counterOffer });
      addLog(state, `🔄 ${fromPlayer.name} mengirim counter-offer ke ${toPlayer.name}.`);
      return { state, events };
    }

    case 'ACCEPT_TRADE': {
      if (state.phase !== 'TRADE_PENDING' || !state.activeTrade) {
        return { state: prevState, events: [], error: 'Tidak ada trade aktif.' };
      }
      if (state.activeTrade.toPlayerId !== action.playerId) {
        return { state: prevState, events: [], error: 'Hanya penerima tawaran yang bisa menerima.' };
      }
      const offer = state.activeTrade;
      const from = state.players.find((p) => p.id === offer.fromPlayerId)!;
      const to = state.players.find((p) => p.id === offer.toPlayerId)!;

      from.cash = from.cash - offer.offerCash + offer.requestCash;
      to.cash = to.cash - offer.requestCash + offer.offerCash;
      from.freeJailCards = from.freeJailCards - offer.offerJailCards + offer.requestJailCards;
      to.freeJailCards = to.freeJailCards - offer.requestJailCards + offer.offerJailCards;

      for (const idx of offer.offerProperties) state.properties[idx].ownerId = to.id;
      for (const idx of offer.requestProperties) state.properties[idx].ownerId = from.id;

      state.activeTrade = null;
      state.phase = state.hasRolledThisTurn ? 'TURN_END' : 'WAITING_ROLL';
      events.push({ type: 'TRADE_ACCEPTED', offer });
      addLog(state, `✅ Kesepakatan trade antara ${from.name} & ${to.name} berhasil!`);
      return { state, events };
    }

    case 'REJECT_TRADE': {
      if (state.phase !== 'TRADE_PENDING' || !state.activeTrade) {
        return { state: prevState, events: [], error: 'Tidak ada trade aktif.' };
      }
      if (
        state.activeTrade.toPlayerId !== action.playerId &&
        state.activeTrade.fromPlayerId !== action.playerId
      ) {
        return { state: prevState, events: [], error: 'Tidak berhak menolak trade ini.' };
      }
      const offerId = state.activeTrade.id;
      state.activeTrade = null;
      state.phase = state.hasRolledThisTurn ? 'TURN_END' : 'WAITING_ROLL';
      events.push({ type: 'TRADE_REJECTED', offerId });
      addLog(state, `❌ Tawaran trade ditolak.`);
      return { state, events };
    }

    case 'PAY_DEBT': {
      if (state.phase !== 'DEBT_RESOLUTION' || !state.debt || state.debt.debtorId !== action.playerId) {
        return { state: prevState, events: [], error: 'Tidak ada utang aktif.' };
      }
      const debtor = state.players.find((p) => p.id === action.playerId)!;
      if (debtor.cash < state.debt.amount) {
        return { state: prevState, events: [], error: 'Saldo masih belum cukup untuk melunasi utang.' };
      }
      const {
        creditorId,
        creditors,
        addToFreeParking,
        pendingMoveTotal,
        pendingDebts,
        rentTileIndex,
        rentDetail,
        amount,
        reason,
        returnPhase,
      } = state.debt;
      debtor.cash -= amount;
      events.push({ type: 'CASH_CHANGED', playerId: debtor.id, delta: -amount, reason });
      if (creditors && creditors.length > 0) {
        for (const c of creditors) {
          const creditor = state.players.find((p) => p.id === c.playerId);
          if (creditor && !creditor.bankrupt) {
            creditor.cash += c.amount;
            events.push({ type: 'CASH_CHANGED', playerId: c.playerId, delta: c.amount, reason });
          }
        }
      } else if (creditorId) {
        const creditor = state.players.find((p) => p.id === creditorId);
        if (creditor && !creditor.bankrupt) {
          creditor.cash += amount;
          events.push({ type: 'CASH_CHANGED', playerId: creditorId, delta: amount, reason });
          if (rentTileIndex !== undefined) {
            const rentTile = BOARD_TILES[rentTileIndex];
            events.push({
              type: 'RENT_PAID',
              fromPlayerId: debtor.id,
              toPlayerId: creditorId,
              tileIndex: rentTileIndex,
              amount,
              detail: rentDetail,
            });
            addLog(
              state,
              `${debtor.name} melunasi sewa ${rentTile?.name ?? ''} sebesar ${formatRupiah(amount)} ke ${creditor.name}.`,
            );
          }
        }
      } else if (addToFreeParking && state.houseRules.freeParkingPot) {
        state.freeParkingPot += amount;
      }
      if (rentTileIndex === undefined) {
        addLog(state, `${debtor.name} berhasil melunasi utang ${formatRupiah(amount)}.`);
      }
      if (pendingDebts && pendingDebts.length > 0) {
        const [nextDebt, ...rest] = pendingDebts;
        state.debt = { ...nextDebt, pendingDebts: rest.length > 0 ? rest : undefined };
        state.phase = 'DEBT_RESOLUTION';
        events.push({ type: 'DEBT_STARTED', debt: { ...state.debt } });
        return { state, events };
      }
      state.debt = null;
      if (pendingMoveTotal && pendingMoveTotal > 0) {
        state.phase = returnPhase;
        const target = (debtor.position + pendingMoveTotal) % 40;
        movePlayerTo(state, events, debtor, target, true, pendingMoveTotal);
        return { state, events };
      }
      state.phase = returnPhase;
      if (returnPhase === 'WAITING_ROLL') {
        state.extraRollPending = false;
        state.hasRolledThisTurn = false;
      }
      return { state, events };
    }

    case 'AUTO_LIQUIDATE_DEBT': {
      if (state.phase !== 'DEBT_RESOLUTION' || !state.debt || state.debt.debtorId !== action.playerId) {
        return { state: prevState, events: [], error: 'Tidak ada utang aktif.' };
      }
      return liquidateDebt(state, action.playerId);
    }

    case 'DECLARE_BANKRUPTCY': {
      if (state.phase !== 'DEBT_RESOLUTION' || !state.debt || state.debt.debtorId !== action.playerId) {
        return { state: prevState, events: [], error: 'Tidak dalam fase penyelesaian utang.' };
      }
      executeBankruptcy(state, events, action.playerId, state.debt.creditorId);
      return { state, events };
    }

    case 'END_TURN': {
      if (state.phase !== 'TURN_END' || currentPlayer.id !== action.playerId) {
        return { state: prevState, events: [], error: 'Belum bisa mengakhiri giliran.' };
      }
      advanceTurn(state, events);
      return { state, events };
    }

    case 'FINISH_BY_NET_WORTH': {
      let finalState = state;
      if (state.phase === 'DEBT_RESOLUTION' && state.debt) {
        // Settle only obligations already incurred. A jail fine must not start another move.
        const debts = [state.debt, ...(state.debt.pendingDebts ?? [])];
        for (const debt of debts) {
          finalState.phase = 'DEBT_RESOLUTION';
          finalState.debt = { ...debt, pendingDebts: undefined, pendingMoveTotal: undefined };
          const result = liquidateDebt(finalState, debt.debtorId, true);
          finalState = result.state;
          events.push(...result.events);
        }
      }
      finalizeGameByNetWorth(finalState, events, action.reason ?? 'Waktu Express Party selesai');
      return { state: finalState, events };
    }

    case 'CHOOSE_CARD': {
      if (state.phase !== 'CHOOSE_CARD' || currentPlayer.id !== action.playerId || !state.pendingCardChoices) {
        return { state: prevState, events: [], error: 'Tidak ada pilihan kartu yang tertunda.' };
      }
      const [c1, c2] = state.pendingCardChoices;
      const chosen = c1.id === action.cardId ? c1 : c2.id === action.cardId ? c2 : null;
      if (!chosen) return { state: prevState, events: [], error: 'Kartu pilihan tidak valid.' };
      const discarded = chosen.id === c1.id ? c2 : c1;

      const deck = chosen.deck === 'dana_umum' ? state.danaUmumDeck : state.kesempatanDeck;
      deck.push(discarded.id);
      if (chosen.effect.type !== 'FREE_JAIL') {
        deck.push(chosen.id);
      }

      const diceTotal = state.pendingCardDiceTotal ?? 7;
      state.pendingCardChoices = null;
      state.pendingCardDiceTotal = undefined;
      state.lastCard = chosen;
      events.push({ type: 'CARD_DRAWN', playerId: currentPlayer.id, card: chosen });
      addLog(state, `🎋 ${currentPlayer.name} memilih kartu "${chosen.title}".`);
      applyCardEffect(state, events, currentPlayer, chosen, diceTotal);
      return { state, events };
    }

    case 'GARUDA_REROLL': {
      if (!canUseGarudaReroll(state, action.playerId)) {
        return { state: prevState, events: [], error: 'Skill Garuda belum siap digunakan.' };
      }
      currentPlayer.lastGarudaRerollTurn = state.turnNumber;
      state.pendingTileIndex = null;
      state.phase = 'WAITING_ROLL';
      state.hasRolledThisTurn = false;
      state.extraRollPending = false;
      addLog(state, `🦅 Skill Garuda: ${currentPlayer.name} mengaktifkan Sayap Kedua untuk lempar dadu ulang!`);
      return applyAction(state, {
        type: 'ROLL_DICE',
        playerId: currentPlayer.id,
        forcedDice: action.forcedDice,
        now: action.now,
      });
    }

    case 'FAST_TRAVEL_TRANSPORT': {
      if (
        state.activeEvent?.id !== 'festival_mudik' ||
        state.usedMudikTravelThisTurn ||
        currentPlayer.id !== action.playerId ||
        (state.phase !== 'WAITING_ROLL' && state.phase !== 'TURN_END')
      ) {
        return { state: prevState, events: [], error: 'Lompat cepat Mudik tidak tersedia sekarang.' };
      }
      if (
        !TRANSPORT_TILES.includes(currentPlayer.position as (typeof TRANSPORT_TILES)[number]) ||
        !TRANSPORT_TILES.includes(action.targetTileIndex as (typeof TRANSPORT_TILES)[number]) ||
        action.targetTileIndex === currentPlayer.position
      ) {
        return { state: prevState, events: [], error: 'Harus berada di petak Transportasi milikmu dan pilih tujuan lain.' };
      }
      if (
        state.properties[currentPlayer.position]?.ownerId !== currentPlayer.id ||
        state.properties[action.targetTileIndex]?.ownerId !== currentPlayer.id
      ) {
        return { state: prevState, events: [], error: 'Kedua petak Transportasi harus milikmu sendiri.' };
      }
      const from = currentPlayer.position;
      currentPlayer.position = action.targetTileIndex;
      state.usedMudikTravelThisTurn = true;
      events.push({ type: 'PLAYER_MOVED', playerId: currentPlayer.id, from, to: action.targetTileIndex, passedStart: false });
      addLog(
        state,
        `🚆 Festival Mudik: ${currentPlayer.name} melesat cepat ke ${BOARD_TILES[action.targetTileIndex].name}!`,
      );
      return { state, events };
    }

    case 'AWARD_BONUS_CASH': {
      const winner = state.players.find((p) => p.id === action.playerId);
      if (!winner || winner.bankrupt || !Number.isSafeInteger(action.amount) || action.amount <= 0) {
        return { state: prevState, events: [], error: 'Hadiah bonus tidak valid.' };
      }
      const capped = Math.min(action.amount, 5_000_000);
      winner.cash += capped;
      events.push({ type: 'CASH_CHANGED', playerId: winner.id, delta: capped, reason: action.reason });
      addLog(state, `🎊 ${winner.name} memenangkan ${action.reason} (+${formatRupiah(capped)})!`);
      return { state, events };
    }

    // =========================================================================
    // MODE OLIGARKI: PERANG ANGGARAN NUSANTARA ACTIONS
    // =========================================================================
    case 'USE_DIRTY_TRICK': {
      if (!isOligarkiMode(state)) {
        return { state: prevState, events: [], error: 'Lobi Gelap hanya tersedia di Mode Oligarki.' };
      }
      if (currentPlayer.id !== action.playerId || (state.phase !== 'WAITING_ROLL' && state.phase !== 'TURN_END')) {
        return { state: prevState, events: [], error: 'Tidak bisa memakai Lobi Gelap saat ini.' };
      }
      if (state.usedDirtyTrickThisTurn) {
        return { state: prevState, events: [], error: 'Maksimal 1 manuver Lobi Gelap per giliran.' };
      }
      const def = DIRTY_TRICK_DEFS.find((d) => d.id === action.trickId);
      if (!def) return { state: prevState, events: [], error: 'Manuver Lobi Gelap tidak dikenal.' };
      const curRound = state.roundNumber ?? 1;
      const readyRound = currentPlayer.dirtyTrickCooldowns?.[def.id] ?? 0;
      if (curRound < readyRound) {
        return { state: prevState, events: [], error: `${def.shortName} masih cooldown hingga Ronde ${readyRound}.` };
      }

      // Resolve targetPlayerId for vendetta / coalition discounts
      let effectiveTargetPlayerId = action.targetPlayerId;
      if (def.id === 'proyek_mangkrak' && action.targetTileIndex !== undefined) {
        effectiveTargetPlayerId = state.properties[action.targetTileIndex]?.ownerId ?? undefined;
      }
      const cost = getDirtyTrickCost(state, currentPlayer.id, def.id, effectiveTargetPlayerId);
      if (currentPlayer.cash < cost) {
        return { state: prevState, events: [], error: `Saldo tidak cukup (butuh ${formatRupiah(cost)}).` };
      }

      if (def.id === 'kriminalisasi') {
        const victim = state.players.find((p) => p.id === action.targetPlayerId);
        if (!victim || victim.id === currentPlayer.id || victim.bankrupt || victim.inJail) {
          return { state: prevState, events: [], error: 'Target Kriminalisasi tidak valid atau sudah di Rutan.' };
        }
        currentPlayer.cash -= cost;
        addCorruption(currentPlayer, def.corruptionGain);
        if (currentPlayer.vendettaAgainstId === victim.id) currentPlayer.vendettaAgainstId = null;
        events.push({ type: 'CASH_CHANGED', playerId: currentPlayer.id, delta: -cost, reason: def.shortName });
        // Send victim to Rutan without disrupting current player's turn phase!
        victim.position = 10;
        victim.inJail = true;
        victim.jailTurns = 0;
        victim.consecutiveDoubles = 0;
        events.push({ type: 'SENT_TO_JAIL', playerId: victim.id, reason: `Surat Panggilan dari ${currentPlayer.name}` });
        if ((victim.corruption ?? 0) >= 100) {
          currentPlayer.cash += OTT_BOUNTY_AMOUNT;
          victim.corruption = 0;
          events.push({ type: 'CASH_CHANGED', playerId: currentPlayer.id, delta: OTT_BOUNTY_AMOUNT, reason: `Bonus Pelapor OTT (${victim.name})` });
          events.push({ type: 'OTT_BUST', playerId: victim.id, fine: 0, bountyWinnerId: currentPlayer.id });
        }
        addLog(state, `🚨 LOBI GELAP: ${currentPlayer.name} mengirim Surat Panggilan — ${victim.name} langsung masuk Rutan!`);
      } else if (def.id === 'proyek_mangkrak') {
        const idx = action.targetTileIndex;
        if (idx === undefined || !state.properties[idx]) {
          return { state: prevState, events: [], error: 'Pilih petak bangunan lawan yang valid.' };
        }
        const prop = state.properties[idx];
        const tile = BOARD_TILES[idx];
        if (!prop.ownerId || prop.ownerId === currentPlayer.id || prop.houses <= 0) {
          return { state: prevState, events: [], error: 'Target tidak memiliki bangunan lawan untuk disegel.' };
        }
        if (prop.shieldedUntilRound && curRound <= prop.shieldedUntilRound) {
          return { state: prevState, events: [], error: `${tile.name} dilindungi Bekingan Orang Dalam!` };
        }
        currentPlayer.cash -= cost;
        addCorruption(currentPlayer, def.corruptionGain);
        if (currentPlayer.vendettaAgainstId === prop.ownerId) currentPlayer.vendettaAgainstId = null;
        events.push({ type: 'CASH_CHANGED', playerId: currentPlayer.id, delta: -cost, reason: def.shortName });
        const housesPerHotel = getHousesPerHotel(state);
        if (prop.houses === 5) {
          state.bankHotels += 1;
          prop.houses = housesPerHotel;
          state.bankHouses = Math.max(0, state.bankHouses - housesPerHotel);
        } else {
          prop.houses -= 1;
          state.bankHouses += 1;
        }
        events.push({ type: 'HOUSE_SOLD', playerId: prop.ownerId, tileIndex: idx, houses: prop.houses });
        addLog(state, `🚧 PROYEK MANGKRAK! ${currentPlayer.name} menyegel & merobohkan bangunan di ${tile.name}!`);
      } else if (def.id === 'revisi_tarif') {
        const grp = action.targetGroup;
        if (!grp || !COLOR_GROUP_TILES[grp]) {
          return { state: prevState, events: [], error: 'Pilih blok warna milikmu untuk Revisi Tarif.' };
        }
        const ownedInGrp = COLOR_GROUP_TILES[grp].filter((i) => state.properties[i]?.ownerId === currentPlayer.id);
        if (ownedInGrp.length === 0) {
          return { state: prevState, events: [], error: 'Kamu belum memiliki properti di blok warna ini.' };
        }
        currentPlayer.cash -= cost;
        addCorruption(currentPlayer, def.corruptionGain);
        events.push({ type: 'CASH_CHANGED', playerId: currentPlayer.id, delta: -cost, reason: def.shortName });
        const untilTurn = state.turnNumber + state.players.filter((p) => !p.bankrupt).length;
        for (const i of ownedInGrp) {
          state.properties[i].pungliBoostUntilTurn = untilTurn;
        }
        addLog(
          state,
          `📈 REVISI TARIF & PUNGLI 3×! ${currentPlayer.name} menaikkan sewa blok ${COLOR_GROUP_REGION_LABEL[grp]} 3× lipat selama 1 putaran!`,
        );
      } else if (def.id === 'studi_banding') {
        if (state.phase !== 'WAITING_ROLL' || currentPlayer.inJail) {
          return { state: prevState, events: [], error: 'Studi Banding hanya bisa diaktifkan sebelum lempar dadu (di luar Rutan).' };
        }
        if (currentPlayer.hasMagnetReady) {
          return { state: prevState, events: [], error: 'Studi Banding sudah aktif untuk lemparan ini.' };
        }
        currentPlayer.cash -= cost;
        addCorruption(currentPlayer, def.corruptionGain);
        currentPlayer.hasMagnetReady = true;
        events.push({ type: 'CASH_CHANGED', playerId: currentPlayer.id, delta: -cost, reason: def.shortName });
        addLog(state, `✈️ STUDI BANDING: ${currentPlayer.name} mengaktifkan Dadu Magnet (±1 petak) untuk lemparan ini!`);
      } else if (def.id === 'bekingan') {
        const grp = action.targetGroup;
        if (!grp || !COLOR_GROUP_TILES[grp]) {
          return { state: prevState, events: [], error: 'Pilih blok warna milikmu untuk Bekingan.' };
        }
        const ownedInGrp = COLOR_GROUP_TILES[grp].filter((i) => state.properties[i]?.ownerId === currentPlayer.id);
        if (ownedInGrp.length === 0) {
          return { state: prevState, events: [], error: 'Kamu belum memiliki properti di blok warna ini.' };
        }
        currentPlayer.cash -= cost;
        addCorruption(currentPlayer, def.corruptionGain);
        events.push({ type: 'CASH_CHANGED', playerId: currentPlayer.id, delta: -cost, reason: def.shortName });
        for (const i of ownedInGrp) {
          state.properties[i].shieldedUntilRound = curRound + 2;
        }
        addLog(
          state,
          `🛡️ BEKINGAN ORANG DALAM! Blok ${COLOR_GROUP_REGION_LABEL[grp]} milik ${currentPlayer.name} kebal hukum selama 2 ronde!`,
        );
      }

      currentPlayer.dirtyTrickCooldowns = {
        ...(currentPlayer.dirtyTrickCooldowns ?? {}),
        [def.id]: curRound + def.cooldownRounds,
      };
      state.usedDirtyTrickThisTurn = true;
      events.push({
        type: 'DIRTY_TRICK_USED',
        playerId: currentPlayer.id,
        trickId: def.id,
        targetPlayerId: action.targetPlayerId,
        targetTileIndex: action.targetTileIndex,
        targetGroup: action.targetGroup,
      });
      return { state, events };
    }

    case 'CHOOSE_MAGNET_SHIFT': {
      if (state.phase !== 'AWAITING_MAGNET' || currentPlayer.id !== action.playerId || !state.pendingMagnetDice) {
        return { state: prevState, events: [], error: 'Tidak ada pilihan Dadu Magnet yang aktif.' };
      }
      if (action.shift !== -1 && action.shift !== 0 && action.shift !== 1) {
        return { state: prevState, events: [], error: 'Geser Dadu Magnet harus -1, 0, atau +1.' };
      }
      const [d1, d2] = state.pendingMagnetDice;
      const isDouble = d1 === d2;
      const adjustedTotal = Math.max(1, d1 + d2 + action.shift);
      state.pendingMagnetDice = null;
      const eventStart = events.length;
      const target = (currentPlayer.position + adjustedTotal) % 40;
      addLog(
        state,
        `✈️ Studi Banding: ${currentPlayer.name} menggeser dadu (${action.shift >= 0 ? `+${action.shift}` : action.shift}) → maju ${adjustedTotal} petak ke ${BOARD_TILES[target].name}!`,
      );
      movePlayerTo(state, events, currentPlayer, target, true, adjustedTotal);
      settleSideBets(state, events, currentPlayer.id, isDouble, eventStart);
      return { state, events };
    }

    case 'INITIATE_TAKEOVER': {
      if (!isOligarkiMode(state)) {
        return { state: prevState, events: [], error: 'Sertifikat Ganda hanya tersedia di Mode Oligarki.' };
      }
      const offer = state.pendingTakeoverOffer;
      if (
        !offer ||
        currentPlayer.id !== action.playerId ||
        offer.tileIndex !== action.tileIndex ||
        (state.phase !== 'TURN_END' && state.phase !== 'WAITING_ROLL')
      ) {
        return { state: prevState, events: [], error: 'Tidak ada properti yang bisa diklaim Sertifikat Ganda sekarang.' };
      }
      if (currentPlayer.cash < offer.offerAmount) {
        return { state: prevState, events: [], error: `Kas tidak cukup (butuh ${formatRupiah(offer.offerAmount)}).` };
      }
      const takeover = {
        tileIndex: offer.tileIndex,
        attackerId: currentPlayer.id,
        defenderId: offer.ownerId,
        offerAmount: offer.offerAmount,
        defendCost: offer.defendCost,
        expiresAt: now + TAKEOVER_TIMEOUT_MS,
        returnPhase: state.phase,
      };
      state.pendingTakeover = takeover;
      state.pendingTakeoverOffer = null;
      state.phase = 'AWAITING_TAKEOVER';
      events.push({ type: 'TAKEOVER_STARTED', takeover: { ...takeover } });
      const defender = state.players.find((p) => p.id === offer.ownerId);
      addLog(
        state,
        `📜 SIDANG SENGKETA! ${currentPlayer.name} mengklaim Sertifikat Ganda atas ${BOARD_TILES[offer.tileIndex].name} milik ${defender?.name ?? 'Lawan'}!`,
      );
      return { state, events };
    }

    case 'RESPOND_TAKEOVER': {
      const tk = state.pendingTakeover;
      if (state.phase !== 'AWAITING_TAKEOVER' || !tk || tk.defenderId !== action.playerId) {
        return { state: prevState, events: [], error: 'Tidak ada sidang sengketa untukmu.' };
      }
      resolveTakeoverNow(state, events, action.defend);
      return { state, events };
    }

    case 'RESOLVE_TAKEOVER': {
      if (state.phase !== 'AWAITING_TAKEOVER' || !state.pendingTakeover) {
        return { state: prevState, events: [], error: 'Tidak ada sidang sengketa yang aktif.' };
      }
      resolveTakeoverNow(state, events, false);
      return { state, events };
    }

    case 'TAKE_LOAN': {
      if (!isOligarkiMode(state)) {
        return { state: prevState, events: [], error: 'Dana Talangan hanya tersedia di Mode Oligarki.' };
      }
      const borrower = state.players.find((p) => p.id === action.playerId);
      if (!borrower || borrower.bankrupt) {
        return { state: prevState, events: [], error: 'Pemain tidak valid.' };
      }
      if (action.amount !== 3_000_000 && action.amount !== 5_000_000) {
        return { state: prevState, events: [], error: 'Nominal Dana Talangan hanya Rp 3 jt atau Rp 5 jt.' };
      }
      if ((borrower.loanAmount ?? 0) > 0) {
        return { state: prevState, events: [], error: 'Lunasi Dana Talangan sebelumnya dulu.' };
      }
      borrower.cash += action.amount;
      borrower.loanAmount = action.amount;
      borrower.loanLapsLeft = 2;
      addCorruption(borrower, 10);
      events.push({ type: 'CASH_CHANGED', playerId: borrower.id, delta: action.amount, reason: 'Cairkan Dana Talangan' });
      addLog(
        state,
        `🏦 ${borrower.name} mencairkan Dana Talangan ${formatRupiah(action.amount)} (bunga +25%/putaran, jatuh tempo 2 putaran)!`,
      );
      return { state, events };
    }

    case 'REPAY_LOAN': {
      if (!isOligarkiMode(state)) {
        return { state: prevState, events: [], error: 'Dana Talangan hanya tersedia di Mode Oligarki.' };
      }
      const borrower = state.players.find((p) => p.id === action.playerId);
      const debtAmt = borrower?.loanAmount ?? 0;
      if (!borrower || borrower.bankrupt || debtAmt <= 0) {
        return { state: prevState, events: [], error: 'Kamu tidak memiliki Dana Talangan aktif.' };
      }
      if (borrower.cash < debtAmt) {
        return { state: prevState, events: [], error: `Kas belum cukup untuk melunasi ${formatRupiah(debtAmt)}.` };
      }
      borrower.cash -= debtAmt;
      borrower.loanAmount = 0;
      borrower.loanLapsLeft = 0;
      events.push({ type: 'CASH_CHANGED', playerId: borrower.id, delta: -debtAmt, reason: 'Pelunasan Dana Talangan' });
      addLog(state, `🏦 ${borrower.name} melunasi Dana Talangan sebesar ${formatRupiah(debtAmt)}!`);
      return { state, events };
    }

    case 'PROPOSE_COALITION': {
      if (!isOligarkiMode(state)) {
        return { state: prevState, events: [], error: 'Koalisi Gemuk hanya tersedia di Mode Oligarki.' };
      }
      if (currentPlayer.id !== action.playerId || (state.phase !== 'WAITING_ROLL' && state.phase !== 'TURN_END')) {
        return { state: prevState, events: [], error: 'Hanya bisa mengajukan Koalisi pada giliranmu.' };
      }
      const target = state.players.find((p) => p.id === action.targetPlayerId);
      if (!target || target.id === currentPlayer.id || target.bankrupt) {
        return { state: prevState, events: [], error: 'Target koalisi tidak valid.' };
      }
      if (getPlayerCoalition(state, currentPlayer.id) || getPlayerCoalition(state, target.id)) {
        return { state: prevState, events: [], error: 'Salah satu pemain sudah berada dalam Koalisi.' };
      }
      if (state.pendingCoalitionProposal) {
        return { state: prevState, events: [], error: 'Masih ada tawaran Koalisi yang menunggu.' };
      }
      state.pendingCoalitionProposal = { fromPlayerId: currentPlayer.id, toPlayerId: target.id };
      addLog(state, `🤝 ${currentPlayer.name} mengajak ${target.name} membentuk Koalisi Gemuk (${COALITION_ROUNDS} ronde)!`);
      return { state, events };
    }

    case 'RESPOND_COALITION': {
      const prop = state.pendingCoalitionProposal;
      if (!prop || prop.toPlayerId !== action.playerId) {
        return { state: prevState, events: [], error: 'Tidak ada tawaran Koalisi untukmu.' };
      }
      const fromPl = state.players.find((p) => p.id === prop.fromPlayerId);
      const toPl = state.players.find((p) => p.id === prop.toPlayerId);
      state.pendingCoalitionProposal = null;
      if (action.accept && fromPl && toPl && !fromPl.bankrupt && !toPl.bankrupt) {
        const pair: [string, string] = [fromPl.id, toPl.id];
        state.coalitions = [...(state.coalitions ?? []), { playerIds: pair, remainingRounds: COALITION_ROUNDS }];
        events.push({ type: 'COALITION_FORMED', playerIds: pair });
        addLog(
          state,
          `🤝 KOALISI GEMUK TERBENTUK! ${fromPl.name} & ${toPl.name} bebas sewa & diskon 20% Lobi Gelap (${COALITION_ROUNDS} ronde)!`,
        );
      } else {
        addLog(state, `🤝 ${toPl?.name ?? 'Pemain'} menolak ajakan Koalisi dari ${fromPl?.name ?? 'Pemain'}.`);
      }
      return { state, events };
    }

    case 'BETRAY_COALITION': {
      if (!isOligarkiMode(state)) {
        return { state: prevState, events: [], error: 'Pecah Kongsi hanya tersedia di Mode Oligarki.' };
      }
      const coal = getPlayerCoalition(state, action.playerId);
      if (!coal) {
        return { state: prevState, events: [], error: 'Kamu tidak sedang dalam Koalisi.' };
      }
      const betrayer = state.players.find((p) => p.id === action.playerId)!;
      const victimId = coal.playerIds[0] === action.playerId ? coal.playerIds[1] : coal.playerIds[0];
      const victim = state.players.find((p) => p.id === victimId)!;
      if (betrayer.bankrupt || victim.bankrupt) {
        return { state: prevState, events: [], error: 'Koalisi sudah tidak valid.' };
      }

      const stolen = Math.min(3_000_000, Math.min(victim.cash, Math.round((victim.cash * 0.2) / 10_000) * 10_000));
      victim.cash -= stolen;
      betrayer.cash += stolen;
      addCorruption(betrayer, 30);
      victim.vendettaAgainstId = betrayer.id;
      state.coalitions = (state.coalitions ?? []).filter((c) => c !== coal);

      if (stolen > 0) {
        events.push({ type: 'CASH_CHANGED', playerId: victim.id, delta: -stolen, reason: `Dikhianati ${betrayer.name}` });
        events.push({ type: 'CASH_CHANGED', playerId: betrayer.id, delta: stolen, reason: 'Dana Koalisi (Pecah Kongsi)' });
      }
      events.push({ type: 'COALITION_BETRAYED', betrayerId: betrayer.id, victimId: victim.id, stolenAmount: stolen });
      addLog(
        state,
        `🗡️ PECAH KONGSI! ${betrayer.name} mengkhianati ${victim.name} & bawa kabur ${formatRupiah(stolen)}! ${victim.name} masuk mode 🔥 OPOSISI DENDAM (diskon 50% Lobi Gelap)!`,
      );
      return { state, events };
    }

    case 'PLACE_SIDE_BET': {
      if (!isOligarkiMode(state)) {
        return { state: prevState, events: [], error: 'Taruhan Netizen hanya tersedia di Mode Oligarki.' };
      }
      if (state.phase !== 'WAITING_ROLL' || state.hasRolledThisTurn) {
        return { state: prevState, events: [], error: 'Taruhan hanya bisa dipasang sebelum pemain aktif lempar dadu.' };
      }
      if (action.playerId === currentPlayer.id) {
        return { state: prevState, events: [], error: 'Tidak bisa bertaruh pada lemparan dadumu sendiri.' };
      }
      const bettor = state.players.find((p) => p.id === action.playerId);
      if (!bettor || bettor.bankrupt) {
        return { state: prevState, events: [], error: 'Pemain tidak valid.' };
      }
      if ((state.sideBets ?? []).some((b) => b.bettorId === bettor.id)) {
        return { state: prevState, events: [], error: 'Kamu sudah memasang Taruhan Netizen untuk giliran ini.' };
      }
      if (bettor.cash < SIDE_BET_STAKE) {
        return { state: prevState, events: [], error: `Kas kurang untuk taruhan ${formatRupiah(SIDE_BET_STAKE)}.` };
      }
      bettor.cash -= SIDE_BET_STAKE;
      state.sideBets = [...(state.sideBets ?? []), { bettorId: bettor.id, betType: action.betType, amount: SIDE_BET_STAKE }];
      events.push({ type: 'CASH_CHANGED', playerId: bettor.id, delta: -SIDE_BET_STAKE, reason: 'Taruhan Netizen' });
      addLog(state, `📺 ${bettor.name} pasang Taruhan Netizen Rp 500 rb: tebak "${action.betType.toUpperCase()}"!`);
      return { state, events };
    }
  }
}

function validateTradeAssets(
  state: GameState,
  from: PlayerState,
  to: PlayerState,
  offerCash: number,
  offerProperties: number[],
  offerJailCards: number,
  requestCash: number,
  requestProperties: number[],
  requestJailCards: number,
): { ok: boolean; reason?: string } {
  if (
    !Number.isSafeInteger(offerCash) ||
    !Number.isSafeInteger(requestCash) ||
    !Number.isSafeInteger(offerJailCards) ||
    !Number.isSafeInteger(requestJailCards)
  ) {
    return { ok: false, reason: 'Nilai trade harus berupa bilangan bulat yang valid.' };
  }
  if (!Array.isArray(offerProperties) || !Array.isArray(requestProperties)) {
    return { ok: false, reason: 'Daftar properti trade tidak valid.' };
  }
  if (offerCash < 0 || requestCash < 0 || offerJailCards < 0 || requestJailCards < 0) {
    return { ok: false, reason: 'Nilai trade tidak boleh negatif.' };
  }
  if (offerCash > from.cash) return { ok: false, reason: 'Saldo yang ditawarkan melebihi kasmu.' };
  if (requestCash > to.cash) return { ok: false, reason: 'Saldo yang diminta melebihi kas lawan.' };
  if (offerJailCards > from.freeJailCards) return { ok: false, reason: 'Kartu Bebas Penjara tidak cukup.' };
  if (requestJailCards > to.freeJailCards) return { ok: false, reason: 'Kartu Bebas Penjara lawan tidak cukup.' };

  const hasAnything =
    offerCash > 0 ||
    requestCash > 0 ||
    offerProperties.length > 0 ||
    requestProperties.length > 0 ||
    offerJailCards > 0 ||
    requestJailCards > 0;
  if (!hasAnything) return { ok: false, reason: 'Tawaran trade tidak boleh kosong.' };

  if (
    new Set(offerProperties).size !== offerProperties.length ||
    new Set(requestProperties).size !== requestProperties.length
  ) {
    return { ok: false, reason: 'Properti dalam tawaran trade tidak boleh duplikat.' };
  }

  for (const idx of offerProperties) {
    const p = state.properties[idx];
    const t = BOARD_TILES[idx];
    if (!p || p.ownerId !== from.id) return { ok: false, reason: `Kamu tidak memiliki ${t?.name ?? idx}.` };
    if (t.group && COLOR_GROUP_TILES[t.group].some((gIdx) => state.properties[gIdx].houses > 0)) {
      return { ok: false, reason: `Jual bangunan di grup ${t.name} sebelum trade.` };
    }
  }

  for (const idx of requestProperties) {
    const p = state.properties[idx];
    const t = BOARD_TILES[idx];
    if (!p || p.ownerId !== to.id) return { ok: false, reason: `Lawan tidak memiliki ${t?.name ?? idx}.` };
    if (t.group && COLOR_GROUP_TILES[t.group].some((gIdx) => state.properties[gIdx].houses > 0)) {
      return { ok: false, reason: `Grup ${t.name} milik lawan masih memiliki bangunan.` };
    }
  }

  return { ok: true };
}
