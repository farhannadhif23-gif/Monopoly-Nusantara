import {
  BOARD_TILES,
  COLOR_GROUP_HEX,
  COLOR_GROUP_TILES,
  canBuildHouse,
  canSellHouse,
  formatRupiah,
  getEffectiveHouseCost,
  getUnmortgageCost,
  ownsFullColorGroup,
} from '@monopoli/shared';
import { Home, Minus, Plus, X } from 'lucide-react';
import { useGameStore } from '../store/gameStore';
import { useModalA11y } from '../hooks/useModalA11y';
import { getPlayerRotationDeg } from '../utils/partyLayout';

export function ManagePropertiesModal() {
  const { gameState, playType, showManageModal, setShowManageModal, dispatchAction } = useGameStore();
  const isOpen = Boolean(showManageModal && gameState);
  const dialogRef = useModalA11y({
    active: isOpen,
    onClose: () => setShowManageModal(false),
  });
  if (!isOpen || !gameState) return null;

  const currentPlayer = gameState.players[gameState.currentPlayerIndex];
  const rotateDeg = getPlayerRotationDeg(playType, gameState, currentPlayer.id);
  const owned = Object.values(gameState.properties)
    .filter((pr) => pr.ownerId === currentPlayer.id)
    .sort((a, b) => a.tileIndex - b.tileIndex);

  return (
    <div className="fixed inset-0 z-30 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Kelola Properti"
        tabIndex={-1}
        className={`w-full max-w-lg max-h-[85vh] bg-[#132623] border border-amber-400/30 rounded-3xl flex flex-col overflow-hidden shadow-2xl animate-pop-in focus:outline-none ${
          rotateDeg === 180 ? 'rotate-180' : ''
        }`}
      >
        <div className="p-4 border-b border-white/10 flex items-center justify-between">
          <div>
            <h3 className="font-display text-lg font-bold text-amber-300">Kelola Properti</h3>
            <div className="text-[11px] text-emerald-100/75">
              Stok Bank: 🏠 {gameState.bankHouses} Rumah • 🏨 {gameState.bankHotels} Hotel
            </div>
          </div>
          <button
            type="button"
            aria-label="Tutup kelola properti"
            onClick={() => setShowManageModal(false)}
            className="p-2 rounded-xl bg-[#0C1917] hover:bg-[#19332F]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 overflow-y-auto space-y-2.5 flex-1">
          {owned.length === 0 && (
            <div className="text-center text-slate-400 text-sm py-8">Belum ada properti yang kamu miliki.</div>
          )}

          {owned.map((prop) => {
            const tile = BOARD_TILES[prop.tileIndex];
            const buildCheck = canBuildHouse(gameState, currentPlayer.id, prop.tileIndex);
            const sellCheck = canSellHouse(gameState, currentPlayer.id, prop.tileIndex);
            const isMonopoly = Boolean(tile.group && ownsFullColorGroup(gameState, currentPlayer.id, tile.group));
            const groupHasBuildings = Boolean(
              tile.group && COLOR_GROUP_TILES[tile.group].some((idx) => (gameState.properties[idx]?.houses ?? 0) > 0),
            );
            const mortgageVal = Math.floor((tile.price ?? 0) * 0.5);
            const unmortgageCost = getUnmortgageCost(tile.price ?? 0);

            return (
              <div
                key={prop.tileIndex}
                className="flex flex-col gap-1.5 p-3 rounded-2xl bg-[#0C1917]/85 border border-white/10"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-3.5 h-10 rounded-full shrink-0"
                      style={{ backgroundColor: tile.group ? COLOR_GROUP_HEX[tile.group] : '#64748B' }}
                    />
                    <div className="min-w-0">
                      <div className="font-bold text-sm truncate flex items-center gap-1.5">
                        <span className="truncate">{tile.name}</span>
                        {isMonopoly && (
                          <span className="px-1.5 py-0.5 rounded-md bg-amber-400/20 text-amber-300 text-[9px] font-bold shrink-0">
                            ★ Monopoli
                          </span>
                        )}
                        {prop.mortgaged && <span className="text-[10px] text-rose-400 shrink-0">(Digadai)</span>}
                      </div>
                      <div className="text-[11px] text-slate-400 flex items-center gap-2">
                        {tile.houseCost && (
                          <span>
                            {prop.houses === 5 ? '🏨 Hotel' : `🏠 ${prop.houses} Rumah`} • Bangun{' '}
                            {formatRupiah(getEffectiveHouseCost(gameState, currentPlayer.id, prop.tileIndex), true)}
                          </span>
                        )}
                        {!tile.houseCost && <span>{tile.region}</span>}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {tile.houseCost && !prop.mortgaged && (
                      <>
                        <button
                          type="button"
                          disabled={!sellCheck.ok}
                          aria-label={`Jual bangunan di ${tile.name}`}
                          onClick={() =>
                            dispatchAction({ type: 'SELL_HOUSE', playerId: currentPlayer.id, tileIndex: prop.tileIndex })
                          }
                          title={sellCheck.reason ?? 'Jual Bangunan'}
                          className="p-2 rounded-xl bg-[#132623] hover:bg-[#19332F] border border-white/15 disabled:opacity-30"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={!buildCheck.ok}
                          aria-label={`Bangun rumah atau hotel di ${tile.name}`}
                          onClick={() =>
                            dispatchAction({ type: 'BUILD_HOUSE', playerId: currentPlayer.id, tileIndex: prop.tileIndex })
                          }
                          title={buildCheck.reason ?? 'Bangun Rumah/Hotel'}
                          className="p-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-30 flex items-center gap-0.5 text-xs font-bold"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <Home className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}

                    {prop.mortgaged ? (
                      <button
                        type="button"
                        disabled={currentPlayer.cash < unmortgageCost}
                        onClick={() =>
                          dispatchAction({
                            type: 'UNMORTGAGE_PROPERTY',
                            playerId: currentPlayer.id,
                            tileIndex: prop.tileIndex,
                          })
                        }
                        className="px-2.5 py-2 rounded-xl bg-amber-400 text-slate-950 disabled:opacity-30 font-bold text-[11px]"
                      >
                        Tebus {formatRupiah(unmortgageCost, true)}
                      </button>
                    ) : (
                      prop.houses === 0 && (
                        <button
                          type="button"
                          disabled={groupHasBuildings}
                          title={groupHasBuildings ? 'Jual semua bangunan di grup warna ini dulu' : 'Gadai properti'}
                          onClick={() =>
                            dispatchAction({
                              type: 'MORTGAGE_PROPERTY',
                              playerId: currentPlayer.id,
                              tileIndex: prop.tileIndex,
                            })
                          }
                          className="px-2.5 py-2 rounded-xl bg-[#132623] hover:bg-[#19332F] border border-white/15 disabled:opacity-30 text-slate-200 font-bold text-[11px]"
                        >
                          Gadai +{formatRupiah(mortgageVal, true)}
                        </button>
                      )
                    )}
                  </div>
                </div>
                {tile.houseCost && !prop.mortgaged && !buildCheck.ok && isMonopoly && buildCheck.reason && (
                  <div className="text-[10px] text-amber-300/80 pl-6">{buildCheck.reason}</div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
