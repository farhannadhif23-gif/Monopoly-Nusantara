import { useEffect, useState } from 'react';
import {
  BOARD_TILES,
  COALITION_ROUNDS,
  COLOR_GROUP_HEX,
  COLOR_GROUP_TILES,
  DIRTY_TRICK_DEFS,
  OTT_BOUNTY_AMOUNT,
  SIDE_BET_STAKE,
  TAKEOVER_TIMEOUT_MS,
  areInCoalition,
  formatRupiah,
  getCorruptionTier,
  getDirtyTrickCost,
  getPlayerCoalition,
  type ColorGroup,
  type DirtyTrickId,
  type SideBetType,
} from '@monopoli/shared';
import { Landmark, Scale, ShieldAlert, Swords, Users, X } from 'lucide-react';
import { useGameStore } from '../store/gameStore';
import { useModalA11y } from '../hooks/useModalA11y';
import { getPlayerRotationDeg, isLocalHumanControlled } from '../utils/partyLayout';

const REGION_LABEL: Record<ColorGroup, string> = {
  brown: 'Sumatera',
  light_blue: 'Jawa Barat',
  magenta: 'Jawa Tengah & DIY',
  orange: 'Jawa Timur',
  red: 'Kalimantan & Sulawesi',
  yellow: 'Nusa Tenggara & Papua',
  green: 'Bali',
  dark_blue: 'DKI Jakarta',
};

type HubTab = 'lobi' | 'talangan' | 'koalisi';

export function OligarkiHubModal() {
  const { gameState, playType, profile, showOligarkiModal, setShowOligarkiModal, dispatchAction } = useGameStore();
  const [tab, setTab] = useState<HubTab>('lobi');
  const [expandedTrick, setExpandedTrick] = useState<DirtyTrickId | null>(null);

  const dialogRef = useModalA11y({
    active: Boolean(showOligarkiModal && gameState && gameState.mode === 'oligarki'),
    onClose: () => setShowOligarkiModal(false),
  });

  if (!showOligarkiModal || !gameState || gameState.mode !== 'oligarki') return null;

  const actor = gameState.players[gameState.currentPlayerIndex];
  if (!actor || !isLocalHumanControlled(playType, actor, profile.playerId)) return null;

  const canAct = gameState.phase === 'WAITING_ROLL' || gameState.phase === 'TURN_END';
  const curRound = gameState.roundNumber ?? 1;
  const corruption = actor.corruption ?? 0;
  const tier = getCorruptionTier(corruption);
  const activeCoalition = getPlayerCoalition(gameState, actor.id);
  const partnerId = activeCoalition
    ? activeCoalition.playerIds[0] === actor.id
      ? activeCoalition.playerIds[1]
      : activeCoalition.playerIds[0]
    : null;
  const partner = partnerId ? gameState.players.find((p) => p.id === partnerId) : null;
  const vendettaTarget = actor.vendettaAgainstId
    ? gameState.players.find((p) => p.id === actor.vendettaAgainstId && !p.bankrupt)
    : null;

  const opponents = gameState.players.filter((p) => p.id !== actor.id && !p.bankrupt);
  const opponentBuildings = Object.values(gameState.properties).filter((pr) => {
    if (!pr.ownerId || pr.ownerId === actor.id || pr.houses <= 0) return false;
    if (pr.shieldedUntilRound && curRound <= pr.shieldedUntilRound) return false;
    return true;
  });
  const ownedGroups = (Object.keys(COLOR_GROUP_TILES) as ColorGroup[]).filter((grp) =>
    COLOR_GROUP_TILES[grp].some((idx) => gameState.properties[idx]?.ownerId === actor.id),
  );

  const rotationDeg = getPlayerRotationDeg(playType, gameState, actor.id);

  return (
    <div className="fixed inset-0 z-50 bg-black/78 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Ruang Lobi Gelap & Anggaran Siluman"
        tabIndex={-1}
        style={rotationDeg ? { transform: `rotate(${rotationDeg}deg)` } : undefined}
        className="w-full max-w-lg max-h-[88dvh] bg-[#132623] border-2 border-rose-400/55 rounded-3xl flex flex-col overflow-hidden shadow-2xl animate-pop-in focus:outline-none"
      >
        {/* Header */}
        <div className="p-4 bg-gradient-to-r from-[#3B1D0E] via-[#261215] to-[#132623] border-b border-amber-400/25">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-2xl bg-rose-500/25 border border-rose-400/60 flex items-center justify-center text-amber-300 shrink-0">
                <Landmark className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h3 className="font-display text-base sm:text-lg font-bold text-amber-300 truncate">
                  Ruang Lobi Gelap — {actor.name}
                </h3>
                <div className="text-[11px] text-emerald-100/80 flex items-center gap-2 flex-wrap">
                  <span>Kas: <strong className="text-amber-300">{formatRupiah(actor.cash, true)}</strong></span>
                  <span>•</span>
                  <span>Inflasi: <strong className="text-rose-300">{(gameState.inflationMultiplier ?? 1).toFixed(2)}×</strong></span>
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowOligarkiModal(false)}
              aria-label="Tutup Ruang Lobi Gelap"
              className="p-2 rounded-xl bg-[#0C1917] hover:bg-[#19332F] border border-white/10 text-slate-200"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Corruption Meter */}
          <div className="mt-3 rounded-2xl bg-[#0C1917]/85 border border-white/10 p-2.5 space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-bold flex items-center gap-1.5">
                <ShieldAlert className={`w-3.5 h-3.5 ${tier.isOTT ? 'text-rose-400 motion-safe:animate-pulse' : 'text-amber-300'}`} />
                <span className={tier.isOTT ? 'text-rose-300' : 'text-amber-200'}>
                  {tier.label} ({corruption}/100)
                </span>
              </span>
              <span className="text-[10px] font-bold text-emerald-300">
                Sewa {Math.round(tier.rentMultiplier * 100)}%
                {tier.taxMultiplier > 1 ? ` • Pajak ${tier.taxMultiplier}×` : ''}
              </span>
            </div>
            <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
              <div
                className={`h-full transition-all duration-300 ${
                  corruption >= 100
                    ? 'bg-gradient-to-r from-rose-500 to-red-600'
                    : corruption >= 75
                      ? 'bg-gradient-to-r from-orange-500 to-rose-500'
                      : corruption >= 40
                        ? 'bg-gradient-to-r from-amber-400 to-orange-500'
                        : 'bg-emerald-400'
                }`}
                style={{ width: `${Math.min(100, corruption)}%` }}
              />
            </div>
            {tier.isOTT && (
              <div className="text-[10px] text-rose-300 font-bold">
                🚨 BAHAYA OTT! Lempar dadu total 7 → denda 20% + Rutan! Lawan bisa klaim Bounty {formatRupiah(OTT_BOUNTY_AMOUNT, true)}!
              </div>
            )}
            {vendettaTarget && (
              <div className="text-[10px] text-amber-300 font-bold">
                🔥 DENDAM AKTIF vs {vendettaTarget.name}: Diskon 50% untuk 1× trik Lobi Gelap ke dia!
              </div>
            )}
          </div>
        </div>

        {/* Tabs */}
        <div className="grid grid-cols-3 gap-1.5 p-2.5 bg-[#0C1917]/75 border-b border-white/10 text-xs font-bold">
          <button
            type="button"
            onClick={() => setTab('lobi')}
            className={`py-2 px-2 rounded-xl border transition ${
              tab === 'lobi'
                ? 'bg-rose-500/25 border-rose-400 text-amber-200'
                : 'bg-[#132623] border-white/10 text-slate-300 hover:bg-[#19332F]'
            }`}
          >
            🕵️ Lobi Gelap
          </button>
          <button
            type="button"
            onClick={() => setTab('talangan')}
            className={`py-2 px-2 rounded-xl border transition ${
              tab === 'talangan'
                ? 'bg-amber-400/20 border-amber-400 text-amber-200'
                : 'bg-[#132623] border-white/10 text-slate-300 hover:bg-[#19332F]'
            }`}
          >
            🏦 Talangan {(actor.loanAmount ?? 0) > 0 ? '●' : ''}
          </button>
          <button
            type="button"
            onClick={() => setTab('koalisi')}
            className={`py-2 px-2 rounded-xl border transition ${
              tab === 'koalisi'
                ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                : 'bg-[#132623] border-white/10 text-slate-300 hover:bg-[#19332F]'
            }`}
          >
            🤝 Koalisi {partner ? '●' : ''}
          </button>
        </div>

        {/* Body */}
        <div className="p-3.5 overflow-y-auto space-y-2.5 flex-1 text-xs">
          {tab === 'lobi' && (
            <>
              {gameState.usedDirtyTrickThisTurn && (
                <div className="px-3 py-2 rounded-xl bg-amber-400/15 border border-amber-400/40 text-amber-200 text-[11px] font-semibold">
                  Kamu sudah memakai 1 manuver Lobi Gelap di giliran ini. Tunggu giliran berikutnya.
                </div>
              )}

              {DIRTY_TRICK_DEFS.map((trick) => {
                const readyRound = actor.dirtyTrickCooldowns?.[trick.id] ?? 0;
                const cdLeft = Math.max(0, readyRound - curRound);
                const isExpanded = expandedTrick === trick.id;
                const baseCost = getDirtyTrickCost(gameState, actor.id, trick.id);
                const disabledBase =
                  !canAct ||
                  Boolean(gameState.usedDirtyTrickThisTurn) ||
                  cdLeft > 0 ||
                  (trick.id === 'studi_banding' && Boolean(actor.hasMagnetReady));

                return (
                  <div
                    key={trick.id}
                    className={`rounded-2xl border p-3 transition ${
                      disabledBase
                        ? 'bg-[#0C1917]/55 border-white/10 opacity-65'
                        : isExpanded
                          ? 'bg-[#1B2F2B] border-amber-400/60'
                          : 'bg-[#0C1917]/85 border-white/15'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-bold text-sm text-white flex items-center gap-1.5 flex-wrap">
                          <span>{trick.icon}</span>
                          <span>{trick.name}</span>
                          {cdLeft > 0 && (
                            <span className="px-1.5 py-0.5 rounded-md bg-slate-700 text-slate-300 text-[10px]">
                              CD {cdLeft}R
                            </span>
                          )}
                          {trick.id === 'studi_banding' && actor.hasMagnetReady && (
                            <span className="px-1.5 py-0.5 rounded-md bg-emerald-500/25 text-emerald-300 text-[10px]">
                              SIAP PAKAI
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-emerald-100/75 mt-0.5 leading-snug">{trick.description}</p>
                        <div className="flex items-center gap-2 mt-1.5 text-[10px] font-bold">
                          <span className="text-amber-300">Biaya: {formatRupiah(baseCost, true)}</span>
                          <span className="text-rose-300">+{trick.corruptionGain} Korupsi</span>
                          <span className="text-slate-400">CD {trick.cooldownRounds}R</span>
                        </div>
                      </div>

                      {trick.targetType === 'self' ? (
                        <button
                          type="button"
                          disabled={disabledBase || actor.cash < baseCost}
                          onClick={() => {
                            if (dispatchAction({ type: 'USE_DIRTY_TRICK', playerId: actor.id, trickId: trick.id })) {
                              setShowOligarkiModal(false);
                            }
                          }}
                          className="px-3 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-slate-950 font-extrabold text-[11px] shrink-0"
                        >
                          Aktifkan
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={disabledBase}
                          onClick={() => setExpandedTrick(isExpanded ? null : trick.id)}
                          className="px-3 py-2 rounded-xl bg-rose-500/25 hover:bg-rose-500/40 disabled:opacity-40 border border-rose-400/50 text-rose-100 font-bold text-[11px] shrink-0"
                        >
                          {isExpanded ? 'Tutup' : 'Pilih Target'}
                        </button>
                      )}
                    </div>

                    {/* Inline Target Picker */}
                    {isExpanded && !disabledBase && (
                      <div className="mt-2.5 pt-2.5 border-t border-white/10 space-y-1.5">
                        {trick.targetType === 'opponent' &&
                          (opponents.length === 0 ? (
                            <div className="text-slate-400 text-[11px]">Tidak ada lawan aktif.</div>
                          ) : (
                            opponents.map((opp) => {
                              const cost = getDirtyTrickCost(gameState, actor.id, trick.id, opp.id);
                              const isVendetta = actor.vendettaAgainstId === opp.id;
                              const isAlly = areInCoalition(gameState, actor.id, opp.id);
                              const canHit = !opp.inJail && actor.cash >= cost;
                              return (
                                <button
                                  key={opp.id}
                                  type="button"
                                  disabled={!canHit}
                                  onClick={() => {
                                    if (
                                      dispatchAction({
                                        type: 'USE_DIRTY_TRICK',
                                        playerId: actor.id,
                                        trickId: trick.id,
                                        targetPlayerId: opp.id,
                                      })
                                    ) {
                                      setExpandedTrick(null);
                                      setShowOligarkiModal(false);
                                    }
                                  }}
                                  className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#132623] hover:bg-rose-950/60 disabled:opacity-40 border border-white/10 text-left"
                                >
                                  <div className="flex items-center gap-2 min-w-0">
                                    <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: opp.color }} />
                                    <span className="font-bold text-white truncate">{opp.name}</span>
                                    {opp.inJail && <span className="text-[10px] text-orange-300">(Sudah di Rutan)</span>}
                                    {isAlly && <span className="text-[10px] text-emerald-300">(Sekutu)</span>}
                                    {isVendetta && (
                                      <span className="px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-300 text-[9px] font-extrabold">
                                        -50% DENDAM
                                      </span>
                                    )}
                                    {(opp.corruption ?? 0) >= 100 && (
                                      <span className="px-1.5 py-0.5 rounded bg-rose-500/30 text-rose-200 text-[9px] font-extrabold">
                                        🚨 +Rp 2 jt OTT!
                                      </span>
                                    )}
                                  </div>
                                  <span className="font-extrabold text-amber-300 shrink-0">{formatRupiah(cost, true)}</span>
                                </button>
                              );
                            })
                          ))}

                        {trick.targetType === 'opponent_building' &&
                          (opponentBuildings.length === 0 ? (
                            <div className="text-slate-400 text-[11px]">
                              Belum ada bangunan lawan yang bisa disegel (atau sedang dilindungi Bekingan).
                            </div>
                          ) : (
                            opponentBuildings.map((pr) => {
                              const tile = BOARD_TILES[pr.tileIndex];
                              const owner = gameState.players.find((p) => p.id === pr.ownerId);
                              const cost = getDirtyTrickCost(gameState, actor.id, trick.id, pr.ownerId ?? undefined);
                              return (
                                <button
                                  key={pr.tileIndex}
                                  type="button"
                                  disabled={actor.cash < cost}
                                  onClick={() => {
                                    if (
                                      dispatchAction({
                                        type: 'USE_DIRTY_TRICK',
                                        playerId: actor.id,
                                        trickId: trick.id,
                                        targetTileIndex: pr.tileIndex,
                                      })
                                    ) {
                                      setExpandedTrick(null);
                                      setShowOligarkiModal(false);
                                    }
                                  }}
                                  className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#132623] hover:bg-rose-950/60 disabled:opacity-40 border border-white/10 text-left"
                                >
                                  <div className="flex items-center gap-2 min-w-0">
                                    <span
                                      className="w-2.5 h-5 rounded-sm shrink-0"
                                      style={{ backgroundColor: tile.group ? COLOR_GROUP_HEX[tile.group] : '#64748B' }}
                                    />
                                    <div className="min-w-0">
                                      <div className="font-bold text-white truncate">
                                        {tile.name} ({pr.houses >= 5 ? '🏨 Hotel' : `🏠 ${pr.houses}`})
                                      </div>
                                      <div className="text-[10px] text-slate-400 truncate">Milik {owner?.name ?? 'Lawan'}</div>
                                    </div>
                                  </div>
                                  <span className="font-extrabold text-amber-300 shrink-0">{formatRupiah(cost, true)}</span>
                                </button>
                              );
                            })
                          ))}

                        {trick.targetType === 'own_group' &&
                          (ownedGroups.length === 0 ? (
                            <div className="text-slate-400 text-[11px]">Kamu belum memiliki properti kota untuk target ini.</div>
                          ) : (
                            ownedGroups.map((grp) => {
                              const count = COLOR_GROUP_TILES[grp].filter(
                                (idx) => gameState.properties[idx]?.ownerId === actor.id,
                              ).length;
                              return (
                                <button
                                  key={grp}
                                  type="button"
                                  disabled={actor.cash < baseCost}
                                  onClick={() => {
                                    if (
                                      dispatchAction({
                                        type: 'USE_DIRTY_TRICK',
                                        playerId: actor.id,
                                        trickId: trick.id,
                                        targetGroup: grp,
                                      })
                                    ) {
                                      setExpandedTrick(null);
                                      setShowOligarkiModal(false);
                                    }
                                  }}
                                  className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#132623] hover:bg-amber-950/50 disabled:opacity-40 border border-white/10 text-left"
                                >
                                  <div className="flex items-center gap-2">
                                    <span className="w-3 h-3 rounded-sm shrink-0" style={{ backgroundColor: COLOR_GROUP_HEX[grp] }} />
                                    <span className="font-bold text-white">
                                      Blok {REGION_LABEL[grp]} ({count}/{COLOR_GROUP_TILES[grp].length} kota)
                                    </span>
                                  </div>
                                  <span className="font-extrabold text-amber-300">{formatRupiah(baseCost, true)}</span>
                                </button>
                              );
                            })
                          ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </>
          )}

          {tab === 'talangan' && (
            <div className="space-y-3">
              <div className="rounded-2xl bg-[#0C1917]/85 border border-amber-400/30 p-3.5 space-y-2">
                <div className="font-display text-sm font-bold text-amber-300">🏦 Dana Talangan (Pinjaman Kilat)</div>
                <p className="text-[11px] text-emerald-100/80 leading-relaxed">
                  Suntik modal instan untuk bangun proyek atau rebut tanah lawan! Tapi hati-hati: utang berbunga{' '}
                  <strong className="text-rose-300">+25% setiap melewati MULAI</strong>, dan jika belum lunas dalam{' '}
                  <strong className="text-rose-300">2 putaran</strong>, <strong>Satgas Sita Aset</strong> langsung menyita properti termahalmu!
                </p>
              </div>

              {(actor.loanAmount ?? 0) > 0 ? (
                <div className="rounded-2xl bg-rose-950/45 border border-rose-400/50 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-rose-200">Total Tagihan Aktif</span>
                    <span className="font-display text-lg font-extrabold text-amber-300">
                      {formatRupiah(actor.loanAmount ?? 0)}
                    </span>
                  </div>
                  <div className="text-[11px] text-rose-200/90">
                    Sisa jatuh tempo: <strong>{actor.loanLapsLeft ?? 0} putaran</strong> melewati MULAI sebelum penyitaan.
                  </div>
                  <button
                    type="button"
                    disabled={!canAct || actor.cash < (actor.loanAmount ?? 0)}
                    onClick={() => {
                      if (dispatchAction({ type: 'REPAY_LOAN', playerId: actor.id })) {
                        setShowOligarkiModal(false);
                      }
                    }}
                    className="w-full py-3 rounded-2xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-slate-950 font-extrabold text-xs shadow-lg"
                  >
                    💰 Lunasi Dana Talangan ({formatRupiah(actor.loanAmount ?? 0, true)})
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {([3_000_000, 5_000_000] as const).map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      disabled={!canAct}
                      onClick={() => {
                        if (dispatchAction({ type: 'TAKE_LOAN', playerId: actor.id, amount: amt })) {
                          setShowOligarkiModal(false);
                        }
                      }}
                      className="p-3.5 rounded-2xl bg-[#0C1917]/90 hover:bg-amber-950/45 disabled:opacity-40 border border-amber-400/40 text-left space-y-1 transition"
                    >
                      <div className="font-display text-base font-extrabold text-amber-300">
                        +{formatRupiah(amt, true)}
                      </div>
                      <div className="text-[11px] text-slate-200 font-semibold">Dana Talangan Instan</div>
                      <div className="text-[10px] text-rose-300 font-bold">+10 Korupsi • Bunga 25%/lap • Max 2 lap</div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'koalisi' && (
            <div className="space-y-3">
              <div className="rounded-2xl bg-[#0C1917]/85 border border-emerald-400/30 p-3.5 space-y-1.5">
                <div className="font-display text-sm font-bold text-emerald-300 flex items-center gap-1.5">
                  <Users className="w-4 h-4" /> Koalisi Gemuk &amp; Pecah Kongsi
                </div>
                <p className="text-[11px] text-emerald-100/80 leading-relaxed">
                  Sekutu saling <strong>bebas sewa (Rp 0)</strong> dan dapat <strong>diskon 20% Lobi Gelap</strong> ke pemain
                  luar selama {COALITION_ROUNDS} ronde. Tapi kapan saja, salah satu bisa menekan{' '}
                  <strong className="text-rose-300">PECAH KONGSI</strong> untuk mengkhianati sekutu &amp; mencuri 20% kasnya!
                </p>
              </div>

              {activeCoalition && partner ? (
                <div className="rounded-2xl bg-emerald-950/45 border border-emerald-400/50 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="w-3.5 h-3.5 rounded-full" style={{ backgroundColor: partner.color }} />
                      <div>
                        <div className="font-bold text-sm text-white">Sekutu: {partner.name}</div>
                        <div className="text-[11px] text-emerald-300">
                          Sisa {activeCoalition.remainingRounds} ronde • Kas sekutu: {formatRupiah(partner.cash, true)}
                        </div>
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={!canAct}
                    onClick={() => {
                      if (dispatchAction({ type: 'BETRAY_COALITION', playerId: actor.id })) {
                        setShowOligarkiModal(false);
                      }
                    }}
                    className="w-full py-3 rounded-2xl bg-gradient-to-r from-rose-600 to-red-700 hover:from-rose-500 hover:to-red-600 disabled:opacity-40 text-white font-extrabold text-xs flex items-center justify-center gap-2 shadow-xl"
                  >
                    <Swords className="w-4 h-4" />
                    <span>
                      PECAH KONGSI! Curi {formatRupiah(Math.min(3_000_000, Math.floor(partner.cash * 0.2)), true)} (+30 Korupsi)
                    </span>
                  </button>
                </div>
              ) : (
                <div className="space-y-2">
                  {gameState.pendingCoalitionProposal && (
                    <div className="px-3 py-2 rounded-xl bg-amber-400/15 border border-amber-400/40 text-amber-200 text-[11px]">
                      Ada proposal koalisi yang sedang menunggu jawaban...
                    </div>
                  )}
                  {opponents.map((opp) => {
                    const oppBusy = Boolean(getPlayerCoalition(gameState, opp.id));
                    return (
                      <div
                        key={opp.id}
                        className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-2xl bg-[#0C1917]/85 border border-white/10"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: opp.color }} />
                          <div className="min-w-0">
                            <div className="font-bold text-white truncate">{opp.name}</div>
                            <div className="text-[10px] text-slate-400">
                              Kas {formatRupiah(opp.cash, true)} {oppBusy ? '• Sudah berkoalisi' : ''}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={!canAct || oppBusy || Boolean(gameState.pendingCoalitionProposal)}
                          onClick={() => {
                            if (dispatchAction({ type: 'PROPOSE_COALITION', playerId: actor.id, targetPlayerId: opp.id })) {
                              setShowOligarkiModal(false);
                            }
                          }}
                          className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-bold text-[11px] shrink-0"
                        >
                          Ajak Koalisi
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function TakeoverModal() {
  const { gameState, playType, profile, dispatchAction } = useGameStore();
  const [nowMs, setNowMs] = useState(Date.now());

  const takeover = gameState?.phase === 'AWAITING_TAKEOVER' ? gameState.pendingTakeover : null;

  useEffect(() => {
    if (!takeover) return;
    setNowMs(Date.now());
    const t = window.setInterval(() => {
      const now = Date.now();
      setNowMs(now);
      if (playType !== 'online' && now >= takeover.expiresAt) {
        window.clearInterval(t);
        dispatchAction({ type: 'RESOLVE_TAKEOVER' });
      }
    }, 200);
    return () => window.clearInterval(t);
  }, [takeover, playType, dispatchAction]);

  const dialogRef = useModalA11y({ active: Boolean(takeover) });

  if (!gameState || !takeover) return null;

  const tile = BOARD_TILES[takeover.tileIndex];
  const attacker = gameState.players.find((p) => p.id === takeover.attackerId);
  const defender = gameState.players.find((p) => p.id === takeover.defenderId);
  if (!tile || !attacker || !defender) return null;

  const isDefenderLocal = isLocalHumanControlled(playType, defender, profile.playerId);
  const remainingMs = Math.max(0, takeover.expiresAt - nowMs);
  const pct = Math.min(100, Math.max(0, (remainingMs / TAKEOVER_TIMEOUT_MS) * 100));
  const rotationDeg = getPlayerRotationDeg(playType, gameState, defender.id);

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Sidang Sengketa Sertifikat Ganda"
        tabIndex={-1}
        style={rotationDeg ? { transform: `rotate(${rotationDeg}deg)` } : undefined}
        className="w-full max-w-md bg-[#132623] border-2 border-rose-400 rounded-3xl overflow-hidden shadow-2xl animate-pop-in focus:outline-none"
      >
        <div className="p-4 bg-gradient-to-r from-rose-950 via-[#3B1D0E] to-amber-950 border-b border-rose-400/35 text-center space-y-1">
          <div className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-rose-500/25 border border-rose-400/60 text-rose-200 text-[10px] font-extrabold uppercase tracking-wider">
            <Scale className="w-3.5 h-3.5" /> Sidang Sengketa Tanah
          </div>
          <h3 className="font-display text-xl font-bold text-amber-300">📜 SERTIFIKAT GANDA!</h3>
          <p className="text-xs text-emerald-100/90">
            <strong style={{ color: attacker.color }}>{attacker.name}</strong> menggugat kepemilikan{' '}
            <strong className="text-white">{tile.name}</strong> milik{' '}
            <strong style={{ color: defender.color }}>{defender.name}</strong>!
          </p>
        </div>

        {/* Countdown bar */}
        <div className="w-full h-2 bg-slate-900">
          <div
            className="h-full bg-gradient-to-r from-amber-400 to-rose-500 transition-all duration-200"
            style={{ width: `${pct}%` }}
          />
        </div>

        <div className="p-4 space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-2xl bg-[#0C1917] border border-white/10 p-3 text-center">
              <div className="text-[10px] uppercase text-slate-400 font-bold">Tebusan Penyerang</div>
              <div className="font-display text-base font-extrabold text-emerald-300 mt-0.5">
                {formatRupiah(takeover.offerAmount, true)}
              </div>
            </div>
            <div className="rounded-2xl bg-[#0C1917] border border-rose-400/35 p-3 text-center">
              <div className="text-[10px] uppercase text-rose-300 font-bold">Biaya Banding (30%)</div>
              <div className="font-display text-base font-extrabold text-amber-300 mt-0.5">
                {formatRupiah(takeover.defendCost, true)}
              </div>
            </div>
          </div>

          <div className="text-center text-[11px] text-slate-300">
            Waktu putusan hakim: <strong className="font-mono text-amber-300">{Math.ceil(remainingMs / 1000)} detik</strong>
          </div>

          {isDefenderLocal ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                disabled={defender.cash < takeover.defendCost}
                onClick={() => dispatchAction({ type: 'RESPOND_TAKEOVER', playerId: defender.id, defend: true })}
                className="py-3 px-3 rounded-2xl bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-slate-950 font-extrabold text-xs shadow-lg"
              >
                ⚖️ Banding (-{formatRupiah(takeover.defendCost, true)})
              </button>
              <button
                type="button"
                onClick={() => dispatchAction({ type: 'RESPOND_TAKEOVER', playerId: defender.id, defend: false })}
                className="py-3 px-3 rounded-2xl bg-rose-600 hover:bg-rose-500 text-white font-extrabold text-xs shadow-lg"
              >
                🏳️ Relakan (+{formatRupiah(takeover.offerAmount, true)})
              </button>
            </div>
          ) : (
            <div className="text-center py-2.5 rounded-2xl bg-[#0C1917] border border-white/10 text-amber-200 font-semibold">
              Menunggu keputusan banding dari {defender.name}...
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function MagnetShiftModal() {
  const { gameState, playType, profile, rolling, diceReveal, dispatchAction } = useGameStore();

  const active = Boolean(
    !rolling &&
      !diceReveal &&
      gameState &&
      gameState.phase === 'AWAITING_MAGNET' &&
      gameState.pendingMagnetDice,
  );
  const actor = gameState ? gameState.players[gameState.currentPlayerIndex] : null;
  const isLocal = Boolean(actor && isLocalHumanControlled(playType, actor, profile.playerId));
  const dialogRef = useModalA11y({ active: active && isLocal });

  if (!active || !gameState || !actor || !isLocal || !gameState.pendingMagnetDice) return null;

  const [d1, d2] = gameState.pendingMagnetDice;
  const baseTotal = d1 + d2;
  const rotationDeg = getPlayerRotationDeg(playType, gameState, actor.id);

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Pilih geseran Dadu Magnet Studi Banding"
        tabIndex={-1}
        style={rotationDeg ? { transform: `rotate(${rotationDeg}deg)` } : undefined}
        className="w-full max-w-md bg-[#132623] border-2 border-amber-400 rounded-3xl p-4 space-y-3.5 shadow-2xl animate-pop-in focus:outline-none"
      >
        <div className="text-center space-y-1">
          <div className="text-[10px] uppercase tracking-widest font-extrabold text-amber-300">
            ✈️ Studi Banding Aktif
          </div>
          <h3 className="font-display text-lg font-bold text-white">
            Dadu: {d1} + {d2} = {baseTotal} — Geser Langkahmu!
          </h3>
          <p className="text-xs text-emerald-100/80">Pilih mendarat lebih cepat, tetap, atau lebih jauh 1 petak:</p>
        </div>

        <div className="space-y-2">
          {([-1, 0, 1] as const).map((shift) => {
            const steps = Math.max(1, baseTotal + shift);
            const destIdx = (actor.position + steps) % 40;
            const tile = BOARD_TILES[destIdx];
            const prop = gameState.properties[destIdx];
            const owner = prop?.ownerId ? gameState.players.find((p) => p.id === prop.ownerId) : null;
            const statusText = owner
              ? owner.id === actor.id
                ? 'Milikmu sendiri'
                : `Milik ${owner.name}${prop.houses >= 5 ? ' (🏨 Hotel!)' : prop.houses > 0 ? ` (🏠 ${prop.houses})` : ''}`
              : tile.type === 'go_to_jail'
                ? '⚠️ Masuk Penjara!'
                : tile.type === 'tax'
                  ? `⚠️ Pajak ${formatRupiah(tile.taxAmount ?? 0, true)}`
                  : tile.price
                    ? `Tersedia • ${formatRupiah(tile.price, true)}`
                    : 'Petak Spesial';

            return (
              <button
                key={shift}
                type="button"
                onClick={() => dispatchAction({ type: 'CHOOSE_MAGNET_SHIFT', playerId: actor.id, shift })}
                className="w-full flex items-center justify-between gap-2 px-3.5 py-3 rounded-2xl bg-[#0C1917] hover:bg-[#19332F] border border-amber-400/35 text-left transition"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="px-2.5 py-1 rounded-xl bg-amber-400 text-slate-950 font-mono font-extrabold text-xs shrink-0">
                    {shift === 0 ? '0' : shift > 0 ? '+1' : '-1'}
                  </span>
                  <div className="min-w-0">
                    <div className="font-bold text-sm text-white truncate">
                      {steps} petak → {tile.name}
                    </div>
                    <div className="text-[11px] text-emerald-200/80 truncate">{statusText}</div>
                  </div>
                </div>
                {tile.group && (
                  <span className="w-3 h-6 rounded-sm shrink-0" style={{ backgroundColor: COLOR_GROUP_HEX[tile.group] }} />
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function CoalitionProposalModal() {
  const { gameState, playType, profile, dispatchAction } = useGameStore();
  const proposal = gameState?.pendingCoalitionProposal ?? null;
  const fromPlayer = proposal && gameState ? gameState.players.find((p) => p.id === proposal.fromPlayerId) : null;
  const toPlayer = proposal && gameState ? gameState.players.find((p) => p.id === proposal.toPlayerId) : null;
  const isTargetLocal = Boolean(toPlayer && isLocalHumanControlled(playType, toPlayer, profile.playerId));

  const dialogRef = useModalA11y({ active: Boolean(proposal && isTargetLocal) });

  if (!gameState || !proposal || !fromPlayer || !toPlayer || !isTargetLocal) return null;

  const rotationDeg = getPlayerRotationDeg(playType, gameState, toPlayer.id);

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Tawaran Koalisi Gemuk"
        tabIndex={-1}
        style={rotationDeg ? { transform: `rotate(${rotationDeg}deg)` } : undefined}
        className="w-full max-w-sm bg-[#132623] border-2 border-emerald-400 rounded-3xl p-5 space-y-4 text-center shadow-2xl animate-pop-in focus:outline-none"
      >
        <div className="text-[10px] uppercase tracking-widest font-extrabold text-emerald-300">
          🤝 Ajakan Koalisi Gemuk
        </div>
        <h3 className="font-display text-lg font-bold text-white">
          <span style={{ color: fromPlayer.color }}>{fromPlayer.name}</span> mengajak{' '}
          <span style={{ color: toPlayer.color }}>{toPlayer.name}</span> berkoalisi!
        </h3>
        <p className="text-xs text-emerald-100/80 leading-relaxed">
          Selama <strong>{COALITION_ROUNDS} ronde</strong>: saling bebas sewa (Rp 0) &amp; diskon 20% Lobi Gelap ke pihak luar.
          Waspada: salah satu bisa melakukan <strong>Pecah Kongsi</strong> kapan saja!
        </p>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => dispatchAction({ type: 'RESPOND_COALITION', playerId: toPlayer.id, accept: false })}
            className="py-2.5 rounded-2xl bg-[#0C1917] hover:bg-[#19332F] border border-white/15 text-xs font-bold text-slate-200"
          >
            Tolak
          </button>
          <button
            type="button"
            onClick={() => dispatchAction({ type: 'RESPOND_COALITION', playerId: toPlayer.id, accept: true })}
            className="py-2.5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold shadow-lg"
          >
            🤝 Terima Koalisi
          </button>
        </div>
      </div>
    </div>
  );
}

export function SideBetBar() {
  const { gameState, playType, profile, rolling, diceReveal, isAnimatingMove, showOligarkiModal, dispatchAction } =
    useGameStore();

  if (
    !gameState ||
    gameState.mode !== 'oligarki' ||
    gameState.phase !== 'WAITING_ROLL' ||
    gameState.hasRolledThisTurn ||
    rolling ||
    diceReveal ||
    isAnimatingMove ||
    showOligarkiModal
  ) {
    return null;
  }

  const currentPlayer = gameState.players[gameState.currentPlayerIndex];
  if (!currentPlayer) return null;

  const existingBettorIds = new Set((gameState.sideBets ?? []).map((b) => b.bettorId));
  const eligibleBettor = gameState.players.find(
    (p) =>
      !p.bankrupt &&
      !p.isAI &&
      p.id !== currentPlayer.id &&
      p.cash >= SIDE_BET_STAKE &&
      !existingBettorIds.has(p.id) &&
      (playType === 'party_local' || p.id === profile.playerId),
  );

  if (!eligibleBettor) return null;

  const options: Array<{ type: SideBetType; label: string; odds: string }> = [
    { type: 'pay', label: '💸 Kena Palak', odds: '2.2×' },
    { type: 'double', label: '🎲 Kembar', odds: '3.5×' },
    { type: 'jail', label: '🚨 Masuk Rutan', odds: '5×' },
  ];

  return (
    <div className="pointer-events-none fixed bottom-24 sm:bottom-20 inset-x-0 z-30 flex justify-center px-3">
      <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-1.5 px-3 py-2 rounded-2xl bg-[#0C1917]/92 border border-amber-400/45 shadow-2xl backdrop-blur-md text-[11px] animate-pop-in">
        <span className="font-bold text-amber-300">
          🎰 Taruhan {playType === 'party_local' ? eligibleBettor.name : 'Netizen'} ({formatRupiah(SIDE_BET_STAKE, true)}) atas{' '}
          {currentPlayer.name}:
        </span>
        <div className="flex items-center gap-1">
          {options.map((opt) => (
            <button
              key={opt.type}
              type="button"
              onClick={() => dispatchAction({ type: 'PLACE_SIDE_BET', playerId: eligibleBettor.id, betType: opt.type })}
              className="px-2.5 py-1 rounded-xl bg-[#132623] hover:bg-amber-400 hover:text-slate-950 border border-amber-400/40 text-amber-100 font-bold transition"
            >
              {opt.label} <span className="opacity-80">{opt.odds}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export function OligarkiModals({ animationsSettled }: { animationsSettled: boolean }) {
  return (
    <>
      <OligarkiHubModal />
      <MagnetShiftModal />
      {animationsSettled && <TakeoverModal />}
      {animationsSettled && <CoalitionProposalModal />}
      {animationsSettled && <SideBetBar />}
    </>
  );
}
