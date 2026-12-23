// Modelo de contenido. Todo el contenido vive en src/data/ separado del código para poder revisarlo fácil.

export interface Pair {
  /** Texto en esloveno. */
  sl: string
  /** Traducción al español. */
  es: string
  note?: string
}

export type Exercise =
  /** Elegir la opción correcta. Si tiene `sl`, se puede escuchar. */
  | { kind: 'choice'; prompt: string; sl?: string; options: string[]; answer: number; explain?: string }
  /** Ordenar palabras para armar la frase en esloveno. `full` es la frase con puntuación, para mostrar la corrección. */
  | { kind: 'order'; prompt: string; words: string[]; distractors?: string[]; explain?: string; full?: string }
  /** Completar el hueco de una frase. */
  | { kind: 'fill'; prompt: string; before: string; after: string; options: string[]; answer: number; explain?: string }
  /** Escuchar y elegir qué se dijo. */
  | { kind: 'listen'; sl: string; options: string[]; answer: number; explain?: string }
  /** Emparejar palabras en esloveno con su significado. La respuesta es la cantidad de errores. */
  | { kind: 'match'; prompt: string; pairs: Pair[]; explain?: string }

/** Opción elegida, palabras ordenadas, o (en emparejar) la cantidad de errores. */
export type Answer = number | string[]

export interface Rule {
  title: string
  /** Resumen de una línea: se ve en Ayudas sin abrir la regla. */
  short?: string
  body: string[]
  table?: { head: string[]; rows: string[][] }
  examples?: Pair[]
}

export type SectionId = 'descubri' | 'frases' | 'dialogo' | 'practica' | 'desafio'

export type Section =
  | { id: 'descubri'; kind: 'discover'; items: Pair[] }
  | { id: 'dialogo'; kind: 'dialogue'; title: string; lines: (Pair & { speaker: string })[]; exercises: Exercise[] }
  | { id: 'frases' | 'practica' | 'desafio'; kind: 'exercises'; exercises: Exercise[] }

export interface Unit {
  id: number
  title: string
  /** Tema gramatical nuevo de la unidad. */
  topic: string
  rule?: Rule
  /** Sin secciones = unidad todavía sin contenido. */
  sections?: Section[]
}

export const SECTION_ORDER: SectionId[] = ['descubri', 'frases', 'dialogo', 'practica', 'desafio']

export const SECTION_TITLES: Record<SectionId, string> = {
  descubri: 'Descubrí',
  frases: 'Frases',
  dialogo: 'Diálogo',
  practica: 'Práctica',
  desafio: 'Desafío',
}

/** Qué se hace en cada sección: cada una tiene sus propios formatos, para que no se repitan. */
export const SECTION_HINTS: Record<SectionId, string> = {
  descubri: 'Conocé las palabras y frases nuevas',
  frases: 'Reconocer: emparejar, elegir y completar',
  dialogo: 'Comprender una conversación',
  practica: 'Armar frases en esloveno y en español',
  desafio: 'Aplicar: encontrar errores y armar frases nuevas',
}

/** Porcentaje mínimo de respuestas correctas para aprobar el desafío. */
export const CHALLENGE_PASS = 0.8
