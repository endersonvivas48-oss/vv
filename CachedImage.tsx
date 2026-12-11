import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  saveVerifiedUrl,
  invalidateVerifiedUrl,
  markUrlFailed,
  optimizeCandidateUrls,
} from './imageOptimizer';

export interface CachedImageProps extends React.ImgHTMLAttributes<HTMLImageElement> {
  cacheKey: string;
  candidateUrls: string[];
  fallbackPlaceholder?: React.ReactNode;
}

function buildOrderedUrls(cacheKey: string, candidateUrls: string[]): string[] {
  const sanitizedCandidates = Array.isArray(candidateUrls)
    ? candidateUrls.filter((u) => Boolean(u) && !u.startsWith('blob:'))
    : [];
  return optimizeCandidateUrls(cacheKey, sanitizedCandidates);
}

/**
 * Resuelve una URL remota a un blob local usando SOLO Cache Storage (sin red).
 * Recorre TODAS las cachés del origen para no depender de nombres fijos.
 */
async function resolveCachedBlobUrl(
  url: string,
  shouldAbort?: () => boolean
): Promise<string | null> {
  if (!url || typeof window === 'undefined' || !('caches' in window)) return null;
  if (!/^https?:\/\//i.test(url)) return null;
  if (shouldAbort?.()) return null;
  let names: string[] = [];
  try {
    names = await window.caches.keys();
  } catch (_) {
    return null;
  }
  if (shouldAbort?.()) return null;
  for (const cacheName of names) {
    if (shouldAbort?.()) return null;
    try {
      const cache = await window.caches.open(cacheName);
      if (shouldAbort?.()) return null;
      const cached = await cache.match(url, { ignoreVary: true });
      if (shouldAbort?.()) return null;
      if (cached && cached.ok) {
        const blob = await cached.blob();
        if (shouldAbort?.()) return null;
        if (blob && blob.size > 0) {
          return URL.createObjectURL(blob);
        }
      }
    } catch (_) {}
  }
  return null;
}

/**
 * Componente unificado para renderizar imágenes remotas con caché verificada
 * y soporte determinista de cascada de fallback sin peticiones 404 repetidas.
 */
export const CachedImage: React.FC<CachedImageProps> = React.memo(({
  cacheKey,
  candidateUrls,
  fallbackPlaceholder,
  alt = '',
  className = '',
  style,
  onError: userOnError,
  onLoad: userOnLoad,
  src: _ignoredSrc,
  loading = 'eager',
  decoding = 'async',
  ...restProps
}) => {
  const urlsKey = useMemo(
    () => (Array.isArray(candidateUrls) ? candidateUrls.filter(Boolean).join('|') : ''),
    [candidateUrls]
  );

  const [urlsToTry, setUrlsToTry] = useState<string[]>(() =>
    buildOrderedUrls(cacheKey, candidateUrls)
  );
  const [currentIdx, setCurrentIdx] = useState(0);
  const [failed, setFailed] = useState(false);
  const [localSrcByUrl, setLocalSrcByUrl] = useState<Record<string, string>>({});
  const objectUrlsRef = useRef<string[]>([]);
  const isMountedRef = useRef(true);
  const generationRef = useRef(0);
  const pendingCacheReadsRef = useRef<Map<string, Promise<string | null>>>(new Map());
  const localSrcMapRef = useRef<Record<string, string>>({});
  const brokenLocalUrlsRef = useRef<Set<string>>(new Set());
  const prevCacheKeyRef = useRef(cacheKey);
  const loadedSrcRef = useRef<string>('');
  const loadedRawSrcRef = useRef<string>('');
  const currentSrcRef = useRef<string>('');
  const candidateUrlsRef = useRef(candidateUrls);
  candidateUrlsRef.current = candidateUrls;

  const revokeTrackedObjectUrls = useCallback(() => {
    objectUrlsRef.current.forEach((objectUrl) => {
      try {
        URL.revokeObjectURL(objectUrl);
      } catch (_) {}
    });
    objectUrlsRef.current = [];
  }, []);

  useEffect(() => {
    const nextUrls = buildOrderedUrls(cacheKey, candidateUrlsRef.current);
    const cacheKeyChanged = prevCacheKeyRef.current !== cacheKey;
    prevCacheKeyRef.current = cacheKey;

    if (cacheKeyChanged) {
      generationRef.current += 1;
      pendingCacheReadsRef.current.clear();
      brokenLocalUrlsRef.current.clear();
      revokeTrackedObjectUrls();
      localSrcMapRef.current = {};
      setLocalSrcByUrl({});
      loadedSrcRef.current = '';
      loadedRawSrcRef.current = '';
      setUrlsToTry(nextUrls);
      setCurrentIdx(0);
      setFailed(nextUrls.length === 0);
      return;
    }

    const activeLookupSrc = loadedRawSrcRef.current || loadedSrcRef.current;
    const preservedIdx = activeLookupSrc ? nextUrls.indexOf(activeLookupSrc) : -1;

    setUrlsToTry(nextUrls);
    if (preservedIdx !== -1) {
      setCurrentIdx(preservedIdx);
      setFailed(false);
    } else {
      generationRef.current += 1;
      pendingCacheReadsRef.current.clear();
      brokenLocalUrlsRef.current.clear();
      revokeTrackedObjectUrls();
      localSrcMapRef.current = {};
      setLocalSrcByUrl({});
      loadedSrcRef.current = '';
      loadedRawSrcRef.current = '';
      setCurrentIdx(0);
      setFailed(nextUrls.length === 0);
    }
  }, [cacheKey, urlsKey, revokeTrackedObjectUrls]);

  const rawSrc = urlsToTry[currentIdx] || '';
  const currentSrc = localSrcByUrl[rawSrc] || rawSrc;
  currentSrcRef.current = currentSrc;
  const rawSrcRef = useRef('');
  rawSrcRef.current = rawSrc;
  const urlsToTryRef = useRef<string[]>([]);
  urlsToTryRef.current = urlsToTry;

  const resolveFromCache = useCallback(async (url: string, expectedGen?: number): Promise<string | null> => {
    if (!url || url.startsWith('blob:') || url.startsWith('data:')) return null;
    if (!isMountedRef.current || brokenLocalUrlsRef.current.has(url)) return null;
    const known = localSrcMapRef.current[url];
    if (known) return known;

    const gen = expectedGen ?? generationRef.current;
    const inFlight = pendingCacheReadsRef.current.get(url);
    if (inFlight) {
      const sharedUrl = await inFlight;
      if (!isMountedRef.current || generationRef.current !== gen) return null;
      return sharedUrl;
    }

    const shouldAbort = () => !isMountedRef.current || generationRef.current !== gen;
    const readPromise = resolveCachedBlobUrl(url, shouldAbort).then((objectUrl) => {
      if (!objectUrl) return null;
      // Si se desmontó o cambió de imagen mientras resolvía Cache Storage, revocar inmediatamente
      if (shouldAbort()) {
        try {
          URL.revokeObjectURL(objectUrl);
        } catch (_) {}
        return null;
      }
      const alreadyKnown = localSrcMapRef.current[url];
      if (alreadyKnown) {
        try {
          URL.revokeObjectURL(objectUrl);
        } catch (_) {}
        return alreadyKnown;
      }
      objectUrlsRef.current.push(objectUrl);
      localSrcMapRef.current = { ...localSrcMapRef.current, [url]: objectUrl };
      setLocalSrcByUrl((prev) => (prev[url] ? prev : { ...prev, [url]: objectUrl }));
      return objectUrl;
    });

    pendingCacheReadsRef.current.set(url, readPromise);
    try {
      return await readPromise;
    } finally {
      if (pendingCacheReadsRef.current.get(url) === readPromise) {
        pendingCacheReadsRef.current.delete(url);
      }
    }
  }, []);

  /**
   * Busca el binario ya descargado en CUALQUIERA de los espejos candidatos.
   * La descarga pudo guardarlo con la URL de raw aunque se intente primero jsDelivr.
   */
  const resolveFromAnyMirror = useCallback(
    async (expectedTarget?: string, expectedGen?: number): Promise<string | null> => {
      const target = expectedTarget ?? rawSrcRef.current;
      const gen = expectedGen ?? generationRef.current;
      if (!target || !isMountedRef.current || generationRef.current !== gen) return null;
      const candidates = [target, ...urlsToTryRef.current.filter((u) => u !== target)];
      for (const candidate of candidates) {
        if (!isMountedRef.current || generationRef.current !== gen) return null;
        const objectUrl = await resolveFromCache(candidate, gen);
        if (objectUrl) {
          if (!isMountedRef.current || generationRef.current !== gen) return null;
          if (candidate !== target && !localSrcMapRef.current[target]) {
            localSrcMapRef.current = { ...localSrcMapRef.current, [target]: objectUrl };
            setLocalSrcByUrl((prev) =>
              prev[target] ? prev : { ...prev, [target]: objectUrl }
            );
          }
          return objectUrl;
        }
      }
      return null;
    },
    [resolveFromCache]
  );

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      pendingCacheReadsRef.current.clear();
      brokenLocalUrlsRef.current.clear();
      localSrcMapRef.current = {};
      revokeTrackedObjectUrls();
    };
  }, [revokeTrackedObjectUrls]);

  // Sin conexion: intentar primero el binario ya descargado en disco.
  useEffect(() => {
    if (typeof navigator !== 'undefined' && navigator.onLine !== false) return;
    if (!rawSrc || rawSrc.startsWith('blob:') || localSrcMapRef.current[rawSrc]) return;
    void resolveFromAnyMirror(rawSrc, generationRef.current);
  }, [rawSrc, resolveFromAnyMirror]);

  const handleError = useCallback(
    (e: React.SyntheticEvent<HTMLImageElement, Event>) => {
      if (loadedSrcRef.current === currentSrc) {
        loadedSrcRef.current = '';
        loadedRawSrcRef.current = '';
      }

      const failedRawSrc = rawSrc;
      const failedIdx = currentIdx;
      const gen = generationRef.current;

      void (async () => {
        const alreadyLocal = failedRawSrc ? localSrcMapRef.current[failedRawSrc] : '';
        if (!alreadyLocal && failedRawSrc && !brokenLocalUrlsRef.current.has(failedRawSrc)) {
          // Intentar recuperar el binario desde Cache Storage ANTES de invalidar o marcar
          // el espejo remoto como fallido (evita falsos fallos globales sin red o con microcortes).
          const cached = await resolveFromAnyMirror(failedRawSrc, gen);
          if (cached) return;
        }

        if (!isMountedRef.current || generationRef.current !== gen || rawSrcRef.current !== failedRawSrc) {
          return;
        }

        if (alreadyLocal) {
          // Si falló un blob: local, descartar esa entrada y revocarlo si no lo usa otro espejo,
          // sin penalizar la URL remota.
          brokenLocalUrlsRef.current.add(failedRawSrc);
          const nextMap = { ...localSrcMapRef.current };
          delete nextMap[failedRawSrc];
          localSrcMapRef.current = nextMap;
          const stillReferenced = Object.values(nextMap).includes(alreadyLocal);
          if (!stillReferenced && alreadyLocal.startsWith('blob:')) {
            objectUrlsRef.current = objectUrlsRef.current.filter((u) => u !== alreadyLocal);
            try {
              URL.revokeObjectURL(alreadyLocal);
            } catch (_) {}
          }
          setLocalSrcByUrl((prev) => {
            if (!prev[failedRawSrc]) return prev;
            const copy = { ...prev };
            delete copy[failedRawSrc];
            return copy;
          });
          // Si hay conexión, permitir que <img src={failedRawSrc}> reintente la URL remota una vez
          if (typeof navigator === 'undefined' || navigator.onLine !== false) {
            return;
          }
        } else if (
          failedRawSrc &&
          !failedRawSrc.startsWith('blob:') &&
          !failedRawSrc.startsWith('data:') &&
          (typeof navigator === 'undefined' || navigator.onLine !== false)
        ) {
          invalidateVerifiedUrl(cacheKey, failedRawSrc);
          markUrlFailed(failedRawSrc);
        }

        if (failedIdx < urlsToTryRef.current.length - 1) {
          setCurrentIdx((prev) => (prev === failedIdx ? prev + 1 : prev));
          return;
        }

        setFailed(true);
        userOnError?.(e);
      })();
    },
    [cacheKey, currentSrc, currentIdx, userOnError, rawSrc, resolveFromAnyMirror]
  );

  const handleLoad = useCallback(
    (e: React.SyntheticEvent<HTMLImageElement, Event>) => {
      if (currentSrc) {
        loadedSrcRef.current = currentSrc;
        loadedRawSrcRef.current = rawSrc;
        if (!currentSrc.startsWith('blob:') && !currentSrc.startsWith('data:')) {
          saveVerifiedUrl(cacheKey, currentSrc);
        }
      }
      userOnLoad?.(e);
    },
    [cacheKey, currentSrc, rawSrc, userOnLoad]
  );

  if (failed || !currentSrc) {
    if (fallbackPlaceholder) {
      return <>{fallbackPlaceholder}</>;
    }
    return (
      <div className={`flex items-center justify-center bg-slate-900 text-slate-500 text-xs font-serif ${className}`}>
        <span>{alt || 'Sin imagen'}</span>
      </div>
    );
  }

  return (
    <img
      {...restProps}
      src={currentSrc}
      alt={alt}
      loading={loading}
      decoding={decoding}
      className={className}
      style={style}
      onError={handleError}
      onLoad={handleLoad}
    />
  );
});

CachedImage.displayName = 'CachedImage';

export default CachedImage;
