import { memo, useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { TimeOfDay } from '../store/gameStore';

const ALL_PALM_TREES: Array<{ pos: [number, number, number]; scale: number }> = [
  // NW volcanic ridge island
  { pos: [-10.18, -0.053, -13.015], scale: 1.485 },
  { pos: [-13.69, -0.053, -10.315], scale: 1.2825 },
  // NE lighthouse island
  { pos: [10.4125, 0.125, -10.325], scale: 1.375 },
  { pos: [12.7875, 0.125, -10.45], scale: 1.1875 },
  // SW Raja Ampat island
  { pos: [-10.95, -0.155, 11.92], scale: 1.495 },
  // SE Bali island
  { pos: [10.105, -0.09, 10.62], scale: 1.43 },
  { pos: [13.095, -0.09, 10.88], scale: 1.3 },
  // North Danau Toba island
  { pos: [-1.82, -0.12, -15.71], scale: 1.3 },
  { pos: [1.82, -0.12, -13.89], scale: 1.235 },
  // South Sunda Kelapa island
  { pos: [0.976, -0.014, 15.044], scale: 1.342 },
  // West Komodo island
  { pos: [-13.648, -0.124, -0.896], scale: 1.344 },
  { pos: [-16.208, -0.124, 1.024], scale: 1.216 },
  // East Prambanan island
  { pos: [16.295, -0.12, -1.235], scale: 1.3 },
  // SW inner Rumah Gadang island
  { pos: [-2.58, 0.18, 2.97], scale: 0.8 },
  // Central island
  { pos: [1.45, 0.24, -0.85], scale: 0.85 },
  { pos: [-1.45, 0.24, -0.85], scale: 0.85 },
  { pos: [-1.5, 0.24, 0.65], scale: 0.9 },
  { pos: [1.5, 0.24, 0.65], scale: 0.85 },
];

function InstancedPalmTrees() {
  const trunkRef = useRef<THREE.InstancedMesh>(null);
  const frondRef = useRef<THREE.InstancedMesh>(null);

  const trunkGeo = useMemo(() => new THREE.CylinderGeometry(0.04, 0.07, 0.64, 6), []);
  const trunkMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#8B5A2B', roughness: 0.85 }), []);
  const frondGeo = useMemo(() => new THREE.ConeGeometry(0.13, 0.36, 4), []);
  const frondMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#16A34A', roughness: 0.7 }), []);

  useEffect(() => {
    const dummy = new THREE.Object3D();
    const localDummy = new THREE.Object3D();
    const parentMat = new THREE.Matrix4();
    const combined = new THREE.Matrix4();

    if (trunkRef.current && frondRef.current) {
      let frondIdx = 0;
      ALL_PALM_TREES.forEach((tree, tIdx) => {
        dummy.position.set(tree.pos[0], tree.pos[1], tree.pos[2]);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(tree.scale);
        dummy.updateMatrix();
        parentMat.copy(dummy.matrix);

        // Trunk at local [0, 0.32, 0]
        localDummy.position.set(0, 0.32, 0);
        localDummy.rotation.set(0, 0, 0);
        localDummy.scale.set(1, 1, 1);
        localDummy.updateMatrix();
        combined.multiplyMatrices(parentMat, localDummy.matrix);
        trunkRef.current!.setMatrixAt(tIdx, combined);

        // 5 Fronds per palm
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * Math.PI * 2;
          localDummy.position.set(Math.cos(a) * 0.16, 0.64, Math.sin(a) * 0.16);
          localDummy.rotation.set(0.5, -a, 0.4);
          localDummy.scale.set(1, 1, 1);
          localDummy.updateMatrix();
          combined.multiplyMatrices(parentMat, localDummy.matrix);
          frondRef.current!.setMatrixAt(frondIdx++, combined);
        }
      });
      trunkRef.current.instanceMatrix.needsUpdate = true;
      frondRef.current.instanceMatrix.needsUpdate = true;
      trunkRef.current.computeBoundingSphere();
      frondRef.current.computeBoundingSphere();
    }

    return () => {
      trunkGeo.dispose();
      trunkMat.dispose();
      frondGeo.dispose();
      frondMat.dispose();
    };
  }, [trunkGeo, trunkMat, frondGeo, frondMat]);

  return (
    <group>
      <instancedMesh ref={trunkRef} args={[trunkGeo, trunkMat, ALL_PALM_TREES.length]} castShadow frustumCulled={false} />
      <instancedMesh ref={frondRef} args={[frondGeo, frondMat, ALL_PALM_TREES.length * 5]} castShadow frustumCulled={false} />
    </group>
  );
}

function InstancedStars({ positions }: { positions: Array<[number, number, number, number]> }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const geo = useMemo(() => new THREE.SphereGeometry(1, 6, 6), []);
  const mat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#FEF9C3', emissive: '#FDE047', emissiveIntensity: 1.4 }),
    [],
  );

  useEffect(() => {
    const dummy = new THREE.Object3D();
    if (ref.current) {
      positions.forEach(([sx, sy, sz, sr], idx) => {
        dummy.position.set(sx, sy, sz);
        dummy.scale.setScalar(sr);
        dummy.updateMatrix();
        ref.current!.setMatrixAt(idx, dummy.matrix);
      });
      ref.current.instanceMatrix.needsUpdate = true;
      ref.current.computeBoundingSphere();
    }
    return () => {
      geo.dispose();
      mat.dispose();
    };
  }, [positions, geo, mat]);

  return <instancedMesh ref={ref} args={[geo, mat, positions.length]} frustumCulled={false} />;
}

function InstancedFireflies({ positions }: { positions: Array<[number, number, number]> }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const geo = useMemo(() => new THREE.SphereGeometry(0.06, 6, 6), []);
  const mat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#FEF08A', emissive: '#FACC15', emissiveIntensity: 2.0 }),
    [],
  );

  useEffect(() => {
    const dummy = new THREE.Object3D();
    if (ref.current) {
      positions.forEach(([fx, fy, fz], idx) => {
        dummy.position.set(fx, fy, fz);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        ref.current!.setMatrixAt(idx, dummy.matrix);
      });
      ref.current.instanceMatrix.needsUpdate = true;
      ref.current.computeBoundingSphere();
    }
    return () => {
      geo.dispose();
      mat.dispose();
    };
  }, [positions, geo, mat]);

  return <instancedMesh ref={ref} args={[geo, mat, positions.length]} frustumCulled={false} />;
}

function InstancedViaductPiers() {
  const ref = useRef<THREE.InstancedMesh>(null);
  const geo = useMemo(() => new THREE.CylinderGeometry(0.05, 0.07, 0.24, 6), []);
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#64748B', roughness: 0.7 }), []);

  useEffect(() => {
    const dummy = new THREE.Object3D();
    if (ref.current) {
      VIADUCT_PIER_ANGLES.forEach((ang, idx) => {
        dummy.position.set(Math.cos(ang) * 2.96, 0.12, Math.sin(ang) * 2.96);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        ref.current!.setMatrixAt(idx, dummy.matrix);
      });
      ref.current.instanceMatrix.needsUpdate = true;
      ref.current.computeBoundingSphere();
    }
    return () => {
      geo.dispose();
      mat.dispose();
    };
  }, [geo, mat]);

  return <instancedMesh ref={ref} args={[geo, mat, VIADUCT_PIER_ANGLES.length]} castShadow frustumCulled={false} />;
}

function InstancedLotusLanterns({ isNight, isSunset }: { isNight: boolean; isSunset: boolean }) {
  const padRef = useRef<THREE.InstancedMesh>(null);
  const bodyRef = useRef<THREE.InstancedMesh>(null);
  const padGeo = useMemo(() => new THREE.CircleGeometry(0.13, 10), []);
  const padMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#15803D', roughness: 0.8 }), []);
  const bodyGeo = useMemo(() => new THREE.CylinderGeometry(0.05, 0.065, 0.09, 8), []);
  const bodyMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#FFFFFF',
        emissive: '#F59E0B',
        emissiveIntensity: 0.35,
        roughness: 0.3,
      }),
    [],
  );

  useEffect(() => {
    bodyMat.emissiveIntensity = isNight ? 1.9 : isSunset ? 1.3 : 0.35;
  }, [bodyMat, isNight, isSunset]);

  useEffect(() => {
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    if (padRef.current && bodyRef.current) {
      FLOATING_LANTERN_POSITIONS.forEach(([lx, lz], idx) => {
        dummy.position.set(lx, 0, lz);
        dummy.rotation.set(-Math.PI / 2, 0, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        padRef.current!.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(lx, 0.06, lz);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        bodyRef.current!.setMatrixAt(idx, dummy.matrix);
        bodyRef.current!.setColorAt(idx, color.set(idx % 2 === 0 ? '#FEF08A' : '#FDBA74'));
      });
      padRef.current.instanceMatrix.needsUpdate = true;
      bodyRef.current.instanceMatrix.needsUpdate = true;
      padRef.current.computeBoundingSphere();
      bodyRef.current.computeBoundingSphere();
      if (bodyRef.current.instanceColor) bodyRef.current.instanceColor.needsUpdate = true;
    }
    return () => {
      padGeo.dispose();
      padMat.dispose();
      bodyGeo.dispose();
      bodyMat.dispose();
    };
  }, [padGeo, padMat, bodyGeo, bodyMat]);

  return (
    <group>
      <instancedMesh ref={padRef} args={[padGeo, padMat, FLOATING_LANTERN_POSITIONS.length]} frustumCulled={false} />
      <instancedMesh ref={bodyRef} args={[bodyGeo, bodyMat, FLOATING_LANTERN_POSITIONS.length]} frustumCulled={false} />
    </group>
  );
}

const CLOUD_PUFFS: Array<[number, number, number, number]> = [
  [6.5, 0, -5.5, 0.55],
  [6.92, -0.06, -5.42, 0.4],
  [6.12, -0.08, -5.56, 0.38],
  [-7.2, 0.4, 4.8, 0.55],
  [-6.78, 0.34, 4.88, 0.4],
  [-7.58, 0.32, 4.74, 0.38],
  [1.5, 0.2, 8.2, 0.55],
  [1.92, 0.14, 8.28, 0.4],
  [1.12, 0.12, 8.14, 0.38],
  [-4.8, 0.5, -7.8, 0.55],
  [-4.38, 0.44, -7.72, 0.4],
  [-5.18, 0.42, -7.86, 0.38],
];

function InstancedClouds({ isNight }: { isNight: boolean }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const geo = useMemo(() => new THREE.SphereGeometry(1, 10, 10), []);
  const mat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#FFFFFF', transparent: true, opacity: 0.85, roughness: 1 }),
    [],
  );

  useEffect(() => {
    mat.opacity = isNight ? 0.32 : 0.85;
  }, [mat, isNight]);

  useEffect(() => {
    const dummy = new THREE.Object3D();
    if (ref.current) {
      CLOUD_PUFFS.forEach(([cx, cy, cz, r], idx) => {
        dummy.position.set(cx, cy, cz);
        dummy.scale.setScalar(r);
        dummy.updateMatrix();
        ref.current!.setMatrixAt(idx, dummy.matrix);
      });
      ref.current.instanceMatrix.needsUpdate = true;
      ref.current.computeBoundingSphere();
    }
    return () => {
      geo.dispose();
      mat.dispose();
    };
  }, [geo, mat]);

  return <instancedMesh ref={ref} args={[geo, mat, CLOUD_PUFFS.length]} frustumCulled={false} />;
}

function HotAirBalloon({
  position,
  color,
  stripeColor,
  phaseOffset,
  isWarmLit,
}: {
  position: [number, number, number];
  color: string;
  stripeColor: string;
  phaseOffset: number;
  isWarmLit: boolean;
}) {
  const ref = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (!ref.current) return;
    const t = clock.getElapsedTime() + phaseOffset;
    ref.current.position.y = position[1] + Math.sin(t * 0.9) * 0.25;
    ref.current.rotation.y = t * 0.22;
  });

  return (
    <group ref={ref} position={position}>
      {/* Envelope Crown & Body */}
      <mesh position={[0, 0.56, 0]} castShadow>
        <sphereGeometry args={[0.42, 16, 12]} />
        <meshStandardMaterial
          color={color}
          emissive={isWarmLit ? color : '#000000'}
          emissiveIntensity={isWarmLit ? 0.35 : 0}
          roughness={0.52}
        />
      </mesh>
      <mesh position={[0, 0.56, 0]} scale={[1.04, 0.38, 1.04]}>
        <sphereGeometry args={[0.42, 16, 8]} />
        <meshStandardMaterial
          color={stripeColor}
          emissive={isWarmLit ? stripeColor : '#000000'}
          emissiveIntensity={isWarmLit ? 0.45 : 0}
          roughness={0.42}
        />
      </mesh>
      <mesh position={[0, 0.98, 0]}>
        <sphereGeometry args={[0.07, 8, 8]} />
        <meshStandardMaterial color="#FACC15" metalness={0.6} roughness={0.25} />
      </mesh>
      {/* Envelope Throat Collar */}
      <mesh position={[0, 0.19, 0]}>
        <cylinderGeometry args={[0.16, 0.12, 0.08, 10]} />
        <meshStandardMaterial color={stripeColor} roughness={0.5} />
      </mesh>
      {/* 4 Suspension Ropes */}
      {[
        [-0.07, -0.07],
        [0.07, -0.07],
        [-0.07, 0.07],
        [0.07, 0.07],
      ].map(([rx, rz], idx) => (
        <mesh key={idx} position={[rx, 0.08, rz]}>
          <cylinderGeometry args={[0.008, 0.008, 0.2, 4]} />
          <meshStandardMaterial color="#D6D3D1" />
        </mesh>
      ))}
      {/* Burner Glow */}
      <mesh position={[0, 0.11, 0]}>
        <sphereGeometry args={[0.085, 8, 8]} />
        <meshStandardMaterial color="#FEF08A" emissive="#F59E0B" emissiveIntensity={isWarmLit ? 2.0 : 0.7} />
      </mesh>
      {/* Wicker Basket */}
      <mesh position={[0, -0.05, 0]} castShadow>
        <boxGeometry args={[0.18, 0.14, 0.18]} />
        <meshStandardMaterial color="#78350F" roughness={0.85} />
      </mesh>
    </group>
  );
}

const VIADUCT_PIER_ANGLES = Array.from({ length: 12 }, (_, i) => (i / 12) * Math.PI * 2);
const FLOATING_LANTERN_POSITIONS: Array<[number, number]> = [
  [2.1, -3.55],
  [-2.1, -3.55],
  [2.1, 3.55],
  [-2.1, 3.55],
  [3.65, -1.35],
  [-3.65, -1.35],
  [3.65, 1.35],
  [-3.65, 1.35],
];

export const NusantaraDiorama = memo(function NusantaraDiorama({ timeOfDay }: { timeOfDay: TimeOfDay }) {
  const cloudsRef = useRef<THREE.Group>(null);
  const birdsRef = useRef<THREE.Group>(null);
  const pinisiRef = useRef<THREE.Group>(null);
  const fishingBoatRef = useRef<THREE.Group>(null);
  const trainRef = useRef<THREE.Group>(null);
  const flameRef = useRef<THREE.Mesh>(null);
  const lighthouseBeamRef = useRef<THREE.Group>(null);
  const smoke1Ref = useRef<THREE.Mesh>(null);
  const smoke2Ref = useRef<THREE.Mesh>(null);
  const smoke3Ref = useRef<THREE.Mesh>(null);
  const waveRing1Ref = useRef<THREE.Mesh>(null);
  const waveRing2Ref = useRef<THREE.Mesh>(null);
  const firefliesRef = useRef<THREE.Group>(null);
  const lanternsRef = useRef<THREE.Group>(null);

  const isNight = timeOfDay === 'night';
  const isSunset = timeOfDay === 'sunset';
  const isWarmLit = isNight || isSunset;
  const outerOceanColor = timeOfDay === 'day' ? '#0284C7' : isSunset ? '#1E3A8A' : '#062038';
  const innerSeaColor = timeOfDay === 'day' ? '#0EA5E9' : isSunset ? '#0369A1' : '#0C4A6E';

  const starPositions = useMemo(() => {
    const pts: Array<[number, number, number, number]> = [];
    for (let i = 0; i < 85; i++) {
      const a = (i * 2.39996) % (Math.PI * 2);
      const r = 18 + (i % 8) * 2.5;
      const y = 6 + (i % 5) * 2.2;
      pts.push([Math.cos(a) * r, y, Math.sin(a) * r, 0.06 + (i % 3) * 0.03]);
    }
    return pts;
  }, []);

  const fireflyPositions = useMemo(() => {
    const pts: Array<[number, number, number]> = [];
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      const r = i % 2 === 0 ? 11.2 : 14.5;
      pts.push([Math.cos(a) * r, 0.6 + (i % 4) * 0.35, Math.sin(a) * r]);
    }
    return pts;
  }, []);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    if (cloudsRef.current) {
      cloudsRef.current.rotation.y = t * 0.035;
    }
    if (birdsRef.current) {
      birdsRef.current.rotation.y = -t * 0.18;
      birdsRef.current.position.y = 4.2 + Math.sin(t * 1.4) * 0.22;
    }
    if (firefliesRef.current) {
      firefliesRef.current.rotation.y = t * 0.08;
      firefliesRef.current.position.y = Math.sin(t * 2.2) * 0.14;
    }
    if (lanternsRef.current) {
      lanternsRef.current.position.y = 0.06 + Math.sin(t * 1.9) * 0.018;
    }
    if (pinisiRef.current) {
      const angle = t * 0.14;
      pinisiRef.current.position.x = Math.cos(angle) * 8.4;
      pinisiRef.current.position.z = Math.sin(angle) * 8.4;
      pinisiRef.current.rotation.y = -angle;
      pinisiRef.current.position.y = -0.25 + Math.sin(t * 2.1) * 0.04;
      pinisiRef.current.rotation.z = Math.sin(t * 1.8) * 0.05;
    }
    if (fishingBoatRef.current) {
      const angle = t * 0.11 + Math.PI;
      fishingBoatRef.current.position.x = Math.cos(angle) * 9.3;
      fishingBoatRef.current.position.z = Math.sin(angle) * 9.3;
      fishingBoatRef.current.rotation.y = -angle;
      fishingBoatRef.current.position.y = -0.27 + Math.sin(t * 2.5 + 1) * 0.035;
    }
    if (trainRef.current) {
      const a = -t * 0.65;
      trainRef.current.position.x = Math.cos(a) * 2.96;
      trainRef.current.position.z = Math.sin(a) * 2.96;
      trainRef.current.rotation.y = -a + Math.PI;
    }
    if (flameRef.current) {
      const s = 1 + Math.sin(t * 5) * 0.09;
      flameRef.current.scale.set(s, s, s);
    }
    if (lighthouseBeamRef.current) {
      lighthouseBeamRef.current.rotation.y = t * 0.85;
    }

    // Gentle expanding sea ripples around central island
    if (waveRing1Ref.current) {
      const w1 = (t * 0.35) % 1;
      const sc = 1 + w1 * 0.22;
      waveRing1Ref.current.scale.set(sc, sc, 1);
    }
    if (waveRing2Ref.current) {
      const w2 = (t * 0.35 + 0.5) % 1;
      const sc = 1 + w2 * 0.22;
      waveRing2Ref.current.scale.set(sc, sc, 1);
    }

    // Rising volcano smoke puffs (zero per-frame array allocations)
    if (smoke1Ref.current) {
      const p0 = (t * 0.42) % 1;
      smoke1Ref.current.position.y = 0.85 + p0 * 0.72;
      smoke1Ref.current.position.x = Math.sin(p0 * 4) * 0.08;
      const s0 = 0.7 + p0 * 0.9;
      smoke1Ref.current.scale.set(s0, s0, s0);
    }
    if (smoke2Ref.current) {
      const p1 = (t * 0.42 + 1 / 3) % 1;
      smoke2Ref.current.position.y = 0.85 + p1 * 0.72;
      smoke2Ref.current.position.x = Math.sin(p1 * 4 + 1) * 0.08;
      const s1 = 0.7 + p1 * 0.9;
      smoke2Ref.current.scale.set(s1, s1, s1);
    }
    if (smoke3Ref.current) {
      const p2 = (t * 0.42 + 2 / 3) % 1;
      smoke3Ref.current.position.y = 0.85 + p2 * 0.72;
      smoke3Ref.current.position.x = Math.sin(p2 * 4 + 2) * 0.08;
      const s2 = 0.7 + p2 * 0.9;
      smoke3Ref.current.scale.set(s2, s2, s2);
    }
  });

  return (
    <group position={[0, 0.05, 0]}>
      {/* ===================================================================== */}
      {/* OUTER NUSANTARA ARCHIPELAGO OCEAN, SKY & LANDMARK BACKGROUND MODELS   */}
      {/* ===================================================================== */}
      <mesh position={[0, -0.4, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[76, 76]} />
        <meshStandardMaterial color={outerOceanColor} roughness={0.32} metalness={0.22} />
      </mesh>

      {/* Sun / Moon Celestial Body */}
      {timeOfDay === 'day' && (
        <mesh position={[18, 15, -22]}>
          <sphereGeometry args={[1.9, 18, 18]} />
          <meshStandardMaterial color="#FEF08A" emissive="#FDE047" emissiveIntensity={1.2} />
        </mesh>
      )}
      {isSunset && (
        <group position={[-18, 7.5, -22]}>
          <mesh>
            <sphereGeometry args={[2.5, 20, 20]} />
            <meshStandardMaterial color="#FB923C" emissive="#F97316" emissiveIntensity={1.5} />
          </mesh>
          <mesh scale={1.35}>
            <sphereGeometry args={[2.5, 16, 16]} />
            <meshStandardMaterial color="#FDBA74" transparent opacity={0.22} emissive="#EA580C" emissiveIntensity={0.8} />
          </mesh>
        </group>
      )}
      {isNight && (
        <group>
          <mesh position={[14, 14, -20]}>
            <sphereGeometry args={[1.6, 18, 18]} />
            <meshStandardMaterial color="#F8FAFC" emissive="#BAE6FD" emissiveIntensity={1.1} />
          </mesh>
          <InstancedStars positions={starPositions} />
        </group>
      )}

      {/* NW Background: Twin Volcanic Ridge (Gunung Agung & Rinjani) + Terasering Sawah */}
      <group position={[-11.8, -0.35, -11.8]} scale={1.35}>
        <mesh receiveShadow>
          <cylinderGeometry args={[2.6, 3.3, 0.44, 16]} />
          <meshStandardMaterial color="#15803D" roughness={0.85} />
        </mesh>
        {/* Stepped Rice Terraces (Terasering) */}
        <mesh position={[0.4, 0.28, 0.4]} receiveShadow>
          <cylinderGeometry args={[1.95, 2.3, 0.16, 14]} />
          <meshStandardMaterial color="#22C55E" roughness={0.82} />
        </mesh>
        <mesh position={[-0.4, 1.05, -0.2]} castShadow>
          <coneGeometry args={[1.55, 2.05, 10]} />
          <meshStandardMaterial color="#166534" roughness={0.88} />
        </mesh>
        {/* Glowing Volcanic Crater Rim */}
        <mesh position={[-0.4, 2.02, -0.2]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[0.24, 10]} />
          <meshStandardMaterial color="#F97316" emissive="#EA580C" emissiveIntensity={isWarmLit ? 1.6 : 0.4} />
        </mesh>
        <mesh position={[0.9, 0.72, 0.5]} castShadow>
          <coneGeometry args={[1.05, 1.35, 9]} />
          <meshStandardMaterial color="#14532D" roughness={0.9} />
        </mesh>
      </group>

      {/* NE Background: Mercusuar Nusantara (Coastal Lighthouse with Rotating Light Beam) */}
      <group position={[11.6, -0.35, -11.2]} scale={1.25}>
        <mesh receiveShadow>
          <cylinderGeometry args={[2.1, 2.7, 0.42, 14]} />
          <meshStandardMaterial color="#FDE68A" roughness={0.9} />
        </mesh>
        <mesh position={[0, 0.25, 0]} receiveShadow>
          <cylinderGeometry args={[1.65, 1.95, 0.3, 12]} />
          <meshStandardMaterial color="#16A34A" roughness={0.85} />
        </mesh>
        {/* Red & White Striped Lighthouse Tower */}
        <mesh position={[0, 0.75, 0]} castShadow>
          <cylinderGeometry args={[0.38, 0.52, 0.85, 12]} />
          <meshStandardMaterial color="#F8FAFC" roughness={0.4} />
        </mesh>
        <mesh position={[0, 1.45, 0]} castShadow>
          <cylinderGeometry args={[0.32, 0.38, 0.6, 12]} />
          <meshStandardMaterial color="#DC2626" roughness={0.4} />
        </mesh>
        <mesh position={[0, 2.0, 0]} castShadow>
          <cylinderGeometry args={[0.26, 0.32, 0.55, 12]} />
          <meshStandardMaterial color="#F8FAFC" roughness={0.4} />
        </mesh>
        {/* Lantern Room & Rotating Light Beam */}
        <mesh position={[0, 2.4, 0]}>
          <cylinderGeometry args={[0.28, 0.28, 0.28, 12]} />
          <meshStandardMaterial color="#FEF08A" emissive="#FACC15" emissiveIntensity={isWarmLit ? 2.0 : 0.8} />
        </mesh>
        <mesh position={[0, 2.68, 0]} castShadow>
          <coneGeometry args={[0.34, 0.32, 12]} />
          <meshStandardMaterial color="#DC2626" roughness={0.4} />
        </mesh>
        <group ref={lighthouseBeamRef} position={[0, 2.4, 0]}>
          <mesh position={[0, -0.1, 2.4]} rotation={[Math.PI / 2, 0, 0]}>
            <coneGeometry args={[0.85, 4.4, 14, 1, true]} />
            <meshStandardMaterial
              color="#FEF08A"
              emissive="#FDE047"
              emissiveIntensity={isWarmLit ? 0.9 : 0.2}
              transparent
              opacity={isNight ? 0.28 : isSunset ? 0.18 : 0.06}
              side={THREE.DoubleSide}
              depthWrite={false}
            />
          </mesh>
        </group>
      </group>

      {/* SW Background: Raja Ampat Karst Lagoon, Turquoise Coral Ring & Overwater Resort */}
      <group position={[-11.6, -0.35, 11.4]} scale={1.3}>
        {/* Shallow Turquoise Coral Lagoon Halo */}
        <mesh position={[0, -0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[2.45, 3.55, 24]} />
          <meshStandardMaterial color="#06B6D4" transparent opacity={isNight ? 0.28 : 0.52} roughness={0.2} />
        </mesh>
        {/* Lagoon Sandbar */}
        <mesh position={[0, 0.04, 0]} receiveShadow>
          <cylinderGeometry args={[2.5, 2.9, 0.22, 16]} />
          <meshStandardMaterial color="#FDE68A" roughness={0.9} />
        </mesh>
        {/* 3 Steep Limestone Karst Pillars */}
        {[
          [-0.75, 0.85, -0.5, 0.62, 1.55],
          [0.65, 0.68, -0.65, 0.52, 1.25],
          [-0.1, 0.55, 0.75, 0.45, 0.95],
        ].map(([kx, ky, kz, kr, kh], idx) => (
          <group key={idx} position={[kx, 0, kz]}>
            <mesh position={[0, ky, 0]} castShadow>
              <cylinderGeometry args={[kr * 0.72, kr, kh, 9]} />
              <meshStandardMaterial color="#475569" roughness={0.9} />
            </mesh>
            <mesh position={[0, ky + kh * 0.52, 0]} castShadow>
              <dodecahedronGeometry args={[kr * 0.85, 0]} />
              <meshStandardMaterial color="#16A34A" roughness={0.8} />
            </mesh>
          </group>
        ))}
        {/* Wooden Pier & Overwater Villa Apung */}
        <mesh position={[1.45, 0.24, 0.8]} rotation={[0, -0.5, 0]} castShadow>
          <boxGeometry args={[1.35, 0.08, 0.38]} />
          <meshStandardMaterial color="#92400E" roughness={0.8} />
        </mesh>
        <mesh position={[1.85, 0.36, 1.02]} castShadow>
          <boxGeometry args={[0.42, 0.22, 0.42]} />
          <meshStandardMaterial color="#FEF3C7" roughness={0.6} />
        </mesh>
        <mesh position={[1.85, 0.38, 1.24]}>
          <planeGeometry args={[0.2, 0.1]} />
          <meshStandardMaterial color="#FEF08A" emissive="#FACC15" emissiveIntensity={isWarmLit ? 1.4 : 0.25} />
        </mesh>
        <mesh position={[1.85, 0.58, 1.02]} rotation={[0, Math.PI / 4, 0]} castShadow>
          <coneGeometry args={[0.38, 0.28, 4]} />
          <meshStandardMaterial color="#D97706" roughness={0.7} />
        </mesh>
      </group>

      {/* SE Background: Pura & Candi Bentar Bali Island */}
      <group position={[11.6, -0.35, 11.4]} scale={1.3}>
        <mesh receiveShadow>
          <cylinderGeometry args={[2.3, 2.8, 0.4, 14]} />
          <meshStandardMaterial color="#15803D" roughness={0.85} />
        </mesh>
        {/* Candi Bentar Split Gate */}
        {[-0.45, 0.45].map((gx, i) => (
          <group key={i} position={[gx, 0.2, 0.7]}>
            <mesh position={[0, 0.42, 0]} castShadow>
              <boxGeometry args={[0.32, 0.85, 0.34]} />
              <meshStandardMaterial color="#78716C" roughness={0.85} />
            </mesh>
            <mesh position={[0, 1.0, 0]} castShadow>
              <coneGeometry args={[0.24, 0.42, 4]} />
              <meshStandardMaterial color="#57534E" roughness={0.85} />
            </mesh>
          </group>
        ))}
        {/* 3-Tier Pura Meru Pagoda */}
        <group position={[0, 0.2, -0.55]}>
          <mesh position={[0, 0.22, 0]} castShadow>
            <boxGeometry args={[0.7, 0.44, 0.7]} />
            <meshStandardMaterial color="#78350F" roughness={0.7} />
          </mesh>
          <mesh position={[0, 0.62, 0]} rotation={[0, Math.PI / 4, 0]} castShadow>
            <coneGeometry args={[0.62, 0.35, 4]} />
            <meshStandardMaterial color="#1E293B" roughness={0.6} />
          </mesh>
          <mesh position={[0, 0.94, 0]} rotation={[0, Math.PI / 4, 0]} castShadow>
            <coneGeometry args={[0.45, 0.32, 4]} />
            <meshStandardMaterial color="#1E293B" roughness={0.6} />
          </mesh>
          <mesh position={[0, 1.24, 0]} rotation={[0, Math.PI / 4, 0]} castShadow>
            <coneGeometry args={[0.28, 0.32, 4]} />
            <meshStandardMaterial color="#F59E0B" metalness={0.5} roughness={0.3} />
          </mesh>
        </group>
        {/* Warm Temple Lanterns */}
        {[-0.85, 0.85].map((lx, i) => (
          <mesh key={i} position={[lx, 0.45, 0.1]}>
            <sphereGeometry args={[0.1, 8, 8]} />
            <meshStandardMaterial color="#FEF08A" emissive="#F59E0B" emissiveIntensity={isWarmLit ? 1.5 : 0.3} />
          </mesh>
        ))}
      </group>

      {/* 4 Cardinal Cultural Background Landmarks */}
      {/* North: Danau Toba & Rumah Bolon Batak */}
      <group position={[0, -0.38, -14.8]} scale={1.3}>
        <mesh receiveShadow>
          <cylinderGeometry args={[2.4, 3.1, 0.42, 16]} />
          <meshStandardMaterial color="#15803D" roughness={0.85} />
        </mesh>
        {/* Crater Lake Toba */}
        <mesh position={[-0.55, 0.22, 0.35]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[0.92, 18]} />
          <meshStandardMaterial color="#0284C7" roughness={0.18} metalness={0.25} />
        </mesh>
        {/* Rumah Bolon Saddle-Roof Batak House */}
        <group position={[0.85, 0.2, -0.25]}>
          <mesh position={[0, 0.24, 0]} castShadow>
            <boxGeometry args={[0.68, 0.34, 0.5]} />
            <meshStandardMaterial color="#78350F" roughness={0.75} />
          </mesh>
          <mesh position={[0, 0.25, 0.26]}>
            <planeGeometry args={[0.36, 0.14]} />
            <meshStandardMaterial color="#FEF08A" emissive="#FACC15" emissiveIntensity={isWarmLit ? 1.2 : 0.2} />
          </mesh>
          <mesh position={[0, 0.54, 0]} rotation={[0, Math.PI / 4, 0]} castShadow>
            <coneGeometry args={[0.54, 0.42, 4]} />
            <meshStandardMaterial color="#1E293B" roughness={0.65} />
          </mesh>
        </group>
      </group>

      {/* South: Pelabuhan Sunda Kelapa Harbor & Spice Pier */}
      <group position={[0, -0.38, 14.8]} scale={1.22}>
        <mesh receiveShadow>
          <cylinderGeometry args={[2.1, 2.7, 0.38, 14]} />
          <meshStandardMaterial color="#FDE68A" roughness={0.9} />
        </mesh>
        <mesh position={[0, 0.2, -0.2]} receiveShadow>
          <cylinderGeometry args={[1.55, 1.85, 0.24, 12]} />
          <meshStandardMaterial color="#16A34A" roughness={0.85} />
        </mesh>
        {/* Wooden Harbor Pier */}
        <mesh position={[0, 0.28, -1.65]} castShadow>
          <boxGeometry args={[0.72, 0.1, 1.5]} />
          <meshStandardMaterial color="#92400E" roughness={0.8} />
        </mesh>
        {/* Harbor Warehouse & Lanterns */}
        <mesh position={[-0.45, 0.48, 0.1]} castShadow>
          <boxGeometry args={[0.72, 0.42, 0.56]} />
          <meshStandardMaterial color="#B45309" roughness={0.7} />
        </mesh>
        <mesh position={[-0.45, 0.78, 0.1]} rotation={[0, Math.PI / 4, 0]} castShadow>
          <coneGeometry args={[0.58, 0.28, 4]} />
          <meshStandardMaterial color="#7C2D12" roughness={0.65} />
        </mesh>
        {[-0.3, 0.3].map((lx, i) => (
          <mesh key={i} position={[lx, 0.45, -2.25]}>
            <sphereGeometry args={[0.08, 8, 8]} />
            <meshStandardMaterial color="#FEF08A" emissive="#F59E0B" emissiveIntensity={isWarmLit ? 1.8 : 0.4} />
          </mesh>
        ))}
      </group>

      {/* West: Pulau Komodo Sanctuary & Dragon Guardian */}
      <group position={[-14.8, -0.38, 0]} scale={1.28}>
        <mesh receiveShadow>
          <cylinderGeometry args={[2.2, 2.8, 0.4, 14]} />
          <meshStandardMaterial color="#65A30D" roughness={0.88} />
        </mesh>
        <mesh position={[-0.4, 0.65, -0.3]} castShadow>
          <coneGeometry args={[1.15, 1.1, 9]} />
          <meshStandardMaterial color="#4D7C0F" roughness={0.9} />
        </mesh>
        {/* Sculpted Komodo Guardian Statue */}
        <group position={[0.55, 0.34, 0.35]} rotation={[0, 0.8, 0]}>
          <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
            <capsuleGeometry args={[0.18, 0.48, 4, 10]} />
            <meshStandardMaterial color="#059669" roughness={0.55} />
          </mesh>
          <mesh position={[0, 0.12, 0.42]} castShadow>
            <boxGeometry args={[0.22, 0.18, 0.28]} />
            <meshStandardMaterial color="#047857" roughness={0.55} />
          </mesh>
          <mesh position={[0, -0.02, -0.45]} rotation={[-Math.PI / 2.2, 0, 0]} castShadow>
            <coneGeometry args={[0.11, 0.48, 6]} />
            <meshStandardMaterial color="#047857" roughness={0.6} />
          </mesh>
        </group>
      </group>

      {/* East: Prambanan Temple Complex */}
      <group position={[14.8, -0.38, 0]} scale={1.3}>
        <mesh receiveShadow>
          <cylinderGeometry args={[2.3, 2.95, 0.42, 14]} />
          <meshStandardMaterial color="#15803D" roughness={0.85} />
        </mesh>
        {/* Stone Temple Courtyard */}
        <mesh position={[0, 0.26, 0]} castShadow receiveShadow>
          <boxGeometry args={[1.85, 0.18, 1.85]} />
          <meshStandardMaterial color="#78716C" roughness={0.85} />
        </mesh>
        {/* Central Candi Siwa + Flanking Brahma & Vishnu Spires */}
        {[
          [0, 0, 0.36, 1.35],
          [0, -0.58, 0.26, 0.95],
          [0, 0.58, 0.26, 0.95],
        ].map(([cx, cz, cw, ch], idx) => (
          <group key={idx} position={[cx, 0.35, cz]}>
            <mesh position={[0, ch * 0.25, 0]} castShadow>
              <boxGeometry args={[cw, ch * 0.5, cw]} />
              <meshStandardMaterial color="#57534E" roughness={0.85} />
            </mesh>
            <mesh position={[0, ch * 0.72, 0]} rotation={[0, Math.PI / 4, 0]} castShadow>
              <coneGeometry args={[cw * 0.65, ch * 0.65, 4]} />
              <meshStandardMaterial color="#44403C" roughness={0.82} />
            </mesh>
          </group>
        ))}
        {[-0.65, 0.65].map((tx, i) => (
          <mesh key={i} position={[-0.65, 0.45, tx]}>
            <sphereGeometry args={[0.08, 8, 8]} />
            <meshStandardMaterial color="#FEF08A" emissive="#F97316" emissiveIntensity={isWarmLit ? 1.8 : 0.4} />
          </mesh>
        ))}
      </group>

      {/* Sailing Grand Pinisi Schooner in Outer Ocean */}
      <group ref={pinisiRef} position={[8.4, -0.25, 0]} scale={1.65}>
        <mesh castShadow>
          <boxGeometry args={[0.24, 0.12, 0.62]} />
          <meshStandardMaterial color="#92400E" roughness={0.65} />
        </mesh>
        <mesh position={[0, 0.32, 0.08]} castShadow>
          <cylinderGeometry args={[0.018, 0.022, 0.56, 6]} />
          <meshStandardMaterial color="#78350F" />
        </mesh>
        <mesh position={[0, 0.26, -0.14]} castShadow>
          <cylinderGeometry args={[0.015, 0.018, 0.44, 6]} />
          <meshStandardMaterial color="#78350F" />
        </mesh>
        <mesh position={[0, 0.36, 0.1]} rotation={[0, Math.PI / 2, 0]} castShadow>
          <coneGeometry args={[0.2, 0.42, 3]} />
          <meshStandardMaterial color="#FFFFFF" roughness={0.5} />
        </mesh>
        <mesh position={[0, 0.29, -0.12]} rotation={[0, Math.PI / 2, 0]} castShadow>
          <coneGeometry args={[0.15, 0.32, 3]} />
          <meshStandardMaterial color="#F8FAFC" roughness={0.5} />
        </mesh>
        <mesh position={[0, 0.15, 0.3]}>
          <sphereGeometry args={[0.04, 8, 8]} />
          <meshStandardMaterial color="#FEF08A" emissive="#F59E0B" emissiveIntensity={isWarmLit ? 1.5 : 0.2} />
        </mesh>
        {/* Translucent White Sea Wake Trail behind Pinisi */}
        <mesh position={[0, -0.05, -0.58]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[0.3, 0.65]} />
          <meshStandardMaterial color="#E0F2FE" transparent opacity={isNight ? 0.18 : 0.42} depthWrite={false} />
        </mesh>
      </group>

      {/* Secondary Traditional Fishing Boat in Outer Ocean */}
      <group ref={fishingBoatRef} position={[-9.3, -0.27, 0]} scale={1.3}>
        <mesh castShadow>
          <boxGeometry args={[0.18, 0.09, 0.48]} />
          <meshStandardMaterial color="#0284C7" roughness={0.55} />
        </mesh>
        <mesh position={[0, 0.22, 0]} castShadow>
          <cylinderGeometry args={[0.012, 0.015, 0.36, 6]} />
          <meshStandardMaterial color="#78350F" />
        </mesh>
        <mesh position={[0, 0.24, 0.04]} rotation={[0, Math.PI / 2, 0]} castShadow>
          <coneGeometry args={[0.14, 0.26, 3]} />
          <meshStandardMaterial color="#FEF3C7" roughness={0.55} />
        </mesh>
        <mesh position={[0, 0.12, 0.22]}>
          <sphereGeometry args={[0.035, 8, 8]} />
          <meshStandardMaterial color="#FEF08A" emissive="#FACC15" emissiveIntensity={isWarmLit ? 1.6 : 0.3} />
        </mesh>
      </group>

      {/* Floating Nusantara Hot Air Balloons / Lampion Framing the Background */}
      <HotAirBalloon position={[-9.2, 3.6, -4.5]} color="#E11D48" stripeColor="#FACC15" phaseOffset={0} isWarmLit={isWarmLit} />
      <HotAirBalloon position={[9.5, 4.1, -3.2]} color="#0284C7" stripeColor="#FDE68A" phaseOffset={2.1} isWarmLit={isWarmLit} />
      <HotAirBalloon position={[-8.8, 3.9, 6.2]} color="#059669" stripeColor="#FACC15" phaseOffset={4.2} isWarmLit={isWarmLit} />
      <HotAirBalloon position={[8.6, 3.5, 6.8]} color="#F97316" stripeColor="#FFFFFF" phaseOffset={1.3} isWarmLit={isWarmLit} />

      {/* Circling Coastal Seabirds */}
      <group ref={birdsRef} position={[0, 4.2, 0]}>
        {[0, 1.1, 2.5, 4.2].map((ang, idx) => (
          <group
            key={idx}
            position={[Math.cos(ang) * (9.5 + idx * 0.6), (idx % 2) * 0.4, Math.sin(ang) * (9.5 + idx * 0.6)]}
            rotation={[0, -ang, 0]}
          >
            <mesh position={[-0.12, 0.03, 0]} rotation={[0, 0, -0.35]}>
              <boxGeometry args={[0.22, 0.02, 0.06]} />
              <meshStandardMaterial color="#F8FAFC" />
            </mesh>
            <mesh position={[0.12, 0.03, 0]} rotation={[0, 0, 0.35]}>
              <boxGeometry args={[0.22, 0.02, 0.06]} />
              <meshStandardMaterial color="#F8FAFC" />
            </mesh>
          </group>
        ))}
      </group>

      {/* Glowing Fireflies (Kunang-kunang) at Dusk & Night */}
      {isWarmLit && (
        <group ref={firefliesRef}>
          <InstancedFireflies positions={fireflyPositions} />
        </group>
      )}

      {/* ===================================================================== */}
      {/* INNER BOARD NUSANTARA DIORAMA (CLEAN, ZERO OVERLAP WITH DICE TRAY)   */}
      {/* ===================================================================== */}
      {/* Inner Board Nusantara Sea Base */}
      <mesh position={[0, -0.02, 0]} receiveShadow>
        <boxGeometry args={[9.4, 0.12, 9.4]} />
        <meshStandardMaterial color={innerSeaColor} roughness={0.28} metalness={0.18} />
      </mesh>

      {/* Animated Sea Foam Ripples around Central Island */}
      <mesh ref={waveRing1Ref} position={[0, 0.045, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[2.62, 2.7, 36]} />
        <meshStandardMaterial color="#E0F2FE" transparent opacity={0.35} />
      </mesh>
      <mesh ref={waveRing2Ref} position={[0, 0.045, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[2.62, 2.7, 36]} />
        <meshStandardMaterial color="#BAE6FD" transparent opacity={0.28} />
      </mesh>

      {/* Floating Nusantara Lotus Lanterns on Inner Sea */}
      <group ref={lanternsRef} position={[0, 0.06, 0]}>
        <InstancedLotusLanterns isNight={isNight} isSunset={isSunset} />
      </group>

      {/* Main Central Island (Java / Nusantara Heart) */}
      <mesh position={[0, 0.14, 0]} receiveShadow castShadow>
        <cylinderGeometry args={[2.35, 2.55, 0.24, 24]} />
        <meshStandardMaterial color="#22C55E" roughness={0.8} />
      </mesh>
      {/* Sandy Shore Ring */}
      <mesh position={[0, 0.06, 0]} receiveShadow>
        <cylinderGeometry args={[2.55, 2.72, 0.1, 24]} />
        <meshStandardMaterial color="#FDE68A" roughness={0.9} />
      </mesh>

      {/* Circular Elevated Viaduct & Kereta Cepat Whoosh */}
      <mesh position={[0, 0.25, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <ringGeometry args={[2.86, 3.06, 56]} />
        <meshStandardMaterial color="#94A3B8" roughness={0.5} metalness={0.25} />
      </mesh>
      <InstancedViaductPiers />
      <group ref={trainRef} position={[2.96, 0.32, 0]}>
        <mesh position={[0, 0, 0.24]} castShadow>
          <boxGeometry args={[0.14, 0.12, 0.34]} />
          <meshStandardMaterial color="#FFFFFF" roughness={0.3} />
        </mesh>
        <mesh position={[0, 0.02, 0.34]}>
          <boxGeometry args={[0.15, 0.04, 0.16]} />
          <meshStandardMaterial color="#DC2626" roughness={0.35} />
        </mesh>
        <mesh position={[0, 0, 0.42]}>
          <sphereGeometry args={[0.04, 8, 8]} />
          <meshStandardMaterial color="#FEF08A" emissive="#FACC15" emissiveIntensity={isWarmLit ? 1.5 : 0.6} />
        </mesh>
        <mesh position={[0, 0, -0.14]} castShadow>
          <boxGeometry args={[0.13, 0.11, 0.32]} />
          <meshStandardMaterial color="#F8FAFC" roughness={0.35} />
        </mesh>
        <mesh position={[0, 0, -0.5]} castShadow>
          <boxGeometry args={[0.13, 0.11, 0.3]} />
          <meshStandardMaterial color="#EF4444" roughness={0.35} />
        </mesh>
      </group>

      {/* Stylized MONAS Monument in North Central Plaza (clear of Dice3D at z=1.15!) */}
      <group position={[0, 0.26, -0.95]}>
        <mesh position={[0, 0.08, 0]} castShadow receiveShadow>
          <boxGeometry args={[1.1, 0.16, 1.1]} />
          <meshStandardMaterial color="#E2E8F0" roughness={0.5} />
        </mesh>
        <mesh position={[0, 0.28, 0]} castShadow>
          <cylinderGeometry args={[0.45, 0.26, 0.28, 4]} />
          <meshStandardMaterial color="#F8FAFC" roughness={0.4} />
        </mesh>
        <mesh position={[0, 1.05, 0]} castShadow>
          <cylinderGeometry args={[0.1, 0.18, 1.35, 4]} />
          <meshStandardMaterial color="#FFFFFF" roughness={0.35} />
        </mesh>
        <mesh position={[0, 1.72, 0]} castShadow>
          <boxGeometry args={[0.3, 0.08, 0.3]} />
          <meshStandardMaterial color="#CBD5E1" roughness={0.4} />
        </mesh>
        <mesh ref={flameRef} position={[0, 1.96, 0]} castShadow>
          <coneGeometry args={[0.12, 0.38, 8]} />
          <meshStandardMaterial
            color="#FACC15"
            emissive="#F59E0B"
            emissiveIntensity={isNight ? 1.25 : 0.55}
            metalness={0.7}
            roughness={0.2}
          />
        </mesh>
        {isNight && <pointLight position={[0, 0.8, 0]} intensity={1.0} color="#FDE68A" distance={4.5} />}
      </group>

      {/* Candi Borobudur (Northwest Island) */}
      <group position={[-3.0, 0.1, -2.75]}>
        <mesh position={[0, 0, 0]} receiveShadow>
          <cylinderGeometry args={[0.8, 0.94, 0.16, 14]} />
          <meshStandardMaterial color="#4ADE80" roughness={0.85} />
        </mesh>
        <mesh position={[0, 0.18, 0]} castShadow>
          <boxGeometry args={[0.96, 0.18, 0.96]} />
          <meshStandardMaterial color="#78716C" roughness={0.85} />
        </mesh>
        <mesh position={[0, 0.34, 0]} castShadow>
          <boxGeometry args={[0.7, 0.16, 0.7]} />
          <meshStandardMaterial color="#57534E" roughness={0.85} />
        </mesh>
        <mesh position={[0, 0.48, 0]} castShadow>
          <cylinderGeometry args={[0.24, 0.3, 0.14, 12]} />
          <meshStandardMaterial color="#78716C" roughness={0.85} />
        </mesh>
        <mesh position={[0, 0.68, 0]} castShadow>
          <coneGeometry args={[0.15, 0.32, 10]} />
          <meshStandardMaterial
            color="#44403C"
            emissive={isWarmLit ? '#F59E0B' : '#000000'}
            emissiveIntensity={isWarmLit ? 0.3 : 0}
            roughness={0.8}
          />
        </mesh>
      </group>

      {/* Gunung Berapi Nusantara (Bromo / Merapi) on Northeast Island */}
      <group position={[3.0, 0.1, -2.75]}>
        <mesh receiveShadow>
          <cylinderGeometry args={[0.78, 0.92, 0.16, 14]} />
          <meshStandardMaterial color="#22C55E" roughness={0.85} />
        </mesh>
        <mesh position={[0, 0.45, 0]} castShadow>
          <coneGeometry args={[0.65, 0.85, 10]} />
          <meshStandardMaterial color="#57534E" roughness={0.9} />
        </mesh>
        <mesh position={[0, 0.82, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[0.15, 12]} />
          <meshStandardMaterial color="#F97316" emissive="#EA580C" emissiveIntensity={isNight ? 1.5 : 0.75} />
        </mesh>
        <mesh ref={smoke1Ref} position={[0, 0.95, 0]}>
          <sphereGeometry args={[0.12, 8, 8]} />
          <meshStandardMaterial color="#E2E8F0" transparent opacity={0.62} roughness={1} />
        </mesh>
        <mesh ref={smoke2Ref} position={[0.04, 1.15, 0.03]}>
          <sphereGeometry args={[0.14, 8, 8]} />
          <meshStandardMaterial color="#CBD5E1" transparent opacity={0.48} roughness={1} />
        </mesh>
        <mesh ref={smoke3Ref} position={[-0.03, 1.35, -0.02]}>
          <sphereGeometry args={[0.16, 8, 8]} />
          <meshStandardMaterial color="#94A3B8" transparent opacity={0.34} roughness={1} />
        </mesh>
      </group>

      {/* Jembatan Merah Kabel (Elevated Cable-Stayed Arch clear above Whoosh train!) */}
      <group position={[1.72, 0.56, 1.58]} rotation={[0, -Math.PI / 4.2, 0]}>
        <mesh position={[0, 0, 0]} castShadow>
          <boxGeometry args={[0.26, 0.06, 1.68]} />
          <meshStandardMaterial color="#64748B" roughness={0.55} />
        </mesh>
        {/* Bridge Abutment Piers grounded outside viaduct */}
        {[-0.78, 0.78].map((az, idx) => (
          <mesh key={idx} position={[0, -0.26, az]} castShadow>
            <boxGeometry args={[0.22, 0.5, 0.14]} />
            <meshStandardMaterial color="#475569" roughness={0.7} />
          </mesh>
        ))}
        {/* Twin Red Towers + Golden Cable Stays */}
        {[-0.36, 0.36].map((pz, idx) => (
          <group key={idx} position={[0, 0.34, pz]}>
            <mesh castShadow>
              <boxGeometry args={[0.28, 0.68, 0.08]} />
              <meshStandardMaterial
                color="#DC2626"
                emissive={isWarmLit ? '#EF4444' : '#000000'}
                emissiveIntensity={isWarmLit ? 0.55 : 0}
                roughness={0.4}
              />
            </mesh>
            <mesh position={[0, -0.14, pz < 0 ? -0.24 : 0.24]} rotation={[pz < 0 ? 0.68 : -0.68, 0, 0]}>
              <cylinderGeometry args={[0.009, 0.009, 0.55, 5]} />
              <meshStandardMaterial color="#FACC15" metalness={0.6} />
            </mesh>
            <mesh position={[0, 0.36, 0]}>
              <sphereGeometry args={[0.055, 8, 8]} />
              <meshStandardMaterial
                color="#FDE047"
                emissive="#FACC15"
                emissiveIntensity={isWarmLit ? 1.2 : 0.3}
              />
            </mesh>
          </group>
        ))}
      </group>

      {/* Modern Jakarta SCBD Skyline (Southeast Island) */}
      <group position={[3.0, 0.1, 2.75]}>
        <mesh position={[0, 0, 0]} receiveShadow>
          <cylinderGeometry args={[0.8, 0.94, 0.16, 14]} />
          <meshStandardMaterial color="#34D399" roughness={0.85} />
        </mesh>
        <mesh position={[-0.24, 0.55, -0.15]} castShadow>
          <boxGeometry args={[0.3, 0.95, 0.3]} />
          <meshStandardMaterial
            color="#38BDF8"
            emissive={isWarmLit ? '#0284C7' : '#000000'}
            emissiveIntensity={isNight ? 0.8 : isWarmLit ? 0.35 : 0}
            metalness={0.5}
            roughness={0.25}
          />
        </mesh>
        {/* Rooftop Spire */}
        <mesh position={[-0.24, 1.15, -0.15]}>
          <cylinderGeometry args={[0.012, 0.02, 0.26, 6]} />
          <meshStandardMaterial color="#E2E8F0" emissive={isNight ? '#EF4444' : '#000000'} emissiveIntensity={0.8} />
        </mesh>
        <mesh position={[0.18, 0.42, 0.15]} castShadow>
          <boxGeometry args={[0.32, 0.7, 0.28]} />
          <meshStandardMaterial
            color="#0EA5E9"
            emissive={isWarmLit ? '#FACC15' : '#000000'}
            emissiveIntensity={isNight ? 0.6 : isWarmLit ? 0.28 : 0}
            metalness={0.45}
            roughness={0.3}
          />
        </mesh>
        <mesh position={[0.24, 0.28, -0.24]} castShadow>
          <boxGeometry args={[0.24, 0.42, 0.24]} />
          <meshStandardMaterial
            color="#F59E0B"
            emissive={isWarmLit ? '#F59E0B' : '#000000'}
            emissiveIntensity={isNight ? 0.65 : 0}
            roughness={0.4}
          />
        </mesh>
      </group>

      {/* Rumah Gadang / Joglo Adat (Southwest Island) */}
      <group position={[-3.0, 0.1, 2.75]}>
        <mesh receiveShadow>
          <cylinderGeometry args={[0.78, 0.92, 0.16, 14]} />
          <meshStandardMaterial color="#4ADE80" roughness={0.85} />
        </mesh>
        <mesh position={[-0.08, 0.22, 0]} castShadow>
          <boxGeometry args={[0.52, 0.28, 0.4]} />
          <meshStandardMaterial color="#92400E" roughness={0.7} />
        </mesh>
        <mesh position={[-0.08, 0.23, 0.205]}>
          <planeGeometry args={[0.3, 0.12]} />
          <meshStandardMaterial
            color="#FEF08A"
            emissive="#FACC15"
            emissiveIntensity={isWarmLit ? 1.1 : 0.25}
          />
        </mesh>
        <mesh position={[-0.08, 0.45, 0]} rotation={[0, Math.PI / 4, 0]} castShadow>
          <coneGeometry args={[0.4, 0.24, 4]} />
          <meshStandardMaterial color="#78350F" roughness={0.65} />
        </mesh>
        <mesh position={[-0.32, 0.5, 0]} rotation={[0, 0, 0.35]} castShadow>
          <coneGeometry args={[0.095, 0.24, 4]} />
          <meshStandardMaterial color="#D97706" roughness={0.5} />
        </mesh>
        <mesh position={[0.16, 0.5, 0]} rotation={[0, 0, -0.35]} castShadow>
          <coneGeometry args={[0.095, 0.24, 4]} />
          <meshStandardMaterial color="#D97706" roughness={0.5} />
        </mesh>
      </group>

      {/* Instanced Palm Trees across all Nusantara islands (2 draw calls total) */}
      <InstancedPalmTrees />

      {/* 3D Dana Umum & Kesempatan Card Decks (West & East Harbor Platforms) */}
      <group position={[-3.75, 0.12, 0]} rotation={[0, Math.PI / 2, 0]}>
        <mesh castShadow receiveShadow>
          <boxGeometry args={[1.24, 0.12, 0.86]} />
          <meshStandardMaterial color="#3B1D0E" roughness={0.55} />
        </mesh>
        <mesh position={[0, 0.085, 0]} castShadow>
          <boxGeometry args={[1.08, 0.055, 0.7]} />
          <meshStandardMaterial color="#0284C7" roughness={0.45} />
        </mesh>
        <mesh position={[0.02, 0.125, -0.01]} rotation={[0, 0.04, 0]} castShadow>
          <boxGeometry args={[1.04, 0.025, 0.66]} />
          <meshStandardMaterial color="#BAE6FD" roughness={0.45} />
        </mesh>
        <mesh position={[0, 0.145, 0]}>
          <boxGeometry args={[0.24, 0.012, 0.24]} />
          <meshStandardMaterial color="#FACC15" metalness={0.65} roughness={0.25} />
        </mesh>
      </group>
      <group position={[3.75, 0.12, 0]} rotation={[0, -Math.PI / 2, 0]}>
        <mesh castShadow receiveShadow>
          <boxGeometry args={[1.24, 0.12, 0.86]} />
          <meshStandardMaterial color="#3B1D0E" roughness={0.55} />
        </mesh>
        <mesh position={[0, 0.085, 0]} castShadow>
          <boxGeometry args={[1.08, 0.055, 0.7]} />
          <meshStandardMaterial color="#EA580C" roughness={0.45} />
        </mesh>
        <mesh position={[-0.02, 0.125, 0.01]} rotation={[0, -0.05, 0]} castShadow>
          <boxGeometry args={[1.04, 0.025, 0.66]} />
          <meshStandardMaterial color="#FDE68A" roughness={0.45} />
        </mesh>
        <mesh position={[0, 0.145, 0]}>
          <sphereGeometry args={[0.1, 10, 8]} />
          <meshStandardMaterial color="#FACC15" metalness={0.65} roughness={0.25} />
        </mesh>
      </group>

      {/* Drifting Stylized Clouds high in the Nusantara Sky */}
      <group ref={cloudsRef} position={[0, 4.6, 0]}>
        <InstancedClouds isNight={isNight} />
      </group>
    </group>
  );
});
