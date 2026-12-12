'use client';

import React, { useState } from 'react';
import {
  X,
  Trophy,
  Crown,
  Star,
  Flame,
  Award,
  Shield,
  Target,
  Zap,
  Brain,
  Swords,
  Rocket,
  Lock,
  CheckCircle2,
  Play,
  Sparkles,
} from 'lucide-react';
import {
  GamifiedMapData,
  GamificationMedal,
  ReviewMission,
} from '../utils/gamificationEngine';

interface GamificationRewardsModalProps {
  mapData: GamifiedMapData;
  isLight: boolean;
  initialTab?: 'medals' | 'missions';
  onClose: () => void;
  onLaunchMission: (mission: ReviewMission) => void;
}

const MedalIcon: React.FC<{ iconKey: GamificationMedal['iconKey']; size?: number }> = ({
  iconKey,
  size = 20,
}) => {
  switch (iconKey) {
    case 'rocket':
      return <Rocket size={size} />;
    case 'star':
      return <Star size={size} />;
    case 'target':
      return <Target size={size} />;
    case 'crown':
      return <Crown size={size} />;
    case 'trophy':
      return <Trophy size={size} />;
    case 'flame':
      return <Flame size={size} />;
    case 'brain':
      return <Brain size={size} />;
    case 'swords':
      return <Swords size={size} />;
    case 'shield':
      return <Shield size={size} />;
    default:
      return <Award size={size} />;
  }
};

const TIER_STYLES: Record<
  GamificationMedal['tier'],
  { label: string; badge: string; iconBg: string; border: string }
> = {
  bronze: {
    label: 'Bronze',
    badge: 'bg-orange-500/15 text-orange-400',
    iconBg: 'from-orange-600 to-amber-500 text-white',
    border: 'border-orange-500/40',
  },
  silver: {
    label: 'Prata',
    badge: 'bg-slate-400/20 text-slate-300',
    iconBg: 'from-slate-400 to-slate-200 text-slate-950',
    border: 'border-slate-300/45',
  },
  gold: {
    label: 'Ouro',
    badge: 'bg-amber-400/20 text-amber-400',
    iconBg: 'from-amber-400 to-yellow-300 text-slate-950',
    border: 'border-amber-400/55',
  },
  legendary: {
    label: 'Lendária',
    badge: 'bg-purple-500/20 text-purple-300',
    iconBg: 'from-purple-500 via-fuchsia-500 to-amber-400 text-white',
    border: 'border-purple-400/65',
  },
};

export default function GamificationRewardsModal({
  mapData,
  isLight,
  initialTab = 'medals',
  onClose,
  onLaunchMission,
}: GamificationRewardsModalProps) {
  const [activeTab, setActiveTab] = useState<'medals' | 'missions'>(initialTab);
  const { medals, reviewMissions, summary } = mapData;

  const unlockedCount = medals.filter((m) => m.unlocked).length;
  const surfaceCls = isLight ? 'bg-fundo border-borda' : 'bg-[#0e1621] border-white/10';

  return (
    <div className="fixed inset-0 z-[130] flex items-center justify-center p-4 max-md:p-0 max-md:items-end">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />

      <div
        className={`rk-modal-shell relative z-10 w-full max-w-2xl max-h-[90dvh] flex flex-col border shadow-2xl overflow-hidden md:rounded-[2rem] max-md:rounded-t-3xl animate-in md:zoom-in-95 max-md:slide-in-from-bottom duration-200 ${
          isLight ? 'bg-white border-borda text-texto' : 'bg-[#121c27] border-white/10 text-white'
        }`}
      >
        {/* Cabeçalho */}
        <div
          className={`p-5 md:p-6 border-b flex items-center justify-between gap-3 shrink-0 ${
            isLight ? 'border-borda bg-white' : 'border-white/10 bg-[#0e1722]'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-amber-400 to-yellow-600 text-slate-950 flex items-center justify-center shrink-0 shadow-md">
              <Trophy size={20} />
            </div>
            <div className="min-w-0">
              <h3 className="text-base md:text-lg font-black truncate">
                Sala de Conquistas & Missões
              </h3>
              <p className="text-xs text-opaco truncate">
                Recompensas por domínio real e missões táticas de revisão
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full bg-hover text-opaco hover:text-texto cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Painel de Indicadores Rápidos */}
        <div
          className={`px-5 py-3.5 border-b grid grid-cols-4 gap-2 shrink-0 ${
            isLight ? 'bg-fundo/70 border-borda' : 'bg-[#0c141e] border-white/10'
          }`}
        >
          <div className={`p-2.5 rounded-xl border text-center ${surfaceCls}`}>
            <span className="flex items-center justify-center gap-1 text-base md:text-lg font-black text-orange-500">
              <Flame size={16} className="fill-orange-500/30" /> {summary.studyStreakDays}d
            </span>
            <span className="text-[9px] font-bold uppercase tracking-wider text-opaco">
              Sequência
            </span>
          </div>

          <div className={`p-2.5 rounded-xl border text-center ${surfaceCls}`}>
            <span className="flex items-center justify-center gap-1 text-base md:text-lg font-black text-amber-400">
              <Award size={16} /> {unlockedCount}/{medals.length}
            </span>
            <span className="text-[9px] font-bold uppercase tracking-wider text-opaco">
              Medalhas
            </span>
          </div>

          <div className={`p-2.5 rounded-xl border text-center ${surfaceCls}`}>
            <span className="flex items-center justify-center gap-1 text-base md:text-lg font-black text-yellow-400">
              <Crown size={16} /> {summary.specialistStages}
            </span>
            <span className="text-[9px] font-bold uppercase tracking-wider text-opaco">
              Especialista
            </span>
          </div>

          <div className={`p-2.5 rounded-xl border text-center ${surfaceCls}`}>
            <span className="flex items-center justify-center gap-1 text-base md:text-lg font-black text-cyan-400">
              {summary.userElo}
            </span>
            <span className="text-[9px] font-bold uppercase tracking-wider text-opaco">
              XP / ELO
            </span>
          </div>
        </div>

        {/* Abas */}
        <div
          className={`px-5 pt-3 pb-2 border-b flex gap-2 shrink-0 ${
            isLight ? 'border-borda' : 'border-white/10'
          }`}
        >
          <button
            type="button"
            onClick={() => setActiveTab('medals')}
            className={`px-4 py-2 rounded-xl text-xs font-black transition-all cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'medals'
                ? 'bg-amber-500 text-slate-950 shadow-sm'
                : 'text-opaco hover:text-texto hover:bg-hover'
            }`}
          >
            <Award size={14} /> Medalhas ({unlockedCount}/{medals.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('missions')}
            className={`px-4 py-2 rounded-xl text-xs font-black transition-all cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'missions'
                ? 'bg-sky-600 text-white shadow-sm'
                : 'text-opaco hover:text-texto hover:bg-hover'
            }`}
          >
            <Sparkles size={14} /> Missões de Revisão ({reviewMissions.length})
          </button>
        </div>

        {/* Corpo */}
        <div className="flex-1 overflow-y-auto p-5 custom-scrollbar">
          {activeTab === 'medals' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {medals.map((medal) => {
                const style = TIER_STYLES[medal.tier];
                const pct = Math.min(100, Math.round((medal.current / Math.max(1, medal.target)) * 100));

                return (
                  <div
                    key={medal.id}
                    className={`p-4 rounded-2xl border flex flex-col gap-3 transition-all ${
                      medal.unlocked
                        ? isLight
                          ? `bg-white ${style.border} shadow-md`
                          : `bg-[#152231] ${style.border} shadow-lg`
                        : `${surfaceCls} opacity-75`
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <div
                        className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 shadow-md ${
                          medal.unlocked
                            ? `bg-gradient-to-br ${style.iconBg}`
                            : isLight
                            ? 'bg-slate-200 text-slate-500'
                            : 'bg-white/10 text-slate-500'
                        }`}
                      >
                        {medal.unlocked ? <MedalIcon iconKey={medal.iconKey} size={20} /> : <Lock size={18} />}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1.5 mb-0.5">
                          <span className="font-black text-sm truncate">{medal.title}</span>
                          <span className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase ${style.badge}`}>
                            {style.label}
                          </span>
                        </div>
                        <p className="text-[11px] text-opaco leading-snug">{medal.description}</p>
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between text-[10px] font-bold mb-1">
                        <span className={medal.unlocked ? 'text-emerald-500 flex items-center gap-1' : 'text-opaco'}>
                          {medal.unlocked ? (
                            <>
                              <CheckCircle2 size={11} /> Desbloqueada
                            </>
                          ) : (
                            'Em progresso'
                          )}
                        </span>
                        <span className="text-texto font-black">
                          {medal.current}/{medal.target}
                        </span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-black/20 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${
                            medal.unlocked
                              ? 'bg-gradient-to-r from-emerald-400 to-amber-400'
                              : 'bg-sky-500/70'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {reviewMissions.length === 0 ? (
                <div className={`p-10 rounded-2xl border border-dashed text-center flex flex-col items-center gap-2 ${surfaceCls}`}>
                  <CheckCircle2 size={34} className="text-emerald-500" />
                  <h4 className="font-black text-base">Tudo em dia nesta trilha!</h4>
                  <p className="text-xs text-opaco max-w-sm">
                    Você não tem erros pendentes, flashcards FSRS vencidos nem itens marcados na Atenção para esta trilha agora.
                  </p>
                </div>
              ) : (
                reviewMissions.map((mission) => {
                  const accent =
                    mission.id === 'error_rescue'
                      ? {
                          icon: <Target size={20} />,
                          box: 'from-red-600 to-rose-500 text-white',
                          badge: 'bg-red-500/15 text-red-400 border-red-500/30',
                          btn: 'bg-red-600 hover:bg-red-700 text-white',
                        }
                      : mission.id === 'fsrs_due'
                      ? {
                          icon: <Zap size={20} />,
                          box: 'from-orange-500 to-amber-500 text-white',
                          badge: 'bg-orange-500/15 text-orange-400 border-orange-500/30',
                          btn: 'bg-orange-500 hover:bg-orange-600 text-white',
                        }
                      : {
                          icon: <Sparkles size={20} />,
                          box: 'from-purple-600 to-indigo-500 text-white',
                          badge: 'bg-purple-500/15 text-purple-400 border-purple-500/30',
                          btn: 'bg-purple-600 hover:bg-purple-700 text-white',
                        };

                  return (
                    <div
                      key={mission.id}
                      className={`p-4 md:p-5 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${surfaceCls}`}
                    >
                      <div className="flex items-start gap-3.5 min-w-0">
                        <div
                          className={`w-12 h-12 rounded-2xl bg-gradient-to-br ${accent.box} flex items-center justify-center shrink-0 shadow-md`}
                        >
                          {accent.icon}
                        </div>
                        <div className="min-w-0">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider border mb-1 ${accent.badge}`}
                          >
                            {mission.badge}
                          </span>
                          <h4 className="font-black text-sm md:text-base">{mission.title}</h4>
                          <p className="text-xs text-opaco mt-0.5">{mission.subtitle}</p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onLaunchMission(mission);
                        }}
                        className={`px-4 py-2.5 rounded-xl font-black text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-md shrink-0 transition-transform active:scale-95 ${accent.btn}`}
                      >
                        <Play size={14} className="fill-current" /> Iniciar Missão
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}