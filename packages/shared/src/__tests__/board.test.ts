import { describe, expect, it } from 'vitest';
import {
  BOARD_TILES,
  COLOR_GROUP_TILES,
  DANA_UMUM_CARDS,
  KESEMPATAN_CARDS,
  STARTING_CASH,
  PASS_START_BONUS,
  JAIL_FINE,
  MAX_BANK_HOUSES,
  MAX_BANK_HOTELS,
  TOKEN_DEFS,
  formatRupiah,
} from '../index.js';

describe('Nusantara board, tokens, cards & currency', () => {
  it('defines exactly 40 sequential tiles matching the Nusantara spec', () => {
    expect(BOARD_TILES).toHaveLength(40);
    BOARD_TILES.forEach((tile, idx) => {
      expect(tile.index).toBe(idx);
    });

    expect(BOARD_TILES[0].name).toBe('MULAI');
    expect(BOARD_TILES[1]).toMatchObject({ name: 'Medan', price: 600_000, houseCost: 500_000, group: 'brown' });
    expect(BOARD_TILES[5]).toMatchObject({ name: 'Stasiun Gambir', price: 2_000_000, type: 'transport' });
    expect(BOARD_TILES[10]).toMatchObject({ name: 'Penjara / Cuma Lewat', type: 'jail' });
    expect(BOARD_TILES[12]).toMatchObject({ name: 'PLN (Listrik)', price: 1_500_000, type: 'utility' });
    expect(BOARD_TILES[20]).toMatchObject({ name: 'Parkir Bebas', type: 'free_parking' });
    expect(BOARD_TILES[25]).toMatchObject({ name: 'Bandara Soekarno-Hatta', price: 2_000_000, type: 'transport' });
    expect(BOARD_TILES[28]).toMatchObject({ name: 'PDAM (Air Bersih)', price: 1_500_000, type: 'utility' });
    expect(BOARD_TILES[30]).toMatchObject({ name: 'Masuk Penjara', type: 'go_to_jail' });
    expect(BOARD_TILES[35]).toMatchObject({ name: 'Stasiun Whoosh', price: 2_000_000, type: 'transport' });
    expect(BOARD_TILES[39]).toMatchObject({ name: 'SCBD Jakarta', price: 4_000_000, houseCost: 2_000_000, group: 'dark_blue' });

    expect(Object.keys(COLOR_GROUP_TILES)).toHaveLength(8);
    expect(COLOR_GROUP_TILES.brown).toEqual([1, 3]);
    expect(COLOR_GROUP_TILES.dark_blue).toEqual([37, 39]);
  });

  it('defines 8 Indonesian tokens and 32 Indonesian cards (16 each)', () => {
    expect(TOKEN_DEFS).toHaveLength(8);
    expect(TOKEN_DEFS.map((t) => t.id)).toEqual([
      'bajaj',
      'komodo',
      'pinisi',
      'garuda',
      'monas',
      'wayang',
      'angklung',
      'becak',
    ]);

    expect(DANA_UMUM_CARDS).toHaveLength(16);
    expect(KESEMPATAN_CARDS).toHaveLength(16);
    expect(DANA_UMUM_CARDS.filter((c) => c.effect.type === 'FREE_JAIL')).toHaveLength(1);
    expect(KESEMPATAN_CARDS.filter((c) => c.effect.type === 'FREE_JAIL')).toHaveLength(1);
  });

  it('defines core Rupiah constants and formats Rupiah cleanly', () => {
    expect(STARTING_CASH).toBe(15_000_000);
    expect(PASS_START_BONUS).toBe(2_000_000);
    expect(JAIL_FINE).toBe(500_000);
    expect(MAX_BANK_HOUSES).toBe(32);
    expect(MAX_BANK_HOTELS).toBe(12);

    expect(formatRupiah(15_000_000, true)).toBe('Rp 15 jt');
    expect(formatRupiah(1_400_000, true)).toBe('Rp 1,4 jt');
    expect(formatRupiah(600_000, true)).toBe('Rp 600 rb');
    expect(formatRupiah(0, true)).toBe('Rp 0');
    expect(formatRupiah(2_000_000, false)).toBe('Rp 2.000.000');
  });
});
