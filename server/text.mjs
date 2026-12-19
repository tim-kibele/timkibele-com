// Lesen und Ändern der bearbeitbaren Texte. Eine Quelle ist `interests/<name>`, `projects/<name>`
// oder `pages/<name>`, ein Feld ein Pfad wie `detail.de.learnings.0.title`.
import { readFile, writeFile } from 'node:fs/promises';
import { parseDocument } from 'yaml';

export const fail = (status, message) => Object.assign(new Error(message), { status });

async function open(repo, kind, id) {
  if (kind === 'pages') {
    const file = 'src/i18n/texts.json';
    const data = JSON.parse(await readFile(`${repo}/${file}`, 'utf8'));
    if (!Object.hasOwn(data.de, id)) throw fail(404, 'Seite nicht gefunden');
    const parent = (path) => path.slice(0, -1).reduce((node, key) => node[key], data);
    return {
      file,
      roots: (lang) => [[[lang, id], data[lang][id]]],
      set: (path, value) => { parent(path)[path.at(-1)] = value; },
      text: () => JSON.stringify(data, null, 2) + '\n',
    };
  }
  const file = `src/content/${kind}/${id}.md`;
  const source = await readFile(`${repo}/${file}`, 'utf8').catch(() => { throw fail(404, 'Seite nicht gefunden'); });
  const [, head, body] = source.match(/^---\n([\s\S]*?\n)---\n([\s\S]*)$/);
  const doc = parseDocument(head);
  const data = doc.toJS();
  if (data.active === false) throw fail(404, 'Seite ist deaktiviert');
  return {
    file,
    roots: (lang) => (kind === 'interests' ? ['title', 'text'] : ['title', 'description', 'detail'])
      .map((key) => [[key, lang], data[key]?.[lang]]),
    set: (path, value) => doc.setIn(path, value),
    text: () => `---\n${doc.toString({ lineWidth: 0, flowCollectionPadding: false })}---\n${body}`,
  };
}

// Alle Texte unterhalb eines Knotens als { key, value }.
function leaves([path, node]) {
  if (typeof node === 'string') return [{ key: path.join('.'), value: node }];
  return Object.entries(node ?? {}).flatMap(([key, child]) => leaves([[...path, key], child]));
}

export async function readFields(repo, kind, id, lang) {
  return (await open(repo, kind, id)).roots(lang).flatMap(leaves);
}

const slots = (text) => text.split('\n').filter((line) => line.startsWith('::')).sort().join('\n');

// Schlüssel desselben Feldes in der anderen Sprache.
export const counterpart = (key, from, to) => {
  const parts = key.split('.');
  parts[parts.indexOf(from)] = to;
  return parts.join('.');
};

// `changes`: [{ key, old, value }], beide Sprachen in einem Commit möglich. `old` verhindert, dass ein neuerer Stand überschrieben wird.
export async function writeFields(repo, kind, id, changes) {
  const source = await open(repo, kind, id);
  const current = new Map(['de', 'en'].flatMap((l) => source.roots(l)).flatMap(leaves).map((f) => [f.key, f.value]));
  for (const { key, old, value } of changes) {
    if (!current.has(key)) throw fail(400, 'Unbekanntes Feld');
    if (current.get(key) !== old) throw fail(409, 'Der Text wurde inzwischen geändert, bitte neu öffnen');
    const clean = typeof value === 'string' ? value.replace(/\r\n/g, '\n').trim() : '';
    if (!clean) throw fail(400, 'Ein Feld darf nicht leer sein');
    if (slots(clean) !== slots(old)) throw fail(400, 'Die Zeilen mit :: müssen erhalten bleiben');
    source.set(key.split('.'), clean);
  }
  await writeFile(`${repo}/${source.file}`, source.text());
  return source.file;
}
