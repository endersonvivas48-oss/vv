import { EXACT_67_DICE_FILES, getDieImageCacheKey } from './diceImageMap';
import { CONFIRMED_ORB_FILES } from './irvbeOrbImages';
import { FORGE_MATERIALS } from './forgeSystemData';
import { EXACT_LOGRO_FILES } from './trophyImageMap';
import {
  CATALOG_CREATURES_J1,
  CATALOG_ASCENDED_TITANS,
  CATALOG_GRIMOIRE_SPELLS,
} from './gameCatalogData';
import { resolveMobileGlbUrls, isMobileOptimizationTarget } from './glbRuntimeOptimizer';
import { MAIN_CDN, MAIN_RAW, orderRemoteAndLocalCandidates } from './assetSources';
import { LOCAL_ASSET_MANIFEST, getLocalAssetCandidates } from './localAssetManifest';
import { NPC_SPRITE_PROFILES } from './npcSpriteRegistry';

export { LOCAL_ASSET_MANIFEST, getLocalAssetCandidates };

/**
 * MANIFIESTO CANÓNICO DE RUTAS REALES DE ASSETS (assetManifest.ts)
 * Centraliza los activos verificados del juego exclusivamente desde
 * https://github.com/endersonvivas48-oss/main (imágenes .webp y modelos 3D .glb).
 */

export interface AssetEntry {
  primary: string;
  fallback: string;
}

export interface AssetDownloadItem {
  id: string;
  name: string;
  urls: string[];
  type: string;
  extraCacheKeys?: string[];
}

/**
 * Tabla de rutas canónicas verificadas (.webp en repositorio main)
 */
export const ASSET_MANIFEST: Record<string, AssetEntry> = {
  // --- FONDOS Y ESCENARIOS ---
  bg_title: {
    primary: `${MAIN_CDN}/logo.webp`,
    fallback: `${MAIN_RAW}/logo.webp`,
  },
  bg_campaign_hub: {
    primary: `${MAIN_CDN}/campamento.webp`,
    fallback: `${MAIN_RAW}/campamento.webp`,
  },
  bg_coliseum: {
    primary: `${MAIN_CDN}/coliseo_fondo.webp`,
    fallback: `${MAIN_RAW}/coliseo_fondo.webp`,
  },
  bg_tavern: {
    primary: `${MAIN_CDN}/campamento.webp`,
    fallback: `${MAIN_RAW}/campamento.webp`,
  },
  bg_shop: {
    primary: `${MAIN_CDN}/solomon.webp`,
    fallback: `${MAIN_RAW}/solomon.webp`,
  },
  bg_workshop: {
    primary: `${MAIN_CDN}/fondo_taller.webp`,
    fallback: `${MAIN_RAW}/fondo_taller.webp`,
  },
  bg_save_stone: {
    primary: `${MAIN_CDN}/fondo_guardar_piedra.webp`,
    fallback: `${MAIN_RAW}/fondo_guardar_piedra.webp`,
  },

  // --- ICONOS DE MENÚ ---
  icon_audio: {
    primary: `${MAIN_CDN}/icono_audio.webp`,
    fallback: `${MAIN_RAW}/icono_audio.webp`,
  },
  icon_ficha_maestra: {
    primary: `${MAIN_CDN}/icono_ficha_maestra.webp`,
    fallback: `${MAIN_RAW}/icono_ficha_maestra.webp`,
  },
  icon_trophies: {
    primary: `${MAIN_CDN}/icono_trofeos.webp`,
    fallback: `${MAIN_RAW}/icono_trofeos.webp`,
  },
  icon_advanced_achievements: {
    primary: `${MAIN_CDN}/icono_avanzados.webp`,
    fallback: `${MAIN_RAW}/icono_avanzados.webp`,
  },
  icon_stats: {
    primary: `${MAIN_CDN}/icono_estadisticas.webp`,
    fallback: `${MAIN_RAW}/icono_estadisticas.webp`,
  },
  icon_display: {
    primary: `${MAIN_CDN}/icono_pantalla.webp`,
    fallback: `${MAIN_RAW}/icono_pantalla.webp`,
  },
  icon_save: {
    primary: `${MAIN_CDN}/icono_guardar.webp`,
    fallback: `${MAIN_RAW}/icono_guardar.webp`,
  },
  icon_camp_exit: {
    primary: `${MAIN_CDN}/icono_salir_campamento.webp`,
    fallback: `${MAIN_RAW}/icono_salir_campamento.webp`,
  },
  icon_exit: {
    primary: `${MAIN_CDN}/icono_salir.webp`,
    fallback: `${MAIN_RAW}/icono_salir.webp`,
  },

  // --- FIGURAS Y CRIATURAS J1 ---
  figure_l1: { primary: `${MAIN_CDN}/l1.webp`, fallback: `${MAIN_RAW}/l1.webp` },
  figure_l2: { primary: `${MAIN_CDN}/l2.webp`, fallback: `${MAIN_RAW}/l2.webp` },
  figure_l3: { primary: `${MAIN_CDN}/l3.webp`, fallback: `${MAIN_RAW}/l3.webp` },
  figure_l4: { primary: `${MAIN_CDN}/l4.webp`, fallback: `${MAIN_RAW}/l4.webp` },
  figure_l5: { primary: `${MAIN_CDN}/l5.webp`, fallback: `${MAIN_RAW}/l5.webp` },
  figure_l6: { primary: `${MAIN_CDN}/l6.webp`, fallback: `${MAIN_RAW}/l6.webp` },

  // --- FIGURAS Y CRIATURAS J2 / RIVALES ---
  figure_j2_l1: { primary: `${MAIN_CDN}/l1.webp`, fallback: `${MAIN_RAW}/l1.webp` },
  figure_j2_l2: { primary: `${MAIN_CDN}/l2.webp`, fallback: `${MAIN_RAW}/l2.webp` },
  figure_j2_l3: { primary: `${MAIN_CDN}/l3.webp`, fallback: `${MAIN_RAW}/l3.webp` },
  figure_j2_l4: { primary: `${MAIN_CDN}/l4.webp`, fallback: `${MAIN_RAW}/l4.webp` },
  figure_j2_l5: { primary: `${MAIN_CDN}/l5.webp`, fallback: `${MAIN_RAW}/l5.webp` },
  figure_j2_l6: { primary: `${MAIN_CDN}/l6.webp`, fallback: `${MAIN_RAW}/l6.webp` },

  // --- LOGO OFICIAL DEL JUEGO ---
  game_logo: {
    primary: `${MAIN_CDN}/logo.webp`,
    fallback: `${MAIN_RAW}/logo.webp`,
  },
};

/**
 * Retorna las URLs limpias y optimizadas para un activo dado:
 * primero las URLs locales existentes en `LOCAL_ASSET_MANIFEST` y después las remotas.
 */
export function getCanonicalAssetUrls(key: string, defaultUrl?: string): string[] {
  const localUrls = getLocalAssetCandidates(key);
  const entry = ASSET_MANIFEST[key];
  if (entry) {
    return orderRemoteAndLocalCandidates([entry.primary, entry.fallback], localUrls);
  }
  if (defaultUrl) {
    if (defaultUrl.includes('raw.githubusercontent.com')) {
      const cdnMirror = defaultUrl.replace(
        /^https:\/\/raw\.githubusercontent\.com\/([^/]+)\/([^/]+)\/([^/]+)\/(.+)$/,
        'https://cdn.jsdelivr.net/gh/$1/$2@$3/$4'
      );
      return orderRemoteAndLocalCandidates([cdnMirror, defaultUrl], localUrls);
    }
    return orderRemoteAndLocalCandidates([defaultUrl], localUrls);
  }
  return localUrls;
}

function formatAssetTitle(token: string): string {
  return token
    .replace(/\.[^/.]+$/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim();
}

function dedupeUrls(urls: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const u of urls) {
    if (u && !seen.has(u)) {
      seen.add(u);
      out.push(u);
    }
  }
  return out;
}

function buildCompleteDiskAssetManifest(): AssetDownloadItem[] {
  const items: AssetDownloadItem[] = [];
  const seenIds = new Set<string>();

  const pushItem = (item: AssetDownloadItem) => {
    if (!item.id || seenIds.has(item.id)) return;
    seenIds.add(item.id);
    items.push({ ...item, urls: dedupeUrls(item.urls) });
  };

  // 1. Fondos Panorámicos, Campañas y Logo (.webp en repo main)
  const bgAndLogoItems: AssetDownloadItem[] = [
    {
      id: 'bg_logo',
      name: 'Logo Oficial Torneo de Campeones',
      type: 'Logo',
      extraCacheKeys: ['game_logo'],
      urls: [ASSET_MANIFEST.game_logo.primary, ASSET_MANIFEST.game_logo.fallback],
    },
    {
      id: 'bg_camp',
      name: 'Fondo Campamento de Guerra',
      type: 'Fondo',
      extraCacheKeys: ['hub_bg_campaign'],
      urls: [`${MAIN_CDN}/campamento.webp`, `${MAIN_RAW}/campamento.webp`],
    },
    {
      id: 'coli_bg_GENERAL',
      name: 'Fondo Gran Coliseo',
      type: 'Fondo',
      extraCacheKeys: ['bg_coliseum', 'hub_bg_coliseum'],
      urls: [
        `${MAIN_CDN}/coliseo_fondo.webp`,
        `${MAIN_RAW}/coliseo_fondo.webp`,
      ],
    },
    {
      id: 'coli_bg_NORMAL',
      name: 'Fondo Coliseo Normal',
      type: 'Fondo',
      urls: [
        `${MAIN_CDN}/coliseo_normal.webp`,
        `${MAIN_RAW}/coliseo_normal.webp`,
      ],
    },
    {
      id: 'coli_bg_HEROIC',
      name: 'Fondo Coliseo Heroico',
      type: 'Fondo',
      urls: [
        `${MAIN_CDN}/coliseo_heroico.webp`,
        `${MAIN_RAW}/coliseo_heroico.webp`,
      ],
    },
    {
      id: 'coli_bg_NIGHTMARE',
      name: 'Fondo Coliseo Pesadilla',
      type: 'Fondo',
      urls: [
        `${MAIN_CDN}/coliseo_pesadilla.webp`,
        `${MAIN_RAW}/coliseo_pesadilla.webp`,
      ],
    },
    {
      id: 'bg_solomon',
      name: 'Fondo Bazar de Solomon',
      type: 'Fondo',
      extraCacheKeys: ['bg_shop', 'hub_bg_shop'],
      urls: [
        `${MAIN_CDN}/solomon.webp`,
        `${MAIN_RAW}/solomon.webp`,
      ],
    },
    {
      id: 'bg_workshop',
      name: 'Fondo Taller de Dados',
      type: 'Fondo',
      extraCacheKeys: ['hub_bg_workshop'],
      urls: [
        `${MAIN_CDN}/fondo_taller.webp`,
        `${MAIN_RAW}/fondo_taller.webp`,
      ],
    },
    {
      id: 'bg_forge_exclusivo',
      name: 'Fondo Gran Fragua Alquímica',
      type: 'Fondo',
      extraCacheKeys: ['hub_bg_forge'],
      urls: [
        `${MAIN_CDN}/forja_fondo.webp`,
        `${MAIN_RAW}/forja_fondo.webp`,
      ],
    },
    {
      id: 'bg_codex',
      name: 'Fondo Códice del Destino',
      type: 'Fondo',
      extraCacheKeys: ['hub_bg_codex'],
      urls: [`${MAIN_CDN}/codice.webp`, `${MAIN_RAW}/codice.webp`],
    },
    {
      id: 'bg_libro',
      name: 'Fondo Grimorio de Hechizos',
      type: 'Fondo',
      extraCacheKeys: ['hub_bg_spellbook'],
      urls: [`${MAIN_CDN}/libro.webp`, `${MAIN_RAW}/libro.webp`],
    },
    {
      id: 'bg_menu_city',
      name: 'Fondo Ciudadela y Menú',
      type: 'Fondo',
      extraCacheKeys: ['hub_bg_city'],
      urls: [
        `${MAIN_CDN}/fondo_cyty.webp`,
        `${MAIN_RAW}/fondo_cyty.webp`,
      ],
    },
    {
      id: 'bg_save_stone',
      name: 'Fondo Guardado en Piedra',
      type: 'Fondo',
      urls: [
        `${MAIN_CDN}/fondo_guardar_piedra.webp`,
        `${MAIN_RAW}/fondo_guardar_piedra.webp`,
      ],
    },
    {
      id: 'master_throne',
      name: 'Fondo Sala del Trono (Ficha Maestra)',
      type: 'Fondo',
      urls: [
        `${MAIN_CDN}/master_throne.webp`,
        `${MAIN_RAW}/master_throne.webp`,
      ],
    },
    {
      id: 'contract_BOARD_BG',
      name: 'Fondo Tablón de Contratos',
      type: 'Fondo',
      urls: [
        `${MAIN_CDN}/tablon_fondo.webp`,
        `${MAIN_RAW}/tablon_fondo.webp`,
      ],
    },
    {
      id: 'trophy_hall_bg',
      name: 'Fondo Salón de Trofeos',
      type: 'Fondo',
      extraCacheKeys: ['bg_trophy', 'bg_trophy_tiered'],
      urls: [`${MAIN_CDN}/fondo_logros.webp`, `${MAIN_RAW}/fondo_logros.webp`],
    },
    ...[0, 1, 2, 3].map((idx) => ({
      id: `camp_banner_${idx}`,
      name: `Banner Campaña ${idx + 1}`,
      type: 'Fondo',
      urls: [`${MAIN_CDN}/campana_${idx + 1}.webp`, `${MAIN_RAW}/campana_${idx + 1}.webp`],
    })),
  ];
  bgAndLogoItems.forEach(pushItem);

  // 2. Modelos 3D GLB Oficiales (en móvil únicamente las variantes *_mobile.glb utilizadas)
  const isMobile = isMobileOptimizationTarget();
  const glbModels: AssetDownloadItem[] = [
    { id: 'floor_3d', name: 'Modelo 3D Suelo Ciudadela (GLB)', type: 'Modelo 3D', urls: [`${MAIN_CDN}/floor.glb`, `${MAIN_RAW}/floor.glb`] },
    { id: 'iglesia_3d', name: 'Modelo 3D Santuario y Capilla (GLB)', type: 'Modelo 3D', urls: [`${MAIN_CDN}/iglesis.glb`, `${MAIN_RAW}/iglesis.glb`] },
    { id: 'taverna_3d', name: 'Modelo 3D Taberna (GLB)', type: 'Modelo 3D', urls: [`${MAIN_CDN}/taverna.glb`, `${MAIN_RAW}/taverna.glb`] },
    { id: 'forja_3d', name: 'Modelo 3D Forja (GLB)', type: 'Modelo 3D', urls: [`${MAIN_CDN}/forja.glb`, `${MAIN_RAW}/forja.glb`] },
    { id: 'tienda_3d', name: 'Modelo 3D Tienda (GLB)', type: 'Modelo 3D', urls: [`${MAIN_CDN}/temd.glb`, `${MAIN_RAW}/temd.glb`] },
    { id: 'coliseo_3d', name: 'Modelo 3D Coliseo (GLB)', type: 'Modelo 3D', urls: [`${MAIN_CDN}/coli.glb`, `${MAIN_RAW}/coli.glb`] },
    { id: 'tablero_3d', name: 'Modelo 3D Tablero de Batalla (GLB)', type: 'Modelo 3D', urls: [`${MAIN_CDN}/tablero.glb`, `${MAIN_RAW}/tablero.glb`] },
    { id: 'fuente_3d', name: 'Modelo 3D Fuente Plaza (GLB)', type: 'Modelo 3D', urls: [`${MAIN_CDN}/medieval_fountain_empty.glb`, `${MAIN_RAW}/medieval_fountain_empty.glb`] },
  ];
  if (!isMobile) {
    glbModels.push(
      { id: 'casa_3d', name: 'Modelo 3D Casa Medieval (GLB)', type: 'Modelo 3D', urls: [`${MAIN_CDN}/medieval_house.glb`, `${MAIN_RAW}/medieval_house.glb`] },
      { id: 'puesto_3d', name: 'Modelo 3D Puesto Mercado (GLB)', type: 'Modelo 3D', urls: [`${MAIN_CDN}/medieval_stall.glb`, `${MAIN_RAW}/medieval_stall.glb`] },
      { id: 'farol_3d', name: 'Modelo 3D Farol Medieval (GLB)', type: 'Modelo 3D', urls: [`${MAIN_CDN}/medieval_lamp_post.glb`, `${MAIN_RAW}/medieval_lamp_post.glb`] },
      { id: 'cajas_3d', name: 'Modelo 3D Cajas (GLB)', type: 'Modelo 3D', urls: [`${MAIN_CDN}/cajas.glb`, `${MAIN_RAW}/cajas.glb`] },
      { id: 'barril_3d', name: 'Modelo 3D Barriles (GLB)', type: 'Modelo 3D', urls: [`${MAIN_CDN}/barrel.glb`, `${MAIN_RAW}/barrel.glb`] },
      { id: 'maceta_3d', name: 'Modelo 3D Macetero Ornamental (GLB)', type: 'Modelo 3D', urls: [`${MAIN_CDN}/pot-v1.glb`, `${MAIN_RAW}/pot-v1.glb`] }
    );
  }
  glbModels.forEach((item) => pushItem({ ...item, urls: resolveMobileGlbUrls(item.urls) }));

  // 3. 67 Dados Reales de Combate (.webp en repo main)
  EXACT_67_DICE_FILES.forEach((file) => {
    const base = file.replace(/\.[^/.]+$/, '');
    const title = formatAssetTitle(file);
    const keyNormal = getDieImageCacheKey(title, base);
    pushItem({
      id: keyNormal,
      name: title,
      type: 'Dado',
      extraCacheKeys: [
        `die_${base}_normal`,
        `die_${base}_raro`,
        `die_${base}_epico`,
        `die_${base}_legendario`,
      ],
      urls: [`${MAIN_CDN}/${base}.webp`, `${MAIN_RAW}/${base}.webp`],
    });
  });

  // 4. 25 Orbes Elementales (.webp en repo main)
  CONFIRMED_ORB_FILES.forEach((file) => {
    const base = file.replace(/\.[^/.]+$/, '');
    pushItem({
      id: `orb_${base}.webp`,
      name: `Orbe ${formatAssetTitle(file)}`,
      type: 'Orbe',
      urls: [`${MAIN_CDN}/${base}.webp`, `${MAIN_RAW}/${base}.webp`],
    });
  });

  // 5. Criaturas J1, J2 y Titanes Ascendidos (.webp en repo main)
  CATALOG_CREATURES_J1.forEach((c) => {
    pushItem({
      id: `codex_j1_${c.id}`,
      name: c.nombre,
      type: 'Criatura',
      extraCacheKeys: [`codex_j2_j2_${c.id}`, `figure_${c.id}`, `figure_j2_${c.id}`],
      urls: [`${MAIN_CDN}/${c.id}.webp`, `${MAIN_RAW}/${c.id}.webp`],
    });
  });
  CATALOG_ASCENDED_TITANS.forEach((t) => {
    pushItem({
      id: `codex_titan_${t.id}`,
      name: t.name,
      type: 'Titán',
      urls: [`${MAIN_CDN}/asc${t.id}.webp`, `${MAIN_RAW}/asc${t.id}.webp`],
    });
  });

  // 6. Retratos exactos de Gladiadores, Rivales y NPCs (.webp en repo main)
  const portraitFiles: Array<{ key: string; label: string; file: string }> = [
    { key: 'kaelen', label: 'Kaelen Daga-Veloz', file: 'kaelen.webp' },
    { key: 'kaelen_tormenta', label: 'Kaelen Hoja-Tormenta', file: 'kaelen_tormenta.webp' },
    { key: 'sir_gareth', label: 'Sir Gareth', file: 'gareth.webp' },
    { key: 'vespera', label: 'Vespera', file: 'vespera.webp' },
    { key: 'zephyr', label: 'Zephyrus', file: 'gladiador_zephyr.webp' },
    { key: 'ignis_rex', label: 'Ignis el Invicto', file: 'gladiador_ignis_rex.webp' },
    { key: 'lady_aurelia', label: 'Lady Aurelia', file: 'aurelia.webp' },
    { key: 'darian', label: 'Lord Darian', file: 'darian.webp' },
    { key: 'thorin', label: 'Thorin Rompeacero', file: 'thorin.webp' },
    { key: 'grom', label: 'Grom el Rompemuros', file: 'gladiador_grom.webp' },
    { key: 'sariel', label: 'Sariel Canto-Helado', file: 'gladiador_sariel.webp' },
    { key: 'varek', label: 'Varek el Trampero', file: 'gladiador_varek.webp' },
    { key: 'lyanna', label: 'Lyanna Espada Danzante', file: 'gladiador_lyanna.webp' },
    { key: 'aldous', label: 'Hermano Aldous', file: 'gladiador_aldous.webp' },
    { key: 'morvath', label: 'Morvath Alquimista', file: 'gladiador_morvath.webp' },
    { key: 'silas', label: 'Silas Garras de Acero', file: 'gladiador_silas.webp' },
    { key: 'nyx', label: 'Nyx la Sombra Ciega', file: 'gladiador_nyx.webp' },
    { key: 'balthazar', label: 'Balthazar el Gólem', file: 'gladiador_balthazar.webp' },
    { key: 'pyros', label: 'Pyros el Ígneo', file: 'gladiador_pyros.webp' },
    { key: 'glaciella', label: 'Glaciella Escarcha-Cero', file: 'glaciella.webp' },
    { key: 'electra', label: 'Electra Chispa-Voraz', file: 'electra.webp' },
    { key: 'terrax', label: 'Terrax Rompecorazas', file: 'terrax.webp' },
    { key: 'malakor', label: 'Malakor Sombradiagonal', file: 'malakor.webp' },
    { key: 'krag', label: 'Krag el Fortificador', file: 'krag.webp' },
    { key: 'valeria', label: 'Valeria Cuerda-Tensa', file: 'gladiador_valeria.webp' },
    { key: 'sylvanor', label: 'Sylvanor el Tejedalaberintos', file: 'sylvanor.webp' },
    { key: 'archidruida_vaelen', label: 'Archidruida Vaelen', file: 'archidruida_vaelen.webp' },
    { key: 'moros', label: 'Gran Inquisidor Moros', file: 'moros.webp' },
    { key: 'helios', label: 'Helios el Consumidor', file: 'helios.webp' },
    { key: 'azrael', label: 'Azrael Señor del Calabozo', file: 'azrael.webp' },
    { key: 'inmortal', label: 'El Inmortal', file: 'gladiador_inmortal.webp' },
    { key: 'asesino_sombras', label: 'El Asesino de Sombras', file: 'asesino_sombras.webp' },
    { key: 'senor_elementos', label: 'El Señor de los Elementos', file: 'senor_elementos.webp' },
    { key: 'invocador_supremo', label: 'El Invocador Supremo', file: 'invocador_supremo.webp' },
    { key: 'archimago', label: 'El Archimago', file: 'archimago.webp' },
    { key: 'verdugo', label: 'El Verdugo', file: 'verdugo.webp' },
    { key: 'campeon', label: 'El Campeón Definitivo', file: 'campeon.webp' },
    { key: 'pablito', label: 'Pablito el Recluta', file: 'pablito.webp' },
    { key: 'lucas', label: 'Lucas el Granjero', file: 'lucas.webp' },
    { key: 'nico', label: 'Nico el Aprendiz', file: 'nico.webp' },
    { key: 'dario', label: 'Dario Manos-Torpes', file: 'dario.webp' },
    { key: 'tomas', label: 'Capitán Tomás', file: 'tomas.webp' },
    { key: 'bruno', label: 'Sargento Bruno', file: 'bruno.webp' },
    { key: 'carla', label: 'Carla la Ballestera', file: 'carla.webp' },
    { key: 'oliver', label: 'Oliver el Explorador', file: 'oliver.webp' },
    { key: 'mateo', label: 'Mateo Chisporroteo', file: 'mateo.webp' },
    { key: 'guillermo', label: 'Guillermo el Cauteloso', file: 'guillermo.webp' },
    { key: 'sor_clara', label: 'Sor Clara la Sanadora', file: 'sor_clara.webp' },
    { key: 'roldan', label: 'Capitán Roldán', file: 'roldan.webp' },
    { key: 'recluta_entusiasta', label: 'El Recluta Entusiasta', file: 'recluta_entusiasta.webp' },
    { key: 'escudero_miedoso', label: 'El Escudero Miedoso', file: 'escudero_miedoso.webp' },
    { key: 'cazador_despistado', label: 'El Cazador Despistado', file: 'cazador_despistado.webp' },
    { key: 'coleccionista_fichas', label: 'El Coleccionista de Fichas', file: 'coleccionista_fichas.webp' },
    { key: 'mago_novato', label: 'El Mago Novato', file: 'mago_novato.webp' },
    { key: 'caballero_impulsivo', label: 'El Caballero Impulsivo', file: 'caballero_impulsivo.webp' },
    { key: 'gran_maestro_arena', label: 'El Gran Maestro de la Arena', file: 'gran_maestro_arena.webp' },
    { key: 'mortis', label: 'Vigilante Mortis', file: 'mortis.webp' },
    { key: 'korthak', label: 'Vigilante Korthak', file: 'korthak.webp' },
    { key: 'syra', label: 'Vigilante Syra la Silente', file: 'syra.webp' },
    { key: 'valdor', label: 'Comandante Valdor', file: 'valdor.webp' },
    { key: 'archimago_malakar', label: 'Archimago Malakar', file: 'archimago_malakar.webp' },
    { key: 'thorgar', label: 'Archimago Thorgar', file: 'thorgar.webp' },
    { key: 'vespera_cruel', label: 'Archimaga Vespera la Cruel', file: 'vespera_cruel.webp' },
    { key: 'morvathus', label: 'Gran Archimago Morvathus', file: 'morvathus.webp' },
    { key: 'gorgoroth', label: 'Senescal Gorgoroth', file: 'gorgoroth.webp' },
    { key: 'belial', label: 'Senescal Belial', file: 'belial.webp' },
    { key: 'azmodan', label: 'Senescal Azmodán', file: 'azmodan.webp' },
    { key: 'kaelith', label: 'Kaelith el Señor de la Purga', file: 'kaelith.webp' },
    { key: 'estratega_hierro', label: 'El Estratega de Hierro', file: 'estratega_hierro.webp' },
    { key: 'fantasma_relampago', label: 'El Fantasma del Relámpago', file: 'fantasma_relampago.webp' },
    { key: 'devorador_almas', label: 'El Devorador de Almas', file: 'devorador_almas.webp' },
    { key: 'maestro_dominio', label: 'El Maestro del Dominio', file: 'maestro_dominio.webp' },
    { key: 'rey_caido', label: 'El Rey Caído', file: 'rey_caido.webp' },
    { key: 'heraldo_ruina', label: 'El Heraldo de la Ruina', file: 'heraldo_ruina.webp' },
    { key: 'emperador', label: 'El Emperador del Legado', file: 'emperador.webp' },
    { key: 'master_avatar', label: 'Rey Soberano (Avatar)', file: 'master_avatar.webp' },
    { key: 'garrick_intendente', label: 'Intendente Garrick', file: 'garrick_intendente.webp' },
    { key: 'valerius', label: 'Heraldo Valerius', file: 'herald_valerius.webp' },
    { key: 'eldrin', label: 'Custodio Eldrin', file: 'custodio_eldrin.webp' },
    { key: 'borin', label: 'Aprendiz Borin', file: 'aprendiz_borin.webp' },
    { key: 'brom', label: 'Tabernero Brom', file: 'gladiador_brom.webp' },
    { key: 'darren', label: 'Herrero Darren', file: 'herrero_darren.webp' },
    { key: 'selene', label: 'Erudita Selene', file: 'erudita_selene.webp' },
    { key: 'alistair', label: 'Bardo Alistair', file: 'bardo_alistair.webp' },
    { key: 'vaelor', label: 'Centinela Vaelor', file: 'vaelor.webp' },
    { key: 'aldric', label: 'Centinela Aldric', file: 'aldric.webp' },
    { key: 'garran', label: 'Centinela Garran', file: 'garran.webp' },
    { key: 'marcus', label: 'Centinela Marcus', file: 'marcus.webp' },
    { key: 'corvin', label: 'Centinela Corvin', file: 'corvin.webp' },
    { key: 'silas_joyero', label: 'Silas el Joyero', file: 'silas_joyero.webp' },
    { key: 'vulkan', label: 'Maestro Forjador Vulkan', file: 'gladiador_vulkan.webp' },
    { key: 'brant', label: 'Brant el Grabador', file: 'gladiador_brant.webp' },
    { key: 'tarek', label: 'Tarek el Fundidor', file: 'gladiador_tarek.webp' },
    { key: 'valen', label: 'Capitán Valen', file: 'gladiador_valen.webp' },
    { key: 'darek', label: 'Darek el Tahúr', file: 'gladiador_darek.webp' },
    { key: 'lyra', label: 'Trovadora Lyra', file: 'gladiador_lyra.webp' },
    { key: 'milo', label: 'Milo el Aprendiz', file: 'gladiador_milo.webp' },
    { key: 'heraldo', label: 'Heraldo Máximo de la Arena', file: 'gladiador_heraldo_maximo.webp' },
    { key: 'brutus', label: 'Brutus el Invicto', file: 'gladiador_brutus.webp' },
    { key: 'guardian_foso', label: 'Guardián del Foso Infinito', file: 'gladiador_guardian_foso.webp' },
    { key: 'roderic', label: 'Maestro Roderic', file: 'gladiador_maestro_roderic.webp' },
    { key: 'vaelin', label: 'Sabio Vaelin', file: 'gladiador_sabio_vaelin.webp' },
    { key: 'caelen', label: 'Alquimista Caelen', file: 'gladiador_alquimista_caelen.webp' },
    { key: 'orfebre_darian', label: 'Orfebre Darian', file: 'gladiador_orfebre_darian.webp' },
    { key: 'theron', label: 'Comandante Theron', file: 'gladiador_comandante_theron.webp' },
    { key: 'senescal_alistair', label: 'Senescal Alistair', file: 'gladiador_senescal_alistair.webp' },
    { key: 'morgana', label: 'Hechicera Morgana', file: 'gladiador_hechicera_morgana.webp' },
    { key: 'inquisidor_malakar', label: 'Inquisidor Malakar', file: 'gladiador_inquisidor_malakar.webp' },
    { key: 'cronista_aldous', label: 'Cronista Aldous', file: 'gladiador_cronista_aldous.webp' },
    { key: 'torin', label: 'Sargento Torin', file: 'gladiador_sargento_torin.webp' },
    { key: 'monje_zephyr', label: 'Monje Zephyr', file: 'gladiador_monje_zephyr.webp' },
  ];
  portraitFiles.forEach(({ key, label, file }) => {
    pushItem({
      id: `portrait_${key}`,
      name: label,
      type: 'Retrato',
      urls: [`${MAIN_CDN}/${file}`, `${MAIN_RAW}/${file}`],
    });
  });

  // 7. Insignias de Logros (únicas), Hechizos del Grimorio, Materiales de Forja, Aureolas e Iconos (.webp en repo main)
  const seenTrophyFiles = new Set<string>();
  Object.entries(EXACT_LOGRO_FILES).forEach(([achId, file]) => {
    if (seenTrophyFiles.has(file)) return;
    seenTrophyFiles.add(file);
    const base = file.replace(/\.[^/.]+$/, '');
    pushItem({
      id: `trophy_${achId}`,
      name: `Insignia ${formatAssetTitle(file)}`,
      type: 'Logro',
      urls: [`${MAIN_CDN}/${base}.webp`, `${MAIN_RAW}/${base}.webp`],
    });
  });

  Object.values(CATALOG_GRIMOIRE_SPELLS).forEach((sp) => {
    const fileToken =
      sp.id === 'rayo'
        ? 'relampago'
        : sp.id === 'supremo'
        ? 'sentencia_sagrada'
        : sp.id;
    pushItem({
      id: `spell_${sp.id}`,
      name: `Hechizo: ${sp.name}`,
      type: 'Hechizo',
      extraCacheKeys: [`codex_spell_${sp.id}`],
      urls: [`${MAIN_CDN}/${fileToken}.webp`, `${MAIN_RAW}/${fileToken}.webp`],
    });
  });
  pushItem({
    id: 'ranura_hechizo',
    name: 'Ranura de Hechizo',
    type: 'Hechizo',
    urls: [`${MAIN_CDN}/ranura_hechizo.webp`, `${MAIN_RAW}/ranura_hechizo.webp`],
  });

  Object.values(FORGE_MATERIALS).forEach((mat) => {
    pushItem({
      id: `forge_mat_card_${mat.id}`,
      name: mat.name,
      type: 'Forja',
      extraCacheKeys: [`forge_cat_${mat.id}`],
      urls: [`${MAIN_CDN}/${mat.id}.webp`, `${MAIN_RAW}/${mat.id}.webp`],
    });
  });
  pushItem({
    id: 'forge_fail_DIE',
    name: 'Fallo de Forja (Dado)',
    type: 'Forja',
    urls: [`${MAIN_CDN}/dado_fallo.webp`, `${MAIN_RAW}/dado_fallo.webp`],
  });
  pushItem({
    id: 'forge_fail_ORB',
    name: 'Fallo de Forja (Orbe)',
    type: 'Forja',
    urls: [`${MAIN_CDN}/orbe_fallo.webp`, `${MAIN_RAW}/orbe_fallo.webp`],
  });

  [
    { hex: '#38bdf8', file: 'halo_celeste.webp', name: 'Aureola Celeste' },
    { hex: '#fbbf24', file: 'halo_solar.webp', name: 'Aureola Solar' },
    { hex: '#10b981', file: 'halo_esmeralda.webp', name: 'Aureola Esmeralda' },
    { hex: '#ef4444', file: 'halo_carmesi.webp', name: 'Aureola Carmesí' },
    { hex: '#a855f7', file: 'halo_amatista.webp', name: 'Aureola Amatista' },
    { hex: '#e2e8f0', file: 'halo_platino.webp', name: 'Aureola Platino' },
  ].forEach((halo) => {
    pushItem({
      id: `halo_${halo.hex}`,
      name: halo.name,
      type: 'Icono',
      urls: [`${MAIN_CDN}/${halo.file}`, `${MAIN_RAW}/${halo.file}`],
    });
  });

  const uiIconFiles = [
    'icono_salir',
    'icono_guardar',
    'icono_reanudar',
    'icono_historia',
    'icono_campana',
    'icono_coliseo',
    'icono_taller',
    'icono_forja',
    'icono_tienda',
    'icono_codice',
    'icono_grimorio',
    'icono_audio',
    'icono_ficha_maestra',
    'icono_trofeos',
    'icono_avanzados',
    'icono_estadisticas',
    'icono_pantalla',
    'icono_salir_campamento',
    'icono_codice_j1',
    'icono_codice_j2',
    'icono_codice_titanes',
    'icono_codice_bestiario',
    'icono_codice_dados',
    'icono_codice_dados_esp',
    'icono_codice_orbes',
    'icono_codice_hechizos',
    'icono_grimorio_equipados',
    'icono_grimorio_basicos',
    'icono_grimorio_avanzados',
    'icono_taller_equipados',
    'icono_taller_inventario',
    'icono_taller_orbes',
    'icono_taller_fusion',
    'icono_forja_dados',
    'icono_forja_orbes',
    'icono_forja_materiales',
    'icono_mision_asesino',
    'icono_mision_tanque',
    'icono_mision_mago',
    'icono_mision_trampero',
    'icono_mision_campeon',
    'icono_mision_calabozo',
    'icono_mision_recluta',
    'icono_mision_sombras',
    'normal',
    'heroico',
    'mitico',
  ];
  uiIconFiles.forEach((iconBase) => {
    pushItem({
      id: `hub_icon_${iconBase}`,
      name: `Icono ${formatAssetTitle(iconBase)}`,
      type: 'Icono',
      urls: [`${MAIN_CDN}/${iconBase}.webp`, `${MAIN_RAW}/${iconBase}.webp`],
    });
  });

  return items;
}

export interface SpriteSlotManifestDef {
  id: string;
  name: string;
  tokens: string[];
}

export const CANONICAL_SPRITE_SLOTS: SpriteSlotManifestDef[] = [
  { id: 'sprite_player_master', name: 'Sprite Rey Soberano (Jugador)', tokens: ['player_master'] },
  { id: 'sprite_rival_master', name: 'Sprite Soberano Rival (J2)', tokens: ['rival_master'] },
  { id: 'sprite_creature_1', name: 'Sprite Criatura Lv.1 (Infantería)', tokens: ['creature_1'] },
  { id: 'sprite_creature_2', name: 'Sprite Criatura Lv.2 (Oficial)', tokens: ['creature_2'] },
  { id: 'sprite_creature_3', name: 'Sprite Criatura Lv.3 (Caballero)', tokens: ['creature_3'] },
  { id: 'sprite_creature_4', name: 'Sprite Criatura Lv.4 (Arquero/Mago)', tokens: ['creature_4'] },
  { id: 'sprite_creature_5', name: 'Sprite Criatura Lv.5 (Mago/Alado)', tokens: ['creature_5'] },
  { id: 'sprite_creature_6', name: 'Sprite Criatura Lv.6 (Reina Astral)', tokens: ['creature_6'] },
  { id: 'sprite_titan_1', name: 'Sprite Titán 1 (Espectro del Vacío)', tokens: ['titan_1'] },
  { id: 'sprite_titan_2', name: 'Sprite Titán 2 (Guardián de Ra)', tokens: ['titan_2'] },
  { id: 'sprite_titan_3', name: 'Sprite Titán 3 (Devorador)', tokens: ['titan_3'] },
  { id: 'sprite_titan_4', name: 'Sprite Titán 4 (Tormenta)', tokens: ['titan_4'] },
  { id: 'sprite_titan_5', name: 'Sprite Titán 5 (Fénix Eterno)', tokens: ['titan_5'] },
  { id: 'sprite_titan_6', name: 'Sprite Titán 6 (Señor del Juicio)', tokens: ['titan_6'] },
  { id: 'sprite_npc_challenger', name: 'Sprite Retador de Callejuela', tokens: ['npc_challenger'] },
  { id: 'sprite_npc_merchant', name: 'Sprite Mercader', tokens: ['npc_merchant'] },
  { id: 'sprite_npc_blacksmith', name: 'Sprite Herrero', tokens: ['npc_blacksmith'] },
  { id: 'sprite_npc_tavern', name: 'Sprite Tabernero', tokens: ['npc_tavern'] },
  { id: 'sprite_npc_citizen', name: 'Sprite Ciudadano e Instructor', tokens: ['npc_citizen'] },
];

export function buildCanonicalSpriteDiskItems(): AssetDownloadItem[] {
  const items: AssetDownloadItem[] = CANONICAL_SPRITE_SLOTS.map((slot) => {
    const file = `${slot.tokens[0]}.webp`;
    return {
      id: slot.id,
      name: slot.name,
      type: 'Sprite',
      urls: [`${MAIN_CDN}/${file}`, `${MAIN_RAW}/${file}`],
    };
  });

  const seenSlugs = new Set<string>();
  for (const prof of Object.values(NPC_SPRITE_PROFILES)) {
    const slug = prof.spriteSlug;
    if (!slug || seenSlugs.has(slug)) continue;
    seenSlugs.add(slug);
    const file = `sprite_${slug}_4x4.webp`;
    items.push({
      id: `repo_sprite_${slug}`,
      name: `Sprite: ${prof.displayName}`,
      type: 'Sprite',
      urls: [`${MAIN_CDN}/${file}`, `${MAIN_RAW}/${file}`],
    });
  }

  return items;
}

export function buildSpriteDiskItemsFromRepoPaths(repoSpritePaths: string[]): AssetDownloadItem[] {
  if (!repoSpritePaths || repoSpritePaths.length === 0) {
    return buildCanonicalSpriteDiskItems();
  }
  const seen = new Set<string>();
  const out: AssetDownloadItem[] = [];
  for (const rawPath of repoSpritePaths) {
    const cleanPath = rawPath.replace(/^\/+/, '');
    if (!cleanPath || !/\.webp$/i.test(cleanPath) || seen.has(cleanPath)) continue;
    seen.add(cleanPath);
    const filename = cleanPath.split('/').pop() || cleanPath;
    const cleanId = cleanPath.toLowerCase().replace(/[^a-z0-9]+/g, '_');
    out.push({
      id: `repo_sprite_${cleanId}`,
      name: `Sprite: ${formatAssetTitle(filename)}`,
      type: 'Sprite',
      urls: dedupeUrls([`${MAIN_CDN}/${cleanPath}`, `${MAIN_RAW}/${cleanPath}`]),
    });
  }
  return out.length > 0 ? out : buildCanonicalSpriteDiskItems();
}

/**
 * Manifiesto completo de recursos para almacenamiento local en disco (usado por DiskCacheModal)
 */
export const CRITICAL_ASSET_MANIFEST: AssetDownloadItem[] = buildCompleteDiskAssetManifest();
