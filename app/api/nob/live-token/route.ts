import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

let cachedLiveModel = '';

function getLiveApiKey(): string {
  return (
    process.env.GEMINI_FLASH_API_KEY?.trim() ||
    process.env.GEMINI_API_KEY?.trim() ||
    ''
  );
}

async function discoverLiveModel(apiKey: string): Promise<string> {
  if (process.env.GEMINI_LIVE_MODEL?.trim()) {
    return process.env.GEMINI_LIVE_MODEL.trim();
  }
  if (cachedLiveModel) return cachedLiveModel;

  const fallbackModel = 'gemini-4-live';

  try {
    const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models', {
      headers: { 'x-goog-api-key': apiKey },
    });
    const data = await res.json();
    if (!Array.isArray(data.models)) return fallbackModel;

    const candidates = data.models.filter((m: any) => {
      const name = String(m.name || '').toLowerCase();
      const methods: string[] = Array.isArray(m.supportedGenerationMethods)
        ? m.supportedGenerationMethods
        : [];
      if (!methods.includes('bidiGenerateContent')) return false;
      if (/(translate|transcribe|extended-thinking|robotics)/i.test(name)) return false;
      return name.includes('live') || name.includes('native-audio');
    });

    candidates.sort((a: any, b: any) => {
      const na = String(a.name || '').toLowerCase();
      const nb = String(b.name || '').toLowerCase();
      // Prioriza gemini-4-live e gemini-3.8-live estáveis antes de previews
      const score = (n: string) => {
        if (n.endsWith('/gemini-4-live')) return 100;
        if (n.endsWith('/gemini-3.8-live')) return 90;
        let s = 50;
        if (!/(preview|exp)/i.test(n)) s += 15;
        if (n.includes('live')) s += 10;
        return s;
      };
      const diff = score(nb) - score(na);
      if (diff !== 0) return diff;
      return nb.localeCompare(na, undefined, { numeric: true });
    });

    const best = candidates[0]?.name?.replace(/^models\//, '') || fallbackModel;
    cachedLiveModel = best;
    console.log(`🎙️ [NOB LIVE] Auto-Discovery: ${best}`);
    return best;
  } catch (err) {
    console.error('⚠️ [NOB LIVE] Falha no Auto-Discovery, usando fallback:', err);
    return fallbackModel;
  }
}

async function mintEphemeralToken(
  apiKey: string,
  version: 'v1beta' | 'v1alpha'
): Promise<{ token: string; version: 'v1beta' | 'v1alpha' }> {
  const now = Date.now();
  const expireTime = new Date(now + 30 * 60 * 1000).toISOString();
  const newSessionExpireTime = new Date(now + 90 * 1000).toISOString();

  const url = `https://generativelanguage.googleapis.com/${version}/auth_tokens`;
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify({
      uses: 1,
      expireTime,
      newSessionExpireTime,
    }),
  });

  const rawText = await response.text();
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} (${version}): ${rawText}`);
  }

  const parsed = JSON.parse(rawText);
  const token = typeof parsed?.name === 'string' ? parsed.name.trim() : '';
  if (!token) {
    throw new Error(`Resposta sem token efêmero (${version}).`);
  }

  return { token, version };
}

export async function POST() {
  try {
    const apiKey = getLiveApiKey();
    if (!apiKey) {
      return NextResponse.json(
        { success: false, error: 'Chave Gemini ausente no servidor.' },
        { status: 500, headers: corsHeaders }
      );
    }

    const model = await discoverLiveModel(apiKey);

    let minted: { token: string; version: 'v1beta' | 'v1alpha' };
    try {
      minted = await mintEphemeralToken(apiKey, 'v1beta');
    } catch (betaErr: any) {
      console.warn('⚠️ [NOB LIVE] v1beta/auth_tokens indisponível, tentando v1alpha:', betaErr?.message);
      minted = await mintEphemeralToken(apiKey, 'v1alpha');
    }

    const wsUrl =
      `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.${minted.version}.GenerativeService.BidiGenerateContentConstrained` +
      `?access_token=${encodeURIComponent(minted.token)}`;

    return NextResponse.json(
      {
        success: true,
        token: minted.token,
        apiVersion: minted.version,
        model,
        wsUrl,
      },
      { headers: corsHeaders }
    );
  } catch (err: any) {
    console.error('❌ [NOB LIVE] Erro ao emitir token efêmero:', err?.message || err);
    return NextResponse.json(
      {
        success: false,
        error:
          'Não foi possível iniciar o Gemini Live agora (verifique a cota gratuita ou use o Pipeline Modular V1).',
      },
      { status: 502, headers: corsHeaders }
    );
  }
}

export async function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: corsHeaders,
  });
}