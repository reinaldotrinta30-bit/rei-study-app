import { createClient } from '@supabase/supabase-js';

// Puxa as variáveis e aplica um filtro (fallback para garantir a compilação)
const rawUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co';
const rawKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder_key';

// O segredo militar: .trim() arranca espaços em branco e o .replace arranca aspas acidentais
const supabaseUrl = rawUrl.trim().replace(/^["']|["']$/g, '');
const supabaseAnonKey = rawKey.trim().replace(/^["']|["']$/g, '');

// Cria e exporta o cliente oficial de conexão com a URL 100% limpa
export const supabase = createClient(supabaseUrl, supabaseAnonKey);