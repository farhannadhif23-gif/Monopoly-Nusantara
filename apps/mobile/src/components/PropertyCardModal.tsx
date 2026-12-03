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
  ownsFullColorGroup,
} from '@monopoli/shared';
import { Eye, X } from 'lucide-react';
import { useGameStore } from '../store/gameStore';
import { useModalA11y } from '../hooks/useModalA11y';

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
  const isMyTurn = Boolean(
    currentPlayer &&
      (playType === 'pass_and_play'
        ? !currentPlayer.isAI
        : currentPlayer.id === profile.playerId && !currentPlayer.isAI),
  );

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
      <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-30 animate-pop-in">
        <button
          type="button"
          onClick={() => setPeeking(false)}
          className="flex items-center gap-2 px-5 py-3 rounded-2xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs shadow-2xl border border-amber-200"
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
  const isQuickMode = gameState.mode === 'quick';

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
    <div className="fixed inset-0 z-30 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={`Kartu properti ${tile.name}`}
        tabIndex={-1}
        className="w-full max-w-sm bg-[#132623] border border-amber-400/30 rounded-3xl overflow-hidden shadow-2xl animate-pop-in focus:outline-none"
      >
        {/* Deed Header */}
        <div className="p-4 text-center relative" style={{ backgroundColor: headerColor }}>
          {isBuyDecision ? (
            <button
              type="button"
              onClick={() => setPeeking(true)}
              title="Intip Papan 3D"
              className="absolute top-3 right-3 px-2.5 py-1 rounded-full bg-black/35 hover:bg-black/50 text-white text-[11px] font-semibold flex items-center gap-1"
            >
              <Eye className="w-3.5 h-3.5" /> Intip
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setInspectedTile(null)}
              aria-label="Tutup kartu properti"
              className="absolute top-3 right-3 p-1.5 rounded-full bg-black/30 text-white"
            >
              <X className="w-4 h-4" />
            </button>
          )}
          <div className="text-[11px] uppercase tracking-widest text-white/85 font-semibold">
            {tile.region ?? tile.type.replace(/_/g, ' ')}
          </div>
          <h3 className="font-display text-2xl font-bold text-white mt-0.5">{tile.name}</h3>
        </div>

        {/* Details */}
        <div className="p-4 space-y-3 text-sm">
          {tile.price && (
            <div className="flex justify-between items-center py-1 border-b border-white/10">
              <span className="text-slate-400">Harga Properti</span>
              <span className="font-extrabold text-amber-300 text-base">{formatRupiah(tile.price, true)}</span>
            </div>
          )}

          {owner && (
            <>
              <div className="flex justify-between items-center text-xs">
                <span className="text-slate-400">Pemilik</span>
                <span className="font-bold flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: owner.color }} />
                  {owner.name} {prop?.mortgaged ? '(Digadai)' : ''}
                </span>
              </div>

              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-emerald-500/15 border border-emerald-400/35 text-xs">
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-emerald-300 font-bold">Sewa Saat Ini</div>
                  <div className="text-[11px] text-slate-300">{statusLabel}</div>
                </div>
                <span className="font-display text-base font-extrabold text-emerald-300">
                  {prop?.mortgaged || ownerPausedInJail
                    ? 'Rp 0'
                    : tile.type === 'utility'
                      ? `${statusLabel.includes('10x') ? '10x' : '4x'} Dadu`
                      : formatRupiah(currentRent, true)}
                </span>
              </div>
            </>
          )}

          {tile.rents && (
            <div className="bg-[#0C1917]/85 border border-white/10 rounded-2xl p-3 space-y-1 text-xs">
              <div
                className={`flex justify-between px-2 py-0.5 rounded-lg ${
                  activeRentTier === 0 ? 'bg-amber-400/20 text-amber-200 font-bold' : ''
                }`}
              >
                <span className={activeRentTier === 0 ? 'text-amber-200' : 'text-slate-400'}>
                  Sewa Dasar {hasMonopoly && activeRentTier === 0 ? '(Monopoli 2x)' : ''}
                </span>
                <span className="font-semibold">
                  {formatRupiah(hasMonopoly ? tile.rents[0] * 2 : tile.rents[0], true)}
                </span>
              </div>
              {(isQuickMode ? [1, 2, 3] : [1, 2, 3, 4]).map((h) => (
                <div
                  key={h}
                  className={`flex justify-between px-2 py-0.5 rounded-lg ${
                    activeRentTier === h ? 'bg-emerald-500/25 text-emerald-200 font-bold' : ''
                  }`}
                >
                  <span className={activeRentTier === h ? 'text-emerald-200' : 'text-slate-400'}>
                    {h} Rumah
                  </span>
                  <span className="font-semibold">{formatRupiah(tile.rents![h], true)}</span>
                </div>
              ))}
              <div
                className={`flex justify-between px-2 py-0.5 rounded-lg ${
                  activeRentTier === 5 ? 'bg-amber-400/25 text-amber-200 font-bold' : 'text-amber-300'
                }`}
              >
                <span>Hotel {isQuickMode ? '(Upgrade dari 3 Rumah)' : '(Upgrade dari 4 Rumah)'}</span>
                <span className="font-bold">{formatRupiah(tile.rents[5], true)}</span>
              </div>
              {tile.houseCost && (
                <div className="flex justify-between pt-1.5 mt-1 border-t border-white/10 px-2">
                  <span className="text-slate-400">Biaya Bangun Rumah</span>
                  <span className="font-semibold">{formatRupiah(tile.houseCost, true)}</span>
                </div>
              )}
              {tile.price && (
                <div className="flex justify-between px-2 text-[11px] text-slate-400">
                  <span>Nilai Gadai / Tebus</span>
                  <span>
                    {formatRupiah(Math.floor(tile.price * 0.5), true)} / {formatRupiah(Math.ceil(tile.price * 0.55), true)}
                  </span>
                </div>
              )}
            </div>
          )}

          {tile.type === 'transport' && (
            <div className="bg-[#0C1917]/85 border border-white/10 rounded-2xl p-3 text-xs text-slate-300">
              Sewa berdasarkan jumlah Transportasi dimiliki: <b>Rp 250 rb</b> (1), <b>Rp 500 rb</b> (2),{' '}
              <b>Rp 1 jt</b> (3), <b>Rp 2 jt</b> (4).
            </div>
          )}

          {tile.type === 'utility' && (
            <div className="bg-[#0C1917]/85 border border-white/10 rounded-2xl p-3 text-xs text-slate-300">
              Miliki 1 Utilitas: sewa <b>4x dadu</b> (×Rp 10 rb). Miliki 2 Utilitas: <b>10x dadu</b>.
            </div>
          )}

          {/* Special Non-Ownable Tiles Info */}
          {tile.type === 'start' && (
            <div className="bg-[#0C1917]/85 border border-white/10 rounded-2xl p-3 text-xs text-slate-200 space-y-1">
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
            <div className="bg-[#0C1917]/85 border border-white/10 rounded-2xl p-3 text-xs text-slate-200 space-y-1">
              <div className="font-bold text-amber-300">Penjara / Cuma Lewat</div>
              <p>
                Jika cuma mampir, aman tanpa denda. Jika ditahan, keluar dengan <b>dadu kembar</b>,{' '}
                <b>Kartu Bebas Penjara</b>, atau bayar denda <b>{formatRupiah(JAIL_FINE, true)}</b> (maks 3 giliran).
              </p>
            </div>
          )}

          {tile.type === 'free_parking' && (
            <div className="bg-[#0C1917]/85 border border-white/10 rounded-2xl p-3 text-xs text-slate-200 space-y-1.5">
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
            <div className="bg-[#0C1917]/85 border border-white/10 rounded-2xl p-3 text-xs text-slate-200 space-y-1">
              <div className="font-bold text-rose-300">Masuk Penjara</div>
              <p>Pemain yang mendarat di sini langsung dipindahkan ke Penjara tanpa melewati MULAI.</p>
            </div>
          )}

          {tile.type === 'tax' && (
            <div className="bg-[#0C1917]/85 border border-white/10 rounded-2xl p-3 text-xs text-slate-200 space-y-1">
              <div className="font-bold text-rose-300">{tile.name}</div>
              <p>
                Wajib membayar pajak sebesar <b>{formatRupiah(tile.taxAmount ?? 1_000_000, true)}</b>
                {gameState.houseRules.freeParkingPot ? ' (masuk ke Dana Parkir Bebas).' : ' ke Bank.'}
              </p>
            </div>
          )}

          {(tile.type === 'dana_umum' || tile.type === 'kesempatan') && (
            <div className="bg-[#0C1917]/85 border border-white/10 rounded-2xl p-3 text-xs text-slate-200 space-y-1">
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

          {/* Action Buttons */}
          {isBuyDecision ? (
            <div className="grid grid-cols-2 gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => dispatchAction({ type: 'DECLINE_PROPERTY', playerId: currentPlayer.id })}
                className="py-3 rounded-2xl bg-[#0C1917] hover:bg-[#19332F] border border-white/15 font-bold text-xs text-slate-200"
              >
                {gameState.houseRules.noAuction ? 'Lewati' : 'Lelang Properti'}
              </button>
              <button
                type="button"
                disabled={!canAfford}
                onClick={() => dispatchAction({ type: 'BUY_PROPERTY', playerId: currentPlayer.id })}
                className="py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 font-bold text-xs text-white shadow-lg"
              >
                {canAfford ? `Beli ${formatRupiah(tile.price ?? 0, true)}` : 'Saldo Kurang'}
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setInspectedTile(null)}
              className="w-full py-2.5 rounded-2xl bg-[#0C1917] hover:bg-[#19332F] border border-white/15 font-bold text-xs"
            >
              Tutup
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
