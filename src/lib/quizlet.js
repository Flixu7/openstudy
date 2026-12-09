function countUnquotedDelimiter(line, delimiter) {
  let count = 0;
  let quoted = false;

  for (let index = 0; index < line.length; index += 1) {
    if (line[index] === '"') {
      if (quoted && line[index + 1] === '"') index += 1;
      else quoted = !quoted;
    } else if (!quoted && line[index] === delimiter) {
      count += 1;
    }
  }

  return count;
}

function parseDelimitedRows(text, delimiter) {
  const rows = [[]];
  let field = '';
  let quoted = false;

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];

    if (character === '"') {
      if (quoted && text[index + 1] === '"') {
        field += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
    } else if (!quoted && character === delimiter) {
      rows.at(-1).push(field);
      field = '';
    } else if (!quoted && (character === '\n' || character === '\r')) {
      rows.at(-1).push(field);
      field = '';
      if (character === '\r' && text[index + 1] === '\n') index += 1;
      rows.push([]);
    } else {
      field += character;
    }
  }

  if (quoted) throw new Error('Eksport zawiera niedomknięty cudzysłów.');
  rows.at(-1).push(field);
  return rows;
}

export function parseQuizletExport(input) {
  if (typeof input !== 'string' || !input.trim()) {
    throw new Error('Wklej albo wczytaj eksport z Quizlet.');
  }

  const text = input.replace(/^\uFEFF/, '').replace(/^[\r\n]+|[\r\n]+$/g, '');
  const firstLine = text.split(/\r?\n/).find((line) => line.trim()) || '';
  const delimiter = ['\t', ',', ';']
    .map((candidate) => ({ candidate, count: countUnquotedDelimiter(firstLine, candidate) }))
    .sort((a, b) => b.count - a.count)[0];

  if (!delimiter?.count) {
    throw new Error('Nie rozpoznano separatora. Eksport musi oddzielać pojęcie i definicję tabulatorem, przecinkiem lub średnikiem.');
  }

  const rows = parseDelimitedRows(text, delimiter.candidate)
    .filter((row) => row.some((cell) => cell.trim()));
  const firstRow = rows[0]?.map((cell) => cell.trim().toLocaleLowerCase('pl-PL')) || [];
  const hasHeader = /^(term|pojęcie|hasło|pytanie)$/.test(firstRow[0])
    && /^(definition|definicja|odpowiedź|odpowiedz)$/.test(firstRow[1]);
  if (hasHeader) rows.shift();

  if (!rows.length) throw new Error('Eksport nie zawiera żadnych fiszek.');
  if (rows.length > 2000) throw new Error('Jednorazowo można zaimportować maksymalnie 2000 fiszek.');

  return rows.map((row, index) => {
    if (row.length < 2) throw new Error(`Wiersz ${index + 1} nie zawiera definicji.`);
    const front = row[0].trim();
    const back = row.slice(1).join(delimiter.candidate).trim();
    if (!front || !back) throw new Error(`Wiersz ${index + 1} ma puste pojęcie lub definicję.`);
    return { front, back };
  });
}
