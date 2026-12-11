import { preloadCityFloorGlb, isCityFloorGlbSettled, disposeCityFloorGlbAsset } from './CityFloor3D';
import { getFloorRenderMode } from './floorSpriteRenderer';
import { preloadMedievalHouseGlb, isMedievalHouseGlbSettled, disposeMedievalHouseGlbAsset } from './MedievalHouse';
import { preloadChurchGlb, isChurchGlbSettled, disposeChurchGlbAsset } from './MedievalChurch';
import { loadDistrictGlbModel, isDistrictGlbSettled, disposeDistrictGlbAssets } from './ProceduralDistrict';
import {
  preloadMedievalStallGlb,
  preloadMedievalFountainGlb,
  preloadMedievalLampGlb,
  isMedievalStallGlbSettled,
  isMedievalFountainGlbSettled,
  isMedievalLampGlbSettled,
  disposeCityAtmosphereGlbAssets,
} from './MedievalCityAtmosphere';
import {
  preloadCratesGlb,
  preloadBarrelGlb,
  preloadPotGlb,
  isCratesGlbSettled,
  isBarrelGlbSettled,
  isPotGlbSettled,
  disposeMedievalPropsGlbAssets,
} from './MedievalProps';
import { disposeLazyGlbCache } from './gltfLoaderSingleton';
import { disposeDecimationWorker, isMobileOptimizationTarget } from './glbRuntimeOptimizer';

export type CityPreloadProgressCallback = (loaded: number, total: number, currentLabel: string) => void;

let cityPreloadPromise: Promise<void> | null = null;
let cityPreloadEpoch = 0;
let cityLoadSettled = false;
let lastSettledCount = 0;
let lastTotalCount = 12;
let lastProgressLabel = 'Cargando modelos 3D de la Ciudadela...';
const progressListeners = new Set<CityPreloadProgressCallback>();

/**
 * Topes duros por modelo y presupuesto global de precarga.
 * Solo los hitos arquitectónicos principales bloquean la entrada a la ciudad;
 * los accesorios decorativos (puestos, faroles, cajas, barriles y maceteros)
 * cuentan con modelos low-poly inmediatos y se cargan 1 a 1 en segundo plano.
 */
const DEFAULT_TASK_SETTLE_TIMEOUT_MS = 8000;
const HERO_TASK_SETTLE_TIMEOUT_MS = 10000;
const TOTAL_PRELOAD_BUDGET_MS = 18000;
const completedOrTimedOutTaskLabels = new Set<string>();
let backgroundPropsScheduledEpoch = -1;

interface CityPreloadTask {
  label: string;
  timeoutMs?: number;
  isDone: () => boolean;
  run: () => Promise<unknown>;
}

function isMobileClient(): boolean {
  return isMobileOptimizationTarget();
}

function buildCityPreloadTasks(): CityPreloadTask[] {
  return [
    ...(getFloorRenderMode() === '3D'
      ? [
          {
            label: 'Cargando suelo de la ciudadela...',
            timeoutMs: HERO_TASK_SETTLE_TIMEOUT_MS,
            isDone: isCityFloorGlbSettled,
            run: () => preloadCityFloorGlb(),
          },
        ]
      : []),
    {
      label: 'Descargando santuario y capilla...',
      timeoutMs: HERO_TASK_SETTLE_TIMEOUT_MS,
      isDone: isChurchGlbSettled,
      run: () => preloadChurchGlb(),
    },
    {
      label: 'Descargando Taberna Astral...',
      timeoutMs: HERO_TASK_SETTLE_TIMEOUT_MS,
      isDone: () => isDistrictGlbSettled('TAVERN'),
      run: () => loadDistrictGlbModel('TAVERN'),
    },
    {
      label: 'Descargando Forja de Dados...',
      timeoutMs: HERO_TASK_SETTLE_TIMEOUT_MS,
      isDone: () => isDistrictGlbSettled('FORGE'),
      run: () => loadDistrictGlbModel('FORGE'),
    },
    {
      label: 'Descargando Tienda de Solomon...',
      timeoutMs: HERO_TASK_SETTLE_TIMEOUT_MS,
      isDone: () => isDistrictGlbSettled('SHOP'),
      run: () => loadDistrictGlbModel('SHOP'),
    },
    {
      label: 'Descargando Gran Arena y Coliseo...',
      timeoutMs: HERO_TASK_SETTLE_TIMEOUT_MS,
      isDone: () => isDistrictGlbSettled('ARENA'),
      run: () => loadDistrictGlbModel('ARENA'),
    },
    {
      label: 'Descargando fuente de la plaza...',
      timeoutMs: DEFAULT_TASK_SETTLE_TIMEOUT_MS,
      isDone: isMedievalFountainGlbSettled,
      run: () => preloadMedievalFountainGlb(),
    },
    {
      label: 'Descargando casas medievales...',
      timeoutMs: DEFAULT_TASK_SETTLE_TIMEOUT_MS,
      isDone: isMedievalHouseGlbSettled,
      run: () => preloadMedievalHouseGlb(),
    },
  ];
}

function scheduleBackgroundDecorativePropsPreload(preloadEpoch: number): void {
  if (backgroundPropsScheduledEpoch === preloadEpoch) return;
  backgroundPropsScheduledEpoch = preloadEpoch;

  const propTasks: CityPreloadTask[] = [
    {
      label: 'Descargando puestos del mercado...',
      isDone: isMedievalStallGlbSettled,
      run: () => preloadMedievalStallGlb(),
    },
    {
      label: 'Descargando faroles de la avenida...',
      isDone: isMedievalLampGlbSettled,
      run: () => preloadMedievalLampGlb(),
    },
    {
      label: 'Descargando cajas y provisiones...',
      isDone: isCratesGlbSettled,
      run: () => preloadCratesGlb(),
    },
    {
      label: 'Descargando barriles medievales...',
      isDone: isBarrelGlbSettled,
      run: () => preloadBarrelGlb(),
    },
    {
      label: 'Descargando maceteros ornamentales...',
      isDone: isPotGlbSettled,
      run: () => preloadPotGlb(),
    },
  ];

  // Cargar accesorios decorativos estrictamente de 1 en 1 en segundo plano tras entrar a la ciudad
  setTimeout(() => {
    void (async () => {
      for (const propTask of propTasks) {
        if (preloadEpoch !== cityPreloadEpoch) return;
        if (propTask.isDone()) continue;
        try {
          await runCityPreloadTask(propTask, preloadEpoch, 8000);
        } catch (_) {}
        if (preloadEpoch !== cityPreloadEpoch) return;
        await new Promise((r) => setTimeout(r, isMobileClient() ? 180 : 80));
      }
    })();
  }, 600);
}

function isTaskSettled(task: CityPreloadTask): boolean {
  return task.isDone() || completedOrTimedOutTaskLabels.has(task.label);
}

function runCityPreloadTask(
  task: CityPreloadTask,
  preloadEpoch: number,
  remainingBudgetMs: number
): Promise<void> {
  return new Promise<void>((resolve) => {
    let finished = false;
    let timerId: ReturnType<typeof setTimeout> | null = null;
    const finish = () => {
      if (finished) return;
      finished = true;
      if (timerId !== null) {
        clearTimeout(timerId);
        timerId = null;
      }
      if (preloadEpoch === cityPreloadEpoch) {
        completedOrTimedOutTaskLabels.add(task.label);
      }
      resolve();
    };
    const baseTimeout = task.timeoutMs ?? DEFAULT_TASK_SETTLE_TIMEOUT_MS;
    const effectiveTimeout = Math.max(800, Math.min(baseTimeout, remainingBudgetMs));
    timerId = setTimeout(finish, effectiveTimeout);
    try {
      Promise.resolve(task.run()).then(finish, finish);
    } catch (_) {
      finish();
    }
  });
}

export function isCityEnvironmentLoadSettled(): boolean {
  const allCoreSettled =
    isCityFloorGlbSettled() &&
    isChurchGlbSettled() &&
    isDistrictGlbSettled('TAVERN') &&
    isDistrictGlbSettled('FORGE') &&
    isDistrictGlbSettled('SHOP') &&
    isDistrictGlbSettled('ARENA') &&
    isMedievalFountainGlbSettled() &&
    isMedievalHouseGlbSettled();

  cityLoadSettled = allCoreSettled || buildCityPreloadTasks().every(isTaskSettled);
  return cityLoadSettled;
}

/**
 * Libera el bloqueo de la pantalla de carga si alguna tarea remota se demoró demasiado,
 * dejando que los GLBs restantes terminen de descargarse e intercambiarse en segundo plano.
 */
export function forceSettleCityEnvironmentPreload(): void {
  const tasks = buildCityPreloadTasks();
  tasks.forEach((task) => {
    if (!isTaskSettled(task)) {
      completedOrTimedOutTaskLabels.add(task.label);
    }
  });
  lastTotalCount = tasks.length;
  lastSettledCount = tasks.length;
  lastProgressLabel = 'Modelos 3D de la Ciudadela listos';
  cityLoadSettled = true;
  progressListeners.forEach((fn) => {
    try {
      fn(lastSettledCount, lastTotalCount, lastProgressLabel);
    } catch (_) {}
  });
  scheduleBackgroundDecorativePropsPreload(cityPreloadEpoch);
}

export function getCityPreloadProgress(): { loaded: number; total: number; currentLabel: string } {
  return {
    loaded: lastSettledCount,
    total: lastTotalCount,
    currentLabel: lastProgressLabel,
  };
}

export function cancelCityEnvironmentPreload(): void {
  cityPreloadEpoch += 1;
  cityPreloadPromise = null;
  progressListeners.clear();
  completedOrTimedOutTaskLabels.clear();
  cityLoadSettled = false;
}

export function preloadCityEnvironmentModels(
  onProgress?: CityPreloadProgressCallback
): Promise<void> {
  if (isCityEnvironmentLoadSettled()) {
    onProgress?.(lastTotalCount, lastTotalCount, 'Modelos 3D de la Ciudadela listos');
    return Promise.resolve();
  }

  if (onProgress) {
    progressListeners.add(onProgress);
    if (lastSettledCount > 0) {
      onProgress(lastSettledCount, lastTotalCount, lastProgressLabel);
    }
  }

  if (cityPreloadPromise) {
    return cityPreloadPromise.finally(() => {
      if (onProgress) progressListeners.delete(onProgress);
    });
  }

  const isMobile = isMobileClient();
  const preloadEpoch = cityPreloadEpoch;

  const tasks = buildCityPreloadTasks();

  lastTotalCount = tasks.length;
  lastSettledCount = tasks.filter(isTaskSettled).length;

  // En móvil procesar estrictamente 1 GLB a la vez y en PC máximo 2 para evitar picos de RAM/CPU
  const batchSize = isMobile ? 1 : 2;
  const pendingTasks = tasks.filter((t) => !isTaskSettled(t));
  const startedAt = Date.now();

  let promise: Promise<void> | null = null;
  promise = (async () => {
    for (let i = 0; i < pendingTasks.length; i += batchSize) {
      if (preloadEpoch !== cityPreloadEpoch) {
        return;
      }

      const remainingBudget = TOTAL_PRELOAD_BUDGET_MS - (Date.now() - startedAt);
      if (remainingBudget <= 0) {
        // Presupuesto global agotado: lanzar el resto en segundo plano y entrar a la ciudad
        for (let j = i; j < pendingTasks.length; j++) {
          const deferred = pendingTasks[j];
          completedOrTimedOutTaskLabels.add(deferred.label);
          try {
            void Promise.resolve(deferred.run()).catch(() => null);
          } catch (_) {}
        }
        lastSettledCount = lastTotalCount;
        lastProgressLabel = 'Modelos 3D de la Ciudadela listos';
        progressListeners.forEach((fn) => {
          try {
            fn(lastSettledCount, lastTotalCount, lastProgressLabel);
          } catch (_) {}
        });
        break;
      }

      const batch = pendingTasks.slice(i, i + batchSize);
      if (batch.length > 0 && preloadEpoch === cityPreloadEpoch) {
        lastProgressLabel = batch[0].label;
        progressListeners.forEach((fn) => {
          try {
            fn(lastSettledCount, lastTotalCount, lastProgressLabel);
          } catch (_) {}
        });
      }
      await Promise.all(
        batch.map((task) =>
          runCityPreloadTask(task, preloadEpoch, remainingBudget).finally(() => {
            if (preloadEpoch !== cityPreloadEpoch) {
              return;
            }
            lastSettledCount = Math.min(lastTotalCount, tasks.filter(isTaskSettled).length);
            lastProgressLabel = task.label;
            progressListeners.forEach((fn) => {
              try {
                fn(lastSettledCount, lastTotalCount, lastProgressLabel);
              } catch (_) {}
            });
          })
        )
      );

      if (preloadEpoch !== cityPreloadEpoch) {
        return;
      }

      // Pausa breve entre lotes para ceder el hilo principal
      if (i + batchSize < pendingTasks.length) {
        await new Promise((r) => setTimeout(r, isMobile ? 40 : 16));
        if (preloadEpoch !== cityPreloadEpoch) {
          return;
        }
      }
    }

    if (preloadEpoch === cityPreloadEpoch) {
      tasks.forEach((t) => completedOrTimedOutTaskLabels.add(t.label));
      lastSettledCount = lastTotalCount;
      cityLoadSettled = true;
      scheduleBackgroundDecorativePropsPreload(preloadEpoch);
    }
  })().finally(() => {
    if (cityPreloadPromise === promise) {
      cityPreloadPromise = null;
      progressListeners.clear();
    }
    if (onProgress) {
      progressListeners.delete(onProgress);
    }
  });

  cityPreloadPromise = promise;
  return promise;
}

/**
 * Libera los modelos GLB pesados de la Ciudadela únicamente cuando se fuerza de forma explícita
 * (por ejemplo, al regresar al menú principal/título o cancelar la pantalla de carga),
 * incrementando la generación (`epoch`) para descartar descargas u optimizaciones en curso.
 */
export function disposeUnusedCityAssets(force = false): void {
  if (!force) {
    return;
  }
  cityPreloadEpoch += 1;
  cityPreloadPromise = null;
  progressListeners.clear();
  completedOrTimedOutTaskLabels.clear();
  backgroundPropsScheduledEpoch = -1;

  disposeCityFloorGlbAsset();
  disposeChurchGlbAsset();
  disposeDistrictGlbAssets();
  disposeCityAtmosphereGlbAssets();
  disposeMedievalHouseGlbAsset();
  disposeMedievalPropsGlbAssets();
  disposeLazyGlbCache();
  disposeDecimationWorker();
  cityLoadSettled = false;
  lastSettledCount = 0;
  lastProgressLabel = 'Cargando modelos 3D de la Ciudadela...';
}
