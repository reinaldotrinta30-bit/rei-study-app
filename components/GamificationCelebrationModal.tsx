'use client';

import React, { useEffect } from 'react';
import { Crown, Trophy, Star, Sparkles, CheckCircle2, ArrowRight, Award } from 'lucide-react';
import { PendingCelebration, GamificationMedal } from '../utils/gamificationEngine';
import { playPlayerSound } from '../utils/playerSkins';

interface GamificationCelebrationModalProps {
  celebration: PendingCelebration;
  newlyUnlockedMedals?: GamificationMedal[];
  isLight: boolean;
  onClose: () => void;
}

const CONFETTI_PIECES = Array.from({ length: 24 }).map((_, i) => ({
  id: i,
  left: `${(i * 4.2) % 98}%`,
  delay: `${(i % 6) * 0.12}s`,
  duration: `${1.8 + (i % 5) * 0.35}s`,
  color: ['#fbbf24', '#34d399', '#38bdf8', '#a855f7', '#fb7185', '#f97316'][i % 6],
}));

export default function GamificationCelebrationModal({
  celebration,
  newlyUnlockedMedals = [],
  isLight,
  onClose,
}: GamificationCelebrationModalProps) {
  useEffect(() => {
    playPlayerSound('correct');
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const isSpecialist = celebration.becameSpecialist;
  const isBoss = celebration.isBoss;

  const heading = isSpecialist
    ? 'TÍTULO CONQUISTADO: ESPECIALISTA!'
    : isBoss
    ? 'DESAFIO FINAL VENCIDO!'
    : 'FASE CONCLUÍDA!';

  const subtitle = isSpecialist
    ? 'Você dominou este lote com 100% de precisão repetidas vezes.'
    : isBoss
    ? 'Você superou as questões mais difíceis do castelo desta disciplina!'
    : 'Excelente desempenho! Seu progresso foi salvo na nuvem e o caminho avançou.';

  return (
    <div className="fixed inset-0 z-[150] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-slate-950/80 backdrop-blur-md" onClick={onClose} />

      {/* Confetes animados puramente em CSS */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden z-[151]">
        {CONFETTI_PIECES.map((piece) => (
          <span
            key={piece.id}
            className="rk-confetti-piece absolute -top-4 w-2.5 h-4 rounded-sm"
            style={{
              left: piece.left,
              backgroundColor: piece.color,
              animationDelay: piece.delay,
              animationDuration: piece.duration,
            }}
          />
        ))}
      </div>

      {/* Card Principal */}
      <div
        className={`rk-gm-cel-shell rk-gm-scroll relative z-[152] w-full max-w-md max-h-[92dvh] overflow-y-auto overflow-x-hidden rounded-[2rem] border p-6 md:p-8 text-center shadow-2xl animate-in zoom-in-95 duration-300 ${
          isLight
            ? 'bg-white border-amber-300 text-texto'
            : 'bg-gradient-to-b from-[#162333] to-[#0e1722] border-amber-400/40 text-white'
        }`}
      >
        {/* Faixa de destaque no topo (visível nos temas 3D e Claro) */}
        <div className="rk-gm-cel-topbar hidden absolute top-0 inset-x-0 h-2.5 pointer-events-none" />

        {/* Halo de luz superior */}
        <div
          className="rk-gm-cel-halo absolute -top-24 left-1/2 -translate-x-1/2 w-64 h-64 rounded-full blur-3xl opacity-30 pointer-events-none"
          style={{
            background: isSpecialist ? '#fbbf24' : isBoss ? '#a855f7' : '#34d399',
          }}
        />

        {/* Brasão */}
        <div
          className="rk-gm-cel-emblem relative mx-auto w-20 h-20 rounded-3xl flex items-center justify-center mb-5 shadow-xl rk-celebration-pop"
          style={{
            background: isSpecialist
              ? 'linear-gradient(135deg, #fde047 0%, #d97706 100%)'
              : isBoss
              ? 'linear-gradient(135deg, #c084fc 0%, #6d28d9 100%)'
              : 'linear-gradient(135deg, #34d399 0%, #059669 100%)',
          }}
        >
          {isSpecialist ? (
            <Crown size={40} className="text-slate-950 fill-slate-950/20" />
          ) : isBoss ? (
            <Trophy size={38} className="text-white" />
          ) : (
            <CheckCircle2 size={40} className="text-white" />
          )}
        </div>

        <span
          className={`rk-gm-cel-stage-pill inline-flex items-center gap-1.5 max-w-full px-3 py-1 rounded-full border text-[10px] font-black uppercase tracking-widest mb-2.5 ${
            isLight
              ? 'bg-amber-100 border-amber-300 text-amber-800'
              : 'bg-amber-400/15 border-amber-400/35 text-amber-300'
          }`}
        >
          <Sparkles size={12} className="shrink-0" />
          <span className="truncate">{celebration.stageTitle}</span>
        </span>

        <h2 className="rk-gm-cel-heading text-2xl md:text-3xl font-black tracking-tight leading-tight mb-2">
          {heading}
        </h2>
        <p className="rk-gm-cel-subtitle text-xs md:text-sm text-opaco leading-relaxed mb-5">
          {subtitle}
        </p>

        {/* Estrelas com entrada escalonada */}
        <div className="flex items-center justify-center gap-3 mb-5">
          {[1, 2, 3].map((n) => {
            const earned = n <= celebration.starsEarned;
            return (
              <div
                key={n}
                className={earned ? 'rk-celebration-star' : 'rk-gm-cel-star-empty-wrap opacity-25'}
                style={{ animationDelay: `${n * 140}ms` }}
              >
                <Star
                  size={n === 2 ? 42 : 34}
                  className={
                    earned
                      ? 'rk-gm-cel-star-earned text-amber-400 fill-amber-400 drop-shadow-[0_0_16px_rgba(251,191,36,0.75)]'
                      : 'rk-gm-cel-star-empty text-slate-500'
                  }
                />
              </div>
            );
          })}
        </div>

        {/* Aproveitamento */}
        <div
          className={`rk-gm-cel-accuracy inline-flex items-center gap-2 px-4 py-2 rounded-2xl border mb-5 text-xs font-bold ${
            isLight ? 'bg-fundo border-borda' : 'bg-black/25 border-white/10'
          }`}
        >
          <span>Aproveitamento da Rodada:</span>
          <strong className="rk-gm-cel-accuracy-val text-emerald-500 text-base font-black tabular-nums">
            {celebration.accuracy}%
          </strong>
        </div>

        {/* Novas Medalhas Desbloqueadas */}
        {newlyUnlockedMedals.length > 0 && (
          <div
            className={`rk-gm-cel-medals-box p-3.5 rounded-2xl border mb-5 text-left ${
              isLight ? 'bg-amber-50 border-amber-200' : 'bg-amber-500/10 border-amber-400/30'
            }`}
          >
            <span
              className={`rk-gm-cel-medals-label block text-[10px] font-black uppercase tracking-wider mb-1.5 ${
                isLight ? 'text-amber-700' : 'text-amber-400'
              }`}
            >
              Nova(s) Medalha(s) Desbloqueada(s)
            </span>
            <div className="flex flex-wrap gap-1.5">
              {newlyUnlockedMedals.map((m) => (
                <span
                  key={m.id}
                  className="rk-gm-cel-medal-chip inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-amber-400 text-slate-950 text-[11px] font-black"
                >
                  <Award size={12} className="shrink-0" /> {m.title}
                </span>
              ))}
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={onClose}
          className="rk-gm-cel-cta w-full py-3.5 px-6 rounded-2xl bg-gradient-to-r from-emerald-500 to-sky-500 hover:brightness-110 text-white font-black text-sm flex items-center justify-center gap-2 cursor-pointer shadow-lg transition-all active:scale-[0.98]"
        >
          Continuar Jornada <ArrowRight size={17} />
        </button>
      </div>
    </div>
  );
}