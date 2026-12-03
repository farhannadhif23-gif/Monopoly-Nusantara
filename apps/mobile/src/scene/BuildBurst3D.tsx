import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { TILE_TRANSFORMS } from './boardLayout';
import {
  drainBuildBursts,
  drainCoinBursts,
  drainConfettiBursts,
  triggerBuildBurst,
  triggerCoinBurst,
  triggerConfetti3D,
} from './sceneEffects';

export { triggerBuildBurst, triggerCoinBurst, triggerConfetti3D };

interface Particle {
  active: boolean;
  age: number;
  life: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  vrx: number;
  vry: number;
  scale: number;
}

function createParticlePool(size: number): Particle[] {
  return Array.from({ length: size }, () => ({
    active: false,
    age: 0,
    life: 1,
    x: 0,
    y: -10,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    rx: 0,
    ry: 0,
    rz: 0,
    vrx: 0,
    vry: 0,
    scale: 0,
  }));
}

const MAX_BUILD_PARTICLES = 96;
const MAX_COIN_PARTICLES = 84;
const MAX_CONFETTI_PARTICLES = 120;

const HOUSE_COLORS = ['#FACC15', '#34D399', '#FEF08A', '#10B981'];
const HOTEL_COLORS = ['#FACC15', '#F97316', '#EF4444', '#FEF08A', '#34D399'];
const CONFETTI_COLORS = ['#FACC15', '#34D399', '#F97316', '#38BDF8', '#F43F5E', '#A855F7', '#FEF08A'];

export function BuildBurst3D() {
  const buildRef = useRef<THREE.InstancedMesh>(null);
  const coinRef = useRef<THREE.InstancedMesh>(null);
  const confettiRef = useRef<THREE.InstancedMesh>(null);

  const buildParticlesRef = useRef<Particle[]>([]);
  const coinParticlesRef = useRef<Particle[]>([]);
  const confettiParticlesRef = useRef<Particle[]>([]);

  const dummy = useMemo(() => new THREE.Object3D(), []);
  const tmpColor = useMemo(() => new THREE.Color(), []);

  const buildGeo = useMemo(() => new THREE.OctahedronGeometry(0.065, 0), []);
  const buildMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#FFFFFF',
        emissive: '#F59E0B',
        emissiveIntensity: 0.45,
        roughness: 0.3,
        metalness: 0.55,
      }),
    [],
  );

  // Spinning golden Nusantara coin discs
  const coinGeo = useMemo(() => new THREE.CylinderGeometry(0.075, 0.075, 0.022, 12), []);
  const coinMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#FDE047',
        emissive: '#F59E0B',
        emissiveIntensity: 0.4,
        roughness: 0.2,
        metalness: 0.85,
      }),
    [],
  );

  // Colorful fluttering 3D confetti ribbons
  const confettiGeo = useMemo(() => new THREE.PlaneGeometry(0.14, 0.075), []);
  const confettiMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#FFFFFF',
        emissive: '#FFFFFF',
        emissiveIntensity: 0.25,
        roughness: 0.4,
        side: THREE.DoubleSide,
      }),
    [],
  );

  useEffect(() => {
    buildParticlesRef.current = createParticlePool(MAX_BUILD_PARTICLES);
    coinParticlesRef.current = createParticlePool(MAX_COIN_PARTICLES);
    confettiParticlesRef.current = createParticlePool(MAX_CONFETTI_PARTICLES);

    dummy.position.set(0, -10, 0);
    dummy.scale.setScalar(0.0001);
    dummy.updateMatrix();

    if (buildRef.current) {
      for (let i = 0; i < MAX_BUILD_PARTICLES; i++) {
        buildRef.current.setMatrixAt(i, dummy.matrix);
        buildRef.current.setColorAt(i, tmpColor.set('#FACC15'));
      }
      buildRef.current.instanceMatrix.needsUpdate = true;
      if (buildRef.current.instanceColor) buildRef.current.instanceColor.needsUpdate = true;
    }

    if (coinRef.current) {
      for (let i = 0; i < MAX_COIN_PARTICLES; i++) {
        coinRef.current.setMatrixAt(i, dummy.matrix);
      }
      coinRef.current.instanceMatrix.needsUpdate = true;
    }

    if (confettiRef.current) {
      for (let i = 0; i < MAX_CONFETTI_PARTICLES; i++) {
        confettiRef.current.setMatrixAt(i, dummy.matrix);
        confettiRef.current.setColorAt(i, tmpColor.set(CONFETTI_COLORS[i % CONFETTI_COLORS.length]));
      }
      confettiRef.current.instanceMatrix.needsUpdate = true;
      if (confettiRef.current.instanceColor) confettiRef.current.instanceColor.needsUpdate = true;
    }

    return () => {
      buildGeo.dispose();
      buildMat.dispose();
      coinGeo.dispose();
      coinMat.dispose();
      confettiGeo.dispose();
      confettiMat.dispose();
    };
  }, [dummy, tmpColor, buildGeo, buildMat, coinGeo, coinMat, confettiGeo, confettiMat]);

  useFrame((_s, delta) => {
    const dt = Math.min(delta, 0.05);

    // 1. Build bursts (House / Hotel sparks)
    const buildMesh = buildRef.current;
    if (buildMesh) {
      const particles = buildParticlesRef.current;
      let colorDirty = false;
      const bursts = drainBuildBursts();
      for (const burst of bursts) {
        const tf = TILE_TRANSFORMS[burst.tileIndex];
        if (!tf) continue;

        const count = burst.isHotel ? 36 : 22;
        const palette = burst.isHotel ? HOTEL_COLORS : HOUSE_COLORS;
        let spawned = 0;

        for (let i = 0; i < MAX_BUILD_PARTICLES && spawned < count; i++) {
          const p = particles[i];
          if (p.active) continue;
          const angle = (spawned / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.4;
          const speed = (burst.isHotel ? 1.55 : 1.1) + Math.random() * 1.1;
          p.active = true;
          p.age = 0;
          p.life = (burst.isHotel ? 1.15 : 0.85) + Math.random() * 0.35;
          p.x = tf.x + (Math.random() - 0.5) * 0.35;
          p.y = 0.25 + Math.random() * 0.15;
          p.z = tf.z + (Math.random() - 0.5) * 0.35;
          p.vx = Math.cos(angle) * speed;
          p.vy = (burst.isHotel ? 3.4 : 2.6) + Math.random() * 1.4;
          p.vz = Math.sin(angle) * speed;
          p.rx = Math.random() * Math.PI;
          p.ry = Math.random() * Math.PI;
          p.rz = Math.random() * Math.PI;
          p.vrx = (Math.random() - 0.5) * 10;
          p.vry = (Math.random() - 0.5) * 10;
          p.scale = (burst.isHotel ? 1.25 : 0.95) + Math.random() * 0.45;
          buildMesh.setColorAt(i, tmpColor.set(palette[spawned % palette.length]));
          colorDirty = true;
          spawned++;
        }
      }

      let matrixDirty = false;
      for (let i = 0; i < MAX_BUILD_PARTICLES; i++) {
        const p = particles[i];
        if (!p.active) continue;
        p.age += dt;
        if (p.age >= p.life) {
          p.active = false;
          dummy.position.set(0, -10, 0);
          dummy.scale.setScalar(0.0001);
          dummy.updateMatrix();
          buildMesh.setMatrixAt(i, dummy.matrix);
          matrixDirty = true;
          continue;
        }
        p.vy -= 7.2 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        if (p.y < 0.12) {
          p.y = 0.12;
          p.vy *= -0.35;
          p.vx *= 0.72;
          p.vz *= 0.72;
        }
        p.rx += p.vrx * dt;
        p.ry += p.vry * dt;
        const t = p.age / p.life;
        const sc = p.scale * (1 - t * t);
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(p.rx, p.ry, p.rz);
        dummy.scale.setScalar(Math.max(0.001, sc));
        dummy.updateMatrix();
        buildMesh.setMatrixAt(i, dummy.matrix);
        matrixDirty = true;
      }
      if (matrixDirty) buildMesh.instanceMatrix.needsUpdate = true;
      if (colorDirty && buildMesh.instanceColor) buildMesh.instanceColor.needsUpdate = true;
    }

    // 2. Gold Coin Fountain bursts (cash gain / rent received / THR)
    const coinMesh = coinRef.current;
    if (coinMesh) {
      const coins = coinParticlesRef.current;
      const bursts = drainCoinBursts();
      for (const burst of bursts) {
        const tf = TILE_TRANSFORMS[burst.tileIndex];
        const cx = tf ? tf.x : 0;
        const cz = tf ? tf.z : 0;
        let spawned = 0;
        for (let i = 0; i < MAX_COIN_PARTICLES && spawned < burst.count; i++) {
          const p = coins[i];
          if (p.active) continue;
          const angle = (spawned / burst.count) * Math.PI * 2 + (Math.random() - 0.5) * 0.5;
          const speed = 0.75 + Math.random() * 1.15;
          p.active = true;
          p.age = 0;
          p.life = 0.95 + Math.random() * 0.45;
          p.x = cx + (Math.random() - 0.5) * 0.3;
          p.y = 0.35 + Math.random() * 0.15;
          p.z = cz + (Math.random() - 0.5) * 0.3;
          p.vx = Math.cos(angle) * speed;
          p.vy = 2.9 + Math.random() * 1.6;
          p.vz = Math.sin(angle) * speed;
          p.rx = Math.PI / 2;
          p.ry = Math.random() * Math.PI * 2;
          p.rz = Math.random() * Math.PI;
          p.vrx = 12 + Math.random() * 8;
          p.vry = 9 + Math.random() * 6;
          p.scale = 0.9 + Math.random() * 0.4;
          spawned++;
        }
      }

      let matrixDirty = false;
      for (let i = 0; i < MAX_COIN_PARTICLES; i++) {
        const p = coins[i];
        if (!p.active) continue;
        p.age += dt;
        if (p.age >= p.life) {
          p.active = false;
          dummy.position.set(0, -10, 0);
          dummy.scale.setScalar(0.0001);
          dummy.updateMatrix();
          coinMesh.setMatrixAt(i, dummy.matrix);
          matrixDirty = true;
          continue;
        }
        p.vy -= 8.4 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        if (p.y < 0.13) {
          p.y = 0.13;
          p.vy *= -0.45;
          p.vx *= 0.78;
          p.vz *= 0.78;
        }
        p.rx += p.vrx * dt;
        p.ry += p.vry * dt;
        const t = p.age / p.life;
        const sc = p.scale * (t > 0.75 ? (1 - t) / 0.25 : 1);
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(p.rx, p.ry, p.rz);
        dummy.scale.setScalar(Math.max(0.001, sc));
        dummy.updateMatrix();
        coinMesh.setMatrixAt(i, dummy.matrix);
        matrixDirty = true;
      }
      if (matrixDirty) coinMesh.instanceMatrix.needsUpdate = true;
    }

    // 3. 3D Celebration Confetti (Monopoly formed / Victory)
    const confettiMesh = confettiRef.current;
    if (confettiMesh) {
      const ribbons = confettiParticlesRef.current;
      let colorDirty = false;
      const bursts = drainConfettiBursts();
      for (const burst of bursts) {
        const count = burst.intensity === 'victory' ? 90 : 48;
        const spread = burst.intensity === 'victory' ? 5.2 : 3.2;
        let spawned = 0;
        for (let i = 0; i < MAX_CONFETTI_PARTICLES && spawned < count; i++) {
          const p = ribbons[i];
          if (p.active) continue;
          const angle = Math.random() * Math.PI * 2;
          const speed = 1.2 + Math.random() * spread;
          p.active = true;
          p.age = 0;
          p.life = (burst.intensity === 'victory' ? 2.8 : 2.0) + Math.random() * 0.9;
          p.x = burst.x + (Math.random() - 0.5) * 1.4;
          p.y = 1.2 + Math.random() * 1.2;
          p.z = burst.z + (Math.random() - 0.5) * 1.4;
          p.vx = Math.cos(angle) * speed;
          p.vy = (burst.intensity === 'victory' ? 4.4 : 3.5) + Math.random() * 2.2;
          p.vz = Math.sin(angle) * speed;
          p.rx = Math.random() * Math.PI * 2;
          p.ry = Math.random() * Math.PI * 2;
          p.rz = Math.random() * Math.PI * 2;
          p.vrx = (Math.random() - 0.5) * 12;
          p.vry = (Math.random() - 0.5) * 12;
          p.scale = 0.9 + Math.random() * 0.65;
          confettiMesh.setColorAt(i, tmpColor.set(CONFETTI_COLORS[spawned % CONFETTI_COLORS.length]));
          colorDirty = true;
          spawned++;
        }
      }

      let matrixDirty = false;
      for (let i = 0; i < MAX_CONFETTI_PARTICLES; i++) {
        const p = ribbons[i];
        if (!p.active) continue;
        p.age += dt;
        if (p.age >= p.life) {
          p.active = false;
          dummy.position.set(0, -10, 0);
          dummy.scale.setScalar(0.0001);
          dummy.updateMatrix();
          confettiMesh.setMatrixAt(i, dummy.matrix);
          matrixDirty = true;
          continue;
        }
        // Soft fluttering gravity with air drag
        p.vy = Math.max(-1.6, p.vy - 4.2 * dt);
        p.vx *= 1 - Math.min(0.9, dt * 1.4);
        p.vz *= 1 - Math.min(0.9, dt * 1.4);
        p.x += (p.vx + Math.sin(p.age * 7 + i) * 0.45) * dt;
        p.y += p.vy * dt;
        p.z += (p.vz + Math.cos(p.age * 6 + i) * 0.45) * dt;
        if (p.y < 0.14) {
          p.y = 0.14;
          p.vy = 0;
          p.vx *= 0.6;
          p.vz *= 0.6;
        }
        p.rx += p.vrx * dt;
        p.ry += p.vry * dt;
        const t = p.age / p.life;
        const sc = p.scale * (t > 0.8 ? (1 - t) / 0.2 : 1);
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(p.rx, p.ry, p.rz);
        dummy.scale.setScalar(Math.max(0.001, sc));
        dummy.updateMatrix();
        confettiMesh.setMatrixAt(i, dummy.matrix);
        matrixDirty = true;
      }
      if (matrixDirty) confettiMesh.instanceMatrix.needsUpdate = true;
      if (colorDirty && confettiMesh.instanceColor) confettiMesh.instanceColor.needsUpdate = true;
    }
  });

  return (
    <group>
      <instancedMesh ref={buildRef} args={[buildGeo, buildMat, MAX_BUILD_PARTICLES]} frustumCulled={false} />
      <instancedMesh ref={coinRef} args={[coinGeo, coinMat, MAX_COIN_PARTICLES]} frustumCulled={false} />
      <instancedMesh ref={confettiRef} args={[confettiGeo, confettiMat, MAX_CONFETTI_PARTICLES]} frustumCulled={false} />
    </group>
  );
}
