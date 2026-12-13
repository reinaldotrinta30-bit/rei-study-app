'use client';

import React from 'react';
import {
  Crown,
  Star,
  Lock,
  Play,
  RotateCcw,
  Target,
  Zap,
  Trophy,
  Sparkles,
  CheckCircle2,
  X,
  Flame,
} from 'lucide-react';
import { ComputedStage, BiomeMeta, GamificationRules } from '../utils/gamificationEngine';

interface GamifiedStagePanelProps {
  stage: ComputedStage | null;
  biome: BiomeMeta;
  rules: GamificationRules;
  isLight?: boolean;
  isMobileDrawer?: boolean;
  nextStageTitle?: string | null;
  onCloseMobile?: () => void;
  onLaunch: (stage: ComputedStage, mode: 'mix' | 'questions' | 'flashcards') => void;
  onResetCheckpoint: (stage: ComputedStage) => void;
}

export default function GamifiedStagePanel({
  stage,
  biome,
  rules,
  isMobileDrawer = false,
  nextStageTitle,
  onCloseMobile,
  onLaunch,
  onResetCheckpoint,
}: GamifiedStagePanelProps) {
  if (!stage) {
    return (
      <div className="rk-stage-card rk-stage-empty rounded-[1.75rem] border border-white/10 bg-[#0b1524]/85 backdrop-blur-2xl p-6 flex flex-col items-center justify-center text-center min-h-[280px] text-white shadow-2xl">
        <div className="rk-stage-empty-icon w-12 h-12 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center mb-3">
          <Sparkles size={22} className="text-amber-300" />
        </div>
        <p className="rk-stage-title font-black text-sm">Selecione uma fase no mapa</p>
        <p className="rk-stage-meta-label text-xs text-slate-400 mt-1 max-w-[230px]">
          Toque em qualquer nó da jornada para visualizar metas, checkpoint e iniciar o desafio.
        </p>
      </div>
    );
  }

  const isLocked = stage.status === 'locked';
  const isInProgress = stage.status === 'in_progress';
  const isCompleted = stage.status === 'completed';
  const isSpecialist = stage.status === 'specialist';

  const hasQ = stage.totalQuestions > 0;
  const hasF = stage.totalFlashcards > 0;
  const remainingQ = isInProgress ? stage.remainingQuestionIds.length : stage.totalQuestions;
  const remainingF = isInProgress ? stage.remainingFlashcardIds.length : stage.totalFlashcards;

  const difficultyLabel =
    stage.avgDifficulty >= 1180
      ? { text: 'Alta Dificuldade', cls: 'text-rose-300 bg-rose-500/15 border-rose-400/30' }
      : stage.avgDifficulty <= 920
      ? { text: 'Ritmo Leve', cls: 'text-emerald-300 bg-emerald-500/15 border-emerald-400/30' }
      : { text: 'Equilibrada', cls: 'text-sky-300 bg-sky-500/15 border-sky-400/30' };

  const statusBadge = isSpecialist
    ? { label: 'Especialista', cls: 'bg-amber-400 text-slate-950' }
    : isCompleted
    ? { label: 'Concluída', cls: 'bg-emerald-400 text-slate-950' }
    : isInProgress
    ? { label: 'Em Andamento', cls: 'bg-sky-400 text-slate-950' }
    : isLocked
    ? { label: 'Bloqueada', cls: 'bg-slate-700 text-slate-200' }
    : stage.isBoss
    ? { label: 'Desafio Final', cls: 'bg-purple-500 text-white' }
    : { label: 'Fase Atual', cls: 'bg-cyan-400 text-slate-950' };

  const primaryMode: 'mix' | 'questions' | 'flashcards' =
    hasQ && hasF ? 'mix' : hasQ ? 'questions' : 'flashcards';

  const primaryLabel = isInProgress
    ? 'Continuar de onde parei'
    : isCompleted || isSpecialist
    ? 'Repetir (Rebalanceado)'
    : hasQ && hasF
    ? 'Iniciar Fase Completa'
    : hasQ
    ? 'Iniciar Questões'
    : 'Iniciar Flashcards';

  const specialistPct = Math.min(
    100,
    Math.round((stage.perfectRuns / Math.max(1, stage.specialistRunsRequired)) * 100)
  );

  return (
    <div
      className={`rk-stage-card relative flex flex-col gap-4 border text-white overflow-hidden transition-all ${
        isMobileDrawer
          ? 'bg-[#0b1422]/96 border-t border-white/15 rounded-t-[2rem] p-5 pb-8 shadow-[0_-20px_50px_rgba(0,0,0,0.65)] backdrop-blur-2xl'
          : 'bg-[#0b1422]/88 border-white/12 rounded-[1.75rem] p-5 md:p-6 shadow-[0_24px_60px_rgba(0,0,0,0.5)] backdrop-blur-2xl'
      }`}
    >
      {/* Linha luminosa sutil no topo com a cor do bioma */}
      <div
        className="rk-stage-top-glow absolute top-0 left-0 right-0 h-[2px] opacity-80"
        style={{
          background: `linear-gradient(90deg, transparent 0%, ${biome.primary} 50%, transparent 100%)`,
        }}
      />

      {/* Puxador no Mobile */}
      {isMobileDrawer && (
        <div className="rk-stage-handle w-10 h-1 rounded-full bg-white/20 mx-auto -mt-1 mb-0.5" />
      )}

      {/* Badges + Fechar */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span
            className={`rk-stage-status-badge px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider shadow-sm ${statusBadge.cls}`}
          >
            {statusBadge.label}
          </span>
          {stage.isBoss && (
            <span className="rk-stage-boss-badge px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-amber-500/15 text-amber-300 border border-amber-400/30 flex items-center gap-1">
              <Trophy size={10} /> Boss
            </span>
          )}
          <span
            className={`rk-stage-diff-badge px-2 py-0.5 rounded-full text-[10px] font-bold border ${difficultyLabel.cls}`}
          >
            {difficultyLabel.text}
          </span>
        </div>

        {isMobileDrawer && onCloseMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            className="rk-stage-close-btn p-1.5 rounded-full bg-white/10 text-slate-300 hover:text-white cursor-pointer"
          >
            <X size={16} />
          </button>
        )}
      </div>

      {/* Título da Fase */}
      <div>
        <span className="rk-stage-subtitle text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400 block mb-1">
          {stage.subtitle}
        </span>
        <h3 className="rk-stage-title text-lg md:text-xl font-black text-white leading-snug break-words">
          {stage.title}
        </h3>
      </div>

      {/* Estrelas & Melhor Aproveitamento */}
      <div className="rk-stage-score-box flex items-center justify-between px-4 py-3 rounded-2xl bg-white/[0.04] border border-white/10">
        <div className="flex items-center gap-1.5">
          {[1, 2, 3].map((n) => (
            <Star
              key={n}
              size={19}
              className={
                n <= stage.stars
                  ? 'rk-stage-star-filled text-amber-400 fill-amber-400 drop-shadow-[0_0_8px_rgba(251,191,36,0.65)]'
                  : 'rk-stage-star-empty text-white/15'
              }
            />
          ))}
          {isSpecialist && (
            <Crown
              size={17}
              className="ml-1 text-amber-300 fill-amber-400/30 drop-shadow-[0_0_10px_rgba(251,191,36,0.8)]"
            />
          )}
        </div>

        <div className="text-right">
          <span className="rk-stage-meta-label text-[9px] font-bold uppercase tracking-widest text-slate-400 block">
            Melhor Nota
          </span>
          <span className="rk-stage-score-val text-sm font-black text-white">
            {stage.bestAccuracy > 0 ? `${stage.bestAccuracy}%` : '—'}
          </span>
        </div>
      </div>

      {/* Contadores de Questões e Flashcards */}
      <div className="grid grid-cols-2 gap-2.5">
        <div className="rk-stage-stat-card rk-stage-stat-q p-3 rounded-2xl bg-sky-500/10 border border-sky-400/20 flex items-center gap-2.5">
          <div className="rk-stage-stat-icon w-8 h-8 rounded-xl bg-sky-500/20 text-sky-300 flex items-center justify-center shrink-0">
            <Target size={15} />
          </div>
          <div className="min-w-0">
            <span className="rk-stage-meta-label text-[9px] font-bold uppercase tracking-wider text-slate-400 block">
              Questões
            </span>
            <span className="rk-stage-stat-val text-sm font-black text-white truncate block">
              {isInProgress && hasQ
                ? `${stage.answeredQuestions}/${stage.totalQuestions}`
                : `${stage.totalQuestions}`}
            </span>
          </div>
        </div>

        <div className="rk-stage-stat-card rk-stage-stat-f p-3 rounded-2xl bg-orange-500/10 border border-orange-400/20 flex items-center gap-2.5">
          <div className="rk-stage-stat-icon w-8 h-8 rounded-xl bg-orange-500/20 text-orange-300 flex items-center justify-center shrink-0">
            <Zap size={15} />
          </div>
          <div className="min-w-0">
            <span className="rk-stage-meta-label text-[9px] font-bold uppercase tracking-wider text-slate-400 block">
              Flashcards
            </span>
            <span className="rk-stage-stat-val text-sm font-black text-white truncate block">
              {isInProgress && hasF
                ? `${stage.reviewedFlashcards}/${stage.totalFlashcards}`
                : `${stage.totalFlashcards}`}
            </span>
          </div>
        </div>
      </div>

      {/* Checkpoint Parcial */}
      {isInProgress && (
        <div className="rk-stage-checkpoint-box p-3.5 rounded-2xl bg-sky-500/10 border border-sky-400/30">
          <div className="flex items-center justify-between text-xs font-bold mb-1.5">
            <span className="rk-stage-checkpoint-title text-sky-300 flex items-center gap-1.5">
              <Flame size={13} /> Checkpoint salvo
            </span>
            <span className="rk-stage-checkpoint-pct text-white font-black">
              {stage.progressPercent}%
            </span>
          </div>
          <div className="rk-stage-progress-track w-full h-1.5 rounded-full bg-slate-950/60 overflow-hidden">
            <div
              className="rk-stage-checkpoint-bar h-full rounded-full bg-gradient-to-r from-sky-400 to-cyan-300 transition-all duration-500"
              style={{ width: `${stage.progressPercent}%` }}
            />
          </div>
          <p className="rk-stage-checkpoint-desc text-[11px] text-slate-300 mt-2">
            Faltam{' '}
            <strong className="text-white">
              {remainingQ > 0 ? `${remainingQ} questões` : ''}
              {remainingQ > 0 && remainingF > 0 ? ' e ' : ''}
              {remainingF > 0 ? `${remainingF} flashcards` : ''}
            </strong>{' '}
            nesta rodada.
          </p>
        </div>
      )}

      {/* Progresso rumo a Especialista */}
      <div className="rk-stage-specialist-box p-3.5 rounded-2xl bg-amber-400/[0.06] border border-amber-400/20">
        <div className="flex items-center justify-between text-[10px] font-bold mb-1.5">
          <span className="rk-stage-specialist-title text-amber-300 flex items-center gap-1.5 uppercase tracking-wider">
            <Crown size={12} /> Rumo a Especialista
          </span>
          <span className="rk-stage-specialist-count text-white font-black tabular-nums">
            {stage.perfectRuns}/{stage.specialistRunsRequired} (100%)
          </span>
        </div>
        <div className="rk-stage-progress-track w-full h-1.5 rounded-full bg-slate-950/60 overflow-hidden">
          <div
            className="rk-stage-specialist-bar h-full rounded-full bg-gradient-to-r from-amber-500 to-yellow-300 transition-all duration-500"
            style={{ width: `${specialistPct}%` }}
          />
        </div>
        <p className="rk-stage-specialist-desc text-[11px] text-slate-300/85 mt-2 leading-relaxed">
          {isSpecialist
            ? 'Domínio máximo conquistado neste lote!'
            : isCompleted
            ? `Concluída ${stage.runsCompleted}x. Ao repetir, os lotes se ajustam à sua dificuldade real.`
            : `Acerte pelo menos ${rules.minAccuracy}% para concluir${
                nextStageTitle ? ` e liberar "${nextStageTitle}"` : ''
              }.`}
        </p>
      </div>

      {/* Ações */}
      {isLocked ? (
        <div className="rk-stage-locked-box w-full py-3.5 px-4 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center gap-2 font-bold text-xs text-slate-400">
          <Lock size={14} /> Conclua a fase anterior para desbloquear
        </div>
      ) : (
        <div className="flex flex-col gap-2.5 pt-0.5">
          <button
            type="button"
            data-specialist={isSpecialist ? 'true' : 'false'}
            onClick={() => onLaunch(stage, primaryMode)}
            className="rk-stage-primary-btn w-full py-3.5 px-5 rounded-2xl font-black text-sm text-white flex items-center justify-center gap-2 cursor-pointer transition-all hover:brightness-110 active:scale-[0.98]"
            style={{
              background: isSpecialist
                ? 'linear-gradient(135deg, #d97706 0%, #f59e0b 100%)'
                : 'linear-gradient(135deg, #0284c7 0%, #2563eb 100%)',
              boxShadow: isSpecialist
                ? '0 10px 26px -6px rgba(245, 158, 11, 0.55)'
                : '0 10px 26px -6px rgba(37, 99, 235, 0.55)',
            }}
          >
            {isCompleted || isSpecialist ? (
              <RotateCcw size={16} />
            ) : (
              <Play size={16} className="fill-current" />
            )}
            {primaryLabel}
          </button>

          {hasQ && hasF && (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onLaunch(stage, 'questions')}
                className="rk-stage-sec-btn rk-stage-sec-q py-2.5 px-3 rounded-xl bg-white/5 hover:bg-sky-500/15 border border-white/10 text-sky-300 text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer"
              >
                <Target size={13} /> Questões ({remainingQ})
              </button>
              <button
                type="button"
                onClick={() => onLaunch(stage, 'flashcards')}
                className="rk-stage-sec-btn rk-stage-sec-f py-2.5 px-3 rounded-xl bg-white/5 hover:bg-orange-500/15 border border-white/10 text-orange-300 text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer"
              >
                <Zap size={13} /> Cards ({remainingF})
              </button>
            </div>
          )}

          {isInProgress && (
            <button
              type="button"
              onClick={() => onResetCheckpoint(stage)}
              className="rk-stage-reset-btn mt-0.5 py-1.5 text-[11px] font-bold text-slate-400 hover:text-rose-400 transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <RotateCcw size={12} /> Reiniciar progresso desta rodada
            </button>
          )}
        </div>
      )}

      {stage.runsCompleted > 0 && (
        <div className="rk-stage-runs-footer flex items-center justify-center gap-1.5 text-[11px] text-emerald-400 font-bold pt-2 border-t border-white/10">
          <CheckCircle2 size={13} /> {stage.runsCompleted}{' '}
          {stage.runsCompleted === 1 ? 'rodada concluída' : 'rodadas concluídas'}
        </div>
      )}
    </div>
  );
}