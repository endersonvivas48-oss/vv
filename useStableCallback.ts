import { useCallback, useRef } from 'react';

/**
 * Devuelve una referencia de función estable que siempre invoca la versión más reciente
 * de `fn`, evitando invalidar `React.memo` en hijos profundos ante cambios de estado.
 */
export function useStableCallback<T extends (...args: never[]) => unknown>(fn: T): T {
  const fnRef = useRef<T>(fn);
  fnRef.current = fn;

  return useCallback(((...args: Parameters<T>): unknown => fnRef.current(...args)) as T, []);
}
