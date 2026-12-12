'use client';

import React, { useState, useEffect } from 'react';
import Dashboard from '../components/Dashboard';
import StudyPlayer from '../components/StudyPlayer';
import FlashcardPlayer from '../components/FlashcardPlayer';
import MindMapPlayer from '../components/MindMapPlayer';
import StudioCreator from '../components/StudioCreator';
import FilterPanel from '../components/FilterPanel';
import SimuladosPlayer from '../components/SimuladosPlayer';
import SimuladoConfigModal from '../components/SimuladoConfigModal';
import Planner from '../components/Planner';
import MindMapViewer from '../components/MindMapViewer';
import ImporterMass from '../components/ImporterMass'; 
import NoteEditor from '../components/NoteEditor'; 
import NotesViewer from '../components/NotesViewer';
import MixPlayer from '../components/MixPlayer';
import PesquisaMestre from '../components/PesquisaMestre'; // <--- ADICIONE AQUI
import { initSystemTheme } from '../utils/systemThemes';
import { initReadingPreferences } from '../utils/readingPreferences';
import { initPlayerSkinPreferences } from '../utils/playerSkins';

// 👇 ADICIONE ESTAS DUAS LINHAS AQUI 👇
import { DatabaseProvider } from '@nozbe/watermelondb/react';
import { database } from '../database'; // Garanta que a pasta database que criamos está acessível aqui

export default function App() {
  const [activeTrack, setActiveTrack] = useState<string | null>(null);
  const [currentView, setCurrentView] = useState('dashboard');
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [filterModule, setFilterModule] = useState<'questions' | 'flashcards' | 'mindmap' | null>(null);
  const [sessionConfig, setSessionConfig] = useState<any>(null);
  const [isSimuladoModalOpen, setIsSimuladoModalOpen] = useState(false);
  const [simuladoConfigContext, setSimuladoConfigContext] = useState<string | null>(null);
  // NOVO: Memória para guardar o contexto do Slideshow (Viewer) quando for editar um mapa
  const [savedViewerConfig, setSavedViewerConfig] = useState<any>(null);
  const [savedNotesViewerConfig, setSavedNotesViewerConfig] = useState<any>(null);
  
  // NOVO: Guarda os dados da pasta atual para enviar ao Estúdio
  const [studioContext, setStudioContext] = useState<any>(null);

  // MÁGICA: COMUNICADOR NATIVO COM O HARDWARE DO ANDROID
  useEffect(() => {
    initSystemTheme();
    initReadingPreferences();
    initPlayerSkinPreferences();
    const configureNativeUI = async () => {
      try {
        const { StatusBar } = await import('@capacitor/status-bar');
        // 1. Permite que o fundo do seu app suba e invada a barra cinza
        await StatusBar.setOverlaysWebView({ overlay: true });
        // 2. Apaga os ícones nativos de hora, bateria e rede
        await StatusBar.hide();
      } catch (error) {
        // Ignora silenciosamente no navegador web do PC
      }
    };
    configureNativeUI();
  }, []);

  const handleSelectTrack = (trackName: string | null) => {
    setActiveTrack(trackName);
    setCurrentView('dashboard');
  };

  // Atualizado para receber o contexto (ex: { type: 'flashcard', discipline: 'INSS' })
  const handleOpenModule = (module: string, context?: any) => {
    console.log("SINAL RECEBIDO DO BOTÃO:", module); // <--- ADICIONE ESTA LINHA AQUI
    
    if (module === 'questions' || module === 'flashcards' || module === 'mindmap' || module === 'notes') {
      setFilterModule(module as 'questions' | 'flashcards' | 'mindmap' | 'notes' | any);
      setIsFilterOpen(true);
    } else if (module === 'simulados') {
      setSimuladoConfigContext(null);
      setIsSimuladoModalOpen(true);
    } else {
      if (module === 'importer_mass') setCurrentView('importer_mass'); // <--- O GATILHO QUE FALTAVA AQUI!
      if (module === 'planner') setCurrentView('planner'); 
      if (module === 'pesquisa_mestre') setCurrentView('pesquisa_mestre'); // <--- ADICIONE AQUI
      if (module === 'studio') {
        setStudioContext(context || null);
        setCurrentView('studio');
      }
    }
  };

 const handleQuickStart = (module: string, folderType: 'discipline' | 'topic' | 'file' | 'track' | string, folderId: string) => {
    
    if (module === 'simulado_misto') {
      // MÁGICA 1: O Bypass do Novo "Smart Mix" Diário!
      // Se for a nossa nova Fila Mestra de Treinamento, manda pro MixPlayer!
      if (folderType === 'smart_mix') {
        setSessionConfig({ folderType: 'smart_mix', folderId: folderId, limit: 0 });
        setCurrentView('player_mix'); 
        return;
      }

      // MÁGICA 2: O Bypass do Desafio Diário Clássico
      // Se for o botão normal de Desafio Diário (10/10), manda pro Simulado Cego!
      if (folderType === 'daily_challenge') {
        setSessionConfig({ folderType: 'daily_challenge', folderId: 'mix', limit: 0 });
        setCurrentView('player_simulados');
        return;
      }
      
      // Se for o botão normal das pastas, abre o modal de configuração de Simulado
      setSimuladoConfigContext(folderId);
      setIsSimuladoModalOpen(true);
      return;
    }
    
    // Atualiza a config da sessão para os outros módulos
    setSessionConfig({ folderType, folderId, limit: 0 });
    
    if (module === 'questions') setCurrentView('player_questions');
    if (module === 'flashcards') setCurrentView('player_flashcards');
    
    // MUDANÇA CIRÚRGICA: Redireciona para o Caderno de Notas e Editor Direto
    if (module === 'notes' || module === 'notes_viewer') setCurrentView('viewer_notes');
    if (module === 'editor_notes') setCurrentView('editor_notes');
    
    // MUDANÇA CIRÚRGICA: Qualquer chamada visual (botões principais ou pastas) vai pro Slideshow!
    if (module === 'mindmap' || module === 'mindmap_viewer') setCurrentView('viewer_mindmap');
    
    // MUDANÇA CIRÚRGICA: Rota exclusiva para abrir o Editor Canvas (via 3 pontinhos)
    if (module === 'mindmap_editor') setCurrentView('player_mindmap');
  };

  const handleStartSession = (module: string, folderType: string, folderId: string, itemIds?: string[]) => {
    setSessionConfig({ folderType, folderId, itemIds }); // Adicionamos o itemIds aqui!
    setIsFilterOpen(false);
    
    if (module === 'questions') setCurrentView('player_questions');
    else if (module === 'flashcards') setCurrentView('player_flashcards');
    else if (module === 'mindmap') setCurrentView('viewer_mindmap');
    else if (module === 'notes') setCurrentView('viewer_notes');
  };

  const handleGoHome = () => {
    setCurrentView('dashboard');
    setSessionConfig(null);
    setStudioContext(null);
  };

  return (
    <DatabaseProvider database={database}>
      <div className="bg-fundo min-h-screen relative overflow-hidden font-sans text-texto transition-colors duration-300">
        
        {currentView === 'dashboard' && (
          <Dashboard 
            activeTrack={activeTrack}
            onSelectTrack={handleSelectTrack}
            onOpenModule={handleOpenModule}
            onQuickStart={handleQuickStart}
          />
        )}

      {currentView === 'planner' && (
        <Planner 
          onExit={handleGoHome} 
          onStartTask={(module, folderType, folderId) => {
            setSessionConfig({ folderType, folderId, limit: 0 });
            if (module === 'questions') setCurrentView('player_questions');
            if (module === 'flashcards') setCurrentView('player_flashcards');
            if (module === 'mindmap') setCurrentView('player_mindmap');
          }}
        />
      )}

      {currentView === 'player_questions' && <StudyPlayer onExit={handleGoHome} config={sessionConfig} />}
      {currentView === 'player_flashcards' && <FlashcardPlayer onExit={handleGoHome} config={sessionConfig} />}
      {/* O Editor Completo (Abre pelo botão de Editar ou pelo Viewer) */}
      {currentView === 'player_mindmap' && (
        <MindMapPlayer 
          config={sessionConfig}
          onExit={() => {
            // LÓGICA DE RETORNO: Se ele veio do Viewer, devolve ele pro Viewer!
            if (sessionConfig?.isReturningToViewer && savedViewerConfig) {
              setSessionConfig(savedViewerConfig);
              setCurrentView('viewer_mindmap');
              setSavedViewerConfig(null); // Limpa a memória
            } else {
              // Se veio do Dashboard normal, volta pro Dashboard
              setCurrentView('dashboard');
            }
          }} 
        />
      )}
      
      {/* O Viewer de Leitura (Abre pelo botão principal de Visualizar) */}
      {currentView === 'viewer_mindmap' && (
        <MindMapViewer 
          onExit={() => setCurrentView('dashboard')} 
          config={sessionConfig} 
          onEdit={(mapId: string, slideIndex: number) => {
            // 1. Salva tudo o que o usuário estava vendo (filtros, pastas) + a página do slide
            setSavedViewerConfig({ ...sessionConfig, savedSlideIndex: slideIndex });
            
            // 2. Prepara a ida para o Editor avisando que ele vai precisar voltar
            setSessionConfig({ folderType: 'file', folderId: mapId, limit: 0, isReturningToViewer: true });
            setCurrentView('player_mindmap');
          }}
        />
      )}

      {currentView === 'player_simulados' && <SimuladosPlayer onExit={handleGoHome} config={sessionConfig} />}

      {/* NOVO: O MOTOR DE TREINAMENTO INTELIGENTE (SMART MIX) */}
      {currentView === 'player_mix' && <MixPlayer onExit={handleGoHome} config={sessionConfig} />}

      {/* O EDITOR COMPLETO DAS NOTAS */}
      {currentView === 'editor_notes' && (
        <NoteEditor 
          fileId={sessionConfig?.folderId} 
          onExit={() => {
            if (sessionConfig?.isReturningToViewer && savedNotesViewerConfig) {
              setSessionConfig(savedNotesViewerConfig);
              setCurrentView('viewer_notes');
              setSavedNotesViewerConfig(null);
            } else {
              handleGoHome();
            }
          }} 
        />
      )}

      {/* O VISUALIZADOR DE NOTAS COM ZOOM E SLIDESHOW */}
      {currentView === 'viewer_notes' && (
        <NotesViewer 
          config={sessionConfig} 
          onExit={handleGoHome} 
          onEdit={(noteId: string, slideIndex: number) => {
            setSavedNotesViewerConfig({ ...sessionConfig, savedSlideIndex: slideIndex });
            setSessionConfig({ folderType: 'file', folderId: noteId, limit: 0, isReturningToViewer: true });
            setCurrentView('editor_notes');
          }}
        />
      )}

      {/* 👇 AQUI ESTÁ A ABA DO NOB (PESQUISA MESTRE) 👇 */}
      {currentView === 'pesquisa_mestre' && <PesquisaMestre onExit={handleGoHome} />}
      
      
      
      {/* Passando o contexto para o Studio */}
      {currentView === 'studio' && (
        <StudioCreator 
          onExit={handleGoHome} 
          initialContext={studioContext} 
          onOpenMindMap={(id) => {
            setSessionConfig({ folderType: 'file', folderId: id, limit: 0 });
            setCurrentView('player_mindmap');
          }}
          onOpenNote={(id) => {
            setSessionConfig({ folderType: 'file', folderId: id, limit: 0 });
            setCurrentView('viewer_notes');
          }}
        />
      )}


      {/* 👇 AQUI ESTÁ A MÁGICA! ESSA LINHA FAZ A TELA APARECER 👇 */}
      {currentView === 'importer_mass' && <ImporterMass onExit={handleGoHome} />}

      <FilterPanel isOpen={isFilterOpen} onClose={() => setIsFilterOpen(false)} module={filterModule || 'questions'} activeTrack={activeTrack} onStart={handleStartSession} />
      
      {/* NOVO: Modal do Simulado MUDOU PARA DENTRO DA DIV PRINCIPAL */}
      <SimuladoConfigModal 
          isOpen={isSimuladoModalOpen} 
          onClose={() => setIsSimuladoModalOpen(false)} 
          activeTrack={activeTrack} 
          initialFolderId={simuladoConfigContext} 
          onStart={(config) => {
            setSessionConfig(config);
            setIsSimuladoModalOpen(false);
            setCurrentView('player_simulados');
          }} 
        />
      </div>
    </DatabaseProvider>
  );
}