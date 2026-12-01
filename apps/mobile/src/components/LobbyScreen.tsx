import { useCallback, useEffect, useState } from 'react';
import { TOKEN_DEFS, type AIDifficulty, type GameMode, type HouseRules } from '@monopoli/shared';
import { ArrowLeft, Bot, Copy, Play, Plus, RefreshCw, Trash2, Users, Wifi } from 'lucide-react';
import { useGameStore } from '../store/gameStore';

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
    passPlayers,
    setOfflineConfig,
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

  const passTokenCounts = passPlayers.reduce<Record<string, number>>((acc, p) => {
    acc[p.token] = (acc[p.token] ?? 0) + 1;
    return acc;
  }, {});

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
          <h2 className="font-display text-xl font-bold text-amber-300">
            {playType === 'solo'
              ? 'Lobby Solo vs AI'
              : playType === 'pass_and_play'
                ? 'Lobby Pass & Play'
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
                            {r.mode === 'quick' ? 'Quick' : 'Klasik'} • {count}/{r.maxPlayers} pemain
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
              {room.players.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between px-3 py-2 rounded-xl bg-[#0C1917]/80 border border-white/5"
                >
                  <div className="flex items-center gap-2.5">
                    <span className="w-3.5 h-3.5 rounded-full" style={{ backgroundColor: p.color }} />
                    <span className="font-semibold text-sm">{p.name}</span>
                    {p.isHost && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-400/20 text-amber-300 font-bold">
                        Host
                      </span>
                    )}
                    {p.isAI && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-sky-400/20 text-sky-300 font-bold">
                        AI ({p.aiDifficulty})
                      </span>
                    )}
                  </div>
                  {isHost && p.id !== profile.playerId && (
                    <button
                      type="button"
                      onClick={() => removeOnlinePlayer(p.id)}
                      aria-label={`Keluarkan ${p.name}`}
                      className="text-rose-400 hover:text-rose-300 p-1"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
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

        {/* Mode Selection (Classic vs Quick Mode) */}
        <div className="bg-[#132623] border border-white/10 rounded-2xl p-4 space-y-3 shadow-lg">
          <div className="text-xs uppercase tracking-wider text-amber-200/80 font-semibold">Mode Permainan</div>
          <div className="grid grid-cols-2 gap-2.5">
            {(
              [
                ['classic', 'Mode Klasik', 'Aturan penuh sampai 1 pemenang terakhir'],
                ['quick', 'Quick Mode (15-20 mnt)', '3 properti awal gratis, 3 rumah = Hotel'],
              ] as const
            ).map(([m, title, sub]) => (
              <button
                key={m}
                type="button"
                disabled={!isHost}
                onClick={() => handleModeChange(m)}
                className={`p-3 rounded-xl border text-left transition ${
                  activeMode === m
                    ? 'bg-amber-400/15 border-amber-400 text-white'
                    : 'bg-[#0C1917]/65 border-white/10 text-slate-300 hover:bg-[#19332F]'
                }`}
              >
                <div className="font-bold text-sm">{title}</div>
                <div className="text-[11px] text-emerald-100/70 mt-0.5">{sub}</div>
              </button>
            ))}
          </div>
        </div>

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

        {/* Pass & Play Players */}
        {playType === 'pass_and_play' && (
          <div className="bg-[#132623] border border-white/10 rounded-2xl p-4 space-y-2.5 shadow-lg">
            <div className="flex items-center justify-between">
              <span className="text-xs uppercase tracking-wider text-amber-200/80 font-semibold">
                Daftar Pemain (2–4)
              </span>
              {passPlayers.length < 4 && (
                <button
                  type="button"
                  onClick={() => {
                    const usedTokens = new Set(passPlayers.map((x) => x.token));
                    const nextToken =
                      TOKEN_DEFS.find((t) => !usedTokens.has(t.id))?.id ??
                      TOKEN_DEFS[passPlayers.length % TOKEN_DEFS.length].id;
                    setOfflineConfig({
                      passPlayers: [
                        ...passPlayers,
                        {
                          name: `Pemain ${passPlayers.length + 1}`,
                          token: nextToken,
                        },
                      ],
                    });
                  }}
                  className="flex items-center gap-1 text-xs px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 font-semibold"
                >
                  <Plus className="w-3.5 h-3.5" /> Tambah
                </button>
              )}
            </div>
            {passPlayers.map((p, idx) => {
              const duplicateToken = passTokenCounts[p.token] > 1;
              return (
                <div key={idx} className="flex items-center gap-2">
                  <input
                    aria-label={`Nama Pemain ${idx + 1}`}
                    value={p.name}
                    maxLength={18}
                    onChange={(e) => {
                      const next = [...passPlayers];
                      next[idx] = { ...p, name: e.target.value };
                      setOfflineConfig({ passPlayers: next });
                    }}
                    className="flex-1 px-3 py-2 rounded-xl bg-[#0C1917] border border-white/15 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400"
                  />
                  <select
                    aria-label={`Bidak Pemain ${idx + 1}`}
                    value={p.token}
                    onChange={(e) => {
                      const next = [...passPlayers];
                      next[idx] = { ...p, token: e.target.value as (typeof p)['token'] };
                      setOfflineConfig({ passPlayers: next });
                    }}
                    className={`px-2.5 py-2 rounded-xl bg-[#0C1917] border text-xs ${
                      duplicateToken ? 'border-amber-400 text-amber-200' : 'border-white/15'
                    }`}
                  >
                    {TOKEN_DEFS.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                  {passPlayers.length > 2 && (
                    <button
                      type="button"
                      aria-label={`Hapus Pemain ${idx + 1}`}
                      onClick={() => setOfflineConfig({ passPlayers: passPlayers.filter((_, i) => i !== idx) })}
                      className="p-2 text-rose-400 hover:text-rose-300"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              );
            })}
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
