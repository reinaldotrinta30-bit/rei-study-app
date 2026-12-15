'use client';

import React, { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import ReactCrop, { Crop } from 'react-image-crop';
import 'react-image-crop/dist/ReactCrop.css';
import { X, Check, RotateCw, Crop as CropIcon, Loader2 } from 'lucide-react';
import getCroppedImg from '../utils/cropImage';

interface ImageEditorModalProps {
  imageUrl: string;
  theme?: 'dark' | 'light';
  onClose: () => void;
  onConfirm: (base64Webp: string) => void;
}

export default function ImageEditorModal({
  imageUrl,
  theme = 'dark',
  onClose,
  onConfirm,
}: ImageEditorModalProps) {
  const [crop, setCrop] = useState<Crop>({ unit: '%', width: 100, height: 100, x: 0, y: 0 });
  const [completedCrop, setCompletedCrop] = useState<any>(null);
  const [rotation, setRotation] = useState(0);
  const [isProcessing, setIsProcessing] = useState(false);

  const imgRef = useRef<HTMLImageElement>(null);

  // Gera URL com cache-buster apenas uma vez (evita tainted-canvas ao re-cortar imagem do R2)
  const [secureImageUrl] = useState(() => {
    if (!imageUrl.startsWith('http')) return imageUrl;
    const sep = imageUrl.includes('?') ? '&' : '?';
    return `${imageUrl}${sep}cb=${Date.now()}`;
  });
  const isExternal = imageUrl.startsWith('http');
  const isLight = theme === 'light';

  const onImageLoad = () => {
    setCompletedCrop({
      unit: '%',
      x: 0,
      y: 0,
      width: 100,
      height: 100,
    });
  };

  const handleConfirm = useCallback(async () => {
    if (isProcessing) return;
    if (!completedCrop || !completedCrop.width || !completedCrop.height || !imgRef.current) {
      alert('Por favor, selecione uma área válida para cortar.');
      return;
    }

    setIsProcessing(true);
    try {
      const image = imgRef.current;
      if (!image.naturalWidth || !image.naturalHeight) {
        alert('A imagem ainda está carregando. Tente novamente.');
        setIsProcessing(false);
        return;
      }

      const pixelCrop = {
        x: Math.round((completedCrop.x / 100) * image.naturalWidth),
        y: Math.round((completedCrop.y / 100) * image.naturalHeight),
        width: Math.max(1, Math.round((completedCrop.width / 100) * image.naturalWidth)),
        height: Math.max(1, Math.round((completedCrop.height / 100) * image.naturalHeight)),
      };

      const croppedImageBase64 = await getCroppedImg(secureImageUrl, pixelCrop, rotation);
      onConfirm(croppedImageBase64);
    } catch (e) {
      console.error(e);
      alert('Erro ao processar a imagem.');
    } finally {
      setIsProcessing(false);
    }
  }, [completedCrop, isProcessing, onConfirm, rotation, secureImageUrl]);

  // Atalhos de teclado: Esc fecha, Enter confirma o corte
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      } else if (e.key === 'Enter' && !isProcessing) {
        e.preventDefault();
        e.stopPropagation();
        void handleConfirm();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [handleConfirm, isProcessing, onClose]);

  const stopPropagation = (e: React.UIEvent) => e.stopPropagation();

  const modalContent = (
    <div
      className="fixed inset-0 z-[999999] flex flex-col md:items-center md:justify-center bg-black/80 backdrop-blur-sm animate-in fade-in duration-150 nodrag nowheel cursor-default md:p-6"
      onPointerDown={stopPropagation}
      onPointerMove={stopPropagation}
      onPointerUp={stopPropagation}
      onWheel={stopPropagation}
      onTouchStart={stopPropagation}
      onTouchMove={stopPropagation}
      onTouchEnd={stopPropagation}
      onKeyDown={stopPropagation}
      onKeyUp={stopPropagation}
    >
      {/* Container Principal — integrado aos 6 temas globais */}
      <div className="rk-modal-shell rk-gm-shell w-full h-full md:h-auto md:max-h-[90vh] md:max-w-4xl flex flex-col transition-colors shadow-2xl md:rounded-3xl border border-borda bg-superficie text-texto overflow-hidden">
        {/* Cabeçalho */}
        <div
          className={`rk-modal-header rk-gm-header px-4 py-3.5 md:px-6 md:py-4 border-b border-borda flex items-center justify-between gap-3 shrink-0 transition-colors ${
            isLight
              ? 'bg-gradient-to-r from-sky-100/70 to-transparent'
              : 'bg-gradient-to-r from-[#00a8e1]/10 to-transparent'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`rk-gm-header-icon w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border ${
                isLight
                  ? 'bg-white border-borda text-sky-600 shadow-sm'
                  : 'bg-[#00a8e1]/10 border-[#00a8e1]/20 text-[#00a8e1]'
              }`}
            >
              <CropIcon size={18} />
            </div>
            <div className="min-w-0">
              <h3 className="rk-gm-header-title font-black text-base md:text-lg text-texto leading-tight truncate">
                Recorte Livre de Imagem
              </h3>
              <p className="rk-gm-header-sub text-[11px] text-opaco font-medium hidden sm:block truncate">
                Ajuste a área desejada · Enter confirma · Esc cancela
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="rk-modal-close rk-gm-close w-9 h-9 rounded-xl bg-hover hover:bg-borda text-opaco hover:text-texto flex items-center justify-center transition-all cursor-pointer shrink-0"
          >
            <X size={19} />
          </button>
        </div>

        {/* Área de Corte Livre (Cropper) */}
        <div className="rk-gm-scroll relative flex-1 min-h-[280px] w-full bg-black/55 flex items-center justify-center p-4 overflow-auto">
          <ReactCrop
            crop={crop}
            onChange={(_, percentCrop) => setCrop(percentCrop)}
            onComplete={(_, percentCrop) => setCompletedCrop(percentCrop)}
          >
            <img
              ref={imgRef}
              src={secureImageUrl}
              alt="Cortar imagem"
              className="max-h-[58vh] md:max-h-[64vh] w-auto object-contain"
              style={{ transform: `rotate(${rotation}deg)` }}
              onLoad={onImageLoad}
              crossOrigin={isExternal ? 'anonymous' : undefined}
            />
          </ReactCrop>
        </div>

        {/* Rodapé de Controles */}
        <div className="rk-modal-footer rk-gm-footer p-4 md:p-5 border-t border-borda bg-superficie flex flex-col md:flex-row items-center justify-between gap-3 shrink-0 transition-colors">
          <button
            type="button"
            onClick={() => setRotation((prev) => (prev + 90) % 360)}
            className={`rk-gm-btn-ghost flex items-center justify-center gap-2 px-5 py-3 rounded-xl font-bold text-sm border transition-all w-full md:w-auto shrink-0 cursor-pointer ${
              isLight
                ? 'bg-fundo border-borda text-texto hover:bg-hover shadow-sm'
                : 'bg-fundo border-borda text-texto hover:bg-hover'
            }`}
          >
            <RotateCw size={17} /> Girar 90º
          </button>

          <div className="flex gap-2.5 w-full md:w-auto flex-1 md:flex-none">
            <button
              type="button"
              onClick={onClose}
              className="rk-gm-btn-ghost flex-1 md:flex-none px-5 py-3 rounded-xl font-bold text-sm transition-all border border-borda bg-transparent text-opaco hover:text-texto hover:bg-hover cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => void handleConfirm()}
              disabled={isProcessing}
              className={`rk-btn-primary rk-gm-btn-primary flex-1 md:flex-none px-7 py-3 rounded-xl font-black text-sm text-white flex items-center justify-center gap-2 transition-all shadow-md active:scale-95 disabled:opacity-50 cursor-pointer ${
                isLight ? 'bg-sky-600 hover:bg-sky-700' : 'bg-[#00a8e1] hover:bg-sky-400'
              }`}
            >
              {isProcessing ? (
                <>
                  <Loader2 size={17} className="animate-spin" /> Processando...
                </>
              ) : (
                <>
                  <Check size={17} /> Confirmar Corte
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  // Portal no body evita clipping ou espelhamento 3D dentro de Flashcards e React Flow
  if (typeof document !== 'undefined') {
    return createPortal(modalContent, document.body);
  }
  return modalContent;
}