import { useRef, useCallback } from 'react';
import { Q } from '@nozbe/watermelondb';
import { database } from '../database';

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
      await database.write(async () => {
        // 1. SALVA A MÉTRICA BRUTA NO BANCO LOCAL
        await database.get('user_behavior_metrics').create((metric: any) => {
          metric.userId = 'comandante_local'; 
          metric.activityType = activityType;
          metric.disciplineName = discipline || 'geral';
          metric.banca = banca || 'geral';
          metric.responseTimeSeconds = elapsedSeconds;
          metric.isCorrect = isCorrect ?? null;
        });

        // =======================================================================
        // 2. RADAR COGNITIVO (Análise em Tempo Real Local)
        // =======================================================================
        const recent = await database.get('user_behavior_metrics')
          .query(
            Q.where('user_id', 'comandante_local'),
            Q.sortBy('created_at', Q.desc),
            Q.take(3)
          ).fetch();

        if (recent && recent.length === 3) {
          const avg = recent.reduce((acc: number, curr: any) => acc + (curr.responseTimeSeconds || 0), 0) / 3;
          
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

          if (newCognitiveProfile !== "") {
            const uDataArray = await database.get('user_stats').query().fetch();
            if (uDataArray.length > 0) {
              await uDataArray[0].update((u: any) => {
                u.cognitiveProfile = newCognitiveProfile;
              });
            } else {
              // Fallback caso não exista estatística criada ainda
              await database.get('user_stats').create((u: any) => {
                u._raw.id = 'bc881719-36c0-461a-ba94-111ae3a8b43a';
                u.globalElo = 1000;
                u.cognitiveProfile = newCognitiveProfile;
              });
            }
          }
        }
      });
    } catch (err) {
      console.warn('⚠️ [NOB] Falha no radar cognitivo:', err);
    } finally {
      resetTimer();
    }
  }, [activityType, resetTimer]);

  return { resetTimer, trackResponse };
}