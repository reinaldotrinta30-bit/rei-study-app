import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

// 1. Cliente Supabase blindado (o mesmo que criamos para não quebrar o Build)
const rawUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim().replace(/^["']|["']$/g, '') || 'https://url-temporaria.supabase.co';
const rawKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim().replace(/^["']|["']$/g, '') || 'chave-temporaria';

const supabase = createClient(
  rawUrl.startsWith('http') ? rawUrl : 'https://url-temporaria.supabase.co', 
  rawKey
);

export async function POST(req: Request) {
  try {
    // Captura os dados enviados pelo cronômetro invisível do Frontend
    const body = await req.json();
    const { activity_type, discipline_name, banca, response_time_seconds, is_correct, user_id } = body;

    const safeUserId = user_id || 'anonymous_commander';
    const safeBanca = banca || 'geral';

    // 1. Ingestão Bruta: Guarda o tempo de tela exato no cofre do Supabase
    const { error: insertError } = await supabase
      .from('user_behavior_metrics')
      .insert({
        user_id: safeUserId,
        activity_type,
        discipline_name,
        banca: safeBanca,
        response_time_seconds,
        is_correct
      });

    if (insertError) {
      console.error('❌ [TELEMETRIA] Erro ao salvar métrica:', insertError);
      return NextResponse.json({ success: false, error: insertError.message }, { status: 500 });
    }

    console.log(`⏱️ [TELEMETRIA] ${response_time_seconds}s registrados em ${safeBanca} (${discipline_name})`);

    // =======================================================================
    // 2. O RADAR COGNITIVO (Aprendizado de Máquina em Tempo Real)
    // =======================================================================
    // Puxa as últimas 5 respostas do usuário para esta mesma banca
    const { data: recentMetrics } = await supabase
      .from('user_behavior_metrics')
      .select('response_time_seconds')
      .eq('banca', safeBanca)
      .eq('user_id', safeUserId)
      .order('created_at', { ascending: false })
      .limit(5);

    // Se já temos histórico suficiente, calculamos a média
    if (recentMetrics && recentMetrics.length === 5) {
      const avgTime = recentMetrics.reduce((acc, curr) => acc + curr.response_time_seconds, 0) / 5;
      
      // A REGRA DOS 45 SEGUNDOS: 
      // Se a média for maior que 45s, detectamos lentidão de leitura.
      if (avgTime > 45) {
        console.warn(`🧠 [ALERTA COGNITIVO] Lentidão detectada na banca ${safeBanca}! Média de ${avgTime}s.`);
        
        // No futuro, aqui daremos um "UPDATE" silencioso na tabela de perfil do aluno.
        // Ex: "O aluno leva em média X segundos na banca Y. Ao gerar questões CEBRASPE, use enunciados no máximo 3 linhas."
      }
    }

    // Retorna OK para o frontend de forma ultra rápida (Fire and Forget)
    return NextResponse.json({ success: true });

  } catch (error: any) {
    console.error('❌ [TELEMETRIA] Falha crítica:', error);
    return NextResponse.json({ success: false }, { status: 500 });
  }
}