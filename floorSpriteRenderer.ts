import { useEffect, useState } from 'react';
import * as THREE from 'three';

export type FloorRenderMode = 'SPRITES' | '3D';

const FLOOR_MODE_STORAGE_KEY = 'torneo_floor_render_mode_v1';

function readInitialFloorRenderMode(): FloorRenderMode {
  if (typeof window === 'undefined') return 'SPRITES';
  try {
    const saved = window.localStorage.getItem(FLOOR_MODE_STORAGE_KEY);
    if (saved === '3D' || saved === 'SPRITES') return saved;
  } catch (_) {}
  return 'SPRITES';
}

let currentFloorRenderMode: FloorRenderMode = readInitialFloorRenderMode();
const floorModeListeners = new Set<(mode: FloorRenderMode) => void>();

export function getFloorRenderMode(): FloorRenderMode {
  return currentFloorRenderMode;
}

export function setFloorRenderMode(mode: FloorRenderMode): void {
  if (currentFloorRenderMode === mode) return;
  currentFloorRenderMode = mode;
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(FLOOR_MODE_STORAGE_KEY, mode);
    }
  } catch (_) {}
  floorModeListeners.forEach((cb) => {
    try {
      cb(mode);
    } catch (_) {}
  });
}

export function useFloorRenderMode(): FloorRenderMode {
  const [mode, setMode] = useState<FloorRenderMode>(() => currentFloorRenderMode);

  useEffect(() => {
    setMode(currentFloorRenderMode);
    const listener = (nextMode: FloorRenderMode) => setMode(nextMode);
    floorModeListeners.add(listener);
    return () => {
      floorModeListeners.delete(listener);
    };
  }, []);

  return mode;
}

// ============================================================================
// CACHÉ DE TEXTURAS DE SPRITES PARA PISO (SEAMLESS HD-2D)
// ============================================================================

const floorSpriteTexCache = new Map<string, THREE.CanvasTexture>();

function seededHash(x: number, y: number, seed = 1337): number {
  let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function configureSeamlessSpriteTexture(
  canvas: HTMLCanvasElement,
  repeatX: number,
  repeatY: number,
  clamp = false
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.wrapT = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  if (!clamp) {
    tex.repeat.set(repeatX, repeatY);
  }
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.userData = tex.userData || {};
  tex.userData.sharedAsset = true;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Mapa de altura para el relieve del suelo. Va en escala de grises, sin
 * corrección sRGB y con filtrado suave: three lo usa para inclinar la normal
 * y que la luz marque las juntas y los cantos.
 */
function configureSeamlessBumpTexture(
  canvas: HTMLCanvasElement,
  repeatX: number,
  repeatY: number
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.userData = tex.userData || {};
  tex.userData.sharedAsset = true;
  tex.needsUpdate = true;
  return tex;
}

/** Deriva un mapa de altura del brillo del propio sprite (tierra y guijarros). */
function buildHeightCanvasFromSprite(
  source: HTMLCanvasElement,
  virtualSize: number,
  size: number
): HTMLCanvasElement {
  const heightWork = document.createElement('canvas');
  heightWork.width = virtualSize;
  heightWork.height = virtualSize;
  const heightCtx = heightWork.getContext('2d')!;
  heightCtx.filter = 'blur(0.5px)';
  heightCtx.drawImage(source, 0, 0);
  heightCtx.filter = 'none';

  const image = heightCtx.getImageData(0, 0, virtualSize, virtualSize);
  const data = image.data;
  for (let i = 0; i < data.length; i += 4) {
    const luminance = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    const height = Math.max(0, Math.min(255, Math.round((luminance - 40) * 1.25 + 50)));
    data[i] = height;
    data[i + 1] = height;
    data[i + 2] = height;
    data[i + 3] = 255;
  }
  heightCtx.putImageData(image, 0, 0);

  const out = document.createElement('canvas');
  out.width = size;
  out.height = size;
  const outCtx = out.getContext('2d')!;
  outCtx.imageSmoothingEnabled = true;
  outCtx.drawImage(heightWork, 0, 0, virtualSize, virtualSize, 0, 0, size, size);
  return out;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const n = parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function shadeRgb(
  rgb: [number, number, number],
  delta: number
): string {
  const r = Math.max(0, Math.min(255, Math.round(rgb[0] + delta)));
  const g = Math.max(0, Math.min(255, Math.round(rgb[1] + delta)));
  const b = Math.max(0, Math.min(255, Math.round(rgb[2] + delta)));
  return `rgb(${r},${g},${b})`;
}

/**
 * Dibuja un rectángulo en grilla de píxeles HD-2D con envolvimiento toroidal
 * para garantizar 100% de continuidad sin costuras al repetirse en el piso.
 */
function fillWrappedPxRect(
  ctx: CanvasRenderingContext2D,
  size: number,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string
): void {
  ctx.fillStyle = color;
  for (let ox = -size; ox <= size; ox += size) {
    for (let oy = -size; oy <= size; oy += size) {
      const rx = x + ox;
      const ry = y + oy;
      if (rx + w <= 0 || rx >= size || ry + h <= 0 || ry >= size) continue;
      ctx.fillRect(rx, ry, w, h);
    }
  }
}

interface FloorPoint {
  x: number;
  y: number;
}

/** Elipse rellena con envolvimiento toroidal para suelos sin costuras. */
function fillWrappedEllipse(
  ctx: CanvasRenderingContext2D,
  size: number,
  centerX: number,
  centerY: number,
  radiusX: number,
  radiusY: number,
  color: string,
  alpha: number
): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  for (let ox = -size; ox <= size; ox += size) {
    for (let oy = -size; oy <= size; oy += size) {
      ctx.beginPath();
      ctx.ellipse(centerX + ox, centerY + oy, radiusX, radiusY, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

/** Trazo con envolvimiento toroidal para briznas y marcas del suelo. */
function strokeWrappedLine(
  ctx: CanvasRenderingContext2D,
  size: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  color: string,
  alpha: number,
  lineWidth: number
): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  for (let ox = -size; ox <= size; ox += size) {
    for (let oy = -size; oy <= size; oy += size) {
      ctx.beginPath();
      ctx.moveTo(x1 + ox, y1 + oy);
      ctx.lineTo(x2 + ox, y2 + oy);
      ctx.stroke();
    }
  }
  ctx.restore();
}

interface CityFloorPalette {
  mortar: string;
  stones: string[];
  highlightBoost: number;
  shadowBoost: number;
  moss: string;
  roadBorder: string;
  roadCenter: string;
  roadInlay: string;
}

function getCityFloorPalette(campaignIndex: number, timeOfDay: 0 | 1 | 2): CityFloorPalette {
  if (timeOfDay === 2) {
    return {
      mortar: '#0b1220',
      stones: ['#1e293b', '#263449', '#2b3b52', '#1b2638'],
      highlightBoost: 24,
      shadowBoost: -20,
      moss: '#134e4a',
      roadBorder: '#334155',
      roadCenter: '#1e293b',
      roadInlay: '#38bdf8',
    };
  }
  if (timeOfDay === 1) {
    return {
      mortar: '#2e1d15',
      stones: ['#6b4f3d', '#7c5c46', '#5e4435', '#735340'],
      highlightBoost: 28,
      shadowBoost: -24,
      moss: '#4d7c0f',
      roadBorder: '#92400e',
      roadCenter: '#5c4234',
      roadInlay: '#f59e0b',
    };
  }

  switch (campaignIndex) {
    case 1:
      return {
        mortar: '#180f24',
        stones: ['#362647', '#422f57', '#2f203d', '#3b2b4d'],
        highlightBoost: 24,
        shadowBoost: -20,
        moss: '#4c1d95',
        roadBorder: '#581c87',
        roadCenter: '#2b1d3a',
        roadInlay: '#a855f7',
      };
    case 2:
      return {
        mortar: '#1e293b',
        stones: ['#475569', '#526278', '#3e4c5e', '#4f5d73'],
        highlightBoost: 26,
        shadowBoost: -22,
        moss: '#0f766e',
        roadBorder: '#64748b',
        roadCenter: '#334155',
        roadInlay: '#38bdf8',
      };
    case 3:
      return {
        mortar: '#09111e',
        stones: ['#1a283b', '#22334a', '#162233', '#1f2f45'],
        highlightBoost: 22,
        shadowBoost: -18,
        moss: '#164e63',
        roadBorder: '#1e3a5f',
        roadCenter: '#121d2b',
        roadInlay: '#22d3ee',
      };
    case 0:
    default:
      return {
        mortar: '#2e271e',
        stones: ['#7f7361', '#6c6150', '#8c7f6a', '#5f5546', '#776a58'],
        highlightBoost: 26,
        shadowBoost: -30,
        moss: '#4f5a2a',
        roadBorder: '#8c6f5a',
        roadCenter: '#544338',
        roadInlay: '#d97706',
      };
  }
}

interface CityFloorSpritePair {
  color: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
}

/**
 * 1. Sprite HD-2D de losas irregulares de la Ciudadela (512x512 seamless).
 * Genera empedrado orgánico con juntas de tierra, biseles y grano mineral,
 * junto con su mapa de altura para el relieve.
 */
function buildCityCobbleFloorTextures(
  campaignIndex: number,
  timeOfDay: 0 | 1 | 2,
  repeatX: number,
  repeatY: number
): CityFloorSpritePair {
  const key = `city_cobble_${campaignIndex}_${timeOfDay}_${repeatX}_${repeatY}`;
  const bumpKey = `city_cobble_bump_${campaignIndex}_${timeOfDay}_${repeatX}_${repeatY}`;
  const cached = floorSpriteTexCache.get(key);
  const cachedBump = floorSpriteTexCache.get(bumpKey);
  if (cached && cachedBump) return { color: cached, bump: cachedBump };
  if (cached) {
    // Sprite en caché sin su mapa de altura: se regenera el par completo.
    floorSpriteTexCache.delete(key);
  }

  const size = 512;
  const px = 4;
  const virtualSize = size / px;
  const work = document.createElement('canvas');
  work.width = virtualSize;
  work.height = virtualSize;
  const workCtx = work.getContext('2d')!;
  workCtx.imageSmoothingEnabled = false;

  const pal = getCityFloorPalette(campaignIndex, timeOfDay);
  const groundPal = getCityGroundPalette(timeOfDay);
  const sandRgb = hexToRgb(groundPal.sand);
  const jointRgb = hexToRgb(groundPal.dark);

  // El camino se asienta sobre tierra apisonada: las juntas muestran ese terreno,
  // no arena suelta.
  workCtx.fillStyle = shadeRgb(jointRgb, -14);
  workCtx.fillRect(0, 0, virtualSize, virtualSize);

  // Grano de tierra y motas sueltas entre las piedras.
  for (let i = 0; i < 900; i++) {
    const grainX = Math.floor(seededHash(i, 23, 727) * virtualSize);
    const grainY = Math.floor(seededHash(i, 29, 733) * virtualSize);
    const tone = seededHash(i, 31, 809);
    workCtx.fillStyle =
      tone < 0.35
        ? shadeRgb(jointRgb, -22)
        : tone < 0.7
          ? shadeRgb(jointRgb, 8)
          : shadeRgb(sandRgb, -18);
    workCtx.fillRect(grainX, grainY, 1, 1);
  }

  // Empedrado orgánico: las piedras no siguen filas ni cortes rectos. Se generan
  // semillas dispersas y cada píxel pertenece a la semilla más cercana (Voronoi
  // toroidal, para que el mosaico siga siendo sin costuras). La franja donde dos
  // piedras se encuentran queda como junta de tierra.
  const cellSeed = 311 + campaignIndex * 41;
  const siteCols = 9;
  const siteRows = 9;
  const cellW = virtualSize / siteCols;
  const cellH = virtualSize / siteRows;
  const sites: FloorPoint[] = [];
  const minSiteDistance = Math.min(cellW, cellH) * 0.58;

  for (let row = 0; row < siteRows; row++) {
    for (let col = 0; col < siteCols; col++) {
      // Algunas celdas se omiten para que queden lajas más grandes entre las menudas.
      if (seededHash(col + 19, row + 23, cellSeed + 401) < 0.1) {
        continue;
      }
      const candidate = {
        x:
          (col + 0.5) * cellW +
          (seededHash(col, row, cellSeed + 17) - 0.5) * cellW * 0.62,
        y:
          (row + 0.5) * cellH +
          (seededHash(col + 31, row + 37, cellSeed + 29) - 0.5) * cellH * 0.62,
      };

      // Evita semillas casi pegadas: sin esto aparecen piedras en forma de aguja.
      const tooClose = sites.some((site) => {
        let dx = candidate.x - site.x;
        let dy = candidate.y - site.y;
        dx -= virtualSize * Math.round(dx / virtualSize);
        dy -= virtualSize * Math.round(dy / virtualSize);
        return Math.hypot(dx, dy) < minSiteDistance;
      });
      if (tooClose) {
        continue;
      }
      sites.push(candidate);
    }
  }

  const stoneTones = pal.stones.map((hex) => hexToRgb(hex));
  const siteTones = sites.map((_, index) => {
    const base = stoneTones[Math.floor(seededHash(index, 7, cellSeed + 71) * stoneTones.length)];
    const tint = Math.floor(seededHash(index + 11, 13, cellSeed + 83) * 26) - 13;
    return [base[0] + tint, base[1] + tint, base[2] + tint] as [number, number, number];
  });
  const jointTone: [number, number, number] = [
    Math.max(0, jointRgb[0] - 10),
    Math.max(0, jointRgb[1] - 10),
    Math.max(0, jointRgb[2] - 10),
  ];

  const image = workCtx.createImageData(virtualSize, virtualSize);
  const pixels = image.data;
  const heightImage = workCtx.createImageData(virtualSize, virtualSize);
  const heightPixels = heightImage.data;

  for (let y = 0; y < virtualSize; y++) {
    for (let x = 0; x < virtualSize; x++) {
      const sampleX = x + 0.5;
      const sampleY = y + 0.5;
      let nearest = Number.POSITIVE_INFINITY;
      let secondNearest = Number.POSITIVE_INFINITY;
      let nearestIndex = 0;

      for (let site = 0; site < sites.length; site++) {
        let dx = sampleX - sites[site].x;
        let dy = sampleY - sites[site].y;
        dx -= virtualSize * Math.round(dx / virtualSize);
        dy -= virtualSize * Math.round(dy / virtualSize);
        const distance = Math.sqrt(dx * dx + dy * dy);
        if (distance < nearest) {
          secondNearest = nearest;
          nearest = distance;
          nearestIndex = site;
        } else if (distance < secondNearest) {
          secondNearest = distance;
        }
      }

      const edgeGap = secondNearest - nearest;
      const offset = (y * virtualSize + x) * 4;
      const noise = (seededHash(x, y, cellSeed + 997) - 0.5) * 12;
      const heightNoise = (seededHash(x + 73, y + 41, cellSeed + 557) - 0.5) * 16;

      if (edgeGap < 1.1) {
        // Junta de tierra: apenas se ve la arena entre las piedras.
        pixels[offset] = jointTone[0] + noise;
        pixels[offset + 1] = jointTone[1] + noise;
        pixels[offset + 2] = jointTone[2] + noise;
        pixels[offset + 3] = 255;
        // La junta queda hundida respecto a la cara de la piedra.
        const jointHeight = 30 + heightNoise;
        heightPixels[offset] = jointHeight;
        heightPixels[offset + 1] = jointHeight;
        heightPixels[offset + 2] = jointHeight;
        heightPixels[offset + 3] = 255;
        continue;
      }

      const tone = siteTones[nearestIndex];
      // Bisel: sombra en el borde y cara clara en el centro.
      let shade = -22 + Math.min(1, (edgeGap - 1.1) / 1.6) * 21 + noise;
      // La cara sube desde la junta hasta quedar plana en el centro del canto.
      const stoneHeight = 44 + Math.min(1, (edgeGap - 1.1) / 2.4) * 195 + heightNoise;

      // Filo iluminado en el lado noroeste de cada piedra.
      if (edgeGap < 4) {
        let dx = sampleX - sites[nearestIndex].x;
        let dy = sampleY - sites[nearestIndex].y;
        dx -= virtualSize * Math.round(dx / virtualSize);
        dy -= virtualSize * Math.round(dy / virtualSize);
        if (dx + dy < 0) {
          shade += 13;
        }
      }

      pixels[offset] = tone[0] + shade;
      pixels[offset + 1] = tone[1] + shade;
      pixels[offset + 2] = tone[2] + shade;
      pixels[offset + 3] = 255;
      heightPixels[offset] = stoneHeight;
      heightPixels[offset + 1] = stoneHeight;
      heightPixels[offset + 2] = stoneHeight;
      heightPixels[offset + 3] = 255;
    }
  }

  workCtx.putImageData(image, 0, 0);

  // Guijarros sueltos y briznas secas entre las juntas.
  for (let i = 0; i < 12; i++) {
    const pebbleX = Math.floor(seededHash(i, 3, 1409) * virtualSize);
    const pebbleY = Math.floor(seededHash(i, 11, 1511) * virtualSize);
    const pebbleRadius = 1 + Math.floor(seededHash(i, 13, 1523) * 2);
    fillWrappedEllipse(
      workCtx,
      virtualSize,
      pebbleX,
      pebbleY + 1,
      pebbleRadius + 1,
      pebbleRadius,
      shadeRgb(jointRgb, -18),
      0.4
    );
    fillWrappedEllipse(
      workCtx,
      virtualSize,
      pebbleX,
      pebbleY,
      pebbleRadius,
      pebbleRadius * 0.8,
      groundPal.pebble,
      0.85
    );
  }
  for (let i = 0; i < 16; i++) {
    const grassX = seededHash(i, 17, 1601) * virtualSize;
    const grassY = seededHash(i, 19, 1607) * virtualSize;
    strokeWrappedLine(
      workCtx,
      virtualSize,
      grassX,
      grassY,
      grassX + (seededHash(i, 23, 1613) - 0.5) * 4,
      grassY - 2 - seededHash(i, 29, 1619) * 2,
      groundPal.grass,
      0.34,
      1
    );
  }

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(work, 0, 0, virtualSize, virtualSize, 0, 0, size, size);

  const heightWork = document.createElement('canvas');
  heightWork.width = virtualSize;
  heightWork.height = virtualSize;
  heightWork.getContext('2d')!.putImageData(heightImage, 0, 0);

  const heightCanvas = document.createElement('canvas');
  heightCanvas.width = size;
  heightCanvas.height = size;
  const heightCtx = heightCanvas.getContext('2d')!;
  heightCtx.imageSmoothingEnabled = true;
  heightCtx.drawImage(heightWork, 0, 0, virtualSize, virtualSize, 0, 0, size, size);

  const tex = configureSeamlessSpriteTexture(canvas, repeatX, repeatY, false);
  const bumpTex = configureSeamlessBumpTexture(heightCanvas, repeatX, repeatY);
  floorSpriteTexCache.set(key, tex);
  floorSpriteTexCache.set(bumpKey, bumpTex);
  return { color: tex, bump: bumpTex };
}

export function getCityCobbleFloorSpriteTexture(
  campaignIndex: number,
  timeOfDay: 0 | 1 | 2,
  repeatX = 22,
  repeatY = 22
): THREE.CanvasTexture {
  return buildCityCobbleFloorTextures(campaignIndex, timeOfDay, repeatX, repeatY).color;
}

export function getCityCobbleFloorBumpTexture(
  campaignIndex: number,
  timeOfDay: 0 | 1 | 2,
  repeatX = 22,
  repeatY = 22
): THREE.CanvasTexture {
  return buildCityCobbleFloorTextures(campaignIndex, timeOfDay, repeatX, repeatY).bump;
}

interface CityGroundPalette {
  base: string;
  light: string;
  dark: string;
  sand: string;
  pebble: string;
  grass: string;
}

function getCityGroundPalette(timeOfDay: 0 | 1 | 2): CityGroundPalette {
  if (timeOfDay === 2) {
    return {
      base: '#3f3a2e',
      light: '#4f4a3a',
      dark: '#2f2b22',
      sand: '#5a5342',
      pebble: '#5f5a50',
      grass: '#3f4a2c',
    };
  }
  if (timeOfDay === 1) {
    return {
      base: '#8a5c38',
      light: '#a3744a',
      dark: '#6a4228',
      sand: '#b98a58',
      pebble: '#8a8072',
      grass: '#5f5a2c',
    };
  }
  return {
    base: '#8a6a42',
    light: '#a37f50',
    dark: '#6a4f31',
    sand: '#b8935e',
    pebble: '#9a9184',
    grass: '#6f6b3c',
  };
}

/**
 * Suelo base HD-2D de tierra y arena para la Ciudadela (512x512 seamless).
 * Aporta el terreno cálido sobre el que destacan las calzadas de piedra.
 */
function buildCityGroundTextures(
  campaignIndex: number,
  timeOfDay: 0 | 1 | 2,
  repeatX: number,
  repeatY: number
): CityFloorSpritePair {
  const key = `city_ground_${campaignIndex}_${timeOfDay}_${repeatX}_${repeatY}`;
  const bumpKey = `city_ground_bump_${campaignIndex}_${timeOfDay}_${repeatX}_${repeatY}`;
  const cached = floorSpriteTexCache.get(key);
  const cachedBump = floorSpriteTexCache.get(bumpKey);
  if (cached && cachedBump) return { color: cached, bump: cachedBump };
  if (cached) {
    floorSpriteTexCache.delete(key);
  }

  const size = 512;
  const px = 4;
  const virtualSize = size / px;
  const work = document.createElement('canvas');
  work.width = virtualSize;
  work.height = virtualSize;
  const ctx = work.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  const pal = getCityGroundPalette(timeOfDay);
  const seed = 2001 + campaignIndex * 37;
  ctx.fillStyle = pal.base;
  ctx.fillRect(0, 0, virtualSize, virtualSize);

  // Parches grandes de tierra clara y oscura.
  for (let i = 0; i < 12; i++) {
    const centerX = seededHash(i, 1, seed) * virtualSize;
    const centerY = seededHash(i, 2, seed + 16) * virtualSize;
    const radiusX = 8 + seededHash(i, 3, seed + 26) * 26;
    const radiusY = 6 + seededHash(i, 4, seed + 38) * 20;
    const isLight = seededHash(i, 5, seed + 52) > 0.5;
    fillWrappedEllipse(
      ctx,
      virtualSize,
      centerX,
      centerY,
      radiusX,
      radiusY,
      isLight ? pal.light : pal.dark,
      0.16 + seededHash(i, 6, seed + 62) * 0.16
    );
  }

  // Vetas de arena más clara.
  for (let i = 0; i < 10; i++) {
    fillWrappedEllipse(
      ctx,
      virtualSize,
      seededHash(i, 21, seed + 100) * virtualSize,
      seededHash(i, 22, seed + 110) * virtualSize,
      5 + seededHash(i, 23, seed + 128) * 14,
      3 + seededHash(i, 24, seed + 136) * 8,
      pal.sand,
      0.12 + seededHash(i, 25, seed + 142) * 0.12
    );
  }

  // Grano fino de arena.
  for (let i = 0; i < 1600; i++) {
    const x = Math.floor(seededHash(i, 11, seed + 300) * virtualSize);
    const y = Math.floor(seededHash(i, 12, seed + 310) * virtualSize);
    const tone = seededHash(i, 13, seed + 318);
    ctx.fillStyle = tone < 0.4 ? pal.dark : tone < 0.75 ? pal.light : pal.sand;
    ctx.fillRect(x, y, 1, 1);
  }

  // Piedritas sueltas con su sombra.
  for (let i = 0; i < 24; i++) {
    const x = Math.floor(seededHash(i, 31, seed + 400) * virtualSize);
    const y = Math.floor(seededHash(i, 32, seed + 410) * virtualSize);
    const stoneSize = 1 + Math.floor(seededHash(i, 33, seed + 412) * 2);
    fillWrappedPxRect(ctx, virtualSize, x, y, stoneSize + 1, stoneSize + 1, '#4f4436');
    fillWrappedPxRect(ctx, virtualSize, x, y, stoneSize, stoneSize, pal.pebble);
  }

  // Piedras medianas.
  for (let i = 0; i < 6; i++) {
    const x = Math.floor(seededHash(i, 41, seed + 500) * virtualSize);
    const y = Math.floor(seededHash(i, 42, seed + 510) * virtualSize);
    const radius = 2 + Math.floor(seededHash(i, 43, seed + 512) * 2);
    fillWrappedEllipse(ctx, virtualSize, x, y + 1, radius + 1, radius * 0.7 + 1, '#4a4034', 0.55);
    fillWrappedEllipse(ctx, virtualSize, x, y, radius, radius * 0.7, pal.pebble, 0.9);
  }

  // Hierba seca.
  for (let i = 0; i < 54; i++) {
    const x = seededHash(i, 51, seed + 600) * virtualSize;
    const y = seededHash(i, 52, seed + 610) * virtualSize;
    const lean = (seededHash(i, 53, seed + 616) - 0.5) * 4;
    strokeWrappedLine(
      ctx,
      virtualSize,
      x,
      y,
      x + lean,
      y - 2 - seededHash(i, 54, seed + 620) * 3,
      pal.grass,
      0.45,
      1
    );
  }

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const out = canvas.getContext('2d')!;
  out.imageSmoothingEnabled = false;
  out.drawImage(work, 0, 0, virtualSize, virtualSize, 0, 0, size, size);

  const heightCanvas = buildHeightCanvasFromSprite(work, virtualSize, size);
  const tex = configureSeamlessSpriteTexture(canvas, repeatX, repeatY, false);
  const bumpTex = configureSeamlessBumpTexture(heightCanvas, repeatX, repeatY);
  floorSpriteTexCache.set(key, tex);
  floorSpriteTexCache.set(bumpKey, bumpTex);
  return { color: tex, bump: bumpTex };
}

export function getCityGroundSpriteTexture(
  campaignIndex: number,
  timeOfDay: 0 | 1 | 2,
  repeatX = 22,
  repeatY = 22
): THREE.CanvasTexture {
  return buildCityGroundTextures(campaignIndex, timeOfDay, repeatX, repeatY).color;
}

export function getCityGroundBumpTexture(
  campaignIndex: number,
  timeOfDay: 0 | 1 | 2,
  repeatX = 22,
  repeatY = 22
): THREE.CanvasTexture {
  return buildCityGroundTextures(campaignIndex, timeOfDay, repeatX, repeatY).bump;
}

/**
 * 2. Sprite HD-2D de Calzada Real (Bulevar central y senderos entre distritos).
 */
export function getCityRoadRunnerSpriteTexture(
  campaignIndex: number,
  timeOfDay: 0 | 1 | 2,
  repeatX = 2,
  repeatY = 14
): THREE.CanvasTexture {
  const key = `city_road_${campaignIndex}_${timeOfDay}_${repeatX}_${repeatY}`;
  const cached = floorSpriteTexCache.get(key);
  if (cached) return cached;

  const size = 512;
  const px = 4;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  const pal = getCityFloorPalette(campaignIndex, timeOfDay);
  const centerRgb = hexToRgb(pal.roadCenter);
  const borderRgb = hexToRgb(pal.roadBorder);

  ctx.fillStyle = pal.mortar;
  ctx.fillRect(0, 0, size, size);

  // Cenefa izquierda y derecha de piedra tallada
  const borderW = 64;
  const rowCount = 4;
  const rowH = size / rowCount;

  for (let r = 0; r < rowCount; r++) {
    const y = r * rowH;
    // Bordillos laterales
    [0, size - borderW].forEach((bx) => {
      fillWrappedPxRect(ctx, size, bx + px, y + px, borderW - px * 2, rowH - px * 2, pal.roadBorder);
      fillWrappedPxRect(
        ctx,
        size,
        bx + px,
        y + px,
        borderW - px * 2,
        px,
        shadeRgb(borderRgb, 28)
      );
      fillWrappedPxRect(
        ctx,
        size,
        bx + px,
        y + rowH - px * 2,
        borderW - px * 2,
        px,
        shadeRgb(borderRgb, -26)
      );
      // Incrustación ornamental periódica
      if (r % 2 === 0) {
        fillWrappedPxRect(ctx, size, bx + borderW * 0.5 - px, y + rowH * 0.5 - px, px * 2, px * 2, pal.roadInlay);
      }
    });

    // Losas centrales anchas (2 columnas alternadas)
    const innerX = borderW;
    const innerW = size - borderW * 2;
    const halfInner = innerW / 2;
    const colsIn = r % 2 === 0 ? 2 : 3;
    const segW = Math.floor(innerW / colsIn);

    for (let c = 0; c < colsIn; c++) {
      const sx = innerX + c * segW;
      const sw = c === colsIn - 1 ? innerX + innerW - sx : segW;
      const h = seededHash(c + 5, r + 9, 43 + campaignIndex);
      const toneDelta = (h - 0.5) * 18;
      const slabColor = shadeRgb(centerRgb, toneDelta);

      fillWrappedPxRect(ctx, size, sx + px, y + px, sw - px * 2, rowH - px * 2, slabColor);
      fillWrappedPxRect(ctx, size, sx + px, y + px, sw - px * 2, px, shadeRgb(centerRgb, toneDelta + 22));
      fillWrappedPxRect(
        ctx,
        size,
        sx + px,
        y + rowH - px * 2,
        sw - px * 2,
        px,
        shadeRgb(centerRgb, toneDelta - 22)
      );

      // Motivo central sutil en la losa maestra
      if (r === 1 && c === 0 && halfInner > 0) {
        fillWrappedPxRect(ctx, size, sx + sw - px * 3, y + rowH * 0.5 - px, px * 2, px * 2, shadeRgb(centerRgb, 14));
      }
    }
  }

  // Línea rúnica discontinua sutil en los bordes interiores
  for (let y = 0; y < size; y += 32) {
    fillWrappedPxRect(ctx, size, borderW - px, y + 8, px, 16, pal.roadInlay);
    fillWrappedPxRect(ctx, size, size - borderW, y + 8, px, 16, pal.roadInlay);
  }

  const tex = configureSeamlessSpriteTexture(canvas, repeatX, repeatY, false);
  floorSpriteTexCache.set(key, tex);
  return tex;
}

/**
 * 3. Gran Sprite Circular de Medallón Rúnico para la Plaza Central (512x512 transparente).
 */
export function getCityPlazaMedallionSpriteTexture(timeOfDay: 0 | 1 | 2): THREE.CanvasTexture {
  const key = `city_plaza_medallion_${timeOfDay}`;
  const cached = floorSpriteTexCache.get(key);
  if (cached) return cached;

  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, size, size);

  const cx = size / 2;
  const cy = size / 2;

  const stoneBase = timeOfDay === 2 ? '#1e293b' : timeOfDay === 1 ? '#574236' : '#4a3d36';
  const stoneRim = timeOfDay === 2 ? '#334155' : timeOfDay === 1 ? '#7c5d49' : '#736053';
  const accentGold = timeOfDay === 2 ? '#38bdf8' : '#f59e0b';
  const accentCyan = timeOfDay === 2 ? '#7dd3fc' : '#38bdf8';

  // Anillo exterior de losas radiales
  ctx.beginPath();
  ctx.arc(cx, cy, 244, 0, Math.PI * 2);
  ctx.fillStyle = stoneBase;
  ctx.fill();

  ctx.lineWidth = 10;
  ctx.strokeStyle = '#0f172a';
  ctx.stroke();

  // Segmentos radiales en 16 divisiones estilo mosaico sprite
  const sectors = 16;
  for (let i = 0; i < sectors; i++) {
    const a0 = (i * Math.PI * 2) / sectors;
    const a1 = ((i + 1) * Math.PI * 2) / sectors;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a0) * 140, cy + Math.sin(a0) * 140);
    ctx.arc(cx, cy, 232, a0, a1);
    ctx.lineTo(cx + Math.cos(a1) * 140, cy + Math.sin(a1) * 140);
    ctx.closePath();
    ctx.fillStyle = i % 2 === 0 ? stoneRim : stoneBase;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#1e293b';
    ctx.stroke();
  }

  // Aro dorado/celeste concéntrico
  ctx.beginPath();
  ctx.arc(cx, cy, 224, 0, Math.PI * 2);
  ctx.lineWidth = 5;
  ctx.strokeStyle = accentGold;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, 144, 0, Math.PI * 2);
  ctx.fillStyle = timeOfDay === 2 ? '#0f172a' : '#262938';
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = accentGold;
  ctx.stroke();

  // Estrella rúnica de 7 puertas
  ctx.save();
  ctx.strokeStyle = accentCyan;
  ctx.lineWidth = 4;
  ctx.beginPath();
  for (let i = 0; i < 7; i++) {
    const a1 = (i * Math.PI * 2) / 7 - Math.PI / 2;
    const a2 = (((i + 2) % 7) * Math.PI * 2) / 7 - Math.PI / 2;
    ctx.moveTo(cx + Math.cos(a1) * 130, cy + Math.sin(a1) * 130);
    ctx.lineTo(cx + Math.cos(a2) * 130, cy + Math.sin(a2) * 130);
  }
  ctx.stroke();

  // Puntos cardinales en píxeles gruesos
  for (let i = 0; i < 7; i++) {
    const a = (i * Math.PI * 2) / 7 - Math.PI / 2;
    const rx = Math.round((cx + Math.cos(a) * 184) / 4) * 4;
    const ry = Math.round((cy + Math.sin(a) * 184) / 4) * 4;
    ctx.fillStyle = accentGold;
    ctx.fillRect(rx - 6, ry - 6, 12, 12);
    ctx.fillStyle = accentCyan;
    ctx.fillRect(rx - 2, ry - 2, 4, 4);
  }
  ctx.restore();

  const tex = configureSeamlessSpriteTexture(canvas, 1, 1, true);
  floorSpriteTexCache.set(key, tex);
  return tex;
}

/**
 * 4. Sprites decorativos planos para el suelo de la ciudad (4 variantes HD-2D transparentes).
 */
export function getCityGroundDecalTexture(
  variant: 0 | 1 | 2 | 3,
  timeOfDay: 0 | 1 | 2
): THREE.CanvasTexture {
  const key = `city_decal_${variant}_${timeOfDay}`;
  const cached = floorSpriteTexCache.get(key);
  if (cached) return cached;

  const size = 128;
  const px = 4;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, size, size);

  const p = (gx: number, gy: number, gw: number, gh: number, color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(gx * px, gy * px, gw * px, gh * px);
  };

  if (variant === 0) {
    // Losa rúnica grabada en la calle
    p(7, 7, 18, 18, 'rgba(15,23,42,0.72)');
    p(8, 8, 16, 16, timeOfDay === 2 ? '#1e293b' : '#574840');
    p(9, 9, 14, 1, '#94a3b8');
    p(14, 11, 4, 1, timeOfDay === 2 ? '#38bdf8' : '#f59e0b');
    p(12, 13, 8, 1, timeOfDay === 2 ? '#38bdf8' : '#f59e0b');
    p(15, 11, 2, 10, timeOfDay === 2 ? '#38bdf8' : '#f59e0b');
    p(13, 19, 6, 1, timeOfDay === 2 ? '#38bdf8' : '#f59e0b');
  } else if (variant === 1) {
    // Grieta con brotes de musgo/hierba entre adoquines
    const mossDark = timeOfDay === 2 ? '#115e59' : '#365314';
    const mossBright = timeOfDay === 2 ? '#2dd4bf' : '#65a30d';
    p(8, 15, 6, 1, 'rgba(10,10,14,0.65)');
    p(13, 16, 7, 1, 'rgba(10,10,14,0.65)');
    p(19, 14, 4, 1, 'rgba(10,10,14,0.65)');
    p(9, 13, 3, 2, mossDark);
    p(10, 12, 2, 1, mossBright);
    p(15, 14, 3, 2, mossDark);
    p(16, 13, 1, 1, mossBright);
    p(20, 12, 2, 2, mossDark);
  } else if (variant === 2) {
    // Guijarros y piedras sueltas
    const stDark = timeOfDay === 2 ? '#1e293b' : '#443832';
    const stLight = timeOfDay === 2 ? '#475569' : '#786559';
    p(9, 12, 4, 3, stDark);
    p(9, 12, 3, 1, stLight);
    p(16, 17, 5, 3, stDark);
    p(16, 17, 4, 1, stLight);
    p(11, 20, 3, 2, stDark);
    p(11, 20, 2, 1, stLight);
    p(21, 11, 3, 2, stDark);
    p(21, 11, 2, 1, stLight);
  } else {
    // Hojas caídas doradas / cenizas astrales
    const leafA = timeOfDay === 2 ? '#38bdf8' : '#d97706';
    const leafB = timeOfDay === 2 ? '#a855f7' : '#f59e0b';
    p(9, 10, 2, 1, leafA);
    p(10, 11, 2, 1, leafB);
    p(18, 13, 2, 1, leafB);
    p(19, 14, 1, 1, leafA);
    p(13, 19, 2, 1, leafA);
    p(14, 20, 2, 1, leafB);
    p(21, 20, 2, 1, leafA);
  }

  const tex = configureSeamlessSpriteTexture(canvas, 1, 1, true);
  floorSpriteTexCache.set(key, tex);
  return tex;
}

/**
 * 5. Sprite HD-2D de Piso de Mármol Púrpura Arcano para la Tienda de Solomon.
 */
export function getShopFloorSpriteTexture(repeatX = 10, repeatY = 10): THREE.CanvasTexture {
  const key = `shop_floor_${repeatX}_${repeatY}`;
  const cached = floorSpriteTexCache.get(key);
  if (cached) return cached;

  const size = 512;
  const px = 4;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  ctx.fillStyle = '#0e071a';
  ctx.fillRect(0, 0, size, size);

  const tiles = 4;
  const tileSize = size / tiles;
  for (let r = 0; r < tiles; r++) {
    for (let c = 0; c < tiles; c++) {
      const isAlt = (r + c) % 2 === 0;
      const baseHex = isAlt ? '#23123f' : '#180c2c';
      const rgb = hexToRgb(baseHex);
      const x = c * tileSize;
      const y = r * tileSize;

      fillWrappedPxRect(ctx, size, x + px, y + px, tileSize - px * 2, tileSize - px * 2, baseHex);
      fillWrappedPxRect(ctx, size, x + px, y + px, tileSize - px * 2, px, shadeRgb(rgb, 24));
      fillWrappedPxRect(ctx, size, x + px, y + px, px, tileSize - px * 2, shadeRgb(rgb, 18));
      fillWrappedPxRect(
        ctx,
        size,
        x + px,
        y + tileSize - px * 2,
        tileSize - px * 2,
        px,
        shadeRgb(rgb, -16)
      );

      // Estrella arcana en esquinas de intersección y veta de mármol
      fillWrappedPxRect(ctx, size, x - px, y - px, px * 2, px * 2, '#d97706');
      if (isAlt) {
        fillWrappedPxRect(ctx, size, x + tileSize * 0.45, y + tileSize * 0.45, px * 2, px * 2, '#7e22ce');
      } else {
        fillWrappedPxRect(ctx, size, x + px * 6, y + px * 8, px * 5, px, '#3b1c63');
        fillWrappedPxRect(ctx, size, x + px * 10, y + px * 9, px * 4, px, '#2e154f');
      }
    }
  }

  const tex = configureSeamlessSpriteTexture(canvas, repeatX, repeatY, false);
  floorSpriteTexCache.set(key, tex);
  return tex;
}

/**
 * 6. Sprite HD-2D de Tablones de Roble Envejecido para la Taberna.
 */
export function getTavernFloorSpriteTexture(repeatX = 9, repeatY = 9): THREE.CanvasTexture {
  const key = `tavern_floor_${repeatX}_${repeatY}`;
  const cached = floorSpriteTexCache.get(key);
  if (cached) return cached;

  const size = 512;
  const px = 4;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  ctx.fillStyle = '#140804';
  ctx.fillRect(0, 0, size, size);

  const plankRows = 8;
  const plankH = size / plankRows;
  const plankCols = 2;
  const plankW = size / plankCols;
  const woodShades = ['#3d1d0e', '#462212', '#35190c', '#4d2614'];

  for (let r = 0; r < plankRows; r++) {
    const offset = (r % 2) * (plankW * 0.5);
    for (let c = 0; c < plankCols; c++) {
      const h = seededHash(c, r, 509);
      const baseHex = woodShades[Math.floor(h * woodShades.length) % woodShades.length];
      const rgb = hexToRgb(baseHex);
      const x = c * plankW + offset;
      const y = r * plankH;

      fillWrappedPxRect(ctx, size, x + px, y + px, plankW - px * 2, plankH - px * 2, baseHex);
      fillWrappedPxRect(ctx, size, x + px, y + px, plankW - px * 2, px, shadeRgb(rgb, 18));
      fillWrappedPxRect(ctx, size, x + px, y + plankH - px * 2, plankW - px * 2, px, shadeRgb(rgb, -18));

      // Vetas de madera
      fillWrappedPxRect(ctx, size, x + px * 5, y + px * 4, px * 14, px, shadeRgb(rgb, -10));
      fillWrappedPxRect(ctx, size, x + px * 22, y + px * 8, px * 12, px, shadeRgb(rgb, 10));

      // Clavos de hierro forjado en los extremos del tablón
      fillWrappedPxRect(ctx, size, x + px * 3, y + px * 3, px, px, '#1c1917');
      fillWrappedPxRect(ctx, size, x + px * 3, y + plankH - px * 4, px, px, '#1c1917');
      fillWrappedPxRect(ctx, size, x + plankW - px * 4, y + px * 3, px, px, '#1c1917');
      fillWrappedPxRect(ctx, size, x + plankW - px * 4, y + plankH - px * 4, px, px, '#1c1917');
    }
  }

  const tex = configureSeamlessSpriteTexture(canvas, repeatX, repeatY, false);
  floorSpriteTexCache.set(key, tex);
  return tex;
}

/**
 * 7. Sprite HD-2D de Entarimado Noble de Roble para las 12 Casas.
 */
export function getHouseFloorSpriteTexture(repeatX = 6, repeatY = 5): THREE.CanvasTexture {
  const key = `house_floor_${repeatX}_${repeatY}`;
  const cached = floorSpriteTexCache.get(key);
  if (cached) return cached;

  const size = 512;
  const px = 4;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  ctx.fillStyle = '#3b2106';
  ctx.fillRect(0, 0, size, size);

  const plankRows = 8;
  const plankH = size / plankRows;
  const plankCols = 2;
  const plankW = size / plankCols;
  const woodShades = ['#854d0e', '#925612', '#78440c', '#9c5c16'];

  for (let r = 0; r < plankRows; r++) {
    const offset = (r % 2) * (plankW * 0.45);
    for (let c = 0; c < plankCols; c++) {
      const h = seededHash(c + 3, r + 5, 712);
      const baseHex = woodShades[Math.floor(h * woodShades.length) % woodShades.length];
      const rgb = hexToRgb(baseHex);
      const x = c * plankW + offset;
      const y = r * plankH;

      fillWrappedPxRect(ctx, size, x + px, y + px, plankW - px * 2, plankH - px * 2, baseHex);
      fillWrappedPxRect(ctx, size, x + px, y + px, plankW - px * 2, px, shadeRgb(rgb, 24));
      fillWrappedPxRect(ctx, size, x + px, y + plankH - px * 2, plankW - px * 2, px, shadeRgb(rgb, -20));
      fillWrappedPxRect(ctx, size, x + px * 8, y + px * 5, px * 16, px, shadeRgb(rgb, 12));
      fillWrappedPxRect(ctx, size, x + px * 18, y + px * 9, px * 10, px, shadeRgb(rgb, -12));
    }
  }

  const tex = configureSeamlessSpriteTexture(canvas, repeatX, repeatY, false);
  floorSpriteTexCache.set(key, tex);
  return tex;
}

/**
 * 8. Sprite HD-2D de Basalto Volcánico para el Gran Coliseo.
 */
export function getColiseumFloorSpriteTexture(repeatX = 10, repeatY = 10): THREE.CanvasTexture {
  const key = `coliseum_floor_${repeatX}_${repeatY}`;
  const cached = floorSpriteTexCache.get(key);
  if (cached) return cached;

  const size = 512;
  const px = 4;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  ctx.fillStyle = '#090305';
  ctx.fillRect(0, 0, size, size);

  const tiles = 6;
  const tileSize = size / tiles;
  const stones = ['#1e0a0b', '#270d0e', '#180708', '#2c1112'];

  for (let r = 0; r < tiles; r++) {
    const off = (r % 2) * (tileSize * 0.5);
    for (let c = 0; c < tiles; c++) {
      const h = seededHash(c, r, 991);
      const baseHex = stones[Math.floor(h * stones.length) % stones.length];
      const rgb = hexToRgb(baseHex);
      const x = c * tileSize + off;
      const y = r * tileSize;

      fillWrappedPxRect(ctx, size, x + px, y + px, tileSize - px * 2, tileSize - px * 2, baseHex);
      fillWrappedPxRect(ctx, size, x + px, y + px, tileSize - px * 2, px, shadeRgb(rgb, 18));
      fillWrappedPxRect(ctx, size, x + px, y + tileSize - px * 2, tileSize - px * 2, px, shadeRgb(rgb, -14));

      if (h > 0.72) {
        // Grieta tenue de calor volcánico
        fillWrappedPxRect(ctx, size, x + px * 5, y + px * 7, px * 4, px, '#7f1d1d');
      }
    }
  }

  const tex = configureSeamlessSpriteTexture(canvas, repeatX, repeatY, false);
  floorSpriteTexCache.set(key, tex);
  return tex;
}

/**
 * 8b. Sprite HD-2D del Círculo de Arena Central del Coliseo (512x512 transparente).
 */
export function getColiseumSandRingSpriteTexture(): THREE.CanvasTexture {
  const key = 'coliseum_sand_ring';
  const cached = floorSpriteTexCache.get(key);
  if (cached) return cached;

  const size = 512;
  const px = 4;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, size, size);

  const cx = size / 2;
  const cy = size / 2;

  ctx.beginPath();
  ctx.arc(cx, cy, 248, 0, Math.PI * 2);
  ctx.fillStyle = '#3a1c12';
  ctx.fill();
  ctx.lineWidth = 10;
  ctx.strokeStyle = '#78350f';
  ctx.stroke();

  // Grano pixelado de arena compactada
  for (let y = 12; y < size - 12; y += px) {
    for (let x = 12; x < size - 12; x += px) {
      const dist = Math.hypot(x - cx, y - cy);
      if (dist > 236) continue;
      const h = seededHash(x / px, y / px, 404);
      if (h > 0.76) {
        ctx.fillStyle = h > 0.89 ? '#52291a' : '#29120b';
        ctx.fillRect(x, y, px, px);
      }
    }
  }

  // Círculo rúnico central de combate
  ctx.beginPath();
  ctx.arc(cx, cy, 178, 0, Math.PI * 2);
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(245, 158, 11, 0.55)';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, 98, 0, Math.PI * 2);
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(239, 68, 68, 0.55)';
  ctx.stroke();

  const tex = configureSeamlessSpriteTexture(canvas, 1, 1, true);
  floorSpriteTexCache.set(key, tex);
  return tex;
}

/**
 * 9. Sprite HD-2D de Alfombra Ceremonial tejida con bordes dorados y flecos.
 */
export function getCarpetSpriteTexture(
  primaryColor: string,
  trimColor = '#f59e0b'
): THREE.CanvasTexture {
  const key = `carpet_spr_${primaryColor}_${trimColor}`;
  const cached = floorSpriteTexCache.get(key);
  if (cached) return cached;

  const w = 256;
  const h = 512;
  const px = 4;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, w, h);

  const baseRgb = hexToRgb(primaryColor);

  // Flecos en los extremos norte y sur
  for (let x = 20; x < w - 20; x += px * 2) {
    ctx.fillStyle = trimColor;
    ctx.fillRect(x, 0, px, 14);
    ctx.fillRect(x, h - 14, px, 14);
  }

  // Cuerpo de la alfombra
  ctx.fillStyle = primaryColor;
  ctx.fillRect(12, 12, w - 24, h - 24);

  // Trama sutil textil
  for (let y = 16; y < h - 16; y += px * 2) {
    for (let x = 16; x < w - 16; x += px * 2) {
      if (((x + y) / (px * 2)) % 2 === 0) {
        ctx.fillStyle = shadeRgb(baseRgb, 14);
        ctx.fillRect(x, y, px, px);
      }
    }
  }

  // Marcos dorados
  ctx.lineWidth = 8;
  ctx.strokeStyle = trimColor;
  ctx.strokeRect(20, 20, w - 40, h - 40);

  ctx.lineWidth = 4;
  ctx.strokeStyle = shadeRgb(baseRgb, -28);
  ctx.strokeRect(32, 32, w - 64, h - 64);

  // Medallones romboidales centrales
  const cx = w / 2;
  [120, 256, 392].forEach((cy) => {
    ctx.fillStyle = trimColor;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 28);
    ctx.lineTo(cx + 28, cy);
    ctx.lineTo(cx, cy + 28);
    ctx.lineTo(cx - 28, cy);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = shadeRgb(baseRgb, 26);
    ctx.beginPath();
    ctx.moveTo(cx, cy - 16);
    ctx.lineTo(cx + 16, cy);
    ctx.lineTo(cx, cy + 16);
    ctx.lineTo(cx - 16, cy);
    ctx.closePath();
    ctx.fill();
  });

  const tex = configureSeamlessSpriteTexture(canvas, 1, 1, true);
  floorSpriteTexCache.set(key, tex);
  return tex;
}

/**
 * 10. Sprite HD-2D de Baldosa Hexagonal Rúnica para el Tablero de Combate.
 */
export function getHexFloorSpriteTexture(timeOfDay: 0 | 1 | 2): THREE.CanvasTexture {
  const key = `hex_tile_sprite_${timeOfDay}`;
  const cached = floorSpriteTexCache.get(key);
  if (cached) return cached;

  const size = 512;
  const px = 4;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  const baseFill = timeOfDay === 1 ? '#29221d' : timeOfDay === 2 ? '#161f30' : '#1e2738';
  const baseRgb = hexToRgb(baseFill);
  ctx.fillStyle = baseFill;
  ctx.fillRect(0, 0, size, size);

  // Grano pixelado HD-2D sobre el hexágono
  for (let y = 0; y < size; y += px) {
    for (let x = 0; x < size; x += px) {
      const h = seededHash(x / px, y / px, 613 + timeOfDay);
      if (h > 0.72) {
        ctx.fillStyle = shadeRgb(baseRgb, h > 0.86 ? 16 : -14);
        ctx.fillRect(x, y, px, px);
      }
    }
  }

  const cx = size / 2;
  const cy = size / 2;
  const rad = size * 0.44;

  ctx.save();
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const angle = (Math.PI / 3) * i + Math.PI / 6;
    const x = cx + rad * Math.cos(angle);
    const y = cy + rad * Math.sin(angle);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.lineWidth = 16;
  ctx.strokeStyle = '#090e17';
  ctx.stroke();

  ctx.lineWidth = 6;
  ctx.strokeStyle = timeOfDay === 1 ? '#f59e0b' : '#38bdf8';
  ctx.stroke();

  // Anillo interior y glifos cardinales
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.23, 0, Math.PI * 2);
  ctx.lineWidth = 4;
  ctx.strokeStyle = timeOfDay === 1 ? 'rgba(251, 191, 36, 0.5)' : 'rgba(56, 189, 248, 0.48)';
  ctx.stroke();

  for (let i = 0; i < 6; i++) {
    const angle = (Math.PI / 3) * i + Math.PI / 6;
    const rx = Math.round((cx + Math.cos(angle) * size * 0.31) / px) * px;
    const ry = Math.round((cy + Math.sin(angle) * size * 0.31) / px) * px;
    ctx.fillStyle = timeOfDay === 1 ? '#fbbf24' : '#7dd3fc';
    ctx.fillRect(rx - px, ry - px, px * 2, px * 2);
  }
  ctx.restore();

  const tex = configureSeamlessSpriteTexture(canvas, 1, 1, true);
  floorSpriteTexCache.set(key, tex);
  return tex;
}

export function disposeFloorSpriteResources(): void {
  floorSpriteTexCache.forEach((tex) => {
    try {
      tex.dispose();
    } catch (_) {}
  });
  floorSpriteTexCache.clear();
}
