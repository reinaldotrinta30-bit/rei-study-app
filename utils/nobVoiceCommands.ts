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
  | { type: 'read_single_option'; optionId: string }
  | { type: 'read_full' }
  | { type: 'read_explanation' }
  | { type: 'read_back' }
  | { type: 'select_option'; optionId: string }
  | { type: 'select_and_confirm'; optionId: string }
  | { type: 'confirm_and_next'; optionId?: string }
  | { type: 'deselect_option' }
  | { type: 'cross_out_option'; optionId: string }
  | { type: 'restore_option'; optionId: string }
  | { type: 'confirm_answer' }
  | { type: 'activate_norteador'; followUpText?: string }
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
  onDeselectOption?: () => void;
  onToggleCrossOut?: (optionId: string, forceState?: boolean) => void;
  onConfirmAnswer?: (overrideOptionId?: string) => void | boolean | Promise<void | boolean>;
  onFlipCard?: () => void;
  onReviewFlashcard?: (status: 'acertou' | 'errou' | 'duvida') => void;
  onNextItem?: () => void;
  onPreviousItem?: () => void;
  onToggleAttention?: () => void;
}

export interface NobVoiceCommandMatch {
  action: NobVoiceCommandAction;
  label: string;
  blockedSpeech?: string;
}

export const NOB_VOICE_COMMAND_HINTS: { phrase: string; desc: string }[] = [
  { phrase: '"Lê o enunciado"', desc: 'Leitura literal da questão' },
  { phrase: '"Lê as alternativas"', desc: 'Lê todas as opções literalmente' },
  { phrase: '"Marca a letra C"', desc: 'Seleciona a alternativa' },
  { phrase: '"Descarta a letra B"', desc: 'Usa a tesourinha na opção' },
  { phrase: '"Desmarcar"', desc: 'Limpa a alternativa marcada' },
  { phrase: '"Confirmar"', desc: 'Confirma a resposta marcada' },
  { phrase: '"Estou com dúvida"', desc: 'Ativa o Modo Norteador' },
];

// ============================================================================
// NORMALIZAÇÃO E DETECÇÃO DE GATILHO EXPLÍCITO DO MODO NORTEADOR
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

  const prefixRegex =
    /^(?:(?:oi|ola|ei|hey|ok|certo|beleza)\s+)?(?:(?:nob|tutor)\s+)?(?:(?:por favor|por gentileza)\s+)?(?:(?:voce pode|pode|consegue|quero que voce|quero|me|faz favor de)\s+)?/;
  text = text.replace(prefixRegex, '').trim();

  text = text.replace(/\s+(?:por favor|por gentileza|nob|agora|ai)$/, '').trim();
  return text;
}

const PURE_NORTEADOR_ONLY_REGEX =
  /^(?:(?:oi|ola|ei|hey|ok)\s+)?(?:(?:nob|tutor)\s+)?(?:(?:por favor|por gentileza)\s+)?(?:(?:ativa|ativar|ative|entra|entrar|abrir|abre|liga|ligar|quero|usa|usar)\s+(?:o\s+)?)?(?:modo\s+norteador|norteador|duvida|estou com duvida|to com duvida|tenho uma duvida|fiquei com duvida|me tira uma duvida|me tire uma duvida|tira uma duvida|tire uma duvida|tirar uma duvida|preciso de ajuda|me ajuda|me ajude|quero ajuda|pode me ajudar|me da uma ajuda|me de uma ajuda|me da uma dica|me de uma dica|dica|nao entendi)(?:\s+(?:nob|por favor|aqui|nessa questao|nesta questao))?$/;

const EXPLICIT_NORTEADOR_IN_SENTENCE_REGEX =
  /\b(?:modo norteador|ativar norteador|me tir[ae] uma duvida|tir[ae]r? uma duvida|estou com duvida|to com duvida|tenho uma duvida|fiquei com duvida|preciso de ajuda|me ajud[ae]|pode me ajudar|quero ajuda|me d[ae] uma (?:ajuda|dica|pista)|nao entendi|explica|explique|qual a diferenca|o que significa|o que e)\b/;

/**
 * Identifica pedido explícito do aluno para sair do Modo Comando e entrar no Modo Norteador.
 */
export function detectExplicitNorteadorRequest(rawTranscript: string): {
  matched: boolean;
  isPureTrigger: boolean;
} {
  const normalized = normalizeUtterance(rawTranscript);
  if (!normalized) return { matched: false, isPureTrigger: false };

  if (PURE_NORTEADOR_ONLY_REGEX.test(normalized)) {
    return { matched: true, isPureTrigger: true };
  }
  if (EXPLICIT_NORTEADOR_IN_SENTENCE_REGEX.test(normalized)) {
    return { matched: true, isPureTrigger: false };
  }
  return { matched: false, isPureTrigger: false };
}

const QUESTION_OR_DOUBT_GUARD =
  /\b(por que|porque|como assim|explica|explique|qual a diferenca|o que e|o que significa|nao entendi|duvida sobre|sera que|me ajuda|me ajude|dica|macete|exemplo|comenta|justifica|justifique|esta certa|esta errada|e a letra)\b/;

function resolveOptionIdFromSpoken(rawToken: string, isTrueFalse: boolean): string | null {
  const token = rawToken.trim().toLowerCase();
  if (isTrueFalse) {
    if (/^(?:c|certo|certa|verdadeiro|verdadeira)$/.test(token)) return 'C';
    if (/^(?:e|errado|errada|falso|falsa)$/.test(token)) return 'E';
  }
  if (/^[a-e]$/.test(token)) return token.toUpperCase();
  return null;
}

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

  const mode = resolveNobTutorMode(ctx);
  const isFlashcard = ctx.itemKind === 'flashcard';
  const isTrueFalse = ctx.itemKind === 'true_false';

  // ---- 0. GATILHO EXPLÍCITO DO MODO NORTEADOR (ANTES DO LIMITE DE PALAVRAS) ----
  if (!isFlashcard && mode === 'comando') {
    const doubtCheck = detectExplicitNorteadorRequest(trimmed);
    if (doubtCheck.matched) {
      return {
        action: {
          type: 'activate_norteador',
          followUpText: doubtCheck.isPureTrigger ? undefined : trimmed,
        },
        label: 'Modo Norteador ativado',
      };
    }
  }

  // Comandos de tela são diretos (permite comandos encadeados como "marca a C, confirma e vai para a próxima")
  const words = normalized.split(' ');
  if (normalized.length > 105 || words.length > 15) {
    return null;
  }

  // Se houver tom claro de pergunta/dúvida teórica (no Norteador/Livre/Prova Oral), entrega ao LLM
  if (QUESTION_OR_DOUBT_GUARD.test(normalized)) {
    return null;
  }

  const cmd = stripCommandPrefixes(normalized);
  if (!cmd) return null;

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

  // ---- 2. LEITURA LITERAL EM VOZ ALTA (ZERO TOKENS / ZERO FIRULA) ----
  if (
    /^(?:le|ler|leia|repete|repetir)\s+(?:tudo|toda a questao|a questao toda|a questao completa|questao completa|a questao e as alternativas|enunciado e alternativas|o enunciado e as alternativas)$/.test(
      cmd
    )
  ) {
    return { action: { type: 'read_full' }, label: 'Lendo questão completa' };
  }

  // Ler uma alternativa isolada (ex: "lê a letra C", "repete a alternativa B")
  if (!isFlashcard && !isTrueFalse) {
    const singleOptRead = cmd.match(
      /^(?:le|ler|leia|repete|repetir)\s+(?:a\s+)?(?:letra|alternativa|opcao)\s+([a-e])$/
    );
    if (singleOptRead) {
      const letter = singleOptRead[1].toUpperCase();
      const exists = (ctx.options || []).some((o) => String(o.id).toUpperCase() === letter);
      if (!exists) {
        return {
          action: { type: 'read_single_option', optionId: letter },
          label: `Opção ${letter} indisponível`,
          blockedSpeech: `Não há alternativa ${letter} nesta questão.`,
        };
      }
      return {
        action: { type: 'read_single_option', optionId: letter },
        label: `Lendo letra ${letter}`,
      };
    }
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
    if (mode === 'comando' || mode === 'norteador') {
      return {
        action: { type: 'read_explanation' },
        label: 'Comentário bloqueado',
        blockedSpeech: 'Confirme a resposta primeiro para eu ler o comentário.',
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
        blockedSpeech: 'A carta ainda não foi virada. Diga virar carta primeiro.',
      };
    }
    return { action: { type: 'read_back' }, label: 'Lendo verso' };
  }

  // ---- 3. AÇÕES EM QUESTÕES (MARCAR, DESMARCAR, TESOURINHA, CONFIRMAR) ----
  if (!isFlashcard && ctx.sourcePlayer !== 'simulado_review') {
    // 3A. Desmarcar alternativa
    if (
      /^(?:desmarca|desmarcar|desmarque|limpa|limpar|tira|tirar|remove|remover|cancela|cancelar)(?:\s+(?:a\s+|o\s+)?(?:marcacao|selecao|resposta|alternativa|opcao|letra(?:\s+[a-e])?))?$/.test(
        cmd
      )
    ) {
      if (ctx.isAnswered) {
        return {
          action: { type: 'deselect_option' },
          label: 'Questão já confirmada',
          blockedSpeech: 'Esta questão já foi confirmada.',
        };
      }
      if (!ctx.selectedAnswer) {
        return {
          action: { type: 'deselect_option' },
          label: 'Nada marcado',
          blockedSpeech: 'Nenhuma alternativa está marcada.',
        };
      }
      return { action: { type: 'deselect_option' }, label: 'Alternativa desmarcada' };
    }

    // 3B. Tesourinha — Descartar / Riscar alternativa
    const crossMatch = cmd.match(
      /^(?:descarta|descartar|descarte|risca|riscar|risque|corta|cortar|corte|elimina|eliminar|elimine|tira|tirar|exclui|excluir|tesoura|tesourinha|passa a tesoura|passar a tesoura)\s+(?:a\s+|na\s+|em\s+|o\s+)?(?:(?:letra|alternativa|opcao)\s+)?(certo|certa|errado|errada|[a-e])$/
    );
    if (crossMatch) {
      const optId = resolveOptionIdFromSpoken(crossMatch[1], isTrueFalse);
      if (optId) {
        const exists = (ctx.options || []).some((o) => String(o.id).toUpperCase() === optId);
        if (!exists) {
          return {
            action: { type: 'cross_out_option', optionId: optId },
            label: `Opção ${optId} indisponível`,
            blockedSpeech: `Não encontrei a alternativa ${optId} nesta questão.`,
          };
        }
        if (ctx.isAnswered) {
          return {
            action: { type: 'cross_out_option', optionId: optId },
            label: 'Questão já respondida',
            blockedSpeech: 'Esta questão já foi respondida.',
          };
        }
        return {
          action: { type: 'cross_out_option', optionId: optId },
          label: `Tesourinha: ${optId}`,
        };
      }
    }

    // 3C. Tesourinha — Restaurar / Desfazer corte
    const restoreMatch = cmd.match(
      /^(?:restaura|restaurar|restaure|descorta|descortar|desrisca|desriscar|desfaz o corte|desfazer o corte|tira o corte|tirar o corte|tira o risco|tirar o risco|tira a tesoura|tirar a tesoura|desfaz a tesoura|volta)\s+(?:a\s+|da\s+|de\s+|na\s+|o\s+)?(?:(?:letra|alternativa|opcao)\s+)?(certo|certa|errado|errada|[a-e])$/
    );
    if (restoreMatch) {
      const optId = resolveOptionIdFromSpoken(restoreMatch[1], isTrueFalse);
      if (optId) {
        if (ctx.isAnswered) {
          return {
            action: { type: 'restore_option', optionId: optId },
            label: 'Questão já respondida',
            blockedSpeech: 'Esta questão já foi respondida.',
          };
        }
        return {
          action: { type: 'restore_option', optionId: optId },
          label: `Restaurada: ${optId}`,
        };
      }
    }

    // 3C-2. Marcar (opcional) + Confirmar + Ir para a próxima questão (atômico)
    const nextSuffix =
      '(?:e\\s+)?(?:ja\\s+)?(?:vai|va|ir|passa|passar|avanca|avancar|pula|pular|segue|seguir)\\s+(?:para\\s+(?:a\\s+|o\\s+)?)?(?:proxima|proximo)(?:\\s+(?:questao|item))?|(?:e\\s+)?(?:ja\\s+)?(?:proxima|proximo)(?:\\s+(?:questao|item))?';

    const fullChainWithOpt =
      cmd.match(
        new RegExp(
          `^(?:marca|marcar|marque|escolhe|escolher|seleciona|selecionar)\\s+(?:como\\s+|a\\s+|o\\s+)?(?:(?:letra|alternativa|opcao)\\s+)?(certo|certa|verdadeiro|errado|errada|falso|[a-e])\\s+(?:e\\s+)?(?:confirma|confirmar|confirme|envia|enviar)(?:\\s+(?:a\\s+)?(?:resposta|ela))?\\s+(?:${nextSuffix})$`
        )
      ) ||
      cmd.match(
        new RegExp(
          `^(?:(?:marca|marcar|marque)\\s+e\\s+(?:confirma|confirmar|confirme)|(?:confirma|confirmar|confirme)|(?:responde|responder))\\s+(?:como\\s+|a\\s+|o\\s+)?(?:(?:letra|alternativa|opcao)\\s+)?(certo|certa|verdadeiro|errado|errada|falso|[a-e])\\s+(?:${nextSuffix})$`
        )
      );

    if (fullChainWithOpt) {
      const optId = resolveOptionIdFromSpoken(fullChainWithOpt[1], isTrueFalse);
      if (optId) {
        const exists = (ctx.options || []).some((o) => String(o.id).toUpperCase() === optId);
        if (!exists) {
          return {
            action: { type: 'confirm_and_next', optionId: optId },
            label: `Opção ${optId} indisponível`,
            blockedSpeech: `Não encontrei a alternativa ${optId} nesta questão.`,
          };
        }
        if (ctx.isAnswered) {
          return { action: { type: 'next_item' }, label: 'Próximo item' };
        }
        return {
          action: { type: 'confirm_and_next', optionId: optId },
          label: `Confirmar ${isTrueFalse ? (optId === 'C' ? 'Certo' : 'Errado') : optId} e próxima`,
        };
      }
    }

    const confirmAndNextOnly = cmd.match(
      new RegExp(
        `^(?:confirma|confirmar|confirme|envia|enviar)(?:\\s+(?:a\\s+)?resposta)?\\s+(?:${nextSuffix})$`
      )
    );
    if (confirmAndNextOnly) {
      if (ctx.isAnswered) {
        return { action: { type: 'next_item' }, label: 'Próximo item' };
      }
      if (!ctx.selectedAnswer) {
        return {
          action: { type: 'confirm_and_next' },
          label: 'Nenhuma opção marcada',
          blockedSpeech: 'Escolha uma alternativa primeiro.',
        };
      }
      return {
        action: { type: 'confirm_and_next' },
        label: 'Confirmar e próxima',
      };
    }

    // 3D. Marcar e Confirmar em um único comando (ex: "marca e confirma a C", "confirma a B", "responde errado")
    const selectConfirmMatch = cmd.match(
      /^(?:(?:marca|marcar|marque)\s+e\s+(?:confirma|confirmar|confirme)|(?:confirma|confirmar|confirme)|(?:responde|responder))\s+(?:como\s+|a\s+|o\s+)?(?:(?:letra|alternativa|opcao)\s+)?(certo|certa|verdadeiro|errado|errada|falso|[a-e])$/
    ) ||
      cmd.match(
        /^(?:marca|marcar|marque)\s+(?:a\s+)?(?:(?:letra|alternativa|opcao)\s+)?(certo|certa|verdadeiro|errado|errada|falso|[a-e])\s+e\s+(?:confirma|confirmar|confirme)$/
      );
    if (selectConfirmMatch) {
      const optId = resolveOptionIdFromSpoken(selectConfirmMatch[1], isTrueFalse);
      if (optId) {
        const exists = (ctx.options || []).some((o) => String(o.id).toUpperCase() === optId);
        if (!exists) {
          return {
            action: { type: 'select_and_confirm', optionId: optId },
            label: `Opção ${optId} indisponível`,
            blockedSpeech: `Não encontrei a alternativa ${optId} nesta questão.`,
          };
        }
        if (ctx.isAnswered) {
          return {
            action: { type: 'select_and_confirm', optionId: optId },
            label: 'Questão já respondida',
            blockedSpeech: 'Esta questão já foi respondida.',
          };
        }
        return {
          action: { type: 'select_and_confirm', optionId: optId },
          label: `Confirmar ${isTrueFalse ? (optId === 'C' ? 'Certo' : 'Errado') : `letra ${optId}`}`,
        };
      }
    }

    // 3E. Selecionar Certo / Errado
    if (isTrueFalse) {
      const tfMatch = cmd.match(
        /^(?:marca|marcar|marque|escolhe|escolher|seleciona|selecionar|assinala|assinalar|coloca|bota)\s+(?:como\s+|a\s+|o\s+)?(certo|certa|verdadeiro|errado|errada|falso)$/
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

    // 3F. Selecionar Múltipla Escolha (A–E)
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

    // 3G. Confirmar resposta já marcada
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
          blockedSpeech: 'Escolha uma alternativa primeiro.',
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
// GERADORES DE TEXTO LIMPO E LITERAL PARA LEITURA ORAL DIRETA DO ITEM
// ============================================================================

export function buildSpokenItemText(
  ctx: NobTutorContext,
  scope: 'item' | 'options' | 'single_option' | 'full' | 'explanation' | 'back',
  optionId?: string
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

  if (scope === 'single_option' && optionId) {
    const target = (ctx.options || []).find(
      (o) => String(o.id).toUpperCase() === optionId.toUpperCase()
    );
    if (!target) return `Alternativa ${optionId} não encontrada.`;
    const optClean = stripHtmlForPrompt(target.text);
    return ctx.itemKind === 'true_false' ? optClean : `Letra ${target.id}: ${optClean}.`;
  }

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
      return 'Questão de Certo ou Errado.';
    }
    return optionsText || 'Esta questão não possui alternativas cadastradas.';
  }

  if (scope === 'full') {
    if (ctx.itemKind === 'true_false') {
      return `${promptText}. Certo ou Errado.`;
    }
    return `${promptText}. ${optionsText}`;
  }

  if (scope === 'explanation') {
    const exp = stripHtmlForPrompt(ctx.explanation);
    return exp || 'Esta questão ainda não tem comentário cadastrado.';
  }

  return promptText;
}