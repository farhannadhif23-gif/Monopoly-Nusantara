import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import type { GameState } from '@monopoli/shared';
import { TILE_TRANSFORMS } from './boardLayout';
import { liveTokenPositions } from './liveTokenPos';
import { addCameraTrauma, decayCameraTrauma, getCameraTrauma } from './sceneEffects';

export { addCameraTrauma };
export type CameraMode = 'cinematic' | 'overview' | 'follow' | 'action' | 'tabletop';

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
  const prevShakeOffset = useRef(new THREE.Vector3(0, 0, 0));

  // Resume cinematic framing whenever a new dice roll starts
  useEffect(() => {
    if (rolling) {
      userDraggingRef.current = false;
      focusSettling.current = false;
    }
  }, [rolling]);

  useFrame(({ clock }, delta) => {
    const dt = Math.min(delta, 0.05);
    const aspect = size.width / Math.max(1, size.height);
    const isPortrait = size.height > size.width;
    const isNarrowPortrait = isPortrait && aspect < 0.65;
    const currentPlayer = state.players[state.currentPlayerIndex];
    const tile = TILE_TRANSFORMS[currentPlayer?.position ?? 0];
    const livePos = currentPlayer ? liveTokenPositions.get(currentPlayer.id) : undefined;
    const focusX = livePos ? livePos.x : tile.x;
    const focusZ = livePos ? livePos.z : tile.z;

    // Remove previous frame's shake offset before lerping/orbiting so camera never drifts
    if (prevShakeOffset.current.lengthSq() > 0) {
      camera.position.sub(prevShakeOffset.current);
      prevShakeOffset.current.set(0, 0, 0);
    }

    if (prevMode.current !== mode) {
      overviewSettling.current = mode === 'overview' || mode === 'tabletop';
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
      const dist = isNarrowPortrait ? 7.6 : isPortrait ? 6.6 : 5.2;
      const len = Math.hypot(focusX, focusZ) || 1;
      desiredPos.current.set(
        focusX + (focusX / len) * dist * 0.72,
        isNarrowPortrait ? 7.4 : isPortrait ? 6.4 : 4.9,
        focusZ + (focusZ / len) * dist * 0.72,
      );
      desiredTarget.current.set(focusX, 0.25, focusZ);
    } else if (mode === 'cinematic') {
      if (!userDraggingRef.current) {
        shouldLerp = true;
        if (rolling || diceReveal) {
          desiredPos.current.set(
            0,
            isNarrowPortrait ? 11.4 : isPortrait ? 10.2 : 7.2,
            isNarrowPortrait ? 8.8 : isPortrait ? 8.0 : 6.0,
          );
          desiredTarget.current.set(0, 0.45, 1.15);
        } else if (isAnimatingMove) {
          const dist = isNarrowPortrait ? 10.2 : isPortrait ? 8.8 : 6.6;
          const len = Math.hypot(focusX, focusZ) || 1;
          desiredPos.current.set(
            focusX + (focusX / len) * dist * 0.72,
            isNarrowPortrait ? 9.8 : isPortrait ? 8.6 : 6.4,
            focusZ + (focusZ / len) * dist * 0.72,
          );
          desiredTarget.current.set(focusX, 0.35, focusZ);
        } else {
          desiredPos.current.set(
            0,
            isNarrowPortrait ? 23.2 : isPortrait ? 19.2 : 13.5,
            isNarrowPortrait ? 16.4 : isPortrait ? 15.2 : 12.2,
          );
          desiredTarget.current.set(0, 0, 0);
        }
      }
    } else if (mode === 'tabletop') {
      if (!userDraggingRef.current) {
        shouldLerp = true;
        desiredPos.current.set(
          0,
          isNarrowPortrait ? 24.5 : isPortrait ? 20.5 : 15.6,
          isNarrowPortrait ? 11.8 : isPortrait ? 10.5 : 8.6,
        );
        desiredTarget.current.set(0, 0, 0);
      }
    } else if (mode === 'overview') {
      if (overviewSettling.current) {
        shouldLerp = true;
        desiredPos.current.set(
          0,
          isNarrowPortrait ? 23.8 : isPortrait ? 19.5 : 13.5,
          isNarrowPortrait ? 16.8 : isPortrait ? 15.5 : 12.2,
        );
        desiredTarget.current.set(0, 0, 0);
      }
    } else if (mode === 'follow') {
      shouldLerp = true;
      const dist = isNarrowPortrait ? 9.0 : isPortrait ? 7.8 : 5.8;
      const len = Math.hypot(focusX, focusZ) || 1;
      desiredPos.current.set(
        focusX + (focusX / len) * dist * 0.72,
        isNarrowPortrait ? 8.6 : isPortrait ? 7.6 : 5.7,
        focusZ + (focusZ / len) * dist * 0.72,
      );
      desiredTarget.current.set(focusX, 0.35, focusZ);
    } else {
      shouldLerp = true;
      desiredPos.current.set(
        0,
        isNarrowPortrait ? 13.4 : isPortrait ? 12.2 : 8.4,
        isNarrowPortrait ? 10.2 : isPortrait ? 9.4 : 6.9,
      );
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

    // Apply trauma-based quadratic camera shake
    const trauma = getCameraTrauma();
    if (trauma > 0.001) {
      const t = clock.getElapsedTime();
      const shake = trauma * trauma;
      const amp = 0.42 * shake;
      const ox = (Math.sin(t * 47.3) + Math.cos(t * 29.1) * 0.5) * amp;
      const oy = (Math.cos(t * 53.7) + Math.sin(t * 31.4) * 0.5) * amp * 0.75;
      const oz = (Math.sin(t * 41.9 + 1.3) + Math.cos(t * 23.7) * 0.5) * amp;
      prevShakeOffset.current.set(ox, oy, oz);
      camera.position.add(prevShakeOffset.current);
      decayCameraTrauma(dt, 1.65);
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
      maxDistance={38}
      maxPolarAngle={Math.PI / 2.25}
      minPolarAngle={0.35}
    />
  );
}
