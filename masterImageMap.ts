/**
 * Mapeo y Fallback URLs para la Personalización de la Ficha Maestra y Titanes:
 * Repositorio oficial unificado: https://github.com/endersonvivas48-oss/main (.webp)
 */

import { buildCascadingAssetUrls } from './assetManager';
import { optimizeCandidateUrls } from './imageOptimizer';
import { MAIN_CDN, MAIN_RAW, orderRemoteAndLocalCandidates } from './assetSources';
import { getLocalAssetCandidates } from './localAssetManifest';

const REMOTE_BACKGROUND_URLS: string[] = [
  `${MAIN_CDN}/master_throne.webp`,
  `${MAIN_RAW}/master_throne.webp`,
];

export const MASTER_BACKGROUND_CANDIDATES: string[] = buildCascadingAssetUrls(
  'backgrounds',
  'master_throne.webp',
  REMOTE_BACKGROUND_URLS
);

const REMOTE_AVATAR_URLS: string[] = [
  `${MAIN_CDN}/master_avatar.webp`,
  `${MAIN_RAW}/master_avatar.webp`,
];

export const MASTER_AVATAR_CANDIDATES: string[] = buildCascadingAssetUrls(
  'avatars',
  'master_avatar.webp',
  REMOTE_AVATAR_URLS
);

export function getTitanAscendedCandidateUrls(): string[] {
  const localUrls = getLocalAssetCandidates('portrait_titan', 'avatars/master_avatar.webp', 'master_avatar.webp');
  const remote = [
    `${MAIN_CDN}/master_avatar.webp`,
    `${MAIN_RAW}/master_avatar.webp`,
  ];
  return optimizeCandidateUrls('portrait_titan', orderRemoteAndLocalCandidates(remote, localUrls));
}

export function getHaloCandidateUrls(colorKey: string): string[] {
  const map: Record<string, string> = {
    '#38bdf8': 'halo_celeste',
    '#fbbf24': 'halo_solar',
    '#10b981': 'halo_esmeralda',
    '#ef4444': 'halo_carmesi',
    '#a855f7': 'halo_amatista',
    '#e2e8f0': 'halo_platino',
  };

  const exactName = map[colorKey.toLowerCase()] || 'halo_celeste';
  const remoteHaloUrls: string[] = [
    `${MAIN_CDN}/${exactName}.webp`,
    `${MAIN_RAW}/${exactName}.webp`,
  ];

  return buildCascadingAssetUrls('halos', `${exactName}.webp`, remoteHaloUrls);
}
