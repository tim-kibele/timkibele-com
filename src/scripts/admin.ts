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

  if (page) editor(`${server}/text/${page}/${document.documentElement.lang}`);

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

// Knopf unten rechts, der alle Texte der Seite in einem Dialog öffnet.
function editor(url: string) {
  const make = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}) =>
    Object.assign(document.createElement(tag), props);
  const open = make('button', { type: 'button', className: 'edit-open', textContent: 'Text bearbeiten' });
  open.addEventListener('click', async () => {
    open.disabled = true;
    const fields: { key: string; value: string }[] | null = await fetch(url).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    open.disabled = false;
    if (!fields) return alert('Die Texte konnten nicht geladen werden');

    const dialog = make('dialog', { className: 'edit-dialog' });
    const areas = fields.map(({ key, value }) => {
      const label = make('label', { textContent: key.split('.').filter((p) => p !== 'de' && p !== 'en').join(' ') });
      const area = make('textarea', { value, rows: Math.min(16, Math.ceil(value.length / 70) + value.split('\n').length) });
      label.append(area);
      dialog.append(label);
      return area;
    });
    const status = make('p', { role: 'status' });
    const save = make('button', { type: 'button', textContent: 'Speichern' });
    const close = make('button', { type: 'button', textContent: 'Schließen' });
    close.addEventListener('click', () => dialog.close());
    dialog.addEventListener('close', () => dialog.remove());
    // Escape würde ungespeicherte Änderungen verwerfen, deshalb nur über "Schließen".
    dialog.addEventListener('cancel', (e) => e.preventDefault());
    save.addEventListener('click', async () => {
      const changes = fields.flatMap((f, i) => (areas[i].value === f.value ? [] : [{ key: f.key, old: f.value, value: areas[i].value }]));
      if (!changes.length) return void (status.textContent = 'Nichts geändert');
      save.disabled = true;
      status.textContent = 'Speichert …';
      try {
        const response = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(changes) });
        status.textContent = response.ok ? 'Gespeichert, in ein bis zwei Minuten online' : await response.text();
        // Nach dem Speichern passt `old` nicht mehr, für weitere Änderungen neu öffnen.
        save.disabled = response.ok;
      } catch {
        status.textContent = 'Dienst nicht erreichbar';
        save.disabled = false;
      }
    });
    dialog.append(status, save, close);
    document.body.append(dialog);
    dialog.showModal();
  });
  document.body.append(open);
}

init();
