'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import ReactFlow, { 
  Background, Controls, ReactFlowProvider, 
  applyNodeChanges, Panel, SelectionMode,
  useReactFlow, NodeResizer, Handle, Position
} from 'reactflow';
import '@reactflow/node-resizer/dist/style.css';
import 'reactflow/dist/style.css';
import { supabase } from '../lib/supabase';
import { Q } from '@nozbe/watermelondb';
import { database } from '../database';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import {
  ArrowLeft, ChevronLeft, ChevronRight, Inbox, Edit2, 
  Highlighter, Palette, Loader2, Hand, MousePointer2, 
  ZoomIn, ZoomOut, Maximize, BookOpen, Plus, Minus, GitCommit, Lock, Unlock, LayoutTemplate, Focus, AlertCircle, X, Bookmark, BookmarkPlus, FolderOpen, CheckCircle2
} from 'lucide-react';
import OrientationLock from './OrientationLock';

// TipTap Hooks
import { useEditor, EditorContent } from '@tiptap/react'; 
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

// Régua customizada adaptada para opacidade no modo claro/escuro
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

// Extensão de Imagem espelhada do Editor (Lê e desenha o alinhamento e tamanho)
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

    return ['img', { ...HTMLAttributes, style, class: 'editor-image shadow-sm border border-borda' }];
  },
});

// Paleta de Cores Global (Injetada com suporte ao Light Mode)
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

// ============================================================================
// MOTOR MATEMÁTICO DE LAYOUTS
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
// COMPONENTE: BLOCO DE ESTUDO (NÓ DE LEITURA E MARCAÇÃO)
// ============================================================================
const ViewerNode = ({ id, data, selected }: any) => {
  const { setNodes, setEdges, getNodes, getEdges, fitView } = useReactFlow();

  const isLight = data.theme === 'light';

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
      TextStyle, Color, Underline,
      TextAlign.configure({ types: ['heading', 'paragraph'] })
    ],
    content: data.text || '',
    editorProps: {
      attributes: { class: `prose max-w-none focus:outline-none w-full h-full p-4 cursor-text ${isLight ? '' : 'prose-invert text-white'}` },
      handleKeyDown: (view, event) => {
        const allowedKeys = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Shift', 'Control', 'Meta', 'Alt', 'Home', 'End', 'PageUp', 'PageDown', 'c', 'a'];
        if (event.ctrlKey || event.metaKey || allowedKeys.includes(event.key)) return false;
        return true; 
      }
    }
  });

  const edges = getEdges();
  const hasChildren = edges.some(e => e.source === id);
  const isCollapsed = data.isCollapsed || false;

  // MÁGICA DE SINCRONIZAÇÃO: Garante que o TipTap sempre leia o HTML atualizado do banco!
  useEffect(() => {
    if (editor && data.text && editor.getHTML() !== data.text) {
      editor.commands.setContent(data.text);
    }
  }, [data.text, editor]);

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

  // Lógica de Cores do Tema Premium
  let bgColorClass = data.bgColor || (isLight ? 'bg-white' : 'bg-[#19222c]');
  let borderColorClass = data.borderColor || (isLight ? 'border-[#e4e4e7]' : 'border-white/10');
  
  if (isLight) {
     const tC = THEME_COLORS.find(c => c.bgDark === data.bgColor);
     if (tC) bgColorClass = tC.bgLight;
     const bC = THEME_COLORS.find(c => c.borderDark === data.borderColor);
     if (bC) borderColorClass = bC.borderLight;
  }

  const glowHex = isLight ? (THEME_COLORS.find(c => c.bgLight === bgColorClass)?.hexLight || '#e4e4e7') : (THEME_COLORS.find(c => c.bgDark === bgColorClass)?.hex || '#8197a4');
  const glowClass = selected ? `scale-[1.02] z-50 border-opacity-100 ring-2 ${isLight ? 'ring-emerald-600/50 shadow-xl' : 'ring-white/20 shadow-[0_0_15px_rgba(255,255,255,0.15)]'}` : `z-0 border-opacity-70 hover:border-opacity-100 transition-shadow ${isLight ? 'shadow-sm hover:shadow-md' : 'shadow-2xl hover:shadow-xl'}`;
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
      <NodeResizer color={isLight ? '#10b981' : '#10b981'} isVisible={selected} minWidth={150} minHeight={80} handleStyle={{ width: 8, height: 8, borderRadius: 2 }} />
      
      <div className={`absolute top-0 left-0 right-0 h-6 flex items-center justify-center opacity-0 hover:opacity-100 transition-opacity cursor-grab rounded-t-3xl ${isLight ? 'bg-black/5' : 'bg-white/5'}`}>
        <div className={`w-12 h-1 rounded-full ${isLight ? 'bg-black/20' : 'bg-white/20'}`}></div>
      </div>

      {hasChildren && (
        <button onClick={handleToggleCollapse} className={`absolute -top-3 -right-3 w-6 h-6 rounded-full border-2 flex items-center justify-center z-50 hover:scale-110 transition-transform shadow-lg pointer-events-auto ${borderColorClass} ${isLight ? 'bg-white text-texto' : 'bg-[#19222c] text-white'}`}>
          {isCollapsed ? <Plus size={14} /> : <Minus size={14} />}
        </button>
      )}

      {['top', 'bottom', 'left', 'right'].map((pos) => (
        <React.Fragment key={pos}>
           <Handle type="target" position={pos as Position} id={`t-${pos}`} isConnectable={false} className={`!w-5 !h-5 !border-2 opacity-0 pointer-events-none w-0 h-0 transition-all z-50 ${isLight ? '!bg-emerald-500 !border-white' : '!bg-emerald-500 !border-[#19222c]'}`} />
           <Handle type="source" position={pos as Position} id={`s-${pos}`} isConnectable={false} className={`!w-5 !h-5 !border-2 opacity-0 pointer-events-none w-0 h-0 transition-all z-50 ${isLight ? '!bg-emerald-500 !border-white' : '!bg-emerald-500 !border-[#19222c]'}`} />
        </React.Fragment>
      ))}

      {data.emoji && <div className="absolute -top-5 -left-5 text-4xl z-10 drop-shadow-xl">{data.emoji}</div>}

      <div className={`w-full h-full nodrag nowheel flex-1 relative z-0 hide-scrollbar overflow-y-auto ${isLight ? 'text-texto' : 'text-white'}`}>
         <EditorContent editor={editor} className="w-full h-full" />
      </div>

      {/* BARRA FLUTUANTE DE ESTUDO (Ferramentas de Marcação - CARROSSEL NO MOBILE) */}
      {isOnlySelected && editor && (
        <div className={`absolute -top-[60px] md:-top-[50px] left-1/2 -translate-x-1/2 border p-1 md:p-1.5 rounded-xl flex items-center gap-1.5 md:gap-2 z-[100] w-[90vw] md:w-max overflow-x-auto md:overflow-visible hide-scrollbar animate-in fade-in zoom-in-95 duration-200 transition-colors pointer-events-auto ${isLight ? 'bg-white border-borda shadow-[0_15px_40px_rgba(0,0,0,0.1)]' : 'bg-[#1e293b] border-white/10 shadow-[0_20px_50px_rgba(0,0,0,0.8)]'}`}>
           
           <span className={`text-[9px] uppercase font-bold tracking-wider pl-1 hidden md:block shrink-0 transition-colors ${isLight ? 'text-opaco' : 'text-[#8197a4]'}`}>Canetas</span>

           <div className={`flex rounded-lg p-1 border items-center gap-1 shrink-0 transition-colors ${isLight ? 'bg-fundo border-borda' : 'bg-[#0f171e] border-white/5'}`}>
             <button onClick={() => editor.chain().focus().toggleHighlight({ color: '#eab308' }).run()} className={`w-6 h-6 md:w-5 md:h-5 rounded-[4px] bg-yellow-300 border hover:scale-110 transition-transform flex items-center justify-center text-black ${isLight ? 'border-borda-forte' : 'border-white/20'}`} title="Amarelo"><Highlighter size={12} /></button>
             <button onClick={() => editor.chain().focus().toggleHighlight({ color: '#10b981' }).run()} className={`w-6 h-6 md:w-5 md:h-5 rounded-[4px] bg-green-300 border hover:scale-110 transition-transform flex items-center justify-center text-black ${isLight ? 'border-borda-forte' : 'border-white/20'}`} title="Verde"><Highlighter size={12} /></button>
             <button onClick={() => editor.chain().focus().toggleHighlight({ color: '#0ea5e9' }).run()} className={`w-6 h-6 md:w-5 md:h-5 rounded-[4px] bg-blue-300 border hover:scale-110 transition-transform flex items-center justify-center text-black ${isLight ? 'border-borda-forte' : 'border-white/20'}`} title="Azul"><Highlighter size={12} /></button>
             <button onClick={() => editor.chain().focus().unsetHighlight().run()} className={`w-6 h-6 md:w-5 md:h-5 rounded-[4px] border hover:scale-110 transition-transform flex items-center justify-center ${isLight ? 'bg-superficie border-borda text-opaco hover:text-texto' : 'bg-[#19222c] border-white/20 text-white/50'}`} title="Apagar"><Highlighter size={12} /></button>
           </div>

           <div className={`w-px h-5 mx-0.5 shrink-0 ${isLight ? 'bg-borda' : 'bg-white/10'}`}></div>

           <div className={`flex rounded-lg p-1 border items-center gap-1.5 shrink-0 transition-colors ${isLight ? 'bg-fundo border-borda' : 'bg-[#0f171e] border-white/5'}`}>
             <button onClick={() => editor.chain().focus().setColor('#10b981').run()} className={`w-5 h-5 md:w-4 md:h-4 rounded-full bg-emerald-500 border hover:scale-110 transition-transform ${isLight ? 'border-borda-forte' : 'border-white/20'}`} title="Texto Verde"></button>
             <button onClick={() => editor.chain().focus().setColor('#f97316').run()} className={`w-5 h-5 md:w-4 md:h-4 rounded-full bg-orange-500 border hover:scale-110 transition-transform ${isLight ? 'border-borda-forte' : 'border-white/20'}`} title="Texto Laranja"></button>
             <button onClick={() => editor.chain().focus().setColor('#ef4444').run()} className={`w-5 h-5 md:w-4 md:h-4 rounded-full bg-red-500 border hover:scale-110 transition-transform ${isLight ? 'border-borda-forte' : 'border-white/20'}`} title="Texto Vermelho"></button>
             <button onClick={() => editor.chain().focus().unsetColor().run()} className={`w-5 h-5 md:w-4 md:h-4 rounded-full border hover:scale-110 transition-transform flex items-center justify-center ${isLight ? 'bg-superficie border-borda text-opaco' : 'bg-[#19222c] border-white/20 text-white/50'}`} title="Resetar Cor"><Palette size={10} className="fill-current"/></button>
           </div>
        </div>
      )}
    </div>
  );
};

const nodeTypes = { viewerNode: ViewerNode };

// ============================================================================
// MOTOR DO VISUALIZADOR (CANVAS)
// ============================================================================
const ViewerCanvasContent = ({ currentNote, onExit, onEdit, slideProps, toggleAttention, canvasRef }: any) => {
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [isLocked, setIsLocked] = useState(false);
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const savedTheme = localStorage.getItem('reino_theme') as 'dark' | 'light';
      if (savedTheme) setTheme(savedTheme);
    }
  }, []);

  const { screenToFlowPosition, fitView, getNodes, getEdges, setNodes, setEdges, setViewport, getViewport, zoomIn, zoomOut } = useReactFlow();
  const [nodesData, setNodesData] = useState<any[]>([]);
  const [edgesData, setEdgesData] = useState<any[]>([]);
  const [interactionMode, setInteractionMode] = useState<'pan' | 'select' | 'focus'>('pan');
  
  const [showEdgeMenu, setShowEdgeMenu] = useState(false);
  const [showLayoutMenu, setShowLayoutMenu] = useState(false); 
  const [globalType, setGlobalType] = useState('smoothstep');
  const [globalAnimated, setGlobalAnimated] = useState(true);
  const [globalStroke, setGlobalStroke] = useState(theme === 'light' ? '#10b981' : '#10b981');

  // === CONEXÃO DO BOTÃO VOLTAR DO ANDROID COM O CANVAS ===
  useEffect(() => {
    if (canvasRef) {
      canvasRef.current.handleBack = () => {
        
        // 1. SIMULA O CLIQUE NO "X": Fecha os modais se estiverem abertos
        if (showLayoutMenu || showEdgeMenu) {
          setShowLayoutMenu(false);
          setShowEdgeMenu(false);
          return true; // Diz para o sistema: "Ação consumida, não saia da tela!"
        }
        
        // 2. SIMULA O CLIQUE NO FUNDO: Limpa as seleções de bloco
        const currentNodes = getNodes();
        if (currentNodes.some((n: any) => n.selected)) {
          setNodes(currentNodes.map((n: any) => ({ ...n, selected: false })));
          return true; // Diz para o sistema: "Ação consumida, não saia da tela!"
        }
        
        // 3. Se não tem menu nem seleção, libera para sair do visualizador
        return false;
      };
    }
  }, [showLayoutMenu, showEdgeMenu, getNodes, setNodes, canvasRef]);

  // ... [O resto do ViewerCanvasContent continua intacto a partir daqui] ...

  const viewportHistory = useRef<any[]>([]);
  const lastRightClickTime = useRef<number>(0);

  // === ESTADOS MÁGICOS DO PAINEL DE SLIDES ARRASTÁVEL ===
  const [panelPos, setPanelPos] = useState({ x: 0, y: 0 });
  const isDraggingPanel = useRef(false);
  // NOVA REF: Agora guardamos as medidas e a posição de origem do painel
  const dragStart = useRef({ x: 0, y: 0, px: 0, py: 0, initialLeft: 0, initialTop: 0, rectWidth: 0, rectHeight: 0 });

  // === ESTADOS DA POLINIZAÇÃO CRUZADA (MEUS CADERNOS) ===
  const [isNotebookModalOpen, setIsNotebookModalOpen] = useState(false);
  const [availableNotebooks, setAvailableNotebooks] = useState<any[]>([]);
  const [activeItemNotebooks, setActiveItemNotebooks] = useState<string[]>([]);
  const [isLinkingNotebook, setIsLinkingNotebook] = useState(false);

  // === CIRURGIA 1: Polinização de Cadernos (Offline) ===
  const handleOpenNotebookModal = async () => {
    if (!currentNote) return;
    setIsNotebookModalOpen(true);
    try {
      const nData = await database.get('notebooks').query(Q.where('parent_id', null), Q.sortBy('name', Q.asc)).fetch();
      const linksData = await database.get('notebook_items').query(Q.where('item_id', currentNote.id)).fetch();
      
      setAvailableNotebooks(nData.map((n: any) => ({ id: n.id, name: n.name })));
      setActiveItemNotebooks(linksData.map((l: any) => l.notebookId));
    } catch (err) { console.error(err); }
  };

  const toggleNotebookLink = async (notebookId: string) => {
    setIsLinkingNotebook(true);
    try {
      const isLinked = activeItemNotebooks.includes(notebookId);
      await database.write(async () => {
        if (isLinked) {
          const links = await database.get('notebook_items').query(
            Q.where('notebook_id', notebookId), 
            Q.where('item_id', currentNote.id)
          ).fetch();
          for (const link of links) await link.markAsDeleted();
        } else {
          await database.get('notebook_items').create((n: any) => {
            n.notebookId = notebookId;
            n.itemId = currentNote.id;
          });
        }
      });
      setActiveItemNotebooks(prev => isLinked ? prev.filter(id => id !== notebookId) : [...prev, notebookId]);
    } catch (err) { console.error(err); }
    setIsLinkingNotebook(false);
  };

  // =========================================================================
  // MÁGICA: O NOSSO PRÓPRIO MOTOR DE SELEÇÃO MOBILE (CAMADA FANTASMA)
  // =========================================================================
  const [customLasso, setCustomLasso] = useState<{startX: number, startY: number, currX: number, currY: number} | null>(null);
  const lassoRef = useRef<{start: {clientX: number, clientY: number} | null}>({start: null});

  const handleLassoDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button === 2) return; 
    if (!e.isPrimary) return;
    e.currentTarget.setPointerCapture(e.pointerId);

    // Mede a distância do cabeçalho e das bordas
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = e.clientX - rect.left;
    const relY = e.clientY - rect.top;

    // Salva a posição EXATA na tela para a seleção matemática do ReactFlow
    lassoRef.current.start = { clientX: e.clientX, clientY: e.clientY };
    
    // Salva a posição RELATIVA para desenhar a caixa visual perfeitamente no dedo
    setCustomLasso({ startX: relX, startY: relY, currX: relX, currY: relY });
  };

  const handleLassoMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!lassoRef.current.start) return;
    
    // Atualiza a posição visual descontando o cabeçalho
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = e.clientX - rect.left;
    const relY = e.clientY - rect.top;
    
    setCustomLasso(prev => prev ? { ...prev, currX: relX, currY: relY } : null);
  };

  // O "handleLassoUp" CONTINUA EXATAMENTE IGUAL COMO ESTÁ AÍ NO SEU CÓDIGO!

  const handleLassoUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!lassoRef.current.start) return;
    e.currentTarget.releasePointerCapture(e.pointerId);
    
    const startX = lassoRef.current.start.clientX;
    const startY = lassoRef.current.start.clientY;
    const endX = e.clientX;
    const endY = e.clientY;
    
    // Converte a posição da tela para o universo matemático do React Flow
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
        const nodesUnderFinger = currentNodes.filter(n => {
           const nx = n.position.x;
           const ny = n.position.y;
           const nw = Number(n.width || n.style?.width || 300);
           const nh = Number(n.height || n.style?.height || 150);
           return flowStart.x >= nx && flowStart.x <= nx + nw && flowStart.y >= ny && flowStart.y <= ny + nh;
        });
        
        if (nodesUnderFinger.length > 0) {
           const topNode = nodesUnderFinger[nodesUnderFinger.length - 1];
           setNodes(currentNodes.map(n => ({ ...n, selected: n.id === topNode.id })));
           // MÁGICA: Auto-Zoom se tocou com modo Focus ativo
           if (interactionMode === 'focus') setTimeout(() => fitView({ nodes: [topNode], duration: 800, padding: 0.1 }), 50);
        } else {
           setNodes(currentNodes.map(n => ({ ...n, selected: false })));
        }
    } else {
        // ARRASTE (SELEÇÃO EM CAIXA) MOBILE
        const newlySelected: any[] = [];
        setNodes(currentNodes.map(n => {
           const nx = n.position.x;
           const ny = n.position.y;
           const nw = Number(n.width || n.style?.width || 300);
           const nh = Number(n.height || n.style?.height || 150);
           
           const overlapX = nx < maxX && (nx + nw) > minX;
           const overlapY = ny < maxY && (ny + nh) > minY;
           
           const isSel = overlapX && overlapY;
           if (isSel) newlySelected.push(n);
           return { ...n, selected: isSel };
        }));

        // MÁGICA: Auto-Zoom se desenhou a caixa com o modo Focus ativo
        if (interactionMode === 'focus' && newlySelected.length > 0) {
            setTimeout(() => fitView({ nodes: newlySelected, duration: 800, padding: 0.1 }), 50);
        }
    }

    lassoRef.current.start = null;
    setCustomLasso(null);
  };
  // =========================================================================

  const handlePanelPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as Element).closest('button')) return;

    isDraggingPanel.current = true;
    const rect = e.currentTarget.getBoundingClientRect();
    
    // Captura o ponto de partida e o tamanho físico da barra para a gaiola
    dragStart.current = { 
      x: e.clientX, 
      y: e.clientY, 
      px: panelPos.x, 
      py: panelPos.y,
      rectWidth: rect.width,
      rectHeight: rect.height,
      initialLeft: rect.left - panelPos.x,
      initialTop: rect.top - panelPos.y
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
    
    // Calcula onde as bordas do painel estariam na tela real
    const predictedLeft = ds.initialLeft + newX;
    const predictedRight = predictedLeft + ds.rectWidth;
    const predictedTop = ds.initialTop + newY;
    const predictedBottom = predictedTop + ds.rectHeight;
    
    // LIMITES DA TELA: Distingue Mobile (lg < 1024) de Desktop (lg >= 1024)
    const isMobile = window.innerWidth < 1024;
    const LIMIT_LEFT = 10;
    const LIMIT_RIGHT = window.innerWidth - 10;
    const LIMIT_TOP = isMobile ? 58 : 75; // <-- Reduzido para 55 no Mobile, permite colar no cabeçalho!
    const LIMIT_BOTTOM = window.innerHeight - 10;

    // CORREÇÃO DE COLISÃO (A Gaiola Matemática):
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
  // =======================================================

  const saveViewport = useCallback(() => {
    viewportHistory.current.push(getViewport());
  }, [getViewport]);

  useEffect(() => {
    if (!currentNote) return;
    
    if (currentNote.content?.nodes) {
      const restoredNodes = currentNote.content.nodes.map((n: any) => ({ ...n, type: 'viewerNode', data: { ...n.data, saveViewport, theme } }));
      setNodesData(restoredNodes);
      
      const savedEdges = currentNote.content.edges || [];
      if (savedEdges.length > 0) {
         setGlobalType(savedEdges[0].type || 'smoothstep');
         setGlobalAnimated(savedEdges[0].animated !== false);
         setGlobalStroke(savedEdges[0].style?.stroke || (theme === 'light' ? '#10b981' : '#10b981'));
      }
      setEdgesData(savedEdges);
    } else if (currentNote.content?.rawText) {
      setNodesData([{
        id: 'node_migrated', type: 'viewerNode', position: { x: 250, y: 150 },
        data: { text: currentNote.content.rawText, bgColor: theme === 'light' ? 'bg-white' : 'bg-[#19222c]', borderColor: theme === 'light' ? 'border-[#e4e4e7]' : 'border-white/10', borderWidth: 'border-2', borderStyle: 'border-solid', shape: 'rounded', saveViewport, theme },
        style: { width: 600, height: 400 }
      }]);
      setEdgesData([]);
    }
    
    // MÁGICA 1: Restaurando a animação premium. O delay garante que a DOM (e o mobile) já estabilizaram antes do zoom!
        setTimeout(() => {
          window.requestAnimationFrame(() => {
            fitView({ duration: 800, padding: 0.2 });
          });
        }, 400);
    
    viewportHistory.current = []; 
      // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [currentNote?.id, theme]);

      // === CORREÇÃO MOBILE: GATILHO INTELIGENTE DE ROTAÇÃO (ORIENTATION LOCK) ===
      // Só dispara o enquadramento quando o celular confirmar que está deitado e o bloqueio sumir
      useEffect(() => {
        const mediaQuery = window.matchMedia("(orientation: landscape)");

        const handleOrientationChange = (e: MediaQueryListEvent | MediaQueryList) => {
          if (e.matches) {
            // A tela oficializou o modo paisagem e o OrientationLock abriu as portas!
            setTimeout(() => {
              window.requestAnimationFrame(() => {
                fitView({ duration: 800, padding: 0.2 });
              });
            }, 250); // Pequeno fôlego apenas para o navegador desenhar os pixels finais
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
        const closeMenu = () => setShowEdgeMenu(false);
    if (showEdgeMenu) document.addEventListener('click', closeMenu);
    return () => document.removeEventListener('click', closeMenu);
  }, [showEdgeMenu]);
  
  useEffect(() => {
    const closeMenu = () => setShowLayoutMenu(false);
    if (showLayoutMenu) document.addEventListener('click', closeMenu);
    return () => document.removeEventListener('click', closeMenu);
  }, [showLayoutMenu]);


  const onNodesChange = useCallback((changes: any) => setNodesData((nds) => applyNodeChanges(changes, nds)), []);

  const updateAllEdges = (updates: any) => {
    setEdgesData(eds => eds.map(e => ({ ...e, type: updates.type ?? e.type, animated: updates.animated ?? e.animated, style: { ...e.style, stroke: updates.color ?? e.style?.stroke } })));
    if (updates.type) setGlobalType(updates.type);
    if (updates.animated !== undefined) setGlobalAnimated(updates.animated);
    if (updates.color) setGlobalStroke(updates.color);
  };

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

  const title = currentNote?.name || currentNote?.content?.title || 'Nota de Estudo';

  return (
    <div className={`flex flex-col h-[100dvh] w-screen font-sans overflow-hidden relative transition-colors ${theme === 'light' ? 'bg-fundo text-texto' : 'bg-[#0f171e] text-white'}`}>
      
      {/* BLOQUEIO DE TELA PARA MOBILE EM PÉ */}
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
        .ProseMirror p { margin-top: 0.25em !important; margin-bottom: 0.25em !important; }
        .ProseMirror hr { margin: 0.5rem 0 !important; }
        
        .ProseMirror table { border-collapse: collapse; table-layout: fixed; width: 100%; margin: 1rem 0; overflow: hidden; border-radius: 8px; }
        .ProseMirror td, .ProseMirror th { min-width: 1em; border: 1px solid ${theme === 'light' ? 'rgba(0,0,0,0.1)' : 'rgba(255, 255, 255, 0.1)'}; padding: 8px 12px; vertical-align: top; box-sizing: border-box; position: relative; }
        .ProseMirror th { font-weight: bold; text-align: left; background-color: ${theme === 'light' ? 'rgba(0,0,0,0.05)' : 'rgba(255, 255, 255, 0.05)'}; }
        .ProseMirror .selectedCell:after { z-index: 2; position: absolute; content: ""; left: 0; right: 0; top: 0; bottom: 0; background: rgba(16, 185, 129, 0.15); pointer-events: none; }
        
        .ProseMirror hr { margin: 1.5rem 0; border: none; border-top: 2px solid rgba(255,255,255,0.2); transition: all 0.3s ease; }
        .ProseMirror hr.border-dashed { border-top-style: dashed !important; }
        .ProseMirror hr.border-solid { border-top-style: solid !important; }
        
        /* BLINDAGEM DE IMAGENS E MATEMÁTICA (ANTI-QUEBRA DE TELA) */
        .ProseMirror img {
          max-width: 100%;
          height: auto;
          border-radius: 8px;
          margin: 0.25rem auto !important;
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
        .react-flow__controls-button:hover { background-color: ${theme === 'light' ? '#f4f4f5' : 'rgba(255,255,255,0.1)'} !important; fill: ${theme === 'light' ? '#10b981' : '#ffffff'} !important; }

        /* === BLINDAGEM MOBILE E MODO FOCO === */
        .react-flow { touch-action: none !important; -webkit-touch-callout: none !important; }
        
        ${(interactionMode === 'select' || interactionMode === 'focus') ? `
          .react-flow__pane { cursor: crosshair !important; }
          /* MÁGICA: Os blocos viram fantasmas para o toque! O seu dedo vaza direto para o quadro de fundo permitindo criar a caixa de seleção! */
          .react-flow__node { pointer-events: none !important; }
          .ProseMirror { user-select: none !important; touch-action: none !important; }
        ` : `
          .react-flow__pane { cursor: grab !important; }
          .react-flow__pane:active { cursor: grabbing !important; }
        `}
      `}} />

      {/* HEADER DE ESTUDO (MÚLTIPLOS LAYOUTS - PC e MOBILE) */}
      <header className={`flex justify-between items-center p-2 lg:p-3 px-2 lg:px-4 z-[100] shadow-md shrink-0 gap-2 lg:gap-4 transition-colors ${theme === 'light' ? 'bg-white border-b border-borda' : 'bg-[#19222c] border-b border-white/5'}`}>
        
        {/* 1. ESQUERDA: Botão Voltar (FIXO) */}
        <div className="flex shrink-0">
          <button onClick={onExit} className="flex items-center gap-1.5 lg:gap-2 text-opaco hover:text-texto font-bold transition-colors">
            <ArrowLeft size={18} className="lg:w-5 lg:h-5" /> <span className="hidden lg:inline">Voltar</span>
          </button>
        </div>

        {/* 2. CENTRO: CARROSSEL EXCLUSIVO DO TÍTULO (PC E MOBILE) */}
        <div 
          className="flex-1 min-w-0 flex items-center justify-start overflow-x-auto hide-scrollbar px-1 mx-1 lg:mx-2 cursor-grab active:cursor-grabbing select-none" 
          style={{ WebkitOverflowScrolling: 'touch' }}
          onMouseDown={(e) => {
            const ele = e.currentTarget;
            ele.dataset.isDown = 'true';
            ele.dataset.startX = (e.pageX - ele.offsetLeft).toString();
            ele.dataset.scrollLeft = ele.scrollLeft.toString();
          }}
          onMouseLeave={(e) => { e.currentTarget.dataset.isDown = 'false'; }}
          onMouseUp={(e) => { e.currentTarget.dataset.isDown = 'false'; }}
          onMouseMove={(e) => {
            const ele = e.currentTarget;
            if (ele.dataset.isDown !== 'true') return;
            e.preventDefault();
            const startX = parseFloat(ele.dataset.startX || '0');
            const scrollLeft = parseFloat(ele.dataset.scrollLeft || '0');
            const x = e.pageX - ele.offsetLeft;
            const walk = (x - startX) * 1.5;
            ele.scrollLeft = scrollLeft - walk;
          }}
        >
          <h2 className="font-black text-base lg:text-xl text-texto flex items-center gap-1.5 lg:gap-2 transition-colors shrink-0 whitespace-nowrap w-max pr-2 lg:pr-0 pointer-events-none">
            <BookOpen size={18} className="text-emerald-500 shrink-0 lg:w-5 lg:h-5" /> 
            <span>{title}</span>
          </h2>
        </div>

        {/* 3. DIREITA: FERRAMENTAS FIXAS */}
        <div className="flex gap-1.5 lg:gap-3 items-center shrink-0">
          
          <div className={`flex border rounded-lg p-0.5 shadow-inner transition-colors ${theme === 'light' ? 'bg-fundo border-borda' : 'bg-[#0f171e] border-white/10'}`}>
            <button onClick={() => setInteractionMode('pan')} className={`p-1.5 rounded-md transition-colors ${interactionMode === 'pan' ? 'bg-emerald-500 text-white shadow-md' : (theme === 'light' ? 'text-opaco hover:text-texto hover:bg-white' : 'text-[#8197a4] hover:text-white hover:bg-white/5')}`} title="Mover Tela"><Hand size={16} className="w-4 h-4 lg:w-4 lg:h-4" /></button>
            
            <button onClick={() => setInteractionMode('select')} className={`p-1.5 rounded-md transition-colors ${interactionMode === 'select' ? 'bg-emerald-500 text-white shadow-md' : (theme === 'light' ? 'text-opaco hover:text-texto hover:bg-white' : 'text-[#8197a4] hover:text-white hover:bg-white/5')}`} title="Selecionar para Marcar"><MousePointer2 size={16} className="w-4 h-4 lg:w-4 lg:h-4" /></button>
            
            <button onClick={() => setInteractionMode('focus')} className={`p-1.5 rounded-md transition-colors ${interactionMode === 'focus' ? 'bg-emerald-500 text-white shadow-md' : (theme === 'light' ? 'text-opaco hover:text-texto hover:bg-white' : 'text-[#8197a4] hover:text-white hover:bg-white/5')}`} title="Selecionar com Auto-Zoom"><Focus size={16} className="w-4 h-4 lg:w-4 lg:h-4" /></button>
          </div>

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

          <div className={`flex border rounded-lg p-0.5 shadow-inner transition-colors ${theme === 'light' ? 'bg-fundo border-borda' : 'bg-[#0f171e] border-white/10'}`}>
             <button onClick={() => zoomOut()} className={`p-1.5 rounded-md transition-colors ${theme === 'light' ? 'text-opaco hover:text-texto hover:bg-white' : 'text-[#8197a4] hover:text-white hover:bg-white/5'}`} title="Afastar"><ZoomOut size={16} className="w-4 h-4 lg:w-4 lg:h-4" /></button>
             <button onClick={() => fitView({ duration: 800, padding: 0.2 })} className={`p-1.5 rounded-md transition-colors ${theme === 'light' ? 'text-opaco hover:text-texto hover:bg-white' : 'text-[#8197a4] hover:text-white hover:bg-white/5'}`} title="Centralizar"><Maximize size={16} className="w-4 h-4 lg:w-4 lg:h-4" /></button>
             <button onClick={() => zoomIn()} className={`p-1.5 rounded-md transition-colors ${theme === 'light' ? 'text-opaco hover:text-texto hover:bg-white' : 'text-[#8197a4] hover:text-white hover:bg-white/5'}`} title="Aproximar"><ZoomIn size={16} className="w-4 h-4 lg:w-4 lg:h-4" /></button>
             <button onClick={() => setIsLocked(!isLocked)} className={`p-1.5 rounded-md transition-colors cursor-pointer ${isLocked ? 'text-red-500 bg-red-500/10' : (theme === 'light' ? 'text-opaco hover:text-texto hover:bg-white' : 'text-[#8197a4] hover:text-white hover:bg-white/5')}`} title={isLocked ? "Desbloquear Interação" : "Bloquear Interação"}>
               {isLocked ? <Lock size={16} className="w-4 h-4 lg:w-4 lg:h-4" /> : <Unlock size={16} className="w-4 h-4 lg:w-4 lg:h-4" />}
             </button>
          </div>

          <div className={`hidden lg:block w-px h-6 mx-0.5 transition-colors ${theme === 'light' ? 'bg-borda' : 'bg-white/10'}`}></div>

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

          <div className={`w-px h-6 mx-0.5 lg:mx-0 transition-colors ${theme === 'light' ? 'bg-borda' : 'bg-white/10'}`}></div>

          <div className="flex items-center gap-1.5 lg:gap-2">
            {currentNote && (
              <>
                <button 
                  onClick={handleOpenNotebookModal}
                  className={`p-1.5 lg:p-2 rounded-lg transition-colors cursor-pointer flex items-center justify-center shadow-sm border ${activeItemNotebooks.length > 0 ? (theme === 'light' ? 'text-emerald-600 bg-emerald-50 border-emerald-200' : 'text-emerald-400 bg-emerald-500/10 border-emerald-500/30') : (theme === 'light' ? 'text-opaco hover:text-emerald-600 hover:bg-hover border-transparent hover:border-borda' : 'text-[#8197a4] hover:text-emerald-400 hover:bg-white/5 border-transparent')}`}
                  title="Salvar em um Caderno"
                >
                  {activeItemNotebooks.length > 0 ? <Bookmark size={16} className={`w-4 h-4 lg:w-4 lg:h-4 ${theme === 'light' ? 'fill-emerald-100' : 'fill-emerald-500/20'}`}/> : <BookmarkPlus size={16} className="w-4 h-4 lg:w-4 lg:h-4"/>}
                </button>
                <button 
                  onClick={toggleAttention} 
                  className={`p-1.5 lg:p-2 rounded-lg transition-colors cursor-pointer flex items-center justify-center shadow-sm border ${currentNote.is_attention ? (theme === 'light' ? 'text-red-600 bg-red-50 border-red-200' : 'text-red-500 bg-red-500/10 border-red-500/30 shadow-[0_0_15px_rgba(239,68,68,0.2)]') : (theme === 'light' ? 'text-opaco hover:text-red-600 hover:bg-hover border-transparent hover:border-borda' : 'text-[#8197a4] hover:text-red-400 hover:bg-white/5 border-transparent')}`} 
                  title={currentNote.is_attention ? 'Remover da Atenção' : 'Marcar como Atenção'}
                >
                  <AlertCircle size={16} className={`w-4 h-4 lg:w-4 lg:h-4 ${currentNote.is_attention ? (theme === 'light' ? 'fill-red-100' : 'fill-red-500/20') : ''}`} />
                </button>
              </>
            )}
            
            {onEdit && (
              <button 
                onClick={() => {
                  // MÁGICA 3: Salva a posição exata da câmera antes de abrir o editor
                  sessionStorage.setItem('reino_shared_viewport', JSON.stringify(getViewport()));
                  onEdit(currentNote.id, slideProps.currentIndex);
                }} 
                className={`px-3 lg:px-5 py-1.5 lg:py-2 border rounded-lg text-xs lg:text-sm font-bold flex items-center gap-1.5 lg:gap-2 transition-all shadow-sm cursor-pointer ${theme === 'light' ? 'bg-emerald-50 text-emerald-600 border-emerald-200 hover:bg-emerald-100 hover:border-emerald-300' : 'bg-emerald-500/10 border-emerald-500/50 hover:bg-emerald-500 text-emerald-500 hover:text-white shadow-lg'}`}
              >
                <Edit2 size={16} className="w-4 h-4 lg:w-4 lg:h-4" /> <span className="hidden lg:inline">Editar</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* ADICIONADA A CLASSE 'overscroll-none' NA MAIN PARA O CELULAR NÃO ATUALIZAR A PÁGINA AO ARRASTAR */}
      {/* O 'onMouseUp' AQUI faz a mágica acontecer no Desktop (PC). Quando você solta o mouse, ele lê a seleção e ajusta o zoom! */}
      <main 
        className={`flex-1 relative transition-colors touch-none select-none ${theme === 'light' ? 'bg-fundo' : 'bg-gradient-to-br from-[#0f171e] to-[#1a2634]'}`}
        onMouseUp={() => {
            if (interactionMode === 'focus') {
                // Pequeno atraso para garantir que o ReactFlow terminou de computar a seleção nativa do PC
                setTimeout(() => {
                    const selected = getNodes().filter(n => n.selected);
                    if (selected.length > 0) fitView({ nodes: selected, duration: 800, padding: 0.1 });
                }, 100);
            }
        }}
      >
        <ReactFlow 
          nodes={nodesData} edges={edgesData} onNodesChange={onNodesChange} nodeTypes={nodeTypes} 
          fitView
          fitViewOptions={{ duration: 800, padding: 0.2 }}
          onInit={(instance) => {
            window.requestAnimationFrame(() => {
              instance.fitView({ duration: 800, padding: 0.2 });
            });
          }}
          panOnDrag={!isLocked && interactionMode === 'pan'}
          selectionOnDrag={!isLocked && (interactionMode === 'select' || interactionMode === 'focus')} 
          selectionMode={SelectionMode.Partial} 
          nodesDraggable={!isLocked && interactionMode === 'pan'} 
          nodesConnectable={false}
          elementsSelectable={!isLocked} 
          onPaneContextMenu={handlePaneContextMenu}
          onSelectionContextMenu={onSelectionContextMenu}
          multiSelectionKeyCode={['Control', 'Shift', 'Meta']}
          minZoom={0.1}
          maxZoom={3}
        >
          <Background color={theme === 'light' ? '#d4d4d8' : '#19222c'} gap={24} size={2} />

          {/* PAINEL DE SLIDES ARRASTÁVEL */}
          {slideProps.totalNotes > 1 && (
            <Panel 
              position="bottom-center" 
              onPointerDown={handlePanelPointerDown}
              onPointerMove={handlePanelPointerMove}
              onPointerUp={handlePanelPointerUp}
              onPointerCancel={handlePanelPointerUp}
              style={{ transform: `translate(${panelPos.x}px, ${panelPos.y}px)` }}
              className={`backdrop-blur-md border px-2 py-1 lg:px-4 lg:py-2 rounded-full shadow-lg flex items-center gap-1.5 lg:gap-4 mb-2 lg:mb-6 z-[150] transition-colors cursor-grab active:cursor-grabbing touch-none select-none ${theme === 'light' ? 'bg-white/95 border-borda' : 'bg-[#19222c]/95 border-white/10 shadow-2xl'}`}
            >
              <button 
                onClick={slideProps.onPrev} disabled={!slideProps.canPrev}
                className={`p-1 lg:p-1.5 rounded-full transition-colors disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer pointer-events-auto ${theme === 'light' ? 'text-opaco bg-fundo hover:bg-emerald-50 hover:text-emerald-600' : 'text-white bg-white/5 hover:bg-emerald-500/20 hover:text-emerald-500'}`}
              >
                <ChevronLeft className="w-3 h-3 lg:w-4 lg:h-4" />
              </button>
              
              <span className={`font-black text-[9px] lg:text-[11px] tracking-wider uppercase transition-colors pointer-events-none ${theme === 'light' ? 'text-opaco' : 'text-[#8197a4]'}`}>
                Nota <span className={theme === 'light' ? 'text-emerald-600' : 'text-emerald-500'}>{slideProps.currentIndex + 1}</span> de {slideProps.totalNotes}
              </span>
              
              <button 
                onClick={slideProps.onNext} disabled={!slideProps.canNext}
                className={`p-1 lg:p-1.5 rounded-full transition-colors disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer pointer-events-auto ${theme === 'light' ? 'text-opaco bg-fundo hover:bg-emerald-50 hover:text-emerald-600' : 'text-white bg-white/5 hover:bg-emerald-500/20 hover:text-emerald-500'}`}
              >
                <ChevronRight className="w-3 h-3 lg:w-4 lg:h-4" />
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
                className={`absolute border-2 rounded pointer-events-none ${theme === 'light' ? 'bg-emerald-500/20 border-emerald-500/80' : 'bg-emerald-500/20 border-emerald-500/80'}`}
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

        {/* MODAL DE MEUS CADERNOS (A Polinização Cruzada) */}
      {isNotebookModalOpen && (
        <div className="fixed inset-0 z-[1000] max-md:z-[90] flex items-center justify-center p-4 max-md:p-0 max-md:items-end">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm transition-opacity" onClick={() => setIsNotebookModalOpen(false)} />
          <div className={`bg-superficie border-borda p-5 md:p-6 shadow-2xl z-10 w-full max-w-md md:rounded-[2rem] md:border max-md:rounded-t-3xl max-md:rounded-b-none max-md:pb-12 max-md:pt-5 max-md:border-t animate-in max-md:slide-in-from-bottom md:zoom-in-95 duration-200 transition-colors ${theme === 'light' ? 'bg-white' : 'bg-[#19222c]'}`}>
            <div className="md:hidden w-12 h-1.5 bg-borda rounded-full mx-auto mb-5 shrink-0" />
            <div className="flex justify-between items-center mb-4">
              <h3 className={`text-lg md:text-xl font-bold flex items-center gap-2 transition-colors ${theme === 'light' ? 'text-emerald-600' : 'text-emerald-500'}`}>
                <FolderOpen size={20} /> Salvar em um Caderno
              </h3>
              <button onClick={() => setIsNotebookModalOpen(false)} className="text-opaco hover:text-texto transition cursor-pointer bg-hover p-1.5 rounded-full"><X size={20} /></button>
            </div>
            
            <p className="text-[11px] md:text-sm text-opaco mb-4 transition-colors">Vincule esta nota a um ou mais cadernos personalizados da sua biblioteca.</p>
            
            <div className="flex flex-col gap-2 max-h-[40vh] overflow-y-auto custom-scrollbar pr-1 mb-4">
              {availableNotebooks.length === 0 ? (
                 <div className="text-center p-6 border border-dashed border-borda rounded-xl text-opaco text-sm">Você ainda não tem nenhum caderno. Crie um na guia "Meus Cadernos" do seu Painel!</div>
              ) : (
                availableNotebooks.map(notebook => {
                  const isLinked = activeItemNotebooks.includes(notebook.id);
                  return (
                    <button 
                      key={notebook.id}
                      onClick={() => toggleNotebookLink(notebook.id)}
                      disabled={isLinkingNotebook}
                      className={`flex items-center justify-between w-full p-3 md:p-4 rounded-xl border transition-all cursor-pointer disabled:opacity-50 ${isLinked ? (theme === 'light' ? 'bg-emerald-50 border-emerald-300 text-emerald-700 shadow-sm' : 'bg-emerald-500/10 border-emerald-500/50 text-emerald-400') : (theme === 'light' ? 'bg-fundo border-borda text-texto hover:bg-hover' : 'bg-superficie border-white/5 text-[#8197a4] hover:bg-white/5')}`}
                    >
                      <span className="font-bold text-sm truncate">{notebook.name}</span>
                      <div className={`w-5 h-5 rounded flex items-center justify-center border transition-colors ${isLinked ? (theme === 'light' ? 'bg-emerald-600 border-emerald-600 text-white' : 'bg-emerald-500 border-emerald-500 text-white') : 'bg-transparent border-opaco'}`}>
                        {isLinked && <CheckCircle2 size={14} />}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
            
            <button onClick={() => setIsNotebookModalOpen(false)} className={`w-full py-3.5 rounded-xl font-bold text-sm transition-all cursor-pointer ${theme === 'light' ? 'bg-fundo border border-borda text-texto hover:bg-hover' : 'bg-white/5 text-white hover:bg-white/10 border border-transparent'}`}>Concluir</button>
          </div>
        </div>
      )}
        
      </main>
    </div>
  );
};

// ============================================================================
// WRAPPER PRINCIPAL (Controle de Dados e Carrossel)
// ============================================================================
export default function NotesViewer({ config, onExit, onEdit }: any) {
  
  // Ref mágica para se comunicar com o Canvas
  const canvasRef = useRef<{ handleBack?: () => boolean }>({});

  // 1. FUNÇÃO DE SAÍDA ENXUTA (O contador global fará o trabalho pesado)
  const handleSafeClose = useCallback(() => {
    if (onExit) onExit();
  }, [onExit]);

  // 2. FUNÇÃO DO BOTÃO VOLTAR DA INTERFACE (No cabeçalho ou tela vazia)
  // Ele consome o escudo do histórico antes de sair para manter tudo limpo
  const handleHeaderBack = useCallback(() => {
    window.history.back(); 
    setTimeout(handleSafeClose, 10);
  }, [handleSafeClose]);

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

  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [notes, setNotes] = useState<any[]>([]);
  const [currentIndex, setCurrentIndex] = useState(config?.savedSlideIndex || 0);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const savedTheme = localStorage.getItem('reino_theme') as 'dark' | 'light';
      if (savedTheme) setTheme(savedTheme);
    }
  }, []);

  // =========================================================================
  // MÁGICA: INTERCEPTA O VOLTAR DO ANDROID E SIMULA O CLIQUE NO "X"
  // =========================================================================
  useEffect(() => {
    
    // Armadilha invisível. Sem mudar URL, sem hash, sem estressar o Roteador.
    window.history.pushState(null, '', window.location.href);

    const handlePopState = () => {
      // Pergunta ao Canvas se ele quer usar esse "Voltar" para fechar um menu (X)
      const handled = canvasRef.current.handleBack && canvasRef.current.handleBack();
      
      if (handled) {
        // O Canvas fechou um modal ou limpou seleção.
        // Como o navegador consumiu a armadilha, armamos ela de novo!
        window.history.pushState(null, '', window.location.href);
      } else {
        // Nada mais para fechar. Pode sair do visualizador livremente.
        handleSafeClose();
      }
    };

    window.addEventListener('popstate', handlePopState);

    let nativeListener: any = null;
    const setupNativeBack = async () => {
      try {
        const { App } = await import('@capacitor/app');
        nativeListener = await App.addListener('backButton', () => {
           // No Capacitor (Android Nativo), o botão físico bloqueia o popstate.
           const handled = canvasRef.current.handleBack && canvasRef.current.handleBack();
           
           if (!handled) {
             // Se o Canvas NÃO fechou um menu, nós desarmamos o evento popstate,
             // recuamos a armadilha de histórico silenciosamente e saímos.
             window.removeEventListener('popstate', handlePopState);
             window.history.back(); 
             setTimeout(handleSafeClose, 10);
           }
           // Se handled === true, ele simplesmente apertou o "X" internamente e nada muda!
        });
      } catch (err) { }
    };
    setupNativeBack();

    return () => {
      window.removeEventListener('popstate', handlePopState);
      if (nativeListener) nativeListener.remove();
    };
  }, [handleSafeClose]);

  const toggleAttention = async () => {
    const currentNote = notes[currentIndex];
    if (!currentNote) return;
    const newStatus = !currentNote.is_attention;
    setNotes(prev => prev.map((n, idx) => idx === currentIndex ? { ...n, is_attention: newStatus } : n));
    try {
      await database.write(async () => {
        const q = await database.get('questions').find(currentNote.id);
        await q.update((record: any) => { record.isAttention = newStatus; });
      });
    } catch (err) { console.error("Erro ao atualizar status de atenção local:", err); }
  };

  // === CIRURGIA 3: Busca de Notas de Estudo (Offline) + Tradutor ===
  useEffect(() => {
    async function fetchNotes() {
      setIsLoading(true);
      
      const applyMarkdown = (text: string) => {
        if (!text || typeof text !== 'string') return text;
        let p = text;
        p = p.replace(/\$\$\s*([\s\S]*?)\s*\$\$/g, (match, formula) => {
           try { return `<div class="math-display">${katex.renderToString(formula, { displayMode: true, throwOnError: false })}</div>`; } catch (e) { return match; }
        });
        p = p.replace(/(?<!\$)\$([^$\n]+?)\$(?!\$)/g, (match, formula) => {
           try { return katex.renderToString(formula, { displayMode: false, throwOnError: false }); } catch (e) { return match; }
        });
        return p;
      };

      const parseContent = (c: any) => {
        if (!c) return null;
        let parsed = c;
        try {
          if (typeof parsed === 'string') parsed = JSON.parse(parsed);
          if (typeof parsed === 'string') parsed = JSON.parse(parsed); // Proteção contra Double Stringify
        } catch(e) {}
        
        if (parsed && typeof parsed === 'object') {
           if (parsed.rawText) parsed.rawText = applyMarkdown(parsed.rawText);
        }
        return parsed;
      };

      try {
        let qConditions: any[] = [Q.where('type', 'note')];

        if (config?.itemIds && config.itemIds.length > 0) qConditions.push(Q.where('id', Q.oneOf(config.itemIds)));
        else if (config?.folderType === 'custom_list' && typeof config?.folderId === 'string') {
          const idArray = config.folderId.split(',');
          qConditions.push(Q.where('id', Q.oneOf(idArray)));
        }
        else if (config?.folderType === 'attention') qConditions.push(Q.where('is_attention', true));
        else if (config?.folderType === 'file' || config?.fileId) qConditions.push(Q.where('id', config.fileId || config.folderId));
        else if (config?.folderType === 'discipline') qConditions.push(Q.where('discipline_id', config.folderId));
        else if (config?.folderType === 'topic') qConditions.push(Q.where('topic_id', config.folderId));
        else if (config?.folderType === 'track') {
          const d = await database.get('disciplines').query(Q.where('track_id', config.folderId)).fetch();
          const dIds = d.map((x: any) => x.id);
          if (dIds.length > 0) qConditions.push(Q.where('discipline_id', Q.oneOf(dIds)));
          else qConditions.push(Q.where('id', '00000000-0000-0000-0000-000000000000'));
        }

        const rawData = await database.get('questions').query(...qConditions).fetch();
        
        let formattedData = rawData.map((q: any) => ({
          id: q.id, type: q.type, name: q.name, content: parseContent(q.content), is_attention: q.isAttention, discipline_id: q.disciplineId, topic_id: q.topicId
        }));

        if (formattedData.length > 0) {
          if (config?.folderType === 'custom_list' && typeof config?.folderId === 'string') {
            const idArray = config.folderId.split(',');
            formattedData = formattedData.sort((a, b) => idArray.indexOf(a.id) - idArray.indexOf(b.id));
          }
          setNotes(formattedData);
        } else {
          setNotes([]);
        }
      } catch (error) {
        console.error("Erro ao carregar notas offline:", error);
      }
      
      setIsLoading(false);
    }
    fetchNotes();
  }, [config]);

  if (isLoading) return (
    <div className={`h-screen w-screen flex flex-col items-center justify-center font-bold gap-4 transition-colors ${theme === 'light' ? 'bg-fundo text-emerald-600' : 'bg-[#0f171e] text-emerald-500'}`}>
      <Loader2 className="animate-spin" size={40} /> 
      <span>Carregando Caderno de Notas...</span>
    </div>
  );

  const handleEmptyStateExit = async () => {
    // MÁGICA 2: Força a tela a voltar para retrato imediatamente antes da desmontagem
    try {
      const { ScreenOrientation } = await import('@capacitor/screen-orientation');
      await ScreenOrientation.lock({ orientation: 'portrait-primary' });
      setTimeout(() => ScreenOrientation.unlock(), 1000);
    } catch (err) {
      if (window.screen && window.screen.orientation) {
         try { await (window.screen.orientation as any).lock('portrait-primary'); } catch (e) {}
      }
    }
    document.body.classList.remove('global-modal-open');
    handleSafeClose(); // <-- CORREÇÃO: Fecha o modal suavemente sem recarregar o navegador
  };

  if (notes.length === 0) return (
    <div className={`h-[100dvh] w-screen flex flex-col items-center justify-center font-bold gap-4 transition-colors ${theme === 'light' ? 'bg-fundo text-opaco' : 'bg-[#0f171e] text-[#8197a4]'}`}>
      <Inbox size={48} className="opacity-50" />
      <p>Nenhuma nota encontrada nesta seleção.</p>
      <button onClick={handleEmptyStateExit} className={`px-6 py-2 rounded-xl transition-colors cursor-pointer text-white ${theme === 'light' ? 'bg-emerald-600 hover:bg-emerald-700 shadow-md' : 'bg-emerald-500 hover:bg-emerald-400'}`}>Voltar</button>
    </div>
  );

  const slideProps = {
    currentIndex,
    totalNotes: notes.length,
    canPrev: currentIndex > 0,
    canNext: currentIndex < notes.length - 1,
    onPrev: () => setCurrentIndex((prev: number) => Math.max(0, prev - 1)),
    onNext: () => setCurrentIndex((prev: number) => Math.min(notes.length - 1, prev + 1))
  };

  return (
    <ReactFlowProvider>
      <ViewerCanvasContent 
        currentNote={notes[currentIndex]} 
        onExit={handleHeaderBack} /* Usa o limpador de escudo ao clicar na Seta do Cabeçalho */
        onEdit={onEdit} 
        slideProps={slideProps} 
        toggleAttention={toggleAttention}
        canvasRef={canvasRef} 
      />
    </ReactFlowProvider>
  );
}