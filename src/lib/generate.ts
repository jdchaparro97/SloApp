import type { Exercise, Pair, Section, Unit } from '../data/types'
import { EXTRAS, type Example } from '../data/vocabulary'
import { exerciseSignature, looseSignature, shuffle } from './exercises'
import { isNameSlot, randomChoices, render, slotsOf } from './templates'

// Arma las secciones completas de una unidad: los ejercicios escritos a mano más
// ejercicios generados a partir del vocabulario y las frases de ejemplo.
//
// Para que una sección no repita la anterior:
//  - cada sección tiene sus propios formatos (Frases reconoce, Práctica arma, Desafío aplica);
//  - las frases de ejemplo se reparten entre las secciones siempre igual para cada unidad,
//    así una frase que se armó en la Práctica no vuelve a aparecer armada en el Desafío.
// Dentro de cada sección, todo se vuelve a sortear en cada intento (variantes, opciones y orden).

/** Las frases más largas no se usan para armar: serían difíciles de ordenar. */
const MAX_ORDER_WORDS = 8
/** Palabras por ejercicio de emparejar. */
const MATCH_SIZE = 4
/** Preguntas del Desafío: las escritas a mano más generadas hasta completar. */
const CHALLENGE_SIZE = 15

type Random = () => number

/** Palabras que sobran al armar una frase: 2 en las primeras unidades, 3 desde la 4. */
export function extraWordsFor(unitId: number): number {
  return unitId <= 3 ? 2 : 3
}

export function vocabularyOf(unit: Unit): Pair[] {
  const discover = unit.sections?.find((s) => s.kind === 'discover')
  const base = discover?.kind === 'discover' ? discover.items : []
  return [...base, ...(EXTRAS[unit.id]?.vocab ?? [])]
}

export function examplesOf(unit: Unit): Example[] {
  return EXTRAS[unit.id]?.examples ?? []
}

/** Generador con semilla: el mismo número da siempre la misma secuencia. */
function seeded(seed: number): Random {
  let s = seed * 9301 + 49297
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296
    return s / 4294967296
  }
}

/**
 * Reparte las frases de ejemplo de la unidad en tres grupos, siempre igual para la misma unidad:
 * A para Frases (y para traducir al español en la Práctica), B para armar en la Práctica,
 * C para el Desafío (frases que no se armaron antes).
 */
export function splitExamples(unit: Unit): { a: Example[]; b: Example[]; c: Example[] } {
  const all = shuffle(examplesOf(unit), seeded(unit.id))
  const third = Math.max(1, Math.floor(all.length / 3))
  return { a: all.slice(0, third + 1), b: all.slice(third + 1, 2 * third + 1), c: all.slice(2 * third + 1) }
}

/** Quita la puntuación de los bordes: así el signo final no delata cuál es la última palabra. */
export function bareWord(token: string): string {
  return token.replace(/^[¡¿"«(]+|[.,!?…"»):;]+$/g, '')
}

function tokens(sentence: string): string[] {
  return sentence.split(/\s+/).map(bareWord).filter(Boolean)
}

/** Palabras sueltas de la unidad, para completar las trampas. */
function unitWordPool(unit: Unit): string[] {
  const words = vocabularyOf(unit).filter((v) => !/[ /…]/.test(v.sl)).map((v) => bareWord(v.sl))
  return [...new Set(words)].filter(Boolean)
}

/** Opciones: la correcta más `count` distractores distintos, sacados del resto. */
function withDistractors(correct: string, pool: string[], count: number, random: Random): { options: string[]; answer: number } {
  const distractors = shuffle([...new Set(pool.filter((p) => p !== correct))], random).slice(0, count)
  const options = shuffle([correct, ...distractors], random)
  return { options, answer: options.indexOf(correct) }
}

function notNull<T>(x: T | null): x is T {
  return x !== null
}

// ─── Vocabulario ────────────────────────────────────────────────────────────

/** "Emparejá": grupos de palabras con su significado (Frases). */
function matchQuestions(vocab: Pair[], random: Random): Exercise[] {
  const words = shuffle(vocab, random)
  const groups: Exercise[] = []
  for (let i = 0; i + MATCH_SIZE <= words.length; i += MATCH_SIZE) {
    groups.push({ kind: 'match', prompt: 'Emparejá cada palabra con su significado', pairs: words.slice(i, i + MATCH_SIZE) })
  }
  return groups
}

/** "¿Cómo se dice X?" (español → esloveno), para la Práctica. */
function translateQuestion(word: Pair, vocab: Pair[], random: Random): Exercise {
  return { kind: 'choice', prompt: `¿Cómo se dice "${word.es}"?`, ...withDistractors(word.sl, vocab.map((v) => v.sl), 2, random), explain: word.note }
}

// ─── Frases de ejemplo ──────────────────────────────────────────────────────

/** Una versión concreta de la frase (si tiene partes que cambian, elige al azar). */
function resolve(example: Example, random: Random): { sl: string; es: string; choices: number[] } {
  const choices = randomChoices(example.sl, random)
  return { sl: render(example.sl, choices), es: render(example.es, choices), choices }
}

/** Partes que cambian y que sirven para practicar (no los nombres). */
function practiceSlots(example: Example): number[] {
  return slotsOf(example.sl).map((alts, k) => (alts.length >= 2 && !isNameSlot(example, k) ? k : -1)).filter((k) => k >= 0)
}

/** La frase con UNA parte cambiada por otra opción: queda mal para el significado en español. */
function wrongVersion(example: Example, choices: number[], random: Random): string | null {
  const slots = practiceSlots(example)
  if (slots.length === 0) return null
  const k = slots[Math.floor(random() * slots.length)]
  const alts = slotsOf(example.sl)[k]
  const others = alts.map((_, i) => i).filter((i) => i !== choices[k])
  const wrong = [...choices]
  wrong[k] = others[Math.floor(random() * others.length)]
  return render(example.sl, wrong)
}

/** Trampas de la frase: las otras opciones de cada parte que cambia y las trampas escritas a mano. */
function trapWords(example: Example, choices: number[]): string[] {
  const fromSlots = slotsOf(example.sl).flatMap((alts, k) =>
    isNameSlot(example, k) ? [] : alts.filter((_, i) => i !== choices[k]).flatMap(tokens),
  )
  return [...fromSlots, ...(example.traps ?? []).map(bareWord)]
}

/** Elige `count` palabras que sobran: primero trampas, después palabras de la unidad. Nunca una de la respuesta. */
function pickExtras(answer: string[], traps: string[], pool: string[], count: number, random: Random): string[] {
  const used = new Set(answer.map((w) => w.toLowerCase()))
  const extras: string[] = []
  for (const candidate of [...shuffle(traps, random), ...shuffle(pool, random)]) {
    if (extras.length >= count) break
    if (!used.has(candidate.toLowerCase())) {
      used.add(candidate.toLowerCase())
      extras.push(candidate)
    }
  }
  return extras
}

/** "Armá" en esloveno, con palabras que sobran. */
function orderQuestion(example: Example, pool: string[], count: number, random: Random, prefix = 'Armá'): Exercise | null {
  const { sl, es, choices } = resolve(example, random)
  const words = tokens(sl)
  if (words.length < 2 || words.length > MAX_ORDER_WORDS) return null
  const distractors = pickExtras(words, trapWords(example, choices), pool, count, random)
  return { kind: 'order', prompt: `${prefix}: "${es}"`, words, distractors, full: sl, explain: example.note }
}

/** "Traducí": se lee la frase en esloveno y se arma en español (Práctica). */
function reverseOrderQuestion(example: Example, examples: Example[], count: number, random: Random): Exercise | null {
  const { sl, es, choices } = resolve(example, random)
  const words = tokens(es)
  if (words.length < 2 || words.length > MAX_ORDER_WORDS) return null
  // Trampas: las otras opciones en español de las partes que cambian, y palabras de otras frases.
  const fromSlots = slotsOf(example.es).flatMap((alts, k) => (isNameSlot(example, k) ? [] : alts.filter((_, i) => i !== choices[k]).flatMap(tokens)))
  const others = examples.filter((e) => e !== example).flatMap((e) => tokens(resolve(e, random).es))
  const distractors = pickExtras(words, fromSlots, others, count, random)
  return { kind: 'order', prompt: `Traducí: "${sl}"`, words, distractors, full: es, explain: example.note }
}

/** "¿Qué significa esta frase?" (esloveno → español), para Frases. */
function meaningPhraseQuestion(example: Example, examples: Example[], random: Random): Exercise {
  const { sl, es } = resolve(example, random)
  const variants: string[] = []
  for (let i = 0; i < 12 && variants.length < 2; i++) {
    const other = resolve(example, random)
    if (other.es !== es && !variants.includes(other.es)) variants.push(other.es)
  }
  const others = shuffle(examples.filter((e) => e !== example), random).map((e) => resolve(e, random).es)
  const pool = [...variants, ...others].filter((x, i, xs) => x !== es && xs.indexOf(x) === i).slice(0, 2)
  const options = shuffle([es, ...pool], random)
  return { kind: 'choice', prompt: '¿Qué significa esta frase?', sl, options, answer: options.indexOf(es), explain: example.note }
}

/** "¿Cómo se dice esta frase?": la traducción correcta contra variantes parecidas (Práctica). */
function phraseQuestion(example: Example, examples: Example[], random: Random): Exercise {
  const { sl, es } = resolve(example, random)
  const variants: string[] = []
  for (let i = 0; i < 12 && variants.length < 2; i++) {
    const other = resolve(example, random)
    if (other.sl !== sl && other.es !== es && !variants.includes(other.sl)) variants.push(other.sl)
  }
  const others = shuffle(examples.filter((e) => e !== example), random).map((e) => resolve(e, random).sl)
  const pool = [...variants, ...others].filter((x, i, xs) => x !== sl && xs.indexOf(x) === i).slice(0, 2)
  const options = shuffle([sl, ...pool], random)
  return { kind: 'choice', prompt: `¿Cómo se dice "${es}"?`, options, answer: options.indexOf(sl), explain: example.note }
}

/** "Completá": se elige la forma correcta de una parte que cambia (gospod/gospa, sem/si…). Para Frases. */
function fillQuestion(example: Example, random: Random): Exercise | null {
  const candidates = practiceSlots(example)
  if (candidates.length === 0) return null
  const slots = slotsOf(example.sl)
  const blank = candidates[Math.floor(random() * candidates.length)]
  const choices = randomChoices(example.sl, random)
  const [before, after] = render(example.sl, choices, blank).split('\u0000')
  const options = shuffle(slots[blank].slice(), random)
  return {
    kind: 'fill',
    prompt: `Completá: "${render(example.es, choices)}"`,
    before: before.trimEnd(),
    after,
    options,
    answer: options.indexOf(slots[blank][choices[blank]]),
    explain: example.note,
  }
}

export const JUDGE_OPTIONS = ['Sí, está bien', 'No, tiene un error']

/** "¿Está bien dicho?": la frase puede estar bien o tener una parte equivocada (Desafío). */
function judgeQuestion(example: Example, random: Random): Exercise | null {
  const { sl, es, choices } = resolve(example, random)
  const wrong = wrongVersion(example, choices, random)
  if (!wrong) return null
  const showWrong = random() < 0.5
  return {
    kind: 'choice',
    prompt: `¿Está bien dicho? Tiene que significar: "${es}"`,
    sl: showWrong ? wrong : sl,
    options: JUDGE_OPTIONS,
    answer: showWrong ? 1 : 0,
    explain: showWrong ? `Lo correcto es: ${sl}` : `Sí: ${sl}`,
  }
}

/** "¿Cuál está mal?": tres frases con su significado, una tiene un error (Desafío). */
function findErrorQuestion(example: Example, examples: Example[], random: Random): Exercise | null {
  const { sl, es, choices } = resolve(example, random)
  const wrong = wrongVersion(example, choices, random)
  if (!wrong) return null
  const fine = shuffle(examples.filter((e) => e !== example), random).slice(0, 2).map((e) => resolve(e, random))
  if (fine.length < 2) return null
  const wrongOption = `${wrong} = ${es}`
  const options = shuffle([wrongOption, ...fine.map((f) => `${f.sl} = ${f.es}`)], random)
  return {
    kind: 'choice',
    prompt: '¿Cuál de estas frases está mal?',
    options,
    answer: options.indexOf(wrongOption),
    explain: `Lo correcto es: ${sl} = ${es}`,
  }
}

// ─── Diálogo ────────────────────────────────────────────────────────────────

/** "¿Qué responde…?": se elige cómo sigue la conversación. */
function replyQuestions(lines: (Pair & { speaker: string })[], count: number, random: Random): Exercise[] {
  const turns = lines.map((_, i) => i).filter((i) => i + 1 < lines.length && lines[i + 1].speaker !== lines[i].speaker)
  return shuffle(turns, random).slice(0, count).map((i) => {
    const correct = lines[i + 1].sl
    const pool = lines.filter((_, j) => j !== i && j !== i + 1).map((l) => l.sl)
    return {
      kind: 'choice' as const,
      prompt: `${lines[i].speaker} dice: "${lines[i].sl}". ¿Qué responde ${lines[i + 1].speaker}?`,
      ...withDistractors(correct, pool, 2, random),
      explain: `${lines[i + 1].speaker}: ${correct} (${lines[i + 1].es})`,
    }
  })
}

// ─── Ejercicios escritos a mano ─────────────────────────────────────────────

/** Ejercicios de ordenar escritos a mano: sin puntuación en los botones y con palabras que sobren. */
function withMoreDistractors(exercise: Exercise, pool: string[], count: number, random: Random): Exercise {
  if (exercise.kind !== 'order') return exercise
  const words = exercise.words.map(bareWord)
  const traps = (exercise.distractors ?? []).map(bareWord)
  const distractors = pickExtras(words, traps, pool, Math.max(count, traps.length), random)
  return { ...exercise, words, distractors, full: exercise.full ?? exercise.words.join(' ') }
}

/** Los ejercicios de "escuchar" se convierten en lectura: con o sin voz en el dispositivo, sirven igual. */
function withoutListening(exercise: Exercise): Exercise {
  if (exercise.kind !== 'listen') return exercise
  return { kind: 'choice', prompt: '¿Qué significa?', sl: exercise.sl, options: exercise.options, answer: exercise.answer, explain: exercise.explain }
}

function handwritten(unit: Unit, id: 'frases' | 'practica' | 'desafio'): Exercise[] {
  const section = unit.sections?.find((s) => s.id === id)
  return section?.kind === 'exercises' ? section.exercises.map(withoutListening) : []
}

// ─── Secciones ──────────────────────────────────────────────────────────────

/** Las 5 secciones de la unidad con el contenido ampliado. Sin secciones escritas, devuelve []. */
export function buildSections(unit: Unit, random: Random = Math.random): Section[] {
  if (!unit.sections) return []
  const vocab = vocabularyOf(unit)
  const examples = examplesOf(unit)
  const { a, b, c } = splitExamples(unit)
  const pool = unitWordPool(unit)
  const extra = extraWordsFor(unit.id)
  const prep = (e: Exercise, more = 0) => withMoreDistractors(e, pool, extra + more, random)

  // Los ejercicios a mano de Frases y Práctica se ordenan por formato: reconocer va a Frases, armar a Práctica.
  const written = [...handwritten(unit, 'frases'), ...handwritten(unit, 'practica')]
  // Un ejercicio generado que ya existe escrito a mano en alguna sección se descarta, para no repetirlo.
  const dialogue = unit.sections.find((s) => s.kind === 'dialogue')
  const allWritten = [...written, ...handwritten(unit, 'desafio'), ...(dialogue?.kind === 'dialogue' ? dialogue.exercises : [])]
  const taken = new Set([...allWritten.map(exerciseSignature), ...allWritten.map(looseSignature)])
  const isTaken = (e: Exercise) => taken.has(exerciseSignature(e)) || taken.has(looseSignature(e))
  const fresh = (list: (Exercise | null)[]) => list.filter(notNull).filter((e) => !isTaken(e))
  // Lo escrito a mano para el Desafío que repite algo de Frases o Práctica se deja afuera (se completa con generados).
  const writtenEarly = new Set([...written.map(exerciseSignature), ...written.map(looseSignature)])
  const challengeWritten = handwritten(unit, 'desafio').filter((e) => !writtenEarly.has(exerciseSignature(e)) && !writtenEarly.has(looseSignature(e)))
  const writtenRecognize = written.filter((e) => e.kind !== 'order')
  const writtenBuild = written.filter((e) => e.kind === 'order').map((e) => prep(e))

  return unit.sections.map((section): Section => {
    switch (section.id) {
      case 'descubri':
        return { id: 'descubri', kind: 'discover', items: [...vocab, ...examples.map((e) => discoverCard(e, random))] }

      case 'dialogo':
        if (section.kind !== 'dialogue') return section
        return { ...section, exercises: [...section.exercises.map(withoutListening).map((e) => prep(e)), ...replyQuestions(section.lines, 2, random)] }

      // Reconocer: emparejar palabras, entender frases y completar la forma correcta.
      case 'frases':
        if (section.kind !== 'exercises') return section
        return {
          ...section,
          exercises: shuffle([
            ...writtenRecognize,
            ...fresh([
              ...matchQuestions(vocab, random),
              ...a.map((e) => meaningPhraseQuestion(e, examples, random)),
              ...a.map((e) => fillQuestion(e, random)),
            ]),
          ], random),
        }

      // Armar: frases en esloveno (grupo B), traducir armando en español (grupo A) y decir palabras.
      case 'practica':
        if (section.kind !== 'exercises') return section
        return {
          ...section,
          exercises: shuffle([
            ...writtenBuild,
            ...fresh([
              ...b.map((e) => orderQuestion(e, pool, extra, random)),
              ...a.map((e) => reverseOrderQuestion(e, examples, extra, random)),
              ...b.map((e) => phraseQuestion(e, examples, random)),
              ...vocab.map((w) => translateQuestion(w, vocab, random)),
            ]),
          ], random),
        }

      // Aplicar: detectar errores y armar frases que no se armaron antes (grupo C), con más palabras que sobran.
      case 'desafio': {
        if (section.kind !== 'exercises') return section
        const judges = shuffle(fresh(examples.map((e) => judgeQuestion(e, random))), random).slice(0, 4)
        const errors = shuffle(fresh(examples.map((e) => findErrorQuestion(e, examples, random))), random).slice(0, 3)
        const orders = fresh(c.map((e) => orderQuestion(e, pool, extra + 1, random, 'Armá sin ayuda')))
        const generated = [...judges, ...errors, ...orders]
        // Si una unidad tiene pocas frases con partes que cambian, se completa con "¿Cómo se dice?" del grupo C.
        const filler = fresh(c.map((e) => phraseQuestion(e, examples, random)))
        const extraOnes = [...shuffle(generated, random), ...filler].slice(0, CHALLENGE_SIZE - challengeWritten.length)
        return { ...section, exercises: shuffle([...challengeWritten.map((e) => prep(e, 1)), ...extraOnes], random) }
      }

      default:
        return section
    }
  })
}

/** Tarjeta de "Descubrí" para una frase: una versión al azar y, si cambia, cómo cambia. */
function discoverCard(example: Example, random: Random): Pair {
  const { sl, es } = resolve(example, random)
  const slSlots = slotsOf(example.sl)
  const esSlots = slotsOf(example.es)
  const changes = slSlots
    .map((alts, k) => (isNameSlot(example, k) ? null : alts.map((alt, i) => `${alt} (${esSlots[k][i]})`).join(' · ')))
    .filter(notNull)
  const parts = ['Frase de ejemplo.', example.note, changes.length ? `Puede cambiar: ${changes.join(' — ')}.` : undefined]
  return { sl, es, note: parts.filter(Boolean).join(' ') }
}
