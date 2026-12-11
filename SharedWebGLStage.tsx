import React, {
  Component,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { usePerformanceProfile } from './performanceProfileStore';
import { isTextureObject, useWebglContextRecovery } from './ThreeSceneCleanup';

export interface SharedWebGLCameraConfig {
  position?: [number, number, number];
  lookAt?: [number, number, number];
  fov?: number;
  near?: number;
  far?: number;
}

export interface SharedWebGLSceneConfig {
  slotId: string;
  sceneKey: string;
  camera: SharedWebGLCameraConfig;
  dpr: [number, number];
  shadows: boolean;
}

export interface SharedWebGLSceneSlot extends SharedWebGLSceneConfig {
  onPointerMissed?: (event: MouseEvent) => void;
  onSceneError?: (message: string) => void;
  content: React.ReactNode;
}

interface SharedWebGLSceneContentEntry {
  slotId: string;
  sceneKey: string;
  content: React.ReactNode;
}

interface SharedWebGLSceneCallbacks {
  slotId: string;
  onPointerMissed?: (event: MouseEvent) => void;
  onSceneError?: (message: string) => void;
}

interface SharedWebGLStageConfigSnapshot {
  activeConfig: SharedWebGLSceneConfig | null;
  hasMountedAnyScene: boolean;
  retryKey: number;
}

type StoreListener = () => void;

let currentActiveConfig: SharedWebGLSceneConfig | null = null;
let currentActiveContent: SharedWebGLSceneContentEntry | null = null;
let currentActiveCallbacks: SharedWebGLSceneCallbacks | null = null;
let hasMountedAnySceneEver = false;
let currentContextLost = false;
let currentRetryKey = 0;

let cachedStageConfigSnapshot: SharedWebGLStageConfigSnapshot = {
  activeConfig: null,
  hasMountedAnyScene: false,
  retryKey: 0,
};

// Suscripciones estrictamente separadas:
// - `stageConfigListeners`: solo notifica al host `<SharedWebGLCanvasHost>` cuando cambia
//   la configuración real de escena (`slotId`, `sceneKey`, cámara, DPR, sombras o `retryKey`).
// - `sceneContentListeners`: solo notifica a `<SharedWebGLSceneContent>` cuando cambia `children`.
// - `contextLostListeners`: solo notifica a las vistas 3D cuando cambia el booleano `isContextLost`.
// Así los re-renders frecuentes de `Game` o `CityExplorationView` NO re-renderizan el host
// ni vuelven a ejecutar efectos de cámara, `setDpr` o `shadows`.
const stageConfigListeners = new Set<StoreListener>();
const sceneContentListeners = new Set<StoreListener>();
const contextLostListeners = new Set<StoreListener>();

function areVec3Equal(
  a: [number, number, number] | undefined,
  b: [number, number, number] | undefined
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
}

function areCameraConfigsEqual(
  a: SharedWebGLCameraConfig,
  b: SharedWebGLCameraConfig
): boolean {
  return (
    a.fov === b.fov &&
    a.near === b.near &&
    a.far === b.far &&
    areVec3Equal(a.position, b.position) &&
    areVec3Equal(a.lookAt, b.lookAt)
  );
}

function areSceneConfigsEqual(
  a: SharedWebGLSceneConfig | null,
  b: SharedWebGLSceneConfig
): boolean {
  if (!a) return false;
  return (
    a.slotId === b.slotId &&
    a.sceneKey === b.sceneKey &&
    a.shadows === b.shadows &&
    a.dpr[0] === b.dpr[0] &&
    a.dpr[1] === b.dpr[1] &&
    areCameraConfigsEqual(a.camera, b.camera)
  );
}

function emitStageConfigSnapshot() {
  cachedStageConfigSnapshot = {
    activeConfig: currentActiveConfig,
    hasMountedAnyScene: hasMountedAnySceneEver,
    retryKey: currentRetryKey,
  };
  stageConfigListeners.forEach((listener) => {
    try {
      listener();
    } catch (_) {}
  });
}

function emitSceneContentSnapshot() {
  sceneContentListeners.forEach((listener) => {
    try {
      listener();
    } catch (_) {}
  });
}

function emitContextLostSnapshot() {
  contextLostListeners.forEach((listener) => {
    try {
      listener();
    } catch (_) {}
  });
}

function subscribeStageConfigStore(listener: StoreListener): () => void {
  stageConfigListeners.add(listener);
  return () => {
    stageConfigListeners.delete(listener);
  };
}

function getStageConfigSnapshot(): SharedWebGLStageConfigSnapshot {
  return cachedStageConfigSnapshot;
}

function subscribeSceneContentStore(listener: StoreListener): () => void {
  sceneContentListeners.add(listener);
  return () => {
    sceneContentListeners.delete(listener);
  };
}

function getSceneContentSnapshot(): SharedWebGLSceneContentEntry | null {
  return currentActiveContent;
}

function subscribeContextLostStore(listener: StoreListener): () => void {
  contextLostListeners.add(listener);
  return () => {
    contextLostListeners.delete(listener);
  };
}

function getContextLostSnapshot(): boolean {
  return currentContextLost;
}

function upsertSharedSceneConfig(config: SharedWebGLSceneConfig): void {
  const alreadyMounted = hasMountedAnySceneEver;
  if (alreadyMounted && areSceneConfigsEqual(currentActiveConfig, config)) {
    return;
  }
  // Conservar referencia de tupla `dpr` cuando los valores numéricos coinciden
  const stableDpr: [number, number] =
    currentActiveConfig &&
    currentActiveConfig.dpr[0] === config.dpr[0] &&
    currentActiveConfig.dpr[1] === config.dpr[1]
      ? currentActiveConfig.dpr
      : config.dpr;

  currentActiveConfig = {
    ...config,
    dpr: stableDpr,
  };
  if (!hasMountedAnySceneEver) {
    hasMountedAnySceneEver = true;
  }
  emitStageConfigSnapshot();
}

const MAX_SCENE_NODE_COMPARE_DEPTH = 3;

function areReactNodesShallowEqual(
  a: React.ReactNode,
  b: React.ReactNode,
  depth = 0
): boolean {
  if (Object.is(a, b)) return true;
  if (depth > MAX_SCENE_NODE_COMPARE_DEPTH) return false;
  if (a === null || b === null || a === undefined || b === undefined) return false;
  if (typeof a !== 'object' || typeof b !== 'object') return false;

  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) {
      return false;
    }
    for (let i = 0; i < a.length; i++) {
      if (!areReactNodesShallowEqual(a[i], b[i], depth + 1)) {
        return false;
      }
    }
    return true;
  }

  if (React.isValidElement(a) && React.isValidElement(b)) {
    if (a.type !== b.type || a.key !== b.key) return false;
    const refA = (a as unknown as { ref?: unknown }).ref;
    const refB = (b as unknown as { ref?: unknown }).ref;
    if (!Object.is(refA, refB)) return false;

    const propsA = a.props as Record<string, unknown>;
    const propsB = b.props as Record<string, unknown>;
    if (propsA === propsB) return true;

    const keysA = Object.keys(propsA);
    const keysB = Object.keys(propsB);
    if (keysA.length !== keysB.length) return false;

    for (let i = 0; i < keysA.length; i++) {
      const k = keysA[i];
      if (!Object.prototype.hasOwnProperty.call(propsB, k)) return false;
      if (k === 'children') {
        if (
          !areReactNodesShallowEqual(
            propsA.children as React.ReactNode,
            propsB.children as React.ReactNode,
            depth + 1
          )
        ) {
          return false;
        }
      } else if (!Object.is(propsA[k], propsB[k])) {
        return false;
      }
    }
    return true;
  }

  return false;
}

function upsertSharedSceneCallbacks(
  slotId: string,
  onPointerMissed?: (event: MouseEvent) => void,
  onSceneError?: (message: string) => void
): void {
  currentActiveCallbacks = { slotId, onPointerMissed, onSceneError };
}

function upsertSharedSceneContent(
  slotId: string,
  sceneKey: string,
  content: React.ReactNode
): void {
  if (
    currentActiveContent &&
    currentActiveContent.slotId === slotId &&
    currentActiveContent.sceneKey === sceneKey &&
    areReactNodesShallowEqual(currentActiveContent.content, content)
  ) {
    return;
  }
  currentActiveContent = { slotId, sceneKey, content };
  emitSceneContentSnapshot();
}

function unregisterSharedSceneSlot(slotId: string): void {
  let configChanged = false;
  let contentChanged = false;

  if (currentActiveConfig && currentActiveConfig.slotId === slotId) {
    currentActiveConfig = null;
    configChanged = true;
  }
  if (currentActiveContent && currentActiveContent.slotId === slotId) {
    currentActiveContent = null;
    contentChanged = true;
  }
  if (currentActiveCallbacks && currentActiveCallbacks.slotId === slotId) {
    currentActiveCallbacks = null;
  }

  if (configChanged) emitStageConfigSnapshot();
  if (contentChanged) emitSceneContentSnapshot();
}

function setSharedContextLostState(lost: boolean): void {
  if (currentContextLost === lost) return;
  currentContextLost = lost;
  emitContextLostSnapshot();
}

function resetSharedStageOnRelease(): void {
  const hadConfig = hasMountedAnySceneEver || currentActiveConfig !== null;
  const hadContent = currentActiveContent !== null;
  const hadLost = currentContextLost;
  if (!hadConfig && !hadContent && !hadLost) return;
  currentActiveConfig = null;
  currentActiveContent = null;
  currentActiveCallbacks = null;
  hasMountedAnySceneEver = false;
  currentContextLost = false;
  if (hadConfig) emitStageConfigSnapshot();
  if (hadContent) emitSceneContentSnapshot();
  if (hadLost) emitContextLostSnapshot();
}

/**
 * Solicita recrear explícitamente el contexto WebGL compartido
 * (solo ante pérdida de contexto irrecuperable o reintento manual).
 */
export function requestSharedWebglRetry(): void {
  const wasLost = currentContextLost;
  currentContextLost = false;
  currentRetryKey += 1;
  emitStageConfigSnapshot();
  if (wasLost) {
    emitContextLostSnapshot();
  }
}

/**
 * Permite a cualquier vista 3D consultar el estado del contexto WebGL compartido
 * y disparar un reintento manual si el dispositivo suspendió WebGL.
 */
export function useSharedWebglState() {
  const isContextLost = useSyncExternalStore(
    subscribeContextLostStore,
    getContextLostSnapshot,
    getContextLostSnapshot
  );
  return {
    isContextLost,
    retryWebgl: requestSharedWebglRetry,
  };
}

export interface SharedWebGLSceneProps {
  sceneKey: string;
  camera: SharedWebGLCameraConfig;
  dpr?: [number, number];
  shadows?: boolean;
  onPointerMissed?: (event: MouseEvent) => void;
  onSceneError?: (message: string) => void;
  children: React.ReactNode;
}

const DEFAULT_SHARED_DPR: [number, number] = [1, 1.2];

/**
 * Registra una escena 3D dentro del `<Canvas>` WebGL persistente compartido.
 * Al cambiar de vista (Ciudad ↔ Interiores ↔ Coliseo ↔ Combate), solo se
 * reemplaza el subárbol 3D sin destruir ni recrear el contexto WebGL.
 */
export const SharedWebGLScene: React.FC<SharedWebGLSceneProps> = React.memo(
  ({
    sceneKey,
    camera,
    dpr = DEFAULT_SHARED_DPR,
    shadows = false,
    onPointerMissed,
    onSceneError,
    children,
  }) => {
    const slotId = useId();
    const onPointerMissedRef = useRef(onPointerMissed);
    onPointerMissedRef.current = onPointerMissed;
    const onSceneErrorRef = useRef(onSceneError);
    onSceneErrorRef.current = onSceneError;

    const stableOnPointerMissed = useCallback((event: MouseEvent) => {
      onPointerMissedRef.current?.(event);
    }, []);

    const stableOnSceneError = useCallback((message: string) => {
      onSceneErrorRef.current?.(message);
    }, []);

    const dprMin = dpr[0];
    const dprMax = dpr[1];
    const camPosX = camera.position?.[0];
    const camPosY = camera.position?.[1];
    const camPosZ = camera.position?.[2];
    const camLookX = camera.lookAt?.[0];
    const camLookY = camera.lookAt?.[1];
    const camLookZ = camera.lookAt?.[2];
    const camFov = camera.fov;
    const camNear = camera.near;
    const camFar = camera.far;
    const hasPointerMissed = Boolean(onPointerMissed);
    const hasSceneError = Boolean(onSceneError);

    const stableDpr = useMemo<[number, number]>(() => [dprMin, dprMax], [dprMin, dprMax]);
    const stableCamera = useMemo<SharedWebGLCameraConfig>(
      () => ({
        position:
          camPosX !== undefined && camPosY !== undefined && camPosZ !== undefined
            ? [camPosX, camPosY, camPosZ]
            : undefined,
        lookAt:
          camLookX !== undefined && camLookY !== undefined && camLookZ !== undefined
            ? [camLookX, camLookY, camLookZ]
            : undefined,
        fov: camFov,
        near: camNear,
        far: camFar,
      }),
      [camPosX, camPosY, camPosZ, camLookX, camLookY, camLookZ, camFov, camNear, camFar]
    );

    // Registra callbacks sin disparar re-renders del host ni del contenido 3D
    useLayoutEffect(() => {
      upsertSharedSceneCallbacks(
        slotId,
        hasPointerMissed ? stableOnPointerMissed : undefined,
        hasSceneError ? stableOnSceneError : undefined
      );
    }, [slotId, hasPointerMissed, hasSceneError, stableOnPointerMissed, stableOnSceneError]);

    // Sincroniza configuración de escena únicamente cuando cambian valores reales de cámara/DPR/sombras/clave
    useLayoutEffect(() => {
      upsertSharedSceneConfig({
        slotId,
        sceneKey,
        camera: stableCamera,
        dpr: stableDpr,
        shadows,
      });
    }, [slotId, sceneKey, stableCamera, stableDpr, shadows]);

    // Sincroniza el subárbol 3D únicamente cuando cambia estructuralmente `children` o `sceneKey`
    useLayoutEffect(() => {
      upsertSharedSceneContent(slotId, sceneKey, children);
    }, [slotId, sceneKey, children]);

    // Limpia únicamente este slot al desmontarse la vista 3D
    useLayoutEffect(() => {
      return () => {
        unregisterSharedSceneSlot(slotId);
      };
    }, [slotId]);

    return null;
  }
);
SharedWebGLScene.displayName = 'SharedWebGLScene';

interface CanvasSceneErrorBoundaryProps {
  sceneKey: string;
  onError?: (message: string) => void;
  children: React.ReactNode;
}

interface CanvasSceneErrorBoundaryState {
  hasError: boolean;
}

/**
 * ErrorBoundary seguro para el reconciliador R3F (nunca devuelve nodos HTML dentro de <Canvas>).
 */
class CanvasSceneErrorBoundary extends Component<
  CanvasSceneErrorBoundaryProps,
  CanvasSceneErrorBoundaryState
> {
  state: CanvasSceneErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): CanvasSceneErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: unknown) {
    const msg =
      error instanceof Error
        ? error.message
        : 'Error inesperado al renderizar la escena 3D.';
    console.error('[SharedWebGLStage] Error en escena 3D:', error);
    this.props.onError?.(msg);
  }

  componentDidUpdate(prevProps: CanvasSceneErrorBoundaryProps) {
    if (prevProps.sceneKey !== this.props.sceneKey && this.state.hasError) {
      this.setState({ hasError: false });
    }
  }

  render() {
    if (this.state.hasError) {
      return null;
    }
    return this.props.children;
  }
}

interface WebGLRendererInternal {
  renderLists?: { dispose?: () => void };
  info?: { reset?: () => void };
}

function hasR3fAttachment(value: unknown): boolean {
  return Boolean(value && typeof value === 'object' && '__r3f' in value);
}

function disposeStandaloneSceneTexture(value: unknown): void {
  if (!isTextureObject(value)) return;
  const tex = value as THREE.Texture & {
    isRenderTargetTexture?: boolean;
    userData?: { sharedAsset?: boolean; isGlobalCache?: boolean };
  };
  if (tex.isRenderTargetTexture) return;
  if (tex.userData?.sharedAsset || tex.userData?.isGlobalCache) return;
  if (typeof tex.dispose === 'function') {
    try {
      tex.dispose();
    } catch (_) {}
  }
}

/**
 * Limpia cualquier `background`, `fog` o `environment` residual de la escena saliente
 * (tanto al pausar a `null` como al transicionar directamente de una escena A a otra B),
 * respetando objetos declarativos JSX (`__r3f`) recién montados por la escena entrante.
 */
function resetResidualSceneEnvironmentState(
  scene: THREE.Scene,
  forceClearAll: boolean
): void {
  if (forceClearAll || !hasR3fAttachment(scene.background)) {
    disposeStandaloneSceneTexture(scene.background);
    scene.background = null;
  }
  if (forceClearAll || !hasR3fAttachment(scene.fog)) {
    scene.fog = null;
  }
  if (forceClearAll || !hasR3fAttachment(scene.environment)) {
    disposeStandaloneSceneTexture(scene.environment);
    scene.environment = null;
  }
  const sceneWithIntensity = scene as THREE.Scene & { environmentIntensity?: number };
  if (typeof sceneWithIntensity.environmentIntensity === 'number') {
    sceneWithIntensity.environmentIntensity = 1;
  }
}

/**
 * Controlador interno que sincroniza cámara, DPR, sombras y limpieza de estado
 * sobre el mismo WebGLRenderer al transicionar entre escenas o pausar en pantallas 2D.
 */
const SharedWebGLSceneController: React.FC<{
  activeConfig: SharedWebGLSceneConfig | null;
}> = React.memo(({ activeConfig }) => {
  const { gl, scene, camera, setDpr } = useThree();
  const lastSceneKeyRef = useRef<string | null>(null);
  const lastAppliedDprRef = useRef<[number, number] | null>(null);
  const activeConfigRef = useRef<SharedWebGLSceneConfig | null>(activeConfig);
  activeConfigRef.current = activeConfig;

  const hasActiveScene = activeConfig !== null;
  const activeSceneKey = activeConfig?.sceneKey ?? null;
  const dprMin = activeConfig?.dpr?.[0] ?? DEFAULT_SHARED_DPR[0];
  const dprMax = activeConfig?.dpr?.[1] ?? DEFAULT_SHARED_DPR[1];
  const shadowsEnabled = Boolean(activeConfig?.shadows);

  // Configurar cámara y limpiar estado residual únicamente al cambiar `sceneKey`
  useLayoutEffect(() => {
    if (lastSceneKeyRef.current === activeSceneKey) return;
    const prevSceneKey = lastSceneKeyRef.current;
    lastSceneKeyRef.current = activeSceneKey;

    const rendererInternal = gl as unknown as WebGLRendererInternal;
    try {
      rendererInternal.renderLists?.dispose?.();
      rendererInternal.info?.reset?.();
    } catch (_) {}

    if (prevSceneKey !== null || activeSceneKey === null) {
      resetResidualSceneEnvironmentState(scene, activeSceneKey === null);
    }

    const currentCfg = activeConfigRef.current;
    if (!activeSceneKey || !currentCfg) {
      try {
        gl.setClearColor(0x020617, 0);
        gl.clear(true, true, true);
      } catch (_) {}
      return;
    }

    const camCfg = currentCfg.camera;
    if ((camera as THREE.PerspectiveCamera).isPerspectiveCamera) {
      const pCam = camera as THREE.PerspectiveCamera;
      pCam.fov = camCfg.fov ?? 45;
      pCam.near = camCfg.near ?? 0.5;
      pCam.far = camCfg.far ?? 1000;
      pCam.zoom = 1;
      if (camCfg.position) {
        pCam.position.set(camCfg.position[0], camCfg.position[1], camCfg.position[2]);
      } else {
        pCam.position.set(0, 12, 16);
      }
      pCam.up.set(0, 1, 0);
      if (camCfg.lookAt) {
        pCam.lookAt(camCfg.lookAt[0], camCfg.lookAt[1], camCfg.lookAt[2]);
      } else {
        pCam.lookAt(0, 1.2, 0);
      }
      pCam.updateProjectionMatrix();
    }

    gl.toneMapping = THREE.ACESFilmicToneMapping;
    gl.toneMappingExposure = 0.84;
    try {
      gl.setClearColor(0x020617, 0);
    } catch (_) {}
  }, [activeSceneKey, camera, gl, scene]);

  // Actualizar DPR únicamente cuando cambian los valores numéricos `[dprMin, dprMax]`
  useLayoutEffect(() => {
    if (!hasActiveScene) return;
    const prev = lastAppliedDprRef.current;
    if (prev && prev[0] === dprMin && prev[1] === dprMax) return;
    lastAppliedDprRef.current = [dprMin, dprMax];
    try {
      setDpr([dprMin, dprMax]);
    } catch (_) {}
  }, [hasActiveScene, dprMin, dprMax, setDpr]);

  // Activar/desactivar shadowMap únicamente cuando cambia `shadowsEnabled`
  useLayoutEffect(() => {
    if (!hasActiveScene) return;
    if (gl.shadowMap.enabled !== shadowsEnabled) {
      gl.shadowMap.enabled = shadowsEnabled;
      if (shadowsEnabled) {
        gl.shadowMap.type = THREE.PCFSoftShadowMap;
      }
      gl.shadowMap.needsUpdate = true;
    }
  }, [hasActiveScene, gl, shadowsEnabled]);

  return null;
});

/**
 * Suscriptor aislado para el subárbol 3D activo dentro del `<Canvas>`.
 * Permite actualizar `children` sin re-renderizar `<SharedWebGLCanvasHost>` ni `SharedWebGLSceneController`.
 */
const SharedWebGLSceneContent: React.FC<{
  onSceneError: (message: string) => void;
}> = React.memo(({ onSceneError }) => {
  const activeContent = useSyncExternalStore(
    subscribeSceneContentStore,
    getSceneContentSnapshot,
    getSceneContentSnapshot
  );

  if (!activeContent) {
    return null;
  }

  return (
    <CanvasSceneErrorBoundary
      key={activeContent.sceneKey}
      sceneKey={activeContent.sceneKey}
      onError={onSceneError}
    >
      {activeContent.content}
    </CanvasSceneErrorBoundary>
  );
});

const INITIAL_SHARED_CAMERA = {
  position: [0, 12, 16] as [number, number, number],
  fov: 45,
  near: 0.5,
  far: 320,
};

export interface SharedWebGLCanvasHostProps {
  /**
   * Cuando es `true` (p. ej. al volver a SPLASH/TITLE donde se purgan las cachés globales),
   * libera el contexto WebGL por completo hasta que se vuelva a entrar en una escena 3D.
   */
  releaseContext?: boolean;
}

/**
 * Host único del `<Canvas>` WebGL persistente de toda la aplicación.
 * - Se monta de forma diferida al abrir la primera escena 3D.
 * - Reutiliza el mismo contexto WebGL al cambiar entre Ciudad, Interiores, Coliseo y Combate.
 * - En pantallas 2D intermedias pausa el loop (`frameloop="never"`) y oculta el lienzo sin destruir WebGL.
 */
export const SharedWebGLCanvasHost: React.FC<SharedWebGLCanvasHostProps> = React.memo(({
  releaseContext = false,
}) => {
  const snapshot = useSyncExternalStore(
    subscribeStageConfigStore,
    getStageConfigSnapshot,
    getStageConfigSnapshot
  );
  const performanceProfile = usePerformanceProfile();
  const { isContextLost, handleCanvasCreated, resetContextLost } = useWebglContextRecovery();
  const [sceneErrorBanner, setSceneErrorBanner] = useState<string | null>(null);

  useEffect(() => {
    setSharedContextLostState(isContextLost);
  }, [isContextLost]);

  useEffect(() => {
    if (releaseContext) {
      resetContextLost();
      setSceneErrorBanner(null);
      resetSharedStageOnRelease();
    }
  }, [releaseContext, resetContextLost]);

  useEffect(() => {
    setSceneErrorBanner(null);
  }, [snapshot.activeConfig?.sceneKey, snapshot.retryKey]);

  const handlePointerMissed = useCallback((event: MouseEvent) => {
    currentActiveCallbacks?.onPointerMissed?.(event);
  }, []);

  const handleSceneCrash = useCallback((message: string) => {
    if (currentActiveCallbacks?.onSceneError) {
      currentActiveCallbacks.onSceneError(message);
    } else {
      setSceneErrorBanner(message);
    }
  }, []);

  const glConfig = useMemo(
    () => ({
      powerPreference: 'default' as WebGLPowerPreference,
      antialias: performanceProfile.antialias,
      preserveDrawingBuffer: false,
      failIfMajorPerformanceCaveat: false,
    }),
    [performanceProfile.antialias]
  );

  const shouldMountCanvas =
    !releaseContext && (snapshot.hasMountedAnyScene || Boolean(snapshot.activeConfig));
  const isVisible = Boolean(snapshot.activeConfig) && !releaseContext;

  if (!shouldMountCanvas) {
    return null;
  }

  return (
    <div
      className={`absolute inset-0 z-0 bg-slate-950 overflow-hidden transition-opacity duration-150 ${
        isVisible ? 'opacity-100 pointer-events-auto visible' : 'opacity-0 pointer-events-none invisible'
      }`}
      aria-hidden={!isVisible}
    >
      <Canvas
        key={`shared_webgl_${performanceProfile.antialias ? 'aa' : 'noaa'}_${snapshot.retryKey}`}
        frameloop={isVisible ? 'always' : 'never'}
        shadows={Boolean(snapshot.activeConfig?.shadows)}
        dpr={snapshot.activeConfig?.dpr ?? DEFAULT_SHARED_DPR}
        gl={glConfig}
        camera={INITIAL_SHARED_CAMERA}
        onCreated={handleCanvasCreated}
        onPointerMissed={handlePointerMissed}
        className="w-full h-full block"
      >
        <SharedWebGLSceneController activeConfig={snapshot.activeConfig} />
        <SharedWebGLSceneContent onSceneError={handleSceneCrash} />
      </Canvas>

      {sceneErrorBanner && isVisible && (
        <div className="absolute inset-0 z-40 flex items-center justify-center p-4 bg-black/80 pointer-events-auto">
          <div className="max-w-sm w-full px-5 py-4 rounded-2xl bg-slate-900/95 border border-rose-500/70 text-center shadow-2xl flex flex-col items-center gap-3">
            <div className="text-rose-300 font-serif font-bold text-sm">
              Error en la escena 3D
            </div>
            <p className="text-[11px] text-slate-300 font-sans leading-snug">
              {sceneErrorBanner}
            </p>
            <button
              type="button"
              onClick={() => {
                setSceneErrorBanner(null);
                requestSharedWebglRetry();
              }}
              className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-serif font-black text-xs shadow-lg transition active:scale-95 cursor-pointer"
            >
              🔄 Reintentar 3D
            </button>
          </div>
        </div>
      )}
    </div>
  );
});
SharedWebGLCanvasHost.displayName = 'SharedWebGLCanvasHost';

export default SharedWebGLCanvasHost;
