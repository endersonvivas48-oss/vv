import React, { useEffect, useState } from 'react';

export interface CityFpsMeterProps {
  className?: string;
}

/**
 * Medidor ligero de fotogramas por segundo. Se actualiza dos veces por segundo
 * y no bloquea el bucle de render del juego.
 */
export const CityFpsMeter: React.FC<CityFpsMeterProps> = ({ className = '' }) => {
  const [fps, setFps] = useState(0);

  useEffect(() => {
    let frameId = 0;
    let frames = 0;
    let lastSample = performance.now();

    const sample = (now: number) => {
      frameId = requestAnimationFrame(sample);
      frames += 1;
      const elapsed = now - lastSample;
      if (elapsed >= 500) {
        setFps(Math.round((frames * 1000) / elapsed));
        frames = 0;
        lastSample = now;
      }
    };

    frameId = requestAnimationFrame(sample);
    return () => cancelAnimationFrame(frameId);
  }, []);

  return (
    <span
      className={`pointer-events-none rounded-md bg-[#020617]/80 px-1.5 py-0.5 text-[8px] font-mono font-bold text-cyan-300 border border-cyan-400/25 ${className}`}
      title="Fotogramas por segundo"
    >
      {fps} FPS
    </span>
  );
};

export default CityFpsMeter;
