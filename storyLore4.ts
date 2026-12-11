import { StoryLoreDefinition } from './storyModeTypes';

export const STORY_LORE_4: StoryLoreDefinition = {
  id: 'story_4',
  storyNumber: 4,
  linkedCampaignIndex: 3,
  linkedCampaignTitle: 'Trono de las Sombras',
  title: 'Crónica IV: El Trono de la Noche Eterna',
  subtitle: 'La Purga de los Caídos, los Ocho Emperadores y la Gran Fragua',
  eraLabel: 'DOMINIO DEL VACÍO',
  accentColor: '#f43f5e',
  coverImageFile: 'campana_4.webp',
  synopsis:
    'Más allá de las tres coronas del reino existe un plano donde la noche no termina y los antiguos soberanos caídos reclaman venganza desde el Trono de las Sombras.',
  centralConflict:
    'Para despertar la Gran Fragua Alquímica y enfrentar al Emperador del Legado, un aspirante debe sobrevivir a la Purga de los Vigilantes, los Archimagos Herejes y los Senescales del Abismo.',
  chapters: [
    {
      chapterNumber: 1,
      title: 'El Cordón de los Vigilantes y la Herejía',
      location: 'Umbral Ciego de las Sombras',
      chronicleText:
        'Mortis, Korthak, Syra y el Comandante Valdor forman la primera línea de la Purga: un cerco diseñado para asfixiar cada casilla alrededor de tu Soberano. Quien logra perforar su muro de hierro se topa con los Archimagos Guerreros liderados por Malakar y Vespera la Cruel, capaces de sacrificar sus propias piezas con Vínculo para sostener lluvias de Ira de Ra.',
      keyRevelations: [
        'Las piedras de obsidiana sombría y el polvo astral solo cristalizan tras absorber energía de combates en la Purga.',
        'Vespera la Cruel representa la contraparte abisal de la Reina de la Medianoche del torneo oficial.',
      ],
    },
    {
      chapterNumber: 2,
      title: 'Los Senescales y el Señor de la Purga',
      location: 'Ciudadela Invertida del Abismo',
      chronicleText:
        'En el tercer bloque esperan los Senescales Gorgoroth, Belial y Azmodán, colosos de adamantio quebrado que encarcelan tropas enteras antes de dictar Juicio. Solo derrotando a Kaelith el Señor de la Purga se accede al estrado donde aguardan los Ocho Emperadores y el Maestro Forjador Vulkan revela los secretos profundos de la Fragua.',
      keyRevelations: [
        'Kaelith forjó la Corona del Abismo, único artefacto capaz de devolver la vida con 1 HP ante una caída fatal.',
        'La Gran Fragua requiere esencias y núcleos que únicamente existen en este plano sombrío.',
      ],
    },
    {
      chapterNumber: 3,
      title: 'Juicio ante el Emperador del Legado',
      location: 'Sala del Trono de las Sombras',
      chronicleText:
        'El Estratega de Hierro, el Fantasma del Relámpago, el Devorador de Almas, el Maestro del Dominio, el Rey Caído y el Heraldo de la Ruina anteceden al combate supremo. En la cúspide aguarda El Emperador del Legado: el único soberano que conoce cada dado de tu mazo y cada hechizo de tu grimorio.',
      keyRevelations: [
        'El Emperador fue el primer campeón en unir los cuatro planos del tablero antes de quedar atado al trono.',
        'Conquistar el Trono de las Sombras consagra el dominio absoluto sobre todos los dados, orbes y fraguas del reino.',
      ],
    },
  ],
  keyFigures: [
    {
      name: 'El Emperador del Legado',
      role: 'Señor Absoluto del Trono',
      faction: 'Los Ocho Emperadores',
      loreNote:
        'Soberano supremo cuya mente adaptativa replica y contrarresta cualquier estrategia conocida.',
      portraitFile: 'emperador.webp',
      accentColor: '#fbbf24',
    },
    {
      name: 'Kaelith el Señor de la Purga',
      role: 'Comandante del Portal Sombrío',
      faction: 'La Purga de los Caídos',
      loreNote:
        'Custodia la entrada al Torneo de los Emperadores con escuadrones titánicos y prisiones arcanas.',
      portraitFile: 'kaelith.webp',
      accentColor: '#a855f7',
    },
    {
      name: 'Archimaga Vespera la Cruel',
      role: 'Señora de las Cenizas Astrales',
      faction: 'Archimagos Guerreros',
      loreNote:
        'Combina sacrificios de sangre vinculada con descargas solares para arrasar flancos enteros.',
      portraitFile: 'vespera_cruel.webp',
      accentColor: '#d946ef',
    },
  ],
};
