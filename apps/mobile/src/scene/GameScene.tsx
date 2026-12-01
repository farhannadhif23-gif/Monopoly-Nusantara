import { Canvas } from '@react-three/fiber';
import { Sparkles } from '@react-three/drei';
import * as THREE from 'three';
import type { GameState } from '@monopoli/shared';
import type { TimeOfDay } from '../store/gameStore';
import { Board3D } from './Board3D';
import { NusantaraDiorama } from './NusantaraDiorama';
import { Tokens3D } from './Tokens3D';
import { Dice3D } from './Dice3D';
import { CameraRig, type CameraMode } from './CameraRig';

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
  onTileClick: (tileIndex: number) => void;
  onTokenMoveComplete: () => void;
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
  }
> = {
  day: {
    bg: '#38BDF8',
    fogColor: '#7DD3FC',
    fogNear: 32,
    fogFar: 74,
    ambientColor: '#FFFBEB',
    ambientIntensity: 0.78,
    hemiSky: '#E0F2FE',
    hemiGround: '#0F172A',
    hemiIntensity: 0.68,
    sunColor: '#FEF3C7',
    sunIntensity: 1.5,
    sunPos: [14, 22, 14],
  },
  sunset: {
    bg: '#431407',
    fogColor: '#9A3412',
    fogNear: 28,
    fogFar: 68,
    ambientColor: '#FED7AA',
    ambientIntensity: 0.64,
    hemiSky: '#FB923C',
    hemiGround: '#1E1B4B',
    hemiIntensity: 0.68,
    sunColor: '#F97316',
    sunIntensity: 1.55,
    sunPos: [-16, 12, 14],
  },
  night: {
    bg: '#040914',
    fogColor: '#071124',
    fogNear: 28,
    fogFar: 66,
    ambientColor: '#93C5FD',
    ambientIntensity: 0.42,
    hemiSky: '#1E3A8A',
    hemiGround: '#020617',
    hemiIntensity: 0.48,
    sunColor: '#BFDBFE',
    sunIntensity: 0.9,
    sunPos: [10, 18, -10],
  },
};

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
  onTileClick,
  onTokenMoveComplete,
}: GameSceneProps) {
  const atmo = ATMOSPHERE[timeOfDay];

  return (
    <div className="w-full h-full touch-none">
      <Canvas
        shadows
        dpr={[1, 2]}
        camera={{ position: [0, 14.5, 13], fov: 44, near: 0.1, far: 100 }}
        gl={{
          antialias: true,
          powerPreference: 'high-performance',
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.06,
        }}
      >
        <color attach="background" args={[atmo.bg]} />
        <fog attach="fog" args={[atmo.fogColor, atmo.fogNear, atmo.fogFar]} />

        <ambientLight intensity={atmo.ambientIntensity} color={atmo.ambientColor} />
        <hemisphereLight args={[atmo.hemiSky, atmo.hemiGround, atmo.hemiIntensity]} />
        <directionalLight
          position={atmo.sunPos}
          intensity={atmo.sunIntensity}
          color={atmo.sunColor}
          castShadow
          shadow-mapSize-width={2048}
          shadow-mapSize-height={2048}
          shadow-bias={-0.0004}
          shadow-normalBias={0.02}
          shadow-camera-left={-14}
          shadow-camera-right={14}
          shadow-camera-top={14}
          shadow-camera-bottom={-14}
        />
        {/* Soft opposing rim fill light for crisp 3D depth on tokens & diorama */}
        <directionalLight
          position={[-atmo.sunPos[0] * 0.65, 9, -atmo.sunPos[2] * 0.65]}
          intensity={timeOfDay === 'night' ? 0.35 : 0.42}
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
          count={timeOfDay === 'day' ? 28 : 56}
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
          onTileClick={onTileClick}
        />
        <NusantaraDiorama timeOfDay={timeOfDay} />
        <Tokens3D
          state={state}
          rolling={rolling}
          diceReveal={diceReveal}
          speedMultiplier={speedMultiplier}
          onMoveComplete={onTokenMoveComplete}
        />
        <Dice3D dice={state.lastDice} rolling={rolling} diceReveal={diceReveal} />
        <CameraRig
          state={state}
          mode={cameraMode}
          focusTrigger={cameraFocusTrigger}
          rolling={rolling}
          diceReveal={diceReveal}
          isAnimatingMove={isAnimatingMove}
        />
      </Canvas>
    </div>
  );
}
