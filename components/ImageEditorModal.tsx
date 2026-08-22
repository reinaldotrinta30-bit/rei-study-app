'use client';

import React, { useState, useRef } from 'react';
import ReactCrop, { Crop } from 'react-image-crop';
import 'react-image-crop/dist/ReactCrop.css'; // O CSS vital para a caixa de seleção livre!
import { X, Check, RotateCw } from 'lucide-react';
import getCroppedImg from '../utils/cropImage';

interface ImageEditorModalProps {
  imageUrl: string;
  theme?: 'dark' | 'light';
  onClose: () => void;
  onConfirm: (base64Webp: string) => void;
}

export default function ImageEditorModal({ imageUrl, theme = 'dark', onClose, onConfirm }: ImageEditorModalProps) {
  // Inicia com uma seleção pegando 80% do centro da imagem
  const [crop, setCrop] = useState<Crop>({ unit: '%', width: 80, height: 80, x: 10, y: 10 });
  const [completedCrop, setCompletedCrop] = useState<any>(null);
  const [rotation, setRotation] = useState(0);
  const [isProcessing, setIsProcessing] = useState(false);
  
  const imgRef = useRef<HTMLImageElement>(null);

  // MÁGICA: Gera a URL segura apenas UMA VEZ na abertura do modal, impedindo o loop de recarregamento!
  const [secureImageUrl] = useState(() => {
    return imageUrl.startsWith('http') ? `${imageUrl}?cb=${Date.now()}` : imageUrl;
  });
  const isExternal = imageUrl.startsWith('http');

  // MÁGICA 1: Forçar a seleção inicial em Porcentagem Absoluta
  const onImageLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
    setCompletedCrop({
      unit: '%',
      x: 10,
      y: 10,
      width: 80,
      height: 80,
    });
  };

  const handleConfirm = async () => {
    if (!completedCrop || !completedCrop.width || !completedCrop.height || !imgRef.current) {
      alert("Por favor, selecione uma área válida para cortar.");
      return;
    }
    
    setIsProcessing(true);
    try {
      const image = imgRef.current;
      
      // Validação de segurança no tamanho original e não no tamanho da tela
      if (!image.naturalWidth || !image.naturalHeight) {
         alert("A imagem ainda está sendo processada. Tente novamente.");
         setIsProcessing(false);
         return;
      }

      // MÁGICA 3: Matemática Suprema (Porcentagem vs Tamanho Real da Foto)
      // Completamente imune a bugs de CSS, zoom da tela ou resolução de monitor!
      const pixelCrop = {
        x: Math.round((completedCrop.x / 100) * image.naturalWidth),
        y: Math.round((completedCrop.y / 100) * image.naturalHeight),
        width: Math.max(1, Math.round((completedCrop.width / 100) * image.naturalWidth)),
        height: Math.max(1, Math.round((completedCrop.height / 100) * image.naturalHeight)),
      };

      const croppedImageBase64 = await getCroppedImg(imageUrl, pixelCrop, rotation);
      onConfirm(croppedImageBase64);
    } catch (e) {
      console.error(e);
      alert("Erro ao processar a imagem.");
    } finally {
      setIsProcessing(false);
    }
  };

  const isLight = theme === 'light';

  // =========================================================================
  // ESCUDO ANTI-VAZAMENTO DE EVENTOS (Impede o React Flow de se mexer!)
  // =========================================================================
  const stopPropagation = (e: React.UIEvent) => e.stopPropagation();

  return (
    <div 
      // As classes 'nodrag' e 'nowheel' avisam ao React Flow para ignorar esta div!
      className="fixed inset-0 z-[999999] flex flex-col md:items-center md:justify-center bg-black/90 backdrop-blur-sm animate-in fade-in nodrag nowheel cursor-default"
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
      
      {/* Container Principal */}
      <div className={`w-full h-full md:h-auto md:max-h-[90vh] md:max-w-4xl flex flex-col transition-colors shadow-2xl md:rounded-3xl border overflow-hidden ${isLight ? 'bg-white border-borda' : 'bg-[#19222c] border-white/10'}`}>
        
        {/* Cabeçalho */}
        <div className={`p-4 border-b flex items-center justify-between shrink-0 ${isLight ? 'border-borda bg-fundo/50' : 'border-white/10 bg-[#0f171e]/50'}`}>
          <h3 className={`font-black text-lg ${isLight ? 'text-texto' : 'text-white'}`}>Recorte Livre de Imagem</h3>
          <button onClick={onClose} className={`p-2 rounded-full transition-colors ${isLight ? 'hover:bg-borda text-opaco' : 'hover:bg-white/10 text-white/50 hover:text-white'}`}>
            <X size={20} />
          </button>
        </div>

        {/* Área de Corte Livre (Cropper) */}
        <div className="relative flex-1 min-h-[300px] w-full bg-black/50 flex items-center justify-center p-4 overflow-auto custom-scrollbar">
          <ReactCrop
            crop={crop}
            onChange={(pixelCrop, percentCrop) => setCrop(percentCrop)}
            onComplete={(pixelCrop, percentCrop) => setCompletedCrop(percentCrop)}
          >
            <img
              ref={imgRef}
              src={secureImageUrl}
              alt="Cortar imagem"
              className="max-h-[60vh] md:max-h-[65vh] w-auto object-contain"
              style={{ transform: `rotate(${rotation}deg)` }}
              onLoad={onImageLoad}
              crossOrigin={isExternal ? "anonymous" : undefined}
            />
          </ReactCrop>
        </div>

        {/* Controles (Rodapé) */}
        <div className={`p-5 flex flex-col md:flex-row items-center justify-between gap-4 shrink-0 ${isLight ? 'bg-white' : 'bg-[#19222c]'}`}>
          
          <button 
            onClick={() => setRotation(rotation + 90)} 
            className={`flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl font-bold border transition-colors w-full md:w-auto shrink-0 ${isLight ? 'bg-fundo border-borda text-texto hover:bg-hover' : 'bg-[#0f171e] border-white/5 text-white hover:bg-white/10'}`}
          >
            <RotateCw size={18} /> Girar 90º
          </button>
          
          <div className="flex gap-3 w-full md:w-auto flex-1 md:flex-none">
            <button 
              onClick={onClose} 
              className={`flex-1 md:flex-none px-6 py-3.5 rounded-xl font-bold transition-colors border ${isLight ? 'bg-white border-borda text-opaco hover:text-texto' : 'bg-transparent border-white/10 text-[#8197a4] hover:text-white'}`}
            >
              Cancelar
            </button>
            <button 
              onClick={handleConfirm} 
              disabled={isProcessing}
              className={`flex-1 md:flex-none px-8 py-3.5 rounded-xl font-black text-white flex items-center justify-center gap-2 transition-all shadow-md active:scale-95 disabled:opacity-50 ${isLight ? 'bg-sky-600 hover:bg-sky-700' : 'bg-[#00a8e1] hover:bg-sky-400'}`}
            >
              {isProcessing ? 'Processando...' : <><Check size={18} /> Confirmar Corte</>}
            </button>
          </div>
        </div>

      </div>
    </div>
  );
}