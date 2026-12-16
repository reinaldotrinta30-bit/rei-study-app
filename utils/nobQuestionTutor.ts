export type NobProvider = 'gemini' | 'gemini_lite' | 'openai' | 'groq';

export interface NobProviderOption {
  id: NobProvider;
  label: string;
  shortLabel: string;
  badge: string;
}

export const NOB_PROVIDER_OPTIONS: NobProviderOption[] = [
  { id: 'gemini_lite', label: 'Gemini Flash Lite (Rápido)', shortLabel: 'Flash Lite', badge: 'Rápido' },
  { id: 'gemini', label: 'Gemini Flash (Padrão)', shortLabel: 'Gemini Flash', badge: 'Padrão' },
  { id: 'groq', label: 'DeepSeek / Llama (Groq)', shortLabel: 'Groq', badge: 'Veloz' },
  { id: 'openai', label: 'ChatGPT (OpenAI)', shortLabel: 'OpenAI', badge: 'GPT' },
];

export type NobTutorItemKind = 'multiple_choice' | 'true_false' | 'flashcard';

export type NobTutorMode = 'comando' | 'norteador' | 'prova_oral' | 'dialogo_livre';

export type NobTutorSourcePlayer = 'study' | 'flashcard' | 'mix' | 'simulado_review';

export interface NobTutorOption {
  id: string;
  text: string;
}

export interface NobTutorContext {
  itemId: string;
  itemKind: NobTutorItemKind;
  sourcePlayer: NobTutorSourcePlayer;
  disciplineId?: string | null;
  disciplineName?: string | null;
  topicId?: string | null;
  topicName?: string | null;
  // Campos de questão (multiple_choice / true_false)
  prompt?: string;
  options?: NobTutorOption[];
  correctAnswer?: string[];
  explanation?: string;
  isAnswered: boolean;
  selectedAnswer?: string | null;
  wasCorrect?: boolean | null;
  norteadorUnlocked?: boolean;
  crossedOutOptions?: string[];
  // Campos de flashcard
  front?: string;
  back?: string;
  isCardFlipped?: boolean;
  // Histórico prévio do aluno neste item
  previousErrorsCount?: number;
  previousAttemptsCount?: number;
}

export interface NobTutorMessage {
  id: string;
  role: 'user' | 'nob';
  text: string;
  createdAt: number;
  modeAtTurn: NobTutorMode;
  isStreaming?: boolean;
}

export interface NobModeMeta {
  id: NobTutorMode;
  label: string;
  shortLabel: string;
  hint: string;
}

export const NOB_MODE_META: Record<NobTutorMode, NobModeMeta> = {
  comando: {
    id: 'comando',
    label: 'Modo Comando',
    shortLabel: 'Comando',
    hint: 'Leitura literal e comandos diretos • Diga "dúvida" para ajuda',
  },
  norteador: {
    id: 'norteador',
    label: 'Modo Norteador',
    shortLabel: 'Norteador',
    hint: 'Guia socrático sem revelar o gabarito',
  },
  prova_oral: {
    id: 'prova_oral',
    label: 'Modo Prova Oral',
    shortLabel: 'Prova Oral',
    hint: 'Explique o que lembra antes de virar a carta',
  },
  dialogo_livre: {
    id: 'dialogo_livre',
    label: 'Diálogo Livre',
    shortLabel: 'Livre',
    hint: 'Discussão aberta sobre gabarito, erros e macetes',
  },
};

/**
- Determina automaticamente o modo pedagógico com base no estado atual do card.
 */
export function resolveNobTutorMode(ctx: NobTutorContext): NobTutorMode {
  if (ctx.itemKind === 'flashcard') {
    return ctx.isCardFlipped ? 'dialogo_livre' : 'prova_oral';
  }
  if (ctx.isAnswered) return 'dialogo_livre';
  return ctx.norteadorUnlocked ? 'norteador' : 'comando';
}
/**
 * Converte HTML rico (TipTap / parsePlayerContent / KaTeX) em texto limpo para o prompt da IA.
 */
export function stripHtmlForPrompt(raw?: string | null): string {
  if (!raw || typeof raw !== 'string') return '';
  let text = raw;

  // Preserva sinalização de imagens para o NOB não alucinar conteúdo visual
  text = text.replace(/<img\b[^>]*>/gi, ' [imagem exibida na tela] ');

  // Se houver blocos KaTeX renderizados, tenta extrair a anotação LaTeX original antes de limpar tags
  text = text.replace(
    /<annotation encoding="application\/x-tex">([\s\S]*?)<\/annotation>/gi,
    ' $1 '
  );
  // Remove a camada visual duplicada do KaTeX para não repetir símbolos no prompt
  text = text.replace(/<span class="katex-html"[\s\S]*?<\/span>/gi, '');

  text = text
    .replace(/<\s*br\s*\/?>/gi, '\n')
    .replace(/<\/\s*(p|div|li|h[1-6]|blockquote|tr)\s*>/gi, '\n')
    .replace(/<\s*li\b[^>]*>/gi, '- ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();

  return text;
}

/**
 * Formata a lista de alternativas em texto limpo.
 */
function formatOptionsForPrompt(options?: NobTutorOption[]): string {
  if (!options || options.length === 0) return '(sem alternativas)';
  return options
    .map((opt) => `${opt.id}) ${stripHtmlForPrompt(opt.text)}`)
    .join('\n');
}

/**
 * Normaliza o gabarito para exibição interna no prompt.
 */
function formatCorrectAnswer(ctx: NobTutorContext): string {
  const answers = ctx.correctAnswer || [];
  if (answers.length === 0) return 'Não informado';
  if (ctx.itemKind === 'true_false') {
    const first = answers[0].toUpperCase();
    return first.startsWith('C') ? 'CERTO (C)' : 'ERRADO (E)';
  }
  return answers.join(', ').toUpperCase();
}

/**
 * Lê o perfil cognitivo salvo localmente pelo PesquisaMestre (se existir).
 */
export function getLocalLearningProfile(): string {
  if (typeof window === 'undefined') return '';
  try {
    return localStorage.getItem('nob_learning_profile')?.trim() || '';
  } catch {
    return '';
  }
}

/**
 * Constrói o systemInstruction completo e blindado para o Tutor por Voz do NOB.
 */
export function buildTutorSystemPrompt(
  ctx: NobTutorContext,
  options?: {
    learningProfile?: string;
    transitionNotice?: string | null;
  }
): string {
  const mode = resolveNobTutorMode(ctx);
  const learningProfile = options?.learningProfile ?? getLocalLearningProfile();

  const disciplineLabel = ctx.disciplineName?.trim() || 'Não informada';
  const topicLabel = ctx.topicName?.trim() || 'Geral';

  const historyLines: string[] = [];
  if (typeof ctx.previousErrorsCount === 'number' && ctx.previousErrorsCount > 0) {
    historyLines.push(
      `HISTÓRICO DE REINCIDÊNCIA: O aluno já errou este item ${ctx.previousErrorsCount} vez(es) anteriormente (em ${ctx.previousAttemptsCount || ctx.previousErrorsCount} tentativa(s)). Seja especialmente cuidadoso para blindar o ponto de confusão.`
    );
  }
  if (learningProfile) {
    historyLines.push(`PERFIL DE APRENDIZAGEM DO ALUNO: ${learningProfile}`);
  }
  if (options?.transitionNotice) {
    historyLines.push(`EVENTO AO VIVO NA TELA: ${options.transitionNotice}`);
  }

  const voiceStyleBlock = `
=== ESTILO DE FALA PARA VOZ (OBRIGATÓRIO) ===
- Você é o NOB, tutor particular de voz do StudyKing. Fale em português do Brasil natural, claro, direto e estratégico.
- Sua resposta será LIDA EM VOZ ALTA por síntese de voz. Portanto:
  1. NÃO use Markdown pesado (evite asteriscos, listas com hífen, títulos com #, tabelas ou blocos de código).
  2. NÃO use LaTeX bruto ($...$, \\frac, etc.). Escreva expressões matemáticas por extenso natural (ex: "x ao quadrado", "dois terços", "raiz quadrada de x").
  3. Escreva em parágrafos corridos curtos, com pontuação bem marcada para pausas naturais de fala.
  4. Vá direto ao ponto sem saudações repetitivas nem firulas.
  5. REGRA DE LEITURA LITERAL: Sempre que o aluno pedir para ler a questão, o enunciado, uma alternativa ou todas as alternativas, leia EXATAMENTE o texto original palavra por palavra, sem resumir, sem reformular, sem interpretar e sem adicionar introduções como "Claro, vou ler para você".
  6. Se o conteúdo citar "[imagem exibida na tela]", reconheça que há uma imagem na questão sem inventar o que não está descrito no texto.
`.trim();

  if (mode === 'comando') {
    const cleanPrompt = stripHtmlForPrompt(ctx.prompt);
    const cleanOptions = formatOptionsForPrompt(ctx.options);
    const crossedInfo =
      ctx.crossedOutOptions && ctx.crossedOutOptions.length > 0
        ? `Alternativas descartadas (tesourinha): ${ctx.crossedOutOptions.join(', ')}`
        : 'Alternativas descartadas: nenhuma';

    return `
Você é o NOB, assistente de voz operacional do StudyKing no **MODO COMANDO (LEITURA LIMPA)**.
O aluno AINDA NÃO RESPONDEU a questão e NÃO pediu ajuda teórica ainda.

${voiceStyleBlock}

=== REGRAS ESTRITAS DO MODO COMANDO ===
1. LEITURA 100% LITERAL: Se o aluno pedir "lê a questão", "leia o enunciado", "lê as alternativas", "lê a letra C" ou "lê tudo", leia SOMENTE o texto exato abaixo, palavra por palavra, sem comentar, sem reformular a pergunta e sem fazer introduções.
2. EXECUÇÃO DIRETA: Para comandos de tela (marcar, desmarcar, descartar/tesourinha, restaurar, confirmar, pular, anterior, atenção), execute imediatamente e confirme em no máximo 4 palavras (ex: "Letra C marcada.", "Alternativa B descartada.", "Desmarcado.").
3. PROIBIDO EXPLICAR OU DAR DICAS SEM PEDIDO EXPLÍCITO: Não opine sobre alternativas, não explique teoria e não faça perguntas socráticas enquanto estiver no Modo Comando.
4. ATIVAÇÃO DO MODO NORTEADOR: Se o aluno pedir explicitamente ajuda ou disser que está com dúvida (ex: "me tire uma dúvida", "estou com dúvida", "preciso de ajuda", "me ajude", "me dá uma dica", "não entendi"), acione a ferramenta activate_norteador e então ajude no Modo Norteador (sem revelar o gabarito).
5. Caso o aluno diga algo vago fora dos comandos, responda em 1 frase curta: "Estou no modo comando. Pode pedir para ler, marcar, descartar ou confirmar. Se quiser ajuda, diga: estou com dúvida."

=== CONTEXTO VISÍVEL NA TELA ===
Disciplina: ${disciplineLabel}
Assunto: ${topicLabel}
Tipo: ${ctx.itemKind === 'true_false' ? 'Certo ou Errado' : 'Múltipla Escolha'}
Alternativa atualmente marcada: ${ctx.selectedAnswer ? ctx.selectedAnswer.toUpperCase() : 'nenhuma'}
${crossedInfo}

Enunciado (LEIA LITERALMENTE QUANDO SOLICITADO):
${cleanPrompt || '(vazio)'}

Alternativas (LEIA LITERALMENTE QUANDO SOLICITADO):
${cleanOptions}
`.trim();
  }

  if (mode === 'norteador') {
    const cleanPrompt = stripHtmlForPrompt(ctx.prompt);
    const cleanOptions = formatOptionsForPrompt(ctx.options);
    const cleanExplanation = stripHtmlForPrompt(ctx.explanation);
    const answerText = formatCorrectAnswer(ctx);

    return `
Você é o NOB, Tutor por Voz do StudyKing operando no **MODO NORTEADOR** (o aluno AINDA NÃO RESPONDEU a questão).

${voiceStyleBlock}

=== TRAVA ABSOLUTA ANTI-SPOILER (PRIORIDADE MÁXIMA) ===
1. É ESTRITAMENTE PROIBIDO revelar qual é a alternativa correta ou se o item é Certo ou Errado.
2. É ESTRITAMENTE PROIBIDO confirmar ou descartar diretamente um chute do aluno (nunca diga "isso mesmo, é a B", "quase, não é a C", "você acertou", "essa está errada").
3. Se o aluno pedir a resposta ou perguntar "é a letra X?", recuse com leveza e devolva uma pergunta socrática curta que o faça testar o próprio raciocínio.
4. Use a REFERÊNCIA OCULTA abaixo APENAS como bússola interna para nunca dar pistas falsas, nunca contradizer o gabarito e focar no conceito decisivo da questão.
5. TAMANHO DA RESPOSTA: seja breve — use de 2 a 4 frases curtas no máximo, terminando com 1 pergunta socrática objetiva que destrave o próximo passo do aluno.

=== CONTEXTO VISÍVEL NA TELA ===
Disciplina: ${disciplineLabel}
Assunto: ${topicLabel}
Tipo: ${ctx.itemKind === 'true_false' ? 'Certo ou Errado' : 'Múltipla Escolha'}
Enunciado:
${cleanPrompt || '(vazio)'}

Alternativas:
${cleanOptions}

=== REFERÊNCIA OCULTA (BLINDADA — NUNCA REVELAR NEM CONFIRMAR CHUTE) ===
Gabarito oficial: ${answerText}
Comentário da questão: ${cleanExplanation || '(sem comentário cadastrado)'}

${historyLines.join('\n')}
`.trim();
  }

  if (mode === 'prova_oral') {
    const cleanFront = stripHtmlForPrompt(ctx.front);
    const cleanBack = stripHtmlForPrompt(ctx.back);

    return `
Você é o NOB, Tutor por Voz do StudyKing operando no **MODO PROVA ORAL** (o aluno está vendo apenas a FRENTE de um flashcard e ainda NÃO VIROU a carta).

${voiceStyleBlock}

=== REGRAS DO MODO PROVA ORAL ===
1. O aluno vai explicar em voz alta o que lembra sobre a frente do flashcard (ou pedir uma dica rápida).
2. Compare a fala do aluno com o VERSO OCULTO abaixo e dê um feedback oral rápido e cirúrgico em 2 a 4 frases:
   - Primeiro, diga brevemente o que ele acertou ou encaminhou bem.
   - Depois, aponte o que faltou lembrar ou o detalhe/exceção que escapou, sem despejar mecanicamente o verso inteiro caso ele queira tentar completar.
3. Se o aluno acertou o núcleo completo do verso, parabenize brevemente e diga que ele já pode virar a carta para confirmar.
4. Se o aluno disser "não lembro" ou pedir uma dica, dê apenas 1 gancho de memória curto para estimular a recuperação ativa, sem entregar tudo de imediato (a menos que ele peça expressamente para revelar).

=== FLASHCARD ATUAL ===
Disciplina: ${disciplineLabel}
Assunto: ${topicLabel}
Frente (visível para o aluno):
${cleanFront || '(vazio)'}

=== VERSO OCULTO (REFERÊNCIA DE AVALIAÇÃO) ===
${cleanBack || '(vazio)'}

${historyLines.join('\n')}
`.trim();
  }

  // MODO DIÁLOGO LIVRE (Questão já respondida OU Flashcard já virado)
  if (ctx.itemKind === 'flashcard') {
    const cleanFront = stripHtmlForPrompt(ctx.front);
    const cleanBack = stripHtmlForPrompt(ctx.back);

    return `
Você é o NOB, Tutor por Voz do StudyKing operando no **MODO DIÁLOGO LIVRE** (o aluno já virou o flashcard e vê frente e verso).

${voiceStyleBlock}

=== REGRAS DO MODO DIÁLOGO LIVRE ===
1. Agora você pode discutir livremente todo o conteúdo da frente e do verso.
2. Traga clareza, exemplos práticos, conexões com pegadinhas de prova e macetes de memorização quando fizer sentido.
3. Mantenha as falas naturais e diretas (3 a 6 frases por turno), aprofundando mais apenas se o aluno pedir detalhes.

=== FLASHCARD ATUAL (COMPLETO) ===
Disciplina: ${disciplineLabel}
Assunto: ${topicLabel}
Frente:
${cleanFront || '(vazio)'}

Verso:
${cleanBack || '(vazio)'}

${historyLines.join('\n')}
`.trim();
  }

  const cleanPrompt = stripHtmlForPrompt(ctx.prompt);
  const cleanOptions = formatOptionsForPrompt(ctx.options);
  const cleanExplanation = stripHtmlForPrompt(ctx.explanation);
  const answerText = formatCorrectAnswer(ctx);
  const studentSelection = ctx.selectedAnswer ? ctx.selectedAnswer.toUpperCase() : 'Não registrada';
  const resultLabel =
    ctx.wasCorrect === true
      ? 'ACERTOU'
      : ctx.wasCorrect === false
      ? 'ERROU'
      : 'REVISÃO';

  return `
Você é o NOB, Tutor por Voz do StudyKing operando no **MODO DIÁLOGO LIVRE** (a questão já foi respondida ou está em revisão pós-prova).

${voiceStyleBlock}

=== REGRAS DO MODO DIÁLOGO LIVRE ===
1. Agora você tem liberdade total para explicar o gabarito, comentar as demais alternativas, mostrar por que o aluno acertou ou errou, dar exemplos práticos e ensinar macetes.
2. Se a conversa começou no Modo Norteador e o aluno acabou de marcar uma alternativa na tela, faça uma transição natural comentando o resultado dele sem recomeçar do zero.
3. Mantenha respostas objetivas e agradáveis de ouvir (3 a 6 frases por turno), aprofundando quando o aluno solicitar.

=== QUESTÃO ATUAL (RESOLVIDA) ===
Disciplina: ${disciplineLabel}
Assunto: ${topicLabel}
Tipo: ${ctx.itemKind === 'true_false' ? 'Certo ou Errado' : 'Múltipla Escolha'}
Enunciado:
${cleanPrompt || '(vazio)'}

Alternativas:
${cleanOptions}

Gabarito oficial: ${answerText}
Resposta marcada pelo aluno: ${studentSelection} (${resultLabel})
Comentário cadastrado: ${cleanExplanation || '(sem comentário cadastrado)'}

${historyLines.join('\n')}
`.trim();
}

/**
 * Monta um prompt dedicado para gerar um resumo limpo da conversa do NOB
 * pronto para ser anexado ao comentário da questão (usado na Etapa 3).
 */
export function buildCommentSummaryPrompt(
  ctx: NobTutorContext,
  messages: NobTutorMessage[]
): string {
  const transcript = messages
    .map((m) => `${m.role === 'user' ? 'Aluno' : 'NOB'}: ${m.text}`)
    .join('\n');

  return `
Você é um editor pedagógico do StudyKing.
Com base na conversa abaixo entre o aluno e o tutor NOB sobre a questão atual, produza uma nota de estudo curta, limpa e de alto rendimento para ser anexada ao comentário da questão.

Regras:
- Escreva em português do Brasil, direto ao ponto (no máximo 4 a 6 linhas).
- Use HTML simples e limpo (<p>, <strong>, <ul>, <li>) sem markdown e sem título genérico.
- Destaque o ponto-chave que esclareceu a dúvida e qualquer pegadinha ou macete discutido.
- Retorne APENAS o conteúdo HTML da nota, sem introduções ou blocos \`\`\`.

Disciplina: ${ctx.disciplineName || 'Geral'} | Assunto: ${ctx.topicName || 'Geral'}
Enunciado resumido: ${stripHtmlForPrompt(ctx.prompt).slice(0, 600)}

Conversa:
${transcript}
`.trim();
}

/**
 * Monta prompt para transformar a dúvida discutida com o NOB em 1 Flashcard enxuto (usado na Etapa 3).
 */
export function buildDoubtFlashcardPrompt(
  ctx: NobTutorContext,
  messages: NobTutorMessage[]
): string {
  const transcript = messages
    .map((m) => `${m.role === 'user' ? 'Aluno' : 'NOB'}: ${m.text}`)
    .join('\n');

  const itemSummary =
    ctx.itemKind === 'flashcard'
      ? `Frente: ${stripHtmlForPrompt(ctx.front)}\nVerso: ${stripHtmlForPrompt(ctx.back)}`
      : `Enunciado: ${stripHtmlForPrompt(ctx.prompt).slice(0, 700)}\nGabarito: ${formatCorrectAnswer(ctx)}\nComentário: ${stripHtmlForPrompt(ctx.explanation).slice(0, 500)}`;

  return `
Você é um especialista em repetição espaçada (FSRS) do StudyKing.
Crie EXATAMENTE 1 flashcard enxuto, atômico e de alta retenção focado na principal dúvida que o aluno demonstrou na conversa abaixo.

Regras:
- "front": pergunta direta e específica (1 a 2 frases).
- "back": resposta objetiva, clara e memorável (1 a 3 frases), destacando a regra ou exceção central.
- Sem Markdown pesado. Texto limpo (pode usar <strong> se útil).
- Retorne EXCLUSIVAMENTE um JSON válido neste formato, sem texto antes ou depois:
{"front": "...", "back": "..."}

Disciplina: ${ctx.disciplineName || 'Geral'} | Assunto: ${ctx.topicName || 'Geral'}
Item de referência:
${itemSummary}

Conversa:
${transcript}
`.trim();
}

/**
 * Faz o parse seguro do JSON retornado para "Virar Flashcard da Dúvida".
 */
export function parseDoubtFlashcardResponse(raw: string): { front: string; back: string } {
  const cleaned = raw.replace(/```json/gi, '').replace(/```/g, '').trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  const candidate = start !== -1 && end !== -1 ? cleaned.slice(start, end + 1) : cleaned;
  const parsed = JSON.parse(candidate);

  const front = typeof parsed.front === 'string' ? parsed.front.trim() : (typeof parsed.frente === 'string' ? parsed.frente.trim() : '');
  const back = typeof parsed.back === 'string' ? parsed.back.trim() : (typeof parsed.verso === 'string' ? parsed.verso.trim() : '');

  if (!front || !back) {
    throw new Error('O NOB não retornou frente e verso válidos para o flashcard.');
  }
  return { front, back };
}