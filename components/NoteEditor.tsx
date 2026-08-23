'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import ReactFlow, {
  Background, Controls, ReactFlowProvider, Handle, Position, 
  applyNodeChanges, applyEdgeChanges, addEdge, Panel, SelectionMode,
  useReactFlow, NodeResizer, ConnectionMode
} from 'reactflow';
import '@reactflow/node-resizer/dist/style.css';
import 'reactflow/dist/style.css';
import { supabase } from '../lib/supabase';
import { Q } from '@nozbe/watermelondb';
import { database } from '../database';
import ImageEditorModal from './ImageEditorModal';
import { 
  ArrowLeft, Save, Loader2, PlusSquare, Hand, MousePointer2, 
  Trash2, GitCommit, Plus, Minus, Circle, Square,
  Bold, Italic, Underline as UnderlineIcon, Strikethrough, List, ListOrdered,
  AlignLeft, AlignRight, Quote, Code, AlignCenter, AlignJustify, LayoutTemplate, ZoomIn, ZoomOut, Unlock, Lock, LockOpen, Check, ChevronDown, Maximize, Focus, Table as TableIcon, X, ImagePlus, Minimize2, Maximize2, Edit2
} from 'lucide-react'; 
import OrientationLock from './OrientationLock';

// TipTap Hooks
import { useEditor, EditorContent } from '@tiptap/react'; 
import { BubbleMenu } from '@tiptap/react/menus';
import StarterKit from '@tiptap/starter-kit';
import { Highlight } from '@tiptap/extension-highlight';
import { TextStyle } from '@tiptap/extension-text-style';
import { Color } from '@tiptap/extension-color';
import { Underline } from '@tiptap/extension-underline';
import TextAlign from '@tiptap/extension-text-align';

import { Table } from '@tiptap/extension-table';
import { TableRow } from '@tiptap/extension-table-row';
import { TableCell } from '@tiptap/extension-table-cell';
import { TableHeader } from '@tiptap/extension-table-header';
import { HorizontalRule } from '@tiptap/extension-horizontal-rule';
import Image from '@tiptap/extension-image';

// Criamos uma régua customizada para aceitar as classes CSS (Tracejada/Sólida)
const CustomHorizontalRule = HorizontalRule.extend({
  addAttributes() {
    return {
      class: {
        default: 'border-solid',
        parseHTML: element => element.getAttribute('class'),
        renderHTML: attributes => {
          return { class: `my-1 border-t-2 opacity-30 ${attributes.class}` }; 
        },
      },
    }
  },
});

// Extensão avançada de Imagem para TipTap com suporte a Alinhamento e Redimensionamento
const CustomImage = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      align: {
        default: 'center',
        parseHTML: element => element.getAttribute('data-align') || 'center',
        renderHTML: attributes => ({ 'data-align': attributes.align }),
      },
      width: {
        default: '100%',
        parseHTML: element => element.getAttribute('data-width') || '100%',
        renderHTML: attributes => ({ 'data-width': attributes.width }),
      },
    };
  },
  renderHTML({ HTMLAttributes }) {
    let style = 'max-width: 100%; border-radius: 8px; transition: all 0.3s ease; ';
    
    if (HTMLAttributes['data-align'] === 'left') {
      style += 'float: left; margin: 0.25rem 1rem 0.25rem 0; ';
    } else if (HTMLAttributes['data-align'] === 'right') {
      style += 'float: right; margin: 0.25rem 0 0.25rem 1rem; ';
    } else {
      style += 'display: block; margin: 0.25rem auto; ';
    }

    if (HTMLAttributes['data-width'] === '50%') {
      style += 'width: 50%; ';
    } else {
      style += 'width: 100%; ';
    }

    return ['img', { ...HTMLAttributes, style, class: 'editor-image shadow-sm border border-borda cursor-pointer hover:ring-2 hover:ring-sky-500/50' }];
  },
});

// Paleta de Cores Global com Glow 
const THEME_COLORS = [
  { bgDark: 'bg-[#19222c]', bgLight: 'bg-white', borderDark: 'border-white/10', borderLight: 'border-[#e4e4e7]', hex: '#19222c', hexLight: '#ffffff' },
  { bgDark: 'bg-white/10', bgLight: 'bg-slate-100', borderDark: 'border-white', borderLight: 'border-slate-300', hex: '#ffffff', hexLight: '#f1f5f9' },
  { bgDark: 'bg-[#8197a4]/10', bgLight: 'bg-slate-200', borderDark: 'border-[#8197a4]', borderLight: 'border-slate-400', hex: '#8197a4', hexLight: '#94a3b8' },
  { bgDark: 'bg-emerald-500/10', bgLight: 'bg-emerald-50', borderDark: 'border-emerald-500', borderLight: 'border-emerald-400', hex: '#10b981', hexLight: '#10b981' },
  { bgDark: 'bg-yellow-500/10', bgLight: 'bg-amber-50', borderDark: 'border-yellow-500', borderLight: 'border-amber-400', hex: '#eab308', hexLight: '#f59e0b' },
  { bgDark: 'bg-red-500/10', bgLight: 'bg-red-50', borderDark: 'border-red-500', borderLight: 'border-red-400', hex: '#ef4444', hexLight: '#ef4444' },
  { bgDark: 'bg-[#00a8e1]/10', bgLight: 'bg-sky-50', borderDark: 'border-[#00a8e1]', borderLight: 'border-sky-400', hex: '#00a8e1', hexLight: '#0ea5e9' },
  { bgDark: 'bg-purple-500/10', bgLight: 'bg-purple-50', borderDark: 'border-purple-500', borderLight: 'border-purple-400', hex: '#a855f7', hexLight: '#a855f7' },
  { bgDark: 'bg-pink-500/10', bgLight: 'bg-pink-50', borderDark: 'border-pink-500', borderLight: 'border-pink-400', hex: '#ec4899', hexLight: '#ec4899' },
  { bgDark: 'bg-orange-500/10', bgLight: 'bg-orange-50', borderDark: 'border-orange-500', borderLight: 'border-orange-400', hex: '#f97316', hexLight: '#f97316' },
];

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
    const w = (node?.style?.width || 300) as number;
    const h = (node?.style?.height || 150) as number;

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
    const w = (node.style?.width || 300) as number;
    const h = (node.style?.height || 150) as number;
    
    newPositions[nodeId] = { x: cx - w/2, y: cy - h/2 };

    const children = childrenMap[nodeId] || [];
    if (children.length === 0) return;

    const size = subtreeSizes[nodeId];

    if (dir === 'horizontal') {
      let currentY = cy - (size.childrenH / 2);
      children.forEach(cid => {
        const childSize = subtreeSizes[cid];
        const childCy = currentY + (childSize.h / 2);
        const actualChildW = (allNodes.find((n: any) => n.id === cid)?.style?.width || 300) as number;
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
        const actualChildH = (allNodes.find((n: any) => n.id === cid)?.style?.height || 150) as number;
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
      if (type === 'vertical') { sHandle = 's-bottom'; tHandle = 't-top'; } 
      else if (type === 'horizontal') { sHandle = 's-right'; tHandle = 't-left'; } 
      else if (type === 'radial') {
        if (targetPos.x >= sourcePos.x) { sHandle = 's-right'; tHandle = 't-left'; } 
        else { sHandle = 's-left'; tHandle = 't-right'; }
      }
    }
    return { ...e, sourceHandle: sHandle, targetHandle: tHandle };
  });

  setNodes(updatedNodes);
  setEdges(updatedEdges);
  setTimeout(() => fitView({ duration: 800, padding: 0.2 }), 50);
};

// ============================================================================
// COMPONENTE: BLOCO DE TEXTO RICO (NÓ)
// ============================================================================
const RichTextNode = ({ id, data, selected }: any) => {
  const { setNodes, setEdges, getNodes, getEdges, fitView } = useReactFlow();
  const isLight = data.theme === 'light';
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [editingImage, setEditingImage] = useState<string | null>(null);

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const imageUrl = URL.createObjectURL(file);
    setEditingImage(imageUrl);
    e.target.value = '';
  };

  const [isFocused, setIsFocused] = useState(false); // NOVO: Controla se o usuário está com o cursor dentro do texto

  const handleCropConfirm = async (base64Webp: string) => {
    // 1. Fecha o modal de recorte na hora para não travar a tela do usuário
    setEditingImage(null);
    
    try {
      // 2. Chama a nossa API mágica passando a imagem recortada
      const apiUrl = 'https://rei-study-app.vercel.app';
      const response = await fetch(`${apiUrl}/api/upload`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageBase64: base64Webp })
      });

      const data = await response.json();
      
      // 3. Se a nuvem aceitou, injetamos a URL pública no TipTap!
      if (data.success) {
        editor?.chain().focus().setImage({ src: data.url }).run();
      } else {
        alert('Erro ao enviar imagem para a nuvem: ' + data.error);
      }
    } catch (error) {
      console.error("Erro no upload:", error);
      alert('Falha na conexão ao enviar a imagem.');
    }
  };

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [ 
      StarterKit.configure({ horizontalRule: false }), 
      CustomHorizontalRule,
      CustomImage.configure({ inline: false, allowBase64: true }),
      Table.configure({ resizable: true }),
      TableRow,
      TableHeader,
      TableCell,
      Highlight.configure({ multicolor: true }), 
      TextStyle, 
      Color, 
      Underline,
      TextAlign.configure({ types: ['heading', 'paragraph'] })
    ],
    content: data.text || '',
    onUpdate: ({ editor }) => { data.onChange(id, editor.getHTML()); },
    onFocus: () => setIsFocused(true), // Avisa que o usuário entrou no texto
    onBlur: () => setIsFocused(false), // Avisa que o usuário saiu do texto
    editorProps: {
      attributes: { class: `prose max-w-none focus:outline-none w-full h-full p-4 ${isLight ? '' : 'prose-invert text-white'}` }
    }
  });

  const edges = getEdges();
  const hasChildren = edges.some(e => e.source === id);
  const isCollapsed = data.isCollapsed || false;
  const [showTableMenu, setShowTableMenu] = useState(false);
  const [showHrMenu, setShowHrMenu] = useState(false);

  useEffect(() => {
    const closeMenus = () => { setShowTableMenu(false); setShowHrMenu(false); };
    if (showTableMenu || showHrMenu) document.addEventListener('click', closeMenus);
    return () => document.removeEventListener('click', closeMenus);
  }, [showTableMenu, showHrMenu]);

  const handleToggleCollapse = (e: React.MouseEvent) => {
    e.stopPropagation();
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
    setNodes(updatedNodes);
    setEdges(allEdges.map(e => ({ ...e, hidden: hiddenSet.has(e.source) || hiddenSet.has(e.target) })));
    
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
    } else {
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

  const shapeClass = data.shape === 'circle' ? 'rounded-full aspect-square justify-center' : data.shape === 'sharp' ? 'rounded-none' : 'rounded-3xl';
  const bWidth = data.borderWidth || 'border-2';
  const bStyle = data.borderStyle || 'border-solid';
  
  let bgColorClass = data.bgColor || (isLight ? 'bg-white' : 'bg-[#19222c]');
  let borderColorClass = data.borderColor || (isLight ? 'border-[#e4e4e7]' : 'border-white/10');
  
  if (isLight) {
     const tC = THEME_COLORS.find(c => c.bgDark === data.bgColor);
     if (tC) bgColorClass = tC.bgLight;
     const bC = THEME_COLORS.find(c => c.borderDark === data.borderColor);
     if (bC) borderColorClass = bC.borderLight;
  }

  const glowHex = isLight ? (THEME_COLORS.find(c => c.bgLight === bgColorClass)?.hexLight || '#e4e4e7') : (THEME_COLORS.find(c => c.bgDark === bgColorClass)?.hex || '#8197a4');
  const glowClass = selected ? `scale-[1.02] z-50 border-opacity-100 ring-2 ${isLight ? 'ring-sky-600/50 shadow-xl' : 'ring-white/20 shadow-[0_0_15px_rgba(255,255,255,0.15)]'}` : `z-0 border-opacity-70 hover:border-opacity-100 transition-shadow ${isLight ? 'shadow-sm hover:shadow-md' : 'shadow-2xl hover:shadow-xl'}`;
  const isOnlySelected = selected && getNodes().filter(n => n.selected).length === 1;

  return (
    <div 
      onContextMenu={handleContextMenu}
      style={{ 
        '--node-theme-color': glowHex, 
        '--node-theme-bg': isLight ? 'rgba(0,0,0,0.02)' : 'rgba(255,255,255,0.05)' 
      } as React.CSSProperties}
      className={`group relative w-full h-full min-w-[200px] min-h-[100px] flex flex-col pt-6 pb-2 px-2 backdrop-blur-md transition-all duration-300 ${bWidth} ${bStyle} ${borderColorClass} ${bgColorClass} ${shapeClass} ${glowClass}`}
    >
      {/* MÁGICA DO PORTAL: Joga o modal para fora do React Flow, cobrindo a tela toda! */}
      {editingImage && typeof document !== 'undefined' ? createPortal(
        <ImageEditorModal imageUrl={editingImage} theme={data.theme} onClose={() => setEditingImage(null)} onConfirm={handleCropConfirm} />,
        document.body
      ) : null}

      <NodeResizer color={isLight ? '#0ea5e9' : '#8197a4'} isVisible={selected} minWidth={150} minHeight={80} handleStyle={{ width: 8, height: 8, borderRadius: 2 }} />
      
      <div className={`absolute top-0 left-0 right-0 h-6 flex items-center justify-center opacity-0 hover:opacity-100 transition-opacity cursor-grab rounded-t-3xl ${isLight ? 'bg-black/5' : 'bg-white/5'}`}>
        <div className={`w-12 h-1 rounded-full ${isLight ? 'bg-black/20' : 'bg-white/20'}`}></div>
      </div>

      {hasChildren && (
        <button onClick={handleToggleCollapse} className={`absolute -top-3 -right-3 w-6 h-6 rounded-full border-2 flex items-center justify-center z-50 hover:scale-110 transition-transform shadow-lg ${borderColorClass} ${isLight ? 'bg-white text-texto' : 'bg-[#19222c] text-white'}`}>
          {isCollapsed ? <Plus size={14} /> : <Minus size={14} />}
        </button>
      )}

      {['top', 'bottom', 'left', 'right'].map((pos) => (
        <React.Fragment key={pos}>
           <Handle type="target" position={pos as Position} id={`t-${pos}`} className={`!w-5 !h-5 !border-2 opacity-0 hover:opacity-100 hover:scale-125 transition-all z-50 cursor-crosshair ${isLight ? '!bg-sky-500 !border-white' : '!bg-emerald-500 !border-[#19222c]'}`} />
           <Handle type="source" position={pos as Position} id={`s-${pos}`} className={`!w-5 !h-5 !border-2 opacity-0 hover:opacity-100 hover:scale-125 transition-all z-50 cursor-crosshair ${isLight ? '!bg-sky-500 !border-white' : '!bg-emerald-500 !border-[#19222c]'}`} />
        </React.Fragment>
      ))}

      {data.emoji && <div className="absolute -top-5 -left-5 text-4xl z-10 drop-shadow-xl">{data.emoji}</div>}

      <div className={`w-full h-full nodrag nowheel flex-1 relative z-0 hide-scrollbar overflow-y-auto ${isLight ? 'text-texto' : 'text-white'}`}>
         {editor && (
           <BubbleMenu editor={editor} shouldShow={({ editor }) => editor.isActive('image')}>
             <div className={`flex shrink-0 items-center gap-0.5 rounded-xl p-1.5 border shadow-2xl transition-colors ${isLight ? 'bg-white border-sky-200' : 'bg-[#19222c] border-[#00a8e1]/30'}`}>
               <button onClick={() => editor.chain().focus().updateAttributes('image', { align: 'left' }).run()} className={`p-1.5 rounded-md transition-colors ${isLight ? 'text-sky-600 hover:bg-sky-50' : 'text-[#00a8e1] hover:bg-white/10'}`} title="Alinhar à Esquerda"><AlignLeft size={16}/></button>
               <button onClick={() => editor.chain().focus().updateAttributes('image', { align: 'center' }).run()} className={`p-1.5 rounded-md transition-colors ${isLight ? 'text-sky-600 hover:bg-sky-50' : 'text-[#00a8e1] hover:bg-white/10'}`} title="Centralizar"><AlignCenter size={16}/></button>
               <button onClick={() => editor.chain().focus().updateAttributes('image', { align: 'right' }).run()} className={`p-1.5 rounded-md transition-colors ${isLight ? 'text-sky-600 hover:bg-sky-50' : 'text-[#00a8e1] hover:bg-white/10'}`} title="Alinhar à Direita"><AlignRight size={16}/></button>
               
               <div className={`w-px h-4 mx-1 ${isLight ? 'bg-sky-200' : 'bg-[#00a8e1]/30'}`}></div>
               
               <button onClick={() => editor.chain().focus().updateAttributes('image', { width: '50%' }).run()} className={`p-1.5 rounded-md transition-colors ${isLight ? 'text-sky-600 hover:bg-sky-50' : 'text-[#00a8e1] hover:bg-white/10'}`} title="Reduzir Tamanho (50%)"><Minimize2 size={16}/></button>
               <button onClick={() => editor.chain().focus().updateAttributes('image', { width: '100%' }).run()} className={`p-1.5 rounded-md transition-colors ${isLight ? 'text-sky-600 hover:bg-sky-50' : 'text-[#00a8e1] hover:bg-white/10'}`} title="Tamanho Real (100%)"><Maximize2 size={16}/></button>
               
               <div className={`w-px h-4 mx-1 ${isLight ? 'bg-sky-200' : 'bg-[#00a8e1]/30'}`}></div>
               
               <button onClick={() => { setEditingImage(editor.getAttributes('image').src); }} className={`p-1.5 transition-colors rounded-md ${isLight ? 'text-sky-600 hover:bg-sky-50 shadow-sm' : 'text-[#00a8e1] hover:bg-white/10'}`} title="Re-cortar / Editar Imagem"><Edit2 size={16}/></button>
               <button onClick={() => editor.commands.deleteSelection()} className={`p-1.5 transition-colors rounded-md text-red-500 hover:bg-red-50 hover:text-red-600`} title="Apagar Imagem"><Trash2 size={16}/></button>
             </div>
           </BubbleMenu>
         )}
         <EditorContent editor={editor} className="w-full h-full" />
      </div>

      {/* PAINEL DE FORMATAÇÃO FLUTUANTE (CARROSSEL NO MOBILE) */}
      {(isOnlySelected || isFocused) && editor && (
        <div 
          onMouseDown={(e) => e.preventDefault()} // MÁGICA: Impede o clique nos botões de roubar o foco do texto!
          className={`absolute -top-[70px] md:-top-[60px] left-1/2 -translate-x-1/2 border p-1 md:p-1.5 rounded-xl flex items-center gap-1.5 md:gap-1 z-[100] w-[90vw] md:w-max overflow-x-auto md:overflow-visible hide-scrollbar animate-in fade-in zoom-in-95 duration-200 transition-colors ${isLight ? 'bg-white border-borda shadow-[0_15px_40px_rgba(0,0,0,0.1)]' : 'bg-[#1e293b] border-white/10 shadow-[0_20px_50px_rgba(0,0,0,0.8)]'}`}
        >
           
           <div className={`flex shrink-0 rounded-lg p-0.5 border ${isLight ? 'bg-fundo border-borda' : 'bg-[#0f171e] border-white/5'}`}>
             {[1, 2, 3].map(level => (
               <button key={level} onClick={() => editor.chain().focus().toggleHeading({ level: level as any }).run()} className={`px-2 md:px-3 py-1.5 md:py-1.5 rounded-md text-[11px] font-black transition-colors ${editor.isActive('heading', { level }) ? (isLight ? 'bg-sky-100 text-sky-700 shadow-sm' : 'bg-emerald-500 text-white shadow-sm') : (isLight ? 'text-opaco hover:text-texto hover:bg-white' : 'text-[#8197a4] hover:text-white hover:bg-white/10')}`}>H{level}</button>
             ))}
           </div>

           <div className={`w-px h-5 mx-0.5 shrink-0 ${isLight ? 'bg-borda' : 'bg-white/10'}`}></div>

           <div className={`flex shrink-0 rounded-lg p-0.5 border ${isLight ? 'bg-fundo border-borda' : 'bg-[#0f171e] border-white/5'}`}>
             <button onClick={() => editor.chain().focus().toggleBold().run()} className={`p-2 md:p-1.5 rounded-md transition-colors ${editor.isActive('bold') ? (isLight ? 'bg-sky-100 text-sky-700 shadow-sm' : 'bg-emerald-500 text-white shadow-sm') : (isLight ? 'text-opaco hover:text-texto hover:bg-white' : 'text-[#8197a4] hover:text-white hover:bg-white/10')}`}><Bold size={14}/></button>
             <button onClick={() => editor.chain().focus().toggleItalic().run()} className={`p-2 md:p-1.5 rounded-md transition-colors ${editor.isActive('italic') ? (isLight ? 'bg-sky-100 text-sky-700 shadow-sm' : 'bg-emerald-500 text-white shadow-sm') : (isLight ? 'text-opaco hover:text-texto hover:bg-white' : 'text-[#8197a4] hover:text-white hover:bg-white/10')}`}><Italic size={14}/></button>
             <button onClick={() => editor.chain().focus().toggleUnderline().run()} className={`p-2 md:p-1.5 rounded-md transition-colors ${editor.isActive('underline') ? (isLight ? 'bg-sky-100 text-sky-700 shadow-sm' : 'bg-emerald-500 text-white shadow-sm') : (isLight ? 'text-opaco hover:text-texto hover:bg-white' : 'text-[#8197a4] hover:text-white hover:bg-white/10')}`}><UnderlineIcon size={14}/></button>
             
             <div className={`w-px h-4 mx-1 ${isLight ? 'bg-borda' : 'bg-white/10'}`}></div>
             
             <button onClick={() => editor.chain().focus().toggleBlockquote().run()} className={`p-2 md:p-1.5 rounded-md transition-colors ${editor.isActive('blockquote') ? (isLight ? 'bg-sky-100 text-sky-700 shadow-sm' : 'bg-emerald-500 text-white shadow-sm') : (isLight ? 'text-opaco hover:text-texto hover:bg-white' : 'text-[#8197a4] hover:text-white hover:bg-white/10')}`} title="Citação / Recuo"><Quote size={14}/></button>
           </div>

           <div className={`w-px h-5 mx-0.5 shrink-0 ${isLight ? 'bg-borda' : 'bg-white/10'}`}></div>

           <div className={`flex shrink-0 rounded-lg p-0.5 border ${isLight ? 'bg-fundo border-borda' : 'bg-[#0f171e] border-white/5'}`}>
             <button onClick={() => editor.chain().focus().setTextAlign('left').run()} className={`p-2 md:p-1.5 rounded-md transition-colors ${editor.isActive({ textAlign: 'left' }) ? (isLight ? 'bg-sky-100 text-sky-700 shadow-sm' : 'bg-emerald-500 text-white shadow-sm') : (isLight ? 'text-opaco hover:text-texto hover:bg-white' : 'text-[#8197a4] hover:text-white hover:bg-white/10')}`}><AlignLeft size={14}/></button>
             <button onClick={() => editor.chain().focus().setTextAlign('center').run()} className={`p-2 md:p-1.5 rounded-md transition-colors ${editor.isActive({ textAlign: 'center' }) ? (isLight ? 'bg-sky-100 text-sky-700 shadow-sm' : 'bg-emerald-500 text-white shadow-sm') : (isLight ? 'text-opaco hover:text-texto hover:bg-white' : 'text-[#8197a4] hover:text-white hover:bg-white/10')}`}><AlignCenter size={14}/></button>
             <button onClick={() => editor.chain().focus().toggleBulletList().run()} className={`p-2 md:p-1.5 rounded-md transition-colors ${editor.isActive('bulletList') ? (isLight ? 'bg-sky-100 text-sky-700 shadow-sm' : 'bg-emerald-500 text-white shadow-sm') : (isLight ? 'text-opaco hover:text-texto hover:bg-white' : 'text-[#8197a4] hover:text-white hover:bg-white/10')}`}><List size={14}/></button>
           </div>

           <div className={`w-px h-5 mx-0.5 shrink-0 ${isLight ? 'bg-borda' : 'bg-white/10'}`}></div>

           <div className={`flex shrink-0 rounded-lg p-0.5 border relative ${isLight ? 'bg-fundo border-borda' : 'bg-[#0f171e] border-white/5'}`}>
             <button onClick={(e) => { e.stopPropagation(); setShowTableMenu(!showTableMenu); setShowHrMenu(false); }} className={`p-2 md:p-1.5 rounded-md transition-colors ${editor.isActive('table') ? (isLight ? 'bg-sky-100 text-sky-700 shadow-sm' : 'bg-emerald-500 text-white shadow-sm') : (isLight ? 'text-opaco hover:text-texto hover:bg-white' : 'text-[#8197a4] hover:text-white hover:bg-white/10')}`} title="Inserir Tabela">
               <TableIcon size={14} />
             </button>

             {showTableMenu && (
               <>
                 <div className="fixed inset-0 z-[199] md:hidden" onClick={(e) => { e.stopPropagation(); setShowTableMenu(false); }} />
                 <div className={`fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 md:absolute md:top-full md:left-0 md:-translate-x-0 md:-translate-y-0 md:mt-2 w-[80vw] max-w-[250px] md:w-48 border rounded-2xl md:rounded-xl z-[200] p-3 md:p-2 flex flex-col gap-1 shadow-2xl ${isLight ? 'bg-white border-borda' : 'bg-[#19222c] border-white/10'}`} onClick={e => e.stopPropagation()}>
                   <div className="md:hidden flex justify-between items-center mb-2 px-1">
                     <span className="text-[10px] uppercase font-bold text-opaco tracking-widest">Opções de Tabela</span>
                     <button onClick={() => setShowTableMenu(false)} className="text-opaco hover:text-texto"><X size={16}/></button>
                   </div>
                   <button onClick={() => { editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(); setShowTableMenu(false); }} className={`text-left px-3 py-3 md:py-2 text-sm md:text-xs font-bold rounded transition ${isLight ? 'text-opaco hover:text-texto hover:bg-hover' : 'text-[#8197a4] hover:text-white hover:bg-white/5'}`}>Inserir Tabela (3x3)</button>
                   <div className={`h-px my-1 ${isLight ? 'bg-borda' : 'bg-white/10'}`}></div>
                   <button onClick={() => editor.chain().focus().addColumnBefore().run()} className={`text-left px-3 py-3 md:py-1.5 text-sm md:text-xs rounded transition ${isLight ? 'text-opaco hover:text-texto hover:bg-hover' : 'text-[#8197a4] hover:text-white hover:bg-white/5'}`}>Coluna à Esquerda</button>
                   <button onClick={() => editor.chain().focus().addColumnAfter().run()} className={`text-left px-3 py-3 md:py-1.5 text-sm md:text-xs rounded transition ${isLight ? 'text-opaco hover:text-texto hover:bg-hover' : 'text-[#8197a4] hover:text-white hover:bg-white/5'}`}>Coluna à Direita</button>
                   <button onClick={() => editor.chain().focus().addRowBefore().run()} className={`text-left px-3 py-3 md:py-1.5 text-sm md:text-xs rounded transition ${isLight ? 'text-opaco hover:text-texto hover:bg-hover' : 'text-[#8197a4] hover:text-white hover:bg-white/5'}`}>Linha Acima</button>
                   <button onClick={() => editor.chain().focus().addRowAfter().run()} className={`text-left px-3 py-3 md:py-1.5 text-sm md:text-xs rounded transition ${isLight ? 'text-opaco hover:text-texto hover:bg-hover' : 'text-[#8197a4] hover:text-white hover:bg-white/5'}`}>Linha Abaixo</button>
                   <div className={`h-px my-1 ${isLight ? 'bg-borda' : 'bg-white/10'}`}></div>
                   <button onClick={() => { editor.chain().focus().deleteTable().run(); setShowTableMenu(false); }} className={`text-left px-3 py-3 md:py-1.5 text-sm md:text-xs rounded transition font-bold ${isLight ? 'text-red-600 hover:bg-red-50' : 'text-red-400 hover:text-white hover:bg-red-500/50'}`}>Excluir Tabela Inteira</button>
                 </div>
               </>
             )}

             <button onClick={(e) => { e.stopPropagation(); setShowHrMenu(!showHrMenu); setShowTableMenu(false); }} className={`p-2 md:p-1.5 rounded-md transition-colors ${isLight ? 'text-opaco hover:text-texto hover:bg-white' : 'text-[#8197a4] hover:text-white hover:bg-white/10'}`} title="Linha Separadora">
               <Minus size={14} />
             </button>

             <div className={`w-px h-4 mx-1 ${isLight ? 'bg-borda' : 'bg-white/10'}`}></div>
             <button onClick={() => fileInputRef.current?.click()} className={`p-2 md:p-1.5 rounded-md transition-colors ${isLight ? 'text-sky-600 hover:bg-sky-50' : 'text-[#00a8e1] hover:bg-white/10'}`} title="Inserir Imagem">
               <ImagePlus size={14} />
             </button>
             <input type="file" accept="image/*" ref={fileInputRef} className="hidden" onChange={handleImageUpload} />

             {showHrMenu && (
               <>
                 <div className="fixed inset-0 z-[199] md:hidden" onClick={(e) => { e.stopPropagation(); setShowHrMenu(false); }} />
                 <div className={`fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 md:absolute md:top-full md:left-10 md:-translate-x-0 md:-translate-y-0 md:mt-2 w-[80vw] max-w-[250px] md:w-40 border rounded-2xl md:rounded-xl z-[200] p-3 md:p-2 flex flex-col gap-1 shadow-2xl ${isLight ? 'bg-white border-borda' : 'bg-[#19222c] border-white/10'}`} onClick={e => e.stopPropagation()}>
                   <div className="md:hidden flex justify-between items-center mb-2 px-1">
                     <span className="text-[10px] uppercase font-bold text-opaco tracking-widest">Divisória</span>
                     <button onClick={() => setShowHrMenu(false)} className="text-opaco hover:text-texto"><X size={16}/></button>
                   </div>
                   <button onClick={() => { editor.chain().focus().insertContent({ type: 'horizontalRule', attrs: { class: 'border-solid' } }).run(); setShowHrMenu(false); }} className={`text-left px-3 py-3 md:py-2 text-sm md:text-xs font-bold rounded transition border-b-2 mb-1 ${isLight ? 'text-opaco hover:text-texto hover:bg-hover border-borda' : 'text-[#8197a4] hover:text-white hover:bg-white/5 border-white/20'}`}>Linha Contínua</button>
                   <button onClick={() => { editor.chain().focus().insertContent({ type: 'horizontalRule', attrs: { class: 'border-dashed' } }).run(); setShowHrMenu(false); }} className={`text-left px-3 py-3 md:py-2 text-sm md:text-xs font-bold rounded transition border-b-2 border-dashed ${isLight ? 'text-opaco hover:text-texto hover:bg-hover border-borda' : 'text-[#8197a4] hover:text-white hover:bg-white/5 border-white/20'}`}>Linha Tracejada</button>
                 </div>
               </>
             )}
           </div>

           <div className={`w-px h-5 mx-0.5 shrink-0 ${isLight ? 'bg-borda' : 'bg-white/10'}`}></div>

           <div className="flex flex-col gap-1 px-1 shrink-0 pb-1 md:pb-0">
             <div className="flex gap-2 md:gap-1 items-center">
               <span className={`text-[8px] uppercase font-bold w-8 ${isLight ? 'text-opaco' : 'text-[#8197a4]'}`}>Letra</span>
               {THEME_COLORS.slice(1).map(c => (
                 <button key={`t-${c.hex}`} onClick={() => editor.chain().focus().setColor(isLight ? c.hexLight : c.hex).run()} className={`w-4 h-4 md:w-3.5 md:h-3.5 rounded-full border hover:scale-125 transition-transform shrink-0 ${isLight ? 'border-borda-forte' : 'border-white/20'}`} style={{ backgroundColor: isLight ? c.hexLight : c.hex }}></button>
               ))}
               <button onClick={() => editor.chain().focus().unsetColor().run()} className={`w-4 h-4 md:w-3.5 md:h-3.5 rounded-full border flex items-center justify-center text-[7px] shrink-0 ${isLight ? 'border-borda-forte bg-hover text-texto' : 'border-white/20 bg-white/10'}`}>X</button>
             </div>
             <div className="flex gap-2 md:gap-1 items-center mt-1 md:mt-0">
               <span className={`text-[8px] uppercase font-bold w-8 ${isLight ? 'text-opaco' : 'text-[#8197a4]'}`}>Marca</span>
               {THEME_COLORS.slice(1).map(c => (
                 <button key={`h-${c.hex}`} onClick={() => editor.chain().focus().toggleHighlight({ color: isLight ? c.hexLight : c.hex }).run()} className={`w-4 h-4 md:w-3.5 md:h-3.5 rounded-sm border hover:scale-125 transition-transform shrink-0 ${isLight ? 'border-borda-forte' : 'border-white/20'}`} style={{ backgroundColor: isLight ? c.hexLight : c.hex }}></button>
               ))}
               <button onClick={() => editor.chain().focus().unsetHighlight().run()} className={`w-4 h-4 md:w-3.5 md:h-3.5 rounded-sm border flex items-center justify-center text-[7px] shrink-0 ${isLight ? 'border-borda-forte bg-hover text-texto' : 'border-white/20 bg-white/10'}`}>X</button>
             </div>
           </div>

           

        </div>
      )}
    </div>
  );
};

const nodeTypes = { richTextNode: RichTextNode };

// ============================================================================
// MOTOR PRINCIPAL DO CANVAS
// ============================================================================
const NoteCanvasContent = ({ fileId, onExit }: any) => {
  const [isLocked, setIsLocked] = useState(false);
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const savedTheme = localStorage.getItem('reino_theme') as 'dark' | 'light';
      if (savedTheme) setTheme(savedTheme);
    }
  }, []);

  // === MÁGICA 1: REF PARA ACESSAR A FUNÇÃO DE SALVAR DE FORMA SEGURA ===
  const saveActionRef = useRef<() => Promise<void>>(async () => {});

  // 1. FUNÇÃO DE SAÍDA ENXUTA (O contador global fará o trabalho pesado)
  const handleSafeClose = useCallback(() => {
    if (onExit) onExit();
  }, [onExit]);

  // =========================================================================
  // MÁGICA: GERENCIADOR INTELIGENTE DE TELAS DEITADAS (Com Auto-Giro)
  // =========================================================================
  useEffect(() => {
    const win = window as any;
    
    // 1. Tela abriu: Soma no contador
    win.activeLandscapeScreens = (win.activeLandscapeScreens || 0) + 1;
    document.body.classList.add('global-modal-open');
    
    // === MÁGICA NOVA: FORÇA A TELA PARA PAISAGEM IMEDIATAMENTE ===
    const forceLandscape = async () => {
      try {
        // Tenta pelo Capacitor (App Nativo)
        const { ScreenOrientation } = await import('@capacitor/screen-orientation');
        await ScreenOrientation.lock({ orientation: 'landscape' });
      } catch (err) {
        // Tenta pelo Navegador (Web/PWA)
        if (window.screen && window.screen.orientation) {
           try { await (window.screen.orientation as any).lock('landscape'); } catch (e) {}
         }
      }
    };
    forceLandscape();
    // ==============================================================

    // 2. Se tinha uma ordem de girar a tela para retrato pendente, CANCELA!
    if (win.portraitTimeout) {
      clearTimeout(win.portraitTimeout);
      win.portraitTimeout = null;
    }
    
    return () => {
      // 3. Tela fechou: Subtrai do contador
      win.activeLandscapeScreens = Math.max(0, (win.activeLandscapeScreens || 1) - 1);
      
      // SÓ volta para retrato se o contador zerar...
      if (win.activeLandscapeScreens === 0) {
        
        // ...MAS espera 150ms para ter certeza de que nenhuma outra tela deitada vai abrir no lugar!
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
        }, 150); // O "fôlego" cirúrgico para a transição
      }
    };
  }, []);

  // === MÁGICA 2: BOTÃO VOLTAR DO CABEÇALHO ===
  // Consome a armadilha do histórico isoladamente, sem fechar a tela de trás!
  const handleHeaderBack = useCallback(async () => {
    await saveActionRef.current(); // Salva primeiro
    window.history.back(); // Desarma a armadilha do histórico silenciosamente
    setTimeout(handleSafeClose, 10); // Volta com precisão cirúrgica para a tela anterior
  }, [handleSafeClose]);

  const { screenToFlowPosition, getNodes, getEdges, setNodes: setRFNodes, fitView, getViewport, setViewport, zoomIn, zoomOut } = useReactFlow();
  
  // === GUARDIÃO DA CÂMERA (Executa no nascimento do componente) ===
  const sharedViewportRef = useRef<any>(null);
  
  useEffect(() => {
    // 1. Resgata a câmera da sessão imediatamente antes que o React Strict Mode apague
    const raw = sessionStorage.getItem('reino_shared_viewport');
    if (raw) {
      try { sharedViewportRef.current = JSON.parse(raw); } catch(e){}
      sessionStorage.removeItem('reino_shared_viewport');
    }
  }, []);

  const applyCamera = useCallback((delay = 300) => {
    setTimeout(() => {
      window.requestAnimationFrame(() => {
        // 2. Se o usuário clicou no "Editar" da nota, usamos as coordenadas exatas!
        if (sharedViewportRef.current) {
          setViewport({ 
            x: sharedViewportRef.current.x, 
            y: sharedViewportRef.current.y, 
            zoom: sharedViewportRef.current.zoom 
          });
        } else {
          // 3. Se ele clicou nos 3 pontinhos do Dashboard, não tem cache, então aplica o Auto-Zoom
          fitView({ duration: 800, padding: 0.2 });
        }
      });
    }, delay);
  }, [setViewport, fitView]);
  // ================================================================

  const [noteTitle, setNoteTitle] = useState('Carregando...');
  const [isLoading, setIsLoading] = useState(true);
  const [nodes, setNodes] = useState<any[]>([]);
  const [edges, setEdges] = useState<any[]>([]);
  
  const [interactionMode, setInteractionMode] = useState<'pan' | 'select' | 'focus'>('pan');

  const [isSaving, setIsSaving] = useState(false);
  const [showBlockMenu, setShowBlockMenu] = useState(false);
  
  // =========================================================================
  // MÁGICA: O NOSSO PRÓPRIO MOTOR DE SELEÇÃO MOBILE E FOCO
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
        // TOQUE SIMPLES MOBILE
        const nodesUnderFinger = currentNodes.filter((n: any) => {
           const nx = n.position.x;
           const ny = n.position.y;
           const nw = n.style?.width || n.width || 300;
           const nh = n.style?.height || n.height || 150;
           return flowStart.x >= nx && flowStart.x <= nx + nw && flowStart.y >= ny && flowStart.y <= ny + nh;
        });
        
        if (nodesUnderFinger.length > 0) {
           const topNode = nodesUnderFinger[nodesUnderFinger.length - 1];
           setNodes(nds => nds.map(n => ({ ...n, selected: n.id === topNode.id })));
           
           // MÁGICA: Auto-Zoom se tocou com o modo Focus ativo no Mobile
           if (interactionMode === 'focus') {
               setTimeout(() => fitView({ nodes: [topNode], duration: 800, padding: 0.1 }), 50);
           }
        } else {
           setNodes(nds => nds.map(n => ({ ...n, selected: false })));
        }
    } else {
        // ARRASTE (SELEÇÃO EM CAIXA) MOBILE
        const newlySelected: any[] = [];
        setNodes(nds => nds.map(n => {
           const nx = n.position.x;
           const ny = n.position.y;
           const nw = n.style?.width || n.width || 300;
           const nh = n.style?.height || n.height || 150;
           
           const overlapX = nx < maxX && (nx + nw) > minX;
           const overlapY = ny < maxY && (ny + nh) > minY;
           
           const isSel = overlapX && overlapY;
           if (isSel) newlySelected.push(n);
           return { ...n, selected: isSel };
        }));

        // MÁGICA: Auto-Zoom se desenhou a caixa com o modo Focus ativo no Mobile
        if (interactionMode === 'focus' && newlySelected.length > 0) {
            setTimeout(() => fitView({ nodes: newlySelected, duration: 800, padding: 0.1 }), 50);
        }
    }

    lassoRef.current.start = null;
    setCustomLasso(null);
  };
  // =========================================================================

  const [showEdgeMenu, setShowEdgeMenu] = useState(false);
  const [showLayoutMenu, setShowLayoutMenu] = useState(false); 
  const [globalType, setGlobalType] = useState('smoothstep');
  const [globalAnimated, setGlobalAnimated] = useState(true);
  const [globalStroke, setGlobalStroke] = useState(theme === 'light' ? '#0ea5e9' : '#10b981'); 

  const clipboard = useRef<{ nodes: any[]; edges: any[] }>({ nodes: [], edges: [] });
  const history = useRef<{ past: any[]; future: any[] }>({ past: [], future: [] });
  const connectingNodeId = useRef<string | null>(null);
  const connectingHandleId = useRef<string | null>(null);
  const lastSelectedNode = useRef<string | null>(null);
  
  const viewportHistory = useRef<any[]>([]);
  const lastRightClickTime = useRef<number>(0);

  const saveHistory = useCallback(() => {
    history.current.past.push({ nodes: getNodes(), edges: getEdges() });
    history.current.future = [];
    if (history.current.past.length > 50) history.current.past.shift();
  }, [getNodes, getEdges]);

  const saveViewport = useCallback(() => {
    viewportHistory.current.push(getViewport());
  }, [getViewport]);

  // === CIRURGIA 1: Carregamento do Editor de Notas (Offline) + Tradutor ===
  useEffect(() => {
    async function loadNote() {
      setIsLoading(true);

      const parseContent = (c: any) => {
        if (!c) return null;
        let parsed = c;
        try {
          if (typeof parsed === 'string') parsed = JSON.parse(parsed);
          if (typeof parsed === 'string') parsed = JSON.parse(parsed);
        } catch(e) {}
        return parsed;
      };

      try {
          const data = await database.get('questions').find(fileId);
          const content = parseContent((data as any).content);

          setNoteTitle((data as any).name || content?.title || 'Quadro de Estudos');
        
        if (content?.nodes) {
          const restoredNodes = content.nodes.map((n: any) => ({ ...n, data: { ...n.data, onChange: handleNodeTextChange, saveViewport, theme } }));
          setNodes(restoredNodes);
          setEdges(content.edges || []);
        } else if (content?.rawText) {
          setNodes([{
            id: 'node_migrated', type: 'richTextNode', position: { x: 250, y: 150 },
            data: { text: content.rawText, bgColor: theme === 'light' ? 'bg-white' : 'bg-[#19222c]', borderColor: theme === 'light' ? 'border-[#e4e4e7]' : 'border-white/10', borderWidth: 'border-2', borderStyle: 'border-solid', shape: 'rounded', onChange: handleNodeTextChange, saveViewport, theme },
            style: { width: 500, height: 300 }
          }]);
        }
        
        // MÁGICA 4: Roteamento da Câmera Blindado
        applyCamera(250); // 400ms para garantir que as caixas da nota já foram desenhadas na tela!
        
      } catch (err) { console.error("Erro ao carregar nota de estudo offline:", err); } 
      finally { setIsLoading(false); }
    }
    loadNote();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fileId, theme]);

  // === CORREÇÃO MOBILE: GATILHO INTELIGENTE DE ROTAÇÃO (ORIENTATION LOCK) ===
      // Só dispara o enquadramento quando o celular confirmar que está deitado e o bloqueio sumir
      useEffect(() => {
        const mediaQuery = window.matchMedia("(orientation: landscape)");

        const handleOrientationChange = (e: MediaQueryListEvent | MediaQueryList) => {
          if (e.matches) {
            // A tela oficializou o modo paisagem e o OrientationLock abriu as portas!
            applyCamera(300); // Se ele herdou a câmera, ele mantém! Se não, ele dá o auto-zoom.
          }
        };

        // Verifica a posição atual logo que o componente monta
        handleOrientationChange(mediaQuery);

        // Fica vigiando a mudança exata de orientação
        mediaQuery.addEventListener('change', handleOrientationChange);

        return () => {
          mediaQuery.removeEventListener('change', handleOrientationChange);
        };
      }, [fitView]);

  useEffect(() => {
    const closeMenu = () => setShowLayoutMenu(false);
    if (showLayoutMenu) document.addEventListener('click', closeMenu);
    return () => document.removeEventListener('click', closeMenu);
  }, [showLayoutMenu]);

  useEffect(() => {
    const closeMenu = () => setShowEdgeMenu(false);
    if (showEdgeMenu) document.addEventListener('click', closeMenu);
    return () => document.removeEventListener('click', closeMenu);
  }, [showEdgeMenu]);

  // =========================================================================
  // MÁGICA 3: INTERCEPTA O GESTO DE VOLTAR DO ANDROID COM ARMADILHA DE HISTÓRICO
  // =========================================================================
  useEffect(() => {
    
    // A ARMADILHA DE HISTÓRICO (O segredo para não fechar a tela de trás!)
    window.history.pushState(null, '', window.location.href);

    const handlePopState = () => {
      // Quando o botão nativo do celular é pressionado: salva e fecha só o Editor!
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
           window.removeEventListener('popstate', handlePopState);
           window.history.back(); // Consome a armadilha do Editor
           saveActionRef.current().then(() => {
             setTimeout(handleSafeClose, 10);
           });
        });
      } catch (err) { }
    };
    setupNativeBack();

    return () => {
      window.removeEventListener('popstate', handlePopState);
      if (nativeListener) nativeListener.remove();
      document.body.classList.remove('global-modal-open');
    };
  }, [handleSafeClose]);

  const handleNodeTextChange = useCallback((id: string, newHTML: string) => {
    setNodes((nds) => nds.map((n) => (n.id === id ? { ...n, data: { ...n.data, text: newHTML } } : n)));
  }, []);

  const onNodesChange = useCallback((changes: any) => setNodes((nds) => applyNodeChanges(changes, nds)), []);
  const onEdgesChange = useCallback((changes: any) => setEdges((eds) => applyEdgeChanges(changes, eds)), []);

  const getBestHandles = useCallback((sourceNode: any, targetNode: any) => {
    const sW = (sourceNode.style?.width as number) || 200;
    const sH = (sourceNode.style?.height as number) || 100;
    const tW = (targetNode.style?.width as number) || 200;
    const tH = (targetNode.style?.height as number) || 100;

    const sCx = sourceNode.position.x + sW / 2;
    const sCy = sourceNode.position.y + sH / 2;
    const tCx = targetNode.position.x + tW / 2;
    const tCy = targetNode.position.y + tH / 2;

    const dx = tCx - sCx;
    const dy = tCy - sCy;

    if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? { s: 's-right', t: 't-left' } : { s: 's-left', t: 't-right' };
    return dy > 0 ? { s: 's-bottom', t: 't-top' } : { s: 's-top', t: 't-bottom' };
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
    saveHistory();
    setEdges((eds) => addEdge({ ...params, type: globalType, animated: globalAnimated, style: { stroke: globalStroke, strokeWidth: 2 } }, eds));
  }, [globalType, globalAnimated, globalStroke, saveHistory]);

  const onConnectStart = useCallback((_: any, { nodeId, handleId }: any) => {
    connectingNodeId.current = nodeId;
    connectingHandleId.current = handleId;
  }, []);

  const onConnectEnd = useCallback((event: any) => {
    if (!connectingNodeId.current) return;
    const targetIsPane = event.target.classList.contains('react-flow__pane');

    if (targetIsPane) {
      saveHistory();
      const position = screenToFlowPosition({ x: event.clientX, y: event.clientY });
      const newNodeId = `node_${Date.now()}`;
      const sourceId = connectingNodeId.current;
      const sourceHandle = connectingHandleId.current || 's-bottom';
      
      const parentNode = nodes.find(n => n.id === sourceId);
      
      const newNode = {
        id: newNodeId, type: 'richTextNode', position,
        data: { 
          text: '<h3>Nova Nota</h3>', 
          bgColor: parentNode?.data?.bgColor || (theme === 'light' ? 'bg-white' : 'bg-[#19222c]'), 
          borderColor: parentNode?.data?.borderColor || (theme === 'light' ? 'border-[#e4e4e7]' : 'border-white/10'), 
          borderWidth: parentNode?.data?.borderWidth || 'border-2', 
          borderStyle: parentNode?.data?.borderStyle || 'border-solid', 
          shape: parentNode?.data?.shape || 'rounded', 
          onChange: handleNodeTextChange,
          saveViewport,
          theme
        },
        style: { width: 300, height: 150 }
      };

      const cleanSource = sourceHandle.replace('s-', '').replace('t-', '');
      const handleMap: Record<string, string> = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' };
      const targetHandle = `t-${handleMap[cleanSource] || 'top'}`;

      setNodes((nds) => nds.concat(newNode));
      setEdges((eds) => eds.concat({
        id: `e-${sourceId}-${newNodeId}-${Date.now()}`,
        source: sourceId, sourceHandle, target: newNodeId, targetHandle,
        type: globalType, animated: globalAnimated, style: { stroke: globalStroke, strokeWidth: 2 }
      }));
    }
    connectingNodeId.current = null;
    connectingHandleId.current = null;
  }, [screenToFlowPosition, nodes, globalType, globalAnimated, globalStroke, saveHistory, handleNodeTextChange, saveViewport, theme]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.tagName === 'TEXTAREA' || target.tagName === 'INPUT') return;
      if (target.isContentEditable) return; 

      const cmdOrCtrl = e.metaKey || e.ctrlKey;

      if (cmdOrCtrl) {
        const currentNodes = getNodes();
        const currentEdges = getEdges();
        const selectedNodes = currentNodes.filter(n => n.selected);

        if (e.key.toLowerCase() === 'c' && selectedNodes.length > 0) {
          e.preventDefault(); clipboard.current = { nodes: selectedNodes, edges: [] };
        } else if (e.key.toLowerCase() === 'x' && selectedNodes.length > 0) {
          e.preventDefault(); clipboard.current = { nodes: selectedNodes, edges: [] };
          saveHistory(); setNodes(nds => nds.filter(n => !n.selected));
        } else if (e.key.toLowerCase() === 'v' && clipboard.current.nodes.length > 0) {
          e.preventDefault(); saveHistory();
          const newNodes = clipboard.current.nodes.map(n => ({
            ...n, id: `node_copy_${Date.now()}_${Math.random()}`,
            position: { x: n.position.x + 50, y: n.position.y + 50 }, selected: true,
            data: { ...n.data, onChange: handleNodeTextChange, saveViewport, theme }
          }));
          setNodes(nds => nds.map(n => ({...n, selected: false})).concat(newNodes));
        } else if (e.key.toLowerCase() === 'z') {
          e.preventDefault();
          if (history.current.past.length > 0) {
            const previous = history.current.past.pop();
            if (previous) { history.current.future.push({ nodes: currentNodes, edges: currentEdges }); setNodes(previous.nodes); setEdges(previous.edges); }
          }
        } else if (e.key.toLowerCase() === 'y') {
          e.preventDefault();
          if (history.current.future.length > 0) {
            const next = history.current.future.pop();
            if (next) { history.current.past.push({ nodes: currentNodes, edges: currentEdges }); setNodes(next.nodes); setEdges(next.edges); }
          }
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [getNodes, getEdges, setNodes, setEdges, saveHistory, handleNodeTextChange, saveViewport, theme]);

  const onNodeClick = useCallback((event: React.MouseEvent, node: any) => {
    if (event.shiftKey && lastSelectedNode.current) {
      const currentNodes = getNodes();
      const startIdx = currentNodes.findIndex(n => n.id === lastSelectedNode.current);
      const endIdx = currentNodes.findIndex(n => n.id === node.id);
      if (startIdx !== -1 && endIdx !== -1) {
        const min = Math.min(startIdx, endIdx);
        const max = Math.max(startIdx, endIdx);
        const rangeIds = currentNodes.slice(min, max + 1).map(n => n.id);
        setNodes(nds => nds.map(n => ({ ...n, selected: n.selected || rangeIds.includes(n.id) })));
      }
    }
    lastSelectedNode.current = node.id;
  }, [getNodes, setNodes]);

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
    e.preventDefault(); e.stopPropagation();
    saveViewport(); 
    const selectedNodes = getNodes().filter(n => n.selected);
    if (selectedNodes.length > 0) fitView({ nodes: selectedNodes, duration: 800, padding: 0.1 });
  }, [getNodes, fitView, saveViewport]);

  // === CIRURGIA 2: Salvar Nota de Estudo (Offline) com Stringify ===
  const handleSave = async () => {
    setIsSaving(true);
    try {
      const nodesToSave = nodes.map(n => ({ ...n, data: { ...n.data, onChange: undefined, saveViewport: undefined, theme: undefined } }));
      
      await database.write(async () => {
        const recordToUpdate = await database.get('questions').find(fileId);
        
        let currentContent: any = {};
        try { 
          currentContent = typeof (recordToUpdate as any).content === 'string' ? JSON.parse((recordToUpdate as any).content) : (recordToUpdate as any).content;
        } catch(e) {}
        
        await recordToUpdate.update((q: any) => {
          q.content = JSON.stringify({ ...currentContent, title: noteTitle, nodes: nodesToSave, edges, isCanvas: true });
          q.name = noteTitle;
        });
      });
    } catch (err) { console.error("Erro ao salvar nota de estudo localmente:", err); }
    
    setTimeout(() => setIsSaving(false), 1000); 
  };

  // Alimenta a referência para que o botão Voltar sempre tenha os dados 100% atualizados
  useEffect(() => {
    saveActionRef.current = handleSave;
  });

  const addBlock = (emoji?: string) => {
    saveHistory();
    const newNode = {
      id: `block_${Date.now()}`, type: 'richTextNode', position: { x: Math.random() * 200 + 200, y: Math.random() * 200 + 100 },
      data: { text: '<h2>Novo Tópico</h2>', emoji, bgColor: theme === 'light' ? 'bg-white' : 'bg-[#19222c]', borderColor: theme === 'light' ? 'border-[#e4e4e7]' : 'border-white/10', borderWidth: 'border-2', borderStyle: 'border-solid', shape: 'rounded', onChange: handleNodeTextChange, saveViewport, theme },
      style: { width: 350, height: 200 }
    };
    setNodes(nds => [...nds, newNode]);
  };

  const updateSelectedNodes = (updates: any) => {
    saveHistory();
    setNodes(nds => nds.map(n => n.selected ? { ...n, data: { ...n.data, ...updates } } : n));
  };

  const updateAllEdges = (updates: any) => {
    saveHistory();
    setEdges(eds => eds.map(e => ({ ...e, type: updates.type ?? e.type, animated: updates.animated ?? e.animated, style: { ...e.style, stroke: updates.color ?? e.style?.stroke } })));
    if (updates.type) setGlobalType(updates.type);
    if (updates.animated !== undefined) setGlobalAnimated(updates.animated);
    if (updates.color) setGlobalStroke(updates.color);
  };

  const selectedNodes = nodes.filter(n => n.selected);
  const hasSelection = selectedNodes.length > 0;
  
  // A MÁGICA: A barra de formatação só aparece se tiver seleção E o modo NÃO for 'focus'
  const showFormattingBar = hasSelection && interactionMode !== 'focus';

  if (isLoading) return <div className={`h-screen w-screen flex items-center justify-center transition-colors ${theme === 'light' ? 'bg-fundo text-sky-600' : 'bg-[#0f171e] text-[#00a8e1]'}`}><Loader2 className="animate-spin" size={40} /></div>;

  return (
    <div className={`flex flex-col h-[100dvh] w-screen font-sans overflow-hidden relative transition-colors ${theme === 'light' ? 'bg-fundo text-texto' : 'bg-[#0f171e] text-white'}`}>
      
      <OrientationLock />

      <style dangerouslySetInnerHTML={{__html: `
        .hide-scrollbar::-webkit-scrollbar { display: none; }
        .hide-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
        .ProseMirror h1 { font-size: 2em; font-weight: 900; line-height: 1.2; margin-bottom: 0.5em; } 
        .ProseMirror h2 { font-size: 1.5em; font-weight: bold; margin-bottom: 0.5em; }
        .ProseMirror h3 { font-size: 1.2em; font-weight: bold; margin-bottom: 0.5em; }
        .ProseMirror ul { list-style-type: disc !important; padding-left: 1.5rem !important; }
        .ProseMirror ol { list-style-type: decimal !important; padding-left: 1.5rem !important; }
        .ProseMirror blockquote { border-left: 4px solid var(--node-theme-color, #10b981); padding-left: 1rem; color: ${theme === 'light' ? '#52525b' : '#8197a4'}; font-style: italic; background: var(--node-theme-bg, rgba(16,185,129,0.05)); border-radius: 4px;}
        .ProseMirror pre { background: ${theme === 'light' ? '#f4f4f5' : '#0f171e'}; color: ${theme === 'light' ? '#27272a' : '#e2e8f0'}; font-family: monospace; padding: 0.75rem 1rem; border-radius: 0.5rem; border: 1px solid ${theme === 'light' ? 'rgba(0,0,0,0.1)' : 'rgba(255,255,255,0.1)'}; }
        
        /* Remoção de espaços fantasmas */
        .ProseMirror p { margin-top: 0.5em !important; margin-bottom: 0.5em !important; }
        .ProseMirror hr { margin: 0.5rem 0 !important; }
        
        .ProseMirror table { border-collapse: collapse; table-layout: fixed; width: 100%; margin: 1rem 0; overflow: hidden; border-radius: 8px; }
        .ProseMirror td, .ProseMirror th { min-width: 1em; border: 1px solid ${theme === 'light' ? 'rgba(0,0,0,0.1)' : 'rgba(255, 255, 255, 0.1)'}; padding: 8px 12px; vertical-align: top; box-sizing: border-box; position: relative; }
        .ProseMirror th { font-weight: bold; text-align: left; background-color: ${theme === 'light' ? 'rgba(0,0,0,0.05)' : 'rgba(255, 255, 255, 0.05)'}; }
        .ProseMirror .selectedCell:after { z-index: 2; position: absolute; content: ""; left: 0; right: 0; top: 0; bottom: 0; background: rgba(16, 185, 129, 0.15); pointer-events: none; }
        .ProseMirror .column-resize-handle { position: absolute; right: -2px; top: 0; bottom: -2px; width: 4px; background-color: ${theme === 'light' ? '#0ea5e9' : '#00a8e1'}; pointer-events: none; }
        
        /* BLINDAGEM DE IMAGENS E MATEMÁTICA (ANTI-QUEBRA DE TELA) */
        .ProseMirror img {
          max-width: 100%;
          height: auto;
          border-radius: 8px;
          margin: 0.50rem auto !important;
          display: block;
          border: 1px solid var(--color-borda);
          box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1);
        }
        .math-display {
          overflow-x: auto;
          overflow-y: hidden;
          padding-block: 0.5rem;
          max-width: 100%;
        }

        .react-flow__controls { box-shadow: 0 10px 30px rgba(0,0,0,0.1); border-radius: 8px; overflow: hidden; border: 1px solid ${theme === 'light' ? 'rgba(0,0,0,0.1)' : 'rgba(255,255,255,0.1)'}; }
        .react-flow__controls-button { background-color: ${theme === 'light' ? '#ffffff' : '#19222c'} !important; border-bottom: 1px solid ${theme === 'light' ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.05)'} !important; fill: ${theme === 'light' ? '#52525b' : '#8197a4'} !important; transition: all 0.2s ease; }
        .react-flow__controls-button:hover { background-color: ${theme === 'light' ? '#f4f4f5' : 'rgba(255,255,255,0.1)'} !important; fill: ${theme === 'light' ? '#0ea5e9' : '#ffffff'} !important; }

        /* === BLINDAGEM MOBILE E MODO FOCO === */
        .react-flow { touch-action: none !important; -webkit-touch-callout: none !important; }
        
        ${(interactionMode === 'select' || interactionMode === 'focus') ? `
          .react-flow__pane { cursor: crosshair !important; }
          .react-flow__node { pointer-events: none !important; }
          .ProseMirror { user-select: none !important; touch-action: none !important; }
        ` : `
          .react-flow__pane { cursor: grab !important; }
          .react-flow__pane:active { cursor: grabbing !important; }
        `}
      `}} />

      {/* HEADER DINÂMICO PREMIUM (TITULO SOME NA SELEÇÃO + BARRA COMPLETA NO CARROSSEL) */}
      <header className={`p-2 lg:p-3 px-3 lg:px-4 z-[100] shadow-md shrink-0 transition-colors flex items-center justify-between gap-3 lg:gap-4 ${theme === 'light' ? 'bg-white border-b border-borda' : 'bg-[#19222c] border-b border-white/5'}`}>
        
        <div className="flex shrink-0">
          <button 
            onClick={handleHeaderBack} 
            className="flex items-center gap-1.5 lg:gap-2 text-opaco hover:text-texto font-bold transition-colors cursor-pointer"
          >
            <ArrowLeft size={18} className="lg:w-5 lg:h-5" /> 
            <span className="hidden lg:inline">Voltar</span>
          </button>
        </div>

        {/* O TÍTULO SUMIRÁ COMPLETAMENTE SE A BARRA DE FORMATAÇÃO DEVER APARECER */}
        {!showFormattingBar && (
          <div className="flex items-center transition-all duration-300 flex-1 justify-center min-w-0">
            <input type="text" value={noteTitle} onChange={(e) => setNoteTitle(e.target.value)} className={`bg-transparent font-black text-base lg:text-xl focus:outline-none w-full text-center transition-colors ${theme === 'light' ? 'text-texto' : 'text-white'}`} />
          </div>
        )}

        {/* ERRO CORRIGIDO AQUI: Agora usamos showFormattingBar ao invés de hasSelection! */}
        {showFormattingBar ? (
          /* MODO DE SELEÇÃO ATIVA: Container pai bloqueia o tamanho, filho faz o scroll limpo a partir da esquerda */
          <div className="flex-1 min-w-0 overflow-hidden ml-2 animate-in fade-in duration-200">
            <div className="flex items-center justify-start gap-2 w-full overflow-x-auto hide-scrollbar flex-nowrap pr-6 pb-1">
              
              {/* 1. Etiqueta de Blocos */}
              <div className="flex items-center shrink-0">
                <span className={`text-[10px] font-black uppercase tracking-wider px-2 py-1.5 rounded-lg border transition-colors ${theme === 'light' ? 'bg-sky-50 text-sky-700 border-sky-200' : 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20'}`}>
                  {selectedNodes.length} Blocos
                </span>
              </div>

              {/* 2. Formatos */}
              <div className={`flex rounded-lg p-0.5 lg:p-1 border shadow-inner transition-colors shrink-0 ${theme === 'light' ? 'bg-fundo border-borda' : 'bg-[#0f171e] border-white/5'}`}>
                <button onClick={() => updateSelectedNodes({ shape: 'rounded' })} className={`p-1.5 rounded flex justify-center transition-colors ${theme === 'light' ? 'hover:bg-white text-opaco hover:text-texto shadow-sm' : 'hover:bg-white/10 text-[#8197a4] hover:text-white'}`} title="Cantos Arredondados"><Square size={16} className="rounded-lg w-4 h-4 lg:w-4 lg:h-4"/></button>
                <button onClick={() => updateSelectedNodes({ shape: 'sharp' })} className={`p-1.5 rounded flex justify-center transition-colors ${theme === 'light' ? 'hover:bg-white text-opaco hover:text-texto shadow-sm' : 'hover:bg-white/10 text-[#8197a4] hover:text-white'}`} title="Cantos Retos"><Square size={16} className="w-4 h-4 lg:w-4 lg:h-4" /></button>
                <button onClick={() => updateSelectedNodes({ shape: 'circle' })} className={`flex p-1.5 rounded justify-center transition-colors ${theme === 'light' ? 'hover:bg-white text-opaco hover:text-texto shadow-sm' : 'hover:bg-white/10 text-[#8197a4] hover:text-white'}`} title="Circular"><Circle size={16} className="w-4 h-4 lg:w-4 lg:h-4" /></button>
              </div>

              {/* 3. Espessura da Borda */}
              <div className={`flex rounded-lg p-1 border items-center gap-1 shadow-inner shrink-0 transition-colors ${theme === 'light' ? 'bg-fundo border-borda' : 'bg-[#0f171e] border-white/5'}`}>
                 <button onClick={() => updateSelectedNodes({ borderWidth: 'border-2' })} className={`px-2 py-0.5 text-[11px] rounded transition-colors ${theme === 'light' ? 'text-opaco hover:text-texto hover:bg-white shadow-sm' : 'text-[#8197a4] hover:text-white hover:bg-white/10'}`}>Fina</button>
                 <button onClick={() => updateSelectedNodes({ borderWidth: 'border-4' })} className={`px-2 py-0.5 text-[11px] rounded font-bold transition-colors ${theme === 'light' ? 'text-opaco hover:text-texto hover:bg-white shadow-sm' : 'text-[#8197a4] hover:text-white hover:bg-white/10'}`}>Média</button>
                 <button onClick={() => updateSelectedNodes({ borderWidth: 'border-8' })} className={`px-2 py-0.5 text-[11px] rounded font-black transition-colors ${theme === 'light' ? 'text-opaco hover:text-texto hover:bg-white shadow-sm' : 'text-[#8197a4] hover:text-white hover:bg-white/10'}`}>Grossa</button>
                 <div className={`w-px h-4 mx-0.5 ${theme === 'light' ? 'bg-borda' : 'bg-white/10'}`}></div>
                 <button onClick={() => updateSelectedNodes({ borderStyle: 'border-solid' })} className={`px-2 py-0.5 text-[11px] rounded transition-colors ${theme === 'light' ? 'text-opaco hover:text-texto hover:bg-white shadow-sm' : 'text-[#8197a4] hover:text-white hover:bg-white/10'}`}>Sólida</button>
                 <button onClick={() => updateSelectedNodes({ borderStyle: 'border-dashed' })} className={`px-2 py-0.5 text-[11px] rounded border-b border-dashed transition-colors ${theme === 'light' ? 'text-opaco hover:text-texto hover:bg-white shadow-sm border-opaco' : 'text-[#8197a4] hover:text-white hover:bg-white/10 border-[#8197a4]'}`}>Tracejada</button>
              </div>

              {/* 4. Cores e Fundos */}
              <div className={`flex rounded-lg p-0.5 lg:p-1 border items-center gap-1 lg:gap-2 shadow-inner px-1 lg:px-2 shrink-0 transition-colors ${theme === 'light' ? 'bg-fundo border-borda' : 'bg-[#0f171e] border-white/5'}`}>
                <div className="flex gap-0.5 lg:gap-1 items-center">
                  <span className="hidden lg:inline text-[9px] uppercase font-bold text-opaco pr-1">Fundo</span>
                  {THEME_COLORS.map(c => ( 
                    <button key={`m-bg-${c.hex}`} onClick={() => updateSelectedNodes({ bgColor: theme === 'light' ? c.bgLight : c.bgDark })} className={`w-4 h-4 rounded-md border hover:scale-125 transition-transform shrink-0 ${theme === 'light' ? 'border-borda-forte' : 'border-white/20'}`} style={{ backgroundColor: theme === 'light' ? c.hexLight : c.hex }} title="Mudar Fundo"></button>
                  ))}
                </div>
                <div className={`w-px h-5 mx-1 ${theme === 'light' ? 'bg-borda' : 'bg-white/10'}`}></div>
                <div className="flex gap-1 items-center">
                  <span className="text-[9px] uppercase font-bold text-opaco pr-1 hidden lg:inline">Borda</span>
                  {THEME_COLORS.map(c => (
                    <button key={`m-bd-${c.hex}`} onClick={() => updateSelectedNodes({ borderColor: theme === 'light' ? c.borderLight : c.borderDark })} className={`w-4 h-4 rounded-full border-2 hover:scale-125 transition-transform shrink-0 ${theme === 'light' ? 'bg-white' : 'bg-[#0f171e]'}`} style={{ borderColor: theme === 'light' ? c.hexLight : c.hex }} title="Mudar Borda"></button>
                  ))}
                  <button onClick={() => updateSelectedNodes({ borderColor: 'border-transparent' })} className={`w-4 h-4 rounded-full border text-[9px] flex justify-center items-center shrink-0 ${theme === 'light' ? 'border-borda bg-hover text-texto' : 'border-white/20 bg-white/10 text-white'}`} title="Remover Borda">X</button>
                </div>
              </div>


              <div className={`w-[1px] h-6 mx-1 shrink-0 transition-colors ${theme === 'light' ? 'bg-borda' : 'bg-white/5'}`}></div>

              {/* 5. Lixeira (Apagar Nó Inteiro) */}
              <button onClick={() => { saveHistory(); setNodes(nds => nds.filter(n => !n.selected)); }} className={`p-1.5 lg:p-2 rounded-lg transition-colors shadow-sm shrink-0 ${theme === 'light' ? 'bg-red-50 text-red-600 hover:bg-red-100 hover:text-red-700' : 'text-red-400 hover:text-white hover:bg-red-500 bg-red-500/10'}`} title="Excluir Bloco de Nota">
                <Trash2 size={16} className="w-4 h-4 lg:w-4 lg:h-4"/>
              </button>
              
            </div>
          </div>
        ) : (
          /* MODO NORMAL/FOCO: Ferramentas de Navegação + Modais Mobile/Desktop */
          <div className="flex gap-1.5 lg:gap-3 items-center shrink-0 animate-in fade-in duration-200">
            
            {/* 1. Mãozinha, Seleção e Foco */}
            <div className={`flex border rounded-lg p-0.5 shadow-inner transition-colors ${theme === 'light' ? 'bg-fundo border-borda' : 'bg-[#0f171e] border-white/10'}`}>
              <button onClick={() => setInteractionMode('pan')} className={`p-1.5 rounded-md transition-colors ${interactionMode === 'pan' ? 'bg-emerald-500 text-white shadow-md' : (theme === 'light' ? 'text-opaco hover:text-texto hover:bg-white shadow-sm' : 'text-[#8197a4] hover:text-white hover:bg-white/5')}`} title="Mover Tela"><Hand size={16} className="w-4 h-4 lg:w-4 lg:h-4" /></button>
              <button onClick={() => setInteractionMode('select')} className={`p-1.5 rounded-md transition-colors ${interactionMode === 'select' ? 'bg-emerald-500 text-white shadow-md' : (theme === 'light' ? 'text-opaco hover:text-texto hover:bg-white shadow-sm' : 'text-[#8197a4] hover:text-white hover:bg-white/5')}`} title="Selecionar Itens"><MousePointer2 size={16} className="w-4 h-4 lg:w-4 lg:h-4" /></button>
              <button onClick={() => setInteractionMode('focus')} className={`p-1.5 rounded-md transition-colors ${interactionMode === 'focus' ? 'bg-emerald-500 text-white shadow-md' : (theme === 'light' ? 'text-opaco hover:text-texto hover:bg-white' : 'text-[#8197a4] hover:text-white hover:bg-white/5')}`} title="Selecionar com Auto-Zoom"><Focus size={16} className="w-4 h-4 lg:w-4 lg:h-4" /></button>
            </div>

            {/* 2. MODAIS MOBILE (Organizar e Setas) - VISÍVEIS APENAS EM TELAS MENORES (lg:hidden) */}
            <div className={`flex lg:hidden border rounded-lg p-0.5 shadow-inner transition-colors ${theme === 'light' ? 'bg-fundo border-borda' : 'bg-[#0f171e] border-white/10'}`}>
              <div className="relative">
                <button onClick={(e) => { e.stopPropagation(); setShowLayoutMenu(!showLayoutMenu); setShowEdgeMenu(false); }} className={`p-1.5 rounded-md transition-colors ${showLayoutMenu ? 'bg-emerald-500 text-white shadow-md' : (theme === 'light' ? 'text-opaco hover:text-texto hover:bg-white' : 'text-[#8197a4] hover:text-white hover:bg-white/5')}`} title="Organizar">
                  <LayoutTemplate size={16} className="w-4 h-4"/>
                </button>
                {showLayoutMenu && (
                  <>
                    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[9998]" onClick={(e) => { e.stopPropagation(); setShowLayoutMenu(false); }} />
                    <div className={`fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[85vw] max-w-[300px] border rounded-3xl z-[9999] p-4 flex flex-col gap-1 transition-colors shadow-2xl ${theme === 'light' ? 'bg-white border-borda' : 'bg-[#19222c] border-white/10'}`} onClick={e => e.stopPropagation()}>
                      <div className="flex justify-between items-center mb-4 px-2">
                         <span className="text-xs uppercase font-bold text-opaco tracking-widest">Organizar por</span>
                         <button onClick={() => setShowLayoutMenu(false)} className="text-opaco hover:text-texto"><X size={18}/></button>
                      </div>
                      <button onClick={() => { applyMindMapLayout(getNodes, getEdges, setNodes, setEdges, fitView, 'radial'); setShowLayoutMenu(false); }} className={`w-full text-left px-4 py-3 text-sm font-bold rounded-xl transition-colors ${theme === 'light' ? 'text-opaco hover:text-emerald-700 hover:bg-emerald-50' : 'text-[#8197a4] hover:text-white hover:bg-emerald-500'}`}>Radial (Ao Redor)</button>
                      <button onClick={() => { applyMindMapLayout(getNodes, getEdges, setNodes, setEdges, fitView, 'horizontal'); setShowLayoutMenu(false); }} className={`w-full text-left px-4 py-3 text-sm font-bold rounded-xl transition-colors ${theme === 'light' ? 'text-opaco hover:text-emerald-700 hover:bg-emerald-50' : 'text-[#8197a4] hover:text-white hover:bg-emerald-500'}`}>Horizontal (Árvore)</button>
                      <button onClick={() => { applyMindMapLayout(getNodes, getEdges, setNodes, setEdges, fitView, 'vertical'); setShowLayoutMenu(false); }} className={`w-full text-left px-4 py-3 text-sm font-bold rounded-xl transition-colors ${theme === 'light' ? 'text-opaco hover:text-emerald-700 hover:bg-emerald-50' : 'text-[#8197a4] hover:text-white hover:bg-emerald-500'}`}>Vertical (Topo-Baixo)</button>
                    </div>
                  </>
                )}
              </div>
              <div className="relative">
                <button onClick={(e) => { e.stopPropagation(); setShowEdgeMenu(!showEdgeMenu); setShowLayoutMenu(false); }} className={`p-1.5 rounded-md transition-colors ${showEdgeMenu ? 'bg-emerald-500 text-white shadow-md' : (theme === 'light' ? 'text-opaco hover:text-texto hover:bg-white' : 'text-[#8197a4] hover:text-white hover:bg-white/5')}`} title="Configurar Setas">
                  <GitCommit size={16} className="w-4 h-4"/>
                </button>
                {showEdgeMenu && (
                  <>
                    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[9998]" onClick={(e) => { e.stopPropagation(); setShowEdgeMenu(false); }} />
                    <div className={`fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[85vw] max-w-[320px] border rounded-3xl z-[9999] p-5 flex flex-col gap-5 transition-colors shadow-2xl ${theme === 'light' ? 'bg-white border-borda' : 'bg-[#19222c] border-white/10'}`} onClick={e => e.stopPropagation()}>
                      <div className="flex justify-between items-center mb-1">
                         <span className="text-xs uppercase font-bold text-opaco tracking-widest">Configurar Setas</span>
                         <button onClick={() => setShowEdgeMenu(false)} className="text-opaco hover:text-texto"><X size={18}/></button>
                      </div>
                      <div>
                        <label className={`text-[10px] font-bold uppercase tracking-wider mb-2 block transition-colors ${theme === 'light' ? 'text-opaco' : 'text-[#8197a4]'}`}>Formato</label>
                        <div className="flex gap-2">
                          <button onClick={() => updateAllEdges({ type: 'smoothstep' })} className={`flex-1 py-3 text-xs font-bold rounded-xl transition-colors ${globalType === 'smoothstep' ? 'bg-emerald-500 text-white shadow-md' : (theme === 'light' ? 'bg-fundo text-opaco hover:text-texto hover:bg-hover' : 'bg-white/5 text-[#8197a4] hover:text-white hover:bg-white/10')}`}>Retas</button>
                          <button onClick={() => updateAllEdges({ type: 'default' })} className={`flex-1 py-3 text-xs font-bold rounded-xl transition-colors ${globalType === 'default' ? 'bg-emerald-500 text-white shadow-md' : (theme === 'light' ? 'bg-fundo text-opaco hover:text-texto hover:bg-hover' : 'bg-white/5 text-[#8197a4] hover:text-white hover:bg-white/10')}`}>Curvas</button>
                        </div>
                      </div>
                      <div>
                        <label className={`text-[10px] font-bold uppercase tracking-wider mb-2 block transition-colors ${theme === 'light' ? 'text-opaco' : 'text-[#8197a4]'}`}>Movimento</label>
                        <div className="flex gap-2">
                          <button onClick={() => updateAllEdges({ animated: true })} className={`flex-1 py-3 text-xs font-bold rounded-xl transition-colors ${globalAnimated ? 'bg-emerald-500 text-white shadow-md' : (theme === 'light' ? 'bg-fundo text-opaco hover:text-texto hover:bg-hover' : 'bg-white/5 text-[#8197a4] hover:text-white hover:bg-white/10')}`}>Animada</button>
                          <button onClick={() => updateAllEdges({ animated: false })} className={`flex-1 py-3 text-xs font-bold rounded-xl transition-colors ${!globalAnimated ? (theme === 'light' ? 'bg-fundo text-texto border border-borda shadow-inner' : 'bg-white/10 text-white shadow-inner') : (theme === 'light' ? 'bg-fundo text-opaco hover:text-texto hover:bg-hover' : 'bg-white/5 text-[#8197a4] hover:text-white hover:bg-white/10')}`}>Estática</button>
                        </div>
                      </div>
                      <div>
                         <label className={`text-[10px] font-bold uppercase tracking-wider mb-2 block transition-colors ${theme === 'light' ? 'text-opaco' : 'text-[#8197a4]'}`}>Cores</label>
                         <div className="grid grid-cols-5 gap-2">
                           {THEME_COLORS.map((c: any) => (
                             <button key={`edge-${c.hex}`} onClick={() => updateAllEdges({ color: theme === 'light' ? c.hexLight : c.hex })} className={`w-8 h-8 rounded-full border-2 hover:scale-125 transition-transform ${globalStroke === (theme === 'light' ? c.hexLight : c.hex) ? (theme === 'light' ? 'border-emerald-600 shadow-sm scale-110' : 'border-white') : 'border-transparent'}`} style={{ backgroundColor: theme === 'light' ? c.hexLight : c.hex }}></button>
                           ))}
                         </div>
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* 3. PAINEL DE ZOOM E CADEADO (DESKTOP + MOBILE) */}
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

            <div className={`hidden lg:block w-px h-6 mx-0.5 transition-colors ${theme === 'light' ? 'bg-borda' : 'bg-white/10'}`}></div>

            {/* 4. MODAIS DESKTOP (Organizar e Setas) - VISÍVEIS APENAS NO PC (hidden lg:block) */}
            <div className="hidden lg:block relative shrink-0">
              <button onClick={(e) => { e.stopPropagation(); setShowLayoutMenu(!showLayoutMenu); setShowEdgeMenu(false); }} className={`px-4 py-2 rounded-lg text-sm font-bold flex items-center gap-2 transition-colors border shadow-sm ${showLayoutMenu ? 'bg-emerald-500/20 text-emerald-500 border-emerald-500/30' : (theme === 'light' ? 'bg-white text-opaco hover:text-texto border-borda hover:border-emerald-300' : 'bg-[#0f171e] text-[#8197a4] hover:text-white border-white/10 hover:border-emerald-500/50')}`}>
                <LayoutTemplate size={16} className="w-4 h-4"/> <span>Organizar</span>
              </button>
              {showLayoutMenu && (
                <div className={`absolute top-[120%] right-0 w-52 border rounded-xl z-[200] p-2 flex flex-col gap-1 transition-colors shadow-lg ${theme === 'light' ? 'bg-white border-borda' : 'bg-[#19222c] border-white/10'}`} onClick={e => e.stopPropagation()}>
                  <button onClick={() => { applyMindMapLayout(getNodes, getEdges, setNodes, setEdges, fitView, 'radial'); setShowLayoutMenu(false); }} className={`w-full text-left px-4 py-2.5 text-sm font-bold rounded-lg transition-colors ${theme === 'light' ? 'text-opaco hover:text-emerald-700 hover:bg-emerald-50' : 'text-[#8197a4] hover:text-white hover:bg-emerald-500'}`}>Radial (Ao Redor)</button>
                  <button onClick={() => { applyMindMapLayout(getNodes, getEdges, setNodes, setEdges, fitView, 'horizontal'); setShowLayoutMenu(false); }} className={`w-full text-left px-4 py-2.5 text-sm font-bold rounded-lg transition-colors ${theme === 'light' ? 'text-opaco hover:text-emerald-700 hover:bg-emerald-50' : 'text-[#8197a4] hover:text-white hover:bg-emerald-500'}`}>Horizontal (Árvore)</button>
                  <button onClick={() => { applyMindMapLayout(getNodes, getEdges, setNodes, setEdges, fitView, 'vertical'); setShowLayoutMenu(false); }} className={`w-full text-left px-4 py-2.5 text-sm font-bold rounded-lg transition-colors ${theme === 'light' ? 'text-opaco hover:text-emerald-700 hover:bg-emerald-50' : 'text-[#8197a4] hover:text-white hover:bg-emerald-500'}`}>Vertical (Topo-Baixo)</button>
                </div>
              )}
            </div>

            <div className="hidden lg:block relative shrink-0">
              <button onClick={(e) => { e.stopPropagation(); setShowEdgeMenu(!showEdgeMenu); setShowLayoutMenu(false); }} className={`px-4 py-2 rounded-lg text-sm font-bold flex items-center gap-2 transition-colors border shadow-sm ${showEdgeMenu ? 'bg-emerald-500/20 text-emerald-500 border-emerald-500/30' : (theme === 'light' ? 'bg-white text-opaco hover:text-texto border-borda hover:border-emerald-300' : 'bg-[#0f171e] text-[#8197a4] hover:text-white border-white/10 hover:border-emerald-500/50')}`}>
                <GitCommit size={16} className="w-4 h-4"/> <span>Setas</span>
              </button>
              {showEdgeMenu && (
                <div className={`absolute top-[120%] right-0 w-56 border rounded-xl z-[200] p-4 flex flex-col gap-4 transition-colors shadow-lg ${theme === 'light' ? 'bg-white border-borda' : 'bg-[#19222c] border-white/10'}`} onClick={e => e.stopPropagation()}>
                  <div>
                    <label className={`text-[10px] font-bold uppercase tracking-wider mb-2 block transition-colors ${theme === 'light' ? 'text-opaco' : 'text-[#8197a4]'}`}>Formato</label>
                    <div className="flex gap-2">
                      <button onClick={() => updateAllEdges({ type: 'smoothstep' })} className={`flex-1 py-2 text-xs font-bold rounded-lg transition-colors ${globalType === 'smoothstep' ? 'bg-emerald-500 text-white shadow-md' : (theme === 'light' ? 'bg-fundo text-opaco hover:text-texto hover:bg-hover' : 'bg-white/5 text-[#8197a4] hover:text-white hover:bg-white/10')}`}>Retas</button>
                      <button onClick={() => updateAllEdges({ type: 'default' })} className={`flex-1 py-2 text-xs font-bold rounded-lg transition-colors ${globalType === 'default' ? 'bg-emerald-500 text-white shadow-md' : (theme === 'light' ? 'bg-fundo text-opaco hover:text-texto hover:bg-hover' : 'bg-white/5 text-[#8197a4] hover:text-white hover:bg-white/10')}`}>Curvas</button>
                    </div>
                  </div>
                  <div>
                    <label className={`text-[10px] font-bold uppercase tracking-wider mb-2 block transition-colors ${theme === 'light' ? 'text-opaco' : 'text-[#8197a4]'}`}>Movimento</label>
                    <div className="flex gap-2">
                      <button onClick={() => updateAllEdges({ animated: true })} className={`flex-1 py-2 text-xs font-bold rounded-lg transition-colors ${globalAnimated ? 'bg-emerald-500 text-white shadow-md' : (theme === 'light' ? 'bg-fundo text-opaco hover:text-texto hover:bg-hover' : 'bg-white/5 text-[#8197a4] hover:text-white hover:bg-white/10')}`}>Animada</button>
                      <button onClick={() => updateAllEdges({ animated: false })} className={`flex-1 py-2 text-xs font-bold rounded-lg transition-colors ${!globalAnimated ? (theme === 'light' ? 'bg-fundo text-texto border border-borda shadow-inner' : 'bg-white/10 text-white shadow-inner') : (theme === 'light' ? 'bg-fundo text-opaco hover:text-texto hover:bg-hover' : 'bg-white/5 text-[#8197a4] hover:text-white hover:bg-white/10')}`}>Estática</button>
                    </div>
                  </div>
                  <div>
                     <label className={`text-[10px] font-bold uppercase tracking-wider mb-2 block transition-colors ${theme === 'light' ? 'text-opaco' : 'text-[#8197a4]'}`}>Cores</label>
                     <div className="grid grid-cols-4 gap-2">
                       {THEME_COLORS.map((c: any) => (
                         <button key={`edge-${c.hex}`} onClick={() => updateAllEdges({ color: theme === 'light' ? c.hexLight : c.hex })} className={`w-6 h-6 rounded-full border-2 hover:scale-125 transition-transform ${globalStroke === (theme === 'light' ? c.hexLight : c.hex) ? (theme === 'light' ? 'border-emerald-600 shadow-sm scale-110' : 'border-white') : 'border-transparent'}`} style={{ backgroundColor: theme === 'light' ? c.hexLight : c.hex }}></button>
                       ))}
                     </div>
                  </div>
                </div>
              )}
            </div>

            <div className={`hidden lg:block w-px h-6 mx-0.5 transition-colors ${theme === 'light' ? 'bg-borda' : 'bg-white/10'}`}></div>

            {/* 5. BOTÃO SALVAR COM EFEITO DE FEEDBACK */}
            <button 
              onClick={handleSave} 
              disabled={isSaving}
              className={`px-4 py-1.5 lg:py-2 rounded-lg font-bold text-sm text-white shadow-md transition-all duration-300 flex items-center justify-center ${isSaving ? 'bg-emerald-600 scale-95' : 'bg-emerald-500 hover:bg-emerald-400 active:scale-95'}`}
            >
              {isSaving ? <Check size={16} className="w-4 h-4 lg:w-5 lg:h-5 animate-in zoom-in duration-300" /> : <Save size={16} className="w-4 h-4 lg:w-5 lg:h-5" />}
            </button>
            
          </div>
        )}
      </header>

      {/* O 'onPointerUp' AQUI faz a mágica de Foco acontecer tanto no Desktop (Mouse) quanto no Mobile (Dedo) */}
      <main 
        className={`flex-1 relative transition-colors touch-none select-none ${theme === 'light' ? 'bg-fundo' : 'bg-gradient-to-br from-[#0f171e] to-[#1a2634]'}`}
        onPointerUp={() => {
            if (interactionMode === 'focus') {
                // Dá 150ms para o ReactFlow registrar a seleção visual no celular e no PC antes de dar o zoom
                setTimeout(() => {
                    const selected = getNodes().filter((n: any) => n.selected);
                    if (selected.length > 0) fitView({ nodes: selected, duration: 800, padding: 0.1 });
                }, 150);
            }
        }}
      >
        <ReactFlow 
          nodes={nodes} edges={edges} onNodesChange={onNodesChange} onEdgesChange={onEdgesChange} 
          onConnect={onConnect} onConnectStart={onConnectStart} onConnectEnd={onConnectEnd} nodeTypes={nodeTypes} 
          panOnDrag={isLocked ? false : (interactionMode === 'pan')} 
          
          /* Libera o arraste nativo do PC para 'select' e 'focus' */
          selectionOnDrag={isLocked ? false : (interactionMode === 'select' || interactionMode === 'focus')} 
          
          selectionMode={SelectionMode.Partial} 
          nodesDraggable={!isLocked}      
          nodesConnectable={!isLocked}    
          elementsSelectable={!isLocked}  
          onPaneContextMenu={handlePaneContextMenu} 
          onSelectionContextMenu={onSelectionContextMenu}
          onNodeDrag={onNodeDrag}
          onNodeClick={onNodeClick}
          connectionMode={ConnectionMode.Loose}
          minZoom={0.1}
          maxZoom={3}
        >
          <Background color={theme === 'light' ? '#d4d4d8' : '#19222c'} gap={24} size={2} />
          
          <Panel 
            position="top-left"
            style={{
              transform: 'scale(1.1)',       
              transformOrigin: 'top left',    
              marginTop: '15px',              
              marginLeft: '5px',              
            }}
            className={`backdrop-blur-md border rounded-2xl shadow-xl flex flex-col items-center transition-all duration-300 z-[150] w-12 p-1.5 lg:!transform-none lg:!mt-4 lg:!ml-4 lg:!p-2 lg:!w-14 ${theme === 'light' ? 'bg-white/90 border-borda' : 'bg-[#19222c]/95 border-white/10'}`}
          >
            {/* Botão Principal: Novo Bloco de Texto */}
            <button onClick={() => { addBlock(); setShowBlockMenu(false); }} className={`mx-auto flex items-center justify-center rounded-xl transition-all shadow-sm shrink-0 cursor-pointer w-9 h-9 lg:w-10 lg:h-10 ${theme === 'light' ? 'bg-sky-50 text-sky-600 hover:bg-sky-600 hover:text-white' : 'bg-emerald-500/10 text-emerald-500 hover:bg-emerald-500 hover:text-white'}`} title="Novo Bloco de Texto">
               <PlusSquare size={20} className="w-5 h-5" />
            </button>

            {/* Setinha Inteligente para Expandir/Recolher */}
            <button 
              onClick={() => setShowBlockMenu(!showBlockMenu)} 
              className={`mt-1.5 lg:mt-2 w-full flex justify-center items-center transition-colors ${theme === 'light' ? 'text-opaco hover:text-texto' : 'text-[#8197a4] hover:text-white'}`}
              title={showBlockMenu ? "Recolher Emojis" : "Ver Emojis"}
            >
              <ChevronDown size={16} className={`transition-transform duration-300 ${showBlockMenu ? 'rotate-180' : 'rotate-0'}`} />
            </button>

            {/* Área Sanfona (Emojis Recolhíveis) */}
            <div className={`flex flex-col items-center overflow-hidden transition-all duration-300 ease-in-out ${showBlockMenu ? 'max-h-[300px] opacity-100 mt-1.5 lg:mt-2' : 'max-h-0 opacity-0 mt-0 pointer-events-none'}`}>
              <div className={`w-6 h-px mx-auto mb-1.5 lg:mb-2 ${theme === 'light' ? 'bg-borda' : 'bg-white/10'}`} />
              <div className="flex flex-col gap-1.5 lg:gap-2 items-center pb-1">
                 {['💡', '⚠️', '📌', '🧠', '✅'].map(emoji => (
                   <button key={emoji} onClick={() => { addBlock(emoji); setShowBlockMenu(false); }} className="w-9 h-9 lg:w-10 lg:h-10 border border-transparent rounded-xl text-base lg:text-lg hover:scale-110 transition-transform flex items-center justify-center cursor-pointer shadow-sm" title={`Inserir ${emoji}`}>{emoji}</button>
                 ))}
              </div>
            </div>
          </Panel>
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
                className={`absolute border-2 rounded pointer-events-none ${theme === 'light' ? 'bg-sky-500/20 border-sky-500/80' : 'bg-sky-500/20 border-sky-500/80'}`}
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
      </main>
    </div>
  );
}

export default function NoteEditor(props: any) {
  return <ReactFlowProvider><NoteCanvasContent {...props} /></ReactFlowProvider>;
}