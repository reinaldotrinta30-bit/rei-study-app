import { NextResponse } from 'next/server';
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

const ALLOWED_PT_BR_VOICES = new Set([
  'pt-BR-FranciscaNeural',
  'pt-BR-AntonioNeural',
  'pt-BR-ThalitaMultilingualNeural',
]);

const DEFAULT_VOICE = 'pt-BR-FranciscaNeural';

function escapeXml(unsafe: string): string {
  return unsafe
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function collectStreamToBuffer(audioStream: NodeJS.ReadableStream): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    audioStream.on('data', (chunk: Buffer | Uint8Array) => {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    });
    audioStream.on('end', () => resolve(Buffer.concat(chunks)));
    audioStream.on('error', (err) => reject(err));
  });
}

export async function POST(req: Request) {
  let tts: MsEdgeTTS | null = null;

  try {
    const body = await req.json();
    const rawText = typeof body?.text === 'string' ? body.text.trim() : '';

    if (!rawText) {
      return NextResponse.json(
        { error: 'Texto vazio para síntese de voz.' },
        { status: 400, headers: corsHeaders }
      );
    }

    const requestedVoice = typeof body?.voice === 'string' ? body.voice.trim() : '';
    const voice = ALLOWED_PT_BR_VOICES.has(requestedVoice) ? requestedVoice : DEFAULT_VOICE;

    const rawRate = typeof body?.rate === 'number' && Number.isFinite(body.rate) ? body.rate : 1.08;
    const clampedRate = Number(Math.min(Math.max(rawRate, 0.75), 1.5).toFixed(2));

    // Limite de segurança por frase/bloco para manter latência ultra-baixa
    const safeText = escapeXml(rawText.slice(0, 900));

    tts = new MsEdgeTTS({
      connectionTimeoutMs: 10000,
      synthesisTimeoutMs: 22000,
    });

    await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
    const { audioStream } = await Promise.resolve(
      tts.toStream(safeText, { rate: clampedRate })
    );

    const mp3Buffer = await collectStreamToBuffer(audioStream);

    if (!mp3Buffer || mp3Buffer.length === 0) {
      return NextResponse.json(
        { error: 'Áudio retornado vazio.' },
        { status: 502, headers: corsHeaders }
      );
    }

    return new Response(new Uint8Array(mp3Buffer), {
      status: 200,
      headers: {
        ...corsHeaders,
        'Content-Type': 'audio/mpeg',
        'Content-Length': String(mp3Buffer.length),
        'Cache-Control': 'no-store',
      },
    });
  } catch (err: any) {
    console.error('❌ [NOB TTS] Falha na síntese neural:', err?.message || err);
    return NextResponse.json(
      { error: 'Falha ao sintetizar áudio neural.' },
      { status: 502, headers: corsHeaders }
    );
  } finally {
    if (tts) {
      try {
        tts.close();
      } catch {}
    }
  }
}

export async function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: corsHeaders,
  });
}