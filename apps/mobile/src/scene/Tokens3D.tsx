import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { TOKEN_DEFS, type GameState, type PlayerState, type TokenId } from '@monopoli/shared';
import { getTokenSlotPosition } from './boardLayout';
import { liveTokenPositions } from './liveTokenPos';
import { sfx } from '../audio/sfx';
import { getFastForwardSeq } from './sceneEffects';
import { useGameStore, type MoveLeg, type PendingMoveBatch } from '../store/gameStore';

function normalizeAngle(a: number): number {
  const twoPi = Math.PI * 2;
  let r = a % twoPi;
  if (r > Math.PI) r -= twoPi;
  if (r < -Math.PI) r += twoPi;
  return r;
}

function StylizedTokenMesh({ token, color }: { token: TokenId; color: string }) {
  const def = TOKEN_DEFS.find((t) => t.id === token) ?? TOKEN_DEFS[0];

  switch (token) {
    case 'bajaj':
      return (
        <group>
          {/* Main Orange Body */}
          <mesh position={[0, 0.16, -0.02]} castShadow>
            <boxGeometry args={[0.28, 0.18, 0.36]} />
            <meshStandardMaterial color={def.color} roughness={0.35} metalness={0.2} />
          </mesh>
          {/* Side Windows */}
          <mesh position={[0, 0.28, -0.03]}>
            <boxGeometry args={[0.27, 0.08, 0.21]} />
            <meshStandardMaterial color="#BAE6FD" roughness={0.15} metalness={0.3} />
          </mesh>
          {/* Curved Cabin Roof */}
          <mesh position={[0, 0.34, -0.04]} castShadow>
            <boxGeometry args={[0.28, 0.05, 0.28]} />
            <meshStandardMaterial color="#1E293B" roughness={0.45} />
          </mesh>
          {/* Front Shield & Glowing Headlight */}
          <mesh position={[0, 0.2, 0.17]} castShadow>
            <boxGeometry args={[0.16, 0.15, 0.06]} />
            <meshStandardMaterial color={def.color} roughness={0.35} />
          </mesh>
          <mesh position={[0, 0.28, 0.17]}>
            <boxGeometry args={[0.14, 0.08, 0.03]} />
            <meshStandardMaterial color="#E0F2FE" roughness={0.15} />
          </mesh>
          <mesh position={[0, 0.2, 0.21]}>
            <sphereGeometry args={[0.042, 10, 10]} />
            <meshStandardMaterial color="#FEF08A" emissive="#FACC15" emissiveIntensity={0.95} />
          </mesh>
          {/* Bumper */}
          <mesh position={[0, 0.11, 0.2]}>
            <boxGeometry args={[0.22, 0.03, 0.04]} />
            <meshStandardMaterial color="#CBD5E1" metalness={0.7} roughness={0.25} />
          </mesh>
          {/* 3 Wheels with Gold Hubs */}
          {[
            [0, 0.08, 0.16],
            [-0.15, 0.08, -0.12],
            [0.15, 0.08, -0.12],
          ].map(([wx, wy, wz], i) => (
            <group key={i} position={[wx, wy, wz]} rotation={[0, 0, Math.PI / 2]}>
              <mesh castShadow>
                <cylinderGeometry args={[0.068, 0.068, 0.05, 12]} />
                <meshStandardMaterial color="#0F172A" roughness={0.8} />
              </mesh>
              <mesh>
                <cylinderGeometry args={[0.032, 0.032, 0.056, 10]} />
                <meshStandardMaterial color="#FACC15" metalness={0.6} roughness={0.3} />
              </mesh>
            </group>
          ))}
        </group>
      );
    case 'komodo':
      return (
        <group>
          {/* Scaly Torso */}
          <mesh position={[0, 0.14, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
            <capsuleGeometry args={[0.095, 0.22, 4, 10]} />
            <meshStandardMaterial color="#10B981" roughness={0.48} />
          </mesh>
          {/* Dorsal Spines */}
          {[-0.08, 0, 0.08].map((sz, i) => (
            <mesh key={i} position={[0, 0.24, sz]} castShadow>
              <coneGeometry args={[0.024, 0.06, 4]} />
              <meshStandardMaterial color="#047857" roughness={0.5} />
            </mesh>
          ))}
          {/* 4 Angled Legs */}
          {[
            [-0.1, 0.08, 0.1],
            [0.1, 0.08, 0.1],
            [-0.1, 0.08, -0.1],
            [0.1, 0.08, -0.1],
          ].map(([lx, ly, lz], i) => (
            <mesh key={i} position={[lx, ly, lz]} rotation={[0, 0, lx < 0 ? 0.4 : -0.4]} castShadow>
              <cylinderGeometry args={[0.025, 0.03, 0.12, 6]} />
              <meshStandardMaterial color="#047857" roughness={0.6} />
            </mesh>
          ))}
          {/* Raised Head, Eyes & Snout */}
          <mesh position={[0, 0.2, 0.19]} castShadow>
            <boxGeometry args={[0.12, 0.1, 0.16]} />
            <meshStandardMaterial color="#059669" roughness={0.48} />
          </mesh>
          {[-0.05, 0.05].map((ex, i) => (
            <mesh key={i} position={[ex, 0.23, 0.22]}>
              <sphereGeometry args={[0.02, 8, 8]} />
              <meshStandardMaterial color="#FACC15" emissive="#F59E0B" emissiveIntensity={0.35} />
            </mesh>
          ))}
          {/* Red Forked Tongue */}
          <mesh position={[0, 0.18, 0.3]}>
            <boxGeometry args={[0.03, 0.015, 0.09]} />
            <meshStandardMaterial color="#EF4444" />
          </mesh>
          {/* Long Tapering Tail */}
          <mesh position={[0, 0.11, -0.23]} rotation={[-Math.PI / 2.2, 0, 0]} castShadow>
            <coneGeometry args={[0.062, 0.28, 6]} />
            <meshStandardMaterial color="#059669" roughness={0.55} />
          </mesh>
        </group>
      );
    case 'pinisi':
      return (
        <group>
          {/* Teak Hull + Gold Trim */}
          <mesh position={[0, 0.1, 0]} castShadow>
            <boxGeometry args={[0.2, 0.11, 0.44]} />
            <meshStandardMaterial color="#92400E" roughness={0.6} />
          </mesh>
          <mesh position={[0, 0.16, -0.14]} castShadow>
            <boxGeometry args={[0.17, 0.05, 0.13]} />
            <meshStandardMaterial color="#B45309" roughness={0.55} />
          </mesh>
          {/* Bowsprit */}
          <mesh position={[0, 0.16, 0.26]} rotation={[0.45, 0, 0]} castShadow>
            <cylinderGeometry args={[0.012, 0.018, 0.2, 6]} />
            <meshStandardMaterial color="#78350F" />
          </mesh>
          {/* Two Masts & Layered White Sails */}
          <mesh position={[0, 0.29, 0.08]} castShadow>
            <cylinderGeometry args={[0.014, 0.016, 0.38, 6]} />
            <meshStandardMaterial color="#78350F" />
          </mesh>
          <mesh position={[0, 0.26, -0.1]} castShadow>
            <cylinderGeometry args={[0.012, 0.015, 0.32, 6]} />
            <meshStandardMaterial color="#78350F" />
          </mesh>
          <mesh position={[0, 0.33, 0.09]} rotation={[0, Math.PI / 2, 0]} castShadow>
            <coneGeometry args={[0.14, 0.28, 3]} />
            <meshStandardMaterial color="#FFFFFF" roughness={0.45} />
          </mesh>
          <mesh position={[0, 0.28, -0.09]} rotation={[0, Math.PI / 2, 0]} castShadow>
            <coneGeometry args={[0.11, 0.22, 3]} />
            <meshStandardMaterial color="#F8FAFC" roughness={0.45} />
          </mesh>
          <mesh position={[0, 0.23, 0.2]} rotation={[0.2, Math.PI / 2, 0]}>
            <coneGeometry args={[0.07, 0.16, 3]} />
            <meshStandardMaterial color="#FEF3C7" roughness={0.45} />
          </mesh>
          {/* Red-White Mast Pennant */}
          <mesh position={[0, 0.48, 0.06]}>
            <boxGeometry args={[0.01, 0.035, 0.07]} />
            <meshStandardMaterial color="#DC2626" />
          </mesh>
        </group>
      );
    case 'garuda':
      return (
        <group>
          {/* Golden Body & Chest */}
          <mesh position={[0, 0.22, 0]} castShadow>
            <octahedronGeometry args={[0.15, 0]} />
            <meshStandardMaterial color="#EAB308" metalness={0.68} roughness={0.22} />
          </mesh>
          {/* Red-White Shield Emblem on Chest */}
          <mesh position={[0, 0.21, 0.13]}>
            <boxGeometry args={[0.1, 0.1, 0.03]} />
            <meshStandardMaterial color="#DC2626" roughness={0.3} />
          </mesh>
          {/* Crowned Head + Crest */}
          <mesh position={[0, 0.39, 0.05]} castShadow>
            <sphereGeometry args={[0.075, 10, 10]} />
            <meshStandardMaterial color="#FACC15" metalness={0.68} roughness={0.22} />
          </mesh>
          <mesh position={[0, 0.47, 0.03]} castShadow>
            <coneGeometry args={[0.04, 0.09, 5]} />
            <meshStandardMaterial color="#FEF08A" metalness={0.75} roughness={0.2} />
          </mesh>
          <mesh position={[0, 0.38, 0.13]} rotation={[Math.PI / 2, 0, 0]}>
            <coneGeometry args={[0.025, 0.07, 4]} />
            <meshStandardMaterial color="#F97316" roughness={0.35} />
          </mesh>
          {/* Multi-Tiered Spread Wings */}
          <mesh position={[0, 0.26, -0.02]} rotation={[0, 0, 0.25]} castShadow>
            <boxGeometry args={[0.5, 0.055, 0.12]} />
            <meshStandardMaterial color="#F59E0B" metalness={0.62} roughness={0.28} />
          </mesh>
          <mesh position={[0, 0.2, -0.02]} rotation={[0, 0, -0.2]} castShadow>
            <boxGeometry args={[0.4, 0.045, 0.1]} />
            <meshStandardMaterial color="#D97706" metalness={0.62} roughness={0.28} />
          </mesh>
          {/* Tail Feathers */}
          <mesh position={[0, 0.11, -0.1]} rotation={[-0.35, 0, 0]} castShadow>
            <coneGeometry args={[0.09, 0.15, 5]} />
            <meshStandardMaterial color="#B45309" metalness={0.5} roughness={0.35} />
          </mesh>
        </group>
      );
    case 'monas':
      return (
        <group>
          <mesh position={[0, 0.08, 0]} castShadow>
            <boxGeometry args={[0.32, 0.1, 0.32]} />
            <meshStandardMaterial color="#E2E8F0" roughness={0.45} />
          </mesh>
          <mesh position={[0, 0.17, 0]} castShadow>
            <cylinderGeometry args={[0.16, 0.1, 0.09, 4]} />
            <meshStandardMaterial color="#F8FAFC" roughness={0.38} />
          </mesh>
          <mesh position={[0, 0.42, 0]} castShadow>
            <cylinderGeometry args={[0.04, 0.085, 0.44, 4]} />
            <meshStandardMaterial color="#FFFFFF" roughness={0.32} />
          </mesh>
          <mesh position={[0, 0.65, 0]} castShadow>
            <boxGeometry args={[0.13, 0.045, 0.13]} />
            <meshStandardMaterial color="#CBD5E1" roughness={0.38} />
          </mesh>
          <mesh position={[0, 0.75, 0]} castShadow>
            <coneGeometry args={[0.058, 0.15, 8]} />
            <meshStandardMaterial
              color="#FACC15"
              emissive="#F59E0B"
              emissiveIntensity={0.65}
              metalness={0.75}
              roughness={0.2}
            />
          </mesh>
        </group>
      );
    case 'wayang':
      return (
        <group>
          <mesh position={[0, 0.08, 0]} castShadow>
            <boxGeometry args={[0.26, 0.06, 0.1]} />
            <meshStandardMaterial color="#78350F" roughness={0.6} />
          </mesh>
          <mesh position={[0, 0.31, 0]} castShadow>
            <coneGeometry args={[0.2, 0.45, 4]} />
            <meshStandardMaterial color="#B45309" metalness={0.6} roughness={0.3} />
          </mesh>
          {/* Gold Border & Relief Diamond */}
          <mesh position={[0, 0.25, 0.08]} rotation={[0, 0, Math.PI / 4]}>
            <boxGeometry args={[0.13, 0.13, 0.04]} />
            <meshStandardMaterial color="#FDE68A" emissive="#F59E0B" emissiveIntensity={0.35} metalness={0.75} />
          </mesh>
          <mesh position={[0, 0.49, 0]}>
            <sphereGeometry args={[0.036, 8, 8]} />
            <meshStandardMaterial color="#FACC15" metalness={0.75} roughness={0.2} />
          </mesh>
        </group>
      );
    case 'angklung':
      return (
        <group>
          {/* Frame Base & Vertical Posts */}
          <mesh position={[0, 0.08, 0]} castShadow>
            <boxGeometry args={[0.32, 0.05, 0.12]} />
            <meshStandardMaterial color="#78350F" roughness={0.7} />
          </mesh>
          {[-0.13, 0.13].map((px, i) => (
            <mesh key={i} position={[px, 0.27, 0]} castShadow>
              <cylinderGeometry args={[0.018, 0.02, 0.38, 6]} />
              <meshStandardMaterial color="#92400E" roughness={0.65} />
            </mesh>
          ))}
          <mesh position={[0, 0.45, 0]} castShadow>
            <boxGeometry args={[0.3, 0.03, 0.04]} />
            <meshStandardMaterial color="#92400E" roughness={0.65} />
          </mesh>
          {/* 3 Graduated Bamboo Tubes with Gold Bindings */}
          <mesh position={[-0.07, 0.27, 0]} castShadow>
            <cylinderGeometry args={[0.036, 0.036, 0.32, 10]} />
            <meshStandardMaterial color="#D97706" roughness={0.5} />
          </mesh>
          <mesh position={[0, 0.24, 0]} castShadow>
            <cylinderGeometry args={[0.032, 0.032, 0.26, 10]} />
            <meshStandardMaterial color="#F59E0B" roughness={0.5} />
          </mesh>
          <mesh position={[0.07, 0.21, 0]} castShadow>
            <cylinderGeometry args={[0.028, 0.028, 0.2, 10]} />
            <meshStandardMaterial color="#FBBF24" roughness={0.5} />
          </mesh>
          <mesh position={[0, 0.22, 0]}>
            <boxGeometry args={[0.26, 0.025, 0.08]} />
            <meshStandardMaterial color="#78350F" />
          </mesh>
        </group>
      );
    case 'becak':
    default:
      return (
        <group>
          {/* Passenger Seat & Footrest */}
          <mesh position={[0, 0.15, 0.08]} castShadow>
            <boxGeometry args={[0.26, 0.14, 0.22]} />
            <meshStandardMaterial color={color} roughness={0.38} />
          </mesh>
          {/* Cushion */}
          <mesh position={[0, 0.19, 0.09]}>
            <boxGeometry args={[0.22, 0.04, 0.16]} />
            <meshStandardMaterial color="#F59E0B" roughness={0.5} />
          </mesh>
          {/* Foldable Canopy Hood */}
          <mesh position={[0, 0.3, 0.04]} rotation={[-0.2, 0, 0]} castShadow>
            <boxGeometry args={[0.28, 0.08, 0.22]} />
            <meshStandardMaterial color="#E0F2FE" roughness={0.45} />
          </mesh>
          {/* Rear Driver Frame & Saddle */}
          <mesh position={[0, 0.14, -0.14]} castShadow>
            <boxGeometry args={[0.08, 0.12, 0.18]} />
            <meshStandardMaterial color="#334155" roughness={0.5} />
          </mesh>
          <mesh position={[0, 0.22, -0.15]} castShadow>
            <boxGeometry args={[0.1, 0.04, 0.09]} />
            <meshStandardMaterial color="#0F172A" />
          </mesh>
          {/* 3 Spoked Wheels */}
          {[
            [-0.15, 0.08, 0.1],
            [0.15, 0.08, 0.1],
            [0, 0.08, -0.18],
          ].map(([wx, wy, wz], i) => (
            <group key={i} position={[wx, wy, wz]} rotation={[0, 0, Math.PI / 2]}>
              <mesh castShadow>
                <cylinderGeometry args={[0.072, 0.072, 0.035, 12]} />
                <meshStandardMaterial color="#0F172A" roughness={0.8} />
              </mesh>
              <mesh>
                <cylinderGeometry args={[0.038, 0.038, 0.042, 10]} />
                <meshStandardMaterial color="#CBD5E1" metalness={0.6} roughness={0.3} />
              </mesh>
            </group>
          ))}
        </group>
      );
  }
}

interface AnimatedPlayerTokenProps {
  player: PlayerState;
  tx: number;
  ty: number;
  tz: number;
  isCurrent: boolean;
  rolling: boolean;
  diceReveal: boolean;
  speedMultiplier: number;
  onMoveStart?: (playerId: string) => void;
  onMoveComplete?: (playerId: string) => void;
}

function AnimatedPlayerToken({
  player,
  tx,
  ty,
  tz,
  isCurrent,
  rolling,
  diceReveal,
  speedMultiplier,
  onMoveStart,
  onMoveComplete,
}: AnimatedPlayerTokenProps) {
  const groupRef = useRef<THREE.Group>(null);
  const bodyRef = useRef<THREE.Group>(null);
  const ringRef = useRef<THREE.Mesh>(null);
  const landRippleRef = useRef<THREE.Mesh>(null);
  const landRippleMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const visualTileRef = useRef<number>(player.position);
  const visualJailRef = useRef<boolean>(player.inJail);
  const lastConsumedSeqRef = useRef<number>(0);
  const hopQueueRef = useRef<Array<{ pos: [number, number, number]; teleport?: boolean }>>([]);
  const fromPosRef = useRef(new THREE.Vector3(tx, ty, tz));
  const toPosRef = useRef(new THREE.Vector3(tx, ty, tz));
  const currentTeleportRef = useRef(false);
  const hopProgressRef = useRef(1);
  const activeMoveRef = useRef(false);
  const landSquashRef = useRef(0);
  const facingYawRef = useRef(0);
  const hopStepRef = useRef(0);
  const lastFastForwardRef = useRef(getFastForwardSeq());
  const fastForwardBoostRef = useRef(false);
  const tmpTarget = useRef(new THREE.Vector3());
  const onMoveStartRef = useRef(onMoveStart);
  onMoveStartRef.current = onMoveStart;
  const onMoveCompleteRef = useRef(onMoveComplete);
  onMoveCompleteRef.current = onMoveComplete;

  // Subscribe to pendingMoveLegs for this player so same-tile round-trip moves
  // (e.g., tile 4 -> Kesempatan -> back 3 steps -> tile 4) still trigger animation & consume legs.
  const pendingLegs = useGameStore((s) => s.pendingMoveLegs[player.id]);

  // Initialize Three.js group position once on mount; useFrame owns position afterward so
  // React re-renders during ROLL_DICE / diceReveal NEVER teleport the token to its destination.
  useLayoutEffect(() => {
    if (groupRef.current) {
      groupRef.current.position.set(tx, ty, tz);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    liveTokenPositions.set(player.id, new THREE.Vector3(tx, ty, tz));
    return () => {
      liveTokenPositions.delete(player.id);
    };
  }, [player.id]);

  useEffect(() => {
    const prevTile = visualTileRef.current;
    const prevJail = visualJailRef.current;
    const nextTile = player.position;

    // Defense-in-depth: peek pending batch before consuming so we NEVER consume legs
    // against a stale player.position / [tx, ty, tz] or replay the same moveSeq twice.
    const peekedBatch: PendingMoveBatch | undefined = useGameStore.getState().pendingMoveLegs[player.id];
    if (
      peekedBatch &&
      peekedBatch.legs.length > 0 &&
      peekedBatch.legs[peekedBatch.legs.length - 1].to !== nextTile
    ) {
      return;
    }

    const batch: PendingMoveBatch | undefined = useGameStore.getState().consumeMoveLegs(player.id);
    if (batch && batch.seq <= lastConsumedSeqRef.current) {
      return;
    }
    if (batch) {
      lastConsumedSeqRef.current = batch.seq;
    }
    const legs: MoveLeg[] | undefined = batch?.legs;

    if (prevTile === nextTile && prevJail === player.inJail && (!legs || legs.length === 0)) {
      if (!activeMoveRef.current && hopQueueRef.current.length === 0 && hopProgressRef.current >= 1) {
        toPosRef.current.set(tx, ty, tz);
      }
      return;
    }

    const targetLegs: MoveLeg[] =
      legs && legs.length > 0 ? legs : [{ to: nextTile, teleport: nextTile === 10 && player.inJail && !prevJail }];
    const waypoints: Array<{ pos: [number, number, number]; teleport?: boolean }> = [];
    let cursor = prevTile;

    for (let li = 0; li < targetLegs.length; li++) {
      const leg = targetLegs[li];
      const legTarget = leg.to;
      const isLastLeg = li === targetLegs.length - 1;
      const slot: [number, number, number] = isLastLeg
        ? [tx, ty, tz]
        : getTokenSlotPosition(legTarget, 0, 1, false);

      if (legTarget === cursor) {
        if (isLastLeg && prevJail !== player.inJail) {
          waypoints.push({ pos: slot, teleport: Boolean(leg.teleport) });
        }
        continue;
      }

      if (leg.teleport || (legTarget === 10 && player.inJail && isLastLeg && cursor !== 9)) {
        waypoints.push({ pos: slot, teleport: true });
      } else if (leg.backward) {
        const bwd = (cursor - legTarget + 40) % 40;
        for (let step = 1; step < bwd; step++) {
          waypoints.push({ pos: getTokenSlotPosition((cursor - step + 40) % 40, 0, 1, false) });
        }
        waypoints.push({ pos: slot });
      } else {
        const fwd = (legTarget - cursor + 40) % 40;
        for (let step = 1; step < fwd; step++) {
          waypoints.push({ pos: getTokenSlotPosition((cursor + step) % 40, 0, 1, false) });
        }
        waypoints.push({ pos: slot });
      }
      cursor = legTarget;
    }

    visualTileRef.current = nextTile;
    visualJailRef.current = player.inJail;
    if (waypoints.length === 0) {
      toPosRef.current.set(tx, ty, tz);
      activeMoveRef.current = false;
      onMoveCompleteRef.current?.(player.id);
    } else {
      hopQueueRef.current = activeMoveRef.current ? [...hopQueueRef.current, ...waypoints] : waypoints;
      if (!activeMoveRef.current) {
        hopStepRef.current = 0;
        fastForwardBoostRef.current = false;
        lastFastForwardRef.current = getFastForwardSeq();
      }
      activeMoveRef.current = true;
      onMoveStartRef.current?.(player.id);
    }
  }, [player.id, player.position, player.inJail, tx, ty, tz, pendingLegs]);

  useFrame(({ clock }, delta) => {
    if (!groupRef.current) return;
    const dt = Math.min(delta, 0.05);

    // Tap-to-fast-forward: skip intermediate tiles and sprint directly to final destination
    const ffSeq = getFastForwardSeq();
    if (ffSeq !== lastFastForwardRef.current) {
      lastFastForwardRef.current = ffSeq;
      if (activeMoveRef.current && !rolling && !diceReveal) {
        fastForwardBoostRef.current = true;
        if (hopQueueRef.current.length > 1) {
          const finalWp = hopQueueRef.current[hopQueueRef.current.length - 1];
          hopQueueRef.current = [finalWp];
        }
      }
    }

    if (activeMoveRef.current && hopProgressRef.current >= 1 && !rolling && !diceReveal && hopQueueRef.current.length > 0) {
      const next = hopQueueRef.current.shift()!;
      fromPosRef.current.copy(groupRef.current.position);
      fromPosRef.current.y = ty;
      toPosRef.current.set(next.pos[0], next.pos[1], next.pos[2]);
      currentTeleportRef.current = Boolean(next.teleport);
      hopProgressRef.current = 0;
      const dx = toPosRef.current.x - fromPosRef.current.x;
      const dz = toPosRef.current.z - fromPosRef.current.z;
      if (Math.hypot(dx, dz) > 0.01) {
        facingYawRef.current = Math.atan2(dx, dz);
      }
      sfx.playHop(hopStepRef.current++);
    }

    if (hopProgressRef.current < 1) {
      const remaining = hopQueueRef.current.length;
      const isTp = currentTeleportRef.current;
      const baseRate = isTp ? 2.1 : remaining > 14 ? 5.6 : 3.4;
      const speedFactor = speedMultiplier >= 3 ? 2.8 : speedMultiplier === 2 ? 1.75 : 1.15;
      const ffFactor = fastForwardBoostRef.current ? 3.2 : 1;
      const hopRate = baseRate * speedFactor * ffFactor;
      hopProgressRef.current = Math.min(1, hopProgressRef.current + dt * hopRate);
      const t = hopProgressRef.current;

      const easeT = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      const x = THREE.MathUtils.lerp(fromPosRef.current.x, toPosRef.current.x, easeT);
      const z = THREE.MathUtils.lerp(fromPosRef.current.z, toPosRef.current.z, easeT);
      const arcHeight = Math.sin(t * Math.PI) * (isTp ? 2.15 : 0.54);
      const y = THREE.MathUtils.lerp(fromPosRef.current.y, toPosRef.current.y, t) + arcHeight;

      groupRef.current.position.set(x, y, z);

      if (bodyRef.current) {
        const stretch = Math.sin(t * Math.PI);
        const sy = 1 + stretch * 0.22;
        const sxz = 1 - stretch * 0.1;
        bodyRef.current.scale.set(sxz, sy, sxz);
        bodyRef.current.rotation.x = Math.sin(t * Math.PI * 2) * 0.16;
      }

      const yawDiff = normalizeAngle(facingYawRef.current - groupRef.current.rotation.y);
      groupRef.current.rotation.y = normalizeAngle(groupRef.current.rotation.y + yawDiff * Math.min(1, dt * 14));

      if (t >= 1) {
        landSquashRef.current = 1;
        if (hopQueueRef.current.length > 0 && !rolling && !diceReveal) {
          const next = hopQueueRef.current.shift()!;
          fromPosRef.current.copy(toPosRef.current);
          toPosRef.current.set(next.pos[0], next.pos[1], next.pos[2]);
          currentTeleportRef.current = Boolean(next.teleport);
          hopProgressRef.current = 0;
          const dx = toPosRef.current.x - fromPosRef.current.x;
          const dz = toPosRef.current.z - fromPosRef.current.z;
          if (Math.hypot(dx, dz) > 0.01) {
            facingYawRef.current = Math.atan2(dx, dz);
          }
          sfx.playHop(hopStepRef.current++);
        } else if (hopQueueRef.current.length === 0 && activeMoveRef.current) {
          activeMoveRef.current = false;
          currentTeleportRef.current = false;
          fastForwardBoostRef.current = false;
          onMoveCompleteRef.current?.(player.id);
        }
      }
    } else {
      const idleBob = isCurrent ? Math.sin(clock.getElapsedTime() * 3.5) * 0.055 : 0;
      tmpTarget.current.set(toPosRef.current.x, toPosRef.current.y + idleBob, toPosRef.current.z);
      groupRef.current.position.lerp(tmpTarget.current, Math.min(1, dt * 10));

      if (bodyRef.current) {
        if (landSquashRef.current > 0.01) {
          landSquashRef.current = Math.max(0, landSquashRef.current - dt * 5.2);
          const sq = landSquashRef.current;
          bodyRef.current.scale.set(1 + sq * 0.18, 1 - sq * 0.22, 1 + sq * 0.18);
          bodyRef.current.rotation.x = 0;
        } else {
          bodyRef.current.scale.set(1, 1, 1);
          bodyRef.current.rotation.x = 0;
        }
      }

      if (isCurrent && !activeMoveRef.current) {
        groupRef.current.rotation.y = normalizeAngle(groupRef.current.rotation.y + dt * 0.9);
      }
    }

    // Landing shockwave ripple ring
    if (landRippleRef.current && landRippleMatRef.current) {
      if (landSquashRef.current > 0.02) {
        const inv = 1 - landSquashRef.current;
        const scale = 0.8 + inv * 1.4;
        landRippleRef.current.visible = true;
        landRippleRef.current.scale.set(scale, scale, 1);
        landRippleMatRef.current.opacity = landSquashRef.current * 0.9;
      } else {
        landRippleRef.current.visible = false;
      }
    }

    if (ringRef.current) {
      const pulse = 1 + Math.sin(clock.getElapsedTime() * 4.5) * 0.14;
      ringRef.current.scale.set(pulse, pulse, 1);
    }

    const live = liveTokenPositions.get(player.id);
    if (live) live.copy(groupRef.current.position);
  });

  return (
    <group ref={groupRef}>
      {isCurrent && (
        <mesh ref={ringRef} position={[0, -0.01, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.27, 0.36, 24]} />
          <meshStandardMaterial
            color={player.color}
            emissive={player.color}
            emissiveIntensity={0.8}
            transparent
            opacity={0.85}
          />
        </mesh>
      )}

      {/* Expanding Landing Shockwave Ring */}
      <mesh ref={landRippleRef} visible={false} position={[0, 0.01, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.24, 0.33, 24]} />
        <meshStandardMaterial
          ref={landRippleMatRef}
          color="#FACC15"
          emissive="#F59E0B"
          emissiveIntensity={0.9}
          transparent
          opacity={0}
        />
      </mesh>

      <group ref={bodyRef}>
        <mesh position={[0, 0.02, 0]} castShadow>
          <cylinderGeometry args={[0.22, 0.25, 0.06, 18]} />
          <meshStandardMaterial
            color={player.color}
            emissive={isCurrent ? player.color : '#000000'}
            emissiveIntensity={isCurrent ? 0.45 : 0}
            roughness={0.35}
          />
        </mesh>
        <mesh position={[0, 0.052, 0]}>
          <cylinderGeometry args={[0.226, 0.226, 0.012, 18]} />
          <meshStandardMaterial color="#FACC15" metalness={0.75} roughness={0.22} />
        </mesh>
        <StylizedTokenMesh token={player.token} color={player.color} />
      </group>
    </group>
  );
}

interface Tokens3DProps {
  state: GameState;
  rolling: boolean;
  diceReveal: boolean;
  speedMultiplier: number;
  onMoveComplete: () => void;
}

export function Tokens3D({ state, rolling, diceReveal, speedMultiplier, onMoveComplete }: Tokens3DProps) {
  const activePlayers = state.players.filter((p) => !p.bankrupt);
  const currentId = state.players[state.currentPlayerIndex]?.id;
  const activeMovingIdsRef = useRef<Set<string>>(new Set());
  const rollingRef = useRef(rolling);
  rollingRef.current = rolling;
  const diceRevealRef = useRef(diceReveal);
  diceRevealRef.current = diceReveal;
  const onMoveCompleteRef = useRef(onMoveComplete);
  onMoveCompleteRef.current = onMoveComplete;

  const handleTokenMoveStart = useCallback((playerId: string) => {
    activeMovingIdsRef.current.add(playerId);
  }, []);

  const handleTokenMoveComplete = useCallback((playerId: string) => {
    activeMovingIdsRef.current.delete(playerId);
    if (
      activeMovingIdsRef.current.size === 0 &&
      !rollingRef.current &&
      !diceRevealRef.current &&
      Object.keys(useGameStore.getState().pendingMoveLegs).length === 0
    ) {
      onMoveCompleteRef.current();
    }
  }, []);

  return (
    <group>
      {activePlayers.map((player) => {
        const sameTile = activePlayers.filter(
          (p) => p.position === player.position && (player.position !== 10 || p.inJail === player.inJail),
        );
        const slotIdx = sameTile.findIndex((p) => p.id === player.id);
        const [tx, ty, tz] = getTokenSlotPosition(player.position, slotIdx, sameTile.length, player.inJail);
        return (
          <AnimatedPlayerToken
            key={player.id}
            player={player}
            tx={tx}
            ty={ty}
            tz={tz}
            isCurrent={player.id === currentId}
            rolling={rolling}
            diceReveal={diceReveal}
            speedMultiplier={speedMultiplier}
            onMoveStart={handleTokenMoveStart}
            onMoveComplete={handleTokenMoveComplete}
          />
        );
      })}
    </group>
  );
}
