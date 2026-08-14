import { useRef, useCallback } from 'react';

export function useTelemetry(activityType: 'flashcard' | 'simulation' | 'study' | 'mix') {
  const startTimeRef = useRef<number>(Date.now());

  // Zera o cronômetro (usado quando a próxima questão carregar)
  const resetTimer = useCallback(() => {
    startTimeRef.current = Date.now();
  }, []);

  // Envia o tempo para a API (usado quando o usuário responde)
  const trackResponse = useCallback(async (discipline: string, banca: string = 'geral', isCorrect?: boolean) => {
    const elapsedSeconds = Math.round((Date.now() - startTimeRef.current) / 1000);

    try {
      // Disparo assíncrono "Fire and Forget" (não trava a interface)
      fetch('/api/telemetry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          activity_type: activityType,
          discipline_name: discipline,
          banca: banca,
          response_time_seconds: elapsedSeconds,
          is_correct: isCorrect ?? null
        })
      });
    } catch (err) {
      console.warn('Erro silencioso na telemetria:', err);
    } finally {
      // Já prepara o cronômetro para a próxima questão automaticamente
      resetTimer();
    }
  }, [activityType, resetTimer]);

  return { resetTimer, trackResponse };
}