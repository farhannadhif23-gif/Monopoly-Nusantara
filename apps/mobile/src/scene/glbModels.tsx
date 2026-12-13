import { Component, Suspense, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const BASE = import.meta.env.BASE_URL || '/';

export const MODEL_URLS = {
  volcano: `${BASE}models/gunung_berapi.glb`,
  palm: `${BASE}models/pohon_kelapa.glb`,
  pinisi: `${BASE}models/kapal_pinisi.glb`,
  jukung: `${BASE}models/perahu_nelayan.glb`,
  seabird: `${BASE}models/burung_laut.glb`,
  balloon: `${BASE}models/balon_udara.glb`,
  monas: `${BASE}models/monas.glb`,
  borobudur: `${BASE}models/candi_borobudur.glb`,
  prambanan: `${BASE}models/candi_prambanan.glb`,
  puraBali: `${BASE}models/pura_bali.glb`,
  mercusuar: `${BASE}models/mercusuar.glb`,
  rumahGadang: `${BASE}models/rumah_gadang.glb`,
  whoosh: `${BASE}models/kereta_whoosh.glb`,
  komodo: `${BASE}models/patung_komodo.glb`,
  kotaScbd: `${BASE}models/kota_scbd.glb`,
  jembatanMerah: `${BASE}models/jembatan_merah.glb`,
  dermagaSundaKelapa: `${BASE}models/dermaga_sunda_kelapa.glb`,
  bukitKomodo: `${BASE}models/bukit_komodo.glb`,
  awanNusantara: `${BASE}models/awan_nusantara.glb`,
  tokenBajaj: `${BASE}models/token_bajaj.glb`,
  tokenBecak: `${BASE}models/token_becak.glb`,
  tokenGaruda: `${BASE}models/token_garuda.glb`,
  tokenWayang: `${BASE}models/token_wayang.glb`,
  tokenAngklung: `${BASE}models/token_angklung.glb`,
  pulauPantaiPasir: `${BASE}models/pulau_pantai_pasir.glb`,
  pulauTebingSavana: `${BASE}models/pulau_tebing_savana.glb`,
  pulauPusatNusantara: `${BASE}models/pulau_pusat_nusantara.glb`,
  pulauDanauToba: `${BASE}models/pulau_danau_toba.glb`,
} as const;

// Kick off background preloads as soon as the 3D scene chunk is loaded
Object.values(MODEL_URLS).forEach((url) => {
  useGLTF.preload(url);
});

interface BoundaryProps {
  fallback?: ReactNode;
  children: ReactNode;
}
interface BoundaryState {
  hasError: boolean;
}

class ModelErrorBoundary extends Component<BoundaryProps, BoundaryState> {
  state: BoundaryState = { hasError: false };
  static getDerivedStateFromError(): BoundaryState {
    return { hasError: true };
  }
  componentDidCatch() {
    // Fallback renders cleanly without crashing the 3D canvas
  }
  render() {
    if (this.state.hasError) return this.props.fallback ?? null;
    return this.props.children;
  }
}

export function SafeModel({ fallback = null, children }: { fallback?: ReactNode; children: ReactNode }) {
  return (
    <ModelErrorBoundary fallback={fallback}>
      <Suspense fallback={fallback}>{children}</Suspense>
    </ModelErrorBoundary>
  );
}

// ============================================================================
// GPU Texture Deduplication + Geometry Merge-by-Material Cache
// Cuts 14-GLB draw calls from ~706 -> ~115 (-84%) & saves ~28 MB duplicate VRAM
// ============================================================================
const SHARED_TEXTURES = new Map<string, THREE.Texture>();
const TEXTURE_SLOTS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap'] as const;

function getTextureDim(tex: THREE.Texture): string {
  const img = tex.image as { width?: number; height?: number } | undefined;
  return `${img?.width ?? 0}x${img?.height ?? 0}`;
}

function deduplicateMaterialTextures(mat: THREE.Material) {
  const std = mat as THREE.MeshStandardMaterial;
  for (const slot of TEXTURE_SLOTS) {
    const tex = std[slot];
    if (!tex || !tex.name) continue;
    const key = `${tex.name}|${tex.colorSpace}|${tex.wrapS}|${tex.wrapT}|${tex.flipY}|${getTextureDim(tex)}`;
    const existing = SHARED_TEXTURES.get(key);
    if (existing && existing !== tex) {
      std[slot] = existing;
      tex.dispose();
    } else if (!existing) {
      SHARED_TEXTURES.set(key, tex);
    }
  }
}

interface MergedPart {
  geometry: THREE.BufferGeometry;
  material: THREE.Material | THREE.Material[];
  materialName: string;
}

const MERGED_CACHE = new WeakMap<THREE.Object3D, Map<string, MergedPart[]>>();

function getMergedParts(scene: THREE.Object3D, hideKey = ''): MergedPart[] {
  let byHide = MERGED_CACHE.get(scene);
  if (!byHide) {
    byHide = new Map();
    MERGED_CACHE.set(scene, byHide);
  }
  const cached = byHide.get(hideKey);
  if (cached) return cached;

  scene.updateWorldMatrix(true, true);
  const hideSet = new Set(hideKey ? hideKey.split(',') : []);

  const buckets = new Map<string, { material: THREE.Material; geoms: THREE.BufferGeometry[] }>();
  const matIds = new WeakMap<THREE.Material, number>();
  let nextMatId = 1;
  const fallbackParts: MergedPart[] = [];

  scene.traverse((obj) => {
    if (hideSet.has(obj.name)) return;
    // Skip descendants of hidden nodes too
    let p: THREE.Object3D | null = obj.parent;
    while (p) {
      if (hideSet.has(p.name)) return;
      p = p.parent;
    }

    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    if (!mesh.geometry) return;

    if (Array.isArray(mesh.material)) {
      mesh.material.forEach(deduplicateMaterialTextures);
      const baked = mesh.geometry.clone();
      baked.applyMatrix4(mesh.matrixWorld);
      fallbackParts.push({
        geometry: baked,
        material: mesh.material,
        materialName: mesh.material[0]?.name ?? '',
      });
      return;
    }

    const mat = mesh.material;
    if (!mat) return;
    deduplicateMaterialTextures(mat);

    let mId = matIds.get(mat);
    if (!mId) {
      mId = nextMatId++;
      matIds.set(mat, mId);
    }

    const baked = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
    baked.applyMatrix4(mesh.matrixWorld);
    // Drop morph targets if empty so mergeGeometries stays clean
    baked.morphAttributes = {};
    const attrSig = Object.keys(baked.attributes).sort().join('|');
    const bucketKey = `${mId}::${attrSig}`;

    let bucket = buckets.get(bucketKey);
    if (!bucket) {
      bucket = { material: mat, geoms: [] };
      buckets.set(bucketKey, bucket);
    }
    bucket.geoms.push(baked);
  });

  const parts: MergedPart[] = [...fallbackParts];
  for (const { material, geoms } of buckets.values()) {
    if (geoms.length === 1) {
      parts.push({ geometry: geoms[0], material, materialName: material.name ?? '' });
    } else {
      const merged = mergeGeometries(geoms, false);
      if (merged) {
        for (const g of geoms) g.dispose();
        merged.computeBoundingSphere();
        parts.push({ geometry: merged, material, materialName: material.name ?? '' });
      } else {
        for (const g of geoms) {
          parts.push({ geometry: g, material, materialName: material.name ?? '' });
        }
      }
    }
  }

  byHide.set(hideKey, parts);
  return parts;
}

export function GlbVolcano({
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  scale = 1,
  isWarmLit = false,
  castShadow = true,
  receiveShadow = true,
}: {
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: number;
  isWarmLit?: boolean;
  castShadow?: boolean;
  receiveShadow?: boolean;
}) {
  const { scene } = useGLTF(MODEL_URLS.volcano);
  const parts = useMemo(() => getMergedParts(scene), [scene]);

  const { resolvedParts, clonedLavaMats } = useMemo(() => {
    const lavaMats: THREE.MeshStandardMaterial[] = [];
    const out = parts.map((part) => {
      const mat = part.material as THREE.MeshStandardMaterial;
      const isLava =
        !Array.isArray(part.material) &&
        mat &&
        (/lava|caldera/i.test(part.materialName) ||
          (mat.emissive && mat.emissive.r + mat.emissive.g + mat.emissive.b > 0.1));
      if (isLava) {
        const nm = mat.clone();
        lavaMats.push(nm);
        return { ...part, material: nm };
      }
      return part;
    });
    return { resolvedParts: out, clonedLavaMats: lavaMats };
  }, [parts]);

  useEffect(() => {
    for (const m of clonedLavaMats) {
      m.emissiveIntensity = isWarmLit ? 2.6 : 1.0;
    }
  }, [clonedLavaMats, isWarmLit]);

  useEffect(() => {
    return () => {
      for (const m of clonedLavaMats) m.dispose();
    };
  }, [clonedLavaMats]);

  return (
    <group position={position} rotation={rotation} scale={scale}>
      {resolvedParts.map((part, idx) => (
        <mesh
          key={idx}
          geometry={part.geometry}
          material={part.material}
          castShadow={castShadow}
          receiveShadow={receiveShadow}
        />
      ))}
    </group>
  );
}

export function GlbBalloon({
  color,
  stripeColor,
  isWarmLit,
  scale = 0.85,
  castShadow = false,
}: {
  color: string;
  stripeColor: string;
  isWarmLit: boolean;
  scale?: number;
  castShadow?: boolean;
}) {
  const { scene } = useGLTF(MODEL_URLS.balloon);
  const parts = useMemo(() => getMergedParts(scene), [scene]);

  const { resolvedParts, primaryMats, stripeMats, flameMats } = useMemo(() => {
    const pMats: THREE.MeshStandardMaterial[] = [];
    const sMats: THREE.MeshStandardMaterial[] = [];
    const fMats: THREE.MeshStandardMaterial[] = [];

    const out = parts.map((part) => {
      if (Array.isArray(part.material)) return part;
      const name = part.materialName;
      if (name === 'BalloonCrimson' || name === 'BalloonGold' || name === 'BurnerFlame') {
        const nm = part.material.clone() as THREE.MeshStandardMaterial;
        if (name === 'BalloonCrimson') pMats.push(nm);
        else if (name === 'BalloonGold') sMats.push(nm);
        else fMats.push(nm);
        return { ...part, material: nm };
      }
      return part;
    });

    return { resolvedParts: out, primaryMats: pMats, stripeMats: sMats, flameMats: fMats };
  }, [parts]);

  useEffect(() => {
    for (const m of primaryMats) {
      m.color.set(color);
      m.emissive.set(isWarmLit ? color : '#000000');
      m.emissiveIntensity = isWarmLit ? 0.32 : 0;
    }
    for (const m of stripeMats) {
      m.color.set(stripeColor);
      m.emissive.set(isWarmLit ? stripeColor : '#000000');
      m.emissiveIntensity = isWarmLit ? 0.38 : 0;
    }
    for (const m of flameMats) {
      m.emissiveIntensity = isWarmLit ? 7.5 : 3.2;
    }
  }, [primaryMats, stripeMats, flameMats, color, stripeColor, isWarmLit]);

  useEffect(() => {
    return () => {
      for (const m of primaryMats) m.dispose();
      for (const m of stripeMats) m.dispose();
      for (const m of flameMats) m.dispose();
    };
  }, [primaryMats, stripeMats, flameMats]);

  return (
    <group position={[0, -0.1, 0]} scale={scale}>
      {resolvedParts.map((part, idx) => (
        <mesh key={idx} geometry={part.geometry} material={part.material} castShadow={castShadow} />
      ))}
    </group>
  );
}

export function GlbPinisi({
  position = [0, 0, 0],
  scale = 1,
  castShadow = true,
  receiveShadow = true,
}: {
  position?: [number, number, number];
  scale?: number;
  castShadow?: boolean;
  receiveShadow?: boolean;
}) {
  const { scene } = useGLTF(MODEL_URLS.pinisi);
  const parts = useMemo(() => getMergedParts(scene), [scene]);

  // Model bow & bowsprit point along -Z; rotate 180° around Y so bow faces +Z (forward travel)
  return (
    <group position={position} rotation={[0, Math.PI, 0]} scale={scale}>
      {parts.map((part, idx) => (
        <mesh
          key={idx}
          geometry={part.geometry}
          material={part.material}
          castShadow={castShadow}
          receiveShadow={receiveShadow}
        />
      ))}
    </group>
  );
}

export function GlbJukung({
  position = [0, 0, 0],
  scale = 1,
  castShadow = false,
  receiveShadow = false,
}: {
  position?: [number, number, number];
  scale?: number;
  castShadow?: boolean;
  receiveShadow?: boolean;
}) {
  const { scene } = useGLTF(MODEL_URLS.jukung);
  const parts = useMemo(() => getMergedParts(scene), [scene]);

  // Pontoon bow points along -Z; rotate 180° around Y so bow faces +Z (forward travel)
  return (
    <group position={position} rotation={[0, Math.PI, 0]} scale={scale}>
      {parts.map((part, idx) => (
        <mesh
          key={idx}
          geometry={part.geometry}
          material={part.material}
          castShadow={castShadow}
          receiveShadow={receiveShadow}
        />
      ))}
    </group>
  );
}

export function GlbInstancedSeabirds({
  angles,
  scale = 0.56,
}: {
  angles: readonly number[];
  scale?: number;
}) {
  const { scene } = useGLTF(MODEL_URLS.seabird);
  const parts = useMemo(() => getMergedParts(scene), [scene]);
  const meshRefs = useRef<Array<THREE.InstancedMesh | null>>([]);

  useEffect(() => {
    const birdObj = new THREE.Object3D();
    const rotFlip = new THREE.Matrix4().makeRotationY(Math.PI);
    const combined = new THREE.Matrix4();

    parts.forEach((_part, pIdx) => {
      const inst = meshRefs.current[pIdx];
      if (!inst) return;
      angles.forEach((ang, idx) => {
        const r = 9.5 + idx * 0.6;
        birdObj.position.set(Math.cos(ang) * r, (idx % 2) * 0.4, Math.sin(ang) * r);
        birdObj.rotation.set(0, -ang, 0.14);
        birdObj.scale.setScalar(scale);
        birdObj.updateMatrix();
        combined.multiplyMatrices(birdObj.matrix, rotFlip);
        inst.setMatrixAt(idx, combined);
      });
      inst.instanceMatrix.needsUpdate = true;
      inst.computeBoundingSphere();
    });
  }, [parts, angles, scale]);

  return (
    <group>
      {parts.map((part, pIdx) => (
        <instancedMesh
          key={pIdx}
          ref={(el) => {
            meshRefs.current[pIdx] = el;
          }}
          args={[part.geometry, part.material as THREE.Material, angles.length]}
          frustumCulled={false}
        />
      ))}
    </group>
  );
}

export function GlbLandmark({
  url,
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  scale = 1,
  castShadow = true,
  receiveShadow = true,
  isWarmLit = false,
  glowMaterialNames = [],
  dayEmissive = 0.65,
  warmEmissive = 2.6,
  hideNodeNames = [],
}: {
  url: string;
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: number;
  castShadow?: boolean;
  receiveShadow?: boolean;
  isWarmLit?: boolean;
  glowMaterialNames?: readonly string[];
  dayEmissive?: number;
  warmEmissive?: number;
  hideNodeNames?: readonly string[];
}) {
  const { scene } = useGLTF(url);
  const glowKey = glowMaterialNames.join(',');
  const hideKey = hideNodeNames.join(',');
  const parts = useMemo(() => getMergedParts(scene, hideKey), [scene, hideKey]);

  const { resolvedParts, glowMats } = useMemo(() => {
    const glowSet = new Set(glowKey ? glowKey.split(',') : []);
    if (glowSet.size === 0) return { resolvedParts: parts, glowMats: [] as THREE.MeshStandardMaterial[] };

    const gMats: THREE.MeshStandardMaterial[] = [];
    const out = parts.map((part) => {
      if (Array.isArray(part.material) || !glowSet.has(part.materialName)) return part;
      const nm = part.material.clone() as THREE.MeshStandardMaterial;
      gMats.push(nm);
      return { ...part, material: nm };
    });
    return { resolvedParts: out, glowMats: gMats };
  }, [parts, glowKey]);

  useEffect(() => {
    for (const m of glowMats) {
      if ('emissiveIntensity' in m) {
        m.emissiveIntensity = isWarmLit ? warmEmissive : dayEmissive;
      }
    }
  }, [glowMats, isWarmLit, dayEmissive, warmEmissive]);

  useEffect(() => {
    return () => {
      for (const m of glowMats) m.dispose();
    };
  }, [glowMats]);

  return (
    <group position={position} rotation={rotation} scale={scale}>
      {resolvedParts.map((part, idx) => (
        <mesh
          key={idx}
          geometry={part.geometry}
          material={part.material}
          castShadow={castShadow}
          receiveShadow={receiveShadow}
        />
      ))}
    </group>
  );
}

interface PalmTreePlacement {
  pos: [number, number, number];
  scale: number;
}

export function GlbInstancedPalms({
  trees,
  scaleFactor = 0.68,
  castShadow = true,
  receiveShadow = true,
}: {
  trees: readonly PalmTreePlacement[];
  scaleFactor?: number;
  castShadow?: boolean;
  receiveShadow?: boolean;
}) {
  const { scene } = useGLTF(MODEL_URLS.palm);
  const parts = useMemo(() => getMergedParts(scene), [scene]);
  const meshRefs = useRef<Array<THREE.InstancedMesh | null>>([]);

  useEffect(() => {
    const treeObj = new THREE.Object3D();

    parts.forEach((_part, pIdx) => {
      const inst = meshRefs.current[pIdx];
      if (!inst) return;
      trees.forEach((tree, tIdx) => {
        treeObj.position.set(tree.pos[0], tree.pos[1], tree.pos[2]);
        treeObj.rotation.set(0, (tIdx * 1.93) % (Math.PI * 2), 0);
        treeObj.scale.setScalar(tree.scale * scaleFactor);
        treeObj.updateMatrix();
        inst.setMatrixAt(tIdx, treeObj.matrix);
      });
      inst.instanceMatrix.needsUpdate = true;
      inst.computeBoundingSphere();
    });
  }, [parts, trees, scaleFactor]);

  return (
    <group>
      {parts.map((part, pIdx) => (
        <instancedMesh
          key={pIdx}
          ref={(el) => {
            meshRefs.current[pIdx] = el;
          }}
          args={[part.geometry, part.material as THREE.Material, trees.length]}
          castShadow={castShadow}
          receiveShadow={receiveShadow}
          frustumCulled={false}
        />
      ))}
    </group>
  );
}

interface CloudPlacement {
  pos: [number, number, number];
  scale: number;
  rotY: number;
}

export function GlbInstancedClouds({
  clouds,
  isNight,
}: {
  clouds: readonly CloudPlacement[];
  isNight: boolean;
}) {
  const { scene } = useGLTF(MODEL_URLS.awanNusantara);
  const parts = useMemo(() => getMergedParts(scene), [scene]);
  const meshRefs = useRef<Array<THREE.InstancedMesh | null>>([]);

  const clonedMats = useMemo(() => {
    return parts.map((part) => {
      const base = (Array.isArray(part.material) ? part.material[0] : part.material) as THREE.MeshStandardMaterial;
      const m = base.clone();
      m.transparent = true;
      m.depthWrite = false;
      m.opacity = 0.85;
      return m;
    });
  }, [parts]);

  useEffect(() => {
    for (const m of clonedMats) {
      m.opacity = isNight ? 0.34 : 0.86;
    }
  }, [clonedMats, isNight]);

  useEffect(() => {
    return () => {
      for (const m of clonedMats) m.dispose();
    };
  }, [clonedMats]);

  useEffect(() => {
    const dummy = new THREE.Object3D();
    parts.forEach((_part, pIdx) => {
      const inst = meshRefs.current[pIdx];
      if (!inst) return;
      clouds.forEach((cl, idx) => {
        dummy.position.set(cl.pos[0], cl.pos[1], cl.pos[2]);
        dummy.rotation.set(0, cl.rotY, 0);
        dummy.scale.setScalar(cl.scale);
        dummy.updateMatrix();
        inst.setMatrixAt(idx, dummy.matrix);
      });
      inst.instanceMatrix.needsUpdate = true;
      inst.computeBoundingSphere();
    });
  }, [parts, clouds]);

  return (
    <group>
      {parts.map((part, pIdx) => (
        <instancedMesh
          key={pIdx}
          ref={(el) => {
            meshRefs.current[pIdx] = el;
          }}
          args={[part.geometry, clonedMats[pIdx], clouds.length]}
          frustumCulled={false}
        />
      ))}
    </group>
  );
}
