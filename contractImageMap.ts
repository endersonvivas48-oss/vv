import { optimizeCandidateUrls } from './imageOptimizer';
import {
  MAIN_CDN as MAIN_REPO_CDN,
  MAIN_RAW as MAIN_REPO_RAW,
  orderRemoteAndLocalCandidates,
} from './assetSources';
import { getLocalAssetCandidates } from './localAssetManifest';

export type ContractMissionType =
  | 'BOARD_BG'
  | 'ASESINO'
  | 'TANQUE'
  | 'MAGO'
  | 'TRAMPERO'
  | 'CAMPEON'
  | 'DUNGEON_ABYSS'
  | 'RECRUIT_HONOR'
  | 'SHADOW_PURGE';

const CONTRACT_FILENAMES: Record<ContractMissionType, string> = {
  BOARD_BG: 'tablon_fondo',
  ASESINO: 'icono_mision_asesino',
  TANQUE: 'icono_mision_tanque',
  MAGO: 'icono_mision_mago',
  TRAMPERO: 'icono_mision_trampero',
  CAMPEON: 'icono_mision_campeon',
  DUNGEON_ABYSS: 'icono_mision_calabozo',
  RECRUIT_HONOR: 'icono_mision_recluta',
  SHADOW_PURGE: 'icono_mision_sombras',
};

export function autoDiscoverContractRepoFiles(): void {}

export function getContractImageCandidateUrls(type: ContractMissionType): string[] {
  const cacheKey = `contract_${type}`;
  const primary = CONTRACT_FILENAMES[type] || 'icono_mision_asesino';

  const remoteUrls: string[] = [
    `${MAIN_REPO_CDN}/${primary}.webp`,
    `${MAIN_REPO_RAW}/${primary}.webp`,
  ];

  const localUrls = getLocalAssetCandidates(cacheKey, `${primary}.webp`);
  return optimizeCandidateUrls(cacheKey, orderRemoteAndLocalCandidates(remoteUrls, localUrls));
}
