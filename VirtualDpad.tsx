import React, { useEffect, useRef } from 'react';
import { virtualInput } from './virtualInput';
import { gameAudio, isAndroidDevice, useIsMobile } from './utils';

export interface VirtualDpadProps {
  onRotateCameraLeft?: () => void;
  onRotateCameraRight?: () => void;
}

interface DpadHoldButtonProps {
  label: string;
  ariaLabel: string;
  onChange: (active: boolean) => void;
}

const DpadHoldButton: React.FC<DpadHoldButtonProps> = ({ label, ariaLabel, onChange }) => {
  const pointerIdRef = useRef<number | null>(null);
  const capturedRef = useRef(false);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    return () => {
      pointerIdRef.current = null;
      capturedRef.current = false;
      onChangeRef.current(false);
    };
  }, []);

  const release = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (pointerIdRef.current !== null && e.pointerId !== pointerIdRef.current) return;
    pointerIdRef.current = null;
    capturedRef.current = false;
    onChangeRef.current(false);
  };

  return (
    <button
      type="button"
      aria-label={ariaLabel}
      style={{ WebkitTouchCallout: 'none' }}
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
        pointerIdRef.current = e.pointerId;
        capturedRef.current = false;
        if (e.currentTarget.isConnected) {
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
            capturedRef.current = true;
          } catch (_) {
            capturedRef.current = false;
          }
        }
        onChange(true);
      }}
      onPointerUp={release}
      onPointerCancel={release}
      onLostPointerCapture={release}
      onPointerLeave={(e) => {
        if (!capturedRef.current) {
          release(e);
        }
      }}
      className="w-12 h-12 min-w-[48px] min-h-[48px] rounded-full bg-slate-800 text-amber-300 font-bold border border-amber-500/60 active:bg-amber-500 active:text-black shadow flex items-center justify-center text-sm active:scale-95 select-none touch-none"
    >
      {label}
    </button>
  );
};

interface DpadCameraButtonProps {
  label: string;
  ariaLabel: string;
  onRotate: () => void;
}

const DpadCameraButton: React.FC<DpadCameraButtonProps> = ({ label, ariaLabel, onRotate }) => {
  const trigger = () => {
    gameAudio.playCrispClick();
    onRotate();
  };

  return (
    <button
      type="button"
      aria-label={ariaLabel}
      title={ariaLabel}
      style={{ WebkitTouchCallout: 'none' }}
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
        trigger();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          trigger();
        }
      }}
      className="w-12 h-12 min-w-[48px] min-h-[48px] rounded-full bg-slate-900/95 text-cyan-300 font-bold border border-cyan-400/65 active:bg-cyan-400 active:text-slate-950 shadow flex items-center justify-center text-base active:scale-95 select-none touch-none cursor-pointer"
    >
      {label}
    </button>
  );
};

export const VirtualDpad: React.FC<VirtualDpadProps> = ({
  onRotateCameraLeft,
  onRotateCameraRight,
}) => {
  const isMobile = useIsMobile();
  const isAndroid = isAndroidDevice();
  const shouldShow = isMobile || isAndroid;

  useEffect(() => {
    return () => {
      virtualInput.reset();
    };
  }, []);

  if (!shouldShow) return null;

  return (
    <div
      style={{
        bottom: 'calc(20px + env(safe-area-inset-bottom, 0px))',
        right: 'calc(16px + env(safe-area-inset-right, 0px))',
        WebkitTouchCallout: 'none',
      }}
      onContextMenu={(e) => e.preventDefault()}
      className={`absolute z-30 pointer-events-auto grid grid-cols-3 gap-2 p-2 rounded-2xl border border-amber-500/40 select-none touch-none ${
        isAndroid ? 'bg-black/85' : 'bg-black/60 backdrop-blur-sm'
      }`}
    >
      {onRotateCameraLeft ? (
        <DpadCameraButton
          label="↺"
          ariaLabel="Girar cámara a la izquierda"
          onRotate={onRotateCameraLeft}
        />
      ) : (
        <div className="w-12 h-12" aria-hidden="true" />
      )}

      <DpadHoldButton
        label="▲"
        ariaLabel="Avanzar"
        onChange={virtualInput.setUp}
      />

      {onRotateCameraRight ? (
        <DpadCameraButton
          label="↻"
          ariaLabel="Girar cámara a la derecha"
          onRotate={onRotateCameraRight}
        />
      ) : (
        <div className="w-12 h-12" aria-hidden="true" />
      )}

      <DpadHoldButton
        label="◀"
        ariaLabel="Mover a la izquierda"
        onChange={virtualInput.setLeft}
      />
      <DpadHoldButton
        label="▼"
        ariaLabel="Retroceder"
        onChange={virtualInput.setDown}
      />
      <DpadHoldButton
        label="▶"
        ariaLabel="Mover a la derecha"
        onChange={virtualInput.setRight}
      />
    </div>
  );
};

export default VirtualDpad;
