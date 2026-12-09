import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseQuizletExport } from './quizlet.js';

test('parses Quizlet tab-separated exports and skips blank rows', () => {
  assert.deepEqual(parseQuizletExport('\uFEFFPojęcie\tDefinicja\r\nmitochondrium\tprodukuje energię\r\n\r\n'), [
    { front: 'mitochondrium', back: 'produkuje energię' },
  ]);
});

test('parses quoted CSV fields, escaped quotes, and embedded newlines', () => {
  assert.deepEqual(parseQuizletExport('"term","definition"\n"Powiedział ""tak""","linia 1\nlinia 2, koniec"'), [
    { front: 'Powiedział "tak"', back: 'linia 1\nlinia 2, koniec' },
  ]);
});

test('rejects rows without a definition and input without a separator', () => {
  assert.throws(() => parseQuizletExport('hasło\nbez definicji'), /separatora/);
  assert.throws(() => parseQuizletExport('hasło\t'), /puste pojęcie lub definicję/);
});
