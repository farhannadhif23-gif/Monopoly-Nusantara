import { memo, useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { TimeOfDay } from '../store/gameStore';

// ============================================================================
// Shared 3-TimeOfDay Horizon & Sky Palette (100% synced between Sky, Fog, Ocean)
// ============================================================================
export const SKY_PALETTE: Record<
  TimeOfDay,
  {
    zenith: string;
    midSky: string;
    horizon: string;
    sunDir: [number, number, number];
    sunColor: string;
    sunHalo: string;
    oceanShallow: string;
    oceanDeep: string;
    specularColor: string;
    silhouetteColor: string;
  }
> = {
  day: {
    zenith: '#0284C7',
    midSky: '#38BDF8',
    horizon: '#93C5FD',
    sunDir: [0.48, 0.42, -0.76],
    sunColor: '#FFFBEB',
    sunHalo: '#FEF08A',
    oceanShallow: '#06B6D4',
    oceanDeep: '#0369A1',
    specularColor: '#FEF9C3',
    silhouetteColor: '#60A5FA',
  },
  sunset: {
    zenith: '#131B2E',
    midSky: '#B43E1A',
    horizon: '#FDBA74',
    sunDir: [-0.56, 0.2, -0.8],
    sunColor: '#FEF08A',
    sunHalo: '#FB923C',
    oceanShallow: '#0E7490',
    oceanDeep: '#1E3A5F',
    specularColor: '#FDBA74',
    silhouetteColor: '#7C2D12',
  },
  night: {
    zenith: '#030916',
    midSky: '#081A33',
    horizon: '#0F2744',
    sunDir: [0.44, 0.46, -0.77],
    sunColor: '#F8FAFC',
    sunHalo: '#7DD3FC',
    oceanShallow: '#0E4F6E',
    oceanDeep: '#041426',
    specularColor: '#BAE6FD',
    silhouetteColor: '#0A1E36',
  },
};

// ============================================================================
// 1. NusantaraSkyDome — 3-Layer Gradient Sky + Soft Sun/Moon Halo (1 Draw Call)
// ============================================================================
const SKY_VERT = /* glsl */ `
  varying vec3 vWorldDir;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldDir = normalize(position);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const SKY_FRAG = /* glsl */ `
  uniform vec3 uZenith;
  uniform vec3 uMidSky;
  uniform vec3 uHorizon;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uSunHalo;
  uniform float uIsSunset;

  varying vec3 vWorldDir;

  void main() {
    vec3 dir = normalize(vWorldDir);
    float h = clamp(dir.y, 0.0, 1.0);

    // Smooth 3-zone vertical gradient: Horizon -> MidSky -> Zenith
    vec3 col = mix(uHorizon, uMidSky, smoothstep(0.0, 0.32, h));
    col = mix(col, uZenith, smoothstep(0.24, 0.85, h));

    // Soft atmospheric horizon mist glow
    float horizonGlow = pow(1.0 - h, 5.0);
    col = mix(col, uHorizon, horizonGlow * 0.55);

    // Directional Sun / Moon disc & atmospheric scattering halo
    float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
    float halo = pow(sunDot, mix(14.0, 6.0, uIsSunset)) * mix(0.35, 0.65, uIsSunset);
    float disc = smoothstep(0.9965, 0.9992, sunDot);
    col += uSunHalo * halo + uSunColor * disc * 0.95;

    gl_FragColor = vec4(col, 1.0);
  }
`;

export const NusantaraSkyDome = memo(function NusantaraSkyDome({ timeOfDay }: { timeOfDay: TimeOfDay }) {
  const pal = SKY_PALETTE[timeOfDay];

  const material = useMemo(() => {
    return new THREE.ShaderMaterial({
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uZenith: { value: new THREE.Color(pal.zenith) },
        uMidSky: { value: new THREE.Color(pal.midSky) },
        uHorizon: { value: new THREE.Color(pal.horizon) },
        uSunDir: { value: new THREE.Vector3(...pal.sunDir).normalize() },
        uSunColor: { value: new THREE.Color(pal.sunColor) },
        uSunHalo: { value: new THREE.Color(pal.sunHalo) },
        uIsSunset: { value: timeOfDay === 'sunset' ? 1.0 : 0.0 },
      },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    material.uniforms.uZenith.value.set(pal.zenith);
    material.uniforms.uMidSky.value.set(pal.midSky);
    material.uniforms.uHorizon.value.set(pal.horizon);
    material.uniforms.uSunDir.value.set(...pal.sunDir).normalize();
    material.uniforms.uSunColor.value.set(pal.sunColor);
    material.uniforms.uSunHalo.value.set(pal.sunHalo);
    material.uniforms.uIsSunset.value = timeOfDay === 'sunset' ? 1.0 : 0.0;
  }, [material, pal, timeOfDay]);

  useEffect(() => {
    return () => {
      material.dispose();
    };
  }, [material]);

  return (
    <mesh name="NusantaraSkyDome" material={material} frustumCulled={false}>
      <sphereGeometry args={[150, 32, 20]} />
    </mesh>
  );
});

// ============================================================================
// 2. NusantaraOcean — Circular Custom GLSL Water Shader (1 Draw Call, Zero Corners!)
// ============================================================================
const WATER_VERT = /* glsl */ `
  varying vec3 vWorldPos;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const WATER_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uIsEco;
  uniform vec3 uShallow;
  uniform vec3 uDeep;
  uniform vec3 uHorizon;
  uniform vec3 uSunDir;
  uniform vec3 uSpecColor;
  uniform float uFogNear;
  uniform float uFogFar;

  varying vec3 vWorldPos;

  // Lightweight dual-wave interference ripple (zero texture fetches)
  float waveHeight(vec2 p, float t) {
    float w1 = sin(p.x * 0.52 + t * 0.85) * cos(p.y * 0.44 - t * 0.62);
    float w2 = sin((p.x * 0.35 - p.y * 0.48) * 1.65 - t * 1.12);
    float w3 = cos((p.x * 0.72 + p.y * 0.68) * 1.25 + t * 0.75) * 0.5;
    return (w1 + w2 * 0.6 + w3 * 0.4) * 0.5;
  }

  void main() {
    vec2 p = vWorldPos.xz;
    float dist = length(p);
    float t = uIsEco > 0.5 ? 0.0 : uTime;

    // Shallow turquoise near board & islands -> deep ocean blue farther out
    float depthFactor = smoothstep(7.5, 28.0, dist);
    vec3 waterCol = mix(uShallow, uDeep, depthFactor);

    // Subtle animated wave crests & shading
    float h = waveHeight(p, t);
    float eps = 0.22;
    float hx = waveHeight(p + vec2(eps, 0.0), t);
    float hz = waveHeight(p + vec2(0.0, eps), t);
    vec3 normal = normalize(vec3((h - hx) * 0.42, 1.0, (h - hz) * 0.42));

    // Gentle wave foam highlight on shallow ripples
    float crest = smoothstep(0.55, 0.98, h) * (1.0 - depthFactor * 0.65);
    waterCol = mix(waterCol, uShallow * 1.25 + vec3(0.12), crest * 0.22);

    // Fresnel sky reflection + Sun/Moon specular glitter path
    vec3 viewDir = normalize(cameraPosition - vWorldPos);
    float fresnel = pow(1.0 - max(dot(viewDir, normal), 0.0), 3.2);
    waterCol = mix(waterCol, uHorizon, fresnel * 0.38);

    if (uIsEco < 0.5) {
      vec3 sunD = normalize(uSunDir);
      vec3 halfVec = normalize(sunD + viewDir);
      float spec = pow(max(dot(normal, halfVec), 0.0), 72.0);
      float broadGlint = pow(max(dot(normal, halfVec), 0.0), 14.0) * 0.14;
      waterCol += uSpecColor * (spec * 0.85 + broadGlint);
    }

    // Seamless circular horizon fog blend (mathematically eliminates hard ocean edges)
    float fogFactor = smoothstep(uFogNear, uFogFar, dist);
    vec3 finalCol = mix(waterCol, uHorizon, fogFactor);

    gl_FragColor = vec4(finalCol, 1.0);
  }
`;

export const NusantaraOcean = memo(function NusantaraOcean({
  timeOfDay,
  isEco = false,
}: {
  timeOfDay: TimeOfDay;
  isEco?: boolean;
}) {
  const pal = SKY_PALETTE[timeOfDay];

  const material = useMemo(() => {
    return new THREE.ShaderMaterial({
      vertexShader: WATER_VERT,
      fragmentShader: WATER_FRAG,
      fog: false,
      uniforms: {
        uTime: { value: 0 },
        uIsEco: { value: isEco ? 1.0 : 0.0 },
        uShallow: { value: new THREE.Color(pal.oceanShallow) },
        uDeep: { value: new THREE.Color(pal.oceanDeep) },
        uHorizon: { value: new THREE.Color(pal.horizon) },
        uSunDir: { value: new THREE.Vector3(...pal.sunDir).normalize() },
        uSpecColor: { value: new THREE.Color(pal.specularColor) },
        uFogNear: { value: 28.0 },
        uFogFar: { value: 76.0 },
      },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    material.uniforms.uIsEco.value = isEco ? 1.0 : 0.0;
    material.uniforms.uShallow.value.set(pal.oceanShallow);
    material.uniforms.uDeep.value.set(pal.oceanDeep);
    material.uniforms.uHorizon.value.set(pal.horizon);
    material.uniforms.uSunDir.value.set(...pal.sunDir).normalize();
    material.uniforms.uSpecColor.value.set(pal.specularColor);
  }, [material, pal, isEco]);

  useEffect(() => {
    return () => {
      material.dispose();
    };
  }, [material]);

  useFrame(({ clock }) => {
    if (!isEco) {
      material.uniforms.uTime.value = clock.getElapsedTime();
    }
  });

  return (
    <mesh position={[0, -0.4, 0]} rotation={[-Math.PI / 2, 0, 0]} material={material} receiveShadow>
      <circleGeometry args={[112, 64]} />
    </mesh>
  );
});

// ============================================================================
// 3. DistantArchipelagoRing — Misty Horizon Mountain Silhouettes (1 Draw Call)
// ============================================================================
export const DistantArchipelagoRing = memo(function DistantArchipelagoRing({
  timeOfDay,
}: {
  timeOfDay: TimeOfDay;
}) {
  const pal = SKY_PALETTE[timeOfDay];

  const geometry = useMemo(() => {
    const segs = 96;
    const radius = 48;
    const positions: number[] = [];
    const indices: number[] = [];

    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const cos = Math.cos(a);
      const sin = Math.sin(a);
      // Organic Nusantara mountain silhouette profile with sea-level gaps between distant islands
      const ridge =
        Math.max(0, Math.sin(a * 5 + 0.6)) * 2.6 +
        Math.max(0, Math.cos(a * 9 - 1.1)) * 1.75 +
        Math.max(0, Math.sin(a * 17 + 0.2)) * 0.85;
      const mask = Math.sin(a * 3.0 + 0.4) > -0.35 ? 1.0 : 0.15;
      const h = Math.max(0.0, ridge * mask - 0.55);

      // Bottom vertex below waterline, top vertex at ridge peak
      positions.push(cos * radius, -0.65, sin * radius);
      positions.push(cos * radius, -0.42 + h, sin * radius);
    }

    for (let i = 0; i < segs; i++) {
      const b0 = i * 2;
      const t0 = b0 + 1;
      const b1 = (i + 1) * 2;
      const t1 = b1 + 1;
      // Inward-facing triangles toward center of board
      indices.push(b0, t0, t1, b0, t1, b1);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }, []);

  useEffect(() => {
    return () => {
      geometry.dispose();
    };
  }, [geometry]);

  const matRef = useRef<THREE.MeshBasicMaterial>(null);

  return (
    <mesh geometry={geometry} frustumCulled={false}>
      <meshBasicMaterial
        ref={matRef}
        color={pal.silhouetteColor}
        transparent
        opacity={timeOfDay === 'night' ? 0.55 : 0.42}
        side={THREE.DoubleSide}
        depthWrite={false}
        fog
      />
    </mesh>
  );
});
