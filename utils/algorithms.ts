// utils/algorithms.ts

/**
 * MOTOR 2: SISTEMA ELO (Para Questões)
 * Calcula a nova proficiência do usuário e a nova dificuldade da questão.
 */
export function calculateElo(userElo: number, questionElo: number, isCorrect: boolean, kFactor: number = 32) {
  // Calcula a probabilidade de acerto do usuário (Expectativa)
  const expectedUser = 1 / (1 + Math.pow(10, (questionElo - userElo) / 400));

  // Placar real (1 para acerto, 0 para erro)
  const actualScore = isCorrect ? 1 : 0;

  // Atualiza os Ratings (Se acertou, ganha do rating da questão; Se errou, doa rating para a questão)
  const newUserElo = userElo + kFactor * (actualScore - expectedUser);
  const newQuestionElo = questionElo + kFactor * ((1 - actualScore) - (1 - expectedUser));

  return {
    // Retorna arredondado para uma casa decimal (Ex: 1015.4)
    newUserElo: Math.round(newUserElo * 10) / 10,
    newQuestionElo: Math.round(newQuestionElo * 10) / 10
  };
}

/**
 * MOTOR 1: FSRS CALIBRADO (Para Flashcards)
 * Calcula a próxima data de revisão baseado na Dificuldade (D) e Estabilidade (S),
 * com virada de dia às 04:00 no fuso local (padrão Anki) para intervalos >= 1 dia.
 */
export function calculateNextReview(
  status: 'errou' | 'duvida' | 'acertou',
  currentStability: number,
  currentDifficulty: number,
  reps: number
) {
  const safeStability = currentStability > 0 ? currentStability : 1;
  const safeDifficulty = currentDifficulty > 0 ? currentDifficulty : 5;

  let newStability = safeStability;
  let newDifficulty = safeDifficulty;
  let intervalDays = 1;

  if (reps === 0) {
    // Primeiro contato com o Flashcard
    if (status === 'errou') {
      newStability = 0.5;
      newDifficulty = 7;
      intervalDays = 0; // Volta a aparecer hoje mesmo
    } else if (status === 'duvida') {
      newStability = 1;
      newDifficulty = 5.5;
      intervalDays = 1; // Aparece amanhã
    } else {
      newStability = 2.5;
      newDifficulty = 4;
      intervalDays = 2; // Aparece daqui a 2 dias
    }
  } else {
    // Cartão já está em Revisão (reps > 0)
    if (status === 'errou') {
      newDifficulty = Math.min(safeDifficulty + 2, 10); // Fica mais difícil (máx 10)
      newStability = Math.max(safeStability * 0.2, 0.5); // Estabilidade desaba, forçando revisão urgente
      intervalDays = 0;
    } else if (status === 'duvida') {
      newDifficulty = Math.min(safeDifficulty + 1, 10);
      newStability = Math.max(safeStability * 1.2, 1); // Cresce devagar, mínimo 1 dia
      intervalDays = Math.max(1, Math.round(newStability));
    } else {
      newDifficulty = Math.max(safeDifficulty - 1, 1); // Fica mais fácil (mín 1)
      const multiplier = 3 - (newDifficulty / 10);
      newStability = Math.max(safeStability * multiplier, 1);
      intervalDays = Math.max(1, Math.round(newStability));
    }
  }

  // Gera a próxima data respeitando virada de dia local às 04:00 (evita travar revisões noturnas)
  const nextReviewDate = new Date();
  if (intervalDays >= 1) {
    nextReviewDate.setDate(nextReviewDate.getDate() + intervalDays);
    nextReviewDate.setHours(4, 0, 0, 0);
  }

  return {
    newStability: parseFloat(newStability.toFixed(2)),
    newDifficulty: parseFloat(newDifficulty.toFixed(2)),
    nextReview: nextReviewDate.toISOString()
  };
}