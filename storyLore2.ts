import { StoryLoreDefinition } from './storyModeTypes';

export const STORY_LORE_2: StoryLoreDefinition = {
  id: 'story_2',
  storyNumber: 2,
  linkedCampaignIndex: 1,
  linkedCampaignTitle: 'Señores del Calabozo',
  title: 'Crónica II: El Cónclave Bajo el Coliseo',
  subtitle: 'Los Doce Guardianes del Sello y el Ritual del Coloso Prohibido',
  eraLabel: 'DESCENSO AL ABISMO',
  accentColor: '#c084fc',
  coverImageFile: 'campana_2.webp',
  synopsis:
    'Debajo de las losas de la Gran Arena yace un complejo subterráneo sellado por doce guardianes elementales y ocho Señores del Calabozo que custodian una invocación prohibida.',
  centralConflict:
    'Tras caer la primera barrera del torneo oficial, los cuatro cataclismos primordiales —Fuego, Permafrost, Rayo y Cuarzo— han despertado bajo el mando de Azrael y El Campeón Definitivo.',
  chapters: [
    {
      chapterNumber: 1,
      title: 'Las Cámaras Elementales',
      location: 'Niveles Superiores del Calabozo',
      chronicleText:
        'Los primeros cuatro guardianes no combaten por gloria ni oro: Pyros, Glaciella, Electra y Terrax fueron designados para calibrar la resistencia del entorno. Cada cámara altera la presión del maná y castiga a los ejércitos incapaces de adaptarse entre llamas, hielo y descargas voltaicas.',
      keyRevelations: [
        'Las losas del calabozo absorben el residuo de antiguos dados destruidos hace siglos.',
        'Glaciella selló los conductos de agua de la ciudadela para alimentar su permafrost perpetuo.',
      ],
    },
    {
      chapterNumber: 2,
      title: 'Laberintos, Muros Negros y el Tribunal',
      location: 'Cripta Intermedia y Corredores de Azrael',
      chronicleText:
        'Superada la prueba elemental, las reglas del espacio cambian. Malakor mueve sus piezas en diagonal por aristas invisibles, Krag levanta murallas de granito vivo y Sylvanor retuerce los pasillos mientras el Gran Inquisidor Moros y Azrael ejecutan juicios sobre quienes profanan la cripta.',
      keyRevelations: [
        'El Archidruida Vaelen invocó la primera Tormenta subterránea para impedir que el sello inferior se abriera.',
        'Azrael custodia el portal hacia los Ocho Grandes tras firmar un pacto de silencio con la superficie.',
      ],
    },
    {
      chapterNumber: 3,
      title: 'Las Cinco Piezas del Sello Prohibido',
      location: 'Santuario del Campeón Definitivo',
      chronicleText:
        'En el corazón del calabozo esperan siete maestros absolutos: desde El Inmortal hasta El Verdugo y El Archimago. Todos protegen la sala de El Campeón Definitivo, quien busca alinear cinco fichas arcanas prohibidas capaces de despertar a un coloso ancestral que terminaría cualquier duelo al instante.',
      keyRevelations: [
        'Solo un rival capaz de leer patrones de tablero puede romper el ritual antes de la quinta ficha.',
        'La derrota del Campeón Definitivo libera fragmentos de adamantio que resuenan con el Trono de las Sombras.',
      ],
    },
  ],
  keyFigures: [
    {
      name: 'Azrael el Señor del Calabozo',
      role: 'Guardián del Portal Élite',
      faction: 'Cónclave Subterráneo',
      loreNote:
        'Maestro de hechizos mayores que decide quién merece descender ante la cúpula de los Ocho Grandes.',
      portraitFile: 'azrael.webp',
      accentColor: '#e11d48',
    },
    {
      name: 'Archidruida Vaelen',
      role: 'Señor de la Tormenta Primigenia',
      faction: 'Círculo Elemental',
      loreNote:
        'Canaliza vientos ancestrales bajo tierra; desconfía de cualquier soberano nacido en la superficie.',
      portraitFile: 'archidruida_vaelen.webp',
      accentColor: '#3b82f6',
    },
    {
      name: 'El Campeón Definitivo',
      role: 'Estratega del Sello Prohibido',
      faction: 'Los Ocho Grandes',
      loreNote:
        'Su mente calcula cinco turnos por delante para ensamblar la invocación que cierra el calabozo.',
      portraitFile: 'campeon.webp',
      accentColor: '#eab308',
    },
  ],
};
