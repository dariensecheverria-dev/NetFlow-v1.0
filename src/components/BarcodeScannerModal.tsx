import React, { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { X, CameraOff } from 'lucide-react';
import { Modal } from './Modal';

interface BarcodeScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onScan: (decodedText: string) => void;
}

export const BarcodeScannerModal: React.FC<BarcodeScannerModalProps> = ({ isOpen, onClose, onScan }) => {
  const html5QrCode = useRef<Html5Qrcode | null>(null);
  const [errorDesc, setErrorDesc] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;
    let cameraPromise: Promise<any> | null = null;
    
    if (isOpen) {
      setErrorDesc(null);
      
      const startCamera = async () => {
        // html5QrCode expects the ID of the element to exist in DOM.
        // It does because we render `<div id="reader">` synchronously when `isOpen` is true
        html5QrCode.current = new Html5Qrcode("reader");
        
        const config = {
          fps: 10,
          qrbox: { width: 250, height: 250 },
          aspectRatio: 1.0,
          formatsToSupport: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15] 
        };
        
        const onSuccess = (decodedText: string) => {
          if (html5QrCode.current) {
            html5QrCode.current.pause(); // Pause scan after success
          }
          onScan(decodedText);
          // Resume scanning after a brief delay
          setTimeout(() => {
            if (isMounted && html5QrCode.current && html5QrCode.current.getState() !== 1) { 
              html5QrCode.current.resume();
            }
          }, 1500);
        };

        const onFail = () => {}; // Ignore ongoing read failures

        try {
          cameraPromise = html5QrCode.current.start(
            { facingMode: "environment" },
            config,
            onSuccess,
            onFail
          );
          await cameraPromise;
        } catch (err: any) {
          console.warn("Camera start error (environment):", err);
          if (!isMounted) return;
          
          try {
            // Fallback to any camera if environment gives AbortError/NotAllowed
            cameraPromise = html5QrCode.current.start(
              { facingMode: "user" },
              config,
              onSuccess,
              onFail
            );
            await cameraPromise;
          } catch (fallbackErr: any) {
            console.error("Camera fallback start error:", fallbackErr);
            if (isMounted) {
              setErrorDesc(`No se pudo iniciar la cámara: ${fallbackErr?.message || 'Verifique permisos'}.`);
            }
          }
        }
      };

      // Slight delay (10ms) just to ensure React has fully committed the `reader` div to DOM
      // while trying to stay within the user-gesture cycle.
      const timer = setTimeout(() => {
        if (isMounted) startCamera();
      }, 10);

      return () => {
        isMounted = false;
        clearTimeout(timer);
        if (html5QrCode.current) {
          const stopCamera = async () => {
            try {
              if (cameraPromise) {
                await cameraPromise; // Wait for it to start before trying to stop
              }
              const state = html5QrCode.current?.getState();
              // 2: SCANNING, 3: PAUSED
              if (state === 2 || state === 3) {
                await html5QrCode.current?.stop();
              }
            } catch (err) {
               console.warn("Failed to stop camera:", err);
            } finally {
               html5QrCode.current?.clear();
            }
          };
          stopCamera();
        }
      };
    }
  }, [isOpen, onScan]);

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Escáner de Cámara">
      <div className="p-4 flex flex-col items-center">
        <p className="text-on-surface-variant text-sm text-center mb-4">
          Apunta con la cámara al código de barras o QR del producto.
        </p>
        
        {errorDesc ? (
          <div className="w-full max-w-sm rounded-xl p-6 bg-error-container text-on-error-container border border-error-container flex flex-col justify-center items-center gap-3 text-center">
            <CameraOff size={32} className="text-error" />
            <p className="font-medium text-sm">{errorDesc}</p>
          </div>
        ) : (
          <div id="reader" className="w-full max-w-sm rounded-xl overflow-hidden border border-outline-variant bg-surface-container-lowest min-h-[250px]"></div>
        )}
        
        <button 
          onClick={onClose}
          className="mt-6 w-full py-3 bg-error text-on-error font-bold rounded-xl flex items-center justify-center gap-2"
        >
          <X size={20} />
          Cerrar Escáner
        </button>
      </div>
    </Modal>
  );
};
