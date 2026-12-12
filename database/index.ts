import { Database } from '@nozbe/watermelondb';
import LokiJSAdapter from '@nozbe/watermelondb/adapters/lokijs';
import { mySchema } from './schema';
import { setGenerator } from '@nozbe/watermelondb/utils/common/randomId'; // <-- ADICIONE AQUI


// 👇 ADICIONE ESTE BLOCO LOGO ABAIXO DOS IMPORTS 👇
// Força o banco local a usar a criptografia padrão do Supabase (UUIDv4)
setGenerator(() => {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
    const r = Math.random() * 16 | 0, v = c === 'x' ? r : (r & 0x3 | 0x8);
    return v.toString(16);
  });
});

// Importação dos seus 12 Models
import Question from './models/Question';
import PlannerTask from './models/PlannerTask';
import Discipline from './models/Discipline';
import Flashcard from './models/Flashcard';
import FlashcardReview from './models/FlashcardReview';
import Notebook from './models/Notebook';
import NotebookItem from './models/NotebookItem';
import QuestionAttempt from './models/QuestionAttempt';
import StudyPlan from './models/StudyPlan';
import Topic from './models/Topic';
import Track from './models/Track';
import UserStat from './models/UserStat';
import UserBehaviorMetric from './models/UserBehaviorMetric'; // <--- ADICIONE AQUI
import { migrations } from './models/migrations';
import GamificationJourney from './models/GamificationJourney';
import GamificationProgress from './models/GamificationProgress';

// Configuração do Adaptador Offline-First (Capacitor / Web)
const adapter = new LokiJSAdapter({
  schema: mySchema,
  migrations,
  // Ativa a persistência super rápida em blocos na memória do celular
  useIncrementalIndexedDB: true, 
  // Configurações de performance
  useWebWorker: false, 
  onQuotaExceededError: (error) => {
    console.error('O limite de armazenamento offline foi atingido.', error);
  },
  onSetUpError: (error) => {
    console.error('Erro ao iniciar o banco de dados local.', error);
  },
});

// Instância Global do Banco de Dados
export const database = new Database({
  adapter,
  modelClasses: [
    Question,
    PlannerTask,
    Discipline,
    Flashcard,
    FlashcardReview,
    Notebook,
    NotebookItem,
    QuestionAttempt,
    StudyPlan,
    Topic,
    Track,
    UserBehaviorMetric,
    UserStat,
    GamificationJourney,
    GamificationProgress,
  ],
});