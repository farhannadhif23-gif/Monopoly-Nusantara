import { BOARD_TILES, COLOR_GROUP_TILES, canSellHouse, formatRupiah } from '@monopoli/shared';
import { AlertTriangle } from 'lucide-react';
import { useGameStore } from '../store/gameStore';
import { useModalA11y } from '../hooks/useModalA11y';
import { getPlayerRotationDeg, isLocalHumanControlled } from '../utils/partyLayout';

export function DebtModal() {
  const { gameState, playType, profile, dispatchAction } = useGameStore();
  const debt = gameState?.phase === 'DEBT_RESOLUTION' ? gameState.debt : null;
  const debtor = debt ? gameState?.players.find((p) => p.id === debt.debtorId) : null;
  const isMyDebt = Boolean(debt && isLocalHumanControlled(playType, debtor, profile.playerId));
  const rotateDeg = getPlayerRotationDeg(playType, gameState, debtor?.id);
  const dialogRef = useModalA11y({ active: isMyDebt });

  if (!gameState || !debt || !debtor || !isMyDebt) return null;

  const canPayNow = debtor.cash >= debt.amount;
  const owned = Object.values(gameState.properties).filter((p) => p.ownerId === debtor.id);

  return (
    <div className="fixed inset-0 z-40 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Penyelesaian Utang"
        tabIndex={-1}
        className={`w-full max-w-md bg-[#132623] border border-rose-500/60 rounded-3xl p-5 space-y-4 shadow-2xl animate-pop-in focus:outline-none ${
          rotateDeg === 180 ? 'rotate-180' : ''
        }`}
      >
        <div className="flex items-center gap-2 text-rose-400 font-display text-lg font-bold">
          <AlertTriangle className="w-5 h-5" /> Saldo Tidak Cukup!
        </div>
        <div className="bg-[#0C1917]/85 border border-white/10 rounded-2xl p-3 text-xs space-y-1">
          <div className="flex justify-between">
            <span className="text-emerald-100/70">Tagihan ({debt.reason})</span>
            <span className="font-bold text-rose-300">{formatRupiah(debt.amount, true)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-emerald-100/70">Saldo Kamu</span>
            <span className="font-bold text-amber-300">{formatRupiah(debtor.cash, true)}</span>
          </div>
        </div>

        {/* Quick Sell / Mortgage List */}
        <div className="max-h-44 overflow-y-auto space-y-1.5 text-xs">
          {owned.map((prop) => {
            const tile = BOARD_TILES[prop.tileIndex];
            const sellCheck = prop.houses > 0 ? canSellHouse(gameState, debtor.id, prop.tileIndex) : { ok: false };
            const groupHasBuildings = Boolean(
              tile.group && COLOR_GROUP_TILES[tile.group].some((idx) => (gameState.properties[idx]?.houses ?? 0) > 0),
            );
            return (
              <div
                key={prop.tileIndex}
                className="flex items-center justify-between bg-[#0C1917]/80 border border-white/10 px-3 py-2 rounded-xl"
              >
                <span className="font-semibold truncate">{tile.name}</span>
                <div className="flex gap-1.5">
                  {prop.houses > 0 && (
                    <button
                      type="button"
                      disabled={!sellCheck.ok}
                      title={sellCheck.reason}
                      onClick={() =>
                        dispatchAction({ type: 'SELL_HOUSE', playerId: debtor.id, tileIndex: prop.tileIndex })
                      }
                      className={`px-2.5 py-1 rounded-lg font-bold ${
                        sellCheck.ok
                          ? 'bg-amber-400 text-slate-950'
                          : 'bg-slate-700 text-slate-400 cursor-not-allowed'
                      }`}
                    >
                      {prop.houses === 5 ? 'Jual Hotel' : 'Jual Rumah'}
                    </button>
                  )}
                  {!prop.mortgaged && prop.houses === 0 && !groupHasBuildings && (
                    <button
                      type="button"
                      onClick={() =>
                        dispatchAction({ type: 'MORTGAGE_PROPERTY', playerId: debtor.id, tileIndex: prop.tileIndex })
                      }
                      className="px-2.5 py-1 rounded-lg bg-sky-500 text-white font-bold"
                    >
                      Gadai +{formatRupiah(Math.floor((tile.price ?? 0) * 0.5), true)}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div className="grid grid-cols-2 gap-2">
          {canPayNow ? (
            <button
              type="button"
              onClick={() => dispatchAction({ type: 'PAY_DEBT', playerId: debtor.id })}
              className="col-span-2 py-3 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-sm"
            >
              Bayar Utang ({formatRupiah(debt.amount, true)})
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => dispatchAction({ type: 'AUTO_LIQUIDATE_DEBT', playerId: debtor.id })}
                className="py-3 rounded-2xl bg-amber-500 text-slate-950 font-bold text-xs"
              >
                Auto-Likuidasi Aset
              </button>
              <button
                type="button"
                onClick={() => dispatchAction({ type: 'DECLARE_BANKRUPTCY', playerId: debtor.id })}
                className="py-3 rounded-2xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs"
              >
                Menyerah (Bangkrut)
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
