import { useEffect, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Sparkles } from '@react-three/drei';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { GameState } from '@monopoli/shared';
import type { GraphicsQuality, TimeOfDay } from '../store/gameStore';
import { Board3D } from './Board3D';
import { NusantaraDiorama } from './NusantaraDiorama';
import { NusantaraSkyDome, SKY_PALETTE } from './NusantaraEnvironment';
import { Tokens3D } from './Tokens3D';
import { Dice3D } from './Dice3D';
import { CameraRig, type CameraMode } from './CameraRig';
import { BuildBurst3D } from './BuildBurst3D';

interface GameSceneProps {
  state: GameState;
  cameraMode: CameraMode;
  cameraFocusTrigger: number;
  timeOfDay: TimeOfDay;
  rolling: boolean;
  diceReveal: boolean;
  isAnimatingMove: boolean;
  speedMultiplier: number;
  inspectedTile: number | null;
  highlightedOwnerId: string | null;
  graphicsQuality?: GraphicsQuality;
  onReady: () => void;
  onTileClick: (tileIndex: number) => void;
  onTokenMoveComplete: () => void;
  onFastForward?: () => void;
}

const ATMOSPHERE: Record<
  TimeOfDay,
  {
    bg: string;
    fogColor: string;
    fogNear: number;
    fogFar: number;
    ambientColor: string;
    ambientIntensity: number;
    hemiSky: string;
    hemiGround: string;
    hemiIntensity: number;
    sunColor: string;
    sunIntensity: number;
    sunPos: [number, number, number];
    envIntensity: number;
  }
> = {
  day: {
    bg: SKY_PALETTE.day.horizon,
    fogColor: SKY_PALETTE.day.horizon,
    fogNear: 30,
    fogFar: 76,
    ambientColor: '#FFFBEB',
    ambientIntensity: 0.22,
    hemiSky: '#BAE6FD',
    hemiGround: '#1E293B',
    hemiIntensity: 0.36,
    sunColor: '#FEF3C7',
    sunIntensity: 1.95,
    sunPos: [14, 22, 14],
    envIntensity: 0.52,
  },
  sunset: {
    bg: SKY_PALETTE.sunset.horizon,
    fogColor: SKY_PALETTE.sunset.horizon,
    fogNear: 28,
    fogFar: 74,
    ambientColor: '#FED7AA',
    ambientIntensity: 0.26,
    hemiSky: '#FB923C',
    hemiGround: '#1E1B4B',
    hemiIntensity: 0.4,
    sunColor: '#FDBA74',
    sunIntensity: 1.68,
    sunPos: [-16, 12, 14],
    envIntensity: 0.38,
  },
  night: {
    bg: SKY_PALETTE.night.horizon,
    fogColor: SKY_PALETTE.night.horizon,
    fogNear: 28,
    fogFar: 72,
    ambientColor: '#93C5FD',
    ambientIntensity: 0.24,
    hemiSky: '#1E3A8A',
    hemiGround: '#020617',
    hemiIntensity: 0.38,
    sunColor: '#BFDBFE',
    sunIntensity: 1.25,
    sunPos: [10, 18, -10],
    envIntensity: 0.3,
  },
};

function ProceduralEnvironment({ intensity }: { intensity: number }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);

  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const roomEnv = new RoomEnvironment();
    const rt = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = rt.texture;
    roomEnv.dispose();
    pmrem.dispose();

    return () => {
      if (scene.environment === rt.texture) {
        scene.environment = null;
      }
      rt.dispose();
    };
  }, [gl, scene]);

  useEffect(() => {
    scene.environmentIntensity = intensity;
  }, [scene, intensity]);

  return null;
}

// R3F runs useFrame before drawing. Wait for the next browser frame before enabling controls.
function FirstFrame({ onReady }: { onReady: () => void }) {
  const frame = useRef<number | null>(null);
  useFrame(() => {
    if (frame.current === null) frame.current = requestAnimationFrame(onReady);
  });
  useEffect(() => () => {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = null;
  }, []);
  return null;
}

export function GameScene({
  state,
  cameraMode,
  cameraFocusTrigger,
  timeOfDay,
  rolling,
  diceReveal,
  isAnimatingMove,
  speedMultiplier,
  inspectedTile,
  highlightedOwnerId,
  graphicsQuality = 'high',
  onReady,
  onTileClick,
  onTokenMoveComplete,
  onFastForward,
}: GameSceneProps) {
  const atmo = ATMOSPHERE[timeOfDay];
  const isEco = graphicsQuality === 'eco';
  const shadowMapSize = isEco ? 1024 : 2048;

  return (
    <div className="w-full h-full touch-none">
      <Canvas
        shadows
        dpr={isEco ? [1, 1.25] : [1, 2]}
        camera={{ position: [0, 14.5, 13], fov: 44, near: 0.1, far: 280 }}
        onPointerMissed={() => {
          if (isAnimatingMove) onFastForward?.();
        }}
        gl={{
          antialias: true,
          powerPreference: 'high-performance',
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.0,
        }}
      >
        <color attach="background" args={[atmo.bg]} />
        <fog attach="fog" args={[atmo.fogColor, atmo.fogNear, atmo.fogFar]} />
        <NusantaraSkyDome timeOfDay={timeOfDay} />
        <ProceduralEnvironment intensity={atmo.envIntensity} />

        <ambientLight intensity={atmo.ambientIntensity} color={atmo.ambientColor} />
        <hemisphereLight args={[atmo.hemiSky, atmo.hemiGround, atmo.hemiIntensity]} />
        <directionalLight
          position={atmo.sunPos}
          intensity={atmo.sunIntensity}
          color={atmo.sunColor}
          castShadow
          shadow-mapSize-width={shadowMapSize}
          shadow-mapSize-height={shadowMapSize}
          shadow-bias={-0.0004}
          shadow-normalBias={0.02}
          shadow-camera-near={2}
          shadow-camera-far={52}
          shadow-camera-left={-14}
          shadow-camera-right={14}
          shadow-camera-top={14}
          shadow-camera-bottom={-14}
        />
        {/* Soft opposing rim fill light for crisp 3D depth on tokens & diorama */}
        <directionalLight
          position={[-atmo.sunPos[0] * 0.65, 9, -atmo.sunPos[2] * 0.65]}
          intensity={timeOfDay === 'night' ? 0.32 : 0.22}
          color={timeOfDay === 'sunset' ? '#FDBA74' : '#BAE6FD'}
        />

        {(timeOfDay === 'night' || timeOfDay === 'sunset') && (
          <pointLight
            position={[0, 3.2, 0]}
            intensity={timeOfDay === 'night' ? 1.5 : 0.75}
            color={timeOfDay === 'night' ? '#F59E0B' : '#FB923C'}
            distance={15}
          />
        )}

        {/* Ambient Nusantara Golden Motes / Fireflies */}
        <Sparkles
          count={isEco ? (timeOfDay === 'day' ? 10 : 20) : timeOfDay === 'day' ? 28 : 56}
          scale={[18, 5, 18]}
          position={[0, 2.2, 0]}
          size={timeOfDay === 'day' ? 2.2 : 3.4}
          speed={0.32}
          opacity={timeOfDay === 'day' ? 0.35 : 0.75}
          color={timeOfDay === 'night' ? '#FDE047' : '#FEF3C7'}
        />

        <Board3D
          state={state}
          inspectedTile={inspectedTile}
          highlightedOwnerId={highlightedOwnerId}
          timeOfDay={timeOfDay}
          isEco={isEco}
          onTileClick={onTileClick}
        />
        <NusantaraDiorama timeOfDay={timeOfDay} isEco={isEco} />
        <Tokens3D
          state={state}
          rolling={rolling}
          diceReveal={diceReveal}
          speedMultiplier={speedMultiplier}
          onMoveComplete={onTokenMoveComplete}
        />
        <Dice3D dice={state.lastDice} rolling={rolling} diceReveal={diceReveal} />
        <BuildBurst3D />
        <CameraRig
          state={state}
          mode={cameraMode}
          focusTrigger={cameraFocusTrigger}
          rolling={rolling}
          diceReveal={diceReveal}
          isAnimatingMove={isAnimatingMove}
        />
        <FirstFrame onReady={onReady} />
      </Canvas>
    </div>
  );
}
