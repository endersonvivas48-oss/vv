import { optimizeCandidateUrls } from './imageOptimizer';
import {
  MAIN_CDN as MAIN_REPO_CDN,
  MAIN_RAW as MAIN_REPO_RAW,
  orderRemoteAndLocalCandidates,
} from './assetSources';
import { getLocalAssetCandidates } from './localAssetManifest';

const COLISEUM_CONFIRMED: Record<'GENERAL' | 'NORMAL' | 'HEROIC' | 'NIGHTMARE', string> = {
  GENERAL: 'coliseo_fondo.webp',
  NORMAL: 'coliseo_normal.webp',
  HEROIC: 'coliseo_heroico.webp',
  NIGHTMARE: 'coliseo_pesadilla.webp',
};

export function autoDiscoverColiseumRepoFiles(): void {}

export function getColiseumImageCandidateUrls(
  type: 'GENERAL' | 'NORMAL' | 'HEROIC' | 'NIGHTMARE'
): string[] {
  const cacheKey = `coli_bg_${type}`;
  const file = COLISEUM_CONFIRMED[type] || 'coliseo_fondo.webp';
  const localUrls = getLocalAssetCandidates(cacheKey, `coliseo/${file}`, file);

  const remoteUrls: string[] = [
    `${MAIN_REPO_CDN}/${file}`,
    `${MAIN_REPO_RAW}/${file}`,
  ];

  return optimizeCandidateUrls(cacheKey, orderRemoteAndLocalCandidates(remoteUrls, localUrls));
}
