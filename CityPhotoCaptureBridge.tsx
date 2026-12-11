import { useEffect } from 'react';
import { useThree } from '@react-three/fiber';

/** Evento de ventana que solicita una captura limpia del canvas 3D. */
export const CITY_CAPTURE_PHOTO_EVENT = 'city:capture-photo';

/**
 * Captura el frame actual del canvas 3D y lo descarga como PNG.
 * Se renderiza una vez de forma síncrona antes de leer el buffer, por lo que
 * funciona aunque `preserveDrawingBuffer` esté desactivado.
 */
export const CityPhotoCaptureBridge = () => {
  const { gl, scene, camera } = useThree();

  useEffect(() => {
    const capture = () => {
      try {
        gl.render(scene, camera);
        const dataUrl = gl.domElement.toDataURL('image/png');
        const link = document.createElement('a');
        link.href = dataUrl;
        link.download = `ciudadela-${new Date().toISOString().replace(/[:.]/g, '-')}.png`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
      } catch (error) {
        console.warn('[CityPhotoCapture] No se pudo capturar la ciudad:', error);
      }
    };

    window.addEventListener(CITY_CAPTURE_PHOTO_EVENT, capture);
    return () => window.removeEventListener(CITY_CAPTURE_PHOTO_EVENT, capture);
  }, [gl, scene, camera]);

  return null;
};

export default CityPhotoCaptureBridge;
