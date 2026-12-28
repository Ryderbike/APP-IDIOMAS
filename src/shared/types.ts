/**
 * Tipos compartidos entre la app y el Worker.
 * Contenido: lo que viene de content/ (dimensiones). Progreso: filas de la estrella que se sincronizan.
 */

// ---------- Contenido (dimensiones) ----------
/** El único personaje. Las respuestas viejas guardan ids del elenco anterior ('chispa', 'lia'…) y siguen siendo válidas. */
export type CharacterId = 'guia';

export interface Character {
  id: CharacterId; name: string; pronoun: 'he' | 'she'; fruit_en: string; role_es: string; personality_es: string; teaches_es: string;
  hello: string; praise: string[]; oops: string[]; bg: string; color: string;
  voice: { rate: number; pitch: number; lang: string };
}

export interface Item { id: string; kind: 'word' | 'chunk' | 'grammar'; text_en: string; meaning_es: string; /** Solo en palabras: frase de ejemplo que la contiene una vez. */ example_en?: string }

/** lesson_id solo viene en ejercicios que se mezclan desde otra lección (repaso, controles, errores). */
interface ExBase { id: string; item_ids: string[]; lesson_id?: string; /** Abre la sesión como repaso de algo anterior. */ _review?: boolean }
export interface StoryEx extends ExBase { type: 'story'; lines: string[]; glossary: Record<string, string> }
export interface ListenEx extends ExBase { type: 'listen'; say: string; question_es: string; answers: string[]; distractors: string[]; why_es: string }
export interface WordBankEx extends ExBase { type: 'word_bank'; prompt_es: string; answers: string[]; distractors: string[]; why_es?: string }
export interface FillGapEx extends ExBase { type: 'fill_gap'; sentence: string; /** Significado que se busca: sin él, varias palabras podrían encajar. */ hint_es?: string; answers: string[]; distractors: string[]; why_es: string }
export interface ConversationEx extends ExBase {
  type: 'conversation'; turns: { say: string; options: { text: string; ok: boolean; reply: string }[] }[];
}
export interface DictationEx extends ExBase { type: 'dictation'; text: string }
export interface SpotErrorEx extends ExBase { type: 'spot_error'; sentence: string; wrong: number[]; fixed: string; why_es: string }
export interface WriteEx extends ExBase { type: 'write'; task_es: string; must: string[]; answers: string[] }
// Los cuatro siguientes no se escriben en content/: src/shared/path.ts los arma con los ítems de cada lección.
export interface MatchEx extends ExBase { type: 'match'; pairs: { item_id: string; en: string; es: string }[] }
export interface MeaningEx extends ExBase { type: 'meaning'; dir: 'en_es' | 'es_en'; prompt: string; /** Solo si además se debe oír. */ say?: string; answers: string[]; distractors: string[]; why_es: string }
export interface TapHearEx extends ExBase { type: 'tap_hear'; text: string; answers: string[]; meaning_es?: string; distractors: string[] }
export interface SpeakEx extends ExBase { type: 'speak'; text: string; meaning_es: string }
export interface ReadEx extends ExBase { type: 'read'; title: string; text: string; question_es: string; answers: string[]; distractors: string[]; why_es: string }
export type Exercise = StoryEx | ListenEx | WordBankEx | FillGapEx | ConversationEx | DictationEx | SpotErrorEx | WriteEx
  | MatchEx | MeaningEx | TapHearEx | SpeakEx | ReadEx;

export interface Lesson {
  id: string; unit_id: string; position: number; cefr: 'B1' | 'B2';
  title_es: string; theme_es: string; grammar_es: string; can_do_es: string; experiment_type: string;
  xp_base: number; status: 'active' | 'retired'; items: Item[]; exercises: Exercise[];
}

export interface Unit { id: string; position: number; cefr: 'B1' | 'B2'; title_es: string; note_es: string; lessons: string[] }

/** Control al final de un subnivel. Los ejercicios son inéditos y apuntan a las reglas que evalúan. */
export interface Control { id: string; section_id: string; title_es: string; intro_es: string; exercises: Exercise[] }

export interface Course {
  version: string; published_at: string; notes: string; retired_ids: string[];
  units: Unit[]; lessons: Lesson[]; characters: Character[]; controls: Control[];
}

// ---------- Progreso (se sincroniza) ----------
/** Tabla central: una fila por ítem evaluado en una respuesta. Solo se añaden filas. */
export interface FactAnswer {
  answer_id: string; item_id: string; exercise_id: string; lesson_id: string; unit_id: string; session_id: string;
  character_id: string; clip_id: string; version: string; user_id: string; date_key: number; answered_at: string;
  answer_text: string; is_correct: 0 | 1; grade: 0 | 1 | 2 | 3; hints_used: number; audio_replays: number;
  ms_share: number; xp_share: number; device_id: string;
}

/** Una sesión de estudio. Se escribe una sola vez, al terminar o salir. */
export interface StudySession {
  session_id: string; kind: 'lesson' | 'review' | 'practice'; lesson_id: string; started_at: string; ended_at: string;
  completed: 0 | 1; xp: number; device_id: string; user_id: string;
}

/** Cambio de un ajuste. Gana el más reciente por updated_at. */
export interface SettingChange { change_id: string; key: string; value: string; updated_at: string; device_id: string }

export interface PushBody { answers: FactAnswer[]; sessions: StudySession[]; settings: SettingChange[] }
export interface Cursor { a: number; s: number; c: number }
export interface PullResult { answers: FactAnswer[]; sessions: StudySession[]; settings: SettingChange[]; cursor: Cursor; more: boolean }

// ---------- IA ----------
export interface CorrectRequest { task_es: string; expected: string[]; must: string[]; text: string; depth: 'short' | 'deep' }
export interface CorrectResult {
  ok: boolean; /** La frase está bien (puede tener detalles menores). */
  corrected: string; explanation_es: string; tip_es?: string;
}
export type CorrectError = 'ai_off' | 'quota_short' | 'quota_deep' | 'bad_output' | 'blocked' | 'unavailable';
