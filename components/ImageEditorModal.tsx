'use client';

import React, { useState, useCallback } from 'react';
import Cropper from 'react-easy-crop';
import { X, Check, RotateCw, ZoomIn, ZoomOut } from 'lucide-react';
import getCroppedImg from '../utils/cropImage';

interface ImageEditorModalProps {
  imageUrl: string;
  theme?: 'dark' | 'light';
  onClose: () => void;
  onConfirm: (base64Webp: string) => void;
}

export default function ImageEditorModal({ imageUrl, theme = 'dark', onClose, onConfirm }: ImageEditorModalProps) {
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [croppedAreaPixels, setCroppedAreaPixels] = useState(null);
  const [isProcessing, setIsProcessing] = useState(false);

  const onCropComplete = useCallback((croppedArea: any, croppedAreaPixels: any) => {
    setCroppedAreaPixels(croppedAreaPixels);
  }, []);

  const handleConfirm = async () => {
    if (!croppedAreaPixels) return;
    setIsProcessing(true);
    try {
      // Chama o nosso motor matemático para processar o corte e comprimir em WebP
      const croppedImageBase64 = await getCroppedImg(imageUrl, croppedAreaPixels, rotation);
      onConfirm(croppedImageBase64);
    } catch (e) {
      console.error(e);
      alert("Erro ao processar a imagem.");
    } finally {
      setIsProcessing(false);
    }
  };

  const isLight = theme === 'light';

  return (
    <div className="fixed inset-0 z-[999999] flex flex-col md:items-center md:justify-center bg-black/90 backdrop-blur-sm animate-in fade-in">
      
      {/* Container Principal */}
      <div className={`w-full h-full md:h-auto md:max-h-[90vh] md:max-w-3xl flex flex-col transition-colors shadow-2xl md:rounded-3xl border overflow-hidden ${isLight ? 'bg-white border-borda' : 'bg-[#19222c] border-white/10'}`}>
        
        {/* Cabeçalho */}
        <div className={`p-4 border-b flex items-center justify-between shrink-0 ${isLight ? 'border-borda bg-fundo/50' : 'border-white/10 bg-[#0f171e]/50'}`}>
          <h3 className={`font-black text-lg ${isLight ? 'text-texto' : 'text-white'}`}>Ajustar Imagem</h3>
          <button onClick={onClose} className={`p-2 rounded-full transition-colors ${isLight ? 'hover:bg-borda text-opaco' : 'hover:bg-white/10 text-white/50 hover:text-white'}`}>
            <X size={20} />
          </button>
        </div>

        {/* Área de Corte (Cropper) */}
        <div className="relative flex-1 min-h-[300px] w-full bg-black/50">
          <Cropper
            image={imageUrl}
            crop={crop}
            zoom={zoom}
            rotation={rotation}
            aspect={undefined} /* undefined = Corte Livre (qualquer proporção) */
            onCropChange={setCrop}
            onCropComplete={onCropComplete}
            onZoomChange={setZoom}
            onRotationChange={setRotation}
            classes={{
              containerClassName: 'absolute inset-0',
              mediaClassName: 'object-contain'
            }}
          />
        </div>

        {/* Controles (Rodapé) */}
        <div className={`p-5 flex flex-col gap-5 shrink-0 ${isLight ? 'bg-white' : 'bg-[#19222c]'}`}>
          
          {/* Sliders de Zoom e Botão de Rotação */}
          <div className="flex flex-col md:flex-row items-center gap-4">
            
            <div className={`flex items-center gap-3 flex-1 w-full px-4 py-3 rounded-xl border ${isLight ? 'bg-fundo border-borda' : 'bg-[#0f171e] border-white/5'}`}>
              <ZoomOut size={18} className={isLight ? 'text-opaco' : 'text-[#8197a4]'} />
              <input
                type="range"
                value={zoom}
                min={1}
                max={3}
                step={0.1}
                aria-labelledby="Zoom"
                onChange={(e) => setZoom(Number(e.target.value))}
                className="w-full accent-sky-500"
              />
              <ZoomIn size={18} className={isLight ? 'text-opaco' : 'text-[#8197a4]'} />
            </div>

            <button 
              onClick={() => setRotation(rotation + 90)} 
              className={`flex items-center justify-center gap-2 px-6 py-3 rounded-xl font-bold border transition-colors md:w-auto w-full shrink-0 ${isLight ? 'bg-fundo border-borda text-texto hover:bg-hover' : 'bg-[#0f171e] border-white/5 text-white hover:bg-white/10'}`}
            >
              <RotateCw size={18} /> <span className="md:hidden">Girar 90º</span>
            </button>
            
          </div>

          {/* Botões de Ação */}
          <div className="flex gap-3 pt-2">
            <button 
              onClick={onClose} 
              className={`flex-1 py-3.5 rounded-xl font-bold transition-colors border ${isLight ? 'bg-white border-borda text-opaco hover:text-texto' : 'bg-transparent border-white/10 text-[#8197a4] hover:text-white'}`}
            >
              Cancelar
            </button>
            <button 
              onClick={handleConfirm} 
              disabled={isProcessing}
              className={`flex-1 py-3.5 rounded-xl font-black text-white flex items-center justify-center gap-2 transition-all shadow-md active:scale-95 disabled:opacity-50 ${isLight ? 'bg-sky-600 hover:bg-sky-700' : 'bg-[#00a8e1] hover:bg-sky-400'}`}
            >
              {isProcessing ? 'Processando...' : <><Check size={18} /> Confirmar Corte</>}
            </button>
          </div>
        </div>

      </div>
    </div>
  );
}