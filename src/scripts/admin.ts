// Admin-Modus für die Bild-Platzhalter. Einschalten: eine Seite mit #admin öffnen und die Adresse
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
  if (!server || !slots.length) return;
  if (!(await fetch(`${server}/status`).then((r) => r.ok, () => false))) return;

  slots.forEach((slot) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'slot-upload';
    button.textContent = 'Bild hochladen';
    const file = document.createElement('input');
    file.type = 'file';
    file.accept = 'image/jpeg,image/png,image/webp';
    file.hidden = true;
    button.addEventListener('click', () => file.click());
    file.addEventListener('change', async () => {
      const image = file.files?.[0];
      if (!image) return;
      button.disabled = true;
      button.textContent = 'Lädt hoch …';
      try {
        const response = await fetch(`${server}/upload/${slot.dataset.slot}`, { method: 'POST', headers: { 'content-type': image.type }, body: image });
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

init();
