import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { TILE_TRANSFORMS } from './boardLayout';
import { drainBuildBursts, triggerBuildBurst } from './sceneEffects';

export { triggerBuildBurst };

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

const MAX_PARTICLES = 96;
const HOUSE_COLORS = ['#FACC15', '#34D399', '#FEF08A', '#10B981'];
const HOTEL_COLORS = ['#FACC15', '#F97316', '#EF4444', '#FEF08A', '#34D399'];

export function BuildBurst3D() {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const particlesRef = useRef<Particle[]>([]);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const tmpColor = useMemo(() => new THREE.Color(), []);

  const geometry = useMemo(() => new THREE.OctahedronGeometry(0.065, 0), []);
  const material = useMemo(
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

  useEffect(() => {
    particlesRef.current = Array.from({ length: MAX_PARTICLES }, () => ({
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

    if (meshRef.current) {
      dummy.position.set(0, -10, 0);
      dummy.scale.setScalar(0.0001);
      dummy.updateMatrix();
      for (let i = 0; i < MAX_PARTICLES; i++) {
        meshRef.current.setMatrixAt(i, dummy.matrix);
        meshRef.current.setColorAt(i, tmpColor.set('#FACC15'));
      }
      meshRef.current.instanceMatrix.needsUpdate = true;
      if (meshRef.current.instanceColor) meshRef.current.instanceColor.needsUpdate = true;
    }

    return () => {
      geometry.dispose();
      material.dispose();
    };
  }, [dummy, geometry, material, tmpColor]);

  useFrame((_s, delta) => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const particles = particlesRef.current;
    const dt = Math.min(delta, 0.05);

    let colorDirty = false;
    const bursts = drainBuildBursts();
    for (const burst of bursts) {
      const tf = TILE_TRANSFORMS[burst.tileIndex];
      if (!tf) continue;

      const count = burst.isHotel ? 36 : 22;
      const palette = burst.isHotel ? HOTEL_COLORS : HOUSE_COLORS;
      let spawned = 0;

      for (let i = 0; i < MAX_PARTICLES && spawned < count; i++) {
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
        mesh.setColorAt(i, tmpColor.set(palette[spawned % palette.length]));
        colorDirty = true;
        spawned++;
      }
    }

    let matrixDirty = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = particles[i];
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        dummy.position.set(0, -10, 0);
        dummy.scale.setScalar(0.0001);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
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
      mesh.setMatrixAt(i, dummy.matrix);
      matrixDirty = true;
    }

    if (matrixDirty) mesh.instanceMatrix.needsUpdate = true;
    if (colorDirty && mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  });

  return <instancedMesh ref={meshRef} args={[geometry, material, MAX_PARTICLES]} frustumCulled={false} />;
}
