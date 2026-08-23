'use client';

import React, { useState, useCallback, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import ReactFlow, {
  Background, Controls, applyNodeChanges, applyEdgeChanges, 
  addEdge, Handle, Position, Panel, ReactFlowProvider, useReactFlow,
  ConnectionMode, NodeResizer, SelectionMode 
} from 'reactflow';
import 'reactflow/dist/style.css';
import { 
  ArrowLeft, Network, Save, MousePointer2, Trash2, 
  Circle, Square, Plus, Minus, GitCommit, FileText, AlignLeft, AlignCenter, AlignRight, List, ListOrdered,
  LayoutTemplate, Hand, Loader2, X, Focus, ZoomIn, ZoomOut, Maximize, Lock, Unlock, Check, ChevronDown, ChevronUp, ImagePlus, Edit2, Minimize2, Maximize2
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import OrientationLock from './OrientationLock';
import { Q } from '@nozbe/watermelondb';
import { database } from '../database';
import ImageEditorModal from './ImageEditorModal';

// ============================================================================
// MOTOR MATEMÁTICO DE LAYOUTS (Múltiplos Eixos com Espaçamento Dinâmico)
// ============================================================================
export const applyMindMapLayout = (getNodes: any, getEdges: any, setNodes: any, setEdges: any, fitView: any, type = 'radial') => {
  const allNodes = getNodes();
  const allEdges = getEdges();
  
  if (allNodes.length === 0) return;

  const childrenMap: Record<string, string[]> = {};
  const parentMap: Record<string, string> = {};
  
  allNodes.forEach((n: any) => { childrenMap[n.id] = []; });
  allEdges.forEach((e: any) => {
    if (childrenMap[e.source]) childrenMap[e.source].push(e.target);
    parentMap[e.target] = e.source;
  });

  const roots = allNodes.filter((n: any) => !parentMap[n.id]);
  if (roots.length === 0) return; 

  const subtreeSizes: Record<string, any> = {};
  const gapX = type === 'vertical' ? 100 : 250;
  const gapY = type === 'horizontal' || type === 'radial' ? 80 : 150;
  
  // Aumentamos o distanciamento entre ilhas isoladas para 300px (muito mais elegante)
  const MULTI_ROOT_GAP = 300;

  const measure = (nodeId: string, dir: string) => {
    const children = childrenMap[nodeId] || [];
    const node = allNodes.find((n: any) => n.id === nodeId);
    const w = (node?.style?.width || 200) as number;
    const h = (node?.style?.height || 60) as number;

    if (children.length === 0) {
      subtreeSizes[nodeId] = { w, h, childrenW: 0, childrenH: 0 };
      return subtreeSizes[nodeId];
    }

    let childrenW = 0, childrenH = 0;
    children.forEach(cid => {
      const size = measure(cid, dir);
      if (dir === 'horizontal') {
        childrenH += size.h + gapY;
        childrenW = Math.max(childrenW, size.w);
      } else {
        childrenW += size.w + gapX;
        childrenH = Math.max(childrenH, size.h);
      }
    });

    if (dir === 'horizontal') {
      childrenH -= gapY; 
      subtreeSizes[nodeId] = { w: w + gapX + childrenW, h: Math.max(h, childrenH), childrenW, childrenH };
    } else {
      childrenW -= gapX;
      subtreeSizes[nodeId] = { w: Math.max(w, childrenW), h: h + gapY + childrenH, childrenW, childrenH };
    }
    return subtreeSizes[nodeId];
  };

  const newPositions: Record<string, {x: number, y: number}> = {};

  const place = (nodeId: string, cx: number, cy: number, dir: string, align: string) => {
    const node = allNodes.find((n: any) => n.id === nodeId);
    if (!node) return;
    const w = (node.style?.width || 200) as number;
    const h = (node.style?.height || 60) as number;
    
    newPositions[nodeId] = { x: cx - w/2, y: cy - h/2 };

    const children = childrenMap[nodeId] || [];
    if (children.length === 0) return;

    const size = subtreeSizes[nodeId];

    if (dir === 'horizontal') {
      let currentY = cy - (size.childrenH / 2);
      children.forEach(cid => {
        const childSize = subtreeSizes[cid];
        const childCy = currentY + (childSize.h / 2);
        const actualChildW = (allNodes.find((n: any) => n.id === cid)?.style?.width || 200) as number;
        const childCxRight = cx + (w/2) + gapX + (actualChildW/2);
        const childCxLeft = cx - (w/2) - gapX - (actualChildW/2);
        
        place(cid, align === 'right' ? childCxRight : childCxLeft, childCy, dir, align);
        currentY += childSize.h + gapY;
      });
    } else {
      let currentX = cx - (size.childrenW / 2);
      children.forEach(cid => {
        const childSize = subtreeSizes[cid];
        const childCx = currentX + (childSize.w / 2);
        const actualChildH = (allNodes.find((n: any) => n.id === cid)?.style?.height || 60) as number;
        const childCy = cy + (h/2) + gapY + (actualChildH/2);
        place(cid, childCx, childCy, dir, align);
        currentX += childSize.w + gapX;
      });
    }
  };

  let currentOffsetX = 0;
  let currentOffsetY = 0;

  roots.forEach((root: any) => {
    if (type === 'horizontal') {
      measure(root.id, 'horizontal');
      const treeHeight = subtreeSizes[root.id].h;
      place(root.id, currentOffsetX, currentOffsetY + (treeHeight / 2), 'horizontal', 'right');
      currentOffsetY += treeHeight + MULTI_ROOT_GAP;
      
    } else if (type === 'vertical') {
      measure(root.id, 'vertical');
      const treeWidth = subtreeSizes[root.id].w;
      place(root.id, currentOffsetX + (treeWidth / 2), currentOffsetY, 'vertical', 'down');
      currentOffsetX += treeWidth + MULTI_ROOT_GAP;
      
    } else if (type === 'radial') {
      const children = childrenMap[root.id] || [];
      const rightChildren = children.filter((_, i) => i % 2 === 0);
      const leftChildren = children.filter((_, i) => i % 2 !== 0);

      childrenMap[root.id] = rightChildren;
      measure(root.id, 'horizontal');
      const hRight = subtreeSizes[root.id].h;

      childrenMap[root.id] = leftChildren;
      measure(root.id, 'horizontal');
      const hLeft = subtreeSizes[root.id].h;

      const maxTreeHeight = Math.max(hRight, hLeft);
      const cy = currentOffsetY + (maxTreeHeight / 2);

      childrenMap[root.id] = rightChildren;
      measure(root.id, 'horizontal');
      place(root.id, currentOffsetX, cy, 'horizontal', 'right');
      const rightPos = { ...newPositions };

      childrenMap[root.id] = leftChildren;
      measure(root.id, 'horizontal');
      place(root.id, currentOffsetX, cy, 'horizontal', 'left');
      
      Object.assign(newPositions, rightPos);
      childrenMap[root.id] = children; 

      currentOffsetY += maxTreeHeight + MULTI_ROOT_GAP;
    }
  });

  const updatedNodes = allNodes.map((n: any) => ({ ...n, position: newPositions[n.id] || n.position }));
  
  const updatedEdges = allEdges.map((e: any) => {
    let sHandle = e.sourceHandle;
    let tHandle = e.targetHandle;
    const sourcePos = newPositions[e.source];
    const targetPos = newPositions[e.target];

    if (sourcePos && targetPos) {
      if (type === 'vertical') {
        sHandle = 's-bottom';
        tHandle = 't-top';
      } else if (type === 'horizontal') {
        sHandle = 's-right';
        tHandle = 't-left';
      } else if (type === 'radial') {
        if (targetPos.x >= sourcePos.x) {
          sHandle = 's-right';
          tHandle = 't-left';
        } else {
          sHandle = 's-left';
          tHandle = 't-right';
        }
      }
    }
    return { ...e, sourceHandle: sHandle, targetHandle: tHandle };
  });

  setNodes(updatedNodes);
  setEdges(updatedEdges);
  setTimeout(() => fitView({ duration: 800, padding: 0.2 }), 50);
};

// ============================================================================
// COMPONENTE DO NÓ: EDITOR PRO
// ============================================================================
const CustomNode = ({ id, data, selected }: any) => {
  const { setNodes, setEdges, getNodes, getEdges, fitView } = useReactFlow();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const imgContainerRef = useRef<HTMLDivElement>(null);
  
  // ESTADOS MÁGICOS DE INTERAÇÃO
  const [localEditingImage, setLocalEditingImage] = useState<string | null>(null);
  const [isImgSelected, setIsImgSelected] = useState(false);

  // MÁGICA: Detecção super-robusta de clique fora da imagem
  // 1. O nó perdeu a seleção nativamente (clique no fundo do mapa ou em outro nó)? Fecha a barra!
  useEffect(() => {
    if (!selected) setIsImgSelected(false);
  }, [selected]);

  // 2. Força a detecção de clique usando "pointerdown" e "capture" para driblar o bloqueio do React Flow
  useEffect(() => {
    const handleClickOutside = (event: Event) => {
      if (imgContainerRef.current && !imgContainerRef.current.contains(event.target as Node)) {
        setIsImgSelected(false);
      }
    };
    document.addEventListener('pointerdown', handleClickOutside, { capture: true });
    return () => document.removeEventListener('pointerdown', handleClickOutside, { capture: true });
  }, []);

  const handleLocalCropConfirm = async (base64Webp: string) => {
    setLocalEditingImage(null); // Fecha o modal imediatamente
    
    try {
      const apiUrl = 'https://rei-study-app.vercel.app';
      const response = await fetch(`${apiUrl}/api/upload`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageBase64: base64Webp })
      });

      const data = await response.json();
      
      if (data.success) {
        // Se a nuvem aceitou, injetamos a URL pública no nó!
        setNodes(nds => nds.map(n => n.id === id ? { ...n, data: { ...n.data, image: data.url } } : n));
      } else {
        alert('Erro ao enviar imagem para a nuvem: ' + data.error);
      }
    } catch (error) {
      console.error("Erro no upload do nó:", error);
      alert('Falha na conexão ao enviar a imagem.');
    }
  };
  
  const isLight = data.theme === 'light';

  const edges = getEdges();
  const hasChildren = edges.some(e => e.source === id);
  const isCollapsed = data.isCollapsed || false;

  const handleToggleCollapse = () => {
    const newCollapsedState = !isCollapsed;
    const allNodes = getNodes();
    const allEdges = getEdges();

    let updatedNodes = allNodes.map(n => n.id === id ? { ...n, data: { ...n.data, isCollapsed: newCollapsedState } } : n);

    const hiddenSet = new Set();
    const traverse = (nId: string, isHidden: boolean) => {
        if (isHidden) hiddenSet.add(nId);
        const node = updatedNodes.find(n => n.id === nId);
        const collapsed = node?.data?.isCollapsed || false;
        const children = allEdges.filter(e => e.source === nId).map(e => e.target);
        children.forEach(c => traverse(c, isHidden || collapsed));
    };

    const roots = updatedNodes.filter(n => !allEdges.some(e => e.target === n.id));
    roots.forEach(r => traverse(r.id, false));

    updatedNodes = updatedNodes.map(n => ({ ...n, hidden: hiddenSet.has(n.id) }));
    const updatedEdges = allEdges.map(e => ({ ...e, hidden: hiddenSet.has(e.source) || hiddenSet.has(e.target) }));

    setNodes(updatedNodes);
    setEdges(updatedEdges);
    setTimeout(() => fitView({ duration: 800, padding: 0.2 }), 50);
  };

  const handleContextMenu = (e: React.MouseEvent) => {
    e.preventDefault(); 
    e.stopPropagation();
    if (data.saveViewport) data.saveViewport();

    const allNodes = getNodes();
    const allEdges = getEdges();
    const currentNode = allNodes.find(n => n.id === id);
    const selectedNodes = allNodes.filter(n => n.selected);
    let nodesToFit = [];

    if (currentNode?.selected && selectedNodes.length > 1) {
      nodesToFit = selectedNodes;
    } 
    else {
      const descendants = new Set([id]);
      const queue = [id];
      while (queue.length > 0) {
        const current = queue.shift();
        const children = allEdges.filter(e => e.source === current).map(e => e.target);
        children.forEach(c => {
          if (!descendants.has(c)) { descendants.add(c); queue.push(c); }
        });
      }
      nodesToFit = allNodes.filter(n => descendants.has(n.id));
    }
    fitView({ nodes: nodesToFit, duration: 800, padding: 0.1 });
  };

  const handleInput = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    setNodes((nds) => nds.map((node) => node.id === id ? { ...node, data: { ...node.data, label: val } } : node));
  };

  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      const scrollHeight = textareaRef.current.scrollHeight;
      textareaRef.current.style.height = `${scrollHeight}px`;
      
      setNodes((nds) => nds.map((node) => {
        if (node.id === id) {
          const currentStyle = node.style || {};
          const currentHeight = (currentStyle.height as number) || 60;
          
          // MÁGICA: Se tem imagem mas não tem texto e NÃO está selecionado, o texto some de verdade!
          const isTextHidden = !data.label && !selected && data.image;
          const requiredHeight = isTextHidden ? 80 : scrollHeight + (data.image ? 80 : 40); 
          
          if (requiredHeight > currentHeight) {
            return { ...node, style: { ...currentStyle, height: requiredHeight } };
          }
        }
        return node;
      }));
    }
  }, [data.label, data.fontSize, id, setNodes, selected, data.image]);

  const colorSchemes: Record<string, { borderDark: string, bgDark: string, textDark: string, borderLight: string, bgLight: string, textLight: string }> = {
    yellow: { borderDark: 'border-yellow-500', bgDark: 'bg-yellow-500/10', textDark: 'text-yellow-500', borderLight: 'border-amber-400', bgLight: 'bg-amber-50', textLight: 'text-amber-700' },
    blue: { borderDark: 'border-[#00a8e1]', bgDark: 'bg-[#00a8e1]/10', textDark: 'text-[#00a8e1]', borderLight: 'border-sky-400', bgLight: 'bg-sky-50', textLight: 'text-sky-700' },
    orange: { borderDark: 'border-orange-500', bgDark: 'bg-orange-500/10', textDark: 'text-orange-500', borderLight: 'border-orange-400', bgLight: 'bg-orange-50', textLight: 'text-orange-700' },
    purple: { borderDark: 'border-purple-500', bgDark: 'bg-purple-500/10', textDark: 'text-purple-400', borderLight: 'border-purple-400', bgLight: 'bg-purple-50', textLight: 'text-purple-700' },
    gray: { borderDark: 'border-[#8197a4]', bgDark: 'bg-white/5', textDark: 'text-white', borderLight: 'border-borda-forte', bgLight: 'bg-white', textLight: 'text-texto' },
  };

  const colorKey = data.color || 'blue';
  const scheme = colorSchemes[colorKey] || colorSchemes['blue'];
  
  const isTransparent = data.isTransparent || false;
  const borderThickness = data.borderThickness || '2';
  const isBold = data.isBold !== false; 
  const isItalic = data.isItalic || false;
  const currentShapeClass = data.shape === 'circle' ? 'rounded-full aspect-square flex flex-col justify-center' : 'rounded-2xl';
  const fontSize = data.fontSize || 14;
  
  const textAlign = data.textAlign || 'center';
  const alignClass = textAlign === 'left' ? 'text-left' : textAlign === 'right' ? 'text-right' : textAlign === 'justify' ? 'text-justify' : 'text-center';

  const backgroundClass = isTransparent ? 'bg-transparent' : (isLight ? scheme.bgLight : scheme.bgDark);
  const borderClass = borderThickness === '0' ? 'border-transparent' : borderThickness === '4' ? `border-4 ${isLight ? scheme.borderLight : scheme.borderDark}` : `border-2 ${isLight ? scheme.borderLight : scheme.borderDark}`;
  const textClass = isLight ? scheme.textLight : scheme.textDark;

  const renderHandles = () => {
    const positions = [
      { pos: Position.Top, id: 'top' },
      { pos: Position.Right, id: 'right' },
      { pos: Position.Bottom, id: 'bottom' },
      { pos: Position.Left, id: 'left' },
    ];

    return positions.map((p) => (
      <React.Fragment key={p.id}>
        <Handle type="target" position={p.pos} id={`t-${p.id}`} className={`!w-3 !h-3 !border-2 opacity-0 group-hover:opacity-100 transition-opacity cursor-crosshair ${isLight ? '!bg-amber-500 !border-white' : '!bg-yellow-500 !border-[#19222c]'}`} />
        <Handle type="source" position={p.pos} id={`s-${p.id}`} className={`!w-3 !h-3 !border-2 opacity-0 group-hover:opacity-100 transition-opacity cursor-crosshair ${isLight ? '!bg-amber-500 !border-white' : '!bg-yellow-500 !border-[#19222c]'}`} />
      </React.Fragment>
    ));
  };

  return (
    <div 
      onContextMenu={handleContextMenu}
      // NOTA DA ENGENHARIA: Sem cursores forçados, devolvendo o arraste nativo liso!
      className={`group relative w-full h-full min-w-[150px] min-h-[60px] transition-all shadow-lg backdrop-blur-sm flex items-center justify-center p-4 ${borderClass} ${backgroundClass} ${currentShapeClass} ${selected ? (isLight ? 'ring-2 ring-amber-500/50 shadow-[0_10px_30px_rgba(245,158,11,0.15)] scale-[1.02]' : 'ring-2 ring-white ring-offset-2 ring-offset-[#0f171e]') : ''}`}
    >
      {/* PORTAL DE REEDIÇÃO DA IMAGEM DO NÓ */}
      {localEditingImage && typeof document !== 'undefined' ? createPortal(
        <ImageEditorModal imageUrl={localEditingImage} theme={data.theme} onClose={() => setLocalEditingImage(null)} onConfirm={handleLocalCropConfirm} />,
        document.body
      ) : null}

      <NodeResizer color={isLight ? '#f59e0b' : '#eab308'} isVisible={selected} minWidth={100} minHeight={50} handleStyle={{ width: 8, height: 8, borderRadius: 2 }} />

      {hasChildren && (
        <div 
          onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); }}
          onClick={(e) => { e.stopPropagation(); handleToggleCollapse(); }}
          className={`absolute -top-2 -right-2 w-5 h-5 rounded-full border-2 flex items-center justify-center z-50 shadow-lg cursor-pointer transition-transform hover:scale-125 pointer-events-auto ${isLight ? scheme.bgLight : scheme.bgDark.replace('/10', '')} ${isLight ? scheme.borderLight : scheme.borderDark} ${textClass}`}
          title="Clique para recolher/expandir"
        >
          {isCollapsed ? <Plus size={12} strokeWidth={4} /> : <Minus size={12} strokeWidth={4} />}
        </div>
      )}

      {renderHandles()}
      
      <div className="flex flex-col w-full h-full justify-center pointer-events-none overflow-visible">
        {data.image && (
          <div 
            ref={imgContainerRef}
            className={`relative pointer-events-auto flex shrink min-h-0 ${data.imageAlign === 'left' ? 'self-start' : data.imageAlign === 'right' ? 'self-end' : 'self-center'} ${data.imageWidth === '50%' ? 'w-1/2' : 'w-full'} ${data.imageAlign === 'left' ? 'justify-start' : data.imageAlign === 'right' ? 'justify-end' : 'justify-center'}`}
          >
            <img 
              src={data.image} 
              alt="Anexo" 
              onClick={(e) => { e.stopPropagation(); setIsImgSelected(true); }}
              className={`max-w-full max-h-[150px] object-contain rounded-md border shadow-sm cursor-pointer transition-all ${isImgSelected ? 'ring-2 ring-sky-500 scale-[1.02]' : ''} ${isLight ? 'border-amber-500/20 hover:border-amber-400' : 'border-white/20 hover:border-white/50'}`} 
            />
            
            {/* TOOLBAR SLIM PREMIUM DA IMAGEM */}
            {isImgSelected && (
              <div 
                onMouseDown={(e) => e.preventDefault()}
                className={`absolute -top-12 left-1/2 -translate-x-1/2 flex shrink-0 items-center gap-0.5 rounded-lg p-1 border shadow-xl animate-in fade-in zoom-in-95 z-[100] pointer-events-auto w-max ${isLight ? 'bg-white border-sky-200' : 'bg-[#19222c] border-[#00a8e1]/30'}`}
              >
                 <button onClick={(e) => { e.stopPropagation(); setNodes(nds => nds.map(n => n.id === id ? { ...n, data: { ...n.data, imageAlign: 'left' } } : n)); }} className={`p-1 rounded-md transition-colors ${isLight ? 'text-sky-600 hover:bg-sky-50' : 'text-[#00a8e1] hover:bg-white/10'}`} title="Alinhar à Esquerda"><AlignLeft size={14}/></button>
                 <button onClick={(e) => { e.stopPropagation(); setNodes(nds => nds.map(n => n.id === id ? { ...n, data: { ...n.data, imageAlign: 'center' } } : n)); }} className={`p-1 rounded-md transition-colors ${isLight ? 'text-sky-600 hover:bg-sky-50' : 'text-[#00a8e1] hover:bg-white/10'}`} title="Centralizar"><AlignCenter size={14}/></button>
                 <button onClick={(e) => { e.stopPropagation(); setNodes(nds => nds.map(n => n.id === id ? { ...n, data: { ...n.data, imageAlign: 'right' } } : n)); }} className={`p-1 rounded-md transition-colors ${isLight ? 'text-sky-600 hover:bg-sky-50' : 'text-[#00a8e1] hover:bg-white/10'}`} title="Alinhar à Direita"><AlignRight size={14}/></button>
                 <div className={`w-px h-4 mx-0.5 ${isLight ? 'bg-sky-200' : 'bg-[#00a8e1]/30'}`}></div>
                 <button onClick={(e) => { e.stopPropagation(); setNodes(nds => nds.map(n => n.id === id ? { ...n, data: { ...n.data, imageWidth: '50%' } } : n)); }} className={`p-1 rounded-md transition-colors ${isLight ? 'text-sky-600 hover:bg-sky-50' : 'text-[#00a8e1] hover:bg-white/10'}`} title="Reduzir Tamanho (50%)"><Minimize2 size={14}/></button>
                 <button onClick={(e) => { e.stopPropagation(); setNodes(nds => nds.map(n => n.id === id ? { ...n, data: { ...n.data, imageWidth: '100%' } } : n)); }} className={`p-1 rounded-md transition-colors ${isLight ? 'text-sky-600 hover:bg-sky-50' : 'text-[#00a8e1] hover:bg-white/10'}`} title="Tamanho Real (100%)"><Maximize2 size={14}/></button>
                 <div className={`w-px h-4 mx-0.5 ${isLight ? 'bg-sky-200' : 'bg-[#00a8e1]/30'}`}></div>
                 <button onClick={(e) => { e.stopPropagation(); setLocalEditingImage(data.image); setIsImgSelected(false); }} className={`p-1 transition-colors rounded-md ${isLight ? 'text-sky-600 hover:bg-sky-50 shadow-sm' : 'text-[#00a8e1] hover:bg-white/10'}`} title="Re-cortar / Editar Imagem"><Edit2 size={14}/></button>
                 <button onClick={(e) => { e.stopPropagation(); setNodes(nds => nds.map(n => n.id === id ? { ...n, data: { ...n.data, image: null } } : n)); }} className={`p-1 transition-colors rounded-md text-red-500 hover:bg-red-50 hover:text-red-600`} title="Apagar Imagem"><Trash2 size={14}/></button>
              </div>
            )}
          </div>
        )}
        
        <textarea 
          ref={textareaRef}
          value={data.label}
          onChange={handleInput}
          onFocus={() => {
            setIsImgSelected(false); // Fecha a barra da imagem imediatamente ao focar no texto
            setNodes((nds) => nds.map((node) => node.id === id ? { ...node, selected: true } : node)); 
          }}
          style={{ fontSize: `${fontSize}px` }}
          className={`nodrag pointer-events-auto w-full bg-transparent border-none outline-none resize-none m-0 p-0 hide-scrollbar leading-tight shrink-0 transition-all ${alignClass} ${textClass} ${isBold ? 'font-bold' : 'font-normal'} ${isItalic ? 'italic' : ''} ${(!data.label && !selected && data.image) ? 'h-0 opacity-0 absolute pointer-events-none' : 'h-auto opacity-100 relative'} ${data.image && (data.label || selected) ? 'mt-2' : ''}`}
          rows={1}
        />
      </div>
    </div>
  );
};

const nodeTypes = { custom: CustomNode };

// --- 2. MOTOR DO MAPA ---
const FlowContent = ({ config, onExit }: any) => {
  // =========================================================================
  // 1. TODAS AS VARIÁVEIS DE ESTADO NO TOPO (Evita o Erro Crítico do React)
  // =========================================================================
  const [isLocked, setIsLocked] = useState(false);
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [mode, setMode] = useState<'visual' | 'text'>('visual');
  const [showEdgeMenu, setShowEdgeMenu] = useState(false);
  const [showLayoutMenu, setShowLayoutMenu] = useState(false);
  const [nodes, setNodes] = useState<any[]>([]);
  const [edges, setEdges] = useState<any[]>([]);
  const [prompt, setPrompt] = useState('Mapa Mental');
  const [edgeStyle, setEdgeStyle] = useState<'smoothstep' | 'default'>('smoothstep');
  const [structuredText, setStructuredText] = useState('');
  const [interactionMode, setInteractionMode] = useState<'pan' | 'select' | 'focus'>('pan');
  const [isSaving, setIsSaving] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // MÁGICA GLOBAL: Estado para processar novas imagens da barra de ferramentas
  const [editingImage, setEditingImage] = useState<string | null>(null);

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const imageUrl = URL.createObjectURL(file);
    setEditingImage(imageUrl);
    e.target.value = '';
  };

  const handleCropConfirm = async (base64Webp: string) => {
    setEditingImage(null); // Fecha o modal imediatamente
    
    try {
      const apiUrl = 'https://rei-study-app.vercel.app';
      const response = await fetch(`${apiUrl}/api/upload`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageBase64: base64Webp })
      });

      const data = await response.json();
      
      if (data.success) {
        // Injeta a URL pública da Cloudflare no mapa!
        updateSelectedStyle('image', data.url);
      } else {
        alert('Erro ao enviar imagem para a nuvem: ' + data.error);
      }
    } catch (error) {
      console.error("Erro no upload do mapa:", error);
      alert('Falha na conexão ao enviar a imagem.');
    }
  };

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const savedTheme = localStorage.getItem('reino_theme') as 'dark' | 'light';
      if (savedTheme) setTheme(savedTheme);
    }
  }, []);


const { screenToFlowPosition, getNodes, getEdges, setNodes: setRFNodes, fitView, getViewport, setViewport, zoomIn, zoomOut } = useReactFlow();
  
  // === GUARDIÃO DA CÂMERA (Executa no nascimento do componente) ===
  const sharedViewportRef = useRef<any>(null);
  
  useEffect(() => {
    // Resgata a câmera da sessão imediatamente antes que o React Strict Mode apague
    const raw = sessionStorage.getItem('reino_shared_viewport');
    if (raw) {
      try { sharedViewportRef.current = JSON.parse(raw); } catch(e){}
      sessionStorage.removeItem('reino_shared_viewport');
    }
  }, []);

  const applyCamera = useCallback((delay = 300) => {
    setTimeout(() => {
      window.requestAnimationFrame(() => {
        // Se o usuário clicou no "Editar" do mapa visualizador, usamos as coordenadas exatas!
        if (sharedViewportRef.current) {
          setViewport({ 
            x: sharedViewportRef.current.x, 
            y: sharedViewportRef.current.y, 
            zoom: sharedViewportRef.current.zoom 
          });
        } else {
          // Se não tiver cache (Dashboard), aplica o Auto-Zoom de alta performance
          fitView({ duration: 500, padding: 0.2 });
        }
      });
    }, delay);
  }, [setViewport, fitView]);

  // === CORREÇÃO MOBILE: GATILHO INTELIGENTE DE ROTAÇÃO ===
  useEffect(() => {
    const mediaQuery = window.matchMedia("(orientation: landscape)");
    const handleOrientationChange = (e: MediaQueryListEvent | MediaQueryList) => {
      if (e.matches) applyCamera(150); // Mantém a câmera herdada ou auto-enquadra
    };
    handleOrientationChange(mediaQuery);
    mediaQuery.addEventListener('change', handleOrientationChange);
    return () => mediaQuery.removeEventListener('change', handleOrientationChange);
  }, [applyCamera]);
  // ================================================================

  const viewportHistory = useRef<any[]>([]);
  const lastRightClickTime = useRef<number>(0);
  const saveViewport = useCallback(() => viewportHistory.current.push(getViewport()), [getViewport]);
  const saveViewportRef = useRef(saveViewport);
  useEffect(() => { saveViewportRef.current = saveViewport; }, [saveViewport]);

  const onNodesChange = useCallback((changes: any) => setNodes((nds) => applyNodeChanges(changes, nds)), []);
  const onEdgesChange = useCallback((changes: any) => setEdges((eds) => applyEdgeChanges(changes, eds)), []);

  // =========================================================================
  // 2. CÉREBRO INTELIGENTE E FUNÇÕES DE SAÍDA 
  // =========================================================================
  const saveActionRef = useRef<() => Promise<void>>(async () => {});
  const uiStateRef = useRef({ mode, showEdgeMenu, showLayoutMenu });

  // Mantém o cérebro sempre atualizado com a tela atual
  useEffect(() => { 
    uiStateRef.current = { mode, showEdgeMenu, showLayoutMenu }; 
  }, [mode, showEdgeMenu, showLayoutMenu]);

  const handleSafeClose = useCallback(() => {
    if (onExit) onExit();
  }, [onExit]);

  const handleHeaderBack = useCallback(async () => {
    const state = uiStateRef.current;
    
    if (state.showEdgeMenu || state.showLayoutMenu) {
      setShowEdgeMenu(false);
      setShowLayoutMenu(false);
      return;
    }
    if (state.mode === 'text') {
      setMode('visual');
      return;
    }
    
    await saveActionRef.current(); 
    handleSafeClose(); // O Capacitor cuidará do history.back() caso necessite sair do componente.
  }, [handleSafeClose, setMode, setShowEdgeMenu, setShowLayoutMenu]);

  // =========================================================================
  // 3. GERENCIADOR DE TELA E ROTEAMENTO NATIVO (O Android Back Button)
  // =========================================================================
  useEffect(() => {
    const win = window as any;
    win.activeLandscapeScreens = (win.activeLandscapeScreens || 0) + 1;
    document.body.classList.add('global-modal-open');
    
    const forceLandscape = async () => {
      try {
        const { ScreenOrientation } = await import('@capacitor/screen-orientation');
        await ScreenOrientation.lock({ orientation: 'landscape' });
      } catch (err) {
        if (window.screen && window.screen.orientation) {
          try { await (window.screen.orientation as any).lock('landscape'); } catch (e) {}
        }
      }
    };
    forceLandscape();

    if (win.portraitTimeout) {
      clearTimeout(win.portraitTimeout);
      win.portraitTimeout = null;
    }

    // ARMADILHA PARA O BOTÃO FÍSICO DO CELULAR
    window.history.pushState(null, '', window.location.href);

    const handlePopState = () => {
      const state = uiStateRef.current;
      
      if (state.showEdgeMenu || state.showLayoutMenu) {
        setShowEdgeMenu(false);
        setShowLayoutMenu(false);
        window.history.pushState(null, '', window.location.href); // Rearma a armadilha
        return;
      }
      if (state.mode === 'text') {
        setMode('visual');
        window.history.pushState(null, '', window.location.href); // Rearma a armadilha
        return;
      }
      
      saveActionRef.current().then(() => {
        handleSafeClose();
      });
    };

    window.addEventListener('popstate', handlePopState);

    let nativeListener: any = null;
    const setupNativeBack = async () => {
      try {
        const { App } = await import('@capacitor/app');
        nativeListener = await App.addListener('backButton', () => {
           const state = uiStateRef.current;
           if (state.showEdgeMenu || state.showLayoutMenu) {
             setShowEdgeMenu(false);
             setShowLayoutMenu(false);
             return;
           }
           if (state.mode === 'text') {
             setMode('visual');
             return;
           }
           
           window.removeEventListener('popstate', handlePopState);
           saveActionRef.current().then(() => {
             handleSafeClose();
           });
        });
      } catch (err) { }
    };
    setupNativeBack();

    return () => {
      window.removeEventListener('popstate', handlePopState);
      if (nativeListener) nativeListener.remove();

      win.activeLandscapeScreens = Math.max(0, (win.activeLandscapeScreens || 1) - 1);
      
      if (win.activeLandscapeScreens === 0) {
        win.portraitTimeout = setTimeout(() => {
          if (win.activeLandscapeScreens === 0) {
            document.body.classList.remove('global-modal-open');
            const forcePortrait = async () => {
              try {
                const { ScreenOrientation } = await import('@capacitor/screen-orientation');
                await ScreenOrientation.lock({ orientation: 'portrait-primary' });
                setTimeout(() => ScreenOrientation.unlock(), 1000);
              } catch (err) {
                if (window.screen && window.screen.orientation) {
                  try { await (window.screen.orientation as any).lock('portrait-primary'); } catch (e) {}
                }
              }
            };
            forcePortrait();
          }
        }, 150);
      }
    };
  }, [handleSafeClose]);

  // ESTADOS E FUNÇÕES DO PAINEL ARRASTÁVEL (DESKTOP)
  const [panelPos, setPanelPos] = useState({ x: 0, y: 0 });
  const [isPanelCollapsed, setIsPanelCollapsed] = useState(false);
  const isDraggingPanel = useRef(false);
  const dragStart = useRef({ x: 0, y: 0, px: 0, py: 0, initialLeft: 0, initialTop: 0, rectWidth: 0, rectHeight: 0 });

  const handlePanelPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as Element).closest('button') || (e.target as Element).closest('kbd')) return;
    isDraggingPanel.current = true;
    const rect = e.currentTarget.getBoundingClientRect();
    dragStart.current = { 
      x: e.clientX, y: e.clientY, 
      px: panelPos.x, py: panelPos.y,
      rectWidth: rect.width, rectHeight: rect.height,
      initialLeft: rect.left - panelPos.x, initialTop: rect.top - panelPos.y
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePanelPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingPanel.current) return;
    const dx = e.clientX - dragStart.current.x;
    const dy = e.clientY - dragStart.current.y;
    let newX = dragStart.current.px + dx;
    let newY = dragStart.current.py + dy;

    const ds = dragStart.current;
    const predictedLeft = ds.initialLeft + newX;
    const predictedRight = predictedLeft + ds.rectWidth;
    const predictedTop = ds.initialTop + newY;
    const predictedBottom = predictedTop + ds.rectHeight;
    
    const LIMIT_LEFT = 10;
    const LIMIT_RIGHT = window.innerWidth - 10;
    const LIMIT_TOP = 75; 
    const LIMIT_BOTTOM = window.innerHeight - 10;

    if (predictedLeft < LIMIT_LEFT) newX += (LIMIT_LEFT - predictedLeft);
    if (predictedRight > LIMIT_RIGHT) newX -= (predictedRight - LIMIT_RIGHT);
    if (predictedTop < LIMIT_TOP) newY += (LIMIT_TOP - predictedTop);
    if (predictedBottom > LIMIT_BOTTOM) newY -= (predictedBottom - LIMIT_BOTTOM);

    setPanelPos({ x: newX, y: newY });
  };

  const handlePanelPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingPanel.current) return;
    isDraggingPanel.current = false;
    e.currentTarget.releasePointerCapture(e.pointerId);
  };

  // =========================================================================
  // MÁGICA 4: O NOSSO PRÓPRIO MOTOR DE SELEÇÃO MOBILE E FOCO (Lasso Tool)
  // =========================================================================
  const [customLasso, setCustomLasso] = useState<{startX: number, startY: number, currX: number, currY: number} | null>(null);
  const lassoRef = useRef<{start: {clientX: number, clientY: number} | null}>({start: null});

  const handleLassoDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button === 2) return; 
    if (!e.isPrimary) return;
    e.currentTarget.setPointerCapture(e.pointerId);

    const rect = e.currentTarget.getBoundingClientRect();
    const relX = e.clientX - rect.left;
    const relY = e.clientY - rect.top;

    lassoRef.current.start = { clientX: e.clientX, clientY: e.clientY };
    setCustomLasso({ startX: relX, startY: relY, currX: relX, currY: relY });
  };

  const handleLassoMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!lassoRef.current.start) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = e.clientX - rect.left;
    const relY = e.clientY - rect.top;
    setCustomLasso(prev => prev ? { ...prev, currX: relX, currY: relY } : null);
  };

  const handleLassoUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!lassoRef.current.start) return;
    e.currentTarget.releasePointerCapture(e.pointerId);
    
    const startX = lassoRef.current.start.clientX;
    const startY = lassoRef.current.start.clientY;
    const endX = e.clientX;
    const endY = e.clientY;
    
    const flowStart = screenToFlowPosition({ x: startX, y: startY });
    const flowEnd = screenToFlowPosition({ x: endX, y: endY });
    
    const minX = Math.min(flowStart.x, flowEnd.x);
    const maxX = Math.max(flowStart.x, flowEnd.x);
    const minY = Math.min(flowStart.y, flowEnd.y);
    const maxY = Math.max(flowStart.y, flowEnd.y);

    const dx = Math.abs(endX - startX);
    const dy = Math.abs(endY - startY);
    const isTap = dx < 10 && dy < 10; 

    const currentNodes = getNodes();
    
    if (isTap) {
        const nodesUnderFinger = currentNodes.filter((n: any) => {
           const nx = n.position.x;
           const ny = n.position.y;
           const nw = n.style?.width || n.width || 200;
           const nh = n.style?.height || n.height || 60;
           return flowStart.x >= nx && flowStart.x <= nx + nw && flowStart.y >= ny && flowStart.y <= ny + nh;
        });
        
        if (nodesUnderFinger.length > 0) {
           const topNode = nodesUnderFinger[nodesUnderFinger.length - 1];
           setNodes(nds => nds.map(n => ({ ...n, selected: n.id === topNode.id })));
           if (interactionMode === 'focus') {
               setTimeout(() => fitView({ nodes: [topNode], duration: 800, padding: 0.1 }), 50);
           }
        } else {
           setNodes(nds => nds.map(n => ({ ...n, selected: false })));
        }
    } else {
        const newlySelected: any[] = [];
        setNodes(nds => nds.map(n => {
           const nx = n.position.x;
           const ny = n.position.y;
           const nw = n.style?.width || n.width || 200;
           const nh = n.style?.height || n.height || 60;
           
           const overlapX = nx < maxX && (nx + nw) > minX;
           const overlapY = ny < maxY && (ny + nh) > minY;
           
           const isSel = overlapX && overlapY;
           if (isSel) newlySelected.push(n);
           return { ...n, selected: isSel };
        }));

        if (interactionMode === 'focus' && newlySelected.length > 0) {
            setTimeout(() => fitView({ nodes: newlySelected, duration: 800, padding: 0.1 }), 50);
        }
    }

    lassoRef.current.start = null;
    setCustomLasso(null);
  };

  useEffect(() => {
    setNodes(nds => nds.map(n => n.data.theme !== theme ? { ...n, data: { ...n.data, theme } } : n));
  }, [theme, setNodes]);

  const clipboard = useRef<{ nodes: any[]; edges: any[] }>({ nodes: [], edges: [] });
  const history = useRef<{ past: any[]; future: any[] }>({ past: [], future: [] });

  const saveHistory = useCallback(() => {
    history.current.past.push({ nodes: getNodes(), edges: getEdges() });
    history.current.future = [];
    if (history.current.past.length > 50) history.current.past.shift();
  }, [getNodes, getEdges]);

  const selectedNodes = nodes.filter(n => n.selected);
  const hasSelection = selectedNodes.length > 0;
  
  const showFormattingBar = hasSelection && interactionMode !== 'focus';
  
  const firstSelected = hasSelection ? selectedNodes[0].data : {};

  const updateSelectedStyle = (key: string, updater?: any) => {
    saveHistory();
    setNodes((nds) =>
      nds.map((node) => {
        if (node.selected) {
          const currentVal = node.data[key];
          const newVal = typeof updater === 'function' ? updater(currentVal) : (updater !== undefined ? updater : !currentVal);
          return { ...node, data: { ...node.data, [key]: newVal } };
        }
        return node;
      })
    );
  };

  const toggleSelectedList = (type: 'bullet' | 'number') => {
    saveHistory();
    setNodes((nds) =>
      nds.map((node) => {
        if (!node.selected) return node;
        
        const lines = (node.data.label || '').split('\n');
        let newLines: string[] = [];
        
        if (type === 'bullet') {
          const hasBullets = lines.every((l: string) => l.trim() === '' || l.trim().startsWith('• '));
          newLines = lines.map((l: string) => {
            if (l.trim() === '') return l;
            let cleanLine = l.replace(/^\s*(•|\d+\.)\s*/, ''); 
            return hasBullets ? cleanLine : `• ${cleanLine}`;
          });
        } else {
          const hasNumbers = lines.every((l: string) => l.trim() === '' || /^\s*\d+\.\s/.test(l));
          let counter = 1;
          newLines = lines.map((l: string) => {
            if (l.trim() === '') return l;
            let cleanLine = l.replace(/^\s*(•|\d+\.)\s*/, '');
            return hasNumbers ? cleanLine : `${counter++}. ${cleanLine}`;
          });
        }
        return { ...node, data: { ...node.data, label: newLines.join('\n') } };
      })
    );
  };

  const deleteSelectedNodes = () => {
    saveHistory();
    setNodes(nds => nds.filter(n => !n.selected));
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.tagName === 'TEXTAREA' || target.tagName === 'INPUT') return;

      const cmdOrCtrl = e.metaKey || e.ctrlKey;

      if (cmdOrCtrl) {
        const currentNodes = getNodes();
        const currentEdges = getEdges();
        const selectedNodes = currentNodes.filter(n => n.selected);

        if (e.key.toLowerCase() === 'c' && selectedNodes.length > 0) {
          e.preventDefault();
          clipboard.current = { nodes: selectedNodes, edges: [] };
        }
        else if (e.key.toLowerCase() === 'x' && selectedNodes.length > 0) {
          e.preventDefault();
          clipboard.current = { nodes: selectedNodes, edges: [] };
          saveHistory();
          setNodes(nds => nds.filter(n => !n.selected));
        }
        else if (e.key.toLowerCase() === 'v' && clipboard.current.nodes.length > 0) {
          e.preventDefault();
          saveHistory();
          const newNodes = clipboard.current.nodes.map(n => ({
            ...n,
            id: `node_copy_${Date.now()}_${Math.random()}`,
            position: { x: n.position.x + 40, y: n.position.y + 40 },
            selected: true 
          }));
          
          setNodes(nds => nds.map(n => ({...n, selected: false})).concat(newNodes));
        }
        else if (e.key.toLowerCase() === 'z') {
          e.preventDefault();
          if (history.current.past.length > 0) {
            const previous = history.current.past.pop();
            if (previous) {
              history.current.future.push({ nodes: currentNodes, edges: currentEdges });
              setNodes(previous.nodes);
              setEdges(previous.edges);
            }
          }
        }
        else if (e.key.toLowerCase() === 'y') {
          e.preventDefault();
          if (history.current.future.length > 0) {
            const next = history.current.future.pop();
            if (next) {
              history.current.past.push({ nodes: currentNodes, edges: currentEdges });
              setNodes(next.nodes);
              setEdges(next.edges);
            }
          }
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [getNodes, getEdges, setNodes, setEdges, saveHistory]);

  const handlePaneContextMenu = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const now = Date.now();
    if (now - lastRightClickTime.current < 400) {
       const prevViewport = viewportHistory.current.pop();
       if (prevViewport) setViewport(prevViewport, { duration: 800 });
       lastRightClickTime.current = 0; 
    } else {
       lastRightClickTime.current = now;
    }
  }, [setViewport]);

  const onSelectionContextMenu = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    saveViewportRef.current();
    const selectedNodes = getNodes().filter(n => n.selected);
    if (selectedNodes.length > 0) fitView({ nodes: selectedNodes, duration: 800, padding: 0.1 });
  }, [getNodes, fitView]);

  const lastSelectedNode = useRef<string | null>(null);

  const onNodeClick = useCallback((event: React.MouseEvent, node: any) => {
    if (event.shiftKey && lastSelectedNode.current) {
      const currentNodes = getNodes();
      const startIdx = currentNodes.findIndex(n => n.id === lastSelectedNode.current);
      const endIdx = currentNodes.findIndex(n => n.id === node.id);

      if (startIdx !== -1 && endIdx !== -1) {
        const min = Math.min(startIdx, endIdx);
        const max = Math.max(startIdx, endIdx);
        const rangeIds = currentNodes.slice(min, max + 1).map(n => n.id);

        setNodes(nds => nds.map(n => ({
          ...n,
          selected: n.selected || rangeIds.includes(n.id) 
        })));
      }
    }
    lastSelectedNode.current = node.id;
  }, [getNodes, setNodes]);

  // INJETE ESTA LINHA AQUI PARA MANTER O CÉREBRO ATUALIZADO:
  useEffect(() => { uiStateRef.current = { mode, showEdgeMenu, showLayoutMenu }; }, [mode, showEdgeMenu, showLayoutMenu]);

  useEffect(() => {
    const closeMenu = () => { setShowEdgeMenu(false); setShowLayoutMenu(false); };
    if (showEdgeMenu || showLayoutMenu) document.addEventListener('click', closeMenu);
    return () => document.removeEventListener('click', closeMenu);
  }, [showEdgeMenu, showLayoutMenu]);

  const reactFlowWrapper = useRef<HTMLDivElement>(null); 
  const connectingNodeId = useRef<string | null>(null);
  const connectingHandleId = useRef<string | null>(null);

  // === CIRURGIA 2: Carregamento do Editor de Mapas (Offline) + Tradutor ===
  useEffect(() => {
    async function fetchMap() {
      setIsLoading(true);

      // MÁGICA: O Tradutor Universal Blindado
      const parseContent = (c: any) => {
        if (!c) return null;
        let parsed = c;
        try {
          if (typeof parsed === 'string') parsed = JSON.parse(parsed);
          if (typeof parsed === 'string') parsed = JSON.parse(parsed); // Double Stringify protection
        } catch(e) {}
        return parsed;
      };

      try {
        const fType = config?.folderType;
        const fId = config?.folderId;

        if (fType === 'recommended_theory') {
          const qAttempts = await database.get('question_attempts').query(Q.where('is_correct', false)).fetch();
          const errorIds = [...new Set(qAttempts.map((a: any) => a.itemId))];
          
          if (errorIds.length > 0) {
             const wrongQuestions = await database.get('questions').query(Q.where('id', Q.oneOf(errorIds))).fetch();
             const weakTopics = [...new Set(wrongQuestions.map((q: any) => q.topicId).filter(Boolean))];
             
             if (weakTopics.length > 0) {
               const recommendedMaps = await database.get('questions').query(Q.where('type', 'mindmap'), Q.where('topic_id', Q.oneOf(weakTopics)), Q.take(1)).fetch();
               const recommendedMap = recommendedMaps.length > 0 ? recommendedMaps[0] : null;

               if (recommendedMap) {
                  const content = parseContent((recommendedMap as any).content);
                  if (content) {
                    setPrompt(content.prompt || 'Reforço Teórico Recomendado');
                    setStructuredText(content.rawText || '');
                    if (content.nodes?.length > 0) {
                      const restoredNodes = content.nodes.map((n: any) => ({ ...n, data: { ...n.data, saveViewport: () => saveViewportRef.current() } }));
                      setNodes(restoredNodes);
                      setEdges(content.edges || []);
                      if (content.edgeStyle) setEdgeStyle(content.edgeStyle);
                    }
                    setIsLoading(false);
                    // MÁGICA: Roteamento da Câmera Blindado
        applyCamera(150);
                    return; 
                  }
               }
             }
          }
          setNodes([{ id: 'root', type: 'custom', position: { x: 250, y: 250 }, data: { label: 'Sem recomendações hoje', color: 'gray', shape: 'rounded-2xl', fontSize: 16, saveViewport: () => saveViewportRef.current() }, style: { width: 250, height: 80 } }]);
          setIsLoading(false);
          // MÁGICA: Roteamento da Câmera Blindado
          applyCamera(150);
          return;
        }

        if (!fId) {
          setIsLoading(false);
          return;
        }
        
        const data = await database.get('questions').find(fId);
        const content = parseContent((data as any).content);
        
        if (content) {
          setPrompt(content.prompt || 'Mapa Mental');
          setStructuredText(content.rawText || '');
          if (content.nodes?.length > 0) {
            const restoredNodes = content.nodes.map((n: any) => ({ ...n, data: { ...n.data, saveViewport: () => saveViewportRef.current() } }));
            setNodes(restoredNodes);
            setEdges(content.edges || []);
            if (content.edgeStyle) setEdgeStyle(content.edgeStyle);
          } else {
            setNodes([{ id: 'root', type: 'custom', position: { x: 250, y: 250 }, data: { label: 'Novo Mapa', color: 'yellow', shape: 'rounded-2xl', fontSize: 20, saveViewport: () => saveViewportRef.current() }, style: { width: 200, height: 80 } }]);
          }
        }
        
        // MÁGICA: Roteamento da Câmera Blindado
        applyCamera(150);
        
      } catch (err) {
        console.error("Erro ao carregar mapa mental offline:", err);
      }
      setIsLoading(false);
    }
    fetchMap();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config]);

  const defaultStroke = theme === 'light' ? '#997639' : '#eab308';
  const globalAnimated = edges.length > 0 ? edges[0].animated : true;
  const globalStroke = edges.length > 0 ? (edges[0].style?.stroke || defaultStroke) : defaultStroke;
  const globalType = edges.length > 0 ? (edges[0].type || 'smoothstep') : 'smoothstep';

  const updateAllEdges = (updates: any) => {
    setEdges((eds) => eds.map((e) => {
      const newStyle = { ...e.style };
      if (updates.color) newStyle.stroke = updates.color;
      return {
        ...e,
        type: updates.type !== undefined ? updates.type : e.type,
        animated: updates.animated !== undefined ? updates.animated : e.animated,
        style: newStyle
      };
    }));
    if (updates.type) setEdgeStyle(updates.type);
  };
  
  const getBestHandles = useCallback((sourceNode: any, targetNode: any) => {
    const sW = (sourceNode.style?.width as number) || 160;
    const sH = (sourceNode.style?.height as number) || 60;
    const tW = (targetNode.style?.width as number) || 160;
    const tH = (targetNode.style?.height as number) || 60;

    const sCx = sourceNode.position.x + sW / 2;
    const sCy = sourceNode.position.y + sH / 2;
    const tCx = targetNode.position.x + tW / 2;
    const tCy = targetNode.position.y + tH / 2;

    const dx = tCx - sCx;
    const dy = tCy - sCy;

    if (Math.abs(dx) > Math.abs(dy)) {
      return dx > 0 ? { s: 's-right', t: 't-left' } : { s: 's-left', t: 't-right' };
    } else {
      return dy > 0 ? { s: 's-bottom', t: 't-top' } : { s: 's-top', t: 't-bottom' };
    }
  }, []);

  const onNodeDrag = useCallback(() => {
    const currentNodes = getNodes();
    setEdges((eds) =>
      eds.map((edge) => {
        const sourceNode = currentNodes.find((n: any) => n.id === edge.source);
        const targetNode = currentNodes.find((n: any) => n.id === edge.target);
        
        if (sourceNode && targetNode) {
          const handles = getBestHandles(sourceNode, targetNode);
          if (edge.sourceHandle !== handles.s || edge.targetHandle !== handles.t) {
            return { ...edge, sourceHandle: handles.s, targetHandle: handles.t };
          }
        }
        return edge;
      })
    );
  }, [getNodes, setEdges, getBestHandles]);
  
  const onConnect = useCallback((params: any) => {
    setEdges((eds) => {
      return addEdge({ ...params, type: globalType, animated: globalAnimated, style: { stroke: globalStroke, strokeWidth: 2 } }, eds);
    });
  }, [globalType, globalAnimated, globalStroke, setEdges]);

  const onConnectStart = useCallback((_: any, { nodeId, handleId }: any) => {
    connectingNodeId.current = nodeId;
    connectingHandleId.current = handleId;
  }, []);

  const onConnectEnd = useCallback((event: any) => {
      if (!connectingNodeId.current) return;
      
      // 1. Detecta se é touch ou mouse e pega a coordenada correta
      const isTouch = 'changedTouches' in event;
      const clientX = isTouch ? event.changedTouches[0].clientX : event.clientX;
      const clientY = isTouch ? event.changedTouches[0].clientY : event.clientY;

      // 2. LÊ EXATAMENTE O QUE ESTÁ EMBAIXO DO DEDO (Isso é o que resolve no mobile!)
      const target = isTouch ? document.elementFromPoint(clientX, clientY) : (event.target as Element);
      const targetIsPane = target?.classList.contains('react-flow__pane');

      if (targetIsPane) {
        // Usa diretamente o clientX e clientY calculados ali em cima
        const position = screenToFlowPosition({ x: clientX, y: clientY });
        const newNodeId = `node_${Date.now()}`;
        
        const sourceId = connectingNodeId.current;
        const sourceHandle = connectingHandleId.current || 's-bottom';
        
        const parentNode = nodes.find(n => n.id === sourceId);
        const color = parentNode?.data?.color === 'yellow' ? 'blue' : (parentNode?.data?.color || 'blue');

        const newNode = {
          id: newNodeId,
          type: 'custom',
          position,
          data: { label: 'Novo Tópico', color: color, shape: 'rectangle', fontSize: 14, saveViewport: () => saveViewportRef.current() },
          style: { width: 160, height: 60 }
        };

        const cleanSource = sourceHandle.replace('s-', '').replace('t-', '');
        const handleMap: Record<string, string> = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' };
        const targetHandle = `t-${handleMap[cleanSource] || 'top'}`;

        setNodes((nds) => nds.concat(newNode));
        
        setEdges((eds) => eds.concat({
          id: `e-${sourceId}-${newNodeId}-${Date.now()}`,
          source: sourceId,
          sourceHandle: sourceHandle,
          target: newNodeId,
          targetHandle: targetHandle,
          type: globalType,
          animated: globalAnimated,
          style: { stroke: globalStroke, strokeWidth: 2 }
        }));
      }
      
      connectingNodeId.current = null;
      connectingHandleId.current = null;
    },
    [screenToFlowPosition, nodes, globalType, globalAnimated, globalStroke]
  );

  const handleAddCentralNode = () => {
    saveHistory(); 
    const newNodeId = `node_root_${Date.now()}_${Math.random().toString(36).substring(7)}`;
    
    const roots = getNodes().filter(n => !getEdges().some(e => e.target === n.id));
    const yOffset = roots.length > 0 ? Math.max(...roots.map(r => r.position.y)) + 150 : 250;
    
    const newNode = {
      id: newNodeId,
      type: 'custom',
      position: { x: 250, y: yOffset },
      data: { label: 'Novo Eixo Central', color: 'yellow', shape: 'rounded-2xl', fontSize: 18, isBold: true, saveViewport: () => saveViewportRef.current() },
      style: { width: 200, height: 80 }
    };
    
    setNodes((nds) => nds.concat(newNode));
  };

  const handleSwitchToText = () => {
    if (nodes.length === 0) {
      setMode('text');
      return;
    }

    let textLines: string[] = [];
    const visited = new Set(); 

    const traverse = (nodeId: string, depth: number) => {
      if (visited.has(nodeId)) return;
      visited.add(nodeId);

      const node = nodes.find(n => n.id === nodeId);
      if (!node) return;

      const indent = '  '.repeat(depth); 
      const formattedLabel = (node.data.label || 'Tópico').replace(/\n/g, '\n' + indent + '    ');
      textLines.push(`${indent}- ${formattedLabel}`);

      const connectedEdges = edges.filter(e => e.source === nodeId || e.target === nodeId);
      connectedEdges.forEach(edge => {
        const nextNodeId = edge.source === nodeId ? edge.target : edge.source;
        if (!visited.has(nextNodeId)) {
          traverse(nextNodeId, depth + 1);
        }
      });
    };

    nodes.forEach(n => {
      if (!visited.has(n.id)) {
        traverse(n.id, 0);
      }
    });

    setStructuredText(textLines.join('\n'));
    setMode('text');
  };

  const handleSwitchToVisual = () => {
    if (!structuredText.trim()) {
      setMode('visual');
      return;
    }

    const lines = structuredText.split('\n');
    const parsedData: { level: number, label: string }[] = [];
    let currentNode: { level: number, label: string } | null = null;

    lines.forEach(line => {
      if (line.trim() === '' && !currentNode) return;
      const match = line.match(/^(\s*)[-*•]\s(.*)/);
      if (match) {
        const spaces = match[1].length;
        const level = Math.floor(spaces / 2);
        currentNode = { level, label: match[2] };
        parsedData.push(currentNode);
      } else if (currentNode) {
        currentNode.label += '\n' + line.trim();
      }
    });

    const newNodes: any[] = [];
    const newEdges: any[] = [];
    const levelTracking: { id: string, level: number, pos: any }[] = [];
    
    const usedNodeIds = new Set<string>();
    let newYFallback = 100;

    parsedData.forEach((data, index) => {
      const { level, label } = data;
      if (!label) return;

      const existingNode = nodes.find(n => n.data.label.trim() === label.trim() && !usedNodeIds.has(n.id));
      const nodeId = existingNode ? existingNode.id : `node_txt_${Date.now()}_${index}`;
      
      if (existingNode) usedNodeIds.add(nodeId);

      const color = existingNode?.data.color || (level === 0 ? 'yellow' : 'blue');
      const shape = existingNode?.data.shape || (level === 0 ? 'circle' : 'rectangle');
      const fontSize = existingNode?.data.fontSize || (level === 0 ? 18 : 14);
      const isTransparent = existingNode?.data.isTransparent || false;
      const borderThickness = existingNode?.data.borderThickness || '2';
      const isBold = existingNode?.data.isBold ?? (level === 0 ? true : false);
      const isItalic = existingNode?.data.isItalic || false;
      const textAlign = existingNode?.data.textAlign || 'center';
      const isCollapsed = existingNode?.data.isCollapsed || false;

      const labelLines = label.split('\n');
      const lineCount = labelLines.length;
      const maxLineLength = Math.max(...labelLines.map(l => l.length));
      
      const estimatedWidth = Math.max(160, Math.min(400, maxLineLength * (fontSize * 0.65) + 40));
      const estimatedHeight = Math.max(60, lineCount * (fontSize * 1.5) + 50);

      const prevStyle = existingNode?.style || {};
      const nodeWidth = existingNode ? prevStyle.width : estimatedWidth;
      const nodeHeight = existingNode ? prevStyle.height : estimatedHeight;

      let nodePos = { x: level * 350 + 100, y: newYFallback };
      
      if (existingNode) {
         nodePos = { ...existingNode.position };
      } else if (level > 0 && levelTracking.length > 0) {
         for (let i = levelTracking.length - 1; i >= 0; i--) {
           if (levelTracking[i].level < level) {
             const parentPos = levelTracking[i].pos;
             nodePos = { x: parentPos.x + 300, y: parentPos.y + (index * 30) }; 
             break;
           }
         }
      }

      newNodes.push({
        id: nodeId,
        type: 'custom',
        position: nodePos,
        data: { label, color, shape, fontSize, isTransparent, borderThickness, isBold, isItalic, textAlign, isCollapsed, saveViewport: () => saveViewportRef.current() },
        style: { ...prevStyle, width: nodeWidth, height: nodeHeight }
      });

      newYFallback = nodePos.y + nodeHeight + 20;

      if (level > 0) {
        for (let i = levelTracking.length - 1; i >= 0; i--) {
          if (levelTracking[i].level < level) {
            const parentId = levelTracking[i].id;
            
            const existingEdge = edges.find(e => e.source === parentId && e.target === nodeId);
            
            newEdges.push({
              id: existingEdge ? existingEdge.id : `e-${parentId}-${nodeId}`,
              source: parentId,
              sourceHandle: existingEdge?.sourceHandle || 's-right', 
              target: nodeId,
              targetHandle: existingEdge?.targetHandle || 't-left',
              type: existingEdge?.type || globalType,
              animated: existingEdge?.animated ?? globalAnimated,
              style: existingEdge?.style || { stroke: globalStroke, strokeWidth: 2 }
            });
            break;
          }
        }
      }
      levelTracking.push({ id: nodeId, level, pos: nodePos });
    });

    setNodes(newNodes);
    setEdges(newEdges);
    setMode('visual');
  };

  // === CIRURGIA 3: Salvar Mapa Mental (Offline) com Stringify ===
  const handleSave = async () => {
    if (!config?.folderId) return;
    setIsSaving(true);
    try {
      await database.write(async () => {
        const recordToUpdate = await database.get('questions').find(config.folderId);
        await recordToUpdate.update((q: any) => {
          q.content = JSON.stringify({ type: 'mindmap', prompt, nodes, edges, edgeStyle, rawText: structuredText });
          q.name = prompt; 
          // O WatermelonDB já atualiza a data de modificação automaticamente aqui!
        });
      });
    } catch (err) { console.error("Erro ao salvar mapa mental localmente:", err); }
    setTimeout(() => setIsSaving(false), 1000);
  };

  useEffect(() => {
    saveActionRef.current = handleSave;
  });

  if (isLoading) return <div className={`h-[100dvh] w-screen flex items-center justify-center font-bold transition-colors ${theme === 'light' ? 'bg-fundo text-amber-500' : 'bg-[#0f171e] text-yellow-500'}`}><Loader2 className="animate-spin" size={40} /></div>;

  return (
    <div className={`flex flex-col h-[100dvh] w-screen font-sans overflow-hidden transition-colors ${theme === 'light' ? 'bg-fundo text-texto' : 'bg-[#0f171e] text-white'}`}>
      
      {/* PORTAL GLOBAL PARA NOVAS IMAGENS */}
      {editingImage && typeof document !== 'undefined' ? createPortal(
        <ImageEditorModal imageUrl={editingImage} theme={theme} onClose={() => setEditingImage(null)} onConfirm={handleCropConfirm} />,
        document.body
      ) : null}

      {/* BLOQUEIO DE TELA PARA MOBILE EM PÉ */}
      <OrientationLock />
      
      <style dangerouslySetInnerHTML={{__html: `
        .react-flow__controls { box-shadow: 0 10px 30px rgba(0,0,0,0.1); border-radius: 8px; overflow: hidden; border: 1px solid ${theme === 'light' ? 'rgba(0,0,0,0.1)' : 'rgba(255,255,255,0.1)'}; }
        .react-flow__controls-button { background-color: ${theme === 'light' ? '#ffffff' : '#19222c'} !important; border-bottom: 1px solid ${theme === 'light' ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.05)'} !important; fill: ${theme === 'light' ? '#52525b' : '#8197a4'} !important; transition: all 0.2s ease; }
        .react-flow__controls-button:hover { background-color: ${theme === 'light' ? '#fffbeb' : 'rgba(255,255,255,0.1)'} !important; fill: ${theme === 'light' ? '#f59e0b' : '#ffffff'} !important; }
        .hide-scrollbar::-webkit-scrollbar { display: none; }
        .hide-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }

        /* === BLINDAGEM MOBILE E MODO FOCO === */
        .react-flow { touch-action: none !important; -webkit-touch-callout: none !important; }
        
        ${(interactionMode === 'select' || interactionMode === 'focus') ? `
          .react-flow__pane { cursor: crosshair !important; }
          .react-flow__node { pointer-events: none !important; }
          textarea { user-select: none !important; touch-action: none !important; pointer-events: none !important; }
        ` : `
          .react-flow__pane { cursor: grab !important; }
          .react-flow__pane:active { cursor: grabbing !important; }
        `}
      `}} />
      
      {/* CABEÇALHO COM OS MENUS (Título Editável e Ferramentas Fixas) */}
      <header className={`flex items-center justify-between p-2 lg:p-3 px-3 lg:px-4 z-[100] shadow-md shrink-0 gap-2 lg:gap-4 transition-colors ${theme === 'light' ? 'bg-white border-b border-borda' : 'bg-[#19222c] border-b border-white/5'}`}>
        
        <div className="flex shrink-0">
          <button onClick={handleHeaderBack} className="flex items-center gap-1.5 lg:gap-2 text-opaco hover:text-texto bg-transparent font-bold cursor-pointer border-none transition-colors text-sm lg:text-base">
            <ArrowLeft size={18} className="lg:w-5 lg:h-5" /> <span className="hidden lg:inline">Voltar</span>
          </button>
        </div>

        {/* TÍTULO EDITÁVEL CENTRALIZADO (Sincronizado) SEM ÍCONE */}
        <div className="flex items-center transition-all duration-300 flex-1 justify-center min-w-0">
          <input 
            type="text" 
            value={prompt} 
            onChange={(e) => setPrompt(e.target.value)} 
            className={`bg-transparent font-black text-base lg:text-xl focus:outline-none w-full text-center transition-colors ${theme === 'light' ? 'text-texto' : 'text-white'}`} 
            placeholder="Título do Mapa..."
          />
        </div>

        {/* FERRAMENTAS */}
        <div className="flex gap-1.5 lg:gap-3 items-center shrink-0 animate-in fade-in duration-200">

          {/* MENU: MÃOZINHA, SELEÇÃO E FOCO */}
          {mode === 'visual' && (
            <div className={`flex border rounded-lg p-0.5 shadow-inner transition-colors ${theme === 'light' ? 'bg-fundo border-borda' : 'bg-[#0f171e] border-white/10'}`}>
              <button onClick={() => setInteractionMode('pan')} className={`p-1.5 rounded-md transition-colors ${interactionMode === 'pan' ? (theme === 'light' ? 'bg-amber-500 text-white shadow-md' : 'bg-yellow-600 text-white shadow-md') : (theme === 'light' ? 'text-opaco hover:text-texto hover:bg-white shadow-sm' : 'text-[#8197a4] hover:text-white hover:bg-white/5')}`} title="Mover Tela (Pan)"><Hand size={16} className="w-4 h-4 lg:w-4 lg:h-4" /></button>
              <button onClick={() => setInteractionMode('select')} className={`p-1.5 rounded-md transition-colors ${interactionMode === 'select' ? (theme === 'light' ? 'bg-amber-500 text-white shadow-md' : 'bg-yellow-600 text-white shadow-md') : (theme === 'light' ? 'text-opaco hover:text-texto hover:bg-white shadow-sm' : 'text-[#8197a4] hover:text-white hover:bg-white/5')}`} title="Selecionar Itens"><MousePointer2 size={16} className="w-4 h-4 lg:w-4 lg:h-4" /></button>
              <button onClick={() => setInteractionMode('focus')} className={`p-1.5 rounded-md transition-colors ${interactionMode === 'focus' ? (theme === 'light' ? 'bg-amber-500 text-white shadow-md' : 'bg-yellow-600 text-white shadow-md') : (theme === 'light' ? 'text-opaco hover:text-texto hover:bg-white shadow-sm' : 'text-[#8197a4] hover:text-white hover:bg-white/5')}`} title="Selecionar com Auto-Zoom"><Focus size={16} className="w-4 h-4 lg:w-4 lg:h-4" /></button>
            </div>
          )}

          {/* NOVO EIXO CENTRAL (Mobile + Desktop) */}
          {mode === 'visual' && (
            <button 
              onClick={handleAddCentralNode} 
              className={`px-3 lg:px-4 py-1.5 lg:py-2 rounded-lg text-xs lg:text-sm font-bold flex items-center gap-1.5 lg:gap-2 shrink-0 transition-colors cursor-pointer border shadow-sm ${theme === 'light' ? 'bg-white border-borda hover:border-amber-300 text-opaco hover:text-texto hover:bg-hover' : 'bg-[#0f171e] border-white/10 hover:border-yellow-500 text-[#8197a4] hover:text-white'}`} 
              title="Novo Eixo Principal"
            >
              <Plus size={16} className="w-4 h-4 lg:w-4 lg:h-4"/> <span className="hidden lg:inline">Novo Eixo</span>
            </button>
          )}

          {/* MODAIS MOBILE (Organizar e Setas) - VISÍVEIS APENAS EM TELAS MENORES (lg:hidden) */}
          {mode === 'visual' && (
            <div className={`flex lg:hidden border rounded-lg p-0.5 shadow-inner transition-colors ${theme === 'light' ? 'bg-fundo border-borda' : 'bg-[#0f171e] border-white/10'}`}>
              <div className="relative">
                <button onClick={(e) => { e.stopPropagation(); setShowLayoutMenu(!showLayoutMenu); setShowEdgeMenu(false); }} className={`p-1.5 rounded-md transition-colors ${showLayoutMenu ? (theme === 'light' ? 'bg-amber-500 text-white shadow-md' : 'bg-yellow-500 text-white shadow-md') : (theme === 'light' ? 'text-opaco hover:text-texto hover:bg-white' : 'text-[#8197a4] hover:text-white hover:bg-white/5')}`} title="Organizar">
                  <LayoutTemplate size={16} className="w-4 h-4"/>
                </button>
                {showLayoutMenu && (
                  <>
                    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[9998] lg:hidden" onClick={(e) => { e.stopPropagation(); setShowLayoutMenu(false); }} />
                    <div className={`fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[85vw] max-w-[300px] lg:w-52 border rounded-3xl lg:rounded-xl z-[9999] lg:z-[200] p-4 lg:p-2 flex flex-col gap-1 lg:absolute lg:top-[120%] lg:right-0 lg:left-auto lg:translate-x-0 lg:translate-y-0 transition-colors shadow-2xl lg:shadow-[0_20px_60px_rgba(0,0,0,0.8)] ${theme === 'light' ? 'bg-white border-borda' : 'bg-[#19222c] border-white/10'}`} onClick={e => e.stopPropagation()}>
                      <div className="lg:hidden flex justify-between items-center mb-4 px-2">
                         <span className="text-xs uppercase font-bold text-opaco tracking-widest">Reorganizar</span>
                         <button onClick={() => setShowLayoutMenu(false)} className="text-opaco hover:text-texto"><X size={18}/></button>
                      </div>
                      <button onClick={() => { applyMindMapLayout(getNodes, getEdges, setRFNodes, setEdges, fitView, 'radial'); setShowLayoutMenu(false); }} className={`w-full text-left px-4 lg:px-4 py-3 lg:py-2.5 text-sm lg:text-sm font-bold rounded-xl lg:rounded-lg transition-colors cursor-pointer ${theme === 'light' ? 'text-opaco hover:text-amber-700 hover:bg-amber-50' : 'text-[#8197a4] hover:text-white hover:bg-yellow-600'}`}>Radial (Ao Redor)</button>
                      <button onClick={() => { applyMindMapLayout(getNodes, getEdges, setRFNodes, setEdges, fitView, 'horizontal'); setShowLayoutMenu(false); }} className={`w-full text-left px-4 lg:px-4 py-3 lg:py-2.5 text-sm lg:text-sm font-bold rounded-xl lg:rounded-lg transition-colors cursor-pointer ${theme === 'light' ? 'text-opaco hover:text-amber-700 hover:bg-amber-50' : 'text-[#8197a4] hover:text-white hover:bg-yellow-600'}`}>Horizontal (Árvore)</button>
                      <button onClick={() => { applyMindMapLayout(getNodes, getEdges, setRFNodes, setEdges, fitView, 'vertical'); setShowLayoutMenu(false); }} className={`w-full text-left px-4 lg:px-4 py-3 lg:py-2.5 text-sm lg:text-sm font-bold rounded-xl lg:rounded-lg transition-colors cursor-pointer ${theme === 'light' ? 'text-opaco hover:text-amber-700 hover:bg-amber-50' : 'text-[#8197a4] hover:text-white hover:bg-yellow-600'}`}>Vertical (Topo-Baixo)</button>
                    </div>
                  </>
                )}
              </div>
              <div className="relative">
                <button onClick={(e) => { e.stopPropagation(); setShowEdgeMenu(!showEdgeMenu); setShowLayoutMenu(false); }} className={`p-1.5 rounded-md transition-colors ${showEdgeMenu ? (theme === 'light' ? 'bg-amber-500 text-white shadow-md' : 'bg-yellow-500 text-white shadow-md') : (theme === 'light' ? 'text-opaco hover:text-texto hover:bg-white' : 'text-[#8197a4] hover:text-white hover:bg-white/5')}`} title="Configurar Setas">
                  <GitCommit size={16} className="w-4 h-4"/>
                </button>
                {showEdgeMenu && (
                  <>
                    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[9998] lg:hidden" onClick={(e) => { e.stopPropagation(); setShowEdgeMenu(false); }} />
                    <div className={`fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[85vw] max-w-[320px] lg:w-56 border rounded-3xl lg:rounded-xl z-[9999] lg:z-[200] p-5 lg:p-4 flex flex-col gap-5 lg:gap-4 lg:absolute lg:top-[120%] lg:right-0 lg:left-auto lg:translate-x-0 lg:translate-y-0 transition-colors shadow-2xl lg:shadow-[0_20px_60px_rgba(0,0,0,0.8)] ${theme === 'light' ? 'bg-white border-borda' : 'bg-[#19222c] border-white/10'}`} onClick={e => e.stopPropagation()}>
                      <div className="lg:hidden flex justify-between items-center mb-1">
                         <span className="text-xs uppercase font-bold text-opaco tracking-widest">Configurar Setas</span>
                         <button onClick={() => setShowEdgeMenu(false)} className="text-opaco hover:text-texto"><X size={18}/></button>
                      </div>
                      <div>
                        <label className={`text-[10px] font-bold uppercase tracking-wider mb-2 block transition-colors ${theme === 'light' ? 'text-opaco' : 'text-[#8197a4]'}`}>Formato</label>
                        <div className="flex gap-2">
                          <button onClick={() => updateAllEdges({ type: 'smoothstep' })} className={`flex-1 py-3 lg:py-2 text-xs font-bold rounded-xl lg:rounded-lg transition-colors cursor-pointer ${globalType === 'smoothstep' ? (theme === 'light' ? 'bg-amber-500 text-white shadow-md' : 'bg-yellow-600 text-white shadow-md') : (theme === 'light' ? 'bg-fundo text-opaco hover:text-texto hover:bg-hover' : 'bg-white/5 text-[#8197a4] hover:text-white hover:bg-white/10')}`}>Retas</button>
                          <button onClick={() => updateAllEdges({ type: 'default' })} className={`flex-1 py-3 lg:py-2 text-xs font-bold rounded-xl lg:rounded-lg transition-colors cursor-pointer ${globalType === 'default' ? (theme === 'light' ? 'bg-amber-500 text-white shadow-md' : 'bg-yellow-600 text-white shadow-md') : (theme === 'light' ? 'bg-fundo text-opaco hover:text-texto hover:bg-hover' : 'bg-white/5 text-[#8197a4] hover:text-white hover:bg-white/10')}`}>Curvas</button>
                        </div>
                      </div>
                      <div>
                        <label className={`text-[10px] font-bold uppercase tracking-wider mb-2 block transition-colors ${theme === 'light' ? 'text-opaco' : 'text-[#8197a4]'}`}>Movimento</label>
                        <div className="flex gap-2">
                          <button onClick={() => updateAllEdges({ animated: true })} className={`flex-1 py-3 lg:py-2 text-xs font-bold rounded-xl lg:rounded-lg transition-colors cursor-pointer ${globalAnimated ? (theme === 'light' ? 'bg-amber-500 text-white shadow-md' : 'bg-yellow-600 text-white shadow-md') : (theme === 'light' ? 'bg-fundo text-opaco hover:text-texto hover:bg-hover' : 'bg-white/5 text-[#8197a4] hover:text-white hover:bg-white/10')}`}>Animada</button>
                          <button onClick={() => updateAllEdges({ animated: false })} className={`flex-1 py-3 lg:py-2 text-xs font-bold rounded-xl lg:rounded-lg transition-colors cursor-pointer ${!globalAnimated ? (theme === 'light' ? 'bg-fundo text-texto border border-borda shadow-inner' : 'bg-white/10 text-white shadow-inner') : (theme === 'light' ? 'bg-fundo text-opaco hover:text-texto hover:bg-hover' : 'bg-white/5 text-[#8197a4] hover:text-white hover:bg-white/10')}`}>Estática</button>
                        </div>
                      </div>
                      <div>
                         <label className={`text-[10px] font-bold uppercase tracking-wider mb-2 block transition-colors ${theme === 'light' ? 'text-opaco' : 'text-[#8197a4]'}`}>Cores</label>
                         <div className="flex flex-wrap justify-center lg:justify-start gap-2 px-1">
                            {['#27272a', '#8197a4', '#0ea5e9', '#f59e0b', '#10b981', '#ef4444', '#a855f7'].map((cLight, idx) => {
                              const cDark = ['#ffffff', '#8197a4', '#00a8e1', '#eab308', '#22c55e', '#ef4444', '#a855f7'][idx];
                              const c = theme === 'light' ? cLight : cDark;
                              return (
                                <button 
                                  key={c} 
                                  onClick={() => updateAllEdges({ color: c })}
                                  className={`w-8 h-8 lg:w-6 lg:h-6 rounded-full border-2 transition-all hover:scale-125 cursor-pointer ${globalStroke === c ? (theme === 'light' ? 'border-borda-forte scale-110 shadow-md ring-2 ring-amber-500/50' : 'border-white scale-110 shadow-lg') : 'border-transparent opacity-60 hover:opacity-100'}`}
                                  style={{ backgroundColor: c }}
                                />
                              )
                            })}
                         </div>
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          {/* ALTERNAR MODO (Mobile e Desktop) */}
          {mode === 'visual' ? (
            <button onClick={handleSwitchToText} className={`px-3 lg:px-4 py-1.5 lg:py-2 rounded-lg text-xs lg:text-sm font-bold flex items-center gap-1.5 lg:gap-2 shrink-0 transition-colors cursor-pointer border shadow-sm ${theme === 'light' ? 'bg-white border-borda hover:border-amber-300 text-opaco hover:text-texto hover:bg-hover' : 'bg-[#0f171e] border-white/10 hover:border-yellow-500 text-[#8197a4] hover:text-white'}`}>
              <FileText size={16} className="w-4 h-4 lg:w-4 lg:h-4"/> <span className="hidden lg:inline">Modo Texto</span>
            </button>
          ) : (
            <button onClick={() => setMode('visual')} className={`px-3 lg:px-4 py-1.5 lg:py-2 rounded-lg text-xs lg:text-sm font-bold flex items-center gap-1.5 lg:gap-2 shrink-0 transition-colors cursor-pointer border shadow-sm ${theme === 'light' ? 'bg-amber-50 border-amber-300 text-amber-700 hover:bg-amber-100 hover:border-amber-400' : 'bg-[#0f171e] border-white/10 hover:border-yellow-500 text-yellow-500 hover:text-white'}`}>
              <MousePointer2 size={16} className="w-4 h-4 lg:w-4 lg:h-4"/> <span className="hidden lg:inline">Modo Visual</span>
            </button>
          )}

          {/* PAINEL DE ZOOM E CADEADO (DESKTOP + MOBILE) */}
          {mode === 'visual' && (
            <div className={`flex border rounded-lg p-0.5 shadow-inner transition-colors ${theme === 'light' ? 'bg-fundo border-borda' : 'bg-[#0f171e] border-white/10'}`}>
               <button onClick={() => zoomOut()} className={`p-1.5 rounded-md transition-colors ${theme === 'light' ? 'text-opaco hover:text-texto hover:bg-white shadow-sm' : 'text-[#8197a4] hover:text-white hover:bg-white/5'}`} title="Afastar"><ZoomOut size={16} className="w-4 h-4 lg:w-4 lg:h-4"/></button>
               <button onClick={() => fitView({ duration: 800, padding: 0.2 })} className={`p-1.5 rounded-md transition-colors ${theme === 'light' ? 'text-opaco hover:text-texto hover:bg-white shadow-sm' : 'text-[#8197a4] hover:text-white hover:bg-white/5'}`} title="Centralizar"><Maximize size={16} className="w-4 h-4 lg:w-4 lg:h-4"/></button>
               <button onClick={() => zoomIn()} className={`p-1.5 rounded-md transition-colors ${theme === 'light' ? 'text-opaco hover:text-texto hover:bg-white shadow-sm' : 'text-[#8197a4] hover:text-white hover:bg-white/5'}`} title="Aproximar"><ZoomIn size={16} className="w-4 h-4 lg:w-4 lg:h-4"/></button>
               
               <button 
                 onClick={() => setIsLocked(!isLocked)} 
                 className={`p-1.5 rounded-md transition-colors cursor-pointer ${isLocked ? 'text-red-500 bg-red-500/10' : (theme === 'light' ? 'text-opaco hover:text-texto hover:bg-white' : 'text-[#8197a4] hover:text-white hover:bg-white/5')}`} 
                 title={isLocked ? "Desbloquear Interação" : "Bloquear Interação"}
               >
                 {isLocked ? <Lock size={16} className="w-4 h-4 lg:w-4 lg:h-4"/> : <Unlock size={16} className="w-4 h-4 lg:w-4 lg:h-4"/>}
               </button>
            </div>
          )}

          <div className={`hidden lg:block w-px h-6 mx-0.5 transition-colors ${theme === 'light' ? 'bg-borda' : 'bg-white/10'}`}></div>

          {/* MODAIS DESKTOP (Organizar e Setas) - VISÍVEIS APENAS NO PC (hidden lg:block) */}
          {mode === 'visual' && (
            <>
              <div className="hidden lg:block relative shrink-0">
                <button onClick={(e) => { e.stopPropagation(); setShowLayoutMenu(!showLayoutMenu); setShowEdgeMenu(false); }} className={`px-4 py-2 rounded-lg text-sm font-bold flex items-center gap-2 transition-colors border shadow-sm ${showLayoutMenu ? (theme === 'light' ? 'bg-amber-50 border-amber-300 text-amber-700' : 'bg-yellow-500/10 border-yellow-500 text-yellow-500') : (theme === 'light' ? 'bg-white text-opaco hover:text-texto border-borda hover:border-amber-300' : 'bg-[#0f171e] text-[#8197a4] hover:text-white border-white/10 hover:border-yellow-500')}`}>
                  <LayoutTemplate size={16} className="w-4 h-4"/> <span>Organizar</span>
                </button>
                {showLayoutMenu && (
                  <div className={`absolute top-[120%] right-0 w-52 border rounded-xl z-[200] p-2 flex flex-col gap-1 transition-colors shadow-lg ${theme === 'light' ? 'bg-white border-borda' : 'bg-[#19222c] border-white/10'}`} onClick={e => e.stopPropagation()}>
                    <button onClick={() => { applyMindMapLayout(getNodes, getEdges, setRFNodes, setEdges, fitView, 'radial'); setShowLayoutMenu(false); }} className={`w-full text-left px-4 py-2.5 text-sm font-bold rounded-lg transition-colors cursor-pointer ${theme === 'light' ? 'text-opaco hover:text-amber-700 hover:bg-amber-50' : 'text-[#8197a4] hover:text-white hover:bg-yellow-500'}`}>Radial (Ao Redor)</button>
                    <button onClick={() => { applyMindMapLayout(getNodes, getEdges, setRFNodes, setEdges, fitView, 'horizontal'); setShowLayoutMenu(false); }} className={`w-full text-left px-4 py-2.5 text-sm font-bold rounded-lg transition-colors cursor-pointer ${theme === 'light' ? 'text-opaco hover:text-amber-700 hover:bg-amber-50' : 'text-[#8197a4] hover:text-white hover:bg-yellow-500'}`}>Horizontal (Árvore)</button>
                    <button onClick={() => { applyMindMapLayout(getNodes, getEdges, setRFNodes, setEdges, fitView, 'vertical'); setShowLayoutMenu(false); }} className={`w-full text-left px-4 py-2.5 text-sm font-bold rounded-lg transition-colors cursor-pointer ${theme === 'light' ? 'text-opaco hover:text-amber-700 hover:bg-amber-50' : 'text-[#8197a4] hover:text-white hover:bg-yellow-500'}`}>Vertical (Topo-Baixo)</button>
                  </div>
                )}
              </div>

              <div className="hidden lg:block relative shrink-0">
                <button onClick={(e) => { e.stopPropagation(); setShowEdgeMenu(!showEdgeMenu); setShowLayoutMenu(false); }} className={`px-4 py-2 rounded-lg text-sm font-bold flex items-center gap-2 transition-colors border shadow-sm ${showEdgeMenu ? (theme === 'light' ? 'bg-amber-50 border-amber-300 text-amber-700' : 'bg-yellow-500/10 border-yellow-500 text-yellow-500') : (theme === 'light' ? 'bg-white text-opaco hover:text-texto border-borda hover:border-amber-300' : 'bg-[#0f171e] text-[#8197a4] hover:text-white border-white/10 hover:border-yellow-500')}`}>
                  <GitCommit size={16} className="w-4 h-4"/> <span>Setas</span>
                </button>
                {showEdgeMenu && (
                  <div className={`absolute top-[120%] right-0 w-56 border rounded-xl z-[200] p-4 flex flex-col gap-4 transition-colors shadow-lg ${theme === 'light' ? 'bg-white border-borda' : 'bg-[#19222c] border-white/10'}`} onClick={e => e.stopPropagation()}>
                    <div>
                      <label className={`text-[10px] font-bold uppercase tracking-wider mb-2 block transition-colors ${theme === 'light' ? 'text-opaco' : 'text-[#8197a4]'}`}>Formato</label>
                      <div className="flex gap-2">
                        <button onClick={() => updateAllEdges({ type: 'smoothstep' })} className={`flex-1 py-2 text-xs font-bold rounded-lg transition-colors cursor-pointer ${globalType === 'smoothstep' ? (theme === 'light' ? 'bg-amber-500 text-white shadow-md' : 'bg-yellow-600 text-white shadow-md') : (theme === 'light' ? 'bg-fundo text-opaco hover:text-texto hover:bg-hover' : 'bg-white/5 text-[#8197a4] hover:text-white hover:bg-white/10')}`}>Retas</button>
                        <button onClick={() => updateAllEdges({ type: 'default' })} className={`flex-1 py-2 text-xs font-bold rounded-lg transition-colors cursor-pointer ${globalType === 'default' ? (theme === 'light' ? 'bg-amber-500 text-white shadow-md' : 'bg-yellow-600 text-white shadow-md') : (theme === 'light' ? 'bg-fundo text-opaco hover:text-texto hover:bg-hover' : 'bg-white/5 text-[#8197a4] hover:text-white hover:bg-white/10')}`}>Curvas</button>
                      </div>
                    </div>
                    <div>
                      <label className={`text-[10px] font-bold uppercase tracking-wider mb-2 block transition-colors ${theme === 'light' ? 'text-opaco' : 'text-[#8197a4]'}`}>Movimento</label>
                      <div className="flex gap-2">
                        <button onClick={() => updateAllEdges({ animated: true })} className={`flex-1 py-2 text-xs font-bold rounded-lg transition-colors cursor-pointer ${globalAnimated ? (theme === 'light' ? 'bg-amber-500 text-white shadow-md' : 'bg-yellow-600 text-white shadow-md') : (theme === 'light' ? 'bg-fundo text-opaco hover:text-texto hover:bg-hover' : 'bg-white/5 text-[#8197a4] hover:text-white hover:bg-white/10')}`}>Animada</button>
                        <button onClick={() => updateAllEdges({ animated: false })} className={`flex-1 py-2 text-xs font-bold rounded-lg transition-colors cursor-pointer ${!globalAnimated ? (theme === 'light' ? 'bg-amber-500 text-white shadow-md' : 'bg-yellow-600 text-white shadow-md') : (theme === 'light' ? 'bg-fundo text-opaco hover:text-texto hover:bg-hover' : 'bg-white/5 text-[#8197a4] hover:text-white hover:bg-white/10')}`}>Estática</button>
                      </div>
                    </div>
                    <div>
                       <label className={`text-[10px] font-bold uppercase tracking-wider mb-2 block transition-colors ${theme === 'light' ? 'text-opaco' : 'text-[#8197a4]'}`}>Cores</label>
                       <div className="flex flex-wrap justify-center lg:justify-start gap-2 px-1">
                          {['#27272a', '#8197a4', '#0ea5e9', '#f59e0b', '#10b981', '#ef4444', '#a855f7'].map((cLight, idx) => {
                            const cDark = ['#ffffff', '#8197a4', '#00a8e1', '#eab308', '#22c55e', '#ef4444', '#a855f7'][idx];
                            const c = theme === 'light' ? cLight : cDark;
                            return (
                              <button 
                                key={c} 
                                onClick={() => updateAllEdges({ color: c })}
                                className={`w-8 h-8 lg:w-6 lg:h-6 rounded-full border-2 transition-all hover:scale-125 cursor-pointer ${globalStroke === c ? (theme === 'light' ? 'border-borda-forte scale-110 shadow-md ring-2 ring-amber-500/50' : 'border-white scale-110 shadow-lg') : 'border-transparent opacity-60 hover:opacity-100'}`}
                                style={{ backgroundColor: c }}
                              />
                            )
                          })}
                       </div>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}

          {/* BOTÃO SALVAR COM CHECK ANIMADO */}
          <button 
            onClick={handleSave} 
            disabled={isSaving}
            className={`px-3 lg:px-6 py-1.5 lg:py-2 rounded-lg font-bold flex items-center justify-center gap-1.5 lg:gap-2 cursor-pointer transition-all shadow-lg text-white shrink-0 ${isSaving ? 'bg-amber-600 scale-95' : (theme === 'light' ? 'bg-amber-500 hover:bg-amber-600 shadow-amber-500/30 active:scale-95' : 'bg-yellow-600 hover:bg-yellow-400 active:scale-95')}`}
          >
            {isSaving ? <Check size={16} className="w-4 h-4 lg:w-4 lg:h-4 animate-in zoom-in duration-300"/> : <Save size={16} className="w-4 h-4 lg:w-4 lg:h-4"/>} 
            <span className="hidden lg:inline">{isSaving ? 'Salvo!' : 'Salvar'}</span>
          </button>

        </div>
      </header>

      {/* CORPO: ALTERNA ENTRE CANVAS VISUAL E TEXTO ESTRUTURADO */}
      <main 
        className={`flex-1 relative flex flex-col transition-colors ${mode === 'visual' ? 'touch-none select-none overflow-hidden' : 'overflow-y-auto hide-scrollbar'} ${theme === 'light' ? 'bg-fundo' : 'bg-[#0f171e]'}`} 
        ref={reactFlowWrapper}
        onPointerUp={() => {
            if (mode === 'visual' && interactionMode === 'focus') {
                setTimeout(() => {
                    const selected = getNodes().filter((n: any) => n.selected);
                    if (selected.length > 0) fitView({ nodes: selected, duration: 800, padding: 0.1 });
                }, 150);
            }
        }}
      >
        {mode === 'visual' ? (
          <div className="w-full h-full relative flex-1">
            <ReactFlow 
              nodes={nodes} 
              edges={edges} 
              onNodesChange={onNodesChange} 
              onEdgesChange={onEdgesChange} 
              onConnect={onConnect}
              onConnectStart={onConnectStart}
              onConnectEnd={onConnectEnd}
              nodeTypes={nodeTypes}
              connectionMode={ConnectionMode.Loose}
              deleteKeyCode={['Delete', 'Backspace']}
              fitView
              onNodeDrag={onNodeDrag}
              panOnDrag={!isLocked && interactionMode === 'pan'}
              selectionOnDrag={!isLocked && (interactionMode === 'select' || interactionMode === 'focus')}
              nodesDraggable={!isLocked}
              nodesConnectable={!isLocked}
              elementsSelectable={!isLocked}
              selectionMode={SelectionMode.Partial}
              onNodeClick={onNodeClick}
              onPaneContextMenu={handlePaneContextMenu}
              onSelectionContextMenu={onSelectionContextMenu}
              multiSelectionKeyCode={['Control', 'Meta']} 
              selectionKeyCode={['Shift']} 
              minZoom={0.1}
              maxZoom={3}
            >
              <Background color={theme === 'light' ? '#d4d4d8' : '#19222c'} gap={24} size={2} />

              {/* BARRA FLUTUANTE PREMIUM EM MASSA (Oculta se Modo Foco) */}
              {showFormattingBar && (
                <Panel position="top-center" className={`flex items-center gap-1.5 lg:gap-2 p-1 lg:p-1.5 rounded-xl border mt-4 z-[100] w-[90vw] lg:w-max overflow-x-auto lg:overflow-visible hide-scrollbar animate-in fade-in zoom-in-95 duration-200 transition-colors pointer-events-auto ${theme === 'light' ? 'bg-white border-borda shadow-[0_15px_40px_rgba(0,0,0,0.1)]' : 'bg-[#1e293b] border-white/5 shadow-xl'}`}>
                  
                  {/* Etiqueta para mostrar que tem mais de 1 selecionado */}
                  {selectedNodes.length > 1 && (
                    <div className="hidden lg:flex items-center px-1 shrink-0">
                      <span className={`text-[10px] font-black uppercase tracking-wider transition-colors ${theme === 'light' ? 'text-amber-600' : 'text-yellow-500'}`}>{selectedNodes.length} Itens</span>
                      <div className={`w-[1px] h-5 ml-2 transition-colors ${theme === 'light' ? 'bg-borda' : 'bg-white/10'}`}></div>
                    </div>
                  )}

                  {/* Grupo 1: Texto (Tamanho e Estilo) */}
                  <div className={`flex shrink-0 items-center gap-0.5 rounded-lg p-0.5 border transition-colors ${theme === 'light' ? 'bg-fundo border-borda' : 'bg-transparent border-transparent'}`}>
                    <button onClick={() => updateSelectedStyle('fontSize', (prev: any) => Math.max(10, (prev || 14) - 2))} className={`p-2 lg:p-1.5 transition-colors rounded-md ${theme === 'light' ? 'text-opaco hover:text-texto hover:bg-white shadow-sm' : 'text-[#8197a4] hover:text-white hover:bg-white/10'}`}><Minus size={14}/></button>
                    <span className={`text-[11px] font-medium w-5 text-center transition-colors ${theme === 'light' ? 'text-texto' : 'text-[#8197a4]'}`}>{firstSelected.fontSize || 14}</span>
                    <button onClick={() => updateSelectedStyle('fontSize', (prev: any) => Math.min(32, (prev || 14) + 2))} className={`p-2 lg:p-1.5 transition-colors rounded-md ${theme === 'light' ? 'text-opaco hover:text-texto hover:bg-white shadow-sm' : 'text-[#8197a4] hover:text-white hover:bg-white/10'}`}><Plus size={14}/></button>
                    <div className={`w-[1px] h-4 mx-1 transition-colors ${theme === 'light' ? 'bg-borda' : 'bg-white/10'}`}></div>
                    
                    <button onClick={() => updateSelectedStyle('isBold')} className={`p-2 lg:p-1.5 transition-colors font-serif font-bold rounded-md ${firstSelected.isBold !== false ? (theme === 'light' ? 'bg-amber-100 text-amber-700 shadow-sm' : 'bg-white/15 text-white') : (theme === 'light' ? 'text-opaco hover:text-texto hover:bg-white' : 'text-[#8197a4] hover:text-white hover:bg-white/10')}`} title="Negrito">B</button>
                    <button onClick={() => updateSelectedStyle('isItalic')} className={`p-2 lg:p-1.5 transition-colors font-serif italic rounded-md ${firstSelected.isItalic ? (theme === 'light' ? 'bg-amber-100 text-amber-700 shadow-sm' : 'bg-white/15 text-white') : (theme === 'light' ? 'text-opaco hover:text-texto hover:bg-white' : 'text-[#8197a4] hover:text-white hover:bg-white/10')}`} title="Itálico">I</button>
                  </div>
                  <div className={`w-[1px] h-5 mx-0.5 shrink-0 transition-colors ${theme === 'light' ? 'bg-borda' : 'bg-white/5'}`}></div>

                  {/* Grupo 2: Alinhamento e Listas */}
                  <div className={`flex shrink-0 items-center gap-0.5 rounded-lg p-0.5 border transition-colors ${theme === 'light' ? 'bg-fundo border-borda' : 'bg-transparent border-transparent'}`}>
                    <button onClick={() => updateSelectedStyle('textAlign', 'left')} className={`p-2 lg:p-1.5 transition-colors rounded-md ${(firstSelected.textAlign || 'center') === 'left' ? (theme === 'light' ? 'bg-amber-100 text-amber-700 shadow-sm' : 'bg-white/15 text-white') : (theme === 'light' ? 'text-opaco hover:text-texto hover:bg-white' : 'text-[#8197a4] hover:text-white hover:bg-white/10')}`} title="Alinhar à Esquerda"><AlignLeft size={14}/></button>
                    <button onClick={() => updateSelectedStyle('textAlign', 'center')} className={`p-2 lg:p-1.5 transition-colors rounded-md ${(firstSelected.textAlign || 'center') === 'center' ? (theme === 'light' ? 'bg-amber-100 text-amber-700 shadow-sm' : 'bg-white/15 text-white') : (theme === 'light' ? 'text-opaco hover:text-texto hover:bg-white' : 'text-[#8197a4] hover:text-white hover:bg-white/10')}`} title="Centralizar"><AlignCenter size={14}/></button>
                    <button onClick={() => updateSelectedStyle('textAlign', 'right')} className={`p-2 lg:p-1.5 transition-colors rounded-md ${(firstSelected.textAlign || 'center') === 'right' ? (theme === 'light' ? 'bg-amber-100 text-amber-700 shadow-sm' : 'bg-white/15 text-white') : (theme === 'light' ? 'text-opaco hover:text-texto hover:bg-white' : 'text-[#8197a4] hover:text-white hover:bg-white/10')}`} title="Alinhar à Direita"><AlignRight size={14}/></button>
                    <div className={`w-[1px] h-4 mx-1 transition-colors ${theme === 'light' ? 'bg-borda' : 'bg-white/10'}`}></div>
                    <button onClick={() => toggleSelectedList('bullet')} className={`p-2 lg:p-1.5 transition-colors rounded-md ${theme === 'light' ? 'text-opaco hover:text-texto hover:bg-white shadow-sm' : 'text-[#8197a4] hover:text-white hover:bg-white/10'}`} title="Marcadores (Tópicos)"><List size={14}/></button>
                    <button onClick={() => toggleSelectedList('number')} className={`p-2 lg:p-1.5 transition-colors rounded-md ${theme === 'light' ? 'text-opaco hover:text-texto hover:bg-white shadow-sm' : 'text-[#8197a4] hover:text-white hover:bg-white/10'}`} title="Lista Numerada"><ListOrdered size={14}/></button>
                  </div>
                  <div className={`w-[1px] h-5 mx-0.5 shrink-0 transition-colors ${theme === 'light' ? 'bg-borda' : 'bg-white/5'}`}></div>

                  {/* Grupo 3: Formas e Borda */}
                  <div className={`flex shrink-0 items-center gap-0.5 rounded-lg p-0.5 border transition-colors ${theme === 'light' ? 'bg-fundo border-borda' : 'bg-transparent border-transparent'}`}>
                    <button onClick={() => updateSelectedStyle('shape', 'rectangle')} className={`p-2 lg:p-1.5 transition-colors rounded-md ${(firstSelected.shape || 'rectangle') !== 'circle' ? (theme === 'light' ? 'bg-amber-100 text-amber-700 shadow-sm' : 'bg-white/15 text-white') : (theme === 'light' ? 'text-opaco hover:text-texto hover:bg-white' : 'text-[#8197a4] hover:text-white hover:bg-white/10')}`} title="Retângulo"><Square size={14}/></button>
                    <button onClick={() => updateSelectedStyle('shape', 'circle')} className={`p-2 lg:p-1.5 transition-colors rounded-md ${(firstSelected.shape || 'rectangle') === 'circle' ? (theme === 'light' ? 'bg-amber-100 text-amber-700 shadow-sm' : 'bg-white/15 text-white') : (theme === 'light' ? 'text-opaco hover:text-texto hover:bg-white' : 'text-[#8197a4] hover:text-white hover:bg-white/10')}`} title="Círculo"><Circle size={14}/></button>
                    <div className={`w-[1px] h-4 mx-1 transition-colors ${theme === 'light' ? 'bg-borda' : 'bg-white/10'}`}></div>
                    <button onClick={() => updateSelectedStyle('isTransparent')} className={`p-2 lg:p-1.5 transition-colors rounded-md flex items-center justify-center w-8 lg:w-7 ${firstSelected.isTransparent ? (theme === 'light' ? 'bg-amber-100 text-amber-700 shadow-sm' : 'bg-white/15 text-white') : (theme === 'light' ? 'text-opaco hover:text-texto hover:bg-white' : 'text-[#8197a4] hover:text-white hover:bg-white/10')}`} title="Fundo Transparente"><div className="w-3.5 h-3.5 border-2 border-current rounded-[3px] border-dashed"></div></button>
                    <button onClick={() => updateSelectedStyle('borderThickness', (prev: any) => prev === '2' ? '4' : prev === '4' ? '0' : '2')} className={`p-2 lg:p-1.5 transition-colors text-[10px] font-bold rounded-md w-8 lg:w-7 ${(firstSelected.borderThickness || '2') !== '2' ? (theme === 'light' ? 'bg-amber-100 text-amber-700 shadow-sm' : 'bg-white/15 text-white') : (theme === 'light' ? 'text-opaco hover:text-texto hover:bg-white' : 'text-[#8197a4] hover:text-white hover:bg-white/10')}`} title="Espessura da Borda">
                      {(firstSelected.borderThickness || '2') === '0' ? 'B:0' : (firstSelected.borderThickness || '2') === '2' ? 'B:1' : 'B:2'}
                    </button>
                  </div>
                  <div className={`w-[1px] h-5 mx-0.5 shrink-0 transition-colors ${theme === 'light' ? 'bg-borda' : 'bg-white/5'}`}></div>

                  {/* Grupo 4: Cores Flat */}
                  <div className={`flex shrink-0 gap-2 lg:gap-1.5 items-center px-2 lg:px-1 rounded-lg p-1.5 lg:p-1 border transition-colors ${theme === 'light' ? 'bg-fundo border-borda' : 'bg-transparent border-transparent'}`}>
                    {[
                      { key: 'blue', bgDark: 'bg-[#00a8e1]', bgLight: 'bg-sky-500' },
                      { key: 'yellow', bgDark: 'bg-yellow-500', bgLight: 'bg-amber-500' },
                      { key: 'orange', bgDark: 'bg-orange-500', bgLight: 'bg-orange-500' },
                      { key: 'purple', bgDark: 'bg-purple-500', bgLight: 'bg-purple-500' },
                      { key: 'gray', bgDark: 'bg-[#8197a4]', bgLight: 'bg-slate-400' }
                    ].map((c) => (
                      <button 
                        key={c.key} 
                        onClick={() => updateSelectedStyle('color', c.key)} 
                        className={`w-5 h-5 lg:w-4 lg:h-4 rounded-full transition-all ${(firstSelected.color || 'blue') === c.key ? `border-2 opacity-100 shadow-md ${theme === 'light' ? 'border-white scale-110' : 'border-white'}` : 'border-2 border-transparent opacity-50 hover:opacity-100'} ${theme === 'light' ? c.bgLight : c.bgDark}`} 
                        title={c.key}
                      />
                    ))}
                  </div>
                  <div className={`w-[1px] h-5 mx-0.5 shrink-0 transition-colors ${theme === 'light' ? 'bg-borda' : 'bg-white/5'}`}></div>

                  {/* Grupo 5: Imagem e Excluir */}
                  <button onClick={() => fileInputRef.current?.click()} className={`p-2 lg:p-1.5 shrink-0 transition-colors rounded-md shadow-sm ${theme === 'light' ? 'bg-sky-50 text-sky-600 hover:bg-sky-100 hover:text-sky-700' : 'text-sky-400 hover:text-white hover:bg-sky-400/10'}`} title="Inserir Imagem na Bolha">
                    <ImagePlus size={14}/>
                  </button>
                  <input type="file" accept="image/*" ref={fileInputRef} className="hidden" onChange={handleImageUpload} />
                  
                  <div className={`w-[1px] h-5 mx-0.5 shrink-0 transition-colors ${theme === 'light' ? 'bg-borda' : 'bg-white/5'}`}></div>
                  
                  <button onClick={deleteSelectedNodes} className={`p-2 lg:p-1.5 shrink-0 transition-colors rounded-md shadow-sm ${theme === 'light' ? 'bg-red-50 text-red-600 hover:bg-red-100 hover:text-red-700' : 'text-red-400/80 hover:text-red-400 hover:bg-red-400/10'}`} title="Excluir Seleção">
                    <Trash2 size={14}/>
                  </button>
                </Panel>
              )}

            </ReactFlow>

            {/* ======================================================================= */}
            /* CAMADA FANTASMA DE SELEÇÃO E FOCO: SÓ APARECE NO CELULAR (lg:hidden)     */
            /* ======================================================================= */
            {!isLocked && (interactionMode === 'select' || interactionMode === 'focus') && (
              <div 
                className="lg:hidden absolute inset-0 z-[120] cursor-crosshair touch-none select-none"
                onPointerDown={handleLassoDown}
                onPointerMove={handleLassoMove}
                onPointerUp={handleLassoUp}
                onPointerCancel={handleLassoUp}
                onContextMenu={handlePaneContextMenu}
              >
                {customLasso && (
                  <div 
                    className={`absolute border-2 rounded pointer-events-none ${theme === 'light' ? 'bg-amber-500/20 border-amber-500/80' : 'bg-yellow-500/20 border-yellow-500/80'}`}
                    style={{
                      left: Math.min(customLasso.startX, customLasso.currX) + 'px',
                      top: Math.min(customLasso.startY, customLasso.currY) + 'px',
                      width: Math.max(1, Math.abs(customLasso.currX - customLasso.startX)) + 'px',
                      height: Math.max(1, Math.abs(customLasso.currY - customLasso.startY)) + 'px',
                    }}
                  />
                )}
              </div>
            )}
          </div>
        ) : (
          <div className={`w-full max-w-[900px] h-full mx-auto p-4 lg:p-6 flex flex-col flex-1 overflow-y-auto hide-scrollbar transition-colors ${theme === 'light' ? 'bg-fundo' : 'bg-transparent'}`}>
            <div className={`border rounded-3xl p-6 lg:p-8 flex flex-col shadow-2xl my-auto h-auto min-h-min transition-colors ${theme === 'light' ? 'bg-white border-borda shadow-[0_20px_60px_rgba(0,0,0,0.05)]' : 'bg-[#19222c] border-white/5'}`}>
              
              <div className={`mb-6 border-b pb-4 shrink-0 transition-colors ${theme === 'light' ? 'border-borda' : 'border-white/10'}`}>
                {/* O restante do código daqui para baixo continua igual... */}
                <h2 className="text-xl lg:text-2xl font-black flex items-center gap-2 mb-1 transition-colors text-texto">
                  <FileText className={theme === 'light' ? 'text-amber-600' : 'text-yellow-500'} /> Editor de Estrutura do Mapa
                </h2>
                <p className="text-opaco text-xs lg:text-sm transition-colors">Altere as informações base do mapa da mesma forma que na criação.</p>
              </div>

              {/* CAMPO 1: TÍTULO DO MAPA (Sincronizado) */}
              <div className="mb-6 shrink-0">
                <label className="block text-xs lg:text-sm font-bold mb-2 transition-colors text-texto">Título do Mapa</label>
                <input 
                  type="text"
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  className={`w-full border rounded-xl p-3 lg:p-4 text-sm font-bold focus:outline-none transition-colors shadow-inner ${theme === 'light' ? 'bg-fundo border-borda text-texto focus:border-amber-500' : 'bg-[#0f171e] border-white/10 text-white focus:border-yellow-500'}`}
                  placeholder="Ex: Resumo de Direito Constitucional..."
                />
              </div>

              {/* CAMPO 2: HIERARQUIA DE TÓPICOS */}
              <div className="flex-1 flex flex-col min-h-[250px] lg:min-h-[300px] mb-6">
                <label className="block text-xs lg:text-sm font-bold mb-1 transition-colors text-texto">Hierarquia de Tópicos</label>
                <p className="text-opaco text-[10px] lg:text-xs mb-3 transition-colors">Use <strong>hífen (-)</strong> para criar novos balões e <strong>espaços</strong> para a hierarquia. Linhas sem hífen viram quebras de linha dentro do balão acima.</p>
                <textarea 
                  value={structuredText}
                  onChange={(e) => setStructuredText(e.target.value)}
                  className={`flex-1 w-full border rounded-xl p-3 lg:p-4 text-xs lg:text-sm font-mono leading-relaxed focus:outline-none resize-none shadow-inner transition-colors ${theme === 'light' ? 'bg-fundo border-borda text-texto focus:border-amber-500' : 'bg-[#0f171e] border-white/10 text-white focus:border-yellow-500'}`}
                  placeholder="- Tópico Central&#10;  - Subtópico"
                />
              </div>

              {/* BOTÃO DE AÇÃO */}
              <button onClick={handleSwitchToVisual} className={`w-full py-3.5 lg:py-4 text-white font-black text-sm lg:text-lg rounded-xl transition-all flex justify-center items-center gap-2 cursor-pointer shrink-0 shadow-lg ${theme === 'light' ? 'bg-amber-500 hover:bg-amber-600 shadow-amber-500/30' : 'bg-yellow-600 hover:bg-yellow-600 shadow-[0_4px_14px_0_rgba(234,179,8,0.39)] hover:shadow-[0_6px_20px_rgba(234,179,8,0.23)]'}`}>
                <MousePointer2 size={18} className="lg:w-5 lg:h-5"/> Atualizar no Editor Visual
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

export default function MindMapPlayerWrapper(props: any) {
  return <ReactFlowProvider><FlowContent {...props} /></ReactFlowProvider>;
}