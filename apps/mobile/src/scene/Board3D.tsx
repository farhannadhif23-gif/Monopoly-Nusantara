import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import {
  BOARD_TILES,
  COLOR_GROUP_HEX,
  formatRupiah,
  ownsFullColorGroup,
  type GameState,
  type PlayerState,
  type TileDef,
} from '@monopoli/shared';
import type { TimeOfDay } from '../store/gameStore';
import { BOARD_SPAN, HALF_BOARD, JAIL_CELL_OFFSET, TILE_TRANSFORMS } from './boardLayout';

const SHORT_TILE_LABELS: Record<number, string> = {
  4: 'Pajak PPh',
  5: 'St. Gambir',
  12: 'PLN Listrik',
  15: 'Pel. Priok',
  25: 'Bandara Soetta',
  28: 'PDAM Air',
  35: 'St. Whoosh',
  38: 'Pajak Mewah',
};

function getPlayerBadgeInitials(player: PlayerState, allPlayers: PlayerState[]): string {
  const clean = player.name.replace(/[^a-zA-Z0-9\s]/g, '').trim();
  const words = clean.split(/\s+/).filter(Boolean);
  let base = '';
  if (words.length >= 2) {
    base = (words[0][0] + words[1][0]).toUpperCase();
  } else if (clean.length >= 2) {
    base = clean.slice(0, 2).toUpperCase();
  } else {
    base = (clean || 'P').toUpperCase();
  }
  // Ensure distinct badge if two players share the exact same 2-letter base
  const idx = allPlayers.findIndex((p) => p.id === player.id);
  const dupBefore = allPlayers.slice(0, idx).some((p) => {
    const c = p.name.replace(/[^a-zA-Z0-9\s]/g, '').trim();
    const ws = c.split(/\s+/).filter(Boolean);
    const b = ws.length >= 2 ? (ws[0][0] + ws[1][0]).toUpperCase() : c.slice(0, 2).toUpperCase();
    return b === base;
  });
  return dupBefore ? `${base[0]}${idx + 1}` : base;
}

function createOwnerBadgeTexture(initials: string, color: string, maxAnisotropy: number): THREE.CanvasTexture {
  const size = 192;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const cx = size / 2;
  const cy = size / 2;

  // Outer dark contrast halo
  ctx.fillStyle = '#0F172A';
  ctx.beginPath();
  ctx.arc(cx, cy, 90, 0, Math.PI * 2);
  ctx.fill();

  // Crisp white ring
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(cx, cy, 80, 0, Math.PI * 2);
  ctx.fill();

  // Owner identity color disc
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(cx, cy, 68, 0, Math.PI * 2);
  ctx.fill();

  // High-contrast bold initials with subtle dark stroke
  ctx.font = '900 68px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 8;
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.72)';
  ctx.strokeText(initials, cx, cy + 3);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(initials, cx, cy + 3);

  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = Math.min(8, maxAnisotropy);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createMortgageStampTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const w = 256;
  const h = 96;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = 'rgba(153, 27, 27, 0.92)';
  ctx.beginPath();
  ctx.roundRect(6, 6, w - 12, h - 12, 18);
  ctx.fill();
  ctx.strokeStyle = '#FECACA';
  ctx.lineWidth = 6;
  ctx.stroke();

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '900 44px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('GADAI', w / 2, h / 2 + 2);

  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = Math.min(8, maxAnisotropy);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function drawTileIcon(ctx: CanvasRenderingContext2D, tile: TileDef, w: number, h: number, isCorner: boolean) {
  const cx = w / 2;
  const cy = isCorner ? h * 0.48 : h * 0.33;

  if (tile.index === 0) {
    // MULAI: Bold forward arrow + gold burst
    ctx.save();
    ctx.fillStyle = '#16A34A';
    ctx.beginPath();
    ctx.arc(cx, cy - 8, 66, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#FACC15';
    ctx.lineWidth = 8;
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.moveTo(cx - 34, cy - 20);
    ctx.lineTo(cx + 12, cy - 20);
    ctx.lineTo(cx + 12, cy - 38);
    ctx.lineTo(cx + 42, cy - 8);
    ctx.lineTo(cx + 12, cy + 22);
    ctx.lineTo(cx + 12, cy + 4);
    ctx.lineTo(cx - 34, cy + 4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    return;
  }

  if (tile.index === 20) {
    // PARKIR BEBAS: Crisp P sign in blue-gold emblem
    ctx.save();
    ctx.fillStyle = '#0284C7';
    ctx.beginPath();
    ctx.roundRect(cx - 56, cy - 66, 112, 112, 24);
    ctx.fill();
    ctx.strokeStyle = '#FACC15';
    ctx.lineWidth = 7;
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '900 78px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('P', cx, cy - 8);
    ctx.restore();
    return;
  }

  if (tile.index === 30) {
    // MASUK PENJARA: Siren + Bars + Arrow
    ctx.save();
    ctx.fillStyle = '#DC2626';
    ctx.beginPath();
    ctx.arc(cx, cy - 12, 62, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#FDE047';
    ctx.lineWidth = 7;
    ctx.stroke();

    // Prison bars inside circle
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 8;
    for (const bx of [-24, -8, 8, 24]) {
      ctx.beginPath();
      ctx.moveTo(cx + bx, cy - 42);
      ctx.lineTo(cx + bx, cy + 18);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  if (tile.type === 'transport') {
    ctx.save();
    ctx.fillStyle = '#0F172A';
    ctx.beginPath();
    ctx.arc(cx, cy, 56, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#F59E0B';
    ctx.lineWidth = 5;
    ctx.stroke();
    // Sleek locomotive / wing silhouette
    ctx.fillStyle = '#F8FAFC';
    ctx.beginPath();
    ctx.roundRect(cx - 26, cy - 28, 52, 44, 10);
    ctx.fill();
    ctx.fillStyle = '#0284C7';
    ctx.fillRect(cx - 18, cy - 20, 36, 18);
    ctx.fillStyle = '#FACC15';
    ctx.beginPath();
    ctx.arc(cx - 14, cy + 8, 5, 0, Math.PI * 2);
    ctx.arc(cx + 14, cy + 8, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  if (tile.type === 'utility') {
    ctx.save();
    const isPln = tile.index === 12;
    ctx.fillStyle = isPln ? '#FEF3C7' : '#E0F2FE';
    ctx.beginPath();
    ctx.arc(cx, cy, 56, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = isPln ? '#D97706' : '#0284C7';
    ctx.lineWidth = 5;
    ctx.stroke();

    if (isPln) {
      // Lightning bolt
      ctx.fillStyle = '#F59E0B';
      ctx.beginPath();
      ctx.moveTo(cx + 8, cy - 38);
      ctx.lineTo(cx - 22, cy + 4);
      ctx.lineTo(cx - 2, cy + 4);
      ctx.lineTo(cx - 10, cy + 38);
      ctx.lineTo(cx + 24, cy - 6);
      ctx.lineTo(cx + 4, cy - 6);
      ctx.closePath();
      ctx.fill();
    } else {
      // Water drop
      ctx.fillStyle = '#0284C7';
      ctx.beginPath();
      ctx.moveTo(cx, cy - 36);
      ctx.quadraticCurveTo(cx + 32, cy + 4, cx, cy + 34);
      ctx.quadraticCurveTo(cx - 32, cy + 4, cx, cy - 36);
      ctx.fill();
    }
    ctx.restore();
    return;
  }

  if (tile.type === 'dana_umum') {
    ctx.save();
    ctx.fillStyle = '#0284C7';
    ctx.beginPath();
    ctx.roundRect(cx - 52, cy - 42, 104, 84, 18);
    ctx.fill();
    ctx.strokeStyle = '#BAE6FD';
    ctx.lineWidth = 5;
    ctx.stroke();
    // Gift ribbon
    ctx.fillStyle = '#FACC15';
    ctx.fillRect(cx - 8, cy - 42, 16, 84);
    ctx.fillRect(cx - 52, cy - 8, 104, 16);
    ctx.restore();
    return;
  }

  if (tile.type === 'kesempatan') {
    ctx.save();
    ctx.fillStyle = '#EA580C';
    ctx.beginPath();
    ctx.arc(cx, cy, 56, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#FDE68A';
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '900 72px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('?', cx, cy + 3);
    ctx.restore();
    return;
  }

  if (tile.type === 'tax') {
    ctx.save();
    ctx.fillStyle = '#FEF2F2';
    ctx.beginPath();
    ctx.arc(cx, cy, 54, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#DC2626';
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.fillStyle = '#B91C1C';
    ctx.font = '900 44px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Rp', cx, cy);
    ctx.restore();
  }
}

function createTileTexture(tile: TileDef, maxAnisotropy: number, isEco = false): THREE.CanvasTexture {
  const isCorner = tile.index % 10 === 0;
  const w = isCorner ? 512 : 384;
  const h = isCorner ? 512 : 576;
  // Balanced supersampling: 1.15x on High (saves ~45 MB VRAM vs 1.5x while staying crisp), 0.8x on Eco
  const SCALE = isEco ? 0.8 : 1.15;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * SCALE);
  canvas.height = Math.round(h * SCALE);
  const ctx = canvas.getContext('2d')!;
  ctx.scale(SCALE, SCALE);

  const finalizeTexture = (): THREE.CanvasTexture => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.anisotropy = Math.min(isEco ? 4 : 8, maxAnisotropy);
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = true;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  };

  // Special Split Layout for Tile 10 (Penjara / Cuma Lewat) matching 3D JailCage at [+0.27, -0.27]!
  if (tile.index === 10) {
    // Outer "CUMA LEWAT" corridor (left + bottom)
    ctx.fillStyle = '#FDE68A';
    ctx.fillRect(0, 0, w, h);

    // Subtle corridor lane stripes
    ctx.strokeStyle = 'rgba(180, 83, 9, 0.22)';
    ctx.lineWidth = 4;
    ctx.strokeRect(18, 18, w - 36, h - 36);

    // Outer border
    ctx.strokeStyle = '#020617';
    ctx.lineWidth = 12;
    ctx.strokeRect(6, 6, w - 12, h - 12);

    const cellX = Math.round(w * 0.38);
    const cellY = Math.round(h * 0.04);
    const cellW = Math.round(w * 0.58);
    const cellH = Math.round(h * 0.58);

    ctx.fillStyle = '#EA580C';
    ctx.fillRect(cellX, cellY, cellW, cellH);
    ctx.strokeStyle = '#020617';
    ctx.lineWidth = 8;
    ctx.strokeRect(cellX, cellY, cellW, cellH);

    // Inner darker cell floor
    ctx.fillStyle = '#C2410C';
    ctx.fillRect(cellX + 24, cellY + 24, cellW - 48, cellH - 48);

    // Prison bars graphic
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 11;
    for (let i = 1; i <= 4; i++) {
      const bx = cellX + (cellW * i) / 5;
      ctx.beginPath();
      ctx.moveTo(bx, cellY + 18);
      ctx.lineTo(bx, cellY + cellH - 18);
      ctx.stroke();
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.font = '900 46px "Plus Jakarta Sans", sans-serif';
    ctx.lineWidth = 8;
    ctx.strokeStyle = '#020617';
    ctx.strokeText('PENJARA', cellX + cellW / 2, cellY + cellH - 36);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText('PENJARA', cellX + cellW / 2, cellY + cellH - 36);

    // "CUMA LEWAT" bottom text
    ctx.font = '900 46px "Plus Jakarta Sans", sans-serif';
    ctx.lineWidth = 5;
    ctx.strokeStyle = 'rgba(254, 243, 199, 0.9)';
    ctx.strokeText('CUMA LEWAT', w * 0.54, h - 76);
    ctx.fillStyle = '#020617';
    ctx.fillText('CUMA LEWAT', w * 0.54, h - 76);

    // Vertical "MAMPIR" on left strip
    ctx.save();
    ctx.translate(92, h * 0.34);
    ctx.rotate(-Math.PI / 2);
    ctx.font = '900 44px "Plus Jakarta Sans", sans-serif';
    ctx.strokeText('MAMPIR', 0, 0);
    ctx.fillText('MAMPIR', 0, 0);
    ctx.restore();

    return finalizeTexture();
  }

  // High-contrast matte warm parchment background (avoids specular washout under sunlight)
  ctx.fillStyle = isCorner ? '#FDE68A' : '#F6F0E0';
  ctx.fillRect(0, 0, w, h);

  // Crisp outer card border
  ctx.strokeStyle = '#020617';
  ctx.lineWidth = 14;
  ctx.strokeRect(7, 7, w - 14, h - 14);

  if (tile.group) {
    const barH = 122;
    ctx.fillStyle = COLOR_GROUP_HEX[tile.group];
    ctx.fillRect(14, 14, w - 28, barH);
    // Subtle top highlight sheen on color band
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(14, 14, w - 28, 22);

    ctx.strokeStyle = '#020617';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(14, 14 + barH);
    ctx.lineTo(w - 14, 14 + barH);
    ctx.stroke();
  } else if (isCorner) {
    const cornerAccent: Record<number, string> = {
      0: '#16A34A',
      20: '#0284C7',
      30: '#DC2626',
    };
    ctx.fillStyle = cornerAccent[tile.index] ?? '#475569';
    ctx.fillRect(14, 14, w - 28, 86);
    ctx.strokeStyle = '#020617';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(14, 100);
    ctx.lineTo(w - 14, 100);
    ctx.stroke();
  }

  drawTileIcon(ctx, tile, w, h, isCorner);

  // FR-05: Oversized, razor-sharp ink-black Tile Name with crisp halo for 3D overview readability
  const displayName = SHORT_TILE_LABELS[tile.index] ?? tile.name;
  const maxTextWidth = w - 28;
  let fontSize = isCorner ? 58 : tile.group ? 62 : 52;
  if (displayName.length > 12 && !isCorner) fontSize = tile.group ? 52 : 46;

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';

  const wrapLines = (size: number): string[] => {
    ctx.font = `900 ${size}px "Plus Jakarta Sans", sans-serif`;
    const words = displayName.split(' ');
    const out: string[] = [];
    let current = '';
    for (const word of words) {
      const test = current ? `${current} ${word}` : word;
      if (ctx.measureText(test).width > maxTextWidth && current) {
        out.push(current);
        current = word;
      } else {
        current = test;
      }
    }
    if (current) out.push(current);
    return out;
  };

  let lines = wrapLines(fontSize);
  while (
    (lines.length > 2 || lines.some((ln) => ctx.measureText(ln).width > maxTextWidth)) &&
    fontSize > 36
  ) {
    fontSize -= 3;
    lines = wrapLines(fontSize);
  }
  ctx.font = `900 ${fontSize}px "Plus Jakarta Sans", sans-serif`;

  const lineStep = Math.round(fontSize * 1.15);
  const blockCenterY = tile.group ? 292 : isCorner ? h - 140 : 356;
  const startY = blockCenterY - ((Math.min(lines.length, 2) - 1) * lineStep) / 2;
  ctx.lineWidth = 5;
  ctx.strokeStyle = isCorner ? 'rgba(253, 230, 138, 0.92)' : 'rgba(246, 240, 224, 0.92)';
  ctx.fillStyle = '#020617';
  lines.slice(0, 2).forEach((ln, idx) => {
    const y = startY + idx * lineStep;
    ctx.strokeText(ln, w / 2, y);
    ctx.fillText(ln, w / 2, y);
  });

  // High-contrast oversized Price or Tax label pill badge (WCAG AAA contrast)
  if (tile.price || tile.taxAmount || tile.index === 0) {
    const label = tile.price
      ? formatRupiah(tile.price, true)
      : tile.taxAmount
        ? formatRupiah(tile.taxAmount, true)
        : '+Rp 2 jt';
    const pillBg = tile.taxAmount ? '#991B1B' : tile.index === 0 ? '#15803D' : '#020617';
    const pillBorder = tile.taxAmount ? '#FCA5A5' : tile.index === 0 ? '#86EFAC' : '#F59E0B';
    const pillText = tile.taxAmount || tile.index === 0 ? '#FFFFFF' : '#FEF08A';
    const pillW = isCorner ? 310 : 322;
    const pillH = 82;
    const pillY = h - 104;

    ctx.fillStyle = pillBg;
    ctx.beginPath();
    ctx.roundRect((w - pillW) / 2, pillY, pillW, pillH, 20);
    ctx.fill();
    ctx.strokeStyle = pillBorder;
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.fillStyle = pillText;
    ctx.font = '900 48px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(label, w / 2, pillY + pillH / 2 + 2);
  }

  return finalizeTexture();
}

function HouseMesh({
  position,
  isHotel,
  isNight,
}: {
  position: [number, number, number];
  isHotel: boolean;
  isNight: boolean;
}) {
  const ref = useRef<THREE.Group>(null);
  const progress = useRef(0);

  useLayoutEffect(() => {
    if (ref.current) {
      ref.current.scale.set(0.01, 0.01, 0.01);
    }
  }, []);

  useFrame((_s, delta) => {
    if (!ref.current || progress.current >= 1) return;
    progress.current = Math.min(1, progress.current + Math.min(delta, 0.05) * 4.5);
    const t = progress.current;
    const s = t < 0.7 ? (t / 0.7) * 1.18 : 1.18 - ((t - 0.7) / 0.3) * 0.18;
    ref.current.scale.set(s, s, s);
  });

  const windowGlow = isNight ? 1.15 : 0.28;

  if (isHotel) {
    return (
      <group ref={ref} position={position}>
        {/* Marble Resort Terrace Base */}
        <mesh position={[0, 0.015, 0]} receiveShadow>
          <boxGeometry args={[0.44, 0.03, 0.34]} />
          <meshStandardMaterial color="#E2E8F0" roughness={0.45} />
        </mesh>
        {/* Lower Resort Podium */}
        <mesh position={[0, 0.11, 0]} castShadow>
          <boxGeometry args={[0.38, 0.18, 0.28]} />
          <meshStandardMaterial color="#B91C1C" roughness={0.35} />
        </mesh>
        {/* Golden Entrance Canopy */}
        <mesh position={[0, 0.08, 0.155]} castShadow>
          <boxGeometry args={[0.16, 0.04, 0.08]} />
          <meshStandardMaterial color="#FACC15" metalness={0.65} roughness={0.22} />
        </mesh>
        {/* Upper Ivory Tower */}
        <mesh position={[0, 0.28, 0]} castShadow>
          <boxGeometry args={[0.28, 0.18, 0.22]} />
          <meshStandardMaterial color="#FFFBEB" roughness={0.35} />
        </mesh>
        {/* Glowing Windows (Front & Back) */}
        {[-0.08, 0.08].map((wx, i) => (
          <group key={i}>
            <mesh position={[wx, 0.13, 0.142]}>
              <planeGeometry args={[0.06, 0.06]} />
              <meshStandardMaterial color="#FEF08A" emissive="#FACC15" emissiveIntensity={windowGlow} />
            </mesh>
            <mesh position={[wx * 0.85, 0.29, 0.112]}>
              <planeGeometry args={[0.055, 0.06]} />
              <meshStandardMaterial color="#FEF08A" emissive="#FACC15" emissiveIntensity={windowGlow} />
            </mesh>
            <mesh position={[wx * 0.85, 0.29, -0.112]} rotation={[0, Math.PI, 0]}>
              <planeGeometry args={[0.055, 0.06]} />
              <meshStandardMaterial color="#FEF08A" emissive="#FACC15" emissiveIntensity={windowGlow} />
            </mesh>
          </group>
        ))}
        {/* Stepped Golden Crown Roof + Spire */}
        <mesh position={[0, 0.41, 0]} rotation={[0, Math.PI / 4, 0]} castShadow>
          <coneGeometry args={[0.22, 0.13, 4]} />
          <meshStandardMaterial color="#FACC15" metalness={0.65} roughness={0.22} />
        </mesh>
        <mesh position={[0, 0.5, 0]}>
          <sphereGeometry args={[0.032, 8, 8]} />
          <meshStandardMaterial color="#FEF08A" emissive="#F59E0B" emissiveIntensity={0.6} metalness={0.7} />
        </mesh>
      </group>
    );
  }

  return (
    <group ref={ref} position={position}>
      {/* Warm Dark-Wood Plinth */}
      <mesh position={[0, 0.02, 0]} castShadow>
        <boxGeometry args={[0.2, 0.04, 0.2]} />
        <meshStandardMaterial color="#78350F" roughness={0.75} />
      </mesh>
      {/* Cream Tropis Joglo Walls */}
      <mesh position={[0, 0.095, 0]} castShadow>
        <boxGeometry args={[0.17, 0.11, 0.17]} />
        <meshStandardMaterial color="#FEF3C7" roughness={0.5} />
      </mesh>
      {/* Glowing Front & Back Windows */}
      <mesh position={[0, 0.095, 0.087]}>
        <planeGeometry args={[0.07, 0.055]} />
        <meshStandardMaterial color="#FEF08A" emissive="#FACC15" emissiveIntensity={windowGlow} />
      </mesh>
      <mesh position={[0, 0.095, -0.087]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[0.07, 0.055]} />
        <meshStandardMaterial color="#FEF08A" emissive="#FACC15" emissiveIntensity={windowGlow} />
      </mesh>
      {/* Two-Tier Joglo Hipped Roof */}
      <mesh position={[0, 0.18, 0]} rotation={[0, Math.PI / 4, 0]} castShadow>
        <coneGeometry args={[0.16, 0.09, 4]} />
        <meshStandardMaterial color="#16A34A" roughness={0.45} />
      </mesh>
      <mesh position={[0, 0.24, 0]} rotation={[0, Math.PI / 4, 0]} castShadow>
        <coneGeometry args={[0.1, 0.08, 4]} />
        <meshStandardMaterial color="#15803D" roughness={0.45} />
      </mesh>
      {/* Golden Roof Peak Ornament */}
      <mesh position={[0, 0.29, 0]}>
        <sphereGeometry args={[0.018, 6, 6]} />
        <meshStandardMaterial color="#FACC15" metalness={0.7} roughness={0.25} />
      </mesh>
    </group>
  );
}

const MAX_BOARD_HOUSES = 88;

function InstancedJogloHouses({ state, isNight }: { state: GameState; isNight: boolean }) {
  const plinthRef = useRef<THREE.InstancedMesh>(null);
  const wallRef = useRef<THREE.InstancedMesh>(null);
  const winRef = useRef<THREE.InstancedMesh>(null);
  const roof1Ref = useRef<THREE.InstancedMesh>(null);
  const roof2Ref = useRef<THREE.InstancedMesh>(null);
  const peakRef = useRef<THREE.InstancedMesh>(null);

  const geos = useMemo(
    () => ({
      plinth: new THREE.BoxGeometry(0.2, 0.04, 0.2),
      wall: new THREE.BoxGeometry(0.17, 0.11, 0.17),
      win: new THREE.PlaneGeometry(0.07, 0.055),
      roof1: new THREE.ConeGeometry(0.16, 0.09, 4),
      roof2: new THREE.ConeGeometry(0.1, 0.08, 4),
      peak: new THREE.SphereGeometry(0.018, 6, 6),
    }),
    [],
  );

  const mats = useMemo(
    () => ({
      plinth: new THREE.MeshStandardMaterial({ color: '#78350F', roughness: 0.75 }),
      wall: new THREE.MeshStandardMaterial({ color: '#FEF3C7', roughness: 0.5 }),
      win: new THREE.MeshStandardMaterial({ color: '#FEF08A', emissive: '#FACC15', emissiveIntensity: 0.28 }),
      roof1: new THREE.MeshStandardMaterial({ color: '#16A34A', roughness: 0.45 }),
      roof2: new THREE.MeshStandardMaterial({ color: '#15803D', roughness: 0.45 }),
      peak: new THREE.MeshStandardMaterial({ color: '#FACC15', metalness: 0.7, roughness: 0.25 }),
    }),
    [],
  );

  useEffect(() => {
    mats.win.emissiveIntensity = isNight ? 1.15 : 0.28;
  }, [mats, isNight]);

  useEffect(() => {
    return () => {
      Object.values(geos).forEach((g) => g.dispose());
      Object.values(mats).forEach((m) => m.dispose());
    };
  }, [geos, mats]);

  const houses = useMemo(() => {
    const list: Array<{ x: number; y: number; z: number; rotY: number; localX: number; localZ: number }> = [];
    for (const [idxStr, prop] of Object.entries(state.properties)) {
      if (!prop || prop.houses <= 0 || prop.houses >= 5) continue;
      const idx = Number(idxStr);
      const tf = TILE_TRANSFORMS[idx];
      if (!tf) continue;
      for (let hIdx = 0; hIdx < prop.houses; hIdx++) {
        const spread = (hIdx - (prop.houses - 1) / 2) * 0.235;
        list.push({
          x: tf.x,
          y: 0.11,
          z: tf.z,
          rotY: tf.rotationY,
          localX: spread,
          localZ: -tf.depth / 2 + 0.19,
        });
      }
    }
    return list;
  }, [state.properties]);

  useEffect(() => {
    const meshes = [plinthRef.current, wallRef.current, winRef.current, roof1Ref.current, roof2Ref.current, peakRef.current];
    if (meshes.some((m) => !m)) return;

    const tileDummy = new THREE.Object3D();
    const houseDummy = new THREE.Object3D();
    const partDummy = new THREE.Object3D();
    const houseWorld = new THREE.Matrix4();
    const partWorld = new THREE.Matrix4();

    const count = Math.min(houses.length, MAX_BOARD_HOUSES);
    plinthRef.current!.count = count;
    wallRef.current!.count = count;
    winRef.current!.count = count * 2;
    roof1Ref.current!.count = count;
    roof2Ref.current!.count = count;
    peakRef.current!.count = count;

    for (let i = 0; i < count; i++) {
      const h = houses[i];
      tileDummy.position.set(h.x, h.y, h.z);
      tileDummy.rotation.set(0, h.rotY, 0);
      tileDummy.scale.set(1, 1, 1);
      tileDummy.updateMatrix();

      houseDummy.position.set(h.localX, 0, h.localZ);
      houseDummy.rotation.set(0, 0, 0);
      houseDummy.scale.set(1, 1, 1);
      houseDummy.updateMatrix();
      houseWorld.multiplyMatrices(tileDummy.matrix, houseDummy.matrix);

      // Plinth
      partDummy.position.set(0, 0.02, 0);
      partDummy.rotation.set(0, 0, 0);
      partDummy.updateMatrix();
      partWorld.multiplyMatrices(houseWorld, partDummy.matrix);
      plinthRef.current!.setMatrixAt(i, partWorld);

      // Walls
      partDummy.position.set(0, 0.095, 0);
      partDummy.rotation.set(0, 0, 0);
      partDummy.updateMatrix();
      partWorld.multiplyMatrices(houseWorld, partDummy.matrix);
      wallRef.current!.setMatrixAt(i, partWorld);

      // Front & Back Windows
      partDummy.position.set(0, 0.095, 0.087);
      partDummy.rotation.set(0, 0, 0);
      partDummy.updateMatrix();
      partWorld.multiplyMatrices(houseWorld, partDummy.matrix);
      winRef.current!.setMatrixAt(i * 2, partWorld);

      partDummy.position.set(0, 0.095, -0.087);
      partDummy.rotation.set(0, Math.PI, 0);
      partDummy.updateMatrix();
      partWorld.multiplyMatrices(houseWorld, partDummy.matrix);
      winRef.current!.setMatrixAt(i * 2 + 1, partWorld);

      // Lower Roof
      partDummy.position.set(0, 0.18, 0);
      partDummy.rotation.set(0, Math.PI / 4, 0);
      partDummy.updateMatrix();
      partWorld.multiplyMatrices(houseWorld, partDummy.matrix);
      roof1Ref.current!.setMatrixAt(i, partWorld);

      // Upper Roof
      partDummy.position.set(0, 0.24, 0);
      partDummy.rotation.set(0, Math.PI / 4, 0);
      partDummy.updateMatrix();
      partWorld.multiplyMatrices(houseWorld, partDummy.matrix);
      roof2Ref.current!.setMatrixAt(i, partWorld);

      // Gold Peak
      partDummy.position.set(0, 0.29, 0);
      partDummy.rotation.set(0, 0, 0);
      partDummy.updateMatrix();
      partWorld.multiplyMatrices(houseWorld, partDummy.matrix);
      peakRef.current!.setMatrixAt(i, partWorld);
    }

    plinthRef.current!.instanceMatrix.needsUpdate = true;
    wallRef.current!.instanceMatrix.needsUpdate = true;
    winRef.current!.instanceMatrix.needsUpdate = true;
    roof1Ref.current!.instanceMatrix.needsUpdate = true;
    roof2Ref.current!.instanceMatrix.needsUpdate = true;
    peakRef.current!.instanceMatrix.needsUpdate = true;
  }, [houses]);

  return (
    <group visible={houses.length > 0}>
      <instancedMesh ref={plinthRef} args={[geos.plinth, mats.plinth, MAX_BOARD_HOUSES]} castShadow frustumCulled={false} />
      <instancedMesh ref={wallRef} args={[geos.wall, mats.wall, MAX_BOARD_HOUSES]} castShadow frustumCulled={false} />
      <instancedMesh ref={winRef} args={[geos.win, mats.win, MAX_BOARD_HOUSES * 2]} frustumCulled={false} />
      <instancedMesh ref={roof1Ref} args={[geos.roof1, mats.roof1, MAX_BOARD_HOUSES]} castShadow frustumCulled={false} />
      <instancedMesh ref={roof2Ref} args={[geos.roof2, mats.roof2, MAX_BOARD_HOUSES]} castShadow frustumCulled={false} />
      <instancedMesh ref={peakRef} args={[geos.peak, mats.peak, MAX_BOARD_HOUSES]} frustumCulled={false} />
    </group>
  );
}

function JailCage3D({ active }: { active: boolean }) {
  const ref = useRef<THREE.Group>(null);
  const barsRef = useRef<THREE.InstancedMesh>(null);
  const tf = TILE_TRANSFORMS[10];

  const barGeo = useMemo(() => new THREE.CylinderGeometry(0.022, 0.022, 0.72, 8), []);
  const barMat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#475569', metalness: 0.75, roughness: 0.28 }),
    [],
  );

  const barOffsets = useMemo<Array<[number, number]>>(
    () => [
      [-0.38, -0.38],
      [-0.13, -0.38],
      [0.13, -0.38],
      [0.38, -0.38],
      [0.38, -0.13],
      [0.38, 0.13],
      [0.38, 0.38],
      [0.13, 0.38],
      [-0.13, 0.38],
      [-0.38, 0.38],
      [-0.38, 0.13],
      [-0.38, -0.13],
    ],
    [],
  );

  useLayoutEffect(() => {
    if (ref.current) {
      const initY = active ? 0.11 : 2.8;
      ref.current.position.set(tf.x + JAIL_CELL_OFFSET.x, initY, tf.z + JAIL_CELL_OFFSET.z);
      ref.current.visible = initY < 2.6;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const dummy = new THREE.Object3D();
    if (barsRef.current) {
      barOffsets.forEach(([bx, bz], idx) => {
        dummy.position.set(bx, 0.36, bz);
        dummy.updateMatrix();
        barsRef.current!.setMatrixAt(idx, dummy.matrix);
      });
      barsRef.current.instanceMatrix.needsUpdate = true;
      barsRef.current.computeBoundingSphere();
    }
    return () => {
      barGeo.dispose();
      barMat.dispose();
    };
  }, [barGeo, barMat, barOffsets]);

  useFrame((_s, delta) => {
    if (!ref.current) return;
    const targetY = active ? 0.11 : 2.8;
    ref.current.position.y += (targetY - ref.current.position.y) * Math.min(1, Math.min(delta, 0.05) * 6.5);
    ref.current.visible = ref.current.position.y < 2.6;
  });

  return (
    <group ref={ref}>
      {/* Orange Jail Cell Floor Highlight */}
      <mesh position={[0, 0.01, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[0.84, 0.84]} />
        <meshStandardMaterial color="#EA580C" transparent opacity={0.36} />
      </mesh>
      {/* Top Iron Rim + Crossbar + Orange Warning Beacon */}
      <mesh position={[0, 0.72, 0]} castShadow>
        <boxGeometry args={[0.86, 0.05, 0.86]} />
        <meshStandardMaterial color="#334155" metalness={0.75} roughness={0.28} />
      </mesh>
      <mesh position={[0, 0.38, 0]}>
        <boxGeometry args={[0.82, 0.03, 0.82]} />
        <meshStandardMaterial color="#475569" metalness={0.7} roughness={0.32} wireframe />
      </mesh>
      <mesh position={[0, 0.78, 0]}>
        <cylinderGeometry args={[0.065, 0.085, 0.08, 10]} />
        <meshStandardMaterial color="#F97316" emissive="#EA580C" emissiveIntensity={active ? 1.1 : 0} />
      </mesh>
      {/* 12 Vertical Iron Bars (instanced: 1 draw call) */}
      <instancedMesh ref={barsRef} args={[barGeo, barMat, barOffsets.length]} castShadow frustumCulled={false} />
    </group>
  );
}

function TileBeaconFrame({
  width,
  depth,
  color,
  strong,
}: {
  width: number;
  depth: number;
  color: string;
  strong: boolean;
}) {
  const mat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: strong ? 1.1 : 0.6,
        transparent: true,
        opacity: strong ? 0.9 : 0.65,
      }),
    [color, strong],
  );

  useEffect(() => {
    mat.needsUpdate = true;
    return () => {
      mat.dispose();
    };
  }, [mat]);

  useFrame(({ clock }) => {
    const pulse = 0.55 + Math.sin(clock.getElapsedTime() * 5.2) * 0.45;
    mat.emissiveIntensity = (strong ? 0.95 : 0.45) + pulse * (strong ? 0.55 : 0.3);
    mat.opacity = (strong ? 0.85 : 0.55) + pulse * 0.15;
  });

  const t = 0.055;
  const hw = width / 2 - 0.015;
  const hd = depth / 2 - 0.015;

  return (
    <group position={[0, 0.056, 0]}>
      {[
        { pos: [0, 0, -hd] as [number, number, number], size: [width - 0.03, 0.018, t] as [number, number, number] },
        { pos: [0, 0, hd] as [number, number, number], size: [width - 0.03, 0.018, t] as [number, number, number] },
        { pos: [-hw, 0, 0] as [number, number, number], size: [t, 0.018, depth - 0.03] as [number, number, number] },
        { pos: [hw, 0, 0] as [number, number, number], size: [t, 0.018, depth - 0.03] as [number, number, number] },
      ].map((bar, i) => (
        <mesh key={i} position={bar.pos} material={mat}>
          <boxGeometry args={bar.size} />
        </mesh>
      ))}
    </group>
  );
}

function MonopolyCrown3D({ color }: { color: string }) {
  const ref = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    if (!ref.current) return;
    const t = clock.getElapsedTime();
    ref.current.rotation.y = t * 2.1;
    ref.current.position.y = 0.36 + Math.sin(t * 3.4) * 0.025;
  });
  return (
    <mesh ref={ref} position={[0, 0.36, 0]} castShadow>
      <octahedronGeometry args={[0.055, 0]} />
      <meshStandardMaterial
        color="#FDE047"
        emissive={color}
        emissiveIntensity={0.65}
        metalness={0.85}
        roughness={0.18}
      />
    </mesh>
  );
}

function CornerLandmarks3D({ isNight }: { isNight: boolean }) {
  const sirenRef = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    if (!sirenRef.current) return;
    const mat = sirenRef.current.material as THREE.MeshStandardMaterial;
    const pulse = 0.5 + 0.5 * Math.sin(clock.getElapsedTime() * 6.5);
    mat.emissiveIntensity = (isNight ? 1.4 : 0.7) + pulse * 0.9;
  });

  const startTf = TILE_TRANSFORMS[0];
  const parkTf = TILE_TRANSFORMS[20];
  const goJailTf = TILE_TRANSFORMS[30];

  return (
    <group>
      {/* Tile 0 (MULAI): Miniature Golden Nusantara Gapura Arch on Outer Corner */}
      <group position={[startTf.x + 0.66, 0.11, startTf.z + 0.66]} rotation={[0, -Math.PI / 4, 0]}>
        <mesh position={[-0.22, 0.22, 0]} castShadow>
          <boxGeometry args={[0.09, 0.44, 0.09]} />
          <meshStandardMaterial color="#B45309" roughness={0.5} metalness={0.3} />
        </mesh>
        <mesh position={[0.22, 0.22, 0]} castShadow>
          <boxGeometry args={[0.09, 0.44, 0.09]} />
          <meshStandardMaterial color="#B45309" roughness={0.5} metalness={0.3} />
        </mesh>
        <mesh position={[0, 0.46, 0]} castShadow>
          <boxGeometry args={[0.62, 0.09, 0.13]} />
          <meshStandardMaterial color="#15803D" roughness={0.4} />
        </mesh>
        <mesh position={[0, 0.56, 0]} rotation={[0, Math.PI / 4, 0]} castShadow>
          <coneGeometry args={[0.26, 0.16, 4]} />
          <meshStandardMaterial
            color="#FACC15"
            emissive="#F59E0B"
            emissiveIntensity={isNight ? 0.8 : 0.25}
            metalness={0.75}
            roughness={0.22}
          />
        </mesh>
      </group>

      {/* Tile 20 (PARKIR BEBAS): Crisp 3D Blue-Gold Parking Signpost on Outer Corner */}
      <group position={[parkTf.x - 0.66, 0.11, parkTf.z - 0.66]} rotation={[0, Math.PI / 4, 0]}>
        <mesh position={[0, 0.24, 0]} castShadow>
          <cylinderGeometry args={[0.025, 0.032, 0.48, 8]} />
          <meshStandardMaterial color="#CBD5E1" metalness={0.65} roughness={0.3} />
        </mesh>
        <mesh position={[0, 0.5, 0]} castShadow>
          <boxGeometry args={[0.26, 0.24, 0.05]} />
          <meshStandardMaterial color="#0284C7" roughness={0.35} />
        </mesh>
        <mesh position={[0, 0.5, 0]}>
          <boxGeometry args={[0.29, 0.27, 0.03]} />
          <meshStandardMaterial color="#FACC15" metalness={0.7} roughness={0.25} />
        </mesh>
      </group>

      {/* Tile 30 (MASUK PENJARA): Animated Police Warning Beacon on Outer Corner */}
      <group position={[goJailTf.x + 0.66, 0.11, goJailTf.z - 0.66]}>
        <mesh position={[0, 0.18, 0]} castShadow>
          <cylinderGeometry args={[0.04, 0.07, 0.36, 10]} />
          <meshStandardMaterial color="#1E293B" metalness={0.6} roughness={0.35} />
        </mesh>
        <mesh ref={sirenRef} position={[0, 0.42, 0]}>
          <cylinderGeometry args={[0.075, 0.085, 0.14, 12]} />
          <meshStandardMaterial color="#EF4444" emissive="#DC2626" emissiveIntensity={1.0} roughness={0.2} />
        </mesh>
      </group>
    </group>
  );
}

interface Board3DProps {
  state: GameState;
  inspectedTile: number | null;
  highlightedOwnerId: string | null;
  timeOfDay: TimeOfDay;
  isEco?: boolean;
  onTileClick: (tileIndex: number) => void;
}

export function Board3D({ state, inspectedTile, highlightedOwnerId, timeOfDay, isEco = false, onTileClick }: Board3DProps) {
  const gl = useThree((s) => s.gl);
  const maxAnisotropy = useMemo(() => gl.capabilities.getMaxAnisotropy(), [gl]);
  const [fontsVersion, setFontsVersion] = useState(0);

  useEffect(() => {
    let cancelled = false;
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      document.fonts.ready.then(() => {
        if (!cancelled) setFontsVersion((v) => v + 1);
      });
    }
    return () => {
      cancelled = true;
    };
  }, []);

  const textures = useMemo(
    () => BOARD_TILES.map((t) => createTileTexture(t, maxAnisotropy, isEco)),
    [maxAnisotropy, fontsVersion, isEco],
  );
  const mortgageStampTex = useMemo(() => createMortgageStampTexture(maxAnisotropy), [maxAnisotropy, fontsVersion]);

  const ownerBadgeSignature = state.players.map((p) => `${p.id}:${p.name}:${p.color}`).join('|');
  const ownerBadgeTextures = useMemo(() => {
    const map = new Map<string, THREE.CanvasTexture>();
    for (const p of state.players) {
      const initials = getPlayerBadgeInitials(p, state.players);
      map.set(p.id, createOwnerBadgeTexture(initials, p.color, maxAnisotropy));
    }
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ownerBadgeSignature, maxAnisotropy]);

  useEffect(() => {
    textures.forEach((tex) => {
      tex.needsUpdate = true;
    });
    return () => {
      textures.forEach((tex) => tex.dispose());
    };
  }, [textures]);

  useEffect(() => {
    mortgageStampTex.needsUpdate = true;
    return () => {
      mortgageStampTex.dispose();
    };
  }, [mortgageStampTex]);

  useEffect(() => {
    ownerBadgeTextures.forEach((tex) => {
      tex.needsUpdate = true;
    });
    return () => {
      ownerBadgeTextures.forEach((tex) => tex.dispose());
    };
  }, [ownerBadgeTextures]);

  const activePlayerTile = state.players[state.currentPlayerIndex]?.position ?? null;
  const anyInJail = state.players.some((p) => !p.bankrupt && p.inJail);
  const isNight = timeOfDay === 'night';
  const cornerBracketPos = HALF_BOARD + 0.16;

  return (
    <group>
      {/* Mahogany Nusantara Outer Pedestal */}
      <mesh position={[0, -0.32, 0]} receiveShadow castShadow>
        <boxGeometry args={[BOARD_SPAN + 0.96, 0.24, BOARD_SPAN + 0.96]} />
        <meshStandardMaterial color="#271207" roughness={0.6} metalness={0.14} />
      </mesh>
      <mesh position={[0, -0.14, 0]} receiveShadow castShadow>
        <boxGeometry args={[BOARD_SPAN + 0.65, 0.28, BOARD_SPAN + 0.65]} />
        <meshStandardMaterial color="#3B1D0E" roughness={0.5} metalness={0.15} />
      </mesh>
      {/* Gold Brass Trim Rim */}
      <mesh position={[0, 0.015, 0]} receiveShadow>
        <boxGeometry args={[BOARD_SPAN + 0.22, 0.06, BOARD_SPAN + 0.22]} />
        <meshStandardMaterial color="#D97706" roughness={0.3} metalness={0.65} />
      </mesh>

      {/* 4 Ornate Brass Corner Medallions & Emerald Finials on Board Frame */}
      {[
        [-cornerBracketPos, -cornerBracketPos],
        [cornerBracketPos, -cornerBracketPos],
        [-cornerBracketPos, cornerBracketPos],
        [cornerBracketPos, cornerBracketPos],
      ].map(([cx, cz], i) => (
        <group key={i} position={[cx, 0.05, cz]}>
          <mesh castShadow>
            <cylinderGeometry args={[0.17, 0.22, 0.08, 8]} />
            <meshStandardMaterial color="#FACC15" metalness={0.78} roughness={0.2} />
          </mesh>
          <mesh position={[0, 0.065, 0]} castShadow>
            <sphereGeometry args={[0.065, 10, 10]} />
            <meshStandardMaterial
              color="#10B981"
              emissive="#059669"
              emissiveIntensity={isNight ? 0.9 : 0.28}
              metalness={0.45}
              roughness={0.22}
            />
          </mesh>
        </group>
      ))}

      {/* 40 Interactive Tiles */}
      {BOARD_TILES.map((tile, idx) => {
        const tf = TILE_TRANSFORMS[idx];
        const prop = state.properties[idx];
        const owner = prop?.ownerId ? state.players.find((p) => p.id === prop.ownerId) : null;
        const isMonopoly = Boolean(owner && tile.group && ownsFullColorGroup(state, owner.id, tile.group));
        const isPending = state.pendingTileIndex === idx || state.auction?.tileIndex === idx;
        const isOwnerHighlighted = Boolean(highlightedOwnerId && owner?.id === highlightedOwnerId);
        const isDimmedByFilter = Boolean(highlightedOwnerId && !isOwnerHighlighted);
        const isTourismBoom = Boolean(
          state.activeEvent?.id === 'booming_pariwisata' && tile.group && state.activeEvent.targetGroup === tile.group,
        );
        const isPungliBoost = Boolean(prop?.pungliBoostUntilTurn && state.turnNumber <= prop.pungliBoostUntilTurn);
        const isShielded = Boolean(prop?.shieldedUntilRound && (state.roundNumber ?? 1) <= prop.shieldedUntilRound);
        const isHighlighted =
          isPending ||
          inspectedTile === idx ||
          activePlayerTile === idx ||
          isOwnerHighlighted ||
          isPungliBoost ||
          isShielded;
        const ownerBadgeTex = owner ? ownerBadgeTextures.get(owner.id) : undefined;
        const tileTint = prop?.mortgaged
          ? '#94A3B8'
          : isDimmedByFilter
            ? '#94A3B8'
            : '#FFFFFF';
        const beaconColor = isOwnerHighlighted && owner
          ? owner.color
          : isPungliBoost
            ? '#EF4444'
            : isShielded
              ? '#2DD4BF'
              : isPending || inspectedTile === idx
                ? '#FDE047'
                : '#F59E0B';

        return (
          <group
            key={idx}
            position={[tf.x, 0.06, tf.z]}
            rotation={[0, tf.rotationY, 0]}
            onClick={(e) => {
              if (e.delta > 6) return;
              e.stopPropagation();
              onTileClick(idx);
            }}
          >
            {/* Tile Slab */}
            <mesh receiveShadow castShadow>
              <boxGeometry args={[tf.width - 0.025, 0.09, tf.depth - 0.025]} />
              <meshStandardMaterial
                color={
                  prop?.mortgaged
                    ? '#94A3B8'
                    : isOwnerHighlighted && owner
                      ? owner.color
                      : isPending || inspectedTile === idx
                        ? '#FEF08A'
                        : isDimmedByFilter
                          ? '#94A3B8'
                          : '#FFFFFF'
                }
                emissive={
                  isOwnerHighlighted && owner
                    ? owner.color
                    : isPungliBoost
                      ? '#EF4444'
                      : isShielded
                        ? '#14B8A6'
                        : isTourismBoom
                          ? '#FACC15'
                          : isHighlighted
                            ? '#F59E0B'
                            : '#000000'
                }
                emissiveIntensity={
                  isOwnerHighlighted
                    ? 0.55
                    : isPungliBoost
                      ? 0.42
                      : isShielded
                        ? 0.32
                        : isPending || inspectedTile === idx
                          ? 0.35
                          : isTourismBoom
                            ? 0.3
                            : activePlayerTile === idx
                              ? 0.16
                              : 0
                }
                roughness={0.55}
              />
            </mesh>

            {/* Crisp Matte Top Texture Plane (low envMapIntensity prevents sunlight glare washout) */}
            <mesh position={[0, 0.047, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
              <planeGeometry args={[tf.width - 0.045, tf.depth - 0.045]} />
              <meshStandardMaterial
                map={textures[idx]}
                color={tileTint}
                emissive={isNight ? '#FFFDF7' : '#000000'}
                emissiveIntensity={isNight ? (isDimmedByFilter ? 0.04 : 0.16) : 0}
                roughness={0.95}
                metalness={0}
                envMapIntensity={0.18}
              />
            </mesh>

            {/* Mortgaged Stamp Overlay */}
            {prop?.mortgaged && (
              <mesh position={[0, 0.055, 0.04]} rotation={[-Math.PI / 2, 0, -0.18]}>
                <planeGeometry args={[tf.width * 0.72, tf.width * 0.27]} />
                <meshBasicMaterial map={mortgageStampTex} transparent depthWrite={false} />
              </mesh>
            )}

            {/* Pulsing Beacon Frame on Active / Pending / Inspected / Filtered Owner / Oligarki Tile */}
            {isHighlighted && (
              <TileBeaconFrame
                width={tf.width}
                depth={tf.depth}
                color={beaconColor}
                strong={isPending || inspectedTile === idx || isOwnerHighlighted || isPungliBoost}
              />
            )}

            {/* FR-02: Bold Ownership Ribbon, Colored Edge Rails, Outer-Rim Initials Medallion & Flagpost */}
            {owner && (
              <group>
                {/* Thick Outer Owner Color Bar (aligned to outer tile lip so bottom price pill stays 100% clear) */}
                <mesh position={[0, 0.064, tf.depth / 2 - 0.02]} castShadow>
                  <boxGeometry args={[tf.width - 0.06, 0.048, 0.08]} />
                  <meshStandardMaterial
                    color={owner.color}
                    emissive={owner.color}
                    emissiveIntensity={isOwnerHighlighted ? 0.85 : isMonopoly ? 0.52 : 0.3}
                    roughness={0.32}
                  />
                </mesh>

                {/* Left & Right Colored Ownership Rim Rails for instant overview recognition */}
                <mesh position={[-tf.width / 2 + 0.038, 0.058, 0.06]}>
                  <boxGeometry args={[0.048, 0.032, tf.depth - 0.18]} />
                  <meshStandardMaterial
                    color={owner.color}
                    emissive={owner.color}
                    emissiveIntensity={isOwnerHighlighted ? 0.75 : 0.26}
                  />
                </mesh>
                <mesh position={[tf.width / 2 - 0.038, 0.058, 0.06]}>
                  <boxGeometry args={[0.048, 0.032, tf.depth - 0.18]} />
                  <meshStandardMaterial
                    color={owner.color}
                    emissive={owner.color}
                    emissiveIntensity={isOwnerHighlighted ? 0.75 : 0.26}
                  />
                </mesh>

                {/* Monopoly Gold Accent Trim */}
                {isMonopoly && (
                  <mesh position={[0, 0.092, tf.depth / 2 - 0.02]}>
                    <boxGeometry args={[tf.width - 0.08, 0.014, 0.038]} />
                    <meshStandardMaterial
                      color="#FACC15"
                      emissive="#F59E0B"
                      emissiveIntensity={0.55}
                      metalness={0.75}
                      roughness={0.2}
                    />
                  </mesh>
                )}

                {/* Cached Owner Initials Medallion Coin mounted on Mahogany Outer Rim (Zero price pill overlap!) */}
                {ownerBadgeTex && (
                  <group position={[tf.width / 2 - 0.23, 0, tf.depth / 2 + 0.175]}>
                    <mesh position={[0, 0.028, 0]} castShadow>
                      <cylinderGeometry args={[0.145, 0.155, 0.056, 16]} />
                      <meshStandardMaterial
                        color={isMonopoly ? '#FACC15' : '#D97706'}
                        metalness={0.62}
                        roughness={0.28}
                      />
                    </mesh>
                    <mesh position={[0, 0.059, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                      <planeGeometry args={[0.28, 0.28]} />
                      <meshBasicMaterial map={ownerBadgeTex} transparent depthWrite={false} />
                    </mesh>
                  </group>
                )}

                {/* Prominent Outer Rim Flagpost (clears bottom price pill) */}
                <group position={[-tf.width / 2 + 0.15, 0.02, tf.depth / 2 + 0.165]}>
                  <mesh position={[0, 0.13, 0]} castShadow>
                    <cylinderGeometry args={[0.02, 0.025, 0.26, 8]} />
                    <meshStandardMaterial color="#F8FAFC" metalness={0.55} roughness={0.28} />
                  </mesh>
                  <mesh position={[0, 0.28, 0]} castShadow>
                    <sphereGeometry args={[isMonopoly ? 0.075 : 0.064, 12, 12]} />
                    <meshStandardMaterial
                      color={isMonopoly ? '#FACC15' : owner.color}
                      emissive={owner.color}
                      emissiveIntensity={isOwnerHighlighted ? 1.0 : 0.6}
                    />
                  </mesh>
                  {isMonopoly && <MonopolyCrown3D color={owner.color} />}
                </group>
              </group>
            )}

            {/* 3D Hotel (individual Joglo houses are rendered via InstancedJogloHouses) */}
            {prop && prop.houses === 5 && (
              <HouseMesh position={[0, 0.05, -tf.depth / 2 + 0.19]} isHotel isNight={isNight} />
            )}
          </group>
        );
      })}

      {/* Instanced Joglo Houses across all 40 tiles (6 draw calls total) */}
      <InstancedJogloHouses state={state} isNight={isNight} />

      {/* Corner 20 Free Parking Pot 3D Gold Pile when pot > 0 */}
      {state.houseRules.freeParkingPot && state.freeParkingPot > 0 && (
        <group position={[TILE_TRANSFORMS[20].x + 0.42, 0.13, TILE_TRANSFORMS[20].z - 0.42]}>
          {[0, 0.045, 0.09].map((cy, i) => (
            <mesh key={i} position={[i * 0.04 - 0.04, cy, 0]} castShadow>
              <cylinderGeometry args={[0.12 - i * 0.015, 0.12 - i * 0.015, 0.04, 14]} />
              <meshStandardMaterial color="#FACC15" emissive="#F59E0B" emissiveIntensity={0.35} metalness={0.75} roughness={0.2} />
            </mesh>
          ))}
        </group>
      )}

      {/* Animated 3D Jail Cage on Tile 10 & Corner Landmarks */}
      <JailCage3D active={anyInJail} />
      <CornerLandmarks3D isNight={isNight} />
    </group>
  );
}
