import { useCallback, useEffect, useState } from 'react';
import { PLAYER_COLORS, TOKEN_DEFS, type AIDifficulty, type GameMode, type HouseRules, type TokenId } from '@monopoli/shared';
import { ArrowLeft, Bot, Clock, Copy, Play, RefreshCw, Smartphone, Trash2, User, Users, Wifi, WifiOff } from 'lucide-react';
import { useGameStore } from '../store/gameStore';
import { getPlayerCorner } from '../utils/partyLayout';

const TOKEN_BADGE: Record<TokenId, string> = {
  bajaj: '🛺',
  komodo: '🦎',
  pinisi: '⛵',
  garuda: '🦅',
  monas: '🗼',
  wayang: '🎭',
  angklung: '🎋',
  becak: '🚲',
};

const CORNER_LABEL = {
  'bottom-left': 'Kiri Bawah (0°)',
  'bottom-right': 'Kanan Bawah (0°)',
  'top-left': 'Kiri Atas (180°)',
  'top-right': 'Kanan Atas (180°)',
} as const;

interface PublicRoomSummary {
  code: string;
  mode: GameMode;
  status: string;
  playerCount?: number;
  players?: unknown[];
  maxPlayers: number;
  hostName?: string;
}

const HOUSE_RULE_LABELS: Array<{ key: keyof HouseRules; label: string; desc: string }> = [
  { key: 'nusantaraEvents', label: 'Event Dinamis Nusantara', desc: 'Mudik, Bazar UMKM, Bebas Pajak & Booming Wisata tiap 3 ronde' },
  { key: 'tokenSkills', label: 'Skill Bidak Nusantara', desc: 'Setiap bidak punya kekuatan pasif/aktif unik' },
  { key: 'freeParkingPot', label: 'Dana Parkir Bebas', desc: 'Pajak & denda terkumpul di Parkir Bebas' },
  { key: 'doubleStartBonus', label: 'Bonus MULAI Ganda', desc: 'Tepat di MULAI terima Rp 4 jt' },
  { key: 'noAuction', label: 'Tanpa Lelang', desc: 'Lewati lelang jika menolak beli properti' },
  { key: 'noRentInJail', label: 'Tanpa Sewa di Penjara', desc: 'Pemilik di penjara tidak bisa tarik sewa' },
];

export function LobbyScreen() {
  const {
    playType,
    profile,
    room,
    connected,
    serverUrl,
    setServerUrl,
    offlineMode,
    offlineHouseRules,
    offlineAICount,
    offlineAIDifficulty,
    partySlotCount,
    partySlots,
    partyTurnTimerSec,
    partyMiniEventsEnabled,
    setOfflineConfig,
    setPartySlotCount,
    updatePartySlot,
    setPartyTurnTimerSec,
    setPartyMiniEventsEnabled,
    startOfflineMatch,
    createPrivateRoom,
    joinRoomByCode,
    startQuickMatch,
    updateOnlineConfig,
    addOnlineAI,
    removeOnlinePlayer,
    startOnlineMatch,
    goHome,
    setToast,
  } = useGameStore();

  const [joinCode, setJoinCode] = useState('');
  const [publicRooms, setPublicRooms] = useState<PublicRoomSummary[]>([]);
  const [loadingPublic, setLoadingPublic] = useState(false);

  const fetchPublicRooms = useCallback(async () => {
    setLoadingPublic(true);
    try {
      const base = serverUrl.replace(/\/+$/, '');
      const res = await fetch(`${base}/rooms/public`);
      if (res.ok) {
        const data = (await res.json()) as { rooms?: PublicRoomSummary[] };
        setPublicRooms(data.rooms ?? []);
      }
    } catch {
      setPublicRooms([]);
    } finally {
      setLoadingPublic(false);
    }
  }, [serverUrl]);

  useEffect(() => {
    if (playType === 'online' && !room) {
      void fetchPublicRooms();
    }
  }, [playType, room, fetchPublicRooms]);

  const activeMode: GameMode = playType === 'online' && room ? room.mode : offlineMode;
  const activeRules: HouseRules = playType === 'online' && room ? room.houseRules : offlineHouseRules;
  const isHost = !room || room.players.some((p) => p.id === profile.playerId && p.isHost);

  const handleModeChange = (mode: GameMode) => {
    if (playType === 'online' && room) updateOnlineConfig({ mode });
    else setOfflineConfig({ mode });
  };

  const handleRuleToggle = (key: keyof HouseRules) => {
    const nextVal = !activeRules[key];
    if (playType === 'online' && room) updateOnlineConfig({ houseRules: { [key]: nextVal } });
    else setOfflineConfig({ houseRules: { [key]: nextVal } });
  };

  return (
    <div className="safe-pad bg-nusantara-batik relative w-full h-full bg-[#0C1917] text-white flex flex-col overflow-y-auto p-4">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 opacity-65"
        style={{
          background:
            'radial-gradient(circle at 50% 8%, rgba(245, 158, 11, 0.14), transparent 46%), radial-gradient(circle at 85% 85%, rgba(16, 185, 129, 0.14), transparent 46%)',
        }}
      />
      <div className="relative max-w-2xl w-full mx-auto space-y-4 pb-6">
        {/* Top Bar */}
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={goHome}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#132623] hover:bg-[#19332F] border border-white/10 text-sm font-semibold"
          >
            <ArrowLeft className="w-4 h-4" /> Kembali
          </button>
          <h2 className="font-display text-xl font-bold text-amber-300 text-center">
            {playType === 'party_local'
              ? 'Mabar 1 HP (Tabletop)'
              : playType === 'solo'
                ? 'Lobby Solo vs AI'
                : 'Lobby Mabar Online'}
          </h2>
          <div className="w-16 text-right">
            {playType === 'online' && (
              <span
                className={`inline-flex items-center gap-1 text-xs font-semibold ${
                  connected ? 'text-emerald-400' : 'text-slate-400'
                }`}
              >
                <Wifi className="w-3.5 h-3.5" /> {connected ? 'Online' : 'Idle'}
              </span>
            )}
          </div>
        </div>

        {/* Online Entry Panel (when not yet in a room) */}
        {playType === 'online' && !room && (
          <div className="bg-[#132623] border border-amber-400/20 rounded-2xl p-4 space-y-4 shadow-xl">
            <div>
              <label htmlFor="server-url-input" className="text-xs text-amber-200/80 font-semibold">
                URL Server Multiplayer
              </label>
              <input
                id="server-url-input"
                value={serverUrl}
                onChange={(e) => setServerUrl(e.target.value)}
                className="mt-1 w-full px-3 py-2 rounded-xl bg-[#0C1917] border border-white/15 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-amber-400"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={createPrivateRoom}
                className="py-3 px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-sm shadow-lg"
              >
                Buat Room Privat
              </button>
              <button
                type="button"
                onClick={() => startQuickMatch(offlineMode)}
                className="py-3 px-4 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-sm shadow-lg"
              >
                Cari Lawan (Quick Match)
              </button>
            </div>

            <div className="flex gap-2">
              <input
                aria-label="Kode Room Privat"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                maxLength={6}
                placeholder="Masukkan Kode Room (mis. NUSA84)"
                className="flex-1 px-3.5 py-2.5 rounded-xl bg-[#0C1917] border border-white/15 uppercase font-mono tracking-widest text-sm focus:outline-none focus:ring-2 focus:ring-amber-400"
              />
              <button
                type="button"
                onClick={() => joinRoomByCode(joinCode)}
                disabled={joinCode.trim().length < 4}
                className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 font-bold text-sm"
              >
                Gabung
              </button>
            </div>

            {/* Public Rooms Browser */}
            <div className="pt-2 border-t border-white/10 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-emerald-200/80 flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-amber-300" /> Room Publik Terbuka ({publicRooms.length})
                </span>
                <button
                  type="button"
                  onClick={() => void fetchPublicRooms()}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#0C1917] hover:bg-[#19332F] border border-white/10 text-[11px] font-semibold"
                >
                  <RefreshCw className={`w-3 h-3 ${loadingPublic ? 'motion-safe:animate-spin' : ''}`} /> Segarkan
                </button>
              </div>
              {publicRooms.length === 0 ? (
                <div className="text-[11px] text-slate-400 bg-[#0C1917]/60 rounded-xl px-3 py-2.5">
                  Belum ada room publik menunggu pemain. Klik Quick Match untuk membuat antrean baru!
                </div>
              ) : (
                <div className="space-y-1.5 max-h-36 overflow-y-auto">
                  {publicRooms.map((r) => {
                    const count = r.playerCount ?? r.players?.length ?? 0;
                    return (
                      <div
                        key={r.code}
                        className="flex items-center justify-between px-3 py-2 rounded-xl bg-[#0C1917]/80 border border-white/10 text-xs"
                      >
                        <div>
                          <span className="font-mono font-bold text-amber-300">{r.code}</span>
                          <span className="text-slate-400 ml-2">
                            {r.mode === 'oligarki'
                              ? '🏛️ Oligarki'
                              : r.mode === 'express_party'
                                ? 'Express'
                                : r.mode === 'quick'
                                  ? 'Quick'
                                  : 'Klasik'}{' '}
                            • {count}/{r.maxPlayers} pemain
                            {r.hostName ? ` • ${r.hostName}` : ''}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => joinRoomByCode(r.code)}
                          className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 font-bold text-[11px]"
                        >
                          Gabung
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Active Online Room Panel */}
        {playType === 'online' && room && (
          <div className="bg-[#132623] border border-amber-400/35 rounded-2xl p-4 space-y-3 shadow-xl">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs text-emerald-200/75">Kode Room (Bagikan ke Teman)</div>
                <div className="font-mono text-2xl font-bold tracking-widest text-amber-300">{room.code}</div>
              </div>
              <button
                type="button"
                onClick={() => {
                  const clip = navigator.clipboard?.writeText(room.code);
                  if (clip) {
                    clip
                      .then(() => setToast(`Kode room ${room.code} disalin!`))
                      .catch(() => setToast(`Salin manual kode room: ${room.code}`));
                  } else {
                    setToast(`Salin manual kode room: ${room.code}`);
                  }
                }}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#0C1917] hover:bg-[#19332F] border border-white/10 text-xs font-semibold"
              >
                <Copy className="w-3.5 h-3.5" /> Salin Kode
              </button>
            </div>

            <div className="space-y-2">
              {room.players.map((p) => {
                const isOffline = !p.isAI && !p.connected;
                return (
                  <div
                    key={p.id}
                    className={`flex items-center justify-between px-3 py-2 rounded-xl border transition ${
                      isOffline
                        ? 'bg-[#0C1917]/55 border-rose-400/40 opacity-60'
                        : 'bg-[#0C1917]/80 border-white/5'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-3.5 h-3.5 rounded-full shrink-0" style={{ backgroundColor: p.color }} />
                      <span className="font-semibold text-sm truncate">{p.name}</span>
                      {p.isHost && (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-400/20 text-amber-300 font-bold shrink-0">
                          Host
                        </span>
                      )}
                      {p.isAI && (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-sky-400/20 text-sky-300 font-bold shrink-0">
                          AI ({p.aiDifficulty})
                        </span>
                      )}
                      {isOffline && (
                        <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-rose-500/25 border border-rose-400/50 text-rose-200 font-bold shrink-0">
                          <WifiOff className="w-3 h-3" /> Offline
                        </span>
                      )}
                    </div>
                    {isHost && p.id !== profile.playerId && (
                      <button
                        type="button"
                        onClick={() => removeOnlinePlayer(p.id)}
                        aria-label={`Keluarkan ${p.name}`}
                        className="text-rose-400 hover:text-rose-300 p-1 shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {isHost && room.players.length < room.maxPlayers && (
              <div className="flex gap-2">
                {(['santai', 'pintar', 'taipan'] as AIDifficulty[]).map((diff) => (
                  <button
                    key={diff}
                    type="button"
                    onClick={() => addOnlineAI(diff)}
                    className="flex-1 flex items-center justify-center gap-1 py-2 rounded-xl bg-[#0C1917] hover:bg-[#19332F] border border-white/10 text-xs font-semibold capitalize"
                  >
                    <Bot className="w-3.5 h-3.5 text-amber-300" /> + AI {diff}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Mode Selection */}
        <div className="bg-[#132623] border border-white/10 rounded-2xl p-4 space-y-3 shadow-lg">
          <div className="text-xs uppercase tracking-wider text-amber-200/80 font-semibold">Mode Permainan</div>
          <div className={`grid gap-2.5 ${playType === 'party_local' ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1 sm:grid-cols-3'}`}>
            {(
              playType === 'party_local'
                ? ([
                    ['oligarki', '🏛️ Mode Oligarki (BRUTAL)', 'Lobi Gelap, Mafia Tanah, Meteran Korupsi, OTT, Koalisi & Pecah Kongsi!'],
                    ['express_party', 'Express Party (15 Mnt)', '3 properti awal, 12 ronde / 15 mnt, menang via Aset'],
                    ['quick', 'Quick Mode', '3 properti awal, 3 rumah = Hotel, selesai 1 bangkrut'],
                    ['classic', 'Mode Klasik', 'Mulai dari nol sampai 1 taipan terakhir'],
                  ] as const)
                : ([
                    ['oligarki', '🏛️ Mode Oligarki (BRUTAL)', 'Perang Anggaran: Lobi Gelap, Mafia Tanah, OTT, Utang & Pecah Kongsi!'],
                    ['classic', 'Mode Klasik', 'Aturan penuh sampai 1 pemenang terakhir'],
                    ['quick', 'Quick Mode (15-20 mnt)', '3 properti awal gratis, 3 rumah = Hotel'],
                  ] as const)
            ).map(([m, title, sub]) => {
              const isOligarki = m === 'oligarki';
              return (
                <button
                  key={m}
                  type="button"
                  disabled={!isHost}
                  onClick={() => handleModeChange(m)}
                  className={`p-3 rounded-xl border text-left transition relative ${
                    activeMode === m
                      ? isOligarki
                        ? 'bg-gradient-to-br from-rose-950/90 via-[#3B1D0E]/90 to-amber-950/80 border-rose-400 text-white shadow-lg shadow-rose-950/40 ring-1 ring-amber-400/40'
                        : 'bg-amber-400/15 border-amber-400 text-white'
                      : isOligarki
                        ? 'bg-[#1D1214]/75 border-rose-400/35 text-rose-100 hover:bg-rose-950/50'
                        : 'bg-[#0C1917]/65 border-white/10 text-slate-300 hover:bg-[#19332F]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <div className={`font-bold text-sm ${isOligarki ? 'text-amber-300' : ''}`}>{title}</div>
                    {isOligarki && (
                      <span className="px-1.5 py-0.5 rounded-full bg-rose-500/30 border border-rose-400/60 text-[9px] font-extrabold text-rose-200 uppercase shrink-0">
                        BARU
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-emerald-100/75 mt-0.5 leading-snug">{sub}</div>
                </button>
              );
            })}
          </div>
          {activeMode === 'oligarki' && (
            <div className="rounded-xl bg-rose-950/45 border border-rose-400/35 px-3 py-2 text-[11px] text-amber-100/90 leading-relaxed">
              <strong className="text-rose-300">Peringatan Satir:</strong> Modal Rp 15 jt + 2 tanah awal, 3 Rumah = Hotel,
              Inflasi APBN naik tiap 3 ronde, <strong className="text-amber-300">Sertifikat Ganda (1.6×)</strong>,{' '}
              <strong className="text-amber-300">5 Trik Lobi Gelap</strong>,{' '}
              <strong className="text-amber-300">Dana Talangan (+25%)</strong>,{' '}
              <strong className="text-amber-300">Meteran Korupsi &amp; OTT</strong>,{' '}
              <strong className="text-amber-300">Koalisi &amp; Pecah Kongsi</strong>, dan{' '}
              <strong className="text-amber-300">Taruhan Netizen</strong>.
            </div>
          )}
        </div>

        {/* Mode 1 HP 4 Orang (Tabletop Landscape) Setup */}
        {playType === 'party_local' && (
          <div className="bg-[#132623] border border-emerald-400/30 rounded-2xl p-4 space-y-4 shadow-xl">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Smartphone className="w-4 h-4 text-emerald-300" />
                <div>
                  <div className="text-sm font-bold text-emerald-200">Pengaturan 2–4 Pemain (1 HP)</div>
                  <div className="text-[11px] text-slate-300">
                    Layout Landscape 2 Atas (180°) + 2 Bawah (0°) — campur Manusia &amp; Bot AI
                  </div>
                </div>
              </div>
              <div className="flex gap-1.5">
                {([2, 3, 4] as const).map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setPartySlotCount(n)}
                    className={`px-3 py-1.5 rounded-xl font-bold text-xs transition ${
                      partySlotCount === n
                        ? 'bg-emerald-400 text-slate-950 shadow'
                        : 'bg-[#0C1917] border border-white/10 text-slate-300'
                    }`}
                  >
                    {n} Pemain
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {partySlots.slice(0, partySlotCount).map((slot, idx) => {
                const corner = getPlayerCorner(idx, partySlotCount);
                const color = PLAYER_COLORS[idx % PLAYER_COLORS.length];
                return (
                  <div
                    key={slot.id}
                    className="rounded-2xl bg-[#0C1917]/85 border border-white/10 p-3 space-y-2.5"
                    style={{ borderLeftWidth: '4px', borderLeftColor: color }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] uppercase tracking-wider font-extrabold text-amber-300">
                        P{idx + 1} • {CORNER_LABEL[corner]}
                      </span>
                      {idx > 0 ? (
                        <button
                          type="button"
                          onClick={() =>
                            updatePartySlot(idx, {
                              isAI: !slot.isAI,
                              name:
                                !slot.isAI && slot.name.startsWith('Pemain')
                                  ? `Bot ${idx + 1}`
                                  : slot.isAI && slot.name.startsWith('Bot')
                                    ? `Pemain ${idx + 1}`
                                    : slot.name,
                            })
                          }
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-bold border ${
                            slot.isAI
                              ? 'bg-sky-500/20 border-sky-400/50 text-sky-200'
                              : 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                          }`}
                        >
                          {slot.isAI ? <Bot className="w-3 h-3" /> : <User className="w-3 h-3" />}
                          {slot.isAI ? 'Bot AI' : 'Manusia'}
                        </button>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-bold bg-amber-400/20 text-amber-200">
                          <User className="w-3 h-3" /> Host
                        </span>
                      )}
                    </div>

                    <input
                      aria-label={`Nama Pemain ${idx + 1}`}
                      value={slot.name}
                      maxLength={16}
                      onChange={(e) => updatePartySlot(idx, { name: e.target.value })}
                      placeholder={`Pemain ${idx + 1}`}
                      className="w-full px-3 py-1.5 rounded-xl bg-[#132623] border border-white/15 text-xs font-semibold text-white focus:outline-none focus:ring-2 focus:ring-amber-400"
                    />

                    {/* Token selector row (auto-swaps to prevent duplicate tokens) */}
                    <div className="flex flex-wrap gap-1">
                      {TOKEN_DEFS.map((t) => {
                        const active = slot.token === t.id;
                        const takenByOther = partySlots
                          .slice(0, partySlotCount)
                          .some((other, oIdx) => oIdx !== idx && other.token === t.id);
                        return (
                          <button
                            key={t.id}
                            type="button"
                            title={`${t.name}${takenByOther ? ' (tukar dengan pemain lain)' : ''}`}
                            onClick={() => updatePartySlot(idx, { token: t.id })}
                            className={`w-7 h-7 rounded-lg flex items-center justify-center text-sm border transition ${
                              active
                                ? 'bg-amber-400/25 border-amber-400 scale-105'
                                : takenByOther
                                  ? 'bg-[#132623]/40 border-white/5 opacity-45 hover:opacity-80'
                                  : 'bg-[#132623] border-white/10 hover:border-amber-400/50'
                            }`}
                          >
                            {TOKEN_BADGE[t.id]}
                          </button>
                        );
                      })}
                    </div>

                    {slot.isAI && (
                      <div className="flex items-center justify-between gap-2 pt-0.5">
                        <span className="text-[11px] text-slate-400">Level AI</span>
                        <div className="flex gap-1">
                          {(['santai', 'pintar', 'taipan'] as AIDifficulty[]).map((d) => (
                            <button
                              key={d}
                              type="button"
                              onClick={() => updatePartySlot(idx, { aiDifficulty: d })}
                              className={`px-2 py-0.5 rounded-md text-[10px] font-bold capitalize ${
                                slot.aiDifficulty === d
                                  ? 'bg-sky-400 text-slate-950'
                                  : 'bg-[#132623] text-slate-300 border border-white/10'
                              }`}
                            >
                              {d}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Optional Turn Timer + Mini-Event Rebutan Toggle for Party Mode */}
            <div className="space-y-2.5 pt-2 border-t border-white/10">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-amber-300" /> Timer Giliran Mabar
                </span>
                <div className="flex gap-1.5">
                  {([0, 25, 40] as const).map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => setPartyTurnTimerSec(sec)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold transition ${
                        partyTurnTimerSec === sec
                          ? 'bg-amber-400 text-slate-950'
                          : 'bg-[#0C1917] border border-white/10 text-slate-300'
                      }`}
                    >
                      {sec === 0 ? 'Off' : `${sec}d`}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={() => setPartyMiniEventsEnabled(!partyMiniEventsEnabled)}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-left transition ${
                  partyMiniEventsEnabled
                    ? 'bg-amber-400/15 border-amber-400/50 text-amber-100'
                    : 'bg-[#0C1917]/65 border-white/10 text-slate-300'
                }`}
              >
                <div>
                  <div className="text-xs font-bold">🧧 Mini-Event Rebutan 4-Sudut (THR &amp; Panjat Pinang)</div>
                  <div className="text-[11px] text-emerald-100/70">
                    Adu cepat multi-touch tiap 4 ronde untuk hadiah +Rp 1 jt
                  </div>
                </div>
                <span
                  className={`w-4 h-4 rounded-full shrink-0 ${
                    partyMiniEventsEnabled ? 'bg-amber-400' : 'bg-slate-600'
                  }`}
                />
              </button>
            </div>
          </div>
        )}

        {/* Solo AI Settings */}
        {playType === 'solo' && (
          <div className="bg-[#132623] border border-white/10 rounded-2xl p-4 space-y-3 shadow-lg">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold">Jumlah Lawan AI</span>
              <div className="flex gap-1.5">
                {[1, 2, 3].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setOfflineConfig({ aiCount: n })}
                    className={`w-9 h-9 rounded-lg font-bold text-sm transition ${
                      offlineAICount === n
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-[#0C1917] border border-white/10 text-slate-300'
                    }`}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold">Tingkat Kesulitan AI</span>
              <div className="flex gap-1.5">
                {(['santai', 'pintar', 'taipan'] as AIDifficulty[]).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setOfflineConfig({ aiDifficulty: d })}
                    className={`px-3 py-1.5 rounded-lg font-semibold text-xs capitalize transition ${
                      offlineAIDifficulty === d
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-[#0C1917] border border-white/10 text-slate-300'
                    }`}
                  >
                    {d}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* House Rules */}
        <div className="bg-[#132623] border border-white/10 rounded-2xl p-4 space-y-2.5 shadow-lg">
          <div className="text-xs uppercase tracking-wider text-amber-200/80 font-semibold">House Rules</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {HOUSE_RULE_LABELS.map((r) => (
              <button
                key={r.key}
                type="button"
                disabled={!isHost}
                onClick={() => handleRuleToggle(r.key)}
                className={`flex items-start justify-between gap-2 p-2.5 rounded-xl border text-left transition ${
                  activeRules[r.key]
                    ? 'bg-emerald-500/15 border-emerald-400/50'
                    : 'bg-[#0C1917]/65 border-white/10'
                }`}
              >
                <div>
                  <div className="text-xs font-bold">{r.label}</div>
                  <div className="text-[11px] text-emerald-100/70">{r.desc}</div>
                </div>
                <span
                  className={`mt-0.5 w-4 h-4 rounded-full shrink-0 ${
                    activeRules[r.key] ? 'bg-emerald-400' : 'bg-slate-600'
                  }`}
                />
              </button>
            ))}
          </div>
        </div>

        {/* Start Button */}
        {(playType !== 'online' || (room && isHost)) && (
          <button
            type="button"
            onClick={playType === 'online' ? startOnlineMatch : startOfflineMatch}
            className="w-full py-4 rounded-2xl bg-gradient-to-r from-amber-400 to-orange-500 hover:from-amber-300 hover:to-orange-400 text-slate-950 font-display text-lg font-bold flex items-center justify-center gap-2 shadow-xl active:scale-[0.99] transition"
          >
            <Play className="w-5 h-5 fill-current" /> MULAI PERMAINAN
          </button>
        )}
      </div>
    </div>
  );
}
