export function newsletterEventMatches(event, {search = '', type = '', year = '', month = ''}) {
  if (type && event.event_type !== type) return false;
  const normalize = text => text.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replaceAll('ß','ss');
  const haystack = normalize([event.title,event.location].join(' '));
  if (!normalize(search).trim().split(/\s+/).every(term => haystack.includes(term))) return false;
  // Include multi-day events in each month they overlap, even across New Year.
  const from = event.date.slice(0,7), to = (event.end_date || event.date).slice(0,7);
  const firstYear = year || from.slice(0,4);
  if (!month) return !year || from <= year+'-12' && to >= year+'-01';
  const start = firstYear + '-' + month;
  if (start >= from) return start <= to;
  return !year && (Number(firstYear)+1)+'-'+month <= to;
}

export function newsletterEventFields(settings, hidden) {
  return `<section class="ed-event-settings" aria-labelledby="edEventSettingsTitle">
    <div class="ed-event-heading"><h4 id="edEventSettingsTitle">Termine im Blick</h4>
      <button type="button" class="ghost" id="edPickDates" aria-haspopup="dialog">Termine auswählen</button>
    </div>
    ${hidden ? '<p class="ed-event-notice">Der Terminblock ist ausgeblendet. Unter „Layout & Reihenfolge“ kannst du ihn wieder einblenden.</p>' : ''}
    <label class="ed-cover-check"><input type="checkbox" name="eventForecastEnabled" ${settings.eventForecastEnabled?'checked':''}>Automatischer Terminausblick ab Erscheinungsdatum</label>
    <div class="ed-cover-fields" id="edForecastFields">
      <div class="ed-cover-field"><label for="edNewsletterEventForecast">Ausblick in Wochen</label><input id="edNewsletterEventForecast" name="eventForecastWeeks" type="number" min="1" required value="${settings.eventForecastWeeks}"></div>
      <div class="ed-cover-field"><label for="edNewsletterEventLimit">Anzahl automatisch angezeigter Termine</label>
        <div class="ed-event-count"><input id="edNewsletterEventLimit" name="eventLimit" type="number" min="1" placeholder="Alle" value="${settings.eventLimit ?? ''}"><button type="button" class="ghost" data-all-dates>Alle</button></div>
        <small>Leer lassen für alle Termine im Zeitraum.</small></div>
    </div>
    <p class="small" id="edEventMode"></p>
    <div id="edPickedDates"></div>
  </section>`;
}

export function wireNewsletterEvents(form, {settings,call,esc,dateLabel}) {
  const get = selector => form.querySelector(selector);
  const button = get('#edPickDates'), chosen = get('#edPickedDates');
  const enabled = form.elements.eventForecastEnabled;
  const dialog = document.createElement('dialog');
  dialog.className = 'ed-date-dialog';
  dialog.setAttribute('aria-labelledby','edPickDatesTitle');
  form.after(dialog);
  const find = selector => dialog.querySelector(selector);
  const options = entries => entries.map(([id,label])=>`<option value="${esc(id)}">${esc(label)}</option>`).join('');
  const months = Array.from({length:12},(_,i)=>[String(i+1).padStart(2,'0'),new Date(2026,i,1).toLocaleString('de-DE',{month:'long'})]);
  dialog.innerHTML = `<div class="dialog-header"><div><span class="editorial-eyebrow">Vereinskalender</span><h2 id="edPickDatesTitle">Termine auswählen</h2></div>
    <button class="ghost" type="button" data-cancel aria-label="Schließen">✕</button></div>
    <p class="small">Wähle einen oder mehrere veröffentlichte Termine. Die Auswahl bleibt beim Filtern erhalten.</p>
    <form class="ed-date-filters" role="search">
      <label>Suche<input type="search" name="search" placeholder="Titel oder Ort" autofocus></label>
      <label>Typ<select name="type"><option value="">Alle Typen</option>${options(Object.entries(CLUB_EVENT_TYPES))}</select></label>
      <label>Monat<select name="month"><option value="">Alle Monate</option>${options(months)}</select></label>
      <label>Jahr<select name="year"><option value="">Alle Jahre</option></select></label>
    </form>
    <div class="ed-date-meta"><span class="small" role="status" data-info></span><button type="button" class="ghost" data-reset>Filter zurücksetzen</button></div>
    <div class="ed-date-results" aria-label="Vereinstermine"></div>
    <div class="ed-date-actions"><span data-count aria-live="polite"></span><button type="button" class="ghost" data-cancel>Abbrechen</button><button type="button" data-apply>Auswahl übernehmen</button></div>`;
  const filters = find('form'), results = find('.ed-date-results');
  let events = [], selected = new Set(settings.selectedEventIds), draft, pending, loaded = false;
  const label = event => [dateLabel(event.date)+(event.end_date && event.end_date !== event.date ? ' – '+dateLabel(event.end_date) : ''),
    event.time && event.time+' Uhr',event.location].filter(Boolean).join(' · ');
  function mode() {
    get('#edForecastFields').hidden = !enabled.checked;
    for (const input of get('#edForecastFields').querySelectorAll('input')) input.disabled = !enabled.checked;
    get('#edEventMode').textContent = enabled.checked
      ? 'Deine Auswahl erscheint zusätzlich, auch außerhalb des Ausblicks. Doppelte Termine erscheinen nur einmal.'
      : 'Nur ausgewählte Termine und eigene Veranstaltungsbeiträge erscheinen im Newsletter.';
  }
  function showSelected() {
    const byId = new Map(events.map(event=>[event.source_id,event]));
    chosen.innerHTML = [...selected].map(id=>{
      const event = byId.get(id);
      const title = event?.title || (loaded ? 'Termin nicht mehr veröffentlicht' : 'Ausgewählter Termin');
      return `<div class="ed-picked-date"><div><strong>${esc(title)}</strong>${event ? '<small>'+esc(label(event))+'</small>' : ''}</div>
        <button type="button" class="ghost" data-remove="${esc(id)}" aria-label="${esc(title)} entfernen">Entfernen</button></div>`;
    }).join('');
  }
  function update() {
    form.selectedEventIds = [...selected];
    showSelected();
    form.dispatchEvent(new Event('input',{bubbles:true}));
  }
  function count() { find('[data-count]').textContent = draft.size + ' ausgewählt'; }
  function render() {
    if (!loaded || !draft || pending) return;
    const values = Object.fromEntries(new FormData(filters));
    const matches = events.filter(event=>newsletterEventMatches(event,values));
    find('[data-info]').textContent = matches.length + ' von ' + events.length + ' Terminen';
    const available = new Set(events.map(event=>event.source_id));
    const missing = [...selected].filter(id=>!available.has(id)).map(id=>`<label class="ed-date-option">
      <input type="checkbox" value="${esc(id)}" ${draft.has(id)?'checked':''}>
      <span>Termin nicht mehr veröffentlicht<small>Häkchen entfernen, um die Auswahl zu aktualisieren.</small></span></label>`).join('');
    results.innerHTML = missing + matches.map(event=>`<label class="ed-date-option"><input type="checkbox" value="${esc(event.source_id)}" ${draft.has(event.source_id)?'checked':''}>
      <span><strong>${esc(event.title)}</strong><small>${esc(label(event))}</small></span><span class="ed-date-type">${esc(CLUB_EVENT_TYPES[event.event_type] || 'Vereinstermin')}</span></label>`).join('')
      || `<p class="small">${events.length?'Keine passenden Termine gefunden.':'Im Vereinskalender sind keine Termine veröffentlicht.'}</p>`;
    results.scrollTop = 0;
    count();
  }
  async function load() {
    if (pending) return pending;
    pending = call('events',{calendarOnly:true}).then(data=>{
      events = data.events.slice().sort((a,b)=>a.date.localeCompare(b.date) || (a.time||'').localeCompare(b.time||''));
      loaded = true;
      showSelected();
    }).finally(()=>{pending=null;});
    return pending;
  }
  button.onclick = async () => {
    filters.reset();
    draft = new Set(selected);
    count();
    find('[data-apply]').disabled = true;
    find('[data-info]').textContent = 'Termine werden geladen …';
    results.replaceChildren();
    dialog.showModal();
    try {
      await load();
      if (!dialog.open) return;
      const years = new Set();
      for (const event of events) {
        const last = Number((event.end_date || event.date).slice(0,4));
        for (let year=Number(event.date.slice(0,4));year<=last;year++) years.add(String(year));
      }
      filters.elements.year.innerHTML = '<option value="">Alle Jahre</option>'+options([...years].sort().map(year=>[year,year]));
      find('[data-apply]').disabled = false;
      render();
    } catch { find('[data-info]').textContent = 'Termine konnten nicht geladen werden. Bitte erneut öffnen.'; }
  };
  filters.oninput = render;
  filters.onsubmit = event => event.preventDefault();
  find('[data-reset]').onclick = () => { filters.reset(); render(); };
  results.onchange = event => {
    const input = event.target;
    if (input.checked) draft.add(input.value); else draft.delete(input.value);
    count();
  };
  for (const close of dialog.querySelectorAll('[data-cancel]')) close.onclick = () => dialog.close();
  find('[data-apply]').onclick = () => {
    selected = draft;
    dialog.close();
    update();
    get('#edNewsletterSettingsMessage').textContent = 'Auswahl übernommen. Bitte die Redaktionseinstellungen speichern.';
  };
  chosen.onclick = event => {
    const remove = event.target.closest('[data-remove]');
    if (remove) { selected.delete(remove.dataset.remove); update(); }
  };
  get('[data-all-dates]').onclick = () => { form.elements.eventLimit.value = ''; update(); };
  enabled.addEventListener('change',mode);
  mode();
  form.selectedEventIds = [...selected];
  if (selected.size) {
    showSelected();
    load().catch(()=>{get('#edNewsletterSettingsMessage').textContent='Gespeicherte Termine konnten nicht geladen werden. Bitte die Auswahl erneut öffnen.';});
  }
}
