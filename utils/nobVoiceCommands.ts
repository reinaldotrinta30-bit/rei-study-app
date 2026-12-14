import {
  NobTutorContext,
  resolveNobTutorMode,
  stripHtmlForPrompt,
} from './nobQuestionTutor';

// ============================================================================
// CONTRATO DE AÇÕES DO PLAYER (MÃOS-LIVRES)
// ============================================================================

export type NobVoiceCommandAction =
  | { type: 'read_item' }
  | { type: 'read_options' }
  | { type: 'read_full' }
  | { type: 'read_explanation' }
  | { type: 'read_back' }
  | { type: 'select_option'; optionId: string }
  | { type: 'confirm_answer' }
  | { type: 'flip_card' }
  | { type: 'review_flashcard'; status: 'acertou' | 'errou' | 'duvida' }
  | { type: 'next_item' }
  | { type: 'previous_item' }
  | { type: 'toggle_attention' }
  | { type: 'append_comment' }
  | { type: 'create_flashcard' }
  | { type: 'open_text' }
  | { type: 'close_text' }
  | { type: 'close_nob' };

export interface NobVoicePlayerActions {
  onSelectOption?: (optionId: string) => void;
  onConfirmAnswer?: () => void;
  onFlipCard?: () => void;
  onReviewFlashcard?: (status: 'acertou' | 'errou' | 'duvida') => void;
  onNextItem?: () => void;
  onPreviousItem?: () => void;
  onToggleAttention?: () => void;
}

export interface NobVoiceCommandMatch {
  action: NobVoiceCommandAction;
  label: string;
  /**
   * Se preenchido, indica que o comando foi reconhecido mas bloqueado pelo modo atual
   * (ex.: tentativa de ler comentário no Modo Norteador) e devolve a frase falada pelo NOB.
   */
  blockedSpeech?: string;
}

export const NOB_VOICE_COMMAND_HINTS: { phrase: string; desc: string }[] = [
  { phrase: '"Lê a questão"', desc: 'Lê enunciado ou frente do card' },
  { phrase: '"Lê as alternativas"', desc: 'Lê as opções em voz alta' },
  { phrase: '"Marca a letra C"', desc: 'Seleciona a alternativa' },
  { phrase: '"Confirmar"', desc: 'Confirma a resposta marcada' },
  { phrase: '"Virar carta"', desc: 'Vira o flashcard' },
  { phrase: '"Próxima"', desc: 'Avança para o próximo item' },
];

// ============================================================================
// NORMALIZAÇÃO E FILTRO ANTI-FALSO POSITIVO
// ============================================================================

function normalizeUtterance(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[.,!?;:"'()\-–—]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripCommandPrefixes(normalized: string): string {
  let text = normalized;

  // Remove vocativos e polidez no início ("ei nob", "por favor", "pode")
  const prefixRegex =
    /^(?:(?:oi|ola|ei|hey|ok|certo|beleza)\s+)?(?:(?:nob|tutor)\s+)?(?:(?:por favor|por gentileza)\s+)?(?:(?:voce pode|pode|consegue|quero que voce|quero|me|faz favor de)\s+)?/;
  text = text.replace(prefixRegex, '').trim();

  // Remove "por favor" ou "nob" no final
  text = text.replace(/\s+(?:por favor|por gentileza|nob|agora|ai)$/, '').trim();
  return text;
}

const QUESTION_OR_DOUBT_GUARD =
  /\b(por que|porque|como assim|explica|explique|qual a diferenca|o que e|o que significa|nao entendi|duvida sobre|sera que|me ajuda|me ajude|dica|macete|exemplo|comenta|justifica|justifique|esta certa|esta errada|e a letra)\b/;

// ============================================================================
// PARSER DETERMINÍSTICO DE COMANDOS DE VOZ (PT-BR)
// ============================================================================

export function parseNobVoiceCommand(
  rawTranscript: string,
  ctx: NobTutorContext
): NobVoiceCommandMatch | null {
  const trimmed = rawTranscript.trim();
  if (!trimmed) return null;

  const normalized = normalizeUtterance(trimmed);
  if (!normalized) return null;

  // Comandos de voz são curtos e diretos — evita capturar explicações longas (especialmente na Prova Oral)
  const words = normalized.split(' ');
  if (normalized.length > 68 || words.length > 9) {
    return null;
  }

  // Se houver tom claro de pergunta/dúvida teórica, entrega ao LLM
  if (QUESTION_OR_DOUBT_GUARD.test(normalized)) {
    return null;
  }

  const cmd = stripCommandPrefixes(normalized);
  if (!cmd) return null;

  const mode = resolveNobTutorMode(ctx);
  const isFlashcard = ctx.itemKind === 'flashcard';
  const isTrueFalse = ctx.itemKind === 'true_false';

  // ---- 1. ENCERRAR / CONTROLE DA GAVETA ----
  if (
    /^(?:fechar|encerra|encerrar|desligar|sair do|tchau|ate logo|dispensar)(?:\s+(?:o\s+)?(?:nob|tutor|voz|microfone))?$/.test(
      cmd
    ) ||
    cmd === 'pode fechar'
  ) {
    return { action: { type: 'close_nob' }, label: 'Encerrar NOB' };
  }

  if (/^(?:ver|abrir|abre|mostrar|mostra)\s+(?:o\s+)?(?:texto|transcricao|chat|conversa|gaveta)$/.test(cmd)) {
    return { action: { type: 'open_text' }, label: 'Abrir texto' };
  }

  if (/^(?:fechar|fecha|ocultar|oculta|esconder|esconde|recolher)\s+(?:o\s+)?(?:texto|transcricao|chat|conversa|gaveta)$/.test(cmd)) {
    return { action: { type: 'close_text' }, label: 'Ocultar texto' };
  }

  // ---- 2. LEITURA EM VOZ ALTA (ZERO TOKENS DE IA) ----
  if (
    /^(?:le|ler|leia)\s+(?:tudo|toda a questao|a questao toda|a questao completa|questao completa|a questao e as alternativas|enunciado e alternativas)$/.test(
      cmd
    )
  ) {
    return { action: { type: 'read_full' }, label: 'Lendo questão completa' };
  }

  if (
    /^(?:le|ler|leia|repete|repetir)\s+(?:a\s+|o\s+)?(?:questao|enunciado|pergunta|item|card|flashcard|frente|frente do card|frente do flashcard)$/.test(
      cmd
    )
  ) {
    return {
      action: { type: 'read_item' },
      label: isFlashcard ? 'Lendo frente' : 'Lendo enunciado',
    };
  }

  if (
    /^(?:(?:le|ler|leia|repete|repetir)\s+(?:as\s+)?(?:alternativas|opcoes)|quais sao as alternativas|quais sao as opcoes)$/.test(
      cmd
    )
  ) {
    if (isFlashcard) return null;
    return { action: { type: 'read_options' }, label: 'Lendo alternativas' };
  }

  if (
    /^(?:le|ler|leia)\s+(?:o\s+|a\s+)?(?:comentario|explicacao|justificativa|gabarito comentado)$/.test(
      cmd
    )
  ) {
    if (isFlashcard) return null;
    if (mode === 'norteador') {
      return {
        action: { type: 'read_explanation' },
        label: 'Comentário bloqueado',
        blockedSpeech:
          'Ainda estamos no modo norteador. Responda a questão primeiro para eu ler o comentário.',
      };
    }
    return { action: { type: 'read_explanation' }, label: 'Lendo comentário' };
  }

  if (/^(?:le|ler|leia)\s+(?:o\s+|a\s+)?(?:verso|resposta|verso do card|verso do flashcard)$/.test(cmd)) {
    if (!isFlashcard) return null;
    if (!ctx.isCardFlipped) {
      return {
        action: { type: 'read_back' },
        label: 'Verso oculto',
        blockedSpeech:
          'A carta ainda não foi virada. Diga virar carta primeiro ou explique o que você lembra.',
      };
    }
    return { action: { type: 'read_back' }, label: 'Lendo verso' };
  }

  // ---- 3. AÇÕES EM QUESTÕES (SELECIONAR ALTERNATIVA / CONFIRMAR) ----
  if (!isFlashcard && ctx.sourcePlayer !== 'simulado_review') {
    // Certo / Errado
    if (isTrueFalse) {
      const tfMatch = cmd.match(
        /^(?:marca|marcar|marque|escolhe|escolher|seleciona|selecionar|assinala|assinalar|coloca|bota|responde|responder)\s+(?:como\s+|a\s+|o\s+)?(certo|certa|verdadeiro|errado|errada|falso)$/
      );
      if (tfMatch) {
        const chosen = /^(?:certo|certa|verdadeiro)$/.test(tfMatch[1]) ? 'C' : 'E';
        if (ctx.isAnswered) {
          return {
            action: { type: 'select_option', optionId: chosen },
            label: 'Questão já respondida',
            blockedSpeech: 'Esta questão já foi respondida.',
          };
        }
        return {
          action: { type: 'select_option', optionId: chosen },
          label: chosen === 'C' ? 'Marcar Certo' : 'Marcar Errado',
        };
      }
    }

    // Múltipla escolha (A, B, C, D, E)
    const optMatch = cmd.match(
      /^(?:marca|marcar|marque|escolhe|escolher|seleciona|selecionar|assinala|assinalar|coloca|bota)\s+(?:a\s+)?(?:(?:letra|alternativa|opcao)\s+)?([a-e])$/
    );
    if (optMatch) {
      const letter = optMatch[1].toUpperCase();
      const exists = (ctx.options || []).some((o) => String(o.id).toUpperCase() === letter);
      if (!exists) {
        return {
          action: { type: 'select_option', optionId: letter },
          label: `Opção ${letter} indisponível`,
          blockedSpeech: `Não encontrei a alternativa ${letter} nesta questão.`,
        };
      }
      if (ctx.isAnswered) {
        return {
          action: { type: 'select_option', optionId: letter },
          label: 'Questão já respondida',
          blockedSpeech: 'Esta questão já foi respondida.',
        };
      }
      return {
        action: { type: 'select_option', optionId: letter },
        label: `Selecionar letra ${letter}`,
      };
    }

    // Confirmar resposta marcada
    if (
      /^(?:confirma|confirmar|confirme|enviar|envia)(?:\s+(?:a\s+)?resposta)?$/.test(cmd) ||
      cmd === 'responder questao'
    ) {
      if (ctx.isAnswered) {
        return {
          action: { type: 'confirm_answer' },
          label: 'Já confirmada',
          blockedSpeech: 'A resposta já está confirmada. Diga próxima para avançar.',
        };
      }
      if (!ctx.selectedAnswer) {
        return {
          action: { type: 'confirm_answer' },
          label: 'Nenhuma opção marcada',
          blockedSpeech: 'Escolha uma alternativa primeiro. Por exemplo, diga marca a letra B.',
        };
      }
      return { action: { type: 'confirm_answer' }, label: 'Confirmar resposta' };
    }
  }

  // ---- 4. AÇÕES EM FLASHCARDS (VIRAR / AUTOAVALIAÇÃO) ----
  if (isFlashcard && ctx.sourcePlayer !== 'simulado_review') {
    if (
      /^(?:vira|virar|vire|girar|gira)(?:\s+(?:a\s+|o\s+)?(?:carta|card|cartao|flashcard))?$/.test(
        cmd
      ) ||
      /^(?:mostrar|mostra|revelar|revela)\s+(?:o\s+|a\s+)?(?:verso|resposta)$/.test(cmd)
    ) {
      return { action: { type: 'flip_card' }, label: 'Virar carta' };
    }

    // Autoavaliação apenas após virar a carta e com comando curto explícito
    if (ctx.isCardFlipped) {
      if (/^(?:(?:marca|marcar|coloca)\s+)?(?:acertei|acerto)$/.test(cmd)) {
        return {
          action: { type: 'review_flashcard', status: 'acertou' },
          label: 'Marcar Acertei',
        };
      }
      if (/^(?:(?:marca|marcar|coloca)\s+)?(?:errei|erro)$/.test(cmd)) {
        return {
          action: { type: 'review_flashcard', status: 'errou' },
          label: 'Marcar Errei',
        };
      }
      if (/^(?:(?:marca|marcar|coloca)\s+)?(?:duvida|fiquei em duvida)$/.test(cmd)) {
        return {
          action: { type: 'review_flashcard', status: 'duvida' },
          label: 'Marcar Dúvida',
        };
      }
    }
  }

  // ---- 5. NAVEGAÇÃO ENTRE ITENS ----
  if (ctx.sourcePlayer !== 'simulado_review') {
    if (
      /^(?:proxima|proximo|avancar|avanca|pular|pula)(?:\s+(?:questao|card|cartao|flashcard|item))?$/.test(
        cmd
      ) ||
      cmd === 'ir para a proxima' ||
      cmd === 'passa para a proxima'
    ) {
      return { action: { type: 'next_item' }, label: 'Próximo item' };
    }

    if (
      /^(?:anterior|voltar|volta)(?:\s+(?:para\s+(?:a\s+|o\s+)?)?(?:questao|card|cartao|flashcard|item))?$/.test(
        cmd
      ) ||
      /^(?:questao|card|flashcard|item)\s+anterior$/.test(cmd)
    ) {
      return { action: { type: 'previous_item' }, label: 'Item anterior' };
    }

    if (
      /^(?:marca|marcar|colocar|coloca|adicionar|adiciona|remover|remove|tira|tirar)\s+(?:como\s+|em\s+|na\s+|da\s+)?(?:central de\s+)?atencao$/.test(
        cmd
      )
    ) {
      return { action: { type: 'toggle_attention' }, label: 'Alternar Atenção' };
    }
  }

  // ---- 6. AÇÕES NO WATERMELONDB (COMENTÁRIO / FLASHCARD DA DÚVIDA) ----
  if (
    !isFlashcard &&
    /^(?:anexa|anexar|salva|salvar|adiciona|adicionar|coloca|colocar)\s+(?:isso\s+|a explicacao\s+|o resumo\s+)?(?:no|ao)\s+comentario$/.test(
      cmd
    )
  ) {
    return { action: { type: 'append_comment' }, label: 'Anexar ao comentário' };
  }

  if (
    /^(?:vira|virar|cria|criar|faz|fazer|gera|gerar|transforma|transformar)\s+(?:isso\s+|em\s+)?(?:um\s+)?flashcard(?:\s+da\s+duvida)?$/.test(
      cmd
    )
  ) {
    return { action: { type: 'create_flashcard' }, label: 'Criar flashcard da dúvida' };
  }

  return null;
}

// ============================================================================
// GERADORES DE TEXTO LIMPO PARA LEITURA ORAL DIRETA DO ITEM
// ============================================================================

export function buildSpokenItemText(
  ctx: NobTutorContext,
  scope: 'item' | 'options' | 'full' | 'explanation' | 'back'
): string {
  if (ctx.itemKind === 'flashcard') {
    if (scope === 'back') {
      const back = stripHtmlForPrompt(ctx.back);
      return back || 'Este flashcard não possui texto no verso.';
    }
    const front = stripHtmlForPrompt(ctx.front);
    return front || 'Este flashcard não possui texto na frente.';
  }

  const promptText = stripHtmlForPrompt(ctx.prompt);
  const optionsText = (ctx.options || [])
    .map((opt) => {
      const optClean = stripHtmlForPrompt(opt.text);
      if (ctx.itemKind === 'true_false') {
        return optClean;
      }
      return `Letra ${opt.id}: ${optClean}.`;
    })
    .join(' ');

  if (scope === 'item') {
    return promptText || 'Esta questão não possui enunciado em texto.';
  }

  if (scope === 'options') {
    if (ctx.itemKind === 'true_false') {
      return 'Esta é uma questão de Certo ou Errado.';
    }
    return optionsText || 'Esta questão não possui alternativas cadastradas.';
  }

  if (scope === 'full') {
    if (ctx.itemKind === 'true_false') {
      return `${promptText}. Questão de Certo ou Errado.`;
    }
    return `${promptText}. Alternativas. ${optionsText}`;
  }

  if (scope === 'explanation') {
    const exp = stripHtmlForPrompt(ctx.explanation);
    return exp || 'Esta questão ainda não tem comentário cadastrado.';
  }

  return promptText;
}