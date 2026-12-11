/**
 * Tipos de los globales que Playground (o el fake SDK local) inyecta en
 * `window`. Centralizarlos permite acceder a ellos sin escapes de tipo y
 * mantiene el build bajo `strict`.
 */

export interface PlaygroundSdkBridge {
  init(
    onGameEvent?: (event: unknown) => void,
    onPresence?: (presence: unknown) => void,
    onStatus?: (status: unknown) => void,
  ): Promise<void>;
  startGame(): void;
  gameOver(): void;
  levelComplete(level: unknown): void;
  scoreUpdated(scoreData: unknown): void;
  pauseStateChanged(isPaused: boolean): void;
}

export type PlaygroundSdkConstructor = new () => PlaygroundSdkBridge;

export type PlaygroundWindow = Omit<Window, 'PlaygroundSDK'> & {
  __PLAYER_ID__?: string;
  __PLAYERS_COUNT__?: number;
  __PLAYGROUND_MULTIPLAYER__?: boolean;
  __PLAYGROUND_PREVIEW__?: boolean;
  PlaygroundSDK?: PlaygroundSdkConstructor;
};

export function getPlaygroundWindow(): PlaygroundWindow {
  return window as PlaygroundWindow;
}
