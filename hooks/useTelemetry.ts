import { useRef, useCallback } from 'react';
import { supabase } from '../lib/supabase';

export function useTelemetry(activityType: 'flashcard' | 'simulation' | 'study' | 'mix') {
  const startTimeRef = useRef<number>(Date.now());

  // Zera o cronômetro (usado quando a próxima questão carregar)
  const resetTimer = useCallback(() => {
    startTimeRef.current = Date.now();
  }, []);

  // Envia o tempo DIRETAMENTE para o Supabase (garantindo suporte Mobile/PWA)
  const trackResponse = useCallback(async (discipline: string, banca: string = 'geral', isCorrect?: boolean) => {
    const elapsedSeconds = Math.round((Date.now() - startTimeRef.current) / 1000);

    // Proteção: Se o aluno deixou o celular aberto e foi almoçar (mais de 1 hora), ignoramos a métrica para não poluir o perfil
    if (elapsedSeconds > 3600) {
       resetTimer();
       return;
    }

    try {
      // Disparo Assíncrono Direto para o Banco (Fire and Forget)
      const { error } = await supabase.from('user_behavior_metrics').insert({
        user_id: 'comandante_local', // Se tiver sistema de login futuro, substitui pela ID real
        activity_type: activityType,
        discipline_name: discipline || 'geral',
        banca: banca || 'geral',
        response_time_seconds: elapsedSeconds,
        is_correct: isCorrect ?? null
      });

      if (error) {
        console.warn('⚠️ [NOB] Erro ao gravar telemetria:', error.message);
      } else {
        console.log(`⏱️ [NOB] Métrica Salva: ${elapsedSeconds} segundos em ${banca}`);
      }

    } catch (err) {
      console.warn('⚠️ [NOB] Falha de rede na telemetria silenciosa:', err);
    } finally {
      // Já prepara o cronômetro para a próxima questão automaticamente
      resetTimer();
    }
  }, [activityType, resetTimer]);

  return { resetTimer, trackResponse };
}