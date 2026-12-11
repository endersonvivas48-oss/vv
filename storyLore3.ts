import { StoryLoreDefinition } from './storyModeTypes';

export const STORY_LORE_3: StoryLoreDefinition = {
  id: 'story_3',
  storyNumber: 3,
  linkedCampaignIndex: 2,
  linkedCampaignTitle: 'Torneíllo del Recluta',
  title: 'Crónica III: La Academia del Campamento',
  subtitle: 'Primeros Pasos, Maestros de Casa y el Espíritu de los Aficionados',
  eraLabel: 'SENDAS DE FORMACIÓN',
  accentColor: '#34d399',
  coverImageFile: 'campana_3.webp',
  synopsis:
    'No todos los campeones nacen en la élite. En las empalizadas de madera y en las doce casas de la Ciudadela se forja la base táctica que convierte a un viajero en estratega.',
  centralConflict:
    'El Capitán Roldán y el Gran Maestro de la Arena mantienen viva una academia abierta donde reclutas, granjeros, novicias y magos aprendices prueban sus primeros dados de pino y cobre.',
  chapters: [
    {
      chapterNumber: 1,
      title: 'La Empalizada de Madera y Cobre',
      location: 'Patio de Práctica del Campamento',
      chronicleText:
        'Pablito, Lucas el Granjero, Nico y Dario Manos-Torpes representan el rostro cotidiano de la Ciudadela: ciudadanos sin linaje real que tallan sus propios dados en madera pulida y bronce. Aunque sus maniobras son predecibles, su entusiasmo mantiene con vida el espíritu limpio del juego.',
      keyRevelations: [
        'Los primeros dados del reino se tallaron en madera de pino antes de descubrir la fundición rúnica.',
        'Dario rompió tres escudos de práctica antes de entender que la defensa también se planifica.',
      ],
    },
    {
      chapterNumber: 2,
      title: 'Lecciones de las Doce Casas',
      location: 'Distritos Residenciales de la Ciudadela',
      chronicleText:
        'Mientras los instructores del campamento enseñan marchas rectas y disparos de ballesta con Carla y el Capitán Tomás, los doce maestros de las casas urbanas —desde Roderic hasta el Monje Zephyr— transmiten en privado los secretos de las dobles, los Titanes, la Transmutación y la Escalera Marcial.',
      keyRevelations: [
        'Sor Clara la Sanadora y el Capellán Aldous comparten los mismos votos de protección sobre los novatos.',
        'Capitán Roldán exige dominar tanto el golpe directo como la reserva de fichas antes de graduar a un recluta.',
      ],
    },
    {
      chapterNumber: 3,
      title: 'El Festival del Torneíllo',
      location: 'Arena Menor de Práctica',
      chronicleText:
        'El Torneíllo de Aficionados es la fiesta más humana de la Ciudadela. Allí compiten el Escudero Miedoso con su cúpula de escudos, el Cazador Despistado ajustando sus gafas, el Coleccionista que adora sus fichas y el Gran Maestro de la Arena, quien evalúa con cariño el dominio real de los fundamentos.',
      keyRevelations: [
        'El Gran Maestro diseñó su mazo equilibrado de Niveles 1, 2 y 3 para premiar el ingenio por encima de la fuerza bruta.',
        'Muchos duelistas de las grandes ligas regresan de incógnito para observar a las nuevas promesas.',
      ],
    },
  ],
  keyFigures: [
    {
      name: 'Capitán Roldán',
      role: 'Examinador de la Academia',
      faction: 'Guardia de Instrucción',
      loreNote:
        'Estricto pero cercano; no firma ningún pase al Torneo de Aficionados hasta comprobar disciplina táctica.',
      portraitFile: 'roldan.webp',
      accentColor: '#3b82f6',
    },
    {
      name: 'El Gran Maestro de la Arena',
      role: 'Mentor Supremo de Tácticas',
      faction: 'Academia del Legado',
      loreNote:
        'El veterano más respetado por los reclutas; enseña que un peón bien colocado vale más que un titán aislado.',
      portraitFile: 'gran_maestro_arena.webp',
      accentColor: '#10b981',
    },
    {
      name: 'Sor Clara la Sanadora',
      role: 'Novicia del Altar Menor',
      faction: 'Santuario del Bulevar Sur',
      loreNote:
        'Cuida de los heridos tras los entrenamientos y demuestra que la defensa sagrada también gana partidas.',
      portraitFile: 'sor_clara.webp',
      accentColor: '#ec4899',
    },
  ],
};
