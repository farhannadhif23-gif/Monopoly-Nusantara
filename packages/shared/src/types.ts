export type ColorGroup =
  | 'brown'
  | 'light_blue'
  | 'magenta'
  | 'orange'
  | 'red'
  | 'yellow'
  | 'green'
  | 'dark_blue';

export type TileType =
  | 'start'
  | 'property'
  | 'transport'
  | 'utility'
  | 'dana_umum'
  | 'kesempatan'
  | 'tax'
  | 'jail'
  | 'free_parking'
  | 'go_to_jail';

export interface TileDef {
  index: number;
  name: string;
  region?: string;
  type: TileType;
  group?: ColorGroup;
  price?: number;
  houseCost?: number;
  /** [base, 1 house, 2 houses, 3 houses, 4 houses, hotel] */
  rents?: readonly [number, number, number, number, number, number];
  taxAmount?: number;
}

export type TokenId =
  | 'bajaj'
  | 'komodo'
  | 'pinisi'
  | 'garuda'
  | 'monas'
  | 'wayang'
  | 'angklung'
  | 'becak';

export interface TokenDef {
  id: TokenId;
  name: string;
  color: string;
  accent: string;
  description: string;
  modelUrl?: string;
}

export type CardDeck = 'dana_umum' | 'kesempatan';

export type CardEffect =
  | { type: 'GAIN_CASH'; amount: number }
  | { type: 'PAY_CASH'; amount: number }
  | { type: 'MOVE_TO'; tileIndex: number; collectStart: boolean }
  | { type: 'MOVE_RELATIVE'; steps: number }
  | { type: 'MOVE_NEAREST_TRANSPORT'; rentMultiplier: number }
  | { type: 'MOVE_NEAREST_UTILITY'; diceMultiplier: number }
  | { type: 'GO_TO_JAIL' }
  | { type: 'FREE_JAIL' }
  | { type: 'COLLECT_FROM_ALL'; amount: number }
  | { type: 'PAY_ALL_PLAYERS'; amount: number }
  | { type: 'REPAIRS'; perHouse: number; perHotel: number };

export interface CardDef {
  id: string;
  deck: CardDeck;
  title: string;
  description: string;
  effect: CardEffect;
}

export type GameMode = 'classic' | 'quick' | 'express_party' | 'oligarki';
export type AIDifficulty = 'santai' | 'pintar' | 'taipan';

export type DirtyTrickId =
  | 'kriminalisasi'
  | 'proyek_mangkrak'
  | 'revisi_tarif'
  | 'studi_banding'
  | 'bekingan';

export type SideBetType = 'pay' | 'double' | 'jail';

export interface SideBet {
  bettorId: string;
  betType: SideBetType;
  amount: number;
}

export interface TakeoverState {
  tileIndex: number;
  attackerId: string;
  defenderId: string;
  offerAmount: number;
  defendCost: number;
  expiresAt: number;
  returnPhase: TurnPhase;
}

export interface CoalitionState {
  playerIds: [string, string];
  remainingRounds: number;
}

export interface DirtyTrickDef {
  id: DirtyTrickId;
  name: string;
  shortName: string;
  icon: string;
  cost: number;
  corruptionGain: number;
  cooldownRounds: number;
  targetType: 'opponent' | 'opponent_building' | 'own_group' | 'self';
  description: string;
}

export interface HouseRules {
  freeParkingPot: boolean;
  doubleStartBonus: boolean;
  noAuction: boolean;
  noRentInJail: boolean;
  nusantaraEvents?: boolean;
  tokenSkills?: boolean;
}

export type NusantaraEventId =
  | 'festival_mudik'
  | 'bazar_umkm'
  | 'pekan_bebas_pajak'
  | 'booming_pariwisata'
  | 'tahun_pemilu'
  | 'razia_kpk'
  | 'efisiensi_anggaran';

export interface ActiveWorldEvent {
  id: NusantaraEventId;
  title: string;
  description: string;
  remainingRounds: number;
  targetGroup?: ColorGroup;
}

export type TurnPhase =
  | 'WAITING_ROLL'
  | 'AWAITING_MAGNET'
  | 'AWAITING_BUY_DECISION'
  | 'AWAITING_TAKEOVER'
  | 'CHOOSE_CARD'
  | 'AUCTION'
  | 'TRADE_PENDING'
  | 'DEBT_RESOLUTION'
  | 'TURN_END'
  | 'GAME_OVER';

export interface PropertyState {
  tileIndex: number;
  ownerId: string | null;
  /** 0-4 houses (0-3 in Quick/Express/Oligarki Mode), 5 = hotel */
  houses: number;
  mortgaged: boolean;
  /** Oligarki: shielded by Bekingan Orang Dalam until this roundNumber (inclusive) */
  shieldedUntilRound?: number;
  /** Oligarki: Revisi Tarif & Pungli 3x active until this turnNumber */
  pungliBoostUntilTurn?: number;
}

export interface PlayerState {
  id: string;
  name: string;
  token: TokenId;
  color: string;
  isAI: boolean;
  aiDifficulty?: AIDifficulty;
  connected: boolean;
  cash: number;
  position: number;
  inJail: boolean;
  jailTurns: number;
  freeJailCards: number;
  bankrupt: boolean;
  consecutiveDoubles: number;
  usedWayangEscape?: boolean;
  lastGarudaRerollTurn?: number;
  /** Oligarki: Meteran Korupsi 0..100 (100 = TARGET OTT!) */
  corruption?: number;
  /** Oligarki: active Dana Talangan loan principal + accrued interest */
  loanAmount?: number;
  /** Oligarki: remaining full laps before Satgas Sita Aset seizes priciest property */
  loanLapsLeft?: number;
  /** Oligarki: per-trick cooldown (roundNumber when usable again) */
  dirtyTrickCooldowns?: Partial<Record<DirtyTrickId, number>>;
  /** Oligarki: Studi Banding (Dadu Magnet ±1) primed for next roll */
  hasMagnetReady?: boolean;
  /** Oligarki: victim of Pecah Kongsi gets 1x 50% discount against betrayer */
  vendettaAgainstId?: string | null;
}

export interface AuctionState {
  tileIndex: number;
  currentBid: number;
  highestBidderId: string | null;
  passedPlayerIds: string[];
  startedAt: number;
  expiresAt: number;
}

export interface TradeOffer {
  id: string;
  fromPlayerId: string;
  toPlayerId: string;
  offerCash: number;
  offerProperties: number[];
  offerJailCards: number;
  requestCash: number;
  requestProperties: number[];
  requestJailCards: number;
  counterCount: number;
  createdAt: number;
  expiresAt: number;
}

export interface DebtState {
  debtorId: string;
  creditorId: string | null; // null = Bank (or multi-creditor when creditors is set)
  creditors?: Array<{ playerId: string; amount: number }>;
  addToFreeParking?: boolean;
  pendingMoveTotal?: number;
  pendingDebts?: DebtState[];
  rentTileIndex?: number;
  rentDetail?: string;
  amount: number;
  reason: string;
  returnPhase: TurnPhase;
}

export interface GameConfig {
  mode: GameMode;
  houseRules: HouseRules;
  seed?: number;
}

export interface CreatePlayerInput {
  id: string;
  name: string;
  token: TokenId;
  color?: string;
  isAI: boolean;
  aiDifficulty?: AIDifficulty;
}

export interface CreateGameConfig {
  id?: string;
  mode: GameMode;
  houseRules: HouseRules;
  players: CreatePlayerInput[];
  seed?: number;
  now?: number;
}

export interface GameState {
  id: string;
  mode: GameMode;
  houseRules: HouseRules;
  rngSeed: number;
  turnNumber: number;
  roundNumber?: number;
  maxRounds?: number;
  partyDeadline?: number;
  currentPlayerIndex: number;
  phase: TurnPhase;
  players: PlayerState[];
  properties: Record<number, PropertyState>;
  bankHouses: number;
  bankHotels: number;
  freeParkingPot: number;
  lastDice: [number, number] | null;
  hasRolledThisTurn: boolean;
  extraRollPending: boolean;
  pendingTileIndex: number | null;
  auction: AuctionState | null;
  activeTrade: TradeOffer | null;
  tradeProposalsThisTurn: number;
  debt: DebtState | null;
  danaUmumDeck: string[];
  kesempatanDeck: string[];
  lastCard: CardDef | null;
  pendingCardChoices?: [CardDef, CardDef] | null;
  pendingCardDiceTotal?: number;
  activeEvent?: ActiveWorldEvent | null;
  usedMudikTravelThisTurn?: boolean;
  /** Oligarki mode state */
  inflationMultiplier?: number;
  pendingTakeover?: TakeoverState | null;
  pendingTakeoverOffer?: { tileIndex: number; ownerId: string; offerAmount: number; defendCost: number } | null;
  pendingMagnetDice?: [number, number] | null;
  coalitions?: CoalitionState[];
  pendingCoalitionProposal?: { fromPlayerId: string; toPlayerId: string } | null;
  sideBets?: SideBet[];
  usedDirtyTrickThisTurn?: boolean;
  winnerId: string | null;
  rankings: Array<{ playerId: string; netWorth: number; bankrupt: boolean }>;
  logs: string[];
}

export type GameAction =
  | { type: 'ROLL_DICE'; playerId: string; actionId?: string; forcedDice?: [number, number]; now?: number }
  | { type: 'BUY_PROPERTY'; playerId: string }
  | { type: 'DECLINE_PROPERTY'; playerId: string; now?: number }
  | { type: 'PLACE_BID'; playerId: string; amount: number; now?: number }
  | { type: 'PASS_AUCTION'; playerId: string }
  | { type: 'RESOLVE_AUCTION' }
  | { type: 'BUILD_HOUSE'; playerId: string; tileIndex: number }
  | { type: 'SELL_HOUSE'; playerId: string; tileIndex: number }
  | { type: 'MORTGAGE_PROPERTY'; playerId: string; tileIndex: number }
  | { type: 'UNMORTGAGE_PROPERTY'; playerId: string; tileIndex: number }
  | { type: 'PAY_JAIL_FINE'; playerId: string }
  | { type: 'USE_JAIL_CARD'; playerId: string }
  | {
      type: 'PROPOSE_TRADE';
      playerId: string;
      toPlayerId: string;
      offerCash: number;
      offerProperties: number[];
      offerJailCards: number;
      requestCash: number;
      requestProperties: number[];
      requestJailCards: number;
      now?: number;
    }
  | { type: 'ACCEPT_TRADE'; playerId: string }
  | { type: 'REJECT_TRADE'; playerId: string }
  | {
      type: 'COUNTER_TRADE';
      playerId: string;
      offerCash: number;
      offerProperties: number[];
      offerJailCards: number;
      requestCash: number;
      requestProperties: number[];
      requestJailCards: number;
      now?: number;
    }
  | { type: 'PAY_DEBT'; playerId: string }
  | { type: 'AUTO_LIQUIDATE_DEBT'; playerId: string }
  | { type: 'DECLARE_BANKRUPTCY'; playerId: string }
  | { type: 'END_TURN'; playerId: string }
  | { type: 'FINISH_BY_NET_WORTH'; reason?: string }
  | { type: 'CHOOSE_CARD'; playerId: string; cardId: string }
  | { type: 'GARUDA_REROLL'; playerId: string; forcedDice?: [number, number]; now?: number }
  | { type: 'FAST_TRAVEL_TRANSPORT'; playerId: string; targetTileIndex: number }
  | { type: 'AWARD_BONUS_CASH'; playerId: string; amount: number; reason: string }
  | {
      type: 'USE_DIRTY_TRICK';
      playerId: string;
      trickId: DirtyTrickId;
      targetPlayerId?: string;
      targetTileIndex?: number;
      targetGroup?: ColorGroup;
    }
  | { type: 'CHOOSE_MAGNET_SHIFT'; playerId: string; shift: -1 | 0 | 1 }
  | { type: 'INITIATE_TAKEOVER'; playerId: string; tileIndex: number; now?: number }
  | { type: 'RESPOND_TAKEOVER'; playerId: string; defend: boolean }
  | { type: 'RESOLVE_TAKEOVER' }
  | { type: 'TAKE_LOAN'; playerId: string; amount: 3_000_000 | 5_000_000 }
  | { type: 'REPAY_LOAN'; playerId: string }
  | { type: 'PROPOSE_COALITION'; playerId: string; targetPlayerId: string }
  | { type: 'RESPOND_COALITION'; playerId: string; accept: boolean }
  | { type: 'BETRAY_COALITION'; playerId: string }
  | { type: 'PLACE_SIDE_BET'; playerId: string; betType: SideBetType };

export type GameEvent =
  | { type: 'DICE_ROLLED'; playerId: string; dice: [number, number]; isDouble: boolean; rollId?: string }
  | { type: 'PLAYER_MOVED'; playerId: string; from: number; to: number; passedStart: boolean; backward?: boolean }
  | { type: 'CASH_CHANGED'; playerId: string; delta: number; reason: string }
  | { type: 'PROPERTY_BOUGHT'; playerId: string; tileIndex: number; price: number }
  | { type: 'AUCTION_STARTED'; tileIndex: number }
  | { type: 'AUCTION_BID'; playerId: string; amount: number }
  | { type: 'AUCTION_ENDED'; tileIndex: number; winnerId: string | null; amount: number }
  | { type: 'RENT_PAID'; fromPlayerId: string; toPlayerId: string; tileIndex: number; amount: number; detail?: string }
  | {
      type: 'RENT_WAIVED';
      playerId: string;
      ownerId: string;
      tileIndex: number;
      reason: 'mortgaged' | 'owner_in_jail' | 'coalition';
    }
  | { type: 'CARD_DRAWN'; playerId: string; card: CardDef }
  | { type: 'SENT_TO_JAIL'; playerId: string; reason: string }
  | { type: 'LEFT_JAIL'; playerId: string; method: 'fine' | 'card' | 'doubles' }
  | { type: 'HOUSE_BUILT'; playerId: string; tileIndex: number; houses: number }
  | { type: 'HOUSE_SOLD'; playerId: string; tileIndex: number; houses: number }
  | { type: 'PROPERTY_MORTGAGED'; playerId: string; tileIndex: number }
  | { type: 'PROPERTY_UNMORTGAGED'; playerId: string; tileIndex: number }
  | { type: 'TRADE_PROPOSED'; offer: TradeOffer }
  | { type: 'TRADE_ACCEPTED'; offer: TradeOffer }
  | { type: 'TRADE_REJECTED'; offerId: string }
  | { type: 'DEBT_STARTED'; debt: DebtState }
  | { type: 'PLAYER_BANKRUPT'; playerId: string; creditorId: string | null }
  | { type: 'TURN_CHANGED'; nextPlayerId: string; turnNumber: number }
  | { type: 'WORLD_EVENT_STARTED'; event: ActiveWorldEvent }
  | {
      type: 'DIRTY_TRICK_USED';
      playerId: string;
      trickId: DirtyTrickId;
      targetPlayerId?: string;
      targetTileIndex?: number;
      targetGroup?: ColorGroup;
    }
  | { type: 'TAKEOVER_STARTED'; takeover: TakeoverState }
  | {
      type: 'TAKEOVER_RESOLVED';
      tileIndex: number;
      attackerId: string;
      defenderId: string;
      defended: boolean;
      amount: number;
    }
  | { type: 'COALITION_FORMED'; playerIds: [string, string] }
  | { type: 'COALITION_BETRAYED'; betrayerId: string; victimId: string; stolenAmount: number }
  | { type: 'OTT_BUST'; playerId: string; fine: number; bountyWinnerId?: string }
  | { type: 'SIDE_BET_SETTLED'; bettorId: string; betType: SideBetType; won: boolean; delta: number }
  | { type: 'LOAN_SEIZED'; playerId: string; tileIndex: number }
  | { type: 'GAME_OVER'; winnerId: string };

export interface ActionResult {
  state: GameState;
  events: GameEvent[];
  error?: string;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  isEmote?: boolean;
  timestamp: number;
}

export interface RoomPlayer {
  id: string;
  name: string;
  token: TokenId;
  color: string;
  isAI: boolean;
  aiDifficulty?: AIDifficulty;
  isHost: boolean;
  connected: boolean;
  ready: boolean;
}

export interface RoomState {
  code: string;
  isPublic: boolean;
  status: 'lobby' | 'playing' | 'finished';
  mode: GameMode;
  houseRules: HouseRules;
  maxPlayers: number;
  players: RoomPlayer[];
  turnDeadline: number | null;
  tradeTimeExtended: boolean;
  gameState: GameState | null;
}

export interface AtomicGameUpdate {
  seq: number;
  state: GameState;
  events: GameEvent[];
  room?: RoomState;
}

export interface PlayerPresenceEvent {
  playerId: string;
  playerName: string;
  status: 'offline' | 'online';
  timestamp: number;
}

export const DEFAULT_HOUSE_RULES: HouseRules = {
  freeParkingPot: false,
  doubleStartBonus: false,
  noAuction: false,
  noRentInJail: false,
};
