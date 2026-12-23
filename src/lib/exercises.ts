import type { Answer, Exercise } from '../data/types'

const normalize = (s: string) => s.trim().toLowerCase()

export function isCorrect(exercise: Exercise, answer: Answer): boolean {
  if (exercise.kind === 'order') {
    if (!Array.isArray(answer)) return false
    return answer.map(normalize).join(' ') === exercise.words.map(normalize).join(' ')
  }
  if (exercise.kind === 'match') return answer === 0
  return answer === exercise.answer
}

/** La respuesta correcta, para mostrarla cuando el usuario se equivoca. */
export function correctAnswerText(exercise: Exercise): string {
  switch (exercise.kind) {
    case 'order':
      return exercise.full ?? exercise.words.join(' ')
    case 'fill':
      return `${exercise.before} ${exercise.options[exercise.answer]}${exercise.after}`.trim()
    case 'match':
      return exercise.pairs.map((p) => `${p.sl} = ${p.es}`).join(' · ')
    default:
      return exercise.options[exercise.answer]
  }
}

/** Identifica un ejercicio por formato, consigna y respuesta: dos ejercicios con la misma firma son el mismo. */
export function exerciseSignature(exercise: Exercise): string {
  const prompt = 'prompt' in exercise ? exercise.prompt : ''
  return `${exercise.kind}|${prompt}|${correctAnswerText(exercise)}`.toLowerCase()
}

/**
 * Firma "floja" para armar y completar: ignora los nombres propios (palabras con mayúscula que no van primero),
 * así "Ime mi je Ana" e "Ime mi je Luka" cuentan como el mismo ejercicio.
 */
export function looseSignature(exercise: Exercise): string {
  if (exercise.kind !== 'order' && exercise.kind !== 'fill') return exerciseSignature(exercise)
  const skeleton = correctAnswerText(exercise)
    .split(/\s+/)
    .map((w, i) => (i > 0 && /^[A-ZÁÉÍÓÚČŠŽ]/.test(w) ? '_' : w.toLowerCase().replace(/[.,!?¡¿"]/g, '')))
    .join(' ')
  return `${exercise.kind}|${skeleton}`
}

/** Copia mezclada (Fisher–Yates). `random` se puede inyectar para tests. */
export function shuffle<T>(items: readonly T[], random: () => number = Math.random): T[] {
  const copy = [...items]
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}
