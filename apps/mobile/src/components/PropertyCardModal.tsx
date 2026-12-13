import { useEffect, useState } from 'react';
import {
  BOARD_TILES,
  COLOR_GROUP_HEX,
  JAIL_FINE,
  PASS_START_BONUS,
  TRANSPORT_TILES,
  UTILITY_TILES,
  formatRupiah,
  getEffectiveRent,
  getUnmortgageCost,
  ownsFullColorGroup,
} from '@monopoli/shared';
import { Eye, X } from 'lucide-react';
import { useGameStore } from '../store/gameStore';
import { useModalA11y } from '../hooks/useModalA11y';
import { getPlayerRotationDeg, isLocalHumanControlled } from '../utils/partyLayout';

export function PropertyCardModal() {
  const {
    gameState,
    playType,
    profile,
    rolling,
    diceReveal,
    isAnimatingMove,
    inspectedTile,
    setInspectedTile,
    dispatchAction,
  } = useGameStore();
  const [peeking, setPeeking] = useState(false);

  const pendingIdx = gameState?.pendingTileIndex ?? null;

  useEffect(() => {
    setPeeking(false);
  }, [pendingIdx, gameState?.turnNumber, gameState?.phase]);

  const currentPlayer = gameState?.players[gameState.currentPlayerIndex];
  const isMyTurn = isLocalHumanControlled(playType, currentPlayer, profile.playerId);
  const rotateDeg = getPlayerRotationDeg(playType, gameState, currentPlayer?.id);

  const isBuyDecision = Boolean(
    gameState &&
      !rolling &&
      !diceReveal &&
      !isAnimatingMove &&
      isMyTurn &&
      gameState.phase === 'AWAITING_BUY_DECISION' &&
      gameState.pendingTileIndex !== null,
  );
  const tileIndex = isBuyDecision ? gameState!.pendingTileIndex! : inspectedTile;
  const dialogActive = Boolean(gameState && tileIndex !== null && !(isBuyDecision && peeking));
  const dialogRef = useModalA11y({
    active: dialogActive,
    onClose: isBuyDecision ? () => setPeeking(true) : () => setInspectedTile(null),
  });

  if (!gameState || !currentPlayer) return null;
  if (tileIndex === null) return null;
  const tile = BOARD_TILES[tileIndex];

  // Minimized peek pill so player can inspect the 3D board before deciding to buy/auction
  if (isBuyDecision && peeking) {
    return (
      <div
        className={`fixed left-1/2 -translate-x-1/2 z-30 animate-pop-in ${
          rotateDeg === 180 ? 'top-16' : 'bottom-20'
        }`}
      >
        <button
          type="button"
          onClick={() => setPeeking(false)}
          className={`flex items-center gap-2 px-5 py-3 rounded-2xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs shadow-2xl border border-amber-200 ${
            rotateDeg === 180 ? 'rotate-180' : ''
          }`}
        >
          <Eye className="w-4 h-4" /> Buka Kartu {tile.name} ({formatRupiah(tile.price ?? 0, true)})
        </button>
      </div>
    );
  }

  const prop = gameState.properties[tileIndex];
  const owner = prop?.ownerId ? gameState.players.find((p) => p.id === prop.ownerId) : null;
  const headerColor = tile.group ? COLOR_GROUP_HEX[tile.group] : '#0F172A';
  const canAfford = (tile.price ?? 0) <= currentPlayer.cash;
  const isQuickMode = gameState.mode === 'quick' || gameState.mode === 'express_party' || gameState.mode === 'oligarki';
  const curRound = gameState.roundNumber ?? 1;
  const isShielded = Boolean(prop?.shieldedUntilRound && curRound <= prop.shieldedUntilRound);
  const isPungliBoost = Boolean(prop?.pungliBoostUntilTurn && gameState.turnNumber <= prop.pungliBoostUntilTurn);

  const hasMonopoly = Boolean(owner && tile.group && ownsFullColorGroup(gameState, owner.id, tile.group));
  const ownerPausedInJail = Boolean(owner && gameState.houseRules.noRentInJail && owner.inJail);
  const currentRent = owner ? getEffectiveRent(gameState, tileIndex, 7) : 0;

  let statusLabel = '';
  let activeRentTier = -1; // 0 = base, 1..4 = houses, 5 = hotel
  if (prop && owner) {
    if (prop.mortgaged) {
      statusLabel = 'Digadai - Tidak Tarik Sewa';
    } else if (ownerPausedInJail) {
      statusLabel = 'Pemilik di Penjara - Sewa Gratis';
    } else if (tile.type === 'property') {
      if (prop.houses === 5) {
        statusLabel = 'Hotel';
        activeRentTier = 5;
      } else if (prop.houses > 0) {
        statusLabel = `${prop.houses} Rumah`;
        activeRentTier = prop.houses;
      } else if (hasMonopoly) {
        statusLabel = 'Monopoli 2x';
        activeRentTier = 0;
      } else {
        statusLabel = 'Tanah Kosong';
        activeRentTier = 0;
      }
    } else if (tile.type === 'transport') {
      const ownedCount = TRANSPORT_TILES.filter(
        (idx) => gameState.properties[idx]?.ownerId === owner.id && !gameState.properties[idx]?.mortgaged,
      ).length;
      statusLabel = `${ownedCount}/4 Transportasi`;
    } else if (tile.type === 'utility') {
      const ownedCount = UTILITY_TILES.filter(
        (idx) => gameState.properties[idx]?.ownerId === owner.id && !gameState.properties[idx]?.mortgaged,
      ).length;
      statusLabel = ownedCount >= 2 ? '2 Utilitas (10x Dadu)' : '1 Utilitas (4x Dadu)';
    }
  }

  return (
    <div
      onClick={() => {
        if (!isBuyDecision) setInspectedTile(null);
      }}
      className={`fixed inset-0 z-30 bg-black/70 backdrop-blur-sm flex justify-center p-0 sm:p-4 ${
        rotateDeg === 180 ? 'items-start sm:items-center' : 'items-end sm:items-center'
      }`}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={`Detail petak ${tile.name}`}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className={`w-full sm:max-w-md max-h-[86dvh] bg-[#132623] border-t sm:border border-amber-400/35 rounded-t-3xl sm:rounded-3xl overflow-hidden shadow-2xl animate-pop-in flex flex-col focus:outline-none ${
          rotateDeg === 180 ? 'rotate-180' : ''
        }`}
      >
        {/* Mobile Drag Handle Indicator */}
        <div className="sm:hidden flex justify-center pt-2 pb-1 bg-black/25" style={{ backgroundColor: headerColor }}>
          <span className="w-11 h-1.5 rounded-full bg-white/45" />
        </div>
        {/* Deed Header */}
        <div className="px-4 py-4 sm:p-5 text-center relative shrink-0" style={{ backgroundColor: headerColor }}>
          {isBuyDecision ? (
            <button
              type="button"
              onClick={() => setPeeking(true)}
              title="Intip Papan 3D"
              className="absolute top-3 right-3 min-h-11 px-3.5 py-2 rounded-full bg-black/45 hover:bg-black/60 text-white text-sm font-bold flex items-center gap-1.5"
            >
              <Eye className="w-4 h-4" /> Intip
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setInspectedTile(null)}
              aria-label="Tutup kartu properti"
              className="absolute top-2.5 right-2.5 min-w-11 min-h-11 flex items-center justify-center rounded-full bg-black/40 hover:bg-black/60 text-white"
            >
              <X className="w-5 h-5" />
            </button>
          )}
          <div className="text-xs sm:text-sm uppercase tracking-widest text-white/95 font-bold">
            {tile.region ?? tile.type.replace(/_/g, ' ')}
          </div>
          <h3 className="font-display text-2xl sm:text-3xl font-bold text-white mt-0.5 pr-10 pl-10">{tile.name}</h3>
        </div>

        {/* Details — FR-05: Minimum 14px-16px readable typography on mobile */}
        <div className="p-4 sm:p-5 space-y-3.5 text-sm sm:text-base overflow-y-auto flex-1">
          {tile.price && (
            <div className="flex justify-between items-center py-1.5 border-b border-white/10">
              <span className="text-slate-200 font-medium">Harga Properti</span>
              <span className="font-extrabold text-amber-300 text-lg">{formatRupiah(tile.price, true)}</span>
            </div>
          )}

          {tile.price && !owner && (
            <div className="flex justify-between items-center text-sm sm:text-base">
              <span className="text-slate-300">Status Kepemilikan</span>
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 font-bold text-sm">
                Bebas (Tersedia)
              </span>
            </div>
          )}

          {owner && (
            <>
              <div className="flex justify-between items-center text-sm sm:text-base gap-2">
                <span className="text-slate-300">Pemilik</span>
                <span className="font-bold flex items-center gap-2 text-white">
                  <span
                    className="w-3.5 h-3.5 rounded-sm border border-white/40 shrink-0"
                    style={{ backgroundColor: owner.color }}
                  />
                  <span>
                    {owner.name} {prop?.mortgaged ? '(Digadai)' : ''}
                  </span>
                </span>
              </div>

              <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl bg-emerald-500/15 border border-emerald-400/40">
                <div>
                  <div className="text-xs uppercase tracking-wider text-emerald-300 font-extrabold">Sewa Saat Ini</div>
                  <div className="text-sm text-slate-100 font-semibold">{statusLabel}</div>
                </div>
                <span className="font-display text-lg sm:text-xl font-extrabold text-emerald-300 shrink-0">
                  {prop?.mortgaged || ownerPausedInJail
                    ? 'Rp 0'
                    : tile.type === 'utility'
                      ? `${statusLabel.includes('10x') ? '10x' : '4x'} Dadu`
                      : formatRupiah(currentRent, true)}
                </span>
              </div>

              {(isShielded || isPungliBoost || (gameState.mode === 'oligarki' && (gameState.inflationMultiplier ?? 1) > 1)) && (
                <div className="flex flex-wrap gap-1.5 text-xs font-bold">
                  {isShielded && (
                    <span className="px-2.5 py-1 rounded-full bg-teal-500/20 border border-teal-400/50 text-teal-200">
                      🛡️ Bekingan (s/d R{prop?.shieldedUntilRound})
                    </span>
                  )}
                  {isPungliBoost && (
                    <span className="px-2.5 py-1 rounded-full bg-rose-500/25 border border-rose-400/60 text-rose-200">
                      📈 Revisi Tarif Pungli 3×
                    </span>
                  )}
                  {gameState.mode === 'oligarki' && (gameState.inflationMultiplier ?? 1) > 1 && (
                    <span className="px-2.5 py-1 rounded-full bg-amber-400/20 border border-amber-400/50 text-amber-200">
                      🏛️ Inflasi APBN {(gameState.inflationMultiplier ?? 1).toFixed(2)}×
                    </span>
                  )}
                </div>
              )}
            </>
          )}

          {tile.rents && (
            <div className="bg-[#0C1917]/90 border border-white/15 rounded-2xl p-3.5 space-y-1.5 text-sm sm:text-base">
              <div
                className={`flex justify-between items-center px-2.5 py-1 rounded-xl ${
                  activeRentTier === 0 ? 'bg-amber-400/25 text-amber-100 font-bold' : 'text-slate-100'
                }`}
              >
                <span className={activeRentTier === 0 ? 'text-amber-100' : 'text-slate-300'}>
                  Sewa Dasar {hasMonopoly && activeRentTier === 0 ? '(Monopoli 2×)' : ''}
                </span>
                <span className="font-bold">
                  {formatRupiah(hasMonopoly ? tile.rents[0] * 2 : tile.rents[0], true)}
                </span>
              </div>
              {(isQuickMode ? [1, 2, 3] : [1, 2, 3, 4]).map((h) => (
                <div
                  key={h}
                  className={`flex justify-between items-center px-2.5 py-1 rounded-xl ${
                    activeRentTier === h ? 'bg-emerald-500/25 text-emerald-100 font-bold' : 'text-slate-100'
                  }`}
                >
                  <span className={activeRentTier === h ? 'text-emerald-100' : 'text-slate-300'}>
                    {h} Rumah
                  </span>
                  <span className="font-bold">{formatRupiah(tile.rents![h], true)}</span>
                </div>
              ))}
              <div
                className={`flex justify-between items-center px-2.5 py-1 rounded-xl ${
                  activeRentTier === 5 ? 'bg-amber-400/25 text-amber-100 font-bold' : 'text-amber-300'
                }`}
              >
                <span>Hotel {isQuickMode ? '(3 Rumah)' : '(4 Rumah)'}</span>
                <span className="font-extrabold">{formatRupiah(tile.rents[5], true)}</span>
              </div>
              {tile.houseCost && (
                <div className="flex justify-between items-center pt-2 mt-1.5 border-t border-white/15 px-2.5 text-sm">
                  <span className="text-slate-300">Biaya Bangun Rumah</span>
                  <span className="font-bold text-white">{formatRupiah(tile.houseCost, true)}</span>
                </div>
              )}
              {tile.price && (
                <div className="flex justify-between items-center px-2.5 text-sm text-slate-300">
                  <span>Nilai Gadai / Tebus</span>
                  <span className="font-semibold text-slate-100">
                    {formatRupiah(Math.floor(tile.price * 0.5), true)} / {formatRupiah(getUnmortgageCost(tile.price), true)}
                  </span>
                </div>
              )}
            </div>
          )}

          {tile.type === 'transport' && (
            <div className="bg-[#0C1917]/90 border border-white/15 rounded-2xl p-3.5 text-sm sm:text-base text-slate-100 leading-relaxed">
              Sewa berdasarkan jumlah Transportasi dimiliki: <b>Rp 250 rb</b> (1), <b>Rp 500 rb</b> (2),{' '}
              <b>Rp 1 jt</b> (3), <b>Rp 2 jt</b> (4).
            </div>
          )}

          {tile.type === 'utility' && (
            <div className="bg-[#0C1917]/90 border border-white/15 rounded-2xl p-3.5 text-sm sm:text-base text-slate-100 leading-relaxed">
              Miliki 1 Utilitas: sewa <b>4× dadu</b> (×Rp 10 rb). Miliki 2 Utilitas: <b>10× dadu</b>.
            </div>
          )}

          {/* Special Non-Ownable Tiles Info */}
          {tile.type === 'start' && (
            <div className="bg-[#0C1917]/90 border border-white/15 rounded-2xl p-3.5 text-sm sm:text-base text-slate-100 space-y-1.5 leading-relaxed">
              <div className="font-bold text-emerald-300">Titik Awal Nusantara</div>
              <p>
                Setiap melewati MULAI terima <b>{formatRupiah(PASS_START_BONUS, true)}</b>.
                {gameState.houseRules.doubleStartBonus
                  ? ` House Rule aktif: mendarat tepat di MULAI mendapat ${formatRupiah(PASS_START_BONUS * 2, true)}!`
                  : ''}
              </p>
            </div>
          )}

          {tile.type === 'jail' && (
            <div className="bg-[#0C1917]/90 border border-white/15 rounded-2xl p-3.5 text-sm sm:text-base text-slate-100 space-y-1.5 leading-relaxed">
              <div className="font-bold text-amber-300">Penjara / Cuma Lewat</div>
              <p>
                Jika cuma mampir, aman tanpa denda. Jika ditahan, keluar dengan <b>dadu kembar</b>,{' '}
                <b>Kartu Bebas Penjara</b>, atau bayar denda <b>{formatRupiah(JAIL_FINE, true)}</b> (maks 3 giliran).
              </p>
            </div>
          )}

          {tile.type === 'free_parking' && (
            <div className="bg-[#0C1917]/90 border border-white/15 rounded-2xl p-3.5 text-sm sm:text-base text-slate-100 space-y-1.5 leading-relaxed">
              <div className="font-bold text-sky-300">Parkir Bebas</div>
              {gameState.houseRules.freeParkingPot ? (
                <p>
                  House Rule <b>Dana Parkir Bebas</b> aktif! Semua pajak &amp; denda terkumpul di sini. Pot saat ini:{' '}
                  <b className="text-emerald-300">{formatRupiah(gameState.freeParkingPot, true)}</b>.
                </p>
              ) : (
                <p>Tempat beristirahat aman tanpa biaya sewa atau denda.</p>
              )}
            </div>
          )}

          {tile.type === 'go_to_jail' && (
            <div className="bg-[#0C1917]/90 border border-white/15 rounded-2xl p-3.5 text-sm sm:text-base text-slate-100 space-y-1.5 leading-relaxed">
              <div className="font-bold text-rose-300">Masuk Penjara</div>
              <p>Pemain yang mendarat di sini langsung dipindahkan ke Penjara tanpa melewati MULAI.</p>
            </div>
          )}

          {tile.type === 'tax' && (
            <div className="bg-[#0C1917]/90 border border-white/15 rounded-2xl p-3.5 text-sm sm:text-base text-slate-100 space-y-1.5 leading-relaxed">
              <div className="font-bold text-rose-300">{tile.name}</div>
              <p>
                Wajib membayar pajak sebesar <b>{formatRupiah(tile.taxAmount ?? 1_000_000, true)}</b>
                {gameState.houseRules.freeParkingPot ? ' (masuk ke Dana Parkir Bebas).' : ' ke Bank.'}
              </p>
            </div>
          )}

          {(tile.type === 'dana_umum' || tile.type === 'kesempatan') && (
            <div className="bg-[#0C1917]/90 border border-white/15 rounded-2xl p-3.5 text-sm sm:text-base text-slate-100 space-y-1.5 leading-relaxed">
              <div className="font-bold text-amber-300">
                {tile.type === 'dana_umum' ? 'Kartu Dana Umum' : 'Kartu Kesempatan'}
              </div>
              <p>
                Ambil 1 kartu acak dari tumpukan{' '}
                {tile.type === 'dana_umum'
                  ? 'Dana Umum (THR, arisan, pajak, atau Surat Bebas Penjara).'
                  : 'Kesempatan (pindah kota/stasiun, dividen saham, renovasi, atau Surat Bebas Penjara).'}
              </p>
            </div>
          )}

        </div>

        {/* Sticky Action Footer (always visible without scrolling, 44px+ touch targets) */}
        <div className="shrink-0 px-4 py-3 pb-[calc(0.9rem+var(--sab))] border-t border-white/10 bg-[#0C1917]/80">
          {isBuyDecision ? (
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => dispatchAction({ type: 'DECLINE_PROPERTY', playerId: currentPlayer.id })}
                className="min-h-12 py-3 rounded-2xl bg-[#132623] hover:bg-[#19332F] border border-white/15 font-bold text-sm text-slate-100"
              >
                {gameState.houseRules.noAuction ? 'Lewati' : 'Lelang Properti'}
              </button>
              <button
                type="button"
                disabled={!canAfford}
                onClick={() => dispatchAction({ type: 'BUY_PROPERTY', playerId: currentPlayer.id })}
                className="min-h-12 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 font-bold text-sm text-white shadow-lg"
              >
                {canAfford ? `Beli ${formatRupiah(tile.price ?? 0, true)}` : 'Saldo Kurang'}
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setInspectedTile(null)}
              className="w-full min-h-12 py-3 rounded-2xl bg-[#132623] hover:bg-[#19332F] border border-white/20 font-bold text-sm sm:text-base text-white"
            >
              Tutup
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
