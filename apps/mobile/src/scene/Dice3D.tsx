import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

const FACE_ROTATIONS: Record<number, [number, number, number]> = {
  1: [0, 0, 0],
  2: [Math.PI / 2, 0, 0],
  3: [0, 0, -Math.PI / 2],
  4: [0, 0, Math.PI / 2],
  5: [-Math.PI / 2, 0, 0],
  6: [Math.PI, 0, 0],
};

const DIE_SIZE = 0.58;
const PIP_OFFSET = 0.138;
const FACE_DEPTH = DIE_SIZE / 2 + 0.008;

const PIP_LAYOUTS: Record<number, Array<[number, number]>> = {
  1: [[0, 0]],
  2: [
    [-PIP_OFFSET, -PIP_OFFSET],
    [PIP_OFFSET, PIP_OFFSET],
  ],
  3: [
    [-PIP_OFFSET, -PIP_OFFSET],
    [0, 0],
    [PIP_OFFSET, PIP_OFFSET],
  ],
  4: [
    [-PIP_OFFSET, -PIP_OFFSET],
    [PIP_OFFSET, -PIP_OFFSET],
    [-PIP_OFFSET, PIP_OFFSET],
    [PIP_OFFSET, PIP_OFFSET],
  ],
  5: [
    [-PIP_OFFSET, -PIP_OFFSET],
    [PIP_OFFSET, -PIP_OFFSET],
    [0, 0],
    [-PIP_OFFSET, PIP_OFFSET],
    [PIP_OFFSET, PIP_OFFSET],
  ],
  6: [
    [-PIP_OFFSET, -PIP_OFFSET],
    [PIP_OFFSET, -PIP_OFFSET],
    [-PIP_OFFSET, 0],
    [PIP_OFFSET, 0],
    [-PIP_OFFSET, PIP_OFFSET],
    [PIP_OFFSET, PIP_OFFSET],
  ],
};

const FACE_CONFIGS: Array<{
  face: number;
  position: [number, number, number];
  rotation: [number, number, number];
}> = [
  { face: 1, position: [0, FACE_DEPTH, 0], rotation: [-Math.PI / 2, 0, 0] },
  { face: 2, position: [0, 0, -FACE_DEPTH], rotation: [0, Math.PI, 0] },
  { face: 3, position: [-FACE_DEPTH, 0, 0], rotation: [0, -Math.PI / 2, 0] },
  { face: 4, position: [FACE_DEPTH, 0, 0], rotation: [0, Math.PI / 2, 0] },
  { face: 5, position: [0, 0, FACE_DEPTH], rotation: [0, 0, 0] },
  { face: 6, position: [0, -FACE_DEPTH, 0], rotation: [Math.PI / 2, 0, 0] },
];

// Three.js BoxGeometry material order: 0:+X(Right), 1:-X(Left), 2:+Y(Top), 3:-Y(Bottom), 4:+Z(Front), 5:-Z(Back)
const BOX_FACE_ORDER = [4, 3, 1, 6, 5, 2] as const;

function createDieFaceTexture(face: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Warm ivory die face
  ctx.fillStyle = '#FFFDF5';
  ctx.fillRect(0, 0, size, size);

  // Subtle dark-gold rounded border frame for crisp edges at any zoom
  ctx.strokeStyle = '#D97706';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.roundRect(10, 10, size - 20, size - 20, 32);
  ctx.stroke();

  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(18, 18, size - 36, size - 36, 24);
  ctx.stroke();

  const isRed = face === 1 || face === 4;
  const pipColor = isRed ? '#DC2626' : '#0F172A';
  const ringColor = isRed ? '#FCA5A5' : '#94A3B8';
  const pipRadius = face === 1 ? 34 : 23;
  const half = DIE_SIZE / 2;

  for (const [px, py] of PIP_LAYOUTS[face] ?? []) {
    const cx = size / 2 + (px / half) * (size / 2);
    const cy = size / 2 - (py / half) * (size / 2);

    ctx.fillStyle = ringColor;
    ctx.beginPath();
    ctx.arc(cx, cy, pipRadius + 5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = pipColor;
    ctx.beginPath();
    ctx.arc(cx, cy, pipRadius, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function normalizeAngle(a: number): number {
  const twoPi = Math.PI * 2;
  let r = a % twoPi;
  if (r > Math.PI) r -= twoPi;
  if (r < -Math.PI) r += twoPi;
  return r;
}

function DieFacePips({
  face,
  position,
  rotation,
}: {
  face: number;
  position: [number, number, number];
  rotation: [number, number, number];
}) {
  const pips = PIP_LAYOUTS[face] ?? [];
  const isRed = face === 1 || face === 4;
  const color = isRed ? '#DC2626' : '#0F172A';
  const radius = face === 1 ? 0.072 : 0.048;

  return (
    <group position={position} rotation={rotation}>
      {pips.map(([px, py], idx) => (
        <mesh key={idx} position={[px, py, 0]} scale={[1, 1, 0.42]}>
          <sphereGeometry args={[radius, 16, 12]} />
          <meshStandardMaterial
            color={color}
            roughness={0.22}
            metalness={0.12}
            emissive={isRed ? '#7F1D1D' : '#000000'}
            emissiveIntensity={isRed ? 0.15 : 0}
          />
        </mesh>
      ))}
    </group>
  );
}

function SingleDie({
  value,
  rolling,
  diceReveal,
  isDouble,
  position,
  restYaw,
  spinOffset,
  faceTextures,
}: {
  value: number;
  rolling: boolean;
  diceReveal: boolean;
  isDouble: boolean;
  position: [number, number, number];
  restYaw: number;
  spinOffset: number;
  faceTextures: Record<number, THREE.CanvasTexture>;
}) {
  const outerRef = useRef<THREE.Group>(null);
  const cubeRef = useRef<THREE.Group>(null);
  const wasRollingRef = useRef(false);
  const rollElapsedRef = useRef(0);

  useEffect(() => {
    if (rolling) {
      rollElapsedRef.current = 0;
    }
  }, [rolling]);

  useFrame(({ clock }, delta) => {
    if (!outerRef.current || !cubeRef.current) return;
    const dt = Math.min(delta, 0.05);

    if (rolling) {
      wasRollingRef.current = true;
      rollElapsedRef.current += dt;
      const t = Math.min(1, rollElapsedRef.current / 0.74);

      // Realistic two-bounce throw arc inside the dice tray
      const bounce =
        t < 0.55
          ? Math.sin((t / 0.55) * Math.PI) * 1.4
          : Math.sin(((t - 0.55) / 0.45) * Math.PI) * 0.42;
      const scatterX = Math.sin(t * Math.PI) * (spinOffset > 0 ? -0.3 : 0.3);
      const scatterZ = Math.sin(t * Math.PI) * 0.25;

      cubeRef.current.rotation.x += dt * (16 + spinOffset * 1.5);
      cubeRef.current.rotation.y += dt * (14 - spinOffset * 1.2);
      cubeRef.current.rotation.z += dt * (10 + spinOffset);
      outerRef.current.position.set(position[0] + scatterX, position[1] + bounce, position[2] + scatterZ);
      outerRef.current.scale.set(1, 1, 1);
    } else {
      if (wasRollingRef.current) {
        wasRollingRef.current = false;
        cubeRef.current.rotation.x = normalizeAngle(cubeRef.current.rotation.x);
        cubeRef.current.rotation.y = normalizeAngle(cubeRef.current.rotation.y);
        cubeRef.current.rotation.z = normalizeAngle(cubeRef.current.rotation.z);
      }

      const [rx, ry, rz] = FACE_ROTATIONS[value] ?? [0, 0, 0];
      cubeRef.current.rotation.x += normalizeAngle(rx - cubeRef.current.rotation.x) * Math.min(1, dt * 20);
      cubeRef.current.rotation.y += normalizeAngle(ry - cubeRef.current.rotation.y) * Math.min(1, dt * 20);
      cubeRef.current.rotation.z += normalizeAngle(rz - cubeRef.current.rotation.z) * Math.min(1, dt * 20);

      outerRef.current.rotation.y += normalizeAngle(restYaw - outerRef.current.rotation.y) * Math.min(1, dt * 12);
      outerRef.current.position.x += (position[0] - outerRef.current.position.x) * Math.min(1, dt * 14);
      const targetY = position[1] + (diceReveal ? 0.08 + Math.sin(clock.getElapsedTime() * 8) * 0.025 : 0);
      outerRef.current.position.y += (targetY - outerRef.current.position.y) * Math.min(1, dt * 14);
      outerRef.current.position.z += (position[2] - outerRef.current.position.z) * Math.min(1, dt * 14);

      const targetScale = diceReveal ? 1.18 : 1;
      const s = THREE.MathUtils.lerp(outerRef.current.scale.x, targetScale, Math.min(1, dt * 12));
      outerRef.current.scale.set(s, s, s);
    }
  });

  useLayoutEffect(() => {
    if (outerRef.current) {
      outerRef.current.position.set(position[0], position[1], position[2]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const highlight = (isDouble || diceReveal) && !rolling;

  return (
    <group ref={outerRef}>
      <group ref={cubeRef}>
        <mesh castShadow receiveShadow>
          <boxGeometry args={[DIE_SIZE, DIE_SIZE, DIE_SIZE]} />
          {BOX_FACE_ORDER.map((faceNum, matIdx) => (
            <meshStandardMaterial
              key={faceNum}
              attach={`material-${matIdx}`}
              map={faceTextures[faceNum]}
              color={highlight ? '#FEF9C3' : '#FFFFFF'}
              roughness={0.22}
              metalness={0.05}
              emissive={highlight ? '#F59E0B' : '#000000'}
              emissiveIntensity={highlight ? 0.14 : 0}
            />
          ))}
        </mesh>
        {FACE_CONFIGS.map((cfg) => (
          <DieFacePips key={cfg.face} face={cfg.face} position={cfg.position} rotation={cfg.rotation} />
        ))}
      </group>
    </group>
  );
}

function TrayRevealShockwave({ active, isDouble }: { active: boolean; isDouble: boolean }) {
  const ringRef = useRef<THREE.Mesh>(null);
  const matRef = useRef<THREE.MeshStandardMaterial>(null);
  const progressRef = useRef(1);

  useEffect(() => {
    if (active) {
      progressRef.current = 0;
    }
  }, [active]);

  useFrame((_s, delta) => {
    if (!ringRef.current || !matRef.current) return;
    if (progressRef.current < 1) {
      progressRef.current = Math.min(1, progressRef.current + Math.min(delta, 0.05) * 2.2);
      const t = progressRef.current;
      const sc = 0.45 + t * 1.15;
      ringRef.current.visible = true;
      ringRef.current.scale.set(sc, sc, 1);
      matRef.current.opacity = (1 - t) * 0.9;
    } else {
      ringRef.current.visible = false;
    }
  });

  return (
    <mesh ref={ringRef} visible={false} position={[0, 0.04, 0]} rotation={[-Math.PI / 2, 0, 0]}>
      <ringGeometry args={[0.55, 0.68, 32]} />
      <meshStandardMaterial
        ref={matRef}
        color={isDouble ? '#FDE047' : '#34D399'}
        emissive={isDouble ? '#F59E0B' : '#10B981'}
        emissiveIntensity={1.2}
        transparent
        opacity={0}
      />
    </mesh>
  );
}

const TRAY_STUD_ANGLES = Array.from({ length: 8 }, (_, i) => (i / 8) * Math.PI * 2);
const DIE1_REST_POS: [number, number, number] = [-0.39, 0.32, 0.04];
const DIE2_REST_POS: [number, number, number] = [0.39, 0.32, -0.04];

export function Dice3D({
  dice,
  rolling,
  diceReveal,
}: {
  dice: [number, number] | null;
  rolling: boolean;
  diceReveal: boolean;
}) {
  const [d1, d2] = dice ?? [1, 1];
  const isDouble = dice !== null && d1 === d2;

  const faceTextures = useMemo(() => {
    const map: Record<number, THREE.CanvasTexture> = {};
    for (let f = 1; f <= 6; f++) {
      map[f] = createDieFaceTexture(f);
    }
    return map;
  }, []);

  useEffect(() => {
    Object.values(faceTextures).forEach((tex) => {
      tex.needsUpdate = true;
    });
    return () => {
      Object.values(faceTextures).forEach((tex) => tex.dispose());
    };
  }, [faceTextures]);

  const rimLit = (isDouble || diceReveal) && !rolling;

  return (
    <group position={[0, 0.36, 1.15]}>
      {/* Nusantara Carved Mahogany, Velvet & Gold Dice Tray */}
      <mesh position={[0, -0.045, 0]} receiveShadow castShadow>
        <cylinderGeometry args={[0.98, 1.08, 0.11, 36]} />
        <meshStandardMaterial color="#3B1D0E" roughness={0.44} metalness={0.2} />
      </mesh>
      <mesh position={[0, 0.015, 0]} receiveShadow>
        <cylinderGeometry args={[0.88, 0.9, 0.03, 36]} />
        <meshStandardMaterial color="#065F46" roughness={0.82} />
      </mesh>
      <mesh position={[0, 0.033, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.84, 0.94, 36]} />
        <meshStandardMaterial
          color={rimLit ? '#FACC15' : '#D97706'}
          emissive={rimLit ? '#F59E0B' : '#000000'}
          emissiveIntensity={diceReveal ? 0.85 : isDouble && !rolling ? 0.55 : 0}
          metalness={0.72}
          roughness={0.22}
        />
      </mesh>
      {/* 8 Ornate Brass Rim Studs */}
      {TRAY_STUD_ANGLES.map((ang, idx) => (
        <mesh key={idx} position={[Math.cos(ang) * 0.96, 0.032, Math.sin(ang) * 0.96]} castShadow>
          <sphereGeometry args={[0.032, 8, 8]} />
          <meshStandardMaterial color="#FDE047" metalness={0.8} roughness={0.2} />
        </mesh>
      ))}
      {diceReveal && (
        <pointLight position={[0, 0.95, 0]} intensity={isDouble ? 2.4 : 1.4} color="#FDE047" distance={4.5} />
      )}
      <TrayRevealShockwave active={diceReveal} isDouble={isDouble} />

      {/* Two Textured + 3D-Pipped Dice */}
      <SingleDie
        value={d1}
        rolling={rolling}
        diceReveal={diceReveal}
        isDouble={isDouble}
        position={DIE1_REST_POS}
        restYaw={-0.22}
        spinOffset={1.2}
        faceTextures={faceTextures}
      />
      <SingleDie
        value={d2}
        rolling={rolling}
        diceReveal={diceReveal}
        isDouble={isDouble}
        position={DIE2_REST_POS}
        restYaw={0.26}
        spinOffset={-1.5}
        faceTextures={faceTextures}
      />
    </group>
  );
}
