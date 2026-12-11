import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
} from 'react';
import { HEX_MAP } from './hexGrid';
import { FloatingText, SpellVFX } from './types';

export interface CombatTransientFxState {
  floatingTexts: FloatingText[];
  spellVFXList: SpellVFX[];
}

export interface CombatTransientFxStore {
  getSnapshot: () => CombatTransientFxState;
  subscribe: (listener: () => void) => () => void;
  setFloatingTexts: React.Dispatch<React.SetStateAction<FloatingText[]>>;
  setSpellVFXList: React.Dispatch<React.SetStateAction<SpellVFX[]>>;
  spawnFloatingText: (text: string, hexId: number, color?: string) => void;
  triggerSpellVFX: (type: SpellVFX['type'], hexId: number, color?: string) => void;
  clearTransientFx: () => void;
  dispose: () => void;
}

export interface CombatTransientFxActions {
  fxStore: CombatTransientFxStore;
  setFloatingTexts: React.Dispatch<React.SetStateAction<FloatingText[]>>;
  setSpellVFXList: React.Dispatch<React.SetStateAction<SpellVFX[]>>;
  spawnFloatingText: (text: string, hexId: number, color?: string) => void;
  triggerSpellVFX: (type: SpellVFX['type'], hexId: number, color?: string) => void;
  clearTransientFx: () => void;
}

const EMPTY_TRANSIENT_FX_STATE: CombatTransientFxState = {
  floatingTexts: [],
  spellVFXList: [],
};

function createCombatTransientFxStore(): CombatTransientFxStore {
  let floatingTexts: FloatingText[] = [];
  let spellVFXList: SpellVFX[] = [];
  let snapshot: CombatTransientFxState = { floatingTexts, spellVFXList };
  let isDisposed = false;

  const listeners = new Set<() => void>();
  const pendingTimeouts = new Set<number>();
  const floatingSpawnTracker = new Map<number, { count: number; lastAt: number }>();

  const notify = () => {
    snapshot = { floatingTexts, spellVFXList };
    listeners.forEach((listener) => {
      try {
        listener();
      } catch (_) {}
    });
  };

  const scheduleTimeout = (fn: () => void, delayMs: number) => {
    const id = window.setTimeout(() => {
      pendingTimeouts.delete(id);
      if (isDisposed) return;
      fn();
    }, delayMs);
    pendingTimeouts.add(id);
  };

  const clearPendingTimeouts = () => {
    pendingTimeouts.forEach((id) => clearTimeout(id));
    pendingTimeouts.clear();
  };

  const setFloatingTexts: React.Dispatch<React.SetStateAction<FloatingText[]>> = (action) => {
    if (isDisposed) return;
    const next = typeof action === 'function' ? action(floatingTexts) : action;
    if (Object.is(floatingTexts, next)) return;
    floatingTexts = next;
    notify();
  };

  const setSpellVFXList: React.Dispatch<React.SetStateAction<SpellVFX[]>> = (action) => {
    if (isDisposed) return;
    const next = typeof action === 'function' ? action(spellVFXList) : action;
    if (Object.is(spellVFXList, next)) return;
    spellVFXList = next;
    notify();
  };

  const spawnFloatingText = (text: string, hexId: number, color = '#f87171') => {
    if (isDisposed) return;
    const coord = HEX_MAP[hexId];
    if (!coord) return;
    const now = Date.now();
    const prevTrack = floatingSpawnTracker.get(hexId);
    const slot = prevTrack && now - prevTrack.lastAt < 750 ? prevTrack.count + 1 : 0;
    floatingSpawnTracker.set(hexId, { count: slot, lastAt: now });
    const stackLevel = slot % 5;
    const xOffset = stackLevel === 0 ? 0 : stackLevel % 2 === 1 ? 0.32 : -0.32;
    const yOffset = stackLevel * 0.56;
    const item: FloatingText = {
      id: Math.random().toString(),
      text,
      color,
      position: [coord.worldX + xOffset, 1.8 + yOffset, coord.worldZ],
      life: 1.5,
    };
    setFloatingTexts((prev) => [...prev, item]);
    scheduleTimeout(() => {
      setFloatingTexts((prev) => prev.filter((t) => t.id !== item.id));
    }, 1200);
  };

  const triggerSpellVFX = (type: SpellVFX['type'], hexId: number, color = '#38bdf8') => {
    if (isDisposed) return;
    const c = HEX_MAP[hexId];
    if (!c) return;
    const vfx: SpellVFX = {
      id: Math.random().toString(),
      type,
      origin: [c.worldX, 0.1, c.worldZ],
      color,
      startTime: Date.now() / 1000,
    };
    setSpellVFXList((prev) => [...prev, vfx]);
    scheduleTimeout(() => {
      setSpellVFXList((prev) => prev.filter((item) => item.id !== vfx.id));
    }, 900);
  };

  const clearTransientFx = () => {
    clearPendingTimeouts();
    floatingSpawnTracker.clear();
    if (floatingTexts.length === 0 && spellVFXList.length === 0) return;
    floatingTexts = [];
    spellVFXList = [];
    notify();
  };

  const dispose = () => {
    isDisposed = true;
    clearPendingTimeouts();
    floatingSpawnTracker.clear();
    listeners.clear();
  };

  return {
    getSnapshot: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    setFloatingTexts,
    setSpellVFXList,
    spawnFloatingText,
    triggerSpellVFX,
    clearTransientFx,
    dispose,
  };
}

const CombatTransientFxActionsContext: React.Context<CombatTransientFxActions | null> =
  createContext<CombatTransientFxActions | null>(null);

export const CombatTransientFxProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const storeRef = useRef<CombatTransientFxStore | null>(null);
  if (!storeRef.current) {
    storeRef.current = createCombatTransientFxStore();
  }

  useEffect(() => {
    return () => {
      storeRef.current?.dispose();
    };
  }, []);

  const actionsValue = useMemo<CombatTransientFxActions>(() => {
    const store = storeRef.current!;
    return {
      fxStore: store,
      setFloatingTexts: store.setFloatingTexts,
      setSpellVFXList: store.setSpellVFXList,
      spawnFloatingText: store.spawnFloatingText,
      triggerSpellVFX: store.triggerSpellVFX,
      clearTransientFx: store.clearTransientFx,
    };
  }, []);

  return (
    <CombatTransientFxActionsContext.Provider value={actionsValue}>
      {children}
    </CombatTransientFxActionsContext.Provider>
  );
};

export function useCombatTransientFxActions(): CombatTransientFxActions {
  const ctx = useContext(CombatTransientFxActionsContext) as CombatTransientFxActions | null;
  if (!ctx) {
    throw new Error('useCombatTransientFxActions must be used inside CombatTransientFxProvider');
  }
  return ctx;
}

const noopSubscribe = () => () => {};
const getEmptyTransientFxState = () => EMPTY_TRANSIENT_FX_STATE;

export function useCombatTransientFxSnapshot(
  store: CombatTransientFxStore | null | undefined
): CombatTransientFxState {
  const subscribe = useCallback(
    (listener: () => void) => (store ? store.subscribe(listener) : noopSubscribe()),
    [store]
  );
  const getSnapshot = useCallback(
    () => (store ? store.getSnapshot() : getEmptyTransientFxState()),
    [store]
  );
  return React.useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

export function useCombatTransientFx(): CombatTransientFxState {
  const { fxStore } = useCombatTransientFxActions();
  return useCombatTransientFxSnapshot(fxStore);
}
