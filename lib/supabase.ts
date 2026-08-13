import { createClient } from '@supabase/supabase-js';

// Inserção direta para ignorar o bug de variáveis de ambiente do Next.js
const supabaseUrl = 'https://qsjihvmeqwrdanxkbbih.supabase.co';

const supabaseAnonKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFzamlodm1lcXdyZGFueGtiYmloIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODQ5OTU1NzEsImV4cCI6MjEwMDU3MTU3MX0.T-4ToAnkgkWBISLAjyHCT5fVW1klJbpM96YJfAGOY9Y';

// Cria o cliente com a rota blindada
export const supabase = createClient(supabaseUrl, supabaseAnonKey);