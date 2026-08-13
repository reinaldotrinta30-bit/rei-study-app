import { createClient } from '@supabase/supabase-js';

// Puxa as variáveis de segurança com um "Fallback" (Plano B) para o momento da compilação
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co';
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder_key';

// Cria e exporta o cliente oficial de conexão
export const supabase = createClient(supabaseUrl, supabaseAnonKey);