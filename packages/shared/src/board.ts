import type { ColorGroup, DirtyTrickDef, TileDef, TokenDef, TokenId } from './types.js';

export const STARTING_CASH = 15_000_000;
export const PASS_START_BONUS = 2_000_000;
export const JAIL_FINE = 500_000;
export const MAX_BANK_HOUSES = 32;
export const MAX_BANK_HOTELS = 12;
export const AUCTION_START_BID = 100_000;
export const AUCTION_MIN_INCREMENT = 100_000;
export const AUCTION_INITIAL_MS = 15_000;
export const AUCTION_RESET_MS = 10_000;
export const TRADE_TIMEOUT_MS = 30_000;
export const TRADE_TIME_EXTENSION_MS = 60_000;
export const TURN_TIMEOUT_MS = 45_000;
export const RECONNECT_GRACE_MS = 60_000;
export const TAKEOVER_TIMEOUT_MS = 10_000;
export const SIDE_BET_STAKE = 500_000;
export const OTT_BOUNTY_AMOUNT = 2_000_000;
export const COALITION_ROUNDS = 3;

export const DIRTY_TRICK_DEFS: readonly DirtyTrickDef[] = [
  {
    id: 'kriminalisasi',
    name: 'Surat Panggilan / Kriminalisasi',
    shortName: 'Kriminalisasi',
    icon: '🚨',
    cost: 1_500_000,
    corruptionGain: 20,
    cooldownRounds: 3,
    targetType: 'opponent',
    description: 'Lempar 1 lawan pilihan langsung masuk Rutan sekarang juga!',
  },
  {
    id: 'proyek_mangkrak',
    name: 'Segel Proyek Mangkrak',
    shortName: 'Proyek Mangkrak',
    icon: '🚧',
    cost: 2_000_000,
    corruptionGain: 25,
    cooldownRounds: 3,
    targetType: 'opponent_building',
    description: 'Segel & robohkan 1 level bangunan lawan (Hotel → 3 Rumah, Rumah → kosong)!',
  },
  {
    id: 'revisi_tarif',
    name: 'Revisi Tarif & Pungli 3×',
    shortName: 'Pungli 3×',
    icon: '📈',
    cost: 1_500_000,
    corruptionGain: 20,
    cooldownRounds: 3,
    targetType: 'own_group',
    description: 'Lipatgandakan sewa 1 blok warna milikmu jadi 3× lipat sampai giliranmu berikutnya!',
  },
  {
    id: 'studi_banding',
    name: 'Studi Banding (Dadu Magnet ±1)',
    shortName: 'Studi Banding',
    icon: '✈️',
    cost: 1_200_000,
    corruptionGain: 15,
    cooldownRounds: 2,
    targetType: 'self',
    description: 'Geser hasil lemparan dadumu -1 atau +1 petak setelah angka dadu terlihat!',
  },
  {
    id: 'bekingan',
    name: 'Bekingan Orang Dalam',
    shortName: 'Bekingan',
    icon: '🛡️',
    cost: 1_500_000,
    corruptionGain: 10,
    cooldownRounds: 3,
    targetType: 'own_group',
    description: 'Pasang perisai kebal hukum di 1 blok milikmu selama 2 ronde (anti Sertifikat Ganda & Segel)!',
  },
] as const;

export const PLAYER_COLORS = [
  '#E11D48', // Merah Nusantara
  '#0284C7', // Biru Samudra
  '#059669', // Hijau Zamrud
  '#D97706', // Emas Majapahit
] as const;

export const COLOR_GROUP_HEX: Record<ColorGroup, string> = {
  brown: '#8B4513',
  light_blue: '#38BDF8',
  magenta: '#DB2777',
  orange: '#F97316',
  red: '#DC2626',
  yellow: '#EAB308',
  green: '#16A34A',
  dark_blue: '#1D4ED8',
};

export const BOARD_TILES: readonly TileDef[] = [
  { index: 0, name: 'MULAI', type: 'start' },
  {
    index: 1,
    name: 'Medan',
    region: 'Sumatera Utara',
    type: 'property',
    group: 'brown',
    price: 600_000,
    houseCost: 500_000,
    rents: [20_000, 100_000, 300_000, 900_000, 1_600_000, 2_500_000],
  },
  { index: 2, name: 'Dana Umum', type: 'dana_umum' },
  {
    index: 3,
    name: 'Padang',
    region: 'Sumatera Barat',
    type: 'property',
    group: 'brown',
    price: 600_000,
    houseCost: 500_000,
    rents: [40_000, 200_000, 600_000, 1_800_000, 3_200_000, 4_500_000],
  },
  { index: 4, name: 'Pajak Penghasilan', type: 'tax', taxAmount: 2_000_000 },
  { index: 5, name: 'Stasiun Gambir', region: 'Transportasi', type: 'transport', price: 2_000_000 },
  {
    index: 6,
    name: 'Cirebon',
    region: 'Jawa Barat',
    type: 'property',
    group: 'light_blue',
    price: 1_000_000,
    houseCost: 500_000,
    rents: [60_000, 300_000, 900_000, 2_700_000, 4_000_000, 5_500_000],
  },
  { index: 7, name: 'Kesempatan', type: 'kesempatan' },
  {
    index: 8,
    name: 'Bogor',
    region: 'Jawa Barat',
    type: 'property',
    group: 'light_blue',
    price: 1_000_000,
    houseCost: 500_000,
    rents: [60_000, 300_000, 900_000, 2_700_000, 4_000_000, 5_500_000],
  },
  {
    index: 9,
    name: 'Bandung',
    region: 'Jawa Barat',
    type: 'property',
    group: 'light_blue',
    price: 1_200_000,
    houseCost: 500_000,
    rents: [80_000, 400_000, 1_000_000, 3_000_000, 4_500_000, 6_000_000],
  },
  { index: 10, name: 'Penjara / Cuma Lewat', type: 'jail' },
  {
    index: 11,
    name: 'Semarang',
    region: 'Jawa Tengah',
    type: 'property',
    group: 'magenta',
    price: 1_400_000,
    houseCost: 1_000_000,
    rents: [100_000, 500_000, 1_500_000, 4_500_000, 6_250_000, 7_500_000],
  },
  { index: 12, name: 'PLN (Listrik)', region: 'Utilitas', type: 'utility', price: 1_500_000 },
  {
    index: 13,
    name: 'Solo',
    region: 'Jawa Tengah',
    type: 'property',
    group: 'magenta',
    price: 1_400_000,
    houseCost: 1_000_000,
    rents: [100_000, 500_000, 1_500_000, 4_500_000, 6_250_000, 7_500_000],
  },
  {
    index: 14,
    name: 'Yogyakarta',
    region: 'DI Yogyakarta',
    type: 'property',
    group: 'magenta',
    price: 1_600_000,
    houseCost: 1_000_000,
    rents: [120_000, 600_000, 1_800_000, 5_000_000, 7_000_000, 9_000_000],
  },
  { index: 15, name: 'Pelabuhan Tanjung Priok', region: 'Transportasi', type: 'transport', price: 2_000_000 },
  {
    index: 16,
    name: 'Malang',
    region: 'Jawa Timur',
    type: 'property',
    group: 'orange',
    price: 1_800_000,
    houseCost: 1_000_000,
    rents: [140_000, 700_000, 2_000_000, 5_500_000, 7_500_000, 9_500_000],
  },
  { index: 17, name: 'Dana Umum', type: 'dana_umum' },
  {
    index: 18,
    name: 'Batu',
    region: 'Jawa Timur',
    type: 'property',
    group: 'orange',
    price: 1_800_000,
    houseCost: 1_000_000,
    rents: [140_000, 700_000, 2_000_000, 5_500_000, 7_500_000, 9_500_000],
  },
  {
    index: 19,
    name: 'Surabaya',
    region: 'Jawa Timur',
    type: 'property',
    group: 'orange',
    price: 2_000_000,
    houseCost: 1_000_000,
    rents: [160_000, 800_000, 2_200_000, 6_000_000, 8_000_000, 10_000_000],
  },
  { index: 20, name: 'Parkir Bebas', type: 'free_parking' },
  {
    index: 21,
    name: 'Balikpapan',
    region: 'Kalimantan Timur',
    type: 'property',
    group: 'red',
    price: 2_200_000,
    houseCost: 1_500_000,
    rents: [180_000, 900_000, 2_500_000, 7_000_000, 8_750_000, 10_500_000],
  },
  { index: 22, name: 'Kesempatan', type: 'kesempatan' },
  {
    index: 23,
    name: 'Makassar',
    region: 'Sulawesi Selatan',
    type: 'property',
    group: 'red',
    price: 2_200_000,
    houseCost: 1_500_000,
    rents: [180_000, 900_000, 2_500_000, 7_000_000, 8_750_000, 10_500_000],
  },
  {
    index: 24,
    name: 'Manado',
    region: 'Sulawesi Utara',
    type: 'property',
    group: 'red',
    price: 2_400_000,
    houseCost: 1_500_000,
    rents: [200_000, 1_000_000, 3_000_000, 7_500_000, 9_250_000, 11_000_000],
  },
  { index: 25, name: 'Bandara Soekarno-Hatta', region: 'Transportasi', type: 'transport', price: 2_000_000 },
  {
    index: 26,
    name: 'Lombok',
    region: 'Nusa Tenggara Barat',
    type: 'property',
    group: 'yellow',
    price: 2_600_000,
    houseCost: 1_500_000,
    rents: [220_000, 1_100_000, 3_300_000, 8_000_000, 9_750_000, 11_500_000],
  },
  {
    index: 27,
    name: 'Labuan Bajo',
    region: 'Nusa Tenggara Timur',
    type: 'property',
    group: 'yellow',
    price: 2_600_000,
    houseCost: 1_500_000,
    rents: [220_000, 1_100_000, 3_300_000, 8_000_000, 9_750_000, 11_500_000],
  },
  { index: 28, name: 'PDAM (Air Bersih)', region: 'Utilitas', type: 'utility', price: 1_500_000 },
  {
    index: 29,
    name: 'Raja Ampat',
    region: 'Papua Barat Daya',
    type: 'property',
    group: 'yellow',
    price: 2_800_000,
    houseCost: 1_500_000,
    rents: [240_000, 1_200_000, 3_600_000, 8_500_000, 10_250_000, 12_000_000],
  },
  { index: 30, name: 'Masuk Penjara', type: 'go_to_jail' },
  {
    index: 31,
    name: 'Ubud',
    region: 'Bali',
    type: 'property',
    group: 'green',
    price: 3_000_000,
    houseCost: 2_000_000,
    rents: [260_000, 1_300_000, 3_900_000, 9_000_000, 11_000_000, 12_750_000],
  },
  {
    index: 32,
    name: 'Kuta',
    region: 'Bali',
    type: 'property',
    group: 'green',
    price: 3_000_000,
    houseCost: 2_000_000,
    rents: [260_000, 1_300_000, 3_900_000, 9_000_000, 11_000_000, 12_750_000],
  },
  { index: 33, name: 'Dana Umum', type: 'dana_umum' },
  {
    index: 34,
    name: 'Nusa Dua',
    region: 'Bali',
    type: 'property',
    group: 'green',
    price: 3_200_000,
    houseCost: 2_000_000,
    rents: [280_000, 1_500_000, 4_500_000, 10_000_000, 12_000_000, 14_000_000],
  },
  { index: 35, name: 'Stasiun Whoosh', region: 'Transportasi', type: 'transport', price: 2_000_000 },
  { index: 36, name: 'Kesempatan', type: 'kesempatan' },
  {
    index: 37,
    name: 'Menteng',
    region: 'DKI Jakarta',
    type: 'property',
    group: 'dark_blue',
    price: 3_500_000,
    houseCost: 2_000_000,
    rents: [350_000, 1_750_000, 5_000_000, 11_000_000, 13_000_000, 15_000_000],
  },
  { index: 38, name: 'Pajak Barang Mewah', type: 'tax', taxAmount: 1_000_000 },
  {
    index: 39,
    name: 'SCBD Jakarta',
    region: 'DKI Jakarta',
    type: 'property',
    group: 'dark_blue',
    price: 4_000_000,
    houseCost: 2_000_000,
    rents: [500_000, 2_000_000, 6_000_000, 14_000_000, 17_000_000, 20_000_000],
  },
] as const;

export const COLOR_GROUP_TILES: Record<ColorGroup, number[]> = {
  brown: [1, 3],
  light_blue: [6, 8, 9],
  magenta: [11, 13, 14],
  orange: [16, 18, 19],
  red: [21, 23, 24],
  yellow: [26, 27, 29],
  green: [31, 32, 34],
  dark_blue: [37, 39],
};

export const TRANSPORT_TILES = [5, 15, 25, 35] as const;
export const UTILITY_TILES = [12, 28] as const;

export const TOKEN_DEFS: readonly TokenDef[] = [
  { id: 'bajaj', name: 'Bajaj', color: '#F97316', accent: '#1E293B', description: 'Kendaraan roda tiga ikonik Jakarta' },
  { id: 'komodo', name: 'Komodo', color: '#10B981', accent: '#064E3B', description: 'Satwa purba kebanggaan NTT' },
  { id: 'pinisi', name: 'Perahu Pinisi', color: '#92400E', accent: '#F8FAFC', description: 'Kapal layar legendaris Nusantara' },
  { id: 'garuda', name: 'Garuda', color: '#EAB308', accent: '#713F12', description: 'Sayap emas lambang Nusantara' },
  { id: 'monas', name: 'Monas Mini', color: '#F1F5F9', accent: '#F59E0B', description: 'Monumen Nasional berapi emas' },
  { id: 'wayang', name: 'Wayang Gunungan', color: '#B45309', accent: '#FDE68A', description: 'Simbol seni budaya Jawa' },
  { id: 'angklung', name: 'Angklung', color: '#D97706', accent: '#FEF3C7', description: 'Alat musik bambu Sunda' },
  { id: 'becak', name: 'Becak', color: '#0284C7', accent: '#E0F2FE', description: 'Becak klasik jalanan Nusantara' },
] as const;

export const TOKEN_SKILL_DESCRIPTIONS: Record<TokenId, { title: string; desc: string }> = {
  bajaj: { title: 'Tarikan Kilat', desc: '+Rp 300 rb ekstra setiap melewati MULAI' },
  komodo: { title: 'Bangun Cepat', desc: 'Diskon 15% bangun rumah pertama di tiap kota' },
  pinisi: { title: 'Pelaut Ulung', desc: 'Diskon 25% sewa di petak Transportasi' },
  garuda: { title: 'Sayap Kedua', desc: 'Lempar dadu ulang 1× tiap 6 giliran' },
  monas: { title: 'Ikon Wisata', desc: 'Bonus +Rp 200 rb saat lawan bayar sewa di propertimu' },
  wayang: { title: 'Lolos Dalang', desc: 'Bebas denda keluar Penjara 1× per game' },
  angklung: { title: 'Harmoni Ganda', desc: 'Tarik 2 kartu Dana Umum/Kesempatan lalu pilih 1' },
  becak: { title: 'Rezeki Parkir', desc: 'Bonus +Rp 500 rb saat mendarat di Parkir Bebas' },
};

export function isOwnableTile(tile: TileDef): boolean {
  return tile.type === 'property' || tile.type === 'transport' || tile.type === 'utility';
}

export function getUnmortgageCost(price: number): number {
  return Math.ceil((price * 55) / 100);
}

export function formatRupiah(amount: number, compact = true): string {
  const sign = amount < 0 ? '-' : '';
  const abs = Math.abs(amount);

  if (!compact) {
    return `${sign}Rp ${abs.toLocaleString('id-ID')}`;
  }

  if (abs === 0) return 'Rp 0';
  if (abs >= 1_000_000) {
    const millions = abs / 1_000_000;
    const formatted = Number.isInteger(millions)
      ? millions.toString()
      : millions.toFixed(2).replace(/0+$/, '').replace(/\.$/, '').replace('.', ',');
    return `${sign}Rp ${formatted} jt`;
  }
  if (abs >= 1_000) {
    const thousands = abs / 1_000;
    const formatted = Number.isInteger(thousands)
      ? thousands.toString()
      : thousands.toFixed(1).replace(/\.0$/, '').replace('.', ',');
    return `${sign}Rp ${formatted} rb`;
  }
  return `${sign}Rp ${abs}`;
}
