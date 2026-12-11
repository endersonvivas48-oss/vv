import { useMemo } from 'react';
import { MAIN_CDN, MAIN_RAW, orderRemoteAndLocalCandidates } from './assetSources';
import { getLocalAssetCandidates } from './localAssetManifest';
import { resolveNpcSpriteProfile, resolveNpcSpriteProfileBySpeaker } from './npcSpriteRegistry';

function normalizePortraitToken(raw: string): string {
  return (raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

const EXACT_NPC_PORTRAIT_FILES: Record<string, string | null> = {
  guide_arena: 'herald_valerius.webp',
  valerius: 'herald_valerius.webp',
  guide_shop: 'custodio_eldrin.webp',
  eldrin: 'custodio_eldrin.webp',
  guide_forge: 'aprendiz_borin.webp',
  borin: 'aprendiz_borin.webp',
  guide_tavern: 'gladiador_brom.webp',
  barkeeper_brom: 'gladiador_brom.webp',
  brom: 'gladiador_brom.webp',
  cit_blacksmith: 'herrero_darren.webp',
  darren: 'herrero_darren.webp',
  cit_scholar: 'erudita_selene.webp',
  selene: 'erudita_selene.webp',
  cit_bard: 'bardo_alistair.webp',
  alistair: 'bardo_alistair.webp',
  cit_night_guard: 'vaelor.webp',
  vaelor: 'vaelor.webp',
  chapel_aldous: 'gladiador_aldous.webp',
  hermano_aldous: 'gladiador_aldous.webp',
  cit_guard_north_w: 'aldric.webp',
  aldric: 'aldric.webp',
  cit_guard_north_e: 'garran.webp',
  garran: 'garran.webp',
  cit_guard_south_w: 'marcus.webp',
  marcus: 'marcus.webp',
  cit_guard_south_e: 'corvin.webp',
  corvin: 'corvin.webp',
  hunter_valen: 'gladiador_valen.webp',
  valen: 'gladiador_valen.webp',
  gambler_darek: 'gladiador_darek.webp',
  darek: 'gladiador_darek.webp',
  minstrel_lyra: 'gladiador_lyra.webp',
  lyra: 'gladiador_lyra.webp',
  merchant_solomon: 'solomon.webp',
  solomon: 'solomon.webp',
  gem_collector_silas: 'silas_joyero.webp',
  silas_joyero: 'silas_joyero.webp',
  apprentice_milo: 'gladiador_milo.webp',
  milo: 'gladiador_milo.webp',
  blacksmith_vulkan: 'gladiador_vulkan.webp',
  vulkan: 'gladiador_vulkan.webp',
  runesmith_brant: 'gladiador_brant.webp',
  brant: 'gladiador_brant.webp',
  smelter_tarek: 'gladiador_tarek.webp',
  tarek: 'gladiador_tarek.webp',
  arena_herald: 'gladiador_heraldo_maximo.webp',
  heraldo: 'gladiador_heraldo_maximo.webp',
  gladiator_brutus: 'gladiador_brutus.webp',
  brutus: 'gladiador_brutus.webp',
  coliseum_warden: 'gladiador_guardian_foso.webp',
  guardian_foso: 'gladiador_guardian_foso.webp',
  house_1: 'gladiador_maestro_roderic.webp',
  roderic: 'gladiador_maestro_roderic.webp',
  house_2: 'gladiador_sabio_vaelin.webp',
  vaelin: 'gladiador_sabio_vaelin.webp',
  house_3: 'gladiador_alquimista_caelen.webp',
  caelen: 'gladiador_alquimista_caelen.webp',
  house_4: 'gladiador_orfebre_darian.webp',
  orfebre_darian: 'gladiador_orfebre_darian.webp',
  house_5: 'gladiador_comandante_theron.webp',
  theron: 'gladiador_comandante_theron.webp',
  house_6: 'gladiador_senescal_alistair.webp',
  senescal_alistair: 'gladiador_senescal_alistair.webp',
  house_7: 'gladiador_hechicera_morgana.webp',
  morgana: 'gladiador_hechicera_morgana.webp',
  house_8: 'garrick_intendente.webp',
  garrick_intendente: 'garrick_intendente.webp',
  house_9: 'gladiador_inquisidor_malakar.webp',
  inquisidor_malakar: 'gladiador_inquisidor_malakar.webp',
  house_10: 'gladiador_cronista_aldous.webp',
  cronista_aldous: 'gladiador_cronista_aldous.webp',
  house_11: 'gladiador_sargento_torin.webp',
  torin: 'gladiador_sargento_torin.webp',
  house_12: 'gladiador_monje_zephyr.webp',
  monje_zephyr: 'gladiador_monje_zephyr.webp',
};

export function getInteriorNpcPortraitUrls(opts: {
  id: string;
  name: string;
  extraTokens?: string[];
  extraUrls?: string[];
}): string[] {
  const normId = normalizePortraitToken(opts.id);
  const prof = resolveNpcSpriteProfile(opts.id, opts.id) || resolveNpcSpriteProfileBySpeaker(opts.name);
  const slug = prof ? normalizePortraitToken(prof.spriteSlug) : '';

  const lookupKeys = [
    normId,
    slug,
    ...(opts.extraTokens || []).map(normalizePortraitToken),
  ].filter(Boolean);

  for (const key of lookupKeys) {
    if (key in EXACT_NPC_PORTRAIT_FILES) {
      const exactFile = EXACT_NPC_PORTRAIT_FILES[key];
      if (!exactFile) return [];
      const urls = [
        ...(opts.extraUrls || []),
        `${MAIN_CDN}/${exactFile}`,
        `${MAIN_RAW}/${exactFile}`,
      ];
      const localUrls = getLocalAssetCandidates(`portrait_${key}`, exactFile);
      return orderRemoteAndLocalCandidates(urls, localUrls);
    }
  }

  if (opts.extraUrls && opts.extraUrls.length > 0) {
    return opts.extraUrls;
  }

  const fallbackToken = slug || normId;
  if (!fallbackToken) return [];
  return [
    `${MAIN_CDN}/${fallbackToken}.webp`,
    `${MAIN_RAW}/${fallbackToken}.webp`,
  ];
}

export function useResolvedDialoguePortraitUrls(
  speaker: string,
  baseCandidates: string[]
): string[] {
  const baseKey = baseCandidates.join('|');

  return useMemo(() => {
    if (baseCandidates.length > 0) {
      return baseCandidates;
    }
    const prof = resolveNpcSpriteProfileBySpeaker(speaker);
    if (!prof) return [];
    const exactFile = EXACT_NPC_PORTRAIT_FILES[normalizePortraitToken(prof.spriteSlug)];
    if (!exactFile) return [];
    return [
      `${MAIN_CDN}/${exactFile}`,
      `${MAIN_RAW}/${exactFile}`,
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [speaker, baseKey]);
}
