import { useRef, useCallback } from 'react';
import { supabase } from '../lib/supabase';

export function useTelemetry(activityType: 'flashcard' | 'simulation' | 'study' | 'mix') {
  const startTimeRef = useRef<number>(Date.now());

  const resetTimer = useCallback(() => {
    startTimeRef.current = Date.now();
  }, []);

  const trackResponse = useCallback(async (discipline: string, banca: string = 'geral', isCorrect?: boolean) => {
    const elapsedSeconds = Math.round((Date.now() - startTimeRef.current) / 1000);

    // Proteção contra AFK (Longe do Teclado)
    if (elapsedSeconds > 3600) {
       resetTimer();
       return;
    }

    try {
      // 1. SALVA A MÉTRICA BRUTA
      await supabase.from('user_behavior_metrics').insert({
        user_id: 'comandante_local', 
        activity_type: activityType,
        discipline_name: discipline || 'geral',
        banca: banca || 'geral',
        response_time_seconds: elapsedSeconds,
        is_correct: isCorrect ?? null
      });

      // =======================================================================
      // 2. RADAR COGNITIVO (Análise em Tempo Real)
      // =======================================================================
      const { data: recent } = await supabase
        .from('user_behavior_metrics')
        .select('response_time_seconds')
        .eq('user_id', 'comandante_local')
        .order('created_at', { ascending: false })
        .limit(3);

      if (recent && recent.length === 3) {
        const avg = recent.reduce((acc, curr) => acc + curr.response_time_seconds, 0) / 3;
        
        let newCognitiveProfile = "";

        if (avg > 45) {
          // Detectou Lentidão / Cansaço
          newCognitiveProfile = "O aluno está com lentidão na leitura e processamento cognitivo. A partir de agora, gere questões e explicações muito mais curtas e diretas. Evite blocos de texto densos.";
          console.warn(`🧠 [RADAR] Lentidão detectada (Média: ${Math.round(avg)}s). Acionando modo simplificado do NOB.`);
        } else if (avg < 15) {
          // Leitura Dinâmica / Fluxo Rápido
          newCognitiveProfile = "O aluno está em estado de fluxo com leitura dinâmica altamente acelerada. Pode utilizar questões de nível avançado, cascas de banana e textos complexos para testar a atenção profunda.";
          console.warn(`⚡ [RADAR] Leitura Dinâmica detectada (Média: ${Math.round(avg)}s). Acionando modo avançado do NOB.`);
        }

        // Se identificou um padrão fora do comum, reescreve o perfil na tabela user_stats
        // OBS: Usando o ID fixo 'bc881719-36c0-461a-ba94-111ae3a8b43a' que você já utiliza no StudyPlayer local
        if (newCognitiveProfile !== "") {
          await supabase.from('user_stats')
            .update({ cognitive_profile: newCognitiveProfile })
            .eq('id', 'bc881719-36c0-461a-ba94-111ae3a8b43a');
        }
      }

    } catch (err) {
      console.warn('⚠️ [NOB] Falha no radar cognitivo:', err);
    } finally {
      resetTimer();
    }
  }, [activityType, resetTimer]);

  return { resetTimer, trackResponse };
}