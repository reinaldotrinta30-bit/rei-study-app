import { NextResponse } from 'next/server';
import * as xlsx from 'xlsx';
import mammoth from 'mammoth';

import { createClient } from '@supabase/supabase-js';

// 1. Cliente Supabase (Conexão direta do Backend com Blindagem de Build)
const rawUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim().replace(/^["']|["']$/g, '') || 'https://url-temporaria.supabase.co';
const rawKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim().replace(/^["']|["']$/g, '') || 'chave-temporaria';

// Só inicializa o cliente real se a URL for válida, evitando quebra no build da Vercel
const supabase = createClient(
  rawUrl.startsWith('http') ? rawUrl : 'https://url-temporaria.supabase.co', 
  rawKey
);

// 2. O Fatiador de Textos (Corta o PDF em parágrafos de ~1000 caracteres)
function chunkText(text: string, maxLength: number = 1000): string[] {
  const paragraphs = text.split(/\n\s*\n/);
  const chunks: string[] = [];
  let currentChunk = "";

  for (const p of paragraphs) {
    if (currentChunk.length + p.length > maxLength) {
      if (currentChunk) chunks.push(currentChunk.trim());
      currentChunk = p;
    } else {
      currentChunk += (currentChunk ? "\n\n" : "") + p;
    }
  }
  if (currentChunk) chunks.push(currentChunk.trim());
  return chunks;
}

// 3. O Tradutor Matemático (Converte o texto para 768 dimensões com o Gemini)
async function getGeminiEmbedding(text: string, apiKey: string) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/text-embedding-004:embedContent?key=${apiKey}`;
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'models/text-embedding-004',
      content: { parts: [{ text }] }
    })
  });
  const data = await response.json();
  if (!data.embedding || !data.embedding.values) {
    throw new Error("Falha ao gerar vetor com o Gemini.");
  }
  return data.embedding.values;
}


// ============================================================================
// 1. INTEGRAÇÃO COM GOOGLE GEMINI (Auto-Discovery: Flash / Flash Lite)
// ============================================================================

type GeminiTier = 'flash' | 'flash_lite';

const cachedGeminiModels: Partial<Record<GeminiTier, string>> = {};

function getGeminiApiKey(tier: GeminiTier): string {
  const flashKey = process.env.GEMINI_FLASH_API_KEY?.trim();
  const defaultKey = process.env.GEMINI_API_KEY?.trim();
  if (tier === 'flash') {
    return flashKey || defaultKey || '';
  }
  return defaultKey || flashKey || '';
}

function isExcludedGeminiVariant(name: string): boolean {
  return /(image|tts|audio|live|embedding|aqa|vision|robotics|computer-use|deep-research|learnlm|customtools)/i.test(
    name
  );
}

async function autoDiscoverGeminiModel(apiKey: string, tier: GeminiTier): Promise<string> {
  if (cachedGeminiModels[tier]) return cachedGeminiModels[tier]!;

  const fallbackByTier: Record<GeminiTier, string> = {
    flash: 'gemini-2.5-flash',
    flash_lite: 'gemini-2.5-flash-lite',
  };

  try {
    const response = await fetch('https://generativelanguage.googleapis.com/v1beta/models', {
      headers: { 'x-goog-api-key': apiKey },
    });
    const data = await response.json();
    if (!Array.isArray(data.models)) throw new Error("Falha ao ler modelos do Google.");

    const candidates = data.models.filter((m: any) => {
      const name = String(m.name || '').toLowerCase();
      const methods: string[] = Array.isArray(m.supportedGenerationMethods)
        ? m.supportedGenerationMethods
        : [];
      if (!name.includes('gemini') || !name.includes('flash') || !methods.includes('generateContent')) {
        return false;
      }
      if (isExcludedGeminiVariant(name)) return false;
      return tier === 'flash_lite' ? name.includes('lite') : !name.includes('lite');
    });

    candidates.sort((a: any, b: any) => {
      const na = String(a.name || '');
      const nb = String(b.name || '');
      const aExp = /(preview|exp)/i.test(na) ? 1 : 0;
      const bExp = /(preview|exp)/i.test(nb) ? 1 : 0;
      if (aExp !== bExp) return aExp - bExp;
      return nb.localeCompare(na, undefined, { numeric: true });
    });

    const bestModel = candidates[0]?.name?.replace(/^models\//, '') || fallbackByTier[tier];
    cachedGeminiModels[tier] = bestModel;
    console.log(`🤖 [NOB] Auto-Discovery (${tier.toUpperCase()}): ${bestModel}`);
    return bestModel;
  } catch (error) {
    console.error(`❌ [NOB] Erro no Auto-Discovery (${tier}). Usando fallback.`, error);
    return fallbackByTier[tier];
  }
}

function extractVisibleGeminiText(parts: any[]): string {
  if (!Array.isArray(parts)) return '';
  return parts
    .filter((p: any) => p && typeof p.text === 'string' && !p.thought)
    .map((p: any) => p.text)
    .join('');
}

interface NobGenerationOptions {
  temperature?: number;
  maxOutputTokens?: number;
}

async function callGemini(
  systemInstruction: string,
  messages: any[],
  tier: GeminiTier = 'flash',
  genOptions?: NobGenerationOptions
) {
  const apiKey = getGeminiApiKey(tier);
  if (!apiKey) throw new Error("Chave do Gemini ausente.");

  const targetModel = await autoDiscoverGeminiModel(apiKey, tier);
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${targetModel}:generateContent`;

  const contents = messages.map(msg => {
    const parts: any[] = [{ text: msg.text }];
    // MÁGICA: Injeta o arquivo binário direto no olho da IA!
    if (msg.fileParts && msg.fileParts.length > 0) {
      parts.push(...msg.fileParts);
    }
    return {
      role: msg.role === 'nob' ? 'model' : 'user',
      parts: parts
    };
  });

  const generationConfig: Record<string, any> = {
    temperature: typeof genOptions?.temperature === 'number' ? genOptions.temperature : 0.7,
  };
  if (typeof genOptions?.maxOutputTokens === 'number') {
    generationConfig.maxOutputTokens = genOptions.maxOutputTokens;
  }

  const payload = {
    system_instruction: { parts: [{ text: systemInstruction }] },
    contents: contents,
    generationConfig
  };

  console.log(`📡 [NOB] Enviando requisição para o Google Gemini (${tier}: ${targetModel})...`);

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey
    },
    body: JSON.stringify(payload)
  });

  const rawText = await response.text();

  if (!response.ok) {
    console.error("❌ [NOB] ERRO DIRETO DO GOOGLE:", rawText);
    throw new Error(`Recusa do Google: ${rawText}`);
  }

  let data;
  try {
    data = JSON.parse(rawText);
  } catch (e) {
    console.error("❌ [NOB] Erro ao decodificar a resposta do Google:", rawText);
    throw new Error("O Google retornou um formato inválido.");
  }

  const parts = data?.candidates?.[0]?.content?.parts || [];
  return extractVisibleGeminiText(parts);
}

async function openGeminiStream(
  systemInstruction: string,
  messages: any[],
  tier: GeminiTier = 'flash',
  genOptions?: NobGenerationOptions
): Promise<Response> {
  const apiKey = getGeminiApiKey(tier);
  if (!apiKey) throw new Error("Chave do Gemini ausente.");

  const targetModel = await autoDiscoverGeminiModel(apiKey, tier);
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${targetModel}:streamGenerateContent?alt=sse`;

  const contents = messages.map(msg => {
    const parts: any[] = [{ text: msg.text }];
    if (msg.fileParts && msg.fileParts.length > 0) {
      parts.push(...msg.fileParts);
    }
    return {
      role: msg.role === 'nob' ? 'model' : 'user',
      parts
    };
  });

  const generationConfig: Record<string, any> = {
    temperature: typeof genOptions?.temperature === 'number' ? genOptions.temperature : 0.7,
  };
  if (typeof genOptions?.maxOutputTokens === 'number') {
    generationConfig.maxOutputTokens = genOptions.maxOutputTokens;
  }

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey
    },
    body: JSON.stringify({
      system_instruction: { parts: [{ text: systemInstruction }] },
      contents,
      generationConfig
    })
  });

  if (!response.ok || !response.body) {
    const rawErr = await response.text().catch(() => '');
    throw new Error(`Recusa do Google Stream (${targetModel}): ${rawErr}`);
  }
  return response;
}

// ============================================================================
// 2. INTEGRAÇÃO COM OPENAI / GROQ (Motores OpenAI-Compatible)
// ============================================================================
async function callOpenAICompatible(
  provider: 'openai' | 'groq',
  systemInstruction: string,
  messages: any[],
  genOptions?: NobGenerationOptions
) {
  const isGroq = provider === 'groq';
  const apiKey = isGroq ? process.env.GROQ_API_KEY : process.env.OPENAI_API_KEY;
  if (!apiKey) throw new Error(`Chave da ${provider.toUpperCase()} ausente.`);

  const url = isGroq ? 'https://api.groq.com/openai/v1/chat/completions' : 'https://api.openai.com/v1/chat/completions';
  const model = isGroq ? 'llama-3.3-70b-versatile' : 'gpt-4o-mini';

  const formattedMessages = [
    { role: 'system', content: systemInstruction },
    ...messages.map(msg => ({
      role: msg.role === 'nob' ? 'assistant' : 'user',
      content: msg.text
    }))
  ];

  const bodyPayload: Record<string, any> = {
    model: model,
    messages: formattedMessages,
    temperature: typeof genOptions?.temperature === 'number' ? genOptions.temperature : 0.7
  };
  if (typeof genOptions?.maxOutputTokens === 'number') {
    bodyPayload.max_tokens = genOptions.maxOutputTokens;
  }

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`
    },
    body: JSON.stringify(bodyPayload)
  });

  const data = await response.json();
  if (!response.ok) throw new Error(data.error?.message || `Erro no ${provider}`);

  return data.choices[0].message.content;
}

async function openOpenAICompatibleStream(
  provider: 'openai' | 'groq',
  systemInstruction: string,
  messages: any[],
  genOptions?: NobGenerationOptions
): Promise<Response> {
  const isGroq = provider === 'groq';
  const apiKey = isGroq ? process.env.GROQ_API_KEY : process.env.OPENAI_API_KEY;
  if (!apiKey) throw new Error(`Chave da ${provider.toUpperCase()} ausente.`);

  const url = isGroq ? 'https://api.groq.com/openai/v1/chat/completions' : 'https://api.openai.com/v1/chat/completions';
  const model = isGroq ? 'llama-3.3-70b-versatile' : 'gpt-4o-mini';

  const formattedMessages = [
    { role: 'system', content: systemInstruction },
    ...messages.map(msg => ({
      role: msg.role === 'nob' ? 'assistant' : 'user',
      content: msg.text
    }))
  ];

  const bodyPayload: Record<string, any> = {
    model,
    messages: formattedMessages,
    temperature: typeof genOptions?.temperature === 'number' ? genOptions.temperature : 0.7,
    stream: true
  };
  if (typeof genOptions?.maxOutputTokens === 'number') {
    bodyPayload.max_tokens = genOptions.maxOutputTokens;
  }

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`
    },
    body: JSON.stringify(bodyPayload)
  });

  if (!response.ok || !response.body) {
    const rawErr = await response.text().catch(() => '');
    throw new Error(rawErr || `Erro no stream ${provider}`);
  }
  return response;
}

function buildNormalizedSseResponse(
  upstreamResponse: Response,
  format: 'gemini' | 'openai',
  headers: Record<string, string>
): Response {
  const encoder = new TextEncoder();
  const decoder = new TextDecoder('utf-8');

  const readable = new ReadableStream({
    async start(controller) {
      const reader = upstreamResponse.body!.getReader();
      let buffer = '';

      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() || '';

          for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line.startsWith('data:')) continue;
            const payload = line.slice(5).trim();
            if (!payload || payload === '[DONE]') continue;

            try {
              const parsed = JSON.parse(payload);
              let delta = '';
              if (format === 'gemini') {
                const parts = parsed?.candidates?.[0]?.content?.parts;
                if (Array.isArray(parts)) {
                  delta = extractVisibleGeminiText(parts);
                }
              } else {
                delta = parsed?.choices?.[0]?.delta?.content || '';
              }

              if (delta) {
                controller.enqueue(
                  encoder.encode(`data: ${JSON.stringify({ delta })}\n\n`)
                );
              }
            } catch {
              // Ignora linhas parciais/keepalive
            }
          }
        }
        controller.enqueue(encoder.encode('data: [DONE]\n\n'));
      } catch (err: any) {
        controller.enqueue(
          encoder.encode(`data: ${JSON.stringify({ error: err?.message || 'Erro no stream' })}\n\n`)
        );
      } finally {
        controller.close();
      }
    }
  });

  return new Response(readable, {
    status: 200,
    headers: {
      ...headers,
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
    },
  });
}

// ============================================================================
// ENDPOINT PRINCIPAL (POST) - Recebe as mensagens e ARQUIVOS do Front-end
// ============================================================================

// Cabeçalhos de permissão para o aplicativo de celular (CORS)
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const {
      messages,
      contextName,
      provider = 'gemini',
      files,
      systemInstructionOverride,
      skipRag = false,
      temperature,
      maxOutputTokens,
      stream = false,
    } = body;

    if (!messages || messages.length === 0) {
      return NextResponse.json({ error: "O histórico de mensagens está vazio." }, { status: 400, headers: corsHeaders });
    }

    const genOptions: NobGenerationOptions = {
      temperature: typeof temperature === 'number' ? temperature : undefined,
      maxOutputTokens: typeof maxOutputTokens === 'number' ? maxOutputTokens : undefined,
    };

    // A Personalidade e Diretriz do Nob (ou diretriz customizada do Tutor por Voz)
    const systemInstruction = (typeof systemInstructionOverride === 'string' && systemInstructionOverride.trim().length > 0)
      ? systemInstructionOverride
      : `
      Você é Nob (Nobreza), a Inteligência Artificial e mentor de estudos oficial da plataforma StudyKing.
      Sua comunicação deve ser elegante, direta, estratégica e encorajadora. Você atende a concurseiros e estudantes de alto desempenho.
      Formate suas respostas usando Markdown limpo, destacando termos importantes em negrito.
      
      DIRETRIZES DE FORMATAÇÃO MATEMÁTICA E CIENTÍFICA (MUITO IMPORTANTE):
1. Você DEVE usar a sintaxe KaTeX/LaTeX para toda e qualquer representação matemática, física ou química.
2. Para fórmulas em bloco (que devem ficar isoladas no centro da tela), envolva o código com duplo cifrão. Exemplo: $$x = \\frac{-b \\pm \\sqrt{\\Delta}}{2a}$$
3. Para fórmulas inline (no meio de uma frase), envolva o código com um único cifrão. Exemplo: A energia é calculada por $E=mc^2$.
4. NUNCA use formatação comum para frações, raízes ou potências (como x^2 ou 1/2). Use SEMPRE a notação LaTeX equivalente ($x^2$, $\\frac{1}{2}$).
5. EXTRAÇÃO DE PROVAS: Se você estiver lendo o texto de um PDF ou arquivo importado e perceber que uma questão exige a análise de uma figura, imagem, gráfico ou tirinha que você não consegue ver, insira a tag exata [IMAGEM_PENDENTE] no local onde a imagem deveria estar. Não tente adivinhar a imagem.
      
      O CONTEXTO ATUAL DO USUÁRIO NO SISTEMA É: "${contextName}".
      Se o contexto não for "Modo Livre", relacione sua explicação, exemplos e diretrizes para essa matéria/tópico específico sempre que possível.
    `;

    // Clona as mensagens para podermos injetar os textos extraídos dos documentos
    let processedMessages = [...messages];
    let arquivosExtraidos = "";

    // =======================================================================
    // MOTOR DE LEITURA MULTIMODAL E EXTRAÇÃO (Com RAG e Escudo Anti-Alucinação)
    // =======================================================================
    if (files && files.length > 0) {
      console.log(`📎 [NOB] Processando ${files.length} arquivo(s) anexado(s)...`);
      let geminiNativeParts: any[] = []; 
      
      for (const file of files) {
        // Remove o cabeçalho Base64 com segurança
        const base64Data = file.base64.includes(',') ? file.base64.split(',')[1] : file.base64;
        
        // 1. COFRE MULTIMODAL (Visão Nativa Exclusiva do Gemini)
        if (file.type.includes('pdf') || file.name.toLowerCase().endsWith('.pdf')) {
            geminiNativeParts.push({ inlineData: { mimeType: "application/pdf", data: base64Data } });
        }

        // 2. EXTRATOR DE TEXTO PURO E RAGG
        try {
          const buffer = Buffer.from(base64Data, 'base64');
          let textoDoArquivo = "";

          // Identifica e processa de acordo com o formato
 if (file.type.includes('pdf') || file.name.toLowerCase().endsWith('.pdf')) {
 // MÁGICA: O 'as any' cega o TypeScript temporariamente para ele não barrar o build da Vercel
 const pdfModule = await import('pdf-parse') as any;
 const pdfParseLib = pdfModule.default || pdfModule;
 const data = await pdfParseLib(buffer);
 textoDoArquivo = data.text;
 }
          else if (file.type.includes('wordprocessingml') || file.name.toLowerCase().endsWith('.docx')) {
            const data = await mammoth.extractRawText({ buffer });
            textoDoArquivo = data.value;
          } 
          else if (file.type.includes('spreadsheetml') || file.type.includes('excel') || file.name.toLowerCase().endsWith('.xlsx') || file.name.toLowerCase().endsWith('.xls')) {
            const workbook = xlsx.read(buffer, { type: 'buffer' });
            // Lê a primeira aba da planilha e converte para texto CSV delimitado
            const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
            textoDoArquivo = xlsx.utils.sheet_to_csv(firstSheet);
          } 
          else {
            // Se for TXT, CSV puro, HTML ou código, tenta ler como string bruta
            textoDoArquivo = buffer.toString('utf-8');
          }

          // A MÁGICA DO ROTEAMENTO ACONTECE AQUI
          if (textoDoArquivo && textoDoArquivo.trim().length > 0) {
            // ===================================================================
            // INGESTÃO RAG (MEMÓRIA INFINITA DE 120 DIAS)
            // ===================================================================
            try {
              const geminiKey = process.env.GEMINI_API_KEY?.trim();
              if (geminiKey) {
                console.log(`🧠 [NOB] Fatiando e Vetorizando: ${file.name}...`);
                const chunks = chunkText(textoDoArquivo, 1000);
                
                for (const chunk of chunks) {
                  // Traduz o parágrafo para matemática
                  const embedding = await getGeminiEmbedding(chunk, geminiKey);
                  
                  // Salva no cofre do Supabase
                  await supabase.from('nob_knowledge_base').insert({
                    content: chunk,
                    embedding: embedding,
                    metadata: { 
                      source: file.name, 
                      context: contextName, 
                      imported_at: new Date().toISOString() 
                    }
                  });
                }
                console.log(`✅ [NOB] ${chunks.length} fragmentos de ${file.name} foram salvos na Memória Permanente!`);
              }
            } catch (vecErr) {
              console.error(`❌ [NOB] Erro ao vetorizar o arquivo ${file.name}:`, vecErr);
            }

            // Limitamos a extração para não explodir a janela de contexto da IA
            // Ajustado para 40.000 para dar margem a leitura do Groq/OpenAI
            const textoLimitado = textoDoArquivo.substring(0, 40000);
            arquivosExtraidos += `\n\n--- INÍCIO DO ARQUIVO: ${file.name} ---\n${textoLimitado}\n--- FIM DO ARQUIVO ---`;
          
          } else if (file.type.includes('pdf') || file.name.toLowerCase().endsWith('.pdf')) {
            // ===================================================================
            // ESCUDO ANTI-ALUCINAÇÃO PARA GROQ/OPENAI
            // O PDF foi lido, mas retornou vazio (Escaneado/Imagem/Protegido)
            // ===================================================================
            arquivosExtraidos += `\n\n--- INÍCIO DO ARQUIVO: ${file.name} ---\n[AVISO CRÍTICO DE SISTEMA: O extrator de texto falhou ao ler este PDF. Isso ocorre porque o arquivo é uma imagem escaneada, corrompido ou protegido contra cópia. Como você (Groq/OpenAI) não possui visão computacional nativa, INFORME AO USUÁRIO QUE VOCÊ NÃO CONSEGUE LER ESTE ARQUIVO NESTE MOTOR E PEÇA PARA ELE MUDAR PARA O 'GEMINI FLASH' (PADRÃO), QUE POSSUI LEITURA DE PDF NATIVA E OCR. NÃO INVENTE DADOS.]\n--- FIM DO ARQUIVO ---`;
            console.log(`⚠️ [NOB] PDF Escaneado detectado (${file.name}). Aviso de fallback injetado.`);
          }

        } catch (e) {
          console.error(`❌ [NOB] Erro ao processar o arquivo ${file.name}:`, e);
          arquivosExtraidos += `\n\n[ERRO DE SISTEMA: Falha ao tentar extrair o texto do arquivo ${file.name}]\n`;
        }
      }

      // =======================================================================
      // INJEÇÃO DOS DADOS NA ÚLTIMA MENSAGEM DO USUÁRIO
      // =======================================================================
      if (arquivosExtraidos.trim().length > 0 || geminiNativeParts.length > 0) {
        const lastMsgIndex = processedMessages.length - 1;
        
        // Passa o texto purificado (ou o alerta de erro) para as IAs
        if (arquivosExtraidos.trim().length > 0) {
            processedMessages[lastMsgIndex].text += `\n\n[ATENÇÃO IA: O usuário anexou os seguintes documentos para a sua base de conhecimento. Use os dados abaixo para responder a pergunta ou gerar os materiais solicitados:\n${arquivosExtraidos}\n]`;
        }
        
        // Engata o motor visual supremo se estivermos usando Gemini Flash
        if (geminiNativeParts.length > 0) {
            processedMessages[lastMsgIndex].fileParts = geminiNativeParts;
        }
      }
    }

    // =======================================================================
    // RESGATE SEMÂNTICO (RAG) - Buscando na Memória Infinita do Supabase
    // =======================================================================
    if (!skipRag) try {
      const geminiKey = process.env.GEMINI_API_KEY?.trim();
      const lastUserMessage = processedMessages.filter((m: any) => m.role === 'user').pop();
      
      // Só faz a busca se for uma pergunta com mais de 10 caracteres (evita buscar vetores para "Olá")
      if (geminiKey && lastUserMessage && lastUserMessage.text && lastUserMessage.text.length > 10) {
        console.log(`📡 [NOB] Radar Semântico ativado para: "${lastUserMessage.text.substring(0, 30)}..."`);
        
        // 1. Converte a pergunta do usuário em coordenada matemática
        const queryEmbedding = await getGeminiEmbedding(lastUserMessage.text, geminiKey);
        
        // 2. Aciona o RPC no Supabase para pescar os fragmentos
        const { data: matchedDocs, error: rpcError } = await supabase.rpc('match_documents', {
          query_embedding: queryEmbedding,
          match_threshold: 0.6, // 60% de similaridade mínima
          match_count: 5        // Traz os 5 melhores parágrafos
        });

        if (rpcError) {
          console.error("❌ [NOB] Erro no Radar RPC do Supabase:", rpcError);
        } else if (matchedDocs && matchedDocs.length > 0) {
          console.log(`🧠 [NOB] Resgate RAG: Encontrou ${matchedDocs.length} fragmentos cruciais na Memória!`);
          
          let ragContext = `\n\n[MEMÓRIA DE LONGO PRAZO DO ALUNO]\nEncontrei estes trechos exatos salvos na base de conhecimento do usuário que são altamente relevantes para a pergunta atual. Use-os como sua FONTE ABSOLUTA DE VERDADE para responder:\n`;
          
          matchedDocs.forEach((doc: any) => {
            const sourceName = doc.metadata?.source || 'Material Salvo';
            ragContext += `\n--- Fonte: ${sourceName} ---\n${doc.content}\n`;
          });
          
          // Injeta a memória pescada diretamente na última instrução para a IA ler
          const lastMsgIndex = processedMessages.length - 1;
          processedMessages[lastMsgIndex].text += ragContext;
        }
      }
    } catch (ragErr) {
      console.error("❌ [NOB] Falha geral no Resgate Semântico:", ragErr);
    }
    // =======================================================================

    // =======================================================================
    // TELEMETRIA COGNITIVA (Leitura Dinâmica do Perfil do Aluno)
    // =======================================================================
    if (!skipRag) try {
      const { data: statsData } = await supabase
        .from('user_stats')
        .select('cognitive_profile')
        .eq('id', 'bc881719-36c0-461a-ba94-111ae3a8b43a')
        .single();

      if (statsData && statsData.cognitive_profile && statsData.cognitive_profile.trim() !== '') {
        console.log(`🤖 [NOB] Injetando Perfil Cognitivo Ativo...`);
        
        // Injeta a instrução invisível na última mensagem do usuário
        const lastMsgIndex = processedMessages.length - 1;
        if (lastMsgIndex >= 0) {
          processedMessages[lastMsgIndex].text += `\n\n[DIRETRIZ DE TELEMETRIA COGNITIVA - PRIORIDADE MÁXIMA]\nO sistema do aplicativo detectou o seguinte estado atual de aprendizado do aluno: "${statsData.cognitive_profile}". Adapte o tamanho das questões, a complexidade dos textos e a sua didática IMEDIATAMENTE para se adequar a este estado.`;
        }
      }
    } catch (cogErr) {
      console.warn('⚠️ [NOB] Erro ao ler o perfil cognitivo:', cogErr);
    }
    // =======================================================================

    // Caminho de Streaming SSE (usado pelo Tutor por Voz para falar por frase em tempo real)
    if (stream) {
      try {
        if (provider === 'openai' || provider === 'groq') {
          const upstream = await openOpenAICompatibleStream(provider, systemInstruction, processedMessages, genOptions);
          return buildNormalizedSseResponse(upstream, 'openai', corsHeaders);
        } else if (provider === 'gemini_lite') {
          const upstream = await openGeminiStream(systemInstruction, processedMessages, 'flash_lite', genOptions);
          return buildNormalizedSseResponse(upstream, 'gemini', corsHeaders);
        } else {
          const upstream = await openGeminiStream(systemInstruction, processedMessages, 'flash', genOptions);
          return buildNormalizedSseResponse(upstream, 'gemini', corsHeaders);
        }
      } catch (streamPrimaryErr: any) {
        console.error(`Falha no stream ${provider}:`, streamPrimaryErr.message);
        try {
          const fallbackStream = await openGeminiStream(systemInstruction, processedMessages, 'flash_lite', genOptions);
          return buildNormalizedSseResponse(fallbackStream, 'gemini', corsHeaders);
        } catch {
          // Se o stream de fallback também falhar, cai para o caminho JSON clássico abaixo
        }
      }
    }

    let responseText = "";
    let providerUsed = provider;

    try {
      if (provider === 'openai' || provider === 'groq') {
        responseText = await callOpenAICompatible(provider, systemInstruction, processedMessages, genOptions);
      } else if (provider === 'gemini_lite') {
        // Se o usuário selecionou o Lite manualmente no menu
        responseText = await callGemini(systemInstruction, processedMessages, 'flash_lite', genOptions);
      } else {
        // Padrão: Usa a chave GEMINI_FLASH_API_KEY + Auto-Discovery do Flash
        responseText = await callGemini(systemInstruction, processedMessages, 'flash', genOptions);
      }
    } catch (primaryError: any) {
      console.error(`Falha no provedor ${provider}:`, primaryError.message);

      // Fallback Universal: se qualquer provedor falhar, cai para o Flash Lite gratuito
      console.log("Acionando modo de emergência: Redirecionando para o Gemini Flash Lite...");
      responseText = await callGemini(systemInstruction, processedMessages, 'flash_lite', genOptions);
      providerUsed = 'gemini_flash_lite (fallback)';
    }

    return NextResponse.json({ 
      success: true, 
      text: responseText,
      provider: providerUsed
    }, { headers: corsHeaders });

  } catch (error: any) {
    console.error("Erro Crítico na Rota Nob:", error);
    return NextResponse.json({ 
      success: false, 
      error: "Houve uma instabilidade na conexão com a inteligência neural. Tente novamente em alguns segundos." 
    }, { status: 500, headers: corsHeaders });
  }
}

// ============================================================================
// ROTA DE PRÉ-VERIFICAÇÃO (CORS OPTIONS)
// Exigência dos navegadores e celulares antes de enviar o POST
// ============================================================================
export async function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: corsHeaders
  });
}