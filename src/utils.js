export function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

export function formatTime(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  return d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
}

export function cleanSpeechChunk(text) {
  return (text || '').trim().replace(/[ \t]+/g, ' ');
}

// Elimina palabras adyacentes repetidas por tartamudeo o duplicación del sintetizador móvil
// Conserva duplicaciones válidas naturales en español (ej. "muy muy", "sí sí", "ya ya")
export function deduplicateAdjacentWords(str) {
  if (!str) return '';
  const words = str.split(/\s+/);
  if (words.length <= 1) return str;

  const allowedDoubles = new Set(['muy', 'si', 'sí', 'ya', 'no', 'casi', 'tan', 'bien']);
  const cleaned = [];

  for (let i = 0; i < words.length; i++) {
    const curr = words[i];
    if (!curr) continue;
    const prev = cleaned.length > 0 ? cleaned[cleaned.length - 1] : null;

    if (prev) {
      const currNorm = curr.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
      const prevNorm = prev.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');

      if (currNorm && currNorm === prevNorm) {
        // Si es una 3ra repetición consecutiva idéntica, omitir
        const prevPrev = cleaned.length > 1 ? cleaned[cleaned.length - 2] : null;
        const prevPrevNorm = prevPrev ? prevPrev.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '') : null;
        if (prevPrevNorm === currNorm) {
          continue;
        }

        // Si es una 2da repetición consecutiva y no pertenece al conjunto permitido, omitir
        if (!allowedDoubles.has(currNorm)) {
          continue;
        }
      }
    }

    cleaned.push(curr);
  }

  return cleaned.join(' ');
}

export function normalizeSpeechWord(word) {
  return (word || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
}

export function normalizeSpeechText(str) {
  return cleanSpeechChunk(str)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function speechRichnessScore(str) {
  if (!str) return 0;
  let score = 0;
  if (/[A-ZÁÉÍÓÚÑÜ]/.test(str)) score += 1;
  if (/[áéíóúñüÁÉÍÓÚÑÜ]/.test(str)) score += 2;
  if (/[.,;:?!¿¡]/.test(str)) score += 2;
  return score;
}

// Colapsa frases consecutivas duplicadas (3+ palabras) emitidas por fallos del motor de voz
export function deduplicateRepeatedPhrases(str, minPhraseWords = 3) {
  if (!str) return '';
  const words = str.split(/\s+/).filter(Boolean);
  if (words.length < minPhraseWords * 2) return words.join(' ');

  const result = [];
  for (let i = 0; i < words.length; i++) {
    result.push(words[i]);

    const maxLen = Math.floor(result.length / 2);
    for (let len = maxLen; len >= minPhraseWords; len--) {
      let match = true;
      for (let j = 0; j < len; j++) {
        const a = normalizeSpeechWord(result[result.length - 2 * len + j]);
        const b = normalizeSpeechWord(result[result.length - len + j]);
        if (!a || !b || a !== b) {
          match = false;
          break;
        }
      }
      if (match) {
        const firstPart = result.slice(result.length - 2 * len, result.length - len);
        const secondPart = result.slice(result.length - len);
        if (speechRichnessScore(secondPart.join(' ')) >= speechRichnessScore(firstPart.join(' '))) {
          result.splice(result.length - 2 * len, len);
        } else {
          result.splice(result.length - len, len);
        }
        break;
      }
    }
  }

  return result.join(' ');
}

// Ensambla fragmentos reconocidos resolviendo duplicados acumulativos, tildes/puntuación y traslapes largos
export function stitchSpeechTranscripts(chunks) {
  let accumulated = '';

  for (const chunk of chunks) {
    const clean = cleanSpeechChunk(chunk);
    if (!clean) continue;

    if (!accumulated) {
      accumulated = clean;
      continue;
    }

    const accNorm = normalizeSpeechText(accumulated);
    const cleanNorm = normalizeSpeechText(clean);
    if (!cleanNorm) continue;

    // 1. Fragmento idéntico al acumulado (ignorando tildes, mayúsculas y puntuación)
    if (accNorm === cleanNorm) {
      if (speechRichnessScore(clean) >= speechRichnessScore(accumulated)) {
        accumulated = clean;
      }
      continue;
    }

    // 2. El nuevo fragmento engloba y extiende todo el acumulado (bug acumulativo móvil/Chrome)
    if (cleanNorm.startsWith(accNorm + ' ')) {
      accumulated = clean;
      continue;
    }

    // 3. Traslape palabra por palabra (sin tope de 6 palabras e ignorando tildes/puntuación)
    const accWords = accumulated.split(/\s+/);
    const cleanWords = clean.split(/\s+/);
    const accNormWords = accWords.map(normalizeSpeechWord);
    const cleanNormWords = cleanWords.map(normalizeSpeechWord);

    let overlapCount = 0;
    const maxOverlap = Math.min(accWords.length, cleanWords.length);

    for (let k = maxOverlap; k >= 1; k--) {
      let allMatch = true;
      for (let j = 0; j < k; j++) {
        const a = accNormWords[accWords.length - k + j];
        const b = cleanNormWords[j];
        if (!a || !b || a !== b) {
          allMatch = false;
          break;
        }
      }
      if (allMatch) {
        overlapCount = k;
        break;
      }
    }

    if (overlapCount > 0) {
      const accOverlap = accWords.slice(accWords.length - overlapCount).join(' ');
      const cleanOverlap = cleanWords.slice(0, overlapCount).join(' ');
      if (speechRichnessScore(cleanOverlap) >= speechRichnessScore(accOverlap)) {
        accumulated = accWords.slice(0, accWords.length - overlapCount).concat(cleanWords).join(' ');
      } else {
        const nonOverlapping = cleanWords.slice(overlapCount).join(' ');
        if (nonOverlapping) {
          accumulated = accumulated + ' ' + nonOverlapping;
        }
      }
      continue;
    }

    // 4. Respaldo si el acumulado ya termina exactamente en este texto normalizado
    if (accNorm.endsWith(' ' + cleanNorm)) {
      continue;
    }

    accumulated = accumulated + ' ' + clean;
  }

  return deduplicateAdjacentWords(deduplicateRepeatedPhrases(accumulated));
}
