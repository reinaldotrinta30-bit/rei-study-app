import { createClient } from '@supabase/supabase-js';

// Puxa as variáveis de segurança que você salvou no arquivo .env.local
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

// Cria e exporta o cliente oficial de conexão
export const supabase = createClient(supabaseUrl, supabaseAnonKey);