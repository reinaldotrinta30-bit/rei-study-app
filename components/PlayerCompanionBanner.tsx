'use client';

import React, { useEffect, useState } from 'react';
import { Crown, Flame, Sparkles, CheckCircle2, AlertCircle } from 'lucide-react';
import {
  PlayerSkinPreferences,
  loadPlayerSkinPreferences,
  getCompanionMessage,
  resolveEffectivePlayerSkin,
} from '../utils/playerSkins';

interface PlayerCompanionBannerProps {
  status: 'idle' | 'correct' | 'wrong';
  streak?: number;
  questionIndex?: number;
  disciplineName?: string;
}

export default function PlayerCompanionBanner({
  status,
  streak = 0,
  questionIndex = 0,
  disciplineName,
}: PlayerCompanionBannerProps) {
  const [skinPrefs, setSkinPrefs] = useState<PlayerSkinPreferences>(() => loadPlayerSkinPreferences());

  useEffect(() => {
    const onUpdate = (e: any) => {
      if (e?.detail) setSkinPrefs(e.detail);
      else setSkinPrefs(loadPlayerSkinPreferences());
    };
    window.addEventListener('reino_player_skin_updated', onUpdate);
    return () => window.removeEventListener('reino_player_skin_updated', onUpdate);
  }, []);

  const effectiveSkin = resolveEffectivePlayerSkin(skinPrefs.skin);
if (effectiveSkin === 'default' || !skinPrefs.showCompanion) return null;

  const message = getCompanionMessage(status, streak, questionIndex);

  return (
    <div className={`rk-companion-row rk-companion-${status} animate-in fade-in duration-300`}>
      <div className="rk-companion-avatar" aria-hidden="true">
        {status === 'correct' ? (
          <CheckCircle2 size={24} />
        ) : status === 'wrong' ? (
          <AlertCircle size={24} />
        ) : (
          <Crown size={24} />
        )}
      </div>

      <div className="rk-companion-bubble">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span className="text-xs md:text-sm font-bold leading-snug">{message}</span>
          <div className="flex items-center gap-1.5 shrink-0">
            {streak >= 2 && (
              <span className="rk-streak-pill">
                <Flame size={12} className="fill-current" /> {streak}x
              </span>
            )}
            {status === 'correct' && (
              <span className="rk-xp-pill">
                <Sparkles size={11} /> +XP
              </span>
            )}
          </div>
        </div>
        {disciplineName && (
          <span className="block text-[10px] uppercase tracking-wider opacity-70 mt-0.5 truncate">
            {disciplineName}
          </span>
        )}
      </div>
    </div>
  );
}