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

function startOfDay(ts) {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/**
 * Clave estable del día local de una marca de tiempo (YYYY-MM-DD).
 */
export function dayKey(ts) {
  const d = new Date(ts);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

/**
 * Etiqueta legible para el separador de día: "Hoy", "Ayer" o la fecha.
 */
export function formatDayLabel(ts, now = Date.now()) {
  if (!ts) return '';
  const diffDays = Math.round((startOfDay(now) - startOfDay(ts)) / 86400000);
  if (diffDays === 0) return 'Hoy';
  if (diffDays === 1) return 'Ayer';
  const d = new Date(ts);
  const sameYear = d.getFullYear() === new Date(now).getFullYear();
  const label = d.toLocaleDateString('es-ES', {
    weekday: diffDays > 1 && diffDays < 7 ? 'long' : undefined,
    day: 'numeric',
    month: 'long',
    year: sameYear ? undefined : 'numeric'
  });
  return label.charAt(0).toUpperCase() + label.slice(1);
}

/**
 * Convierte la conversación a texto plano para exportar o compartir.
 */
export function conversationToText(messages, now = Date.now()) {
  if (!Array.isArray(messages) || messages.length === 0) return '';
  const lines = ['BH Chat 2 — Conversación exportada', ''];
  let lastDay = null;
  for (const m of messages) {
    if (!m || typeof m.text !== 'string') continue;
    const key = dayKey(m.ts);
    if (key !== lastDay) {
      if (lastDay !== null) lines.push('');
      lines.push(`— ${formatDayLabel(m.ts, now)} —`);
      lastDay = key;
    }
    const label = m.kind === 'dict' ? 'Dictado' : 'Texto a voz';
    lines.push(`[${formatTime(m.ts)}] ${label}: ${m.text}`);
  }
  return lines.join('\n') + '\n';
}

/**
 * Divide un texto en fragmentos cortos (frases) para leerlo en voz alta.
 * Fragmentos cortos evitan que Chrome corte las lecturas largas y permiten pausar
 * y continuar en cualquier motor (escritorio, móvil y Android nativo).
 */
export function splitTextForSpeech(text, maxChunkLen = 200) {
  const clean = (text || '').trim();
  if (!clean) return [];
  if (clean.length <= maxChunkLen) return [clean];

  // Solo corta en signos (. ? ! ; :) si van seguidos de espacio, salto de línea o fin de texto,
  // o en saltos de línea, para no romper números ("3.500.000", "10:30", "1,5") ni URLs ("www.duoc.cl").
  const sentenceDelim = /([.?!;:]+)(?=\s|$)|\n+/g;
  const parts = clean.split(sentenceDelim);
  const rawSentences = [];

  for (let i = 0; i < parts.length; i += 2) {
    const textPart = parts[i] || '';
    const delimPart = parts[i + 1] || '';
    const full = (textPart + delimPart).trim();
    if (full) rawSentences.push(full);
  }

  const chunks = [];
  let current = '';

  for (const sentence of rawSentences) {
    if (sentence.length > maxChunkLen) {
      if (current) {
        chunks.push(current.trim());
        current = '';
      }
      const words = sentence.split(/\s+/).filter(Boolean);
      let wordChunk = '';
      for (const w of words) {
        if (w.length > maxChunkLen) {
          if (wordChunk) {
            chunks.push(wordChunk.trim());
            wordChunk = '';
          }
          chunks.push(w);
        } else if ((wordChunk ? wordChunk + ' ' + w : w).length <= maxChunkLen) {
          wordChunk = (wordChunk ? wordChunk + ' ' : '') + w;
        } else {
          if (wordChunk) chunks.push(wordChunk.trim());
          wordChunk = w;
        }
      }
      if (wordChunk) {
        current = wordChunk;
      }
    } else if ((current ? current + ' ' + sentence : sentence).length <= maxChunkLen) {
      current = (current ? current + ' ' : '') + sentence;
    } else {
      if (current) chunks.push(current.trim());
      current = sentence;
    }
  }

  if (current && current.trim()) {
    chunks.push(current.trim());
  }

  return chunks.length > 0 ? chunks : [clean];
}

/** Texto en minúsculas y sin tildes, para buscar sin importar acentos. */
export function foldText(str) {
  return (str || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

/**
 * Busca `query` en `text` ignorando mayúsculas y tildes.
 * Devuelve los tramos [inicio, fin) encontrados sobre el texto original.
 */
export function findMatches(text, query) {
  const q = foldText(query).trim();
  if (!q || !text) return [];
  // Doblar carácter por carácter mantiene las posiciones alineadas con el original
  const folded = Array.from(text).map((ch) => foldText(ch)).join('');
  if (folded.length !== text.length) {
    const idx = foldText(text).indexOf(q);
    return idx >= 0 ? [[0, text.length]] : [];
  }
  const out = [];
  let from = 0;
  while (from <= folded.length - q.length) {
    const idx = folded.indexOf(q, from);
    if (idx < 0) break;
    out.push([idx, idx + q.length]);
    from = idx + q.length;
  }
  return out;
}
