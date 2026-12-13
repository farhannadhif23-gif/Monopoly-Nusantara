import { useEffect, useState } from 'react';
import { TOKEN_DEFS, TOKEN_SKILL_DESCRIPTIONS, type TokenId } from '@monopoli/shared';
import { BookOpen, Globe, Music, Play, RotateCcw, Smartphone, Sparkles, User, Volume2, VolumeX, X } from 'lucide-react';
import { useGameStore } from '../store/gameStore';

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

export function HomeScreen() {
  const { profile, setProfile, openLobby, savedMatch, resumeSavedMatch, bgmOn, toggleBgm, muted, toggleMute } =
    useGameStore();
  const [showGuide, setShowGuide] = useState(false);

  useEffect(() => {
    if (!showGuide) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowGuide(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showGuide]);

  const selectedToken = TOKEN_DEFS.find((t) => t.id === profile.token) ?? TOKEN_DEFS[0];

  return (
    <div className="safe-pad bg-nusantara-batik relative w-full h-full bg-[#0C1917] flex flex-col items-center justify-between p-4 overflow-y-auto">
      {/* Subtle Nusantara Radial Ambient Glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 opacity-75"
        style={{
          background:
            'radial-gradient(circle at 50% 8%, rgba(245, 158, 11, 0.18), transparent 46%), radial-gradient(circle at 85% 85%, rgba(16, 185, 129, 0.16), transparent 46%), radial-gradient(circle at 12% 75%, rgba(180, 83, 9, 0.12), transparent 40%)',
        }}
      />

      {/* Top-Right Quick Audio Toggle */}
      <div className="fixed top-3 right-3 z-20 flex items-center gap-1.5 safe-pad">
        <button
          type="button"
          onClick={toggleBgm}
          title={bgmOn ? 'Matikan Musik Latar' : 'Nyalakan Musik Latar'}
          aria-label={bgmOn ? 'Matikan musik latar' : 'Nyalakan musik latar'}
          aria-pressed={bgmOn}
          className={`p-2 rounded-xl border backdrop-blur-md transition ${
            bgmOn && !muted
              ? 'bg-amber-400/20 border-amber-400/60 text-amber-200'
              : 'bg-[#0C1917]/85 border-white/15 text-slate-400'
          }`}
        >
          <Music className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={toggleMute}
          title={muted ? 'Nyalakan Suara' : 'Bisukan Suara'}
          aria-label={muted ? 'Nyalakan suara' : 'Bisukan suara'}
          aria-pressed={muted}
          className="p-2 rounded-xl bg-[#0C1917]/85 border border-white/15 text-slate-200 backdrop-blur-md"
        >
          {muted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4" />}
        </button>
      </div>

      {/* Header Brand */}
      <div className="relative text-center mt-3 sm:mt-5">
        <div className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-amber-400/15 border border-amber-400/45 text-amber-300 text-xs font-bold mb-2 shadow-md shadow-amber-500/10">
          <Sparkles className="w-3.5 h-3.5" /> Edisi 3D Nusantara
        </div>
        <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight bg-gradient-to-b from-amber-200 via-amber-300 to-amber-500 bg-clip-text text-transparent drop-shadow-[0_4px_16px_rgba(245,158,11,0.28)]">
          MONOPOLI NUSANTARA
        </h1>
        <p className="text-emerald-100/85 text-xs sm:text-sm mt-1">
          Bangun kerajaan properti dari Medan hingga SCBD Jakarta
        </p>
      </div>

      {/* Center Content */}
      <div className="relative w-full max-w-xl my-4 space-y-4">
        {/* Profile Card */}
        <div className="bg-[#132623]/95 border border-amber-400/25 rounded-3xl p-4 sm:p-5 shadow-2xl">
          <div className="flex items-center justify-between">
            <label htmlFor="player-name-input" className="text-xs text-amber-200/90 font-semibold">
              Nama Pemain &amp; Bidak Favorit
            </label>
            <button
              type="button"
              onClick={() => setShowGuide(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#0C1917] hover:bg-[#19332F] border border-amber-400/30 text-[11px] font-semibold text-amber-200 transition"
            >
              <BookOpen className="w-3 h-3" /> Panduan
            </button>
          </div>
          <input
            id="player-name-input"
            value={profile.playerName}
            onChange={(e) => setProfile({ playerName: e.target.value })}
            maxLength={18}
            placeholder="Masukkan namamu..."
            className="mt-2 w-full px-3.5 py-2.5 rounded-xl bg-[#0C1917] border border-white/15 text-white font-semibold focus:outline-none focus:ring-2 focus:ring-amber-400"
          />
          <div className="grid grid-cols-4 gap-2 mt-3">
            {TOKEN_DEFS.map((t) => {
              const selected = profile.token === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setProfile({ token: t.id })}
                  className={`flex flex-col items-center p-2 rounded-xl border transition text-xs font-semibold ${
                    selected
                      ? 'bg-amber-400/20 border-amber-400 text-amber-200 shadow-md shadow-amber-500/10'
                      : 'bg-[#0C1917]/75 border-white/10 text-slate-300 hover:bg-[#19332F]'
                  }`}
                >
                  <span
                    className="w-8 h-8 rounded-xl mb-1 border border-white/30 shadow-inner flex items-center justify-center text-base"
                    style={{ backgroundColor: `${t.color}33`, borderColor: selected ? '#FBBF24' : `${t.color}88` }}
                  >
                    {TOKEN_BADGE[t.id]}
                  </span>
                  <span className="truncate w-full text-center">{t.name}</span>
                </button>
              );
            })}
          </div>
          <div className="mt-2.5 px-3 py-2 rounded-xl bg-[#0C1917]/75 border border-white/10 text-[11px] text-emerald-100/80 space-y-0.5">
            <div>
              <strong className="text-amber-300">{selectedToken.name}:</strong> {selectedToken.description}
            </div>
            <div className="text-[10px] text-emerald-300/90">
              ✨ Skill <b>{TOKEN_SKILL_DESCRIPTIONS[selectedToken.id].title}</b>:{' '}
              {TOKEN_SKILL_DESCRIPTIONS[selectedToken.id].desc}
            </div>
          </div>
        </div>

        {/* Resume Saved Match */}
        {savedMatch && (
          <button
            type="button"
            onClick={resumeSavedMatch}
            className="w-full flex items-center justify-between px-4 py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 border border-emerald-400/40 text-white font-bold shadow-lg active:scale-[0.99] transition"
          >
            <div className="flex items-center gap-3">
              <RotateCcw className="w-5 h-5" />
              <div className="text-left">
                <div className="text-sm font-bold">Lanjutkan Permainan Tersimpan</div>
                <div className="text-xs text-emerald-100">
                  Giliran #{savedMatch.gameState.turnNumber} • Mode{' '}
                  {savedMatch.gameState.mode === 'oligarki'
                    ? '🏛️ Oligarki'
                    : savedMatch.gameState.mode === 'express_party'
                      ? 'Express Party'
                      : savedMatch.gameState.mode === 'quick'
                        ? 'Quick'
                        : 'Klasik'}
                  {savedMatch.playType === 'party_local' ? ' • Mabar 1 HP' : ''}
                </div>
              </div>
            </div>
            <Play className="w-5 h-5 fill-current" />
          </button>
        )}

        {/* Mode Buttons */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <button
            type="button"
            onClick={() => openLobby('party_local')}
            className="relative flex flex-col items-center justify-center gap-1.5 p-4 rounded-2xl bg-gradient-to-br from-emerald-500 via-emerald-600 to-teal-700 hover:from-emerald-400 hover:to-teal-600 border border-emerald-300/50 text-white font-bold shadow-xl shadow-emerald-500/20 active:scale-[0.98] transition"
          >
            <span className="absolute -top-2 right-2.5 px-2 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[9px] font-extrabold uppercase tracking-wider shadow">
              Tabletop HP
            </span>
            <Smartphone className="w-6 h-6" />
            <span className="text-base font-display">Mabar 1 HP</span>
            <span className="text-[11px] font-medium text-emerald-100">2–4 Orang + Bot AI</span>
          </button>

          <button
            type="button"
            onClick={() => openLobby('solo')}
            className="flex flex-col items-center justify-center gap-1.5 p-4 rounded-2xl bg-gradient-to-br from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-slate-950 font-bold shadow-xl shadow-amber-500/15 active:scale-[0.98] transition"
          >
            <User className="w-6 h-6" />
            <span className="text-base font-display">Main Solo</span>
            <span className="text-[11px] font-semibold opacity-80">Lawan AI 3 Level</span>
          </button>

          <button
            type="button"
            onClick={() => openLobby('online')}
            className="flex flex-col items-center justify-center gap-1.5 p-4 rounded-2xl bg-gradient-to-br from-sky-600 to-sky-700 hover:from-sky-500 hover:to-sky-600 border border-sky-400/30 text-white font-bold shadow-xl active:scale-[0.98] transition"
          >
            <Globe className="w-6 h-6" />
            <span className="text-base font-display">Mabar Online</span>
            <span className="text-[11px] font-medium opacity-85">Room Privat &amp; Quick Match</span>
          </button>
        </div>
      </div>

      <footer className="relative text-[11px] text-emerald-200/75 pb-2 text-center">
        40 Kota Nusantara • Mata Uang Rupiah • 🏛️ Mode Oligarki (BARU), Quick Mode, Mabar 1 HP &amp; Online
      </footer>

      {/* Quick Rules & Guide Modal */}
      {showGuide && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Panduan Monopoli Nusantara"
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md max-h-[85vh] bg-[#132623] border border-amber-400/35 rounded-3xl flex flex-col overflow-hidden shadow-2xl animate-pop-in">
            <div className="p-4 border-b border-white/10 flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-amber-300">Panduan Monopoli Nusantara</h2>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Tutup panduan"
                className="p-2 rounded-xl bg-[#0C1917] hover:bg-[#19332F] text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 overflow-y-auto space-y-3 text-xs text-emerald-50/90 leading-relaxed">
              <div className="bg-[#0C1917]/80 rounded-2xl p-3 space-y-1 border border-white/10">
                <div className="font-bold text-amber-300">1. Tujuan Permainan</div>
                <p>
                  Kuasai seluruh kota dalam satu warna (Monopoli Warna) untuk menggandakan sewa tanah kosong 2x lipat,
                  lalu bangun Rumah Joglo hingga Hotel Resort sampai lawan bangkrut!
                </p>
              </div>
              <div className="bg-[#0C1917]/80 rounded-2xl p-3 space-y-1 border border-white/10">
                <div className="font-bold text-emerald-300">2. Mode Klasik vs Quick Mode</div>
                <p>
                  <b>Mode Klasik:</b> Mulai dari nol, 4 rumah untuk upgrade ke Hotel, bermain hingga tersisa 1 pemenang.
                  <br />
                  <b>Quick Mode:</b> Tiap pemain langsung dapat 3 properti acak gratis, cukup 3 rumah untuk Hotel, dan
                  game berakhir segera setelah ada 1 pemain bangkrut!
                </p>
              </div>
              <div className="bg-rose-950/45 rounded-2xl p-3 space-y-1 border border-rose-400/40">
                <div className="font-bold text-rose-300">3. 🏛️ Mode Oligarki: Perang Anggaran (BARU)</div>
                <p>
                  • Modal Rp 15 jt + 2 tanah awal, 3 Rumah = Hotel, dan <b>Inflasi APBN</b> naik tiap 3 ronde.
                  <br />• <b>Sertifikat Ganda:</b> Rebut tanah lawan (1.6×) lewat Sidang Sengketa Banding 10 detik!
                  <br />• <b>Ruang Lobi Gelap:</b> 5 trik satir (Kriminalisasi, Proyek Mangkrak, Pungli 3×, Dadu Magnet ±1,
                  Bekingan), <b>Dana Talangan (+25%)</b>, <b>Koalisi &amp; Pecah Kongsi</b>, serta <b>Taruhan Netizen</b>.
                  <br />• Hati-hati <b>Meteran Korupsi 100 (TARGET OTT)</b>: lempar dadu total 7 → kena OTT + Rutan!
                </p>
              </div>
              <div className="bg-[#0C1917]/80 rounded-2xl p-3 space-y-1 border border-white/10">
                <div className="font-bold text-sky-300">4. Lelang, Trade &amp; Kontrol 3D</div>
                <p>
                  • Menolak beli properti memicu <b>Lelang</b> terbuka (kecuali House Rule Tanpa Lelang aktif).
                  <br />• Gunakan tombol <b>Kelola</b> untuk membangun/gadai, <b>Trade</b> untuk bertukar aset, atau
                  ketuk petak papan 3D kapan saja untuk melihat sertifikatnya.
                  <br />• Di PC, tekan <b>Spasi</b> untuk Lempar Dadu / Akhiri Giliran!
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
