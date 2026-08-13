import { supabase } from '../lib/supabase';

export const SystemEngines = {
  // 1. Zera estatísticas do sistema inteiro
  resetGlobalStats: async () => {
    const { error } = await supabase.rpc('reset_global_stats');
    if (error) throw error;
  },

  // 2. Apaga ABSOLUTAMENTE TUDO (Estatísticas + Arquivos)
  wipeGlobalData: async () => {
    const { error } = await supabase.rpc('wipe_global_data');
    if (error) throw error;
  },

  // 3. Zera estatísticas de uma Trilha Específica
  resetTrackStats: async (trackId: string) => {
    const { error } = await supabase.rpc('reset_track_stats', { p_track_id: trackId });
    if (error) throw error;
  },

  // 4. Apaga TUDO de uma Trilha Específica
  wipeTrackData: async (trackId: string) => {
    const { error } = await supabase.rpc('wipe_track_data', { p_track_id: trackId });
    if (error) throw error;
  }
};