// Admin-Modus: Bilder und Soundtests hochladen, Texte bearbeiten. Einschalten: eine Seite mit #admin öffnen und die Adresse
// des Upload-Dienstes eingeben. Ausschalten: leere Eingabe. Ohne Eintrag wird nirgends angefragt.
const KEY = 'tk-admin';

async function init() {
  if (location.hash === '#admin') {
    const input = prompt('Adresse des Upload-Dienstes (leer = ausschalten)', localStorage.getItem(KEY) ?? 'https://');
    if (input !== null) {
      if (input.startsWith('https://') && input.length > 8) localStorage.setItem(KEY, input.replace(/\/+$/, ''));
      else localStorage.removeItem(KEY);
    }
    history.replaceState(null, '', location.pathname);
  }
  const server = localStorage.getItem(KEY);
  const slots = document.querySelectorAll<HTMLElement>('[data-slot]');
  const page = document.querySelector<HTMLElement>('main[data-edit]')?.dataset.edit;
  if (!server || (!slots.length && !page)) return;
  if (!(await fetch(`${server}/status`).then((r) => r.ok, () => false))) return;

  if (page) editor(server, page, document.documentElement.lang);

  slots.forEach((slot) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'slot-upload';
    const audio = slot.dataset.kind === 'audio';
    button.textContent = audio ? 'Soundtest hochladen' : 'Bild hochladen';
    const file = document.createElement('input');
    file.type = 'file';
    file.accept = audio ? 'audio/*,.m4a' : 'image/jpeg,image/png,image/webp';
    file.hidden = true;
    button.addEventListener('click', () => file.click());
    file.addEventListener('change', async () => {
      const chosen = file.files?.[0];
      if (!chosen) return;
      button.disabled = true;
      button.textContent = 'Lädt hoch …';
      try {
        const response = await fetch(`${server}/upload/${slot.dataset.kind}/${slot.dataset.slot}`, { method: 'POST', headers: { 'content-type': chosen.type }, body: chosen });
        button.textContent = response.ok ? 'Gespeichert, in ein bis zwei Minuten online' : await response.text();
      } catch {
        button.textContent = 'Dienst nicht erreichbar';
      }
      button.disabled = false;
      file.value = '';
    });
    slot.append(button, file);
  });
}

type Field = { key: string; value: string };
type Change = { key: string; old: string; value: string };

const make = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}) =>
  Object.assign(document.createElement(tag), props);

function textarea(parent: HTMLElement, text: string, value: string) {
  const label = make('label', { textContent: text });
  const area = make('textarea', { value, rows: Math.min(16, Math.ceil(value.length / 70) + value.split('\n').length) });
  label.append(area);
  parent.append(label);
  return area;
}

const name = (key: string) => key.split('.').filter((p) => p !== 'de' && p !== 'en').join(' ');

const post = (url: string, changes: Change[]) =>
  fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(changes) });

// Knopf unten rechts, der alle Texte der Seite in einem Dialog öffnet. Speichern in zwei Schritten:
// erst den Vorschlag für die andere Sprache ansehen, dann beide zusammen veröffentlichen.
function editor(server: string, page: string, lang: string) {
  const url = `${server}/text/${page}/${lang}`;
  const [own, other] = lang === 'de' ? ['Deutsch', 'Englisch'] : ['Englisch', 'Deutsch'];
  const open = make('button', { type: 'button', className: 'edit-open', textContent: 'Text bearbeiten' });
  open.addEventListener('click', async () => {
    open.disabled = true;
    const fields: Field[] | null = await fetch(url).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    open.disabled = false;
    if (!fields) return alert('Die Texte konnten nicht geladen werden');

    const dialog = make('dialog', { className: 'edit-dialog' });
    const areas = fields.map((f) => textarea(dialog, name(f.key), f.value));
    const preview = make('div');
    const status = make('p', { role: 'status' });
    const save = make('button', { type: 'button' });
    const only = make('button', { type: 'button', textContent: `Nur ${own} speichern` });
    const close = make('button', { type: 'button', textContent: 'Schließen' });
    let suggestions: (Change & { area: HTMLTextAreaElement })[] = [];

    const changes = () =>
      fields.flatMap((f, i) => (areas[i].value === f.value ? [] : [{ key: f.key, old: f.value, value: areas[i].value }]));
    const reset = () => {
      suggestions = [];
      preview.replaceChildren();
      save.textContent = `${other} vorschlagen`;
      only.hidden = true;
    };
    const busy = (on: boolean) => [save, only, ...areas].forEach((el) => (el.disabled = on));

    async function publish(list: Change[]) {
      busy(true);
      status.textContent = 'Speichert …';
      const response = await post(url, list).catch(() => null);
      status.textContent = !response ? 'Dienst nicht erreichbar'
        : response.ok ? 'Gespeichert, in ein bis zwei Minuten online' : await response.text();
      // Nach dem Speichern passt `old` nicht mehr, für weitere Änderungen neu öffnen.
      if (!response?.ok) busy(false);
    }

    save.addEventListener('click', async () => {
      const list = changes();
      if (!list.length) return void (status.textContent = 'Nichts geändert');
      if (suggestions.length) {
        const translated = suggestions.filter((s) => s.area.value !== s.old).map((s) => ({ key: s.key, old: s.old, value: s.area.value }));
        return publish([...list, ...translated]);
      }
      busy(true);
      status.textContent = 'Übersetzt …';
      const response = await post(`${server}/translate/${page}/${lang}`, list).catch(() => null);
      busy(false);
      only.hidden = false;
      if (!response?.ok) {
        status.textContent = response ? await response.text() : 'Dienst nicht erreichbar';
        return;
      }
      const result: Change[] = await response.json();
      suggestions = result.map((s) => ({ ...s, area: textarea(preview, `${other}: ${name(s.key)}`, s.value) }));
      status.textContent = `Vorschlag prüfen, dann veröffentlichen`;
      save.textContent = 'Beide veröffentlichen';
    });
    only.addEventListener('click', () => publish(changes()));
    // Wird der Text danach noch geändert, passt der Vorschlag nicht mehr.
    areas.forEach((area) => area.addEventListener('input', reset));
    close.addEventListener('click', () => dialog.close());
    dialog.addEventListener('close', () => dialog.remove());
    // Escape würde ungespeicherte Änderungen verwerfen, deshalb nur über "Schließen".
    dialog.addEventListener('cancel', (e) => e.preventDefault());
    reset();
    dialog.append(preview, status, save, only, close);
    document.body.append(dialog);
    dialog.showModal();
  });
  document.body.append(open);
}

init();
