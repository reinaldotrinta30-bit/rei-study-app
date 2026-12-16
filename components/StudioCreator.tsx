'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { 
  ArrowLeft, Save, Loader2, CheckCircle2, Target, Zap, Network, FolderPlus, RotateCcw,
  Bold, Italic, Strikethrough, Underline, Palette, Highlighter, List, ListOrdered, Eraser,
  FileText, MousePointer2, BookOpen, ImagePlus, AlignLeft, AlignCenter, AlignRight, AlignJustify,
  Edit2, Trash2, Minimize2, Maximize2, Type, Sparkles, SlidersHorizontal
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { Q } from '@nozbe/watermelondb';
import { database } from '../database';
import ImageEditorModal from './ImageEditorModal';
import {
  loadNobVoicePreferences,
  requestNobTextCompletion,
} from '../utils/nobVoiceEngine';
import { extractJsonObjectFromLlm } from '../utils/nobAgentCore';

interface StudioCreatorProps {
  initialContext?: any;
  onExit: () => void; 
  onOpenMindMap?: (id: string) => void;
  onOpenNote?: (id: string) => void;
  isOverlay?: boolean;
  onSaved?: (updatedContent: any) => void;
}

// ============================================================================
// COMPONENTE WYSIWYG (Rich Text Visual Real)
// ============================================================================
interface RichTextareaProps {
  value: string;
  onChange: (val: string) => void;
  placeholder?: string;
  className?: string;
  variant?: 'standard' | 'flashcard' | 'inline';
  minHeight?: string;
  theme?: 'dark' | 'light';
  focusColorClass?: string; 
}

type RichPopover = 'color' | 'highlight' | 'font' | 'spacing' | 'align' | 'effects' | null;

const FONT_OPTIONS = [
  { id: 'default', label: 'Padrão', value: '' },
  { id: 'editorial', label: 'Editorial (Serif)', value: 'Georgia, Cambria, "Times New Roman", serif' },
  { id: 'modern', label: 'Moderna', value: '"Segoe UI", Inter, system-ui, sans-serif' },
  { id: 'impact', label: 'Destaque', value: '"Trebuchet MS", "Segoe UI", sans-serif' },
  { id: 'mono', label: 'Mono / Código', value: 'var(--font-geist-mono), ui-monospace, SFMono-Regular, Menlo, monospace' },
];

const SIZE_OPTIONS = [
  { label: 'P', value: '0.82em', title: 'Pequeno' },
  { label: 'M', value: '1em', title: 'Normal' },
  { label: 'G', value: '1.22em', title: 'Grande' },
  { label: 'GG', value: '1.48em', title: 'Extra Grande' },
];

const LINE_HEIGHT_OPTIONS = [
  { label: 'Compacta', value: '1.25' },
  { label: 'Padrão', value: '1.55' },
  { label: 'Ampla', value: '1.95' },
];

const LETTER_SPACING_OPTIONS = [
  { label: 'Normal', value: '0em' },
  { label: 'Médio', value: '0.04em' },
  { label: 'Largo', value: '0.09em' },
];

const RichTextarea: React.FC<RichTextareaProps> = ({
  value,
  onChange,
  placeholder,
  className,
  variant = 'standard',
  minHeight = '100px',
  theme = 'dark',
  focusColorClass = 'focus-within:border-sky-500',
}) => {
  const editorRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const savedRangeRef = useRef<Range | null>(null);
  const [activePopover, setActivePopover] = useState<RichPopover>(null);
  const [editingImage, setEditingImage] = useState<string | null>(null);
  const [isUploadingImage, setIsUploadingImage] = useState(false);

  const [selectedImg, setSelectedImg] = useState<HTMLImageElement | null>(null);
  const [targetImgToUpdate, setTargetImgToUpdate] = useState<HTMLImageElement | null>(null);

  const saveCurrentSelection = useCallback(() => {
    const editor = editorRef.current;
    if (!editor) return;
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    if (editor.contains(range.commonAncestorContainer)) {
      savedRangeRef.current = range.cloneRange();
    }
  }, []);

  const togglePopover = (name: Exclude<RichPopover, null>) => {
    saveCurrentSelection();
    setActivePopover((prev) => (prev === name ? null : name));
  };

  const handleEditorClick = (e: React.MouseEvent) => {
    const target = e.target as HTMLElement;
    if (target.tagName === 'IMG') {
      setSelectedImg(target as HTMLImageElement);
    } else {
      setSelectedImg(null);
      saveCurrentSelection();
    }
    setActivePopover(null);
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    const clipboard = e.clipboardData;
    if (!clipboard) return;

    // 1. Busca imagem nos items da área de transferência (PrintScreen, Win+Shift+S, navegador, PDF)
    let imageFile: File | null = null;
    if (clipboard.items) {
      for (let i = 0; i < clipboard.items.length; i++) {
        const item = clipboard.items[i];
        if (item.type?.startsWith('image/')) {
          imageFile = item.getAsFile();
          if (imageFile) break;
        }
        if (item.kind === 'file') {
          const candidate = item.getAsFile();
          if (candidate && candidate.type.startsWith('image/')) {
            imageFile = candidate;
            break;
          }
        }
      }
    }

    // 2. Fallback: clipboardData.files (Firefox / WebView / gerenciador de arquivos)
    if (!imageFile && clipboard.files && clipboard.files.length > 0) {
      for (let i = 0; i < clipboard.files.length; i++) {
        if (clipboard.files[i].type.startsWith('image/')) {
          imageFile = clipboard.files[i];
          break;
        }
      }
    }

    if (imageFile) {
      e.preventDefault();
      saveCurrentSelection();
      setTargetImgToUpdate(null);
      const reader = new FileReader();
      reader.onload = (event) => {
        const base64 = event.target?.result as string;
        if (base64) setEditingImage(base64);
      };
      reader.readAsDataURL(imageFile);
      return;
    }

    // 3. Fallback: imagem embutida como data URL dentro de HTML colado
    const htmlData = clipboard.getData('text/html');
    const plainText = clipboard.getData('text/plain').trim();
    if (htmlData && !plainText) {
      const dataImgMatch = htmlData.match(/<img[^>]+src=["'](data:image\/[^"']+)["']/i);
      if (dataImgMatch?.[1]) {
        e.preventDefault();
        saveCurrentSelection();
        setTargetImgToUpdate(null);
        setEditingImage(dataImgMatch[1]);
      }
    }
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setTargetImgToUpdate(null);
    const reader = new FileReader();
    reader.onload = (event) => {
      const base64 = event.target?.result as string;
      if (base64) setEditingImage(base64);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const insertImageAtSavedCursor = (url: string) => {
    const editor = editorRef.current;
    if (!editor) return;

    editor.focus();

    const img = document.createElement('img');
    img.src = url;
    img.alt = 'Imagem anexada';
    img.style.maxWidth = '100%';
    img.style.borderRadius = '8px';
    img.style.margin = '1rem auto';
    img.style.display = 'block';

    const sel = window.getSelection();
    let range: Range | null = null;

    if (savedRangeRef.current && editor.contains(savedRangeRef.current.commonAncestorContainer)) {
      range = savedRangeRef.current.cloneRange();
    } else if (sel && sel.rangeCount > 0) {
      const current = sel.getRangeAt(0);
      if (editor.contains(current.commonAncestorContainer)) {
        range = current.cloneRange();
      }
    }

    if (range) {
      range.deleteContents();
      range.insertNode(img);

      // Se a imagem foi inserida no final sem texto após ela, adiciona <br> para continuar digitando abaixo
      const hasContentAfter =
        Boolean(img.nextSibling) &&
        !(
          img.nextSibling?.nodeType === Node.TEXT_NODE &&
          (img.nextSibling.textContent || '').trim() === ''
        );

      let anchorNode: Node = img;
      if (!hasContentAfter) {
        const br = document.createElement('br');
        img.parentNode?.insertBefore(br, img.nextSibling);
        anchorNode = br;
      }

      const nextRange = document.createRange();
      nextRange.setStartAfter(anchorNode);
      nextRange.collapse(true);
      if (sel) {
        sel.removeAllRanges();
        sel.addRange(nextRange);
      }
      savedRangeRef.current = nextRange.cloneRange();
    } else {
      editor.appendChild(img);
      const br = document.createElement('br');
      editor.appendChild(br);
      const nextRange = document.createRange();
      nextRange.setStartAfter(br);
      nextRange.collapse(true);
      if (sel) {
        sel.removeAllRanges();
        sel.addRange(nextRange);
      }
      savedRangeRef.current = nextRange.cloneRange();
    }
  };

  const handleCropConfirm = async (base64Webp: string) => {
    setEditingImage(null);
    setIsUploadingImage(true);
    try {
      const isNative =
        typeof window !== 'undefined' &&
        Boolean((window as any).Capacitor?.isNativePlatform?.());
      const apiUrl = isNative
        ? (process.env.NEXT_PUBLIC_API_URL || 'https://rei-study-app.vercel.app')
        : '';

      const response = await fetch(`${apiUrl}/api/upload`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageBase64: base64Webp }),
      });

      const data = await response.json();
      if (data.success) {
        if (targetImgToUpdate) {
          targetImgToUpdate.src = data.url;
          setTargetImgToUpdate(null);
        } else {
          insertImageAtSavedCursor(data.url);
        }
        handleInput();
      } else {
        alert('Erro ao enviar imagem para a nuvem: ' + data.error);
      }
    } catch (error) {
      console.error('Erro no upload do estúdio:', error);
      alert('Falha na conexão ao enviar a imagem.');
    } finally {
      setIsUploadingImage(false);
    }
  };

  useEffect(() => {
    if (editorRef.current && value !== editorRef.current.innerHTML) {
      editorRef.current.innerHTML = value || '';
    }
  }, [value]);

  const handleInput = () => {
    if (editorRef.current) {
      onChange(editorRef.current.innerHTML);
    }
  };

  const getActiveRangeInEditor = (): Range | null => {
    const editor = editorRef.current;
    if (!editor) return null;
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return null;
    const range = sel.getRangeAt(0);
    if (!editor.contains(range.commonAncestorContainer)) return null;
    return range;
  };

  // Aplica estilo ao card inteiro (cria ou reutiliza um wrapper raiz sem aninhar divs)
  const applyRootStyle = (prop: 'fontFamily' | 'fontSize' | 'lineHeight' | 'letterSpacing', val: string) => {
    const editor = editorRef.current;
    if (!editor) return;

    let wrapper =
      editor.children.length === 1 &&
      (editor.firstElementChild as HTMLElement)?.dataset?.rkBlock === 'true'
        ? (editor.firstElementChild as HTMLElement)
        : null;

    if (!wrapper) {
      wrapper = document.createElement('div');
      wrapper.dataset.rkBlock = 'true';
      while (editor.firstChild) {
        wrapper.appendChild(editor.firstChild);
      }
      if (!wrapper.innerHTML) wrapper.innerHTML = '<br>';
      editor.appendChild(wrapper);
    }

    if (val) wrapper.style[prop] = val;
    else wrapper.style.removeProperty(prop.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`));

    editor.focus();
    handleInput();
  };

  // Aplica estilo na seleção (ou no card todo se nada estiver selecionado)
  const applySmartStyle = (
    prop: 'fontFamily' | 'fontSize' | 'lineHeight' | 'letterSpacing',
    val: string,
    alwaysBlock: boolean = false
  ) => {
    const range = getActiveRangeInEditor();
    if (alwaysBlock || !range || range.collapsed) {
      applyRootStyle(prop, val);
      setActivePopover(null);
      return;
    }

    const span = document.createElement('span');
    if (val) span.style[prop] = val;
    const frag = range.extractContents();
    span.appendChild(frag);
    range.insertNode(span);

    const sel = window.getSelection();
    if (sel) {
      const nextRange = document.createRange();
      nextRange.selectNodeContents(span);
      sel.removeAllRanges();
      sel.addRange(nextRange);
    }

    editorRef.current?.focus();
    handleInput();
    setActivePopover(null);
  };

  // Aplica efeito visual (pílula, caixa de dica, código, destaque luminoso)
  const applyEffectClass = (className: string, isBlock: boolean = false) => {
    const editor = editorRef.current;
    if (!editor) return;
    const range = getActiveRangeInEditor();

    if (!range || range.collapsed) {
      if (isBlock) {
        editor.focus();
        document.execCommand(
          'insertHTML',
          false,
          `<div class="${className}">Destaque importante...</div><br>`
        );
        handleInput();
      } else {
        alert('Selecione um trecho do texto para aplicar este efeito.');
      }
      setActivePopover(null);
      return;
    }

    const el = document.createElement(isBlock ? 'div' : 'span');
    el.className = className;
    const frag = range.extractContents();
    el.appendChild(frag);
    range.insertNode(el);

    const sel = window.getSelection();
    if (sel) {
      const nextRange = document.createRange();
      nextRange.selectNodeContents(el);
      sel.removeAllRanges();
      sel.addRange(nextRange);
    }

    editor.focus();
    handleInput();
    setActivePopover(null);
  };

  // Transforma caixa do texto (MAIÚSCULAS / minúsculas / Capitalizar)
  const applyTextCase = (mode: 'upper' | 'lower' | 'title') => {
    const range = getActiveRangeInEditor();
    if (!range || range.collapsed) {
      alert('Selecione um trecho do texto para alterar maiúsculas/minúsculas.');
      setActivePopover(null);
      return;
    }
    const raw = range.toString();
    const transformed =
      mode === 'upper'
        ? raw.toUpperCase()
        : mode === 'lower'
        ? raw.toLowerCase()
        : raw.toLowerCase().replace(/(^|\s)\S/g, (l) => l.toUpperCase());

    document.execCommand('insertText', false, transformed);
    editorRef.current?.focus();
    handleInput();
    setActivePopover(null);
  };

  const applyFormat = (command: string, cmdValue: string = '') => {
    document.execCommand(command, false, cmdValue);
    editorRef.current?.focus();
    handleInput();
    setActivePopover(null);
  };

  const handleClearFormatting = () => {
    const editor = editorRef.current;
    if (!editor) return;
    const range = getActiveRangeInEditor();

    if (range && !range.collapsed) {
      document.execCommand('removeFormat');
      // Remove classes rk-tx-* da seleção se existir
      const plain = range.toString();
      if (plain && (range.commonAncestorContainer.parentElement?.className || '').includes('rk-tx-')) {
        document.execCommand('insertText', false, plain);
      }
    } else {
      // Sem seleção: limpa estilos globais do bloco raiz
      const first = editor.firstElementChild as HTMLElement | null;
      if (first?.dataset?.rkBlock === 'true') {
        first.removeAttribute('style');
      }
      document.execCommand('removeFormat');
    }

    editor.focus();
    handleInput();
    setActivePopover(null);
  };

  const btnCls =
    'p-1.5 rounded-lg transition-colors text-opaco hover:text-texto hover:bg-hover cursor-pointer shrink-0 flex items-center justify-center';
  const activeBtnCls =
    theme === 'light'
      ? 'bg-sky-100 text-sky-700'
      : 'bg-[#00a8e1]/20 text-[#00a8e1]';

  const ToolbarButtons = () => (
    <div className="rk-cr-toolbar-btns flex items-center gap-1 w-max shrink-0 px-1">
      <button type="button" onClick={() => applyFormat('bold')} className={btnCls} title="Negrito"><Bold size={15} /></button>
      <button type="button" onClick={() => applyFormat('italic')} className={btnCls} title="Itálico"><Italic size={15} /></button>
      <button type="button" onClick={() => applyFormat('underline')} className={btnCls} title="Sublinhado"><Underline size={15} /></button>
      <button type="button" onClick={() => applyFormat('strikeThrough')} className={btnCls} title="Tachado"><Strikethrough size={15} /></button>

      <div className="w-px h-4 mx-0.5 bg-borda shrink-0" />

      <button type="button" onClick={() => togglePopover('font')} className={`${btnCls} ${activePopover === 'font' ? activeBtnCls : ''}`} title="Fonte"><Type size={15} /></button>
      <button type="button" onClick={() => togglePopover('spacing')} className={`${btnCls} ${activePopover === 'spacing' ? activeBtnCls : ''}`} title="Tamanho & Espaçamento"><SlidersHorizontal size={15} /></button>
      <button type="button" onClick={() => togglePopover('align')} className={`${btnCls} ${activePopover === 'align' ? activeBtnCls : ''}`} title="Alinhamento"><AlignCenter size={15} /></button>

      <div className="w-px h-4 mx-0.5 bg-borda shrink-0" />

      <button type="button" onClick={() => togglePopover('color')} className={`${btnCls} ${activePopover === 'color' ? activeBtnCls : ''}`} title="Cor do Texto"><Palette size={15} /></button>
      <button type="button" onClick={() => togglePopover('highlight')} className={`${btnCls} ${activePopover === 'highlight' ? activeBtnCls : ''}`} title="Marca-texto"><Highlighter size={15} /></button>
      <button type="button" onClick={() => togglePopover('effects')} className={`${btnCls} ${activePopover === 'effects' ? activeBtnCls : ''}`} title="Efeitos de Texto"><Sparkles size={15} /></button>

      <div className="w-px h-4 mx-0.5 bg-borda shrink-0" />

      <button
        type="button"
        onClick={() => {
          saveCurrentSelection();
          fileInputRef.current?.click();
        }}
        className={`p-1.5 rounded-lg transition-colors cursor-pointer shrink-0 ${theme === 'light' ? 'text-sky-600 hover:text-sky-700 hover:bg-sky-50' : 'text-[#00a8e1] hover:text-sky-300 hover:bg-[#00a8e1]/10'}`}
        title="Inserir Imagem (ou use Ctrl+V no texto)"
      >
        <ImagePlus size={15} />
      </button>
      <button type="button" onClick={() => applyFormat('insertUnorderedList')} className={btnCls} title="Lista de Tópicos"><List size={15} /></button>
      <button type="button" onClick={() => applyFormat('insertOrderedList')} className={btnCls} title="Lista Numérica"><ListOrdered size={15} /></button>
      <button type="button" onClick={handleClearFormatting} className={`p-1.5 rounded-lg transition-colors cursor-pointer shrink-0 ${theme === 'light' ? 'text-red-600 hover:text-red-700 hover:bg-red-50' : 'text-red-400 hover:text-red-300 hover:bg-red-500/10'}`} title="Limpar Formatação"><Eraser size={15} /></button>

      <input type="file" accept="image/*" ref={fileInputRef} className="hidden" onChange={handleImageUpload} />
    </div>
  );

  const ActivePopoverPanel = () => {
    if (!activePopover) return null;

    const popWrapCls = `rk-cr-popover rk-cr-pop-menu absolute top-full left-1/2 -translate-x-1/2 mt-2 p-2.5 rounded-2xl z-[140] border shadow-2xl max-w-[calc(100vw-2.5rem)] animate-in fade-in zoom-in-95 duration-150 ${
      theme === 'light' ? 'bg-white border-borda text-texto' : 'bg-superficie border-borda text-texto'
    }`;

    if (activePopover === 'color') {
      return (
        <div className={`${popWrapCls} flex items-center gap-2`}>
          {[
            { label: 'Padrão', color: theme === 'light' ? '#111827' : '#ffffff' },
            { label: 'Azul', color: theme === 'light' ? '#0284c7' : '#38bdf8' },
            { label: 'Laranja', color: '#f97316' },
            { label: 'Amarelo', color: '#eab308' },
            { label: 'Verde', color: '#10b981' },
            { label: 'Vermelho', color: '#ef4444' },
            { label: 'Roxo', color: '#9333ea' },
            { label: 'Rosa', color: '#ec4899' },
          ].map((c) => (
            <button
              key={c.label}
              type="button"
              title={c.label}
              onClick={() => applyFormat('foreColor', c.color)}
              className="w-5 h-5 rounded-full border border-borda hover:scale-115 transition-transform cursor-pointer shadow-sm shrink-0"
              style={{ backgroundColor: c.color }}
            />
          ))}
        </div>
      );
    }

    if (activePopover === 'highlight') {
      return (
        <div className={`${popWrapCls} flex items-center gap-2`}>
          {[
            { bgDark: '#00a8e1', fgDark: '#ffffff', bgLight: '#38bdf8', fgLight: '#ffffff' },
            { bgDark: '#f97316', fgDark: '#ffffff', bgLight: '#f97316', fgLight: '#ffffff' },
            { bgDark: '#eab308', fgDark: '#000000', bgLight: '#fde047', fgLight: '#000000' },
            { bgDark: '#22c55e', fgDark: '#ffffff', bgLight: '#4ade80', fgLight: '#ffffff' },
            { bgDark: '#ef4444', fgDark: '#ffffff', bgLight: '#f87171', fgLight: '#ffffff' },
            { bgDark: '#a855f7', fgDark: '#ffffff', bgLight: '#c084fc', fgLight: '#ffffff' },
          ].map((h) => {
            const bg = theme === 'light' ? h.bgLight : h.bgDark;
            const fg = theme === 'light' ? h.fgLight : h.fgDark;
            return (
              <button
                key={bg}
                type="button"
                onClick={() => {
                  document.execCommand('backColor', false, bg);
                  if (h.bgDark === '#eab308') {
                    document.execCommand('foreColor', false, theme === 'light' ? '#111827' : '#000000');
                  }
                  editorRef.current?.focus();
                  handleInput();
                  setActivePopover(null);
                }}
                className="w-6 h-6 rounded-full border border-borda hover:scale-110 transition-transform flex items-center justify-center font-black text-[10px] cursor-pointer shadow-sm shrink-0"
                style={{ backgroundColor: bg, color: fg }}
              >
                A
              </button>
            );
          })}
        </div>
      );
    }

    if (activePopover === 'font') {
      return (
        <div className={`${popWrapCls} w-52 flex flex-col gap-1`}>
          <span className="text-[10px] font-black uppercase tracking-widest text-opaco px-2 pb-1">
            Família da Fonte
          </span>
          {FONT_OPTIONS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => applySmartStyle('fontFamily', f.value)}
              className="rk-cr-pop-item w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-bold hover:bg-hover transition-colors cursor-pointer"
              style={{ fontFamily: f.value || 'inherit' }}
            >
              {f.label}
            </button>
          ))}
        </div>
      );
    }

    if (activePopover === 'spacing') {
      return (
        <div className={`${popWrapCls} w-64 flex flex-col gap-2.5`}>
          <div>
            <span className="text-[10px] font-black uppercase tracking-widest text-opaco block mb-1.5 px-1">
              Tamanho do Texto
            </span>
            <div className="grid grid-cols-4 gap-1">
              {SIZE_OPTIONS.map((sz) => (
                <button
                  key={sz.label}
                  type="button"
                  title={sz.title}
                  onClick={() => applySmartStyle('fontSize', sz.value)}
                  className="rk-cr-pop-chip py-1.5 rounded-lg border border-borda text-xs font-black hover:bg-hover transition-colors cursor-pointer"
                >
                  {sz.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className="text-[10px] font-black uppercase tracking-widest text-opaco block mb-1.5 px-1">
              Espaçamento entre Linhas
            </span>
            <div className="grid grid-cols-3 gap-1">
              {LINE_HEIGHT_OPTIONS.map((lh) => (
                <button
                  key={lh.label}
                  type="button"
                  onClick={() => applySmartStyle('lineHeight', lh.value, true)}
                  className="rk-cr-pop-chip py-1.5 rounded-lg border border-borda text-[11px] font-bold hover:bg-hover transition-colors cursor-pointer"
                >
                  {lh.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className="text-[10px] font-black uppercase tracking-widest text-opaco block mb-1.5 px-1">
              Espaçamento entre Letras
            </span>
            <div className="grid grid-cols-3 gap-1">
              {LETTER_SPACING_OPTIONS.map((ls) => (
                <button
                  key={ls.label}
                  type="button"
                  onClick={() => applySmartStyle('letterSpacing', ls.value)}
                  className="rk-cr-pop-chip py-1.5 rounded-lg border border-borda text-[11px] font-bold hover:bg-hover transition-colors cursor-pointer"
                >
                  {ls.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      );
    }

    if (activePopover === 'align') {
      return (
        <div className={`${popWrapCls} flex items-center gap-1`}>
          <button type="button" onClick={() => applyFormat('justifyLeft')} className={btnCls} title="Alinhar à Esquerda"><AlignLeft size={16} /></button>
          <button type="button" onClick={() => applyFormat('justifyCenter')} className={btnCls} title="Centralizar"><AlignCenter size={16} /></button>
          <button type="button" onClick={() => applyFormat('justifyRight')} className={btnCls} title="Alinhar à Direita"><AlignRight size={16} /></button>
          <button type="button" onClick={() => applyFormat('justifyFull')} className={btnCls} title="Justificar"><AlignJustify size={16} /></button>
        </div>
      );
    }

    if (activePopover === 'effects') {
      return (
        <div className={`${popWrapCls} w-56 flex flex-col gap-1`}>
          <span className="text-[10px] font-black uppercase tracking-widest text-opaco px-2 pb-1">
            Efeitos & Destaques
          </span>
          <button type="button" onClick={() => applyEffectClass('rk-tx-badge', false)} className="rk-cr-pop-item w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-bold hover:bg-hover transition-colors cursor-pointer flex items-center justify-between">
            <span>Pílula de Destaque</span>
            <span className="rk-tx-badge text-[10px]">Tag</span>
          </button>
          <button type="button" onClick={() => applyEffectClass('rk-tx-callout', true)} className="rk-cr-pop-item w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-bold hover:bg-hover transition-colors cursor-pointer">
            Caixa de Dica / Lei
          </button>
          <button type="button" onClick={() => applyEffectClass('rk-tx-code', false)} className="rk-cr-pop-item w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-bold hover:bg-hover transition-colors cursor-pointer flex items-center justify-between">
            <span>Trecho Código / Art.</span>
            <span className="rk-tx-code text-[10px]">Art. 5º</span>
          </button>
          <button type="button" onClick={() => applyEffectClass('rk-tx-glow', false)} className="rk-cr-pop-item w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-bold hover:bg-hover transition-colors cursor-pointer">
            Sublinhado Luminoso
          </button>
          <div className="h-px bg-borda my-1" />
          <div className="grid grid-cols-3 gap-1">
            <button type="button" onClick={() => applyTextCase('upper')} className="rk-cr-pop-chip py-1 rounded-lg border border-borda text-[10px] font-black hover:bg-hover cursor-pointer" title="Tudo Maiúsculo">AA</button>
            <button type="button" onClick={() => applyTextCase('title')} className="rk-cr-pop-chip py-1 rounded-lg border border-borda text-[10px] font-black hover:bg-hover cursor-pointer" title="Iniciais Maiúsculas">Aa</button>
            <button type="button" onClick={() => applyTextCase('lower')} className="rk-cr-pop-chip py-1 rounded-lg border border-borda text-[10px] font-black hover:bg-hover cursor-pointer" title="Tudo Minúsculo">aa</button>
          </div>
        </div>
      );
    }

    return null;
  };

  const baseClasses = `rich-editor w-full bg-transparent border-none focus:outline-none hide-scrollbar text-left transition-colors text-texto ${className || ''}`;

  const modalUI = editingImage ? (
    <ImageEditorModal
      imageUrl={editingImage}
      theme={theme}
      onClose={() => {
        setEditingImage(null);
        setTargetImgToUpdate(null);
      }}
      onConfirm={handleCropConfirm}
    />
  ) : null;

  const uploadingBadgeUI = isUploadingImage ? (
    <div
      className={`absolute bottom-2.5 right-2.5 z-40 px-3 py-1.5 rounded-xl border text-[11px] font-bold flex items-center gap-2 shadow-lg pointer-events-none animate-in fade-in ${
        theme === 'light'
          ? 'bg-white/95 border-sky-200 text-sky-700'
          : 'bg-superficie/95 border-[#00a8e1]/40 text-[#00a8e1]'
      }`}
    >
      <Loader2 size={13} className="animate-spin shrink-0" />
      <span>Enviando imagem...</span>
    </div>
  ) : null;

  const imageMenuUI = selectedImg ? (
    <div
      onMouseDown={(e) => e.preventDefault()}
      className={`rk-cr-float-toolbar absolute z-50 ${variant === 'standard' ? 'top-12' : 'top-2'} left-1/2 -translate-x-1/2 flex items-center gap-1.5 p-1.5 rounded-xl shadow-2xl border transition-colors ${theme === 'light' ? 'bg-white border-sky-200' : 'bg-superficie border-[#00a8e1]/30'}`}
    >
      <button type="button" onClick={() => { selectedImg.style.float = 'left'; selectedImg.style.margin = '0 1rem 1rem 0'; handleInput(); }} className="p-1.5 rounded hover:bg-hover text-opaco hover:text-texto" title="Alinhar à Esquerda"><AlignLeft size={16} /></button>
      <button type="button" onClick={() => { selectedImg.style.float = 'none'; selectedImg.style.display = 'block'; selectedImg.style.margin = '1rem auto'; handleInput(); }} className="p-1.5 rounded hover:bg-hover text-opaco hover:text-texto" title="Centralizar"><AlignCenter size={16} /></button>
      <button type="button" onClick={() => { selectedImg.style.float = 'right'; selectedImg.style.margin = '0 0 1rem 1rem'; handleInput(); }} className="p-1.5 rounded hover:bg-hover text-opaco hover:text-texto" title="Alinhar à Direita"><AlignRight size={16} /></button>
      <div className="w-px h-4 mx-1 bg-borda" />
      <button type="button" onClick={() => { selectedImg.style.width = '50%'; handleInput(); }} className="p-1.5 rounded hover:bg-hover text-opaco hover:text-texto" title="Reduzir Tamanho (50%)"><Minimize2 size={16} /></button>
      <button type="button" onClick={() => { selectedImg.style.width = '100%'; handleInput(); }} className="p-1.5 rounded hover:bg-hover text-opaco hover:text-texto" title="Tamanho Real (100%)"><Maximize2 size={16} /></button>
      <div className="w-px h-4 mx-1 bg-borda" />
      <button type="button" onClick={() => { setTargetImgToUpdate(selectedImg); setEditingImage(selectedImg.src); }} className={`p-1.5 rounded transition-colors ${theme === 'light' ? 'text-sky-600 hover:bg-sky-50' : 'text-[#00a8e1] hover:bg-[#00a8e1]/10'}`} title="Re-cortar / Editar Imagem"><Edit2 size={16} /></button>
      <button type="button" onClick={() => { selectedImg.remove(); setSelectedImg(null); handleInput(); }} className="p-1.5 rounded text-red-500 hover:bg-red-500/10" title="Apagar"><Trash2 size={16} /></button>
    </div>
  ) : null;

  if (variant === 'standard') {
    return (
      <div className={`rk-cr-editor group relative border rounded-xl transition-all flex flex-col shadow-sm ${theme === 'light' ? 'bg-white border-borda' : 'bg-fundo border-borda'} ${focusColorClass}`}>
        {modalUI}
        {imageMenuUI}
        {uploadingBadgeUI}

        <div className="relative" onMouseDown={(e) => e.preventDefault()}>
          <div className={`rk-cr-toolbar-inline flex items-center overflow-x-auto rk-hide-scroll rounded-t-xl px-2 py-1.5 border-b opacity-75 group-focus-within:opacity-100 transition-opacity ${theme === 'light' ? 'bg-fundo border-borda' : 'bg-hover border-borda'}`}>
            <ToolbarButtons />
          </div>
          <ActivePopoverPanel />
        </div>

        <div
          ref={editorRef}
          onPaste={handlePaste}
          onClick={handleEditorClick}
          onKeyUp={saveCurrentSelection}
          onMouseUp={saveCurrentSelection}
          onInput={handleInput}
          onBlur={() => {
            saveCurrentSelection();
            handleInput();
          }}
          contentEditable
          suppressContentEditableWarning
          data-placeholder={placeholder}
          className={`${baseClasses} p-4`}
          style={{ minHeight }}
        />
      </div>
    );
  }

  if (variant === 'flashcard') {
    return (
      <div className="group relative flex flex-col w-full h-full pointer-events-auto">
        {modalUI}
        {imageMenuUI}
        {uploadingBadgeUI}

        <div
          className={`absolute -top-[52px] left-1/2 -translate-x-1/2 z-[110] w-max max-w-[calc(100vw-2.5rem)] transition-all duration-200 ${
            activePopover
              ? 'opacity-100 pointer-events-auto'
              : 'opacity-0 group-focus-within:opacity-100 pointer-events-none group-focus-within:pointer-events-auto'
          }`}
          onMouseDown={(e) => e.preventDefault()}
        >
          <div className={`rk-cr-float-toolbar backdrop-blur-md border rounded-xl shadow-lg px-1.5 py-1 overflow-x-auto rk-hide-scroll ${theme === 'light' ? 'bg-white/95 border-borda' : 'bg-superficie/95 border-borda'}`}>
            <ToolbarButtons />
          </div>
          <ActivePopoverPanel />
        </div>

        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              editorRef.current?.focus();
              saveCurrentSelection();
            }
          }}
          className="flex-1 overflow-y-auto rk-hide-scroll flex flex-col w-full cursor-text"
        >
          <div className="flex-1 min-h-0 pointer-events-none" />
          <div
            ref={editorRef}
            onPaste={handlePaste}
            onClick={handleEditorClick}
            onKeyUp={saveCurrentSelection}
            onMouseUp={saveCurrentSelection}
            onInput={handleInput}
            onBlur={() => {
              saveCurrentSelection();
              handleInput();
            }}
            contentEditable
            suppressContentEditableWarning
            data-placeholder={placeholder}
            className={`${baseClasses} shrink-0 relative z-10`}
            style={{ textAlign: 'center' }}
          />
          <div className="flex-1 min-h-0 pointer-events-none" />
        </div>
      </div>
    );
  }

  if (variant === 'inline') {
    return (
      <div className="group relative flex-1 flex flex-col justify-center min-w-0">
        {modalUI}
        {imageMenuUI}
        {uploadingBadgeUI}

        <div
          className={`absolute -top-12 right-0 md:right-auto md:left-1/2 md:-translate-x-1/2 z-[110] w-max max-w-[calc(100vw-3rem)] transition-all duration-200 ${
            activePopover
              ? 'opacity-100 pointer-events-auto'
              : 'opacity-0 group-focus-within:opacity-100 pointer-events-none group-focus-within:pointer-events-auto'
          }`}
          onMouseDown={(e) => e.preventDefault()}
        >
          <div className={`rk-cr-float-toolbar backdrop-blur-md border rounded-xl shadow-xl px-1.5 py-1 overflow-x-auto rk-hide-scroll ${theme === 'light' ? 'bg-white/95 border-borda' : 'bg-superficie/95 border-borda'}`}>
            <ToolbarButtons />
          </div>
          <ActivePopoverPanel />
        </div>

        <div
          ref={editorRef}
          onPaste={handlePaste}
          onClick={handleEditorClick}
          onKeyUp={saveCurrentSelection}
          onMouseUp={saveCurrentSelection}
          onInput={handleInput}
          onBlur={() => {
            saveCurrentSelection();
            handleInput();
          }}
          contentEditable
          suppressContentEditableWarning
          data-placeholder={placeholder}
          className={`${baseClasses} py-2 text-sm overflow-hidden break-words`}
        />
      </div>
    );
  }

  return null;
};

// ============================================================================
// COMPONENTE PRINCIPAL: STUDIO CREATOR
// ============================================================================
export default function StudioCreator({ initialContext, onExit, onOpenMindMap, onOpenNote, isOverlay = false, onSaved }: StudioCreatorProps) {
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const isLight = theme === 'light';

  // MÁGICA: FUNÇÃO DE SAÍDA SEGURA E DO ESCUDO PROTETOR
  const handleSafeClose = useCallback(() => {
    if (!isOverlay) {
      document.body.classList.remove('global-modal-open');
    }
    onExit();
  }, [onExit, isOverlay]);

  const [type, setType] = useState('multiple_choice');
  const [prompt, setPrompt] = useState('');
  const [options, setOptions] = useState<string[]>(['', '', '', '', '']);
  const [correctOption, setCorrectOption] = useState<number>(0);
  const [explanation, setExplanation] = useState('');
  
  const [front, setFront] = useState('');
  const [back, setBack] = useState('');
  const [isFlipped, setIsFlipped] = useState(false);

  const [isLoading, setIsLoading] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  const [isEditing, setIsEditing] = useState(false);

  // === MINI-NOB INTEGRADO AO ESTÚDIO ===
  const [nobBusyAction, setNobBusyAction] = useState<
    null | 'comment' | 'polish_prompt' | 'to_flashcard' | 'fc_back' | 'fc_polish'
  >(null);
  const [nobFlashcardToast, setNobFlashcardToast] = useState<string | null>(null);

  const getActiveNobProvider = () => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('reino_nob_provider_v1');
      if (saved && ['gemini', 'gemini_lite', 'openai', 'groq'].includes(saved)) {
        return saved as 'gemini' | 'gemini_lite' | 'openai' | 'groq';
      }
    }
    return loadNobVoicePreferences().provider || 'gemini';
  };

  const guardStudioImages = (originalHtml: string, refinedHtml: string): string => {
    const origImgs = (originalHtml || '').match(/<img\b/gi)?.length || 0;
    const nextImgs = (refinedHtml || '').match(/<img\b/gi)?.length || 0;
    if (origImgs > 0 && nextImgs < origImgs) return originalHtml;
    return refinedHtml.trim() || originalHtml;
  };

  const stripPlainText = (html: string) =>
    String(html || '')
      .replace(/<[^>]*>/g, ' ')
      .replace(/&nbsp;/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  const handleNobGenerateComment = async () => {
    const cleanPrompt = stripPlainText(prompt);
    if (!cleanPrompt) {
      alert('Digite o enunciado da questão antes de gerar o comentário.');
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      alert('Você está offline. Conecte-se à internet para usar o NOB.');
      return;
    }

    setNobBusyAction('comment');
    try {
      const isTF = type === 'true_false';
      const gabarito = isTF
        ? correctOption === 0
          ? 'Certo'
          : 'Errado'
        : String.fromCharCode(65 + correctOption);

      const optsBlock = isTF
        ? ''
        : `\nAlternativas:\n${options
            .map((o, i) => `${String.fromCharCode(65 + i)}) ${stripPlainText(o)}`)
            .filter((line) => line.length > 3)
            .join('\n')}`;

      const aiPrompt = `Atue como professor especialista em concursos públicos. Gere um comentário didático, objetivo e de alto rendimento para a questão abaixo, respeitando RIGOROSAMENTE o gabarito oficial informado.
- Use HTML limpo (<p>, <strong>, <mark>, <ul>, <li>).
- NÃO use LaTeX ($...$) para números simples ou porcentagens comuns.
- Retorne EXCLUSIVAMENTE o HTML do comentário, sem crases nem introduções.

Tipo: ${isTF ? 'Certo ou Errado' : 'Múltipla Escolha'}
Enunciado: ${cleanPrompt}${optsBlock}
Gabarito oficial: ${gabarito}`;

      const raw = await requestNobTextCompletion({
        prompt: aiPrompt,
        provider: getActiveNobProvider(),
        contextName: 'Estúdio NOB',
        temperature: 0.3,
        maxOutputTokens: 900,
      });

      const cleaned = raw.replace(/```html/gi, '').replace(/```/g, '').trim();
      if (cleaned) {
        setExplanation((prev) => guardStudioImages(prev, cleaned));
      }
    } catch (err: any) {
      alert(`Falha ao gerar comentário: ${err?.message || 'Erro de conexão.'}`);
    } finally {
      setNobBusyAction(null);
    }
  };

  const handleNobPolishPrompt = async () => {
    const cleanPrompt = stripPlainText(prompt);
    if (!cleanPrompt) {
      alert('Digite o enunciado antes de polir com o NOB.');
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      alert('Você está offline. Conecte-se à internet para usar o NOB.');
      return;
    }

    setNobBusyAction('polish_prompt');
    try {
      const aiPrompt = `Revise a ortografia, clareza e formatação visual do enunciado abaixo SEM alterar o sentido nem o gabarito.
- PRESERVE 100% de qualquer tag <img ...> exatamente onde está.
- Use <strong> em termos-chave ("INCORRETO", "EXCETO", prazos, palavras absolutas).
- Se houver itens romanos (I., II., III.), separe cada um com <br/>.
- NÃO use LaTeX ($...$) para números simples.
- Retorne EXCLUSIVAMENTE o HTML refinado, sem crases nem explicações.

Enunciado atual:
${prompt}`;

      const raw = await requestNobTextCompletion({
        prompt: aiPrompt,
        provider: getActiveNobProvider(),
        contextName: 'Estúdio NOB',
        temperature: 0.25,
        maxOutputTokens: 1000,
      });

      const cleaned = raw.replace(/```html/gi, '').replace(/```/g, '').trim();
      if (cleaned) {
        setPrompt((prev) => guardStudioImages(prev, cleaned));
      }
    } catch (err: any) {
      alert(`Falha ao polir enunciado: ${err?.message || 'Erro de conexão.'}`);
    } finally {
      setNobBusyAction(null);
    }
  };

  const handleNobExtractFlashcard = async () => {
    const cleanPrompt = stripPlainText(prompt);
    if (!cleanPrompt) {
      alert('Digite o enunciado da questão antes de extrair um flashcard.');
      return;
    }
    if (!isEditing && destMode === 'tracks' && !selectedDiscipline) {
      alert('Selecione a Disciplina de destino antes de salvar o flashcard.');
      return;
    }
    if (!isEditing && destMode === 'notebooks' && !selectedNotebook) {
      alert('Selecione o Caderno de destino antes de salvar o flashcard.');
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      alert('Você está offline. Conecte-se à internet para usar o NOB.');
      return;
    }

    setNobBusyAction('to_flashcard');
    try {
      const isTF = type === 'true_false';
      const gabarito = isTF
        ? correctOption === 0
          ? 'Certo'
          : 'Errado'
        : String.fromCharCode(65 + correctOption);
      const cleanExp = stripPlainText(explanation);

      const aiPrompt = `Transforme a questão abaixo em 1 flashcard curto, direto e de altíssimo rendimento para memorização ativa.
Use HTML limpo (<strong>, <mark>) e NÃO use LaTeX em números comuns.
Retorne EXCLUSIVAMENTE JSON válido: {"front":"Pergunta objetiva","back":"Resposta concisa"}

Enunciado: ${cleanPrompt}
Gabarito: ${gabarito}
Comentário: ${cleanExp || 'Não informado'}`;

      const raw = await requestNobTextCompletion({
        prompt: aiPrompt,
        provider: getActiveNobProvider(),
        contextName: 'Estúdio NOB',
        temperature: 0.3,
        maxOutputTokens: 500,
      });

      const parsed = extractJsonObjectFromLlm(raw);
      if (!parsed?.front || !parsed?.back) {
        throw new Error('O NOB não retornou Frente e Verso válidos.');
      }

      let targetDiscId =
        selectedDiscipline || initialContext?.disciplineId || initialContext?.fileData?.discipline_id || null;
      let targetTopicId =
        selectedTopic || initialContext?.topicId || initialContext?.fileData?.topic_id || null;
      const targetNotebookId =
        destMode === 'notebooks' ? (selectedSubNotebook || selectedNotebook || null) : null;

      if (isEditing && !targetDiscId && !targetNotebookId && initialContext?.fileId) {
        const origRec: any = await database.get('questions').find(initialContext.fileId).catch(() => null);
        if (origRec) {
          targetDiscId = origRec.disciplineId || origRec._raw?.discipline_id || null;
          targetTopicId = origRec.topicId || origRec._raw?.topic_id || null;
        }
      }

      await database.write(async () => {
        const rec = await database.get('questions').create((q: any) => {
          q.type = 'flashcard';
          q.disciplineId = targetNotebookId ? null : targetDiscId;
          q.topicId = targetNotebookId ? null : targetTopicId;
          q.content = JSON.stringify({
            type: 'flashcard',
            front: String(parsed.front).trim(),
            back: String(parsed.back).trim(),
          });
          q.metadata = JSON.stringify({
            source: 'NOB Studio Extractor',
            created_at: new Date().toISOString(),
          });
        });

        await database.get('flashcard_reviews').create((r: any) => {
          r.itemId = rec.id;
          r.difficulty = 0;
          r.stability = 0;
          r.reps = 0;
          r.lapses = 0;
          r.lastReview = Date.now();
          r.nextReview = Date.now();
        });

        if (targetNotebookId) {
          await database.get('notebook_items').create((ni: any) => {
            ni.notebookId = targetNotebookId;
            ni.itemId = rec.id;
          });
        }
      });

      setNobFlashcardToast('Flashcard salvo na pasta!');
      setTimeout(() => setNobFlashcardToast(null), 3200);
    } catch (err: any) {
      alert(`Falha ao criar flashcard: ${err?.message || 'Erro de conexão.'}`);
    } finally {
      setNobBusyAction(null);
    }
  };

  const handleNobGenerateFlashcardBack = async () => {
    const cleanFront = stripPlainText(front);
    if (!cleanFront) {
      alert('Digite a Frente (pergunta/termo) do flashcard primeiro.');
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      alert('Você está offline. Conecte-se à internet para usar o NOB.');
      return;
    }

    setNobBusyAction('fc_back');
    try {
      const aiPrompt = `Crie o VERSO (resposta concisa, direta e memorável para concursos) do flashcard abaixo.
- Use HTML limpo (<strong>, <mark>, <ul><li> se necessário).
- NÃO use LaTeX em números comuns.
- Retorne EXCLUSIVAMENTE o HTML do verso, sem crases nem introduções.

Frente do flashcard: ${cleanFront}`;

      const raw = await requestNobTextCompletion({
        prompt: aiPrompt,
        provider: getActiveNobProvider(),
        contextName: 'Estúdio NOB',
        temperature: 0.3,
        maxOutputTokens: 500,
      });

      const cleaned = raw.replace(/```html/gi, '').replace(/```/g, '').trim();
      if (cleaned) {
        setBack((prev) => guardStudioImages(prev, cleaned));
        setIsFlipped(true);
      }
    } catch (err: any) {
      alert(`Falha ao gerar verso: ${err?.message || 'Erro de conexão.'}`);
    } finally {
      setNobBusyAction(null);
    }
  };

  const handleNobPolishFlashcard = async () => {
    if (!stripPlainText(front) && !stripPlainText(back)) {
      alert('Preencha a frente ou o verso antes de polir o flashcard.');
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      alert('Você está offline. Conecte-se à internet para usar o NOB.');
      return;
    }

    setNobBusyAction('fc_polish');
    try {
      const aiPrompt = `Revise a ortografia, objetividade e destaques visuais (<strong>, <mark>) deste flashcard sem perder nenhuma tag <img ...> existente.
NÃO use LaTeX em números comuns.
Retorne EXCLUSIVAMENTE JSON válido: {"front":"...","back":"..."}

Frente atual: ${front}
Verso atual: ${back}`;

      const raw = await requestNobTextCompletion({
        prompt: aiPrompt,
        provider: getActiveNobProvider(),
        contextName: 'Estúdio NOB',
        temperature: 0.25,
        maxOutputTokens: 800,
      });

      const parsed = extractJsonObjectFromLlm(raw);
      if (typeof parsed?.front === 'string') {
        setFront((prev) => guardStudioImages(prev, parsed.front));
      }
      if (typeof parsed?.back === 'string') {
        setBack((prev) => guardStudioImages(prev, parsed.back));
      }
    } catch (err: any) {
      alert(`Falha ao polir flashcard: ${err?.message || 'Erro de conexão.'}`);
    } finally {
      setNobBusyAction(null);
    }
  };

  const [tracks, setTracks] = useState<any[]>([]);
  const [disciplines, setDisciplines] = useState<any[]>([]);
  const [topics, setTopics] = useState<any[]>([]);

  const [selectedTrack, setSelectedTrack] = useState<string>('');
  const [selectedDiscipline, setSelectedDiscipline] = useState<string>('');
  const [selectedTopic, setSelectedTopic] = useState<string>('');
  
  // === NOVOS ESTADOS PARA SUPORTE A CADERNOS ===
  const [destMode, setDestMode] = useState<'tracks' | 'notebooks'>('tracks');
  const [notebooks, setNotebooks] = useState<any[]>([]);
  const [subNotebooks, setSubNotebooks] = useState<any[]>([]);
  const [selectedNotebook, setSelectedNotebook] = useState<string>('');
  const [selectedSubNotebook, setSelectedSubNotebook] = useState<string>('');

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const savedTheme = localStorage.getItem('reino_theme') as 'dark' | 'light';
    if (savedTheme) setTheme(savedTheme);

    const handleThemeEvent = (e: Event) => {
      const detail = (e as CustomEvent<{ basePolarity?: 'dark' | 'light' }>).detail;
      if (detail?.basePolarity) setTheme(detail.basePolarity);
    };
    window.addEventListener('reino_system_theme_updated', handleThemeEvent);
    return () => window.removeEventListener('reino_system_theme_updated', handleThemeEvent);
  }, []);

  // =========================================================================
  // MÁGICA: INTERCEPTA O GESTO DE VOLTAR DO ANDROID (SEM LIXO NO HISTÓRICO)
  // =========================================================================
  useEffect(() => {
    // Ativa o escudo protetor do Dashboard
    document.body.classList.add('global-modal-open');
    
    // Navegador (Consome o popstate do Dashboard que logo será reposto)
    const handlePopState = () => {
      handleSafeClose();
    };
    window.addEventListener('popstate', handlePopState);

    // Nativo Capacitor
    let nativeListener: any = null;
    const setupNativeBack = async () => {
      try {
        const { App } = await import('@capacitor/app');
        nativeListener = await App.addListener('backButton', () => {
          handleSafeClose(); 
        });
      } catch (err) { }
    };
    setupNativeBack();

    return () => {
      if (!isOverlay) {
        document.body.classList.remove('global-modal-open');
      }
      window.removeEventListener('popstate', handlePopState);
      if (nativeListener) nativeListener.remove();
    };
  }, [handleSafeClose, isOverlay]);

  // === CIRURGIA 1: Carregando Trilhas do Banco Local (Com Deep Sort Alfanumérico) ===
  useEffect(() => {
    async function loadTracks() {
      try {
        const data = await database.get('tracks').query().fetch();
        setTracks(data.map((t: any) => ({ id: t.id, name: t.name })).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })));
      } catch (err) { console.error(err); }
    }
    loadTracks();

    if (initialContext) {
      let currentType = initialContext.type;

      if (initialContext.mode === 'edit' && initialContext.fileData) {
        setIsEditing(true);
        const data = initialContext.fileData.content;
        
        currentType = initialContext.fileData.type; 
        setType(currentType);
        
        if (currentType === 'multiple_choice') {
          setPrompt(data.prompt || '');
          const opts = data.options?.map((o: any) => o.text) || [];
          while (opts.length < 5) opts.push('');
          setOptions(opts);
          const correctIdx = data.options?.findIndex((o: any) => o.id === data.correct_answer?.[0]);
          setCorrectOption(correctIdx !== -1 ? correctIdx : 0);
          setExplanation(data.explanation || '');
        } 
        else if (currentType === 'true_false') {
          setPrompt(data.prompt || '');
          setCorrectOption(data.correct_answer?.[0] === 'C' ? 0 : 1);
          setExplanation(data.explanation || '');
        } 
        else if (currentType === 'flashcard') {
          setFront(data.front || '');
          setBack(data.back || '');
        }
      } else {
        setType(currentType);
      }

      if (initialContext.trackId) setSelectedTrack(initialContext.trackId);
      if (initialContext.disciplineId) setSelectedDiscipline(initialContext.disciplineId);
      if (initialContext.topicId) setSelectedTopic(initialContext.topicId);
    }
  }, [initialContext]);

  // === CIRURGIA 2: Carregando Disciplinas do Banco Local (Com Deep Sort Alfanumérico) ===
  useEffect(() => {
    async function loadDisciplines() {
      if (!selectedTrack) { setDisciplines([]); return; }
      try {
        const data = await database.get('disciplines').query(Q.where('track_id', selectedTrack)).fetch();
        setDisciplines(data.map((d: any) => ({ id: d.id, name: d.name })).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })));
      } catch (err) { console.error(err); }
    }
    loadDisciplines();
  }, [selectedTrack]);

  // === CIRURGIA 3: Carregando Assuntos do Banco Local (Com Deep Sort Alfanumérico) ===
  useEffect(() => {
    async function loadTopics() {
      if (!selectedDiscipline) { setTopics([]); return; }
      try {
        const data = await database.get('topics').query(Q.where('discipline_id', selectedDiscipline)).fetch();
        setTopics(data.map((t: any) => ({ id: t.id, name: t.name })).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })));
      } catch (err) { console.error(err); }
    }
    loadTopics();
  }, [selectedDiscipline]);

  const handleCreateVisualMap = async () => {
    setIsLoading(true);
    if (destMode === 'tracks' && !selectedDiscipline) { alert("Selecione a Trilha e a Disciplina!"); setIsLoading(false); return; } else if (destMode === 'notebooks' && !selectedNotebook) { alert("Selecione o Caderno de destino!"); setIsLoading(false); return; }
    
    try {
      const lines = (explanation || '').split('\n'); 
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
      const levelTracking: { id: string, level: number }[] = [];

      const X_SPACING = 350; 
      let currentY = 100;

      parsedData.forEach((data, index) => {
        const { level, label } = data;
        if (!label) return;

        const nodeId = `node_${Date.now()}_${index}`;
        const color = level === 0 ? 'yellow' : 'blue';
        const shape = level === 0 ? 'circle' : 'rectangle';
        const fontSize = level === 0 ? 18 : 14;
        const isBold = level === 0 ? true : false;

        const labelLines = label.split('\n');
        const maxLineLength = Math.max(...labelLines.map(l => l.length));
        const estimatedWidth = Math.max(160, Math.min(400, maxLineLength * (fontSize * 0.65) + 40));
        const estimatedHeight = Math.max(60, labelLines.length * (fontSize * 1.5) + 50);

        newNodes.push({
          id: nodeId,
          type: 'custom',
          position: { x: level * X_SPACING + 100, y: currentY },
          data: { label, color, shape, fontSize, isTransparent: false, borderThickness: '2', isBold, isItalic: false, textAlign: 'center' },
          style: { width: estimatedWidth, height: estimatedHeight }
        });

        currentY += estimatedHeight + 50;

        if (level > 0) {
          for (let i = levelTracking.length - 1; i >= 0; i--) {
            if (levelTracking[i].level < level) {
              newEdges.push({
                id: `e-${levelTracking[i].id}-${nodeId}`,
                source: levelTracking[i].id,
                sourceHandle: 'right', 
                target: nodeId,
                targetHandle: 'left',
                type: 'smoothstep', 
                animated: true,
                style: { stroke: isLight ? '#0ea5e9' : '#8197a4', strokeWidth: 2 }
              });
              break;
            }
          }
        }
        levelTracking.push({ id: nodeId, level });
      });

      // === CIRURGIA 4: Criando Mapa Mental no SQLite ===
      let newId = '';
  await database.write(async () => {
    const newMindmap = await database.get('questions').create((q: any) => {
      q.type = 'mindmap';
      q.name = prompt || 'Novo Mapa Mental';
      q.content = { 
        type: 'mindmap', 
        prompt: prompt || 'Novo Mapa Mental', 
        rawText: explanation || '', 
        nodes: newNodes,
        edges: newEdges,
        edgeStyle: 'smoothstep'
      };
      q.disciplineId = destMode === 'tracks' ? selectedDiscipline : null;
      q.topicId = destMode === 'tracks' ? (selectedTopic || null) : null;
      q.metadata = { created_at: new Date().toISOString() };
    });
    newId = newMindmap.id;

    // Se for Caderno, salva o link!
    if (destMode === 'notebooks') {
        await database.get('notebook_items').create((ni: any) => {
            ni.notebookId = selectedSubNotebook || selectedNotebook;
            ni.itemId = newId;
        });
    }
  });
      
      if (onOpenMindMap && newId) {
        onOpenMindMap(newId);
      }
    } catch (err: any) {
      alert("Erro: " + err.message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSave = async () => {
    setIsLoading(true);
    let payloadContent: any = {};
    const targetDiscipline = selectedDiscipline || null;
    const targetTopic = selectedTopic || null;

    if (!isEditing) {
    if (destMode === 'tracks' && !selectedDiscipline) {
        alert("Selecione pelo menos a Trilha e a Disciplina onde o arquivo será salvo!");
        setIsLoading(false); return;
    }
    if (destMode === 'notebooks' && !selectedNotebook) {
        alert("Selecione pelo menos o Caderno principal onde o arquivo será salvo!");
        setIsLoading(false); return;
    }
}

    // Nova função inteligente para verificar se há conteúdo (Texto OU Imagem)
    const hasContent = (html: string) => {
      if (!html) return false;
      if (html.includes('<img')) return true; // Considera válido imediatamente se tiver uma imagem
      return html.replace(/<[^>]*>?/gm, '').replace(/&nbsp;/g, '').trim().length > 0;
    };
    
    // Mantém o stripHTML para gerar o itemName (título limpo) na base de dados
    const stripHTML = (html: string) => html ? html.replace(/<[^>]*>?/gm, '').trim() : '';
    let itemName = ''; 

    if (type === 'multiple_choice') {
      const validOptions = options.map((opt, i) => ({ id: String.fromCharCode(65 + i), text: opt })).filter(o => hasContent(o.text));
      if (!hasContent(prompt) || validOptions.length < 2) {
        alert("Preencha o enunciado (texto ou imagem) e pelo menos 2 alternativas válidas.");
        setIsLoading(false); return;
      }
      payloadContent = { type: 'multiple_choice', prompt, options: validOptions, correct_answer: [String.fromCharCode(65 + correctOption)], explanation };
    } else if (type === 'true_false') {
      if (!hasContent(prompt)) { alert("Preencha o enunciado com texto ou imagem."); setIsLoading(false); return; }
      payloadContent = { type: 'true_false', prompt, options: [{ id: 'C', text: 'Certo' }, { id: 'E', text: 'Errado' }], correct_answer: [correctOption === 0 ? 'C' : 'E'], explanation };
    } else if (type === 'flashcard') {
      if (!hasContent(front) || !hasContent(back)) { alert("Preencha a frente e o verso (texto ou imagem)."); setIsLoading(false); return; }
      payloadContent = { type: 'flashcard', front, back };
    } else if (type === 'mindmap') {
      if (!hasContent(prompt) || !hasContent(explanation)) { 
        alert("Preencha o Título do mapa e a Estrutura de Tópicos."); 
        setIsLoading(false); return; 
      }
      payloadContent = { type: 'mindmap', prompt: prompt, rawText: explanation };
      itemName = stripHTML(prompt) || 'Mapa Mental sem título'; // Fallback se for só imagem
    } else if (type === 'note') {
      if (!hasContent(prompt)) { 
        alert("Sua Nota precisa de um título."); 
        setIsLoading(false); return; 
      }
      payloadContent = { type: 'note', title: prompt, rawText: '' };
      itemName = stripHTML(prompt) || 'Nota de Estudo'; // Fallback
    }

    try {
      // === CIRURGIA 5: Salvando ou Editando Item no Banco Local ===
      let createdId = '';
  await database.write(async () => {
    if (isEditing) {
      const recordToUpdate = await database.get('questions').find(initialContext.fileId);
      await recordToUpdate.update((q: any) => {
        q.content = JSON.stringify(payloadContent);
        if (type === 'mindmap' || type === 'note') q.name = itemName;
      });
    } else {
      const newRecord = await database.get('questions').create((q: any) => {
        q.type = type;
        q.content = JSON.stringify(payloadContent);
        q.disciplineId = destMode === 'tracks' ? selectedDiscipline : null;
        q.topicId = destMode === 'tracks' ? (selectedTopic || null) : null;
        q.metadata = JSON.stringify({ created_at: new Date().toISOString() });
        if (type === 'mindmap' || type === 'note') q.name = itemName;
      });
      createdId = newRecord.id;

      if (destMode === 'notebooks') {
        await database.get('notebook_items').create((ni: any) => {
            ni.notebookId = selectedSubNotebook || selectedNotebook;
            ni.itemId = createdId;
        });
      }
    }
  });

      if (!isEditing && type === 'note' && onOpenNote && createdId) {
        onOpenNote(createdId);
        setIsLoading(false);
        return;
      }
      
      setIsSaved(true);
      if (isEditing && onSaved) {
        setTimeout(() => {
          setIsSaved(false);
          onSaved(payloadContent);
        }, 350);
        return;
      }
      setTimeout(() => { 
        setIsSaved(false); 
        if (type === 'flashcard') { setFront(''); setBack(''); setIsFlipped(false); }
        else if (type === 'mindmap') { setPrompt(''); setExplanation(''); }
        else if (type === 'note') { setPrompt(''); }
        else { setPrompt(''); setExplanation(''); setOptions(['', '', '', '', '']); setCorrectOption(0); }
      }, 1500);
    } catch (err: any) { alert("Erro ao salvar no banco de dados: " + err.message); } 
    finally { setIsLoading(false); }
  };

  // === CIRURGIA 3.1: Carregando Cadernos do Banco Local ===
  useEffect(() => {
    async function loadNotebooks() {
      if (destMode !== 'notebooks') return;
      try {
        const data = await database.get('notebooks').query(Q.where('parent_id', null)).fetch();
        setNotebooks(data.map((n: any) => ({ id: n.id, name: n.name })).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })));
      } catch (err) { console.error(err); }
    }
    loadNotebooks();
  }, [destMode]);

  useEffect(() => {
    async function loadSubNotebooks() {
      if (!selectedNotebook) { setSubNotebooks([]); return; }
      try {
        const data = await database.get('notebooks').query(Q.where('parent_id', selectedNotebook)).fetch();
        setSubNotebooks(data.map((n: any) => ({ id: n.id, name: n.name })).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })));
      } catch (err) { console.error(err); }
    }
    loadSubNotebooks();
  }, [selectedNotebook]);

  // ==========================================
  // VARIÁVEIS INTELIGENTES DE TEMA E GRADIENTES
  // ==========================================
  const isMC = type === 'multiple_choice' || type === 'true_false';
  const isFC = type === 'flashcard';
  const isMM = type === 'mindmap';
  const isNT = type === 'note';

  const brandText = isFC ? (isLight ? 'text-orange-600' : 'text-orange-500') :
                    isMM ? (isLight ? 'text-amber-600' : 'text-yellow-500') :
                    isNT ? (isLight ? 'text-emerald-600' : 'text-emerald-500') :
                    (isLight ? 'text-sky-600' : 'text-[#00a8e1]');

  const brandBg = isFC ? (isLight ? 'bg-orange-600' : 'bg-orange-500') :
                  isMM ? (isLight ? 'bg-amber-500' : 'bg-yellow-500') :
                  isNT ? (isLight ? 'bg-emerald-600' : 'bg-emerald-500') :
                  (isLight ? 'bg-sky-600' : 'bg-[#00a8e1]');

  const brandBgHover = isFC ? (isLight ? 'hover:bg-orange-700' : 'hover:bg-orange-400') :
                       isMM ? (isLight ? 'hover:bg-amber-600' : 'hover:bg-yellow-400') :
                       isNT ? (isLight ? 'hover:bg-emerald-700' : 'hover:bg-emerald-400') :
                       (isLight ? 'hover:bg-sky-700' : 'hover:bg-sky-400');

  const brandLightBg = isFC ? (isLight ? 'bg-orange-50 text-orange-700' : 'bg-orange-500/10 text-orange-500') :
                       isMM ? (isLight ? 'bg-amber-50 text-amber-700' : 'bg-yellow-500/10 text-yellow-500') :
                       isNT ? (isLight ? 'bg-emerald-50 text-emerald-700' : 'bg-emerald-500/10 text-emerald-500') :
                       (isLight ? 'bg-sky-50 text-sky-700' : 'bg-[#00a8e1]/10 text-[#00a8e1]');

  const brandBorderFocus = isFC ? (isLight ? 'focus-within:border-orange-500 focus:border-orange-500' : 'focus-within:border-orange-500 focus:border-orange-500') :
                           isMM ? (isLight ? 'focus-within:border-amber-500 focus:border-amber-500' : 'focus-within:border-yellow-500 focus:border-yellow-500') :
                           isNT ? (isLight ? 'focus-within:border-emerald-500 focus:border-emerald-500' : 'focus-within:border-emerald-500 focus:border-emerald-500') :
                           (isLight ? 'focus-within:border-sky-500 focus:border-sky-500' : 'focus-within:border-[#00a8e1] focus:border-[#00a8e1]');

  const brandHeaderBg = isFC ? (isLight ? 'bg-gradient-to-r from-orange-100/80 to-transparent' : 'bg-gradient-to-r from-orange-500/10 to-transparent') :
                        isMM ? (isLight ? 'bg-gradient-to-r from-amber-100/80 to-transparent' : 'bg-gradient-to-r from-yellow-500/10 to-transparent') :
                        isNT ? (isLight ? 'bg-gradient-to-r from-emerald-100/80 to-transparent' : 'bg-gradient-to-r from-emerald-500/10 to-transparent') :
                        (isLight ? 'bg-gradient-to-r from-sky-100/80 to-transparent' : 'bg-gradient-to-r from-[#00a8e1]/10 to-transparent');

  const brandHeaderBorder = isFC ? (isLight ? 'border-orange-200/60' : 'border-borda') :
                            isMM ? (isLight ? 'border-amber-200/60' : 'border-borda') :
                            isNT ? (isLight ? 'border-emerald-200/60' : 'border-borda') :
                            (isLight ? 'border-sky-200/60' : 'border-borda');

  const brandIconContainer = isLight ? `bg-white border border-borda/50 shadow-sm ${brandText}` : brandLightBg;

  return (
    <div className={`rk-cr-root flex flex-col h-[100dvh] w-screen font-sans overflow-hidden relative transition-colors duration-300 ${isLight ? 'bg-fundo text-texto' : 'bg-fundo text-texto'}`}>
      
      <style dangerouslySetInnerHTML={{__html: `
        .perspective-1000 { perspective: 1000px; }
        .transform-style-3d { transform-style: preserve-3d; }
        .backface-hidden { backface-visibility: hidden; }
        .rotate-y-180 { transform: rotateY(180deg); }
        .hide-scrollbar::-webkit-scrollbar { display: none; }
        .hide-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
        
        .rich-editor:empty:before {
          content: attr(data-placeholder);
          color: var(--color-opaco);
          opacity: 0.7;
          pointer-events: none;
          display: block;
        }
        .rich-editor ul {
          list-style-type: disc !important;
          padding-left: 1.5rem !important;
          margin-top: 0.5rem;
          margin-bottom: 0.5rem;
        }
        .rich-editor ol {
          list-style-type: decimal !important;
          padding-left: 1.5rem !important;
          margin-top: 0.5rem;
          margin-bottom: 0.5rem;
        }
        .rich-editor b, .rich-editor strong { font-weight: 800 !important; }
        .rich-editor i, .rich-editor em { font-style: italic !important; }
        .rich-editor u { text-decoration: underline !important; }
        .rich-editor strike { text-decoration: line-through !important; }
        
        /* MÁGICA: Blindagem Responsiva de Imagens */
        .rich-editor img {
          max-width: 100%;
          height: auto;
          border-radius: 8px;
          margin: 1rem auto;
          display: block;
          box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -1px rgba(0, 0, 0, 0.06);
          border: 1px solid var(--color-borda);
        }
      `}} />

      {/* CABEÇALHO CONTEXTUAL RESPONSIVO */}
      <header className={`rk-page-header relative p-3.5 md:p-5 md:px-10 border-b flex items-center justify-between shrink-0 transition-colors duration-300 ${brandHeaderBg} ${brandHeaderBorder}`}>
        
        <div className="flex-1 flex justify-start z-20">
          <button type="button" onClick={handleSafeClose} className={`rk-pl-back-btn flex items-center justify-center w-9 h-9 md:w-10 md:h-10 rounded-xl transition-all cursor-pointer border ${isLight ? 'text-opaco hover:text-texto bg-white/80 hover:bg-white border-borda shadow-sm' : 'text-opaco hover:text-texto bg-hover hover:bg-borda border-white/10'}`} title="Voltar" aria-label="Voltar">
            <ArrowLeft size={19} />
          </button>
        </div>
        
        <div className="absolute left-1/2 -translate-x-1/2 flex items-center justify-center pointer-events-none z-10 w-max gap-2 md:gap-3">
          <div
            data-kind={isFC ? 'flashcard' : isMM ? 'mindmap' : isNT ? 'note' : 'question'}
            className={`rk-cr-brand-icon w-8 h-8 md:w-10 md:h-10 rounded-xl flex items-center justify-center transition-colors ${brandIconContainer}`}
          >
            {type === 'flashcard' ? <Zap className="w-4 h-4 md:w-5 md:h-5" /> : type === 'mindmap' ? <Network className="w-4 h-4 md:w-5 md:h-5" /> : type === 'note' ? <BookOpen className="w-4 h-4 md:w-5 md:h-5" /> : <Target className="w-4 h-4 md:w-5 md:h-5" />}
          </div>
          <h2 className="rk-pl-title text-[15px] md:text-xl font-black text-texto pointer-events-auto whitespace-nowrap transition-colors">
            {isEditing ? 'EDITAR' : 'CRIAR'} <span className="hidden md:inline">CONTEÚDO</span>
          </h2>
        </div>

        <div className="flex-1 flex justify-end z-20">
          <button type="button" onClick={handleSave} disabled={isLoading} className={`rk-btn-primary rk-gm-btn-primary h-9 md:h-10 flex items-center gap-1.5 md:gap-2 px-3 md:px-4 text-white font-bold rounded-xl transition-all cursor-pointer text-xs md:text-sm whitespace-nowrap shadow-sm ${isSaved ? 'bg-emerald-500' : `${brandBg} ${brandBgHover}`} disabled:opacity-50 disabled:cursor-not-allowed`}>
            {isLoading ? <Loader2 size={16} className="animate-spin" /> : isSaved ? <CheckCircle2 size={16} /> : <Save size={16} />}
            <span className="hidden md:inline">{isSaved ? 'Salvo!' : isEditing ? 'Atualizar' : 'Salvar Arquivo'}</span>
            <span className="md:hidden">{isSaved ? 'Salvo!' : 'Salvar'}</span>
          </button>
        </div>
        
      </header>

      <main className="rk-page flex-1 overflow-y-auto p-4 md:p-6 rk-hide-scroll flex flex-col items-center">
        <div className="w-full max-w-[800px] flex flex-col gap-2 pb-24 md:pb-20 mx-auto mt-2">
          
          {/* SELETOR DE TIPO (CARROSSEL NO MOBILE) */}
          {!(isEditing && isOverlay) && (
          <div className={`rk-card rk-cr-type-bar rk-hide-scroll flex w-full max-w-full overflow-x-auto snap-x snap-mandatory flex-nowrap md:w-fit p-1.5 gap-1 rounded-xl border mx-auto mb-4 shadow-sm transition-colors duration-300 ${isLight ? 'bg-white border-borda' : 'bg-fundo border-borda'}`}>
            <button type="button" data-kind="question" data-active={type === 'multiple_choice' ? 'true' : 'false'} onClick={() => setType('multiple_choice')} className={`rk-cr-type-tab shrink-0 snap-center px-4 py-2 rounded-lg text-sm font-bold transition-all cursor-pointer whitespace-nowrap ${type === 'multiple_choice' ? `${brandBg} text-white shadow` : `text-opaco hover:text-texto ${isLight ? 'hover:bg-fundo hover:shadow-sm' : 'hover:bg-white/5'}`}`}>Múltipla Escolha</button>
            <button type="button" data-kind="question" data-active={type === 'true_false' ? 'true' : 'false'} onClick={() => setType('true_false')} className={`rk-cr-type-tab shrink-0 snap-center px-4 py-2 rounded-lg text-sm font-bold transition-all cursor-pointer whitespace-nowrap ${type === 'true_false' ? `${brandBg} text-white shadow` : `text-opaco hover:text-texto ${isLight ? 'hover:bg-fundo hover:shadow-sm' : 'hover:bg-white/5'}`}`}>Certo / Errado</button>
            <button type="button" data-kind="flashcard" data-active={type === 'flashcard' ? 'true' : 'false'} onClick={() => setType('flashcard')} className={`rk-cr-type-tab shrink-0 snap-center px-4 py-2 rounded-lg text-sm font-bold transition-all cursor-pointer whitespace-nowrap ${type === 'flashcard' ? `${brandBg} text-white shadow` : `text-opaco hover:text-texto ${isLight ? 'hover:bg-fundo hover:shadow-sm' : 'hover:bg-white/5'}`}`}>Flashcard</button>
            <button type="button" data-kind="mindmap" data-active={type === 'mindmap' ? 'true' : 'false'} onClick={() => setType('mindmap')} className={`rk-cr-type-tab shrink-0 snap-center px-4 py-2 rounded-lg text-sm font-bold flex items-center justify-center gap-2 transition-all cursor-pointer whitespace-nowrap ${type === 'mindmap' ? `${brandBg} text-white shadow` : `text-opaco hover:text-texto ${isLight ? 'hover:bg-fundo hover:shadow-sm' : 'hover:bg-white/5'}`}`}>Mapa Mental</button>
            <button type="button" data-kind="note" data-active={type === 'note' ? 'true' : 'false'} onClick={() => setType('note')} className={`rk-cr-type-tab shrink-0 snap-center px-4 py-2 rounded-lg text-sm font-bold flex items-center justify-center gap-2 transition-all cursor-pointer whitespace-nowrap ${type === 'note' ? `${brandBg} text-white shadow` : `text-opaco hover:text-texto ${isLight ? 'hover:bg-fundo hover:shadow-sm' : 'hover:bg-white/5'}`}`}>Nota de Estudo</button>
          </div>
          )}

          {!isEditing && (
            <div className={`rk-card p-5 md:p-6 rounded-2xl border shadow-sm w-full animate-in fade-in slide-in-from-top-4 transition-colors duration-300 ${isLight ? 'bg-white border-borda' : 'bg-superficie border-borda'}`}>
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-4">
                <h3 className={`text-sm font-bold uppercase flex items-center gap-2 transition-colors ${brandText}`}><FolderPlus size={16}/> Onde deseja salvar?</h3>
                
                {/* TOGGLE MODO: Trilhas ou Cadernos */}
                <div className={`rk-sc-seg-wrap flex p-1 rounded-xl gap-1 border transition-colors ${isLight ? 'bg-fundo border-borda' : 'bg-[#0f171e] border-white/5'}`}>
                   <button 
                     type="button"
                     data-active={destMode === 'tracks' ? 'true' : 'false'}
                     data-tone="sky"
                     onClick={() => setDestMode('tracks')} 
                     className={`rk-sc-seg-btn flex items-center gap-2 px-4 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${destMode === 'tracks' ? (isLight ? 'bg-sky-600 text-white shadow-sm' : 'bg-[#00a8e1] text-white shadow-sm') : 'text-opaco hover:text-texto hover:bg-hover'}`}
                   >
                     Trilhas
                   </button>
                   <button 
                     type="button"
                     data-active={destMode === 'notebooks' ? 'true' : 'false'}
                     data-tone="purple"
                     onClick={() => setDestMode('notebooks')} 
                     className={`rk-sc-seg-btn flex items-center gap-2 px-4 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${destMode === 'notebooks' ? (isLight ? 'bg-purple-600 text-white shadow-sm' : 'bg-purple-500 text-white shadow-sm') : 'text-opaco hover:text-texto hover:bg-hover'}`}
                   >
                     Cadernos
                   </button>
                </div>
              </div>

              {destMode === 'tracks' ? (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3 md:gap-4">
                    <select value={selectedTrack} onChange={e => { setSelectedTrack(e.target.value); setSelectedDiscipline(''); setSelectedTopic(''); }} className={`rk-gm-input w-full ${isLight ? 'bg-fundo shadow-inner' : 'bg-fundo'} border border-borda rounded-xl p-3 text-texto text-sm focus:outline-none cursor-pointer transition-colors ${brandBorderFocus}`}>
                      <option value="" disabled>1. Trilha...</option>
                      {tracks.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                    </select>
                    <select value={selectedDiscipline} onChange={e => { setSelectedDiscipline(e.target.value); setSelectedTopic(''); }} disabled={!selectedTrack} className={`rk-gm-input w-full ${isLight ? 'bg-fundo shadow-inner' : 'bg-fundo'} border border-borda rounded-xl p-3 text-texto text-sm focus:outline-none disabled:opacity-50 disabled:bg-transparent cursor-pointer transition-colors ${brandBorderFocus}`}>
                      <option value="" disabled>2. Disciplina (Pasta Principal)...</option>
                      {disciplines.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
                    </select>
                    <select value={selectedTopic} onChange={e => setSelectedTopic(e.target.value)} disabled={!selectedDiscipline} className={`rk-gm-input w-full ${isLight ? 'bg-fundo shadow-inner' : 'bg-fundo'} border border-borda rounded-xl p-3 font-bold text-sm focus:outline-none disabled:opacity-50 disabled:bg-transparent cursor-pointer transition-colors ${brandText} ${brandBorderFocus}`}>
                      <option value="">3. Assunto / Subpasta (Opcional)...</option>
                      {topics.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                    </select>
                  </div>
              ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 md:gap-4">
                    <select value={selectedNotebook} onChange={e => { setSelectedNotebook(e.target.value); setSelectedSubNotebook(''); }} className={`rk-gm-input w-full ${isLight ? 'bg-fundo shadow-inner' : 'bg-fundo'} border border-borda rounded-xl p-3 text-texto text-sm focus:outline-none cursor-pointer transition-colors ${brandBorderFocus}`}>
                      <option value="" disabled>1. Caderno Principal...</option>
                      {notebooks.map(n => <option key={n.id} value={n.id}>{n.name}</option>)}
                    </select>
                    <select value={selectedSubNotebook} onChange={e => setSelectedSubNotebook(e.target.value)} disabled={!selectedNotebook} className={`rk-gm-input w-full ${isLight ? 'bg-fundo shadow-inner' : 'bg-fundo'} border border-borda rounded-xl p-3 font-bold text-sm focus:outline-none disabled:opacity-50 disabled:bg-transparent cursor-pointer transition-colors ${brandText} ${brandBorderFocus}`}>
                      <option value="">2. Sub-Caderno (Opcional)...</option>
                      {subNotebooks.map(n => <option key={n.id} value={n.id}>{n.name}</option>)}
                    </select>
                  </div>
              )}
            </div>
          )}

          {(type === 'multiple_choice' || type === 'true_false') && (
            <div className={`rk-card mt-2 p-5 md:p-8 rounded-2xl border shadow-sm animate-in fade-in slide-in-from-bottom-4 w-full transition-colors duration-300 ${isLight ? 'bg-white border-borda' : 'bg-superficie border-borda'}`}>
              {type === 'multiple_choice' && (
                <div className="flex flex-col gap-6">
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <label className="block text-xs font-bold text-opaco uppercase transition-colors">Enunciado da Questão</label>
                      <button
                        type="button"
                        disabled={Boolean(nobBusyAction)}
                        onClick={() => void handleNobPolishPrompt()}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all cursor-pointer disabled:opacity-50 ${
                          isLight
                            ? 'bg-sky-50 border-sky-200 text-sky-700 hover:bg-sky-100'
                            : 'bg-[#00a8e1]/10 border-[#00a8e1]/30 text-[#00a8e1] hover:bg-[#00a8e1]/20'
                        }`}
                      >
                        {nobBusyAction === 'polish_prompt' ? <Loader2 size={12} className="animate-spin" /> : <Sparkles size={12} />}
                        Polir com NOB
                      </button>
                    </div>
                    <RichTextarea theme={theme} focusColorClass={brandBorderFocus} variant="standard" value={prompt} onChange={setPrompt} minHeight="120px" placeholder="Digite o enunciado base..." />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-opaco uppercase mb-4 transition-colors">Alternativas</label>
                    <div className="flex flex-col gap-3">
                      {options.map((opt, i) => (
                        <div key={i} data-correct={correctOption === i ? 'true' : 'false'} className={`rk-cr-opt-row flex items-start gap-2 md:gap-3 border rounded-xl p-2 pl-3 md:pl-4 transition-colors shadow-sm ${isLight ? 'bg-fundo' : 'bg-fundo'} ${correctOption === i ? (isLight ? 'border-sky-500 bg-sky-50/50' : 'border-[#00a8e1]') : 'border-borda hover:border-borda-forte'}`}>
                          <button type="button" data-correct={correctOption === i ? 'true' : 'false'} onClick={() => setCorrectOption(i)} className={`rk-cr-opt-badge mt-1.5 w-7 h-7 md:w-8 md:h-8 rounded-full flex items-center justify-center font-bold text-xs md:text-sm transition-all cursor-pointer shrink-0 ${correctOption === i ? (isLight ? 'bg-sky-600 text-white shadow-md' : 'bg-[#00a8e1] text-white shadow-[0_0_10px_rgba(0,168,225,0.4)]') : 'bg-superficie text-opaco border border-borda hover:bg-hover hover:text-texto'}`}>
                            {String.fromCharCode(65 + i)}
                          </button>
                          <RichTextarea theme={theme} variant="inline" value={opt} onChange={(val) => {const newOpts = [...options]; newOpts[i] = val; setOptions(newOpts);}} placeholder={`Alternativa ${String.fromCharCode(65 + i)}...`} />
                        </div>
                      ))}
                    </div>
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                      <label className="block text-xs font-bold text-opaco uppercase transition-colors">Comentário / Explicação (Opcional)</label>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={Boolean(nobBusyAction)}
                          onClick={() => void handleNobGenerateComment()}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all cursor-pointer disabled:opacity-50 ${
                            isLight
                              ? 'bg-sky-50 border-sky-200 text-sky-700 hover:bg-sky-100'
                              : 'bg-[#00a8e1]/10 border-[#00a8e1]/30 text-[#00a8e1] hover:bg-[#00a8e1]/20'
                          }`}
                        >
                          {nobBusyAction === 'comment' ? <Loader2 size={12} className="animate-spin" /> : <Sparkles size={12} />}
                          Gerar Comentário
                        </button>
                        <button
                          type="button"
                          disabled={Boolean(nobBusyAction)}
                          onClick={() => void handleNobExtractFlashcard()}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all cursor-pointer disabled:opacity-50 ${
                            nobFlashcardToast
                              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-500'
                              : isLight
                              ? 'bg-orange-50 border-orange-200 text-orange-700 hover:bg-orange-100'
                              : 'bg-orange-500/10 border-orange-500/30 text-orange-400 hover:bg-orange-500/20'
                          }`}
                        >
                          {nobBusyAction === 'to_flashcard' ? (
                            <Loader2 size={12} className="animate-spin" />
                          ) : nobFlashcardToast ? (
                            <CheckCircle2 size={12} />
                          ) : (
                            <Zap size={12} />
                          )}
                          {nobFlashcardToast || 'Virar Flashcard'}
                        </button>
                      </div>
                    </div>
                    <RichTextarea theme={theme} focusColorClass={brandBorderFocus} variant="standard" value={explanation} onChange={setExplanation} minHeight="100px" placeholder="Digite a explicação da resposta..." />
                  </div>
                </div>
              )}

              {type === 'true_false' && (
                <div className="flex flex-col gap-6">
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <label className="block text-xs font-bold text-opaco uppercase transition-colors">Enunciado / Afirmação</label>
                      <button
                        type="button"
                        disabled={Boolean(nobBusyAction)}
                        onClick={() => void handleNobPolishPrompt()}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all cursor-pointer disabled:opacity-50 ${
                          isLight
                            ? 'bg-sky-50 border-sky-200 text-sky-700 hover:bg-sky-100'
                            : 'bg-[#00a8e1]/10 border-[#00a8e1]/30 text-[#00a8e1] hover:bg-[#00a8e1]/20'
                        }`}
                      >
                        {nobBusyAction === 'polish_prompt' ? <Loader2 size={12} className="animate-spin" /> : <Sparkles size={12} />}
                        Polir com NOB
                      </button>
                    </div>
                    <RichTextarea theme={theme} focusColorClass={brandBorderFocus} variant="standard" value={prompt} onChange={setPrompt} minHeight="120px" placeholder="Digite a afirmação que será julgada..." />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-opaco uppercase mb-4 transition-colors">Gabarito Oficial</label>
                    <div className="flex gap-3 md:gap-4">
                      <button type="button" data-active={correctOption === 0 ? 'true' : 'false'} data-tone="sky" onClick={() => setCorrectOption(0)} className={`rk-cr-tf-btn flex-1 py-3 md:py-4 rounded-xl border flex flex-col items-center justify-center gap-2 transition-all cursor-pointer font-bold ${correctOption === 0 ? (isLight ? 'bg-sky-50 border-sky-600 text-sky-700 shadow-sm' : 'bg-[#00a8e1]/10 border-[#00a8e1] text-[#00a8e1] shadow-lg') : 'bg-fundo border-borda text-opaco hover:border-borda-forte shadow-sm hover:text-texto'}`}>CERTO</button>
                      <button type="button" data-active={correctOption === 1 ? 'true' : 'false'} data-tone="red" onClick={() => setCorrectOption(1)} className={`rk-cr-tf-btn flex-1 py-3 md:py-4 rounded-xl border flex flex-col items-center justify-center gap-2 transition-all cursor-pointer font-bold ${correctOption === 1 ? (isLight ? 'bg-red-50 border-red-600 text-red-700 shadow-sm' : 'bg-red-500/10 border-red-500 text-red-500 shadow-lg') : 'bg-fundo border-borda text-opaco hover:border-borda-forte shadow-sm hover:text-texto'}`}>ERRADO</button>
                    </div>
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                      <label className="block text-xs font-bold text-opaco uppercase transition-colors">Comentário / Explicação (Opcional)</label>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={Boolean(nobBusyAction)}
                          onClick={() => void handleNobGenerateComment()}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all cursor-pointer disabled:opacity-50 ${
                            isLight
                              ? 'bg-sky-50 border-sky-200 text-sky-700 hover:bg-sky-100'
                              : 'bg-[#00a8e1]/10 border-[#00a8e1]/30 text-[#00a8e1] hover:bg-[#00a8e1]/20'
                          }`}
                        >
                          {nobBusyAction === 'comment' ? <Loader2 size={12} className="animate-spin" /> : <Sparkles size={12} />}
                          Gerar Comentário
                        </button>
                        <button
                          type="button"
                          disabled={Boolean(nobBusyAction)}
                          onClick={() => void handleNobExtractFlashcard()}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all cursor-pointer disabled:opacity-50 ${
                            nobFlashcardToast
                              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-500'
                              : isLight
                              ? 'bg-orange-50 border-orange-200 text-orange-700 hover:bg-orange-100'
                              : 'bg-orange-500/10 border-orange-500/30 text-orange-400 hover:bg-orange-500/20'
                          }`}
                        >
                          {nobBusyAction === 'to_flashcard' ? (
                            <Loader2 size={12} className="animate-spin" />
                          ) : nobFlashcardToast ? (
                            <CheckCircle2 size={12} />
                          ) : (
                            <Zap size={12} />
                          )}
                          {nobFlashcardToast || 'Virar Flashcard'}
                        </button>
                      </div>
                    </div>
                    <RichTextarea theme={theme} focusColorClass={brandBorderFocus} variant="standard" value={explanation} onChange={setExplanation} minHeight="100px" placeholder="Justifique o gabarito..." />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ESTÚDIO: FLASHCARD WYSIWYG 3D */}
          {type === 'flashcard' && (
             <div className="w-full max-w-[600px] mx-auto mt-4 md:mt-2 animate-in fade-in zoom-in-95 flex flex-col items-center">
                
                <div className="relative w-full h-[350px] md:h-[450px] perspective-1000 mb-6">
                   <div className={`w-full h-full relative transition-transform duration-700 transform-style-3d ${isFlipped ? 'rotate-y-180' : ''}`}>
                      
                      {/* FRENTE */}
                   <div className={`rk-card absolute inset-0 rounded-[2rem] border shadow-md flex flex-col items-center justify-center text-center backface-hidden focus-within:border-orange-500/50 transition-all duration-300 ${isLight ? 'bg-white border-borda' : 'bg-superficie border-borda'} ${isFlipped ? 'opacity-0 z-0 pointer-events-none' : 'opacity-100 z-20 pointer-events-auto'}`}>
                         <span className={`absolute top-6 left-6 transition-colors ${isLight ? 'text-orange-500' : 'text-orange-500/30'}`}><Zap size={24} className="md:w-7 md:h-7"/></span>
                         <span className={`absolute top-6 right-6 text-[10px] font-bold uppercase tracking-widest px-3 py-1 rounded-full transition-colors ${isLight ? 'bg-fundo text-opaco border border-borda shadow-sm' : 'bg-fundo text-opaco'}`}>Frente (Enunciado)</span>
                         
                         <div className="absolute inset-0 pt-16 pb-16 px-6 flex flex-col pointer-events-none">
                            <RichTextarea
 theme={theme}
 variant="flashcard"
 value={front}
 onChange={setFront}
 placeholder="Digite a frente do cartão..."
 className={`rk-fc-front flashcard-content text-xl md:text-2xl font-bold leading-relaxed py-4 transition-colors ${isLight ? 'text-texto' : 'text-white'}`}
/>
                         </div>
                      </div>

                      {/* VERSO */}
                   <div className={`rk-card absolute inset-0 rounded-[2rem] border shadow-lg flex flex-col items-center justify-center text-center backface-hidden rotate-y-180 focus-within:border-emerald-500/50 transition-all duration-300 ${isLight ? 'bg-white border-orange-200 shadow-[0_20px_50px_rgba(234,88,12,0.1)]' : 'bg-superficie border-orange-500/20 shadow-[0_20px_50px_rgba(249,115,22,0.1)]'} ${!isFlipped ? 'opacity-0 z-0 pointer-events-none' : 'opacity-100 z-20 pointer-events-auto'}`}>
                         <span className={`absolute top-6 left-6 transition-colors ${isLight ? 'text-emerald-500' : 'text-emerald-500/30'}`}><CheckCircle2 size={24} className="md:w-7 md:h-7"/></span>
                         <span className={`absolute top-6 right-6 text-[10px] font-bold uppercase tracking-widest px-3 py-1 rounded-full transition-colors ${isLight ? 'bg-fundo text-opaco border border-borda shadow-sm' : 'bg-fundo text-opaco'}`}>VERSO (Resposta)</span>
                         
                         <div className="absolute inset-0 pt-16 pb-16 px-6 flex flex-col pointer-events-none">
                            <RichTextarea
 theme={theme}
 variant="flashcard"
 value={back}
 onChange={setBack}
 placeholder="Digite a resposta do cartão..."
 className={`rk-fc-back flashcard-content text-lg md:text-xl font-medium leading-relaxed py-4 transition-colors ${isLight ? 'text-texto' : 'text-white/90'}`}
/>
                         </div>
                      </div>

                   </div>
                </div>

                <div className="flex flex-wrap items-center justify-center gap-2.5 mb-4">
                  <button type="button" onClick={() => setIsFlipped(!isFlipped)} className={`rk-cr-flip-btn px-6 md:px-7 py-3 rounded-full font-bold text-xs uppercase tracking-widest shadow-sm flex items-center gap-2.5 transition-all cursor-pointer border ${isFlipped ? (isLight ? 'bg-emerald-50 border-emerald-300 text-emerald-700 hover:bg-emerald-100' : 'bg-green-500/10 border-green-500/30 text-green-400 hover:bg-green-500/20') : (isLight ? 'bg-orange-50 border-orange-300 text-orange-700 hover:bg-orange-100' : 'bg-orange-500/10 border-orange-500/30 text-orange-400 hover:bg-orange-500/20')}`}>
                    <RotateCcw size={15} className={isFlipped ? (isLight ? 'text-emerald-600' : 'text-green-400') : (isLight ? 'text-orange-600' : 'text-orange-400')} />
                    {isFlipped ? 'Voltar para a Pergunta' : 'Ir para a Resposta'}
                  </button>

                  <button
                    type="button"
                    disabled={Boolean(nobBusyAction)}
                    onClick={() => void handleNobGenerateFlashcardBack()}
                    className={`px-4 py-3 rounded-full font-bold text-xs uppercase tracking-wider shadow-sm flex items-center gap-2 transition-all cursor-pointer border disabled:opacity-50 ${
                      isLight
                        ? 'bg-sky-50 border-sky-200 text-sky-700 hover:bg-sky-100'
                        : 'bg-[#00a8e1]/10 border-[#00a8e1]/30 text-[#00a8e1] hover:bg-[#00a8e1]/20'
                    }`}
                  >
                    {nobBusyAction === 'fc_back' ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
                    Gerar Verso
                  </button>

                  <button
                    type="button"
                    disabled={Boolean(nobBusyAction)}
                    onClick={() => void handleNobPolishFlashcard()}
                    className={`px-4 py-3 rounded-full font-bold text-xs uppercase tracking-wider shadow-sm flex items-center gap-2 transition-all cursor-pointer border disabled:opacity-50 ${
                      isLight
                        ? 'bg-white border-borda text-opaco hover:text-texto hover:bg-hover'
                        : 'bg-superficie border-borda text-opaco hover:text-texto hover:bg-hover'
                    }`}
                  >
                    {nobBusyAction === 'fc_polish' ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
                    Polir Card
                  </button>
                </div>

                <p className="rk-section-title text-center text-opaco text-[11px] md:text-sm transition-colors">Selecione um texto para usar a barra de formatação mágica.</p>
             </div>
          )}

          {/* ESTÚDIO: MAPA MENTAL (Modo Texto Estruturado) */}
          {type === 'mindmap' && (
            <div className="w-full max-w-[800px] mx-auto mt-2 animate-in fade-in zoom-in-95">
               <div className={`rk-card rounded-2xl border shadow-sm p-5 md:p-8 transition-colors duration-300 ${isLight ? 'bg-white border-borda' : 'bg-superficie border-borda'}`}>
                  <h3 className="text-base md:text-lg font-bold text-texto mb-2 flex items-center gap-2 transition-colors">
                    <Network className={isLight ? 'text-amber-500' : 'text-yellow-500'} size={20} /> Estrutura do Mapa Mental
                  </h3>
                  <p className="text-opaco text-xs md:text-sm mb-6 leading-relaxed transition-colors">
                    Use <strong>hífen (-)</strong> para criar novos balões e <strong>espaços</strong> para a hierarquia. Linhas sem hífen viram quebras de linha dentro do balão acima.
                  </p>
                  
                  <div className="mb-6">
                     <label className="text-[10px] md:text-xs font-bold text-opaco uppercase tracking-wider mb-2 block transition-colors">Título do Mapa</label>
                     <input 
                       type="text" 
                       value={prompt} 
                       onChange={(e) => setPrompt(e.target.value)} 
                       placeholder="Ex: Teorias Administrativas..." 
                       className={`rk-gm-input w-full ${isLight ? 'bg-fundo shadow-inner' : 'bg-fundo'} border border-borda rounded-xl p-3 md:p-4 text-texto font-bold focus:outline-none transition-colors ${brandBorderFocus}`}
                     />
                  </div>

                  <div>
                     <div className="flex items-center justify-between mb-2">
                       <label className="text-[10px] md:text-xs font-bold text-opaco uppercase tracking-wider block transition-colors">Hierarquia de Tópicos</label>
                       <span className={`text-[9px] md:text-[10px] px-2 py-1 rounded font-bold uppercase tracking-widest transition-colors ${isLight ? 'bg-amber-100 text-amber-700' : 'bg-yellow-500/10 text-yellow-500'}`}>2 espaços = 1 nível filho</span>
                     </div>
                     <textarea 
                       value={explanation} 
                       onChange={(e) => setExplanation(e.target.value)}
                       placeholder="- Tema Central&#10;  - Ramificação 1&#10;    Texto de detalhe (sem hífen)&#10;  - Ramificação 2"
                       className={`rk-gm-input rk-gm-scroll w-full h-[250px] md:h-[300px] ${isLight ? 'bg-fundo shadow-inner' : 'bg-fundo'} border border-borda rounded-xl p-3 md:p-4 text-texto text-sm font-mono leading-relaxed focus:outline-none transition-colors resize-none ${brandBorderFocus}`}
                     />
                  </div>

                  {/* BOTÕES DE AÇÃO */}
                  <div className="flex flex-col md:flex-row gap-3 md:gap-4 mt-6">
                    <button type="button" onClick={handleSave} className={`rk-gm-btn-ghost w-full md:flex-1 py-3 md:py-4 border font-black rounded-xl transition-all flex justify-center items-center gap-2 cursor-pointer shadow-sm ${isLight ? 'bg-white border-amber-500 text-amber-600 hover:bg-amber-50' : 'bg-fundo border-yellow-500 text-yellow-500 hover:bg-yellow-500/10'}`}>
                      <FileText size={18}/> Salvar por Texto
                    </button>
                    <button type="button" onClick={handleCreateVisualMap} className={`rk-gm-btn-primary w-full md:flex-1 py-3 md:py-4 text-white font-black rounded-xl transition-all flex justify-center items-center gap-2 cursor-pointer shadow-md ${isLight ? 'bg-amber-500 hover:bg-amber-600' : 'bg-yellow-500 hover:bg-yellow-400'}`}>
                      <MousePointer2 size={18}/> Criar no Editor Visual
                    </button>
                  </div>

               </div>
            </div>
          )}

          {/* ESTÚDIO: NOTAS DE ESTUDO (Apenas a Casca e Título) */}
          {type === 'note' && (
            <div className="w-full max-w-[800px] mx-auto mt-2 animate-in fade-in zoom-in-95">
               <div className={`rk-card rounded-2xl border p-5 md:p-8 transition-colors duration-300 ${isLight ? 'bg-white border-emerald-200 shadow-[0_10px_30px_rgba(16,185,129,0.05)]' : 'bg-superficie border-emerald-500/30 shadow-[0_10px_40px_rgba(16,185,129,0.1)]'}`}>
                  
                  <div className="flex items-center gap-3 mb-6">
                    <div className={`w-10 h-10 md:w-12 md:h-12 rounded-xl flex items-center justify-center shrink-0 transition-colors ${isLight ? 'bg-emerald-100 text-emerald-600' : 'bg-emerald-500/10 text-emerald-500'}`}><BookOpen size={24} className="w-5 h-5 md:w-6 md:h-6" /></div>
                    <div>
                      <h3 className="text-lg md:text-xl font-bold text-texto leading-tight transition-colors">Caderno de Notas</h3>
                      <p className="text-opaco text-xs md:text-sm transition-colors">Crie resumos elegantes e estruturados como livros.</p>
                    </div>
                  </div>
                  
                  <div className={`rk-gm-input mb-6 md:mb-8 p-4 md:p-6 rounded-xl border border-borda transition-colors ${isLight ? 'bg-fundo shadow-inner' : 'bg-fundo'}`}>
                     <label className="text-[10px] md:text-xs font-bold text-opaco uppercase tracking-wider mb-2 block transition-colors">Título da Nota</label>
                     <input 
                       type="text" 
                       value={prompt} 
                       onChange={(e) => setPrompt(e.target.value)} 
                       placeholder="Ex: Resumo sobre Licitações (Lei 14.133)..." 
                       className="w-full bg-transparent border-none p-0 text-texto text-xl md:text-2xl font-black focus:outline-none placeholder:text-opaco/50 transition-colors"
                       autoFocus
                     />
                  </div>

                  {/* BOTÃO DE AÇÃO DIRETA */}
                  <div className="flex gap-4">
                    <button 
                      onClick={handleSave} 
                      className={`rk-gm-btn-primary w-full py-3.5 md:py-4 text-white font-black rounded-xl transition-all flex justify-center items-center gap-2 md:gap-3 cursor-pointer shadow-md ${isLight ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-emerald-500 hover:bg-emerald-400'}`}
                    >
                      <BookOpen size={18}/> Abrir Caderno Mágico
                    </button>
                  </div>

               </div>
            </div>
          )}

        </div>
      </main>
    </div>
  );
}