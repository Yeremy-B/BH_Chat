import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  cleanSpeechChunk,
  deduplicateAdjacentWords,
  stitchSpeechTranscripts,
  uid,
  formatTime,
  dayKey,
  formatDayLabel,
  conversationToText,
  splitTextForSpeech,
  findMatches,
  foldText
} from '../src/utils.js';

// Pruebas heredadas de la BH Chat original (utilidades que se conservan)
describe('Módulo de Utilidades de Voz y Texto (src/utils.js)', () => {
  test('uid genera identificadores únicos no vacíos', () => {
    const id1 = uid();
    const id2 = uid();
    assert.ok(id1 && typeof id1 === 'string');
    assert.notEqual(id1, id2);
  });

  test('formatTime formatea marcas de tiempo correctamente en HH:MM', () => {
    const ts = new Date('2026-11-03T14:30:00Z').getTime();
    const formatted = formatTime(ts);
    assert.match(formatted, /\d{1,2}:\d{2}/);
  });

  test('cleanSpeechChunk limpia espacios múltiples y bordes', () => {
    assert.equal(cleanSpeechChunk('   hola    mundo   '), 'hola mundo');
    assert.equal(cleanSpeechChunk(null), '');
  });

  test('deduplicateAdjacentWords elimina repeticiones no deseadas pero conserva pares naturales', () => {
    // Repetición innecesaria
    assert.equal(deduplicateAdjacentWords('hola hola cómo estás'), 'hola cómo estás');
    // Pares naturales permitidos en español
    assert.equal(deduplicateAdjacentWords('muy muy bueno'), 'muy muy bueno');
    assert.equal(deduplicateAdjacentWords('sí sí claro'), 'sí sí claro');
    // Triple repetición siempre se reduce
    assert.equal(deduplicateAdjacentWords('muy muy muy bueno'), 'muy muy bueno');
  });

  test('stitchSpeechTranscripts une fragmentos móviles y resuelve traslapes', () => {
    const chunks = ['hoy vamos', 'vamos a la playa', 'a la playa'];
    const stitched = stitchSpeechTranscripts(chunks);
    assert.equal(stitched, 'hoy vamos a la playa');
  });

  test('stitchSpeechTranscripts evita duplicados cuando cambian tildes, mayúsculas o puntuación', () => {
    const chunks = ['hola como estas', 'Hola, cómo estás.'];
    assert.equal(stitchSpeechTranscripts(chunks), 'Hola, cómo estás.');
  });

  test('stitchSpeechTranscripts colapsa fragmentos acumulativos sobre múltiples frases previas', () => {
    const chunks = [
      'Hola buenos días',
      'quiero comprar pan',
      'Hola, buenos días quiero comprar pan y leche.'
    ];
    assert.equal(stitchSpeechTranscripts(chunks), 'Hola, buenos días quiero comprar pan y leche.');
  });

  test('stitchSpeechTranscripts resuelve traslapes de más de 6 palabras sin duplicar', () => {
    const chunks = [
      'bueno entonces',
      'mañana temprano vamos a salir de viaje hacia la playa',
      'mañana temprano vamos a salir de viaje hacia la playa todos juntos'
    ];
    assert.equal(
      stitchSpeechTranscripts(chunks),
      'bueno entonces mañana temprano vamos a salir de viaje hacia la playa todos juntos'
    );
  });

  test('stitchSpeechTranscripts elimina frases consecutivas repetidas dentro del mismo bloque', () => {
    const chunks = ['hola como estas Hola, cómo estás.'];
    assert.equal(stitchSpeechTranscripts(chunks), 'Hola, cómo estás.');
  });
});

describe('Módulo de Fragmentación TTS Móvil (src/utils.js)', () => {
  test('splitTextForSpeech no divide textos cortos', async () => {

    const shortText = 'Hola, esto es una prueba corta.';
    const chunks = splitTextForSpeech(shortText, 200);
    assert.deepEqual(chunks, [shortText]);
  });

  test('splitTextForSpeech divide textos largos respetando oraciones y límite de 200 caracteres', async () => {

    const sentence1 = 'Esta es la primera oración completa de prueba que tiene suficiente contenido.';
    const sentence2 = 'Aquí viene una segunda oración para probar el encadenamiento de fragmentos móviles.';
    const sentence3 = 'Y finalmente una tercera oración para asegurar que la síntesis de voz no se corte en Android.';
    const fullText = `${sentence1} ${sentence2} ${sentence3}`;

    const chunks = splitTextForSpeech(fullText, 120);
    assert.ok(chunks.length > 1);
    for (const chunk of chunks) {
      assert.ok(chunk.length <= 120, `El fragmento supera el límite: "${chunk}" (${chunk.length} caracteres)`);
    }
    // Debe contener el texto original
    assert.equal(chunks.join(' '), fullText);
  });

  test('splitTextForSpeech nunca corta números (3.500.000, 1,5), horas (10:30) ni webs (www.duoc.cl)', async () => {

    const text = 'El monto total es 3.500.000 pesos con tasa de 1,5 por ciento. La reunión será a las 10:30 horas en el portal www.duoc.cl para revisar los antecedentes completos.';
    const chunks = splitTextForSpeech(text, 70);

    assert.ok(chunks.length > 1);
    const rejoined = chunks.join(' ');
    assert.ok(rejoined.includes('3.500.000'), 'no debe partir 3.500.000');
    assert.ok(rejoined.includes('10:30'), 'no debe partir 10:30');
    assert.ok(rejoined.includes('1,5'), 'no debe partir 1,5');
    assert.ok(rejoined.includes('www.duoc.cl'), 'no debe partir www.duoc.cl');

    // Verificar que cada token especial aparece íntegro dentro de un único trozo
    assert.ok(chunks.some(c => c.includes('3.500.000')));
    assert.ok(chunks.some(c => c.includes('10:30')));
    assert.ok(chunks.some(c => c.includes('1,5')));
    assert.ok(chunks.some(c => c.includes('www.duoc.cl')));
  });

  test('splitTextForSpeech deja en su propio trozo una palabra sola que supera maxChunkLen', async () => {

    const longUrl = 'https://www.duoc.cl/admision/carreras/ingenieria-en-informatica-vespertino';
    const text = `Visita ${longUrl} hoy mismo para más información.`;
    const chunks = splitTextForSpeech(text, 30);

    assert.ok(chunks.includes(longUrl), 'la palabra larga debe quedar íntegra en su propio trozo');
    assert.equal(chunks.join(' '), text);
  });

  test('splitTextForSpeech no pierde texto al unir los trozos con signos y saltos de línea', async () => {

    const text = 'Resumen: el presupuesto es 3.500.000; la hora es 10:30.\nRevisa www.duoc.cl y confirma 1,5 unidades!\n¿Todo listo? Perfecto.';
    const chunks = splitTextForSpeech(text, 45);

    assert.ok(chunks.length > 2);
    const normalizedOriginal = text.replace(/\s+/g, ' ').trim();
    assert.equal(chunks.join(' '), normalizedOriginal);
  });
});
describe('Separadores de día (src/utils.js)', () => {
  const now = new Date(2026, 11, 1, 15, 0).getTime();

  test('dayKey agrupa por día local', () => {
    assert.equal(dayKey(new Date(2026, 11, 1, 0, 5).getTime()), '2026-12-01');
    assert.equal(dayKey(new Date(2026, 11, 1, 23, 55).getTime()), '2026-12-01');
    assert.notEqual(dayKey(new Date(2026, 10, 30, 23, 59).getTime()), '2026-12-01');
  });

  test('formatDayLabel devuelve Hoy y Ayer', () => {
    assert.equal(formatDayLabel(new Date(2026, 11, 1, 8, 0).getTime(), now), 'Hoy');
    assert.equal(formatDayLabel(new Date(2026, 10, 30, 23, 0).getTime(), now), 'Ayer');
  });

  test('formatDayLabel usa la fecha para días anteriores e incluye el año si es otro', () => {
    const older = formatDayLabel(new Date(2026, 9, 3, 10, 0).getTime(), now);
    assert.match(older, /3/);
    assert.doesNotMatch(older, /2026/);
    assert.match(formatDayLabel(new Date(2025, 4, 3).getTime(), now), /2025/);
    assert.equal(formatDayLabel(0, now), '');
  });
});

describe('Exportación (conversationToText)', () => {
  test('devuelve cadena vacía sin mensajes', () => {
    assert.equal(conversationToText([]), '');
    assert.equal(conversationToText(null), '');
  });

  test('incluye separador de día, hora, etiqueta y texto', () => {
    const now = new Date(2026, 11, 1, 15, 0).getTime();
    const out = conversationToText([
      { id: 'a', kind: 'dict', text: 'hola', ts: new Date(2026, 10, 30, 9, 0).getTime() },
      { id: 'b', kind: 'tts', text: 'qué tal', ts: new Date(2026, 11, 1, 10, 0).getTime() }
    ], now);
    assert.match(out, /— Ayer —/);
    assert.match(out, /— Hoy —/);
    assert.match(out, /Dictado: hola/);
    assert.match(out, /Texto a voz: qué tal/);
    assert.ok(out.indexOf('Ayer') < out.indexOf('Hoy'));
  });
});


describe('Búsqueda sin tildes (findMatches)', () => {
  test('encuentra sin importar mayúsculas ni tildes y marca sobre el texto original', () => {
    const text = 'Mañana voy a la Canción del café. MAÑANA también.';
    const ranges = findMatches(text, 'manana');
    assert.equal(ranges.length, 2);
    assert.equal(text.slice(...ranges[0]), 'Mañana');
    assert.equal(text.slice(...ranges[1]), 'MAÑANA');
    assert.equal(text.slice(...findMatches(text, 'CANCION')[0]), 'Canción');
  });

  test('búsqueda vacía o sin coincidencias devuelve lista vacía', () => {
    assert.deepEqual(findMatches('Hola', ''), []);
    assert.deepEqual(findMatches('Hola', '   '), []);
    assert.deepEqual(findMatches('Hola', 'adiós'), []);
  });

  test('foldText quita tildes', () => {
    assert.equal(foldText('Ñandú Árbol'), 'nandu arbol');
  });
});
