import React, { useMemo } from 'react';
import {
  CombatShellMeta,
  CombatState,
  CombatStateProvider,
  TutorialCompletionModalData,
  useCombatShellMeta,
  useCombatState,
} from './CombatStateContext';
import {
  CombatTransientFxProvider,
  CombatTransientFxState,
  CombatTransientFxStore,
  useCombatTransientFx,
  useCombatTransientFxActions,
  useCombatTransientFxSnapshot,
} from './CombatTransientFxContext';
import {
  CombatActionsContextValue,
  CombatActionsProvider,
  useCombatActions,
} from './CombatActionsContext';

export type {
  TutorialCompletionModalData,
  CombatState,
  CombatShellMeta,
  CombatTransientFxState,
  CombatTransientFxStore,
  CombatActionsContextValue,
};

export type CombatSessionReducerState = CombatState & CombatTransientFxState;
export type CombatSessionContextValue = CombatState &
  CombatTransientFxState &
  CombatActionsContextValue;

export {
  CombatStateProvider,
  useCombatState,
  useCombatShellMeta,
  CombatTransientFxProvider,
  useCombatTransientFx,
  useCombatTransientFxActions,
  useCombatTransientFxSnapshot,
  CombatActionsProvider,
  useCombatActions,
};

export const CombatSessionProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  return (
    <CombatTransientFxProvider>
      <CombatStateProvider>
        <CombatActionsProvider>{children}</CombatActionsProvider>
      </CombatStateProvider>
    </CombatTransientFxProvider>
  );
};

export function useCombatSession(): CombatSessionContextValue {
  const state = useCombatState();
  const fx = useCombatTransientFx();
  const actions = useCombatActions();

  return useMemo(
    () => ({
      ...state,
      ...fx,
      ...actions,
    }),
    [state, fx, actions]
  );
}
