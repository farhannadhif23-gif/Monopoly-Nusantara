import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import type { GameState } from '@monopoli/shared';
import { TILE_TRANSFORMS } from './boardLayout';
import { liveTokenPositions } from './liveTokenPos';

export type CameraMode = 'cinematic' | 'overview' | 'follow' | 'action';

interface CameraRigProps {
  state: GameState;
  mode: CameraMode;
  focusTrigger: number;
  rolling: boolean;
  diceReveal: boolean;
  isAnimatingMove: boolean;
}

export function CameraRig({ state, mode, focusTrigger, rolling, diceReveal, isAnimatingMove }: CameraRigProps) {
  const { camera, size } = useThree();
  const controlsRef = useRef<React.ComponentRef<typeof OrbitControls>>(null);
  const desiredPos = useRef(new THREE.Vector3(0, 14, 13));
  const desiredTarget = useRef(new THREE.Vector3(0, 0, 0));
  const prevMode = useRef<CameraMode>(mode);
  const prevFocusTrigger = useRef<number>(focusTrigger);
  const overviewSettling = useRef(false);
  const focusSettling = useRef(false);
  const userDraggingRef = useRef(false);

  // Resume cinematic framing whenever a new dice roll starts
  useEffect(() => {
    if (rolling) {
      userDraggingRef.current = false;
      focusSettling.current = false;
    }
  }, [rolling]);

  useFrame((_s, delta) => {
    const dt = Math.min(delta, 0.05);
    const isPortrait = size.height > size.width;
    const currentPlayer = state.players[state.currentPlayerIndex];
    const tile = TILE_TRANSFORMS[currentPlayer?.position ?? 0];
    const livePos = currentPlayer ? liveTokenPositions.get(currentPlayer.id) : undefined;
    const focusX = livePos ? livePos.x : tile.x;
    const focusZ = livePos ? livePos.z : tile.z;

    if (prevMode.current !== mode) {
      overviewSettling.current = mode === 'overview';
      focusSettling.current = false;
      userDraggingRef.current = false;
      prevMode.current = mode;
    }

    if (prevFocusTrigger.current !== focusTrigger) {
      prevFocusTrigger.current = focusTrigger;
      focusSettling.current = true;
      overviewSettling.current = false;
      userDraggingRef.current = false;
    }

    let shouldLerp = false;

    if (focusSettling.current) {
      shouldLerp = true;
      const dist = isPortrait ? 6.6 : 5.2;
      const len = Math.hypot(focusX, focusZ) || 1;
      desiredPos.current.set(
        focusX + (focusX / len) * dist * 0.72,
        isPortrait ? 6.4 : 4.9,
        focusZ + (focusZ / len) * dist * 0.72,
      );
      desiredTarget.current.set(focusX, 0.25, focusZ);
    } else if (mode === 'cinematic') {
      if (!userDraggingRef.current) {
        shouldLerp = true;
        if (rolling || diceReveal) {
          desiredPos.current.set(0, isPortrait ? 10.2 : 7.2, isPortrait ? 8.0 : 6.0);
          desiredTarget.current.set(0, 0.45, 1.15);
        } else if (isAnimatingMove) {
          const dist = isPortrait ? 8.8 : 6.6;
          const len = Math.hypot(focusX, focusZ) || 1;
          desiredPos.current.set(
            focusX + (focusX / len) * dist * 0.72,
            isPortrait ? 8.6 : 6.4,
            focusZ + (focusZ / len) * dist * 0.72,
          );
          desiredTarget.current.set(focusX, 0.35, focusZ);
        } else {
          desiredPos.current.set(0, isPortrait ? 19.2 : 13.5, isPortrait ? 15.2 : 12.2);
          desiredTarget.current.set(0, 0, 0);
        }
      }
    } else if (mode === 'overview') {
      if (overviewSettling.current) {
        shouldLerp = true;
        desiredPos.current.set(0, isPortrait ? 19.5 : 13.5, isPortrait ? 15.5 : 12.2);
        desiredTarget.current.set(0, 0, 0);
      }
    } else if (mode === 'follow') {
      shouldLerp = true;
      const dist = isPortrait ? 7.8 : 5.8;
      const len = Math.hypot(focusX, focusZ) || 1;
      desiredPos.current.set(
        focusX + (focusX / len) * dist * 0.72,
        isPortrait ? 7.6 : 5.7,
        focusZ + (focusZ / len) * dist * 0.72,
      );
      desiredTarget.current.set(focusX, 0.35, focusZ);
    } else {
      shouldLerp = true;
      desiredPos.current.set(0, isPortrait ? 12.2 : 8.4, isPortrait ? 9.4 : 6.9);
      desiredTarget.current.set(0, 0.4, 1.15);
    }

    if (shouldLerp) {
      camera.position.lerp(desiredPos.current, Math.min(1, dt * 4.5));
      if (controlsRef.current) {
        controlsRef.current.target.lerp(desiredTarget.current, Math.min(1, dt * 5.2));
        controlsRef.current.update();
      }
      const arrived =
        camera.position.distanceTo(desiredPos.current) < 0.08 &&
        (!controlsRef.current || controlsRef.current.target.distanceTo(desiredTarget.current) < 0.08);
      if (overviewSettling.current && arrived) {
        overviewSettling.current = false;
      }
      if (focusSettling.current && arrived) {
        focusSettling.current = false;
        userDraggingRef.current = true;
      }
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      onStart={() => {
        overviewSettling.current = false;
        focusSettling.current = false;
        userDraggingRef.current = true;
      }}
      enableDamping
      dampingFactor={0.08}
      minDistance={4.5}
      maxDistance={34}
      maxPolarAngle={Math.PI / 2.25}
      minPolarAngle={0.35}
    />
  );
}
