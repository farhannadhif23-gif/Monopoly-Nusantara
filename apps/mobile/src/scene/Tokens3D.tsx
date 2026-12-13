import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { GameState, PlayerState, TokenId } from '@monopoli/shared';
import { getTokenSlotPosition } from './boardLayout';
import { liveTokenPositions } from './liveTokenPos';
import { sfx } from '../audio/sfx';
import { getFastForwardSeq } from './sceneEffects';
import { useGameStore, type MoveLeg, type PendingMoveBatch } from '../store/gameStore';
import { GlbLandmark, GlbPinisi, MODEL_URLS, SafeModel } from './glbModels';

function normalizeAngle(a: number): number {
  const twoPi = Math.PI * 2;
  let r = a % twoPi;
  if (r > Math.PI) r -= twoPi;
  if (r < -Math.PI) r += twoPi;
  return r;
}

function StylizedTokenMesh({ token }: { token: TokenId }) {
  switch (token) {
    case 'bajaj':
      return (
        <SafeModel
          fallback={
            <mesh position={[0, 0.16, 0]} castShadow>
              <boxGeometry args={[0.28, 0.18, 0.36]} />
              <meshStandardMaterial color="#F97316" roughness={0.35} />
            </mesh>
          }
        >
          <GlbLandmark
            url={MODEL_URLS.tokenBajaj}
            position={[0, 0.055, 0]}
            rotation={[0, Math.PI, 0]}
            scale={0.95}
            receiveShadow={false}
            isWarmLit
            glowMaterialNames={['BajajHead']}
            warmEmissive={2.0}
          />
        </SafeModel>
      );
    case 'komodo':
      return (
        <SafeModel
          fallback={
            <mesh position={[0, 0.14, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
              <capsuleGeometry args={[0.095, 0.22, 4, 10]} />
              <meshStandardMaterial color="#10B981" roughness={0.48} />
            </mesh>
          }
        >
          <GlbLandmark
            url={MODEL_URLS.komodo}
            position={[0, 0.01, 0]}
            rotation={[0, Math.PI, 0]}
            scale={0.42}
            receiveShadow={false}
            hideNodeNames={['KomodoPedestal']}
          />
        </SafeModel>
      );
    case 'pinisi':
      return (
        <SafeModel
          fallback={
            <mesh position={[0, 0.1, 0]} castShadow>
              <boxGeometry args={[0.2, 0.11, 0.44]} />
              <meshStandardMaterial color="#92400E" roughness={0.6} />
            </mesh>
          }
        >
          <GlbPinisi position={[0, 0.055, -0.04]} scale={0.36} receiveShadow={false} />
        </SafeModel>
      );
    case 'garuda':
      return (
        <SafeModel
          fallback={
            <mesh position={[0, 0.22, 0]} castShadow>
              <octahedronGeometry args={[0.15, 0]} />
              <meshStandardMaterial color="#EAB308" metalness={0.68} roughness={0.22} />
            </mesh>
          }
        >
          <GlbLandmark
            url={MODEL_URLS.tokenGaruda}
            position={[0, 0.055, 0]}
            rotation={[0, Math.PI, 0]}
            scale={0.96}
            receiveShadow={false}
          />
        </SafeModel>
      );
    case 'monas':
      return (
        <SafeModel
          fallback={
            <mesh position={[0, 0.42, 0]} castShadow>
              <cylinderGeometry args={[0.04, 0.085, 0.44, 4]} />
              <meshStandardMaterial color="#FFFFFF" roughness={0.32} />
            </mesh>
          }
        >
          <GlbLandmark
            url={MODEL_URLS.monas}
            position={[0, 0.055, 0]}
            scale={0.28}
            receiveShadow={false}
          />
        </SafeModel>
      );
    case 'wayang':
      return (
        <SafeModel
          fallback={
            <mesh position={[0, 0.31, 0]} castShadow>
              <coneGeometry args={[0.2, 0.45, 4]} />
              <meshStandardMaterial color="#B45309" metalness={0.6} roughness={0.3} />
            </mesh>
          }
        >
          <GlbLandmark
            url={MODEL_URLS.tokenWayang}
            position={[0, 0.055, 0]}
            rotation={[0, Math.PI, 0]}
            scale={1.0}
            receiveShadow={false}
            isWarmLit
            glowMaterialNames={['WayangGem']}
            warmEmissive={2.2}
          />
        </SafeModel>
      );
    case 'angklung':
      return (
        <SafeModel
          fallback={
            <mesh position={[0, 0.24, 0]} castShadow>
              <cylinderGeometry args={[0.032, 0.032, 0.26, 10]} />
              <meshStandardMaterial color="#F59E0B" roughness={0.5} />
            </mesh>
          }
        >
          <GlbLandmark
            url={MODEL_URLS.tokenAngklung}
            position={[0, 0.055, 0]}
            rotation={[0, Math.PI, 0]}
            scale={1.02}
            receiveShadow={false}
          />
        </SafeModel>
      );
    case 'becak':
    default:
      return (
        <SafeModel
          fallback={
            <mesh position={[0, 0.15, 0.08]} castShadow>
              <boxGeometry args={[0.26, 0.14, 0.22]} />
              <meshStandardMaterial color="#0284C7" roughness={0.38} />
            </mesh>
          }
        >
          <GlbLandmark
            url={MODEL_URLS.tokenBecak}
            position={[0, 0.055, 0]}
            rotation={[0, Math.PI, 0]}
            scale={0.92}
            receiveShadow={false}
            isWarmLit
            glowMaterialNames={['BecakLamp']}
            warmEmissive={2.0}
          />
        </SafeModel>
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
  const ottRingRef = useRef<THREE.Mesh>(null);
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

    if (ottRingRef.current) {
      const ottPulse = 1.06 + Math.sin(clock.getElapsedTime() * 7.5) * 0.18;
      ottRingRef.current.scale.set(ottPulse, ottPulse, 1);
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

      {/* Oligarki TARGET OTT Pulsing Crimson Warning Halo */}
      {(player.corruption ?? 0) >= 100 && (
        <mesh ref={ottRingRef} position={[0, 0.005, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.34, 0.44, 24]} />
          <meshStandardMaterial
            color="#EF4444"
            emissive="#DC2626"
            emissiveIntensity={1.25}
            transparent
            opacity={0.9}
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
        <StylizedTokenMesh token={player.token} />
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
