async function editorialUploadJpeg(file) {
  if (!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size>5*1024*1024) throw new Error('Bitte JPG, PNG oder WebP bis 5 MB je Bild auswählen.');
  const bitmap=await createImageBitmap(file);
  try {
    const scale=Math.min(1,1600/Math.max(bitmap.width,bitmap.height));
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(bitmap.width*scale));
    canvas.height=Math.max(1,Math.round(bitmap.height*scale));
    const context=canvas.getContext('2d');
    context.fillStyle='white';
    context.fillRect(0,0,canvas.width,canvas.height);
    context.drawImage(bitmap,0,0,canvas.width,canvas.height);
    return canvas.toDataURL('image/jpeg',0.86);
  } finally { bitmap.close(); }
}

export function loadEditorialPreviewFrame(frame, url, {readerReady = false, messageTarget = window, timeoutMs = readerReady ? 60000 : 30000} = {}) {
  return new Promise((resolve, reject) => {
    const finish = error => {
      clearTimeout(timeout);
      frame.removeEventListener('load', onLoad);
      frame.removeEventListener('error', onError);
      messageTarget.removeEventListener('message', onMessage);
      if (error) reject(error); else resolve();
    };
    const onLoad = () => { if (!readerReady) finish(); };
    const onError = () => finish(new Error('Die Vorschau konnte nicht geöffnet werden. Bitte erneut versuchen.'));
    const onMessage = event => {
      if (!readerReady || event.source !== frame.contentWindow || event.data?.type !== 'bsv-editorial-preview' || event.data.url !== url.split('#')[0]) return;
      if (event.data.status === 'ready') finish();
      else if (event.data.status === 'error') finish(new Error('Die Heftvorschau konnte nicht aufgebaut werden. Bitte erneut versuchen.'));
    };
    const timeout = setTimeout(() => finish(new Error('Das Laden der Vorschau dauert zu lange. Bitte erneut versuchen.')), timeoutMs);
    frame.addEventListener('load', onLoad);
    frame.addEventListener('error', onError);
    messageTarget.addEventListener('message', onMessage);
    frame.src = url;
  });
}

export function createEditorialWorkspace(
  root,
  {
    api,
    esc,
    show,
    editorialCalendarDays,
    editorialMilestones,
    editorialReleaseState,
    editorialCanDeleteArticle,
    editorialCoverDefaults,
    renderEditorialMagazine,
    renderEditorialNewsletter,
    renderNewsletterReader,
    newsletterDefaults,
    newsletterWordCount,
    newsletterWordExcerpt,
    newsletterArticles,
    newsletterArticleCategory,
    newsletterLayout,
    newsletterLayoutHidden,
    renderNewsletterHeader,
    newsletterAssets,
    editorialPersonCandidates,
    createEditorialDictation,
    onIssueChange = () => {},
  },
) {
  let issues = [],
    departments = [],
    teams = [],
    people = [],
    editingGalleries = [],
    teamPhotos = [],
    teamPhotoRequest = 0,
    selected = null,
    articles = [],
    month = new Date()
      .toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" })
      .slice(0, 7),
    filter = "stadium",
    loaded = false;
  let stadiumArchiveChoices = [];
  let editing = null,
    editingIssue = null,
    dirty = false,
    coverDirty = false,
    stadiumCalendarDirty = false,
    busy = false,
    selectionRequest = 0,
    rewriteAvailable = false;
  const expandedPlanGroups = new Set();
  const newsletterSections = new Map();
  let newsletterDirtyForm = null;
  let newsletterArchiveOpen = false;
  let newsletterEditors = [];
  let refreshRequest = 0;
  const views = {};
  const $ = (selector) => root.querySelector(selector);
  const kindLabel = (kind) =>
    kind === "stadium" ? "Stadionheft" : "Newsletter";
  const statusLabel = {
    draft: "Offen",
    review: "In Prüfung",
    ready: "Freigegeben",
    waived: "Verzicht",
  };
  const coachLabel = article => {
    const team = teams.find(team => team.id === article.team_id);
    const match = /^(herren|frauen)-([12])$/.exec(team?.slug || '');
    if (article.kind === 'board') return 'Grußwort Vorstandschaft';
    if (article.kind === 'youth') return 'Grußwort Jugendabteilung';
    if (article.kind !== 'coach' || !match) return article.title;
    const ordinal = match[2] === '1' ? 'Erste' : 'Zweite';
    return match[1] === 'herren' ? `Grußwort ${ordinal} Mannschaft (Herren)` : `Grußwort ${ordinal} Frauenmannschaft`;
  };
  const dateLabel = (date) =>
    new Date(`${date}T12:00:00`).toLocaleDateString("de-DE");
  const call = (action, data = {}) =>
    api("POST", { action: `editorial_${action}`, ...data });
  root.innerHTML = `
    <section class="panel editorial-hero">
      <div><span class="editorial-eyebrow">VEREINSREDAKTION</span><h2 id="edWorkspaceHeading">Stadionheft</h2><p id="edWorkspaceDescription">Heftausgaben planen, Beiträge bearbeiten und veröffentlichen.</p></div>
      <div class="ed-subscriber-summary" id="edNewsletterSubscribers" hidden>
        <div role="status" aria-live="polite" aria-atomic="true">
          <strong id="edSubscriberCount">–</strong>
          <div><b>Aktive Abonnenten</b><small id="edSubscriberTime">Nordstern Post</small></div>
        </div>
        <button type="button" class="ghost" id="edRefreshSubscribers" title="Abonnentenzahl aktualisieren" aria-label="Abonnentenzahl aktualisieren">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 5v6h-6M4 19v-6h6M5 8a8 8 0 0 1 14 0l1 3M4 13l1 3a8 8 0 0 0 14 0"/></svg>
        </button>
      </div>
      <button id="edNewIssue" class="primary-action">＋ Ausgabe anlegen</button>
    </section>
    <section class="panel" id="edCalendarPanel"><div class="editorial-calendar-heading"><div><h3 id="edCalendarHeading">Heftkalender</h3><div class="editorial-legend"><span class="ed-start">● Redaktionsstart</span><span class="ed-close">● Redaktionsschluss</span><span class="ed-publish">● Erscheinung</span><span>▰ Redaktionszeitraum</span></div></div></div><div class="editorial-month-nav"><button class="ghost" id="edPrev" aria-label="Vorheriger Monat">←</button><h3 id="edMonth" aria-live="polite"></h3><button class="ghost" id="edNext" aria-label="Nächster Monat">→</button><button class="ghost" id="edToday">Heute</button></div><div class="editorial-calendar-scroll"><div id="edCalendar" class="editorial-calendar"></div></div></section>
    <div class="editorial-columns"><section class="panel"><h3 id="edIssueListHeading">Stadionhefte</h3><div id="edIssues" aria-live="polite"></div></section><section class="panel" id="edDetail"><div class="empty">Lege die erste Ausgabe an oder wähle eine Ausgabe aus.</div></section></div>
    <dialog id="edCalendarDialog" aria-labelledby="edCalendarDialogHeading"><div class="dialog-header"><h2 id="edCalendarDialogHeading">Newsletter-Kalender</h2><button type="button" class="ghost" id="edCalendarClose">Schließen</button></div><p class="small">Redaktions- und Versandtermine · Uhrzeiten in Europe/Berlin</p><div id="edCalendarDialogBody"></div></dialog>
    <dialog id="edIssueDialog" aria-labelledby="edIssueHeading"><div class="dialog-header"><h2 id="edIssueHeading">Ausgabe anlegen</h2><button type="button" class="ghost" id="edIssueClose" aria-label="Schließen">✕</button></div><form id="edIssueForm" class="fields"><input type="hidden" name="kind" value="stadium"><label>Titel<input name="title" required maxlength="180" placeholder="Zum Beispiel: Nordstern · Heimspielausgabe 01"></label><label>Redaktionsstart<input name="starts_on" type="date" required></label><label>Redaktionsschluss<input name="closes_on" type="date" required></label><label>Erscheinungsdatum<input name="publishes_on" type="date" required></label><label id="edNewsletterSendTimeField" hidden>Versandzeit · Europe/Berlin<input name="newsletter_send_time" type="time" value="18:00" required disabled></label><label id="edNewsletterStadiumIssueField" class="wide" hidden>Stadionheft im Newsletter<select name="stadiumIssue" required disabled></select><small>Die aktuellste veröffentlichte Suite-Ausgabe ist vorausgewählt. Cover und Heftlink werden mit dieser Auswahl gespeichert.</small></label><p class="small" id="edIssueKindHint">Im Stadionheft werden Grußworte, Trainerbegrüßungen und Sportdaten als feste Beiträge angelegt.</p><div class="wide toolbar"><button type="submit">Ausgabe speichern</button><span id="edIssueMessage" role="status"></span></div></form></dialog>
    <dialog id="edArticleDialog" aria-labelledby="edArticleHeading"><div class="dialog-header"><div><span class="editorial-eyebrow">TEXTREDAKTION</span><h2 id="edArticleHeading">Beitrag bearbeiten</h2></div><button type="button" class="ghost" id="edArticleClose" aria-label="Editor schließen">✕</button></div><form id="edArticleForm"><div class="fields"><label class="wide">Titel<input name="title" required maxlength="180"></label><label class="wide">Untertitel (optional)<input name="subtitle" maxlength="240" placeholder="Eine kurze Zeile unter dem Titel"></label><label>Abteilung<select name="department_id"></select></label><label>Autor / Verantwortlich<input name="author" maxlength="180" placeholder="Name"></label><div><span class="small">Freigabestatus</span><p id="edApprovalStatus"></p><input type="hidden" name="status" value="draft"></div><div class="small" id="edSource"></div><fieldset class="wide ed-person-selection" id="edPersonSelection"><legend>Personen zum Beitrag auswählen</legend><p class="small">Bis zu vier Personen auswählen. Die passenden Bilder aus der Verwaltung der Ehrenamtlichen erscheinen beim Beitrag.</p><div id="edPersonCandidates"></div></fieldset><div class="wide ed-dictation" id="edDictation"><button type="button" class="ghost" id="edDictate" aria-pressed="false" aria-controls="edBody" aria-describedby="edDictationHint"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3M8 22h8"/></svg><span>Diktieren</span></button><p class="small" id="edDictationHint"></p><p class="small" id="edDictationStatus" role="status" aria-live="polite"></p></div><div class="wide ed-body-field"><label id="edBodyLabel">Beitrag</label><div class="ed-body-editor"><div id="edFormat" role="group" aria-label="Beitrag formatieren"></div><div id="edBody"></div></div><textarea name="body" maxlength="30000" hidden></textarea></div><fieldset class="wide ed-gallery-editor" id="edGalleryEditor"><legend>Bildgruppen zum Beitrag</legend><p class="small">Jeder Upload bildet eine eigene Gruppe. Wähle je Gruppe ein Titelbild für die Heftseite. Ein Klick darauf öffnet alle Bilder der Gruppe.</p><div class="ed-team-photo-picker"><label>Mannschaftsbild auswählen<select id="edTeamPhotoSelect"><option value="">Mannschaftsbilder werden geladen …</option></select></label><p id="edTeamPhotoStatus" class="small" role="status"></p><img id="edTeamPhotoPreview" alt="" hidden style="max-width:100%;max-height:220px;object-fit:contain"><button id="edAddTeamPhoto" type="button" class="ghost">Mannschaftsbild zum Beitrag hinzufügen</button></div><div id="edGalleryGroups"></div><label>Neue Bildgruppe hinzufügen (bis 20 Bilder)<input id="edGalleryFiles" type="file" accept="image/jpeg,image/png,image/webp" multiple></label><p class="small">Bis zu 6 Gruppen. JPG, PNG oder WebP, bis 5 MB je Original. Fotos werden auf höchstens 1600 Pixel verkleinert.</p></fieldset></div><p class="small" id="edRewriteHint"></p><div class="toolbar"><button type="submit" id="edSaveArticle">Speichern & überarbeiten</button><button type="submit" class="ghost" id="edRetryRewrite" data-rewrite="true">Erneut überarbeiten</button><button type="button" class="ghost" id="edHistory">Original & Verlauf</button><button type="button" class="ghost hidden" id="edDeleteArticle">Beitrag löschen</button><button type="button" class="ghost hidden" id="edWaiveArticle">Verzicht</button><button type="button" class="primary-action" id="edApproveArticle">Beitrag freigeben</button><span class="small" id="edWordCount"></span></div><p id="edArticleMessage" role="status" aria-live="polite"></p><div id="edRevisionList"></div></form></dialog>
    <dialog id="edEventDialog" aria-labelledby="edEventHeading"><div class="dialog-header"><h2 id="edEventHeading">Veranstaltung ins Heft aufnehmen</h2><button class="ghost" id="edEventClose" type="button" aria-label="Schließen">✕</button></div><form id="edEventForm" class="fields"><label class="wide">Termin auswählen<select id="edEventSource"><option value="">Eigene Veranstaltung</option></select></label><label class="wide">Titel<input name="title" maxlength="180" required></label><label>Datum<input type="date" name="date" required></label><label>Bis einschließlich (optional)<input type="date" name="end_date"></label><label>Uhrzeit<input type="time" name="time"></label><label>Kategorie<select name="category"><option value="auto">Automatisch einordnen</option><option value="club">Vereinsveranstaltung</option><option value="flea">Flohmarkt</option><option value="sport">Sportevent</option></select></label><label class="wide">Ort<input name="location" maxlength="200"></label><label class="wide">Beschreibung im Heft<textarea name="description" required maxlength="30000" rows="6"></textarea></label><p class="small wide">Der Termin erscheint als eigener Beitrag im Heft und lässt sich in der Titelblatt-Karte für das Cover auswählen. Bitte bei wiederkehrenden Stories das gewünschte Veranstaltungsdatum prüfen. Der Beitrag muss anschließend freigegeben werden.</p><div class="toolbar wide"><button type="submit">Veranstaltung aufnehmen</button><span id="edEventMessage" role="status"></span></div></form></dialog>
    <dialog id="edNewsletterSourceDialog" aria-labelledby="edNewsletterSourceHeading"><div class="dialog-header"><h2 id="edNewsletterSourceHeading">Aus dem Stadionheft übernehmen</h2><button type="button" class="ghost" id="edNewsletterSourceClose" aria-label="Schließen">✕</button></div><form id="edNewsletterSourceForm"><label>Veröffentlichtes Stadionheft<select id="edNewsletterSourceIssue"></select></label><p class="small">Wähle die Artikel für deinen Newsletter. Die Vorschau unten zeigt die gekürzten Texte. Gekürzte Texte erhalten einen Link zur vollständigen Newsletter-Ausgabe.</p><p id="edNewsletterSourceInfo" class="small"></p><button type="button" class="ghost" id="edNewsletterSourceLatest" hidden>Aktuelle Heftfassung laden</button><div id="edNewsletterSourceArticles" class="ed-newsletter-source-list"></div><p id="edNewsletterSourceCount" class="small" aria-live="polite"></p><p id="edNewsletterSourceMessage" role="status"></p><div class="toolbar"><button id="edNewsletterSourceSave" type="submit">Artikelauswahl speichern</button></div></form></dialog>
    <dialog id="edNewsletterProtocolDialog" aria-labelledby="edNewsletterProtocolHeading"><div class="dialog-header"><h2 id="edNewsletterProtocolHeading">Versandprotokoll</h2><button type="button" class="ghost" id="edNewsletterProtocolClose">Schließen</button></div><div id="edNewsletterProtocolContent" role="status"></div></dialog>
    <dialog id="edNewsletterHeaderDialog" aria-labelledby="edNewsletterHeaderPreviewHeading"><div class="dialog-header"><h2 id="edNewsletterHeaderPreviewHeading">Header-Vorschau</h2><button type="button" class="ghost" id="edNewsletterHeaderClose">Schließen</button></div><div id="edHeaderContrast" hidden>
      <label>Darstellung simulieren<select id="edHeaderScheme"><option value="auto">Wie auf diesem Gerät</option><option value="light">Hell</option><option value="dark">Dunkel</option></select></label>
      <p class="small">Die Farben können je nach Mail-App abweichen.</p>
    </div><iframe id="edNewsletterHeaderFrame" title="Angepasster E-Mail-Header" sandbox="allow-same-origin" referrerpolicy="no-referrer"></iframe></dialog>
    <dialog id="edFollowupDialog" aria-labelledby="edFollowupHeading">
      <div class="dialog-header"><h2 id="edFollowupHeading">An neue Abonnenten senden</h2><button type="button" class="ghost" id="edFollowupClose">Schließen</button></div>
      <div id="edFollowupSummary"></div>
      <p id="edFollowupMessage" role="status"></p>
      <form id="edFollowupForm" hidden>
        <label>Zur Bestätigung NACHSENDEN eingeben<input name="confirmation" autocomplete="off" spellcheck="false" pattern="NACHSENDEN" required></label>
        <button type="submit" class="primary-action">Jetzt nachsenden</button>
      </form>
    </dialog>
    <dialog id="edNewsletterSendDialog" aria-labelledby="edNewsletterSendHeading"><div class="dialog-header"><h2 id="edNewsletterSendHeading">Newsletter jetzt versenden</h2><button type="button" class="ghost" id="edNewsletterSendClose">Schließen</button></div><form id="edNewsletterSendForm"><div id="edNewsletterSendSummary"></div><p>Damit versendest du sofort an alle aktiven Abonnenten und die Redaktion. Ein geplanter Versand wird vorgezogen.</p><label>Zur Bestätigung VERSENDEN eingeben<input name="confirmation" autocomplete="off" spellcheck="false" pattern="VERSENDEN" required></label><p id="edNewsletterSendMessage" role="status" aria-live="polite"></p><button type="submit" class="primary-action">VERSENDEN</button></form></dialog>
    <dialog id="edNewsletterReleaseDialog" aria-labelledby="edNewsletterReleaseHeading"><div class="dialog-header"><h2 id="edNewsletterReleaseHeading">Newsletter freigeben</h2><button type="button" class="ghost" id="edNewsletterReleaseClose">Schließen</button></div><form id="edNewsletterReleaseForm"><div id="edNewsletterReleaseSummary"></div><p>Nach der Freigabe geht der Newsletter zum Termin an alle aktiven Abonnenten und die Redaktion. Ist der Termin bereits vorbei, hast du 15 Sekunden Zeit, den Versand abzubrechen.</p><label>Zur Bestätigung FREIGABE eingeben<input name="confirmation" autocomplete="off" spellcheck="false" pattern="FREIGABE" required></label><p id="edNewsletterReleaseMessage" role="status" aria-live="polite"></p><button type="submit" class="primary-action">Versand freigeben</button></form></dialog>
    <dialog id="edCountdownDialog" aria-labelledby="edCountdownHeading" aria-describedby="edCountdownHint">
      <span class="editorial-eyebrow">Versandtermin überschritten</span>
      <h2 id="edCountdownHeading">Newsletter wird gleich versendet</h2>
      <p id="edCountdownTitle"></p>
      <div class="ed-countdown-clock"><strong id="edCountdown" role="timer" aria-label="Verbleibende Sekunden">15</strong><span>Sekunden</span></div>
      <progress id="edCountdownProgress" max="15" value="15" aria-label="Zeit bis zum Versand"></progress>
      <p id="edCountdownHint">Bei null geht der Newsletter an alle aktiven Abonnenten und die Redaktion. Mit „Abbrechen“ bleibt die Ausgabe ohne Versandfreigabe.</p>
      <button type="button" class="primary-action" id="edCountdownCancel" autofocus>Abbrechen</button>
    </dialog>
    <dialog id="edPreviewDialog" aria-labelledby="edPreviewHeading"><div class="dialog-header"><h2 id="edPreviewHeading">Heftvorschau · Entwurf</h2><button class="ghost" id="edPreviewClose" type="button" aria-label="Vorschau schließen">✕</button></div><div class="ed-preview-stage"><iframe id="edMagazineFrame" title="Stadionheft vor Veröffentlichung ansehen" sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"></iframe><div id="edPreviewLoading" class="ed-preview-loading" role="status" aria-live="polite" aria-atomic="true" hidden><div class="ed-preview-loading-card"><span class="spinner" aria-hidden="true"></span><strong id="edPreviewProgress"></strong><p>Bitte warten. Die Vorschau wird vorbereitet.</p></div></div></div></dialog>`;

  // The email frame intentionally disallows scripts. Mount the viewer from the
  // parent; magazine frames keep their isolated, script-enabled sandbox.
  $('#edMagazineFrame').addEventListener('load',()=>{
    const frame=$('#edMagazineFrame');
    if(frame.sandbox.contains('allow-same-origin')&&frame.contentDocument?.body)
      createSuitePhotoPreview({window:frame.contentWindow,document:frame.contentDocument,styleText:SUITE_PHOTO_PREVIEW_CSS});
  });

  const articleEditor = createArticleEditor($('#edArticleForm'));
  const dictation = createEditorialDictation({
    button: $('#edDictate'), status: $('#edDictationStatus'), hint: $('#edDictationHint'), textarea: articleEditor.dictation,
    canStart: () => !busy && !editing?.automatic_sports && editing?.status !== 'waived',
    onChange: () => { dirty = true; updateApprovalButton(); wordCount(); },
    onActiveChange: active => { lock($('#edArticleForm'), active); updateApprovalButton(); },
  });
  window.addEventListener('pagehide', () => dictation.reset());
  $('#edArticleDialog').addEventListener('close', () => dictation.reset());

  function calendar() {
    $("#edMonth").textContent = new Date(
      `${month}-01T12:00:00`,
    ).toLocaleDateString("de-DE", { month: "long", year: "numeric" });
    const visible = issues.filter((issue) => (!filter || issue.kind === filter) && (!(issue.kind === 'newsletter' && issue.published_at) || ($('#edCalendarDialog').open && issue.id === selected?.id)));
    const today = new Date().toLocaleDateString("sv-SE", {
      timeZone: "Europe/Berlin",
    });
    const cells = editorialCalendarDays(month).map((date) => {
      const value = new Date(`${date}T12:00:00Z`);
      const events = visible
        .flatMap((issue) => {
          const marks = editorialMilestones(issue, date);
          if (
            !marks.length &&
            issue.starts_on <= date &&
            date <= issue.closes_on
          )
            return [
              `<button class="ed-period" data-issue="${esc(issue.id)}" title="${esc(issue.title)} · Redaktionszeitraum" aria-label="${esc(issue.title)} · Redaktionszeitraum am ${dateLabel(date)}">${esc(issue.title)}</button>`,
            ];
          return marks.map(
            ({ kind, label }) =>
              `<button class="ed-event ed-${kind}" data-issue="${esc(issue.id)}" ${issue.id===selected?.id?'data-current-issue':''} title="${kindLabel(issue.kind)} · ${esc(issue.title)}"><strong>${issue.kind==='newsletter'&&kind==='publish'?'Versand · '+esc((issue.newsletter_send_time||'18:00').slice(0,5))+' Uhr':label}</strong><span>${esc(issue.title)}</span></button>`,
          );
        })
        .join("");
      return `<div class="ed-day ${date.slice(0, 7) !== month ? "ed-outside" : ""} ${date === today ? "ed-today" : ""}"><time datetime="${date}">${value.getUTCDate()}</time>${events}</div>`;
    });
    $("#edCalendar").innerHTML =
      ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"]
        .map((day) => `<div class="ed-weekday">${day}</div>`)
        .join("") + cells.join("");
    $("#edCalendar")
      .querySelectorAll("[data-issue]")
      .forEach(
        (button) => (button.onclick = () => { if($('#edCalendarDialog').open)$('#edCalendarDialog').close(); return selectIssue(button.dataset.issue); }),
      );
  }
  function issueList() {
    const visible = issues.filter((issue) => !filter || issue.kind === filter);
    const archived = visible.filter(issue => issue.kind === 'newsletter' && issue.published_at);
    const active = visible.filter(issue => !archived.includes(issue));
    const card = issue => `<button class="ed-issue ${selected?.id === issue.id ? 'selected' : ''}" data-issue="${esc(issue.id)}"><span class="editorial-eyebrow">${kindLabel(issue.kind)}</span><strong>${esc(issue.title)}</strong><span>${dateLabel(issue.publishes_on)} · ${issue.kind==='newsletter' ? newsletterDeliveryLabel(issue) : issue.published_at ? 'Veröffentlicht' : issue.closes_on < new Date().toLocaleDateString('sv-SE', {timeZone:'Europe/Berlin'}) ? 'Redaktionsschluss erreicht' : 'In Planung'}</span></button>`;
    $("#edIssues").innerHTML = active.map(card).join('') + (archived.length ? `<details class="ed-newsletter-archive" ${newsletterArchiveOpen ? 'open' : ''}><summary>Veröffentlichte Newsletter <span>(${archived.length})</span></summary>${archived.map(issue => `<div class="ed-archive-row">${card(issue)}<button class="ghost ed-delete-newsletter" data-delete-newsletter="${esc(issue.id)}" aria-label="Newsletter ${esc(issue.title)} löschen">Löschen</button></div>`).join('')}</details>` : '') + (!visible.length ? '<p class="empty">Noch keine Ausgaben. Mit „Ausgabe anlegen“ beginnt euer Redaktionsplan.</p>' : '');
    const archive = $('#edIssues details');
    if (archive) archive.ontoggle = () => { newsletterArchiveOpen = archive.open; };
    $('#edIssues').querySelectorAll('[data-delete-newsletter]').forEach(button => {
      button.onclick = () => deleteIssue(issues.find(issue => issue.id === button.dataset.deleteNewsletter));
    });
    $("#edIssues")
      .querySelectorAll("[data-issue]")
      .forEach(
        (button) => (button.onclick = () => selectIssue(button.dataset.issue)),
      );
  }
  function articlePlan(manual, automatic) {
    const addActions = `<div class="toolbar ed-card-actions">${selected.kind==='newsletter'?'<button type="button" class="ghost" id="edNewsletterSelectArticles">+ Heft Artikel</button>':''}<button id="edAddEvent" class="secondary">+ Veranstaltung</button><button id="edAddArticle">+ Beitrag</button></div>`;
    const teamFor = article => teams.find(team => team.id === article.team_id);
    const row = (article, label = coachLabel(article)) => `<button class="ed-article" data-article="${esc(article.id)}"><span><strong>${esc(label)}</strong><small>${article.kind === 'event' ? 'Veranstaltung' : article.kind === 'free' ? 'Freier Beitrag' : 'Feste Rubrik'}${article.department_id ? ' · ' + esc(departments.find(d => d.id === article.department_id)?.label || 'Abteilung') : ''}${article.author ? ' · ' + esc(article.author) : ''}</small></span><span class="ed-status ed-status-${article.status}">${article.automatic_sports ? article.status === 'ready' ? 'Automatisch freigegeben' : 'Datenabruf erforderlich' : statusLabel[article.status]}</span></button>`;
    const group = (id, title, entries, content, { automatic = false, nested = false } = {}) => {
      const ready = entries.filter(article => article.status === 'ready').length;
      const waived = entries.filter(article => article.kind === 'coach' && article.status === 'waived').length;
      const complete = entries.length > 0 && ready + waived === entries.length;
      const status = entries.length ? `${ready}/${entries.length} ${automatic ? 'automatisch freigegeben' : 'freigegeben'}` : 'Keine Beiträge';
      return `<details class="ed-plan-group ${nested ? 'ed-sports-group' : 'ed-plan-section'}" data-plan-group="${id}" aria-labelledby="${id}" ${expandedPlanGroups.has(`${selected.id}:${id}`) ? 'open' : ''}><summary><span class="ed-plan-group-heading"><strong id="${id}">${esc(title)}</strong><span class="ed-plan-group-status"><span class="ed-status ed-status-${complete ? 'ready' : 'draft'}">${status}</span>${waived ? `<span class="ed-status ed-status-waived">${waived} Verzicht</span>` : ''}</span></span></summary>${content}</details>`;
    };
    const list = (entries, empty, label) => `<div class="ed-article-list">${entries.map(article => row(article, label ? label(article) : coachLabel(article))).join('') || `<p class="empty">${empty}</p>`}</div>`;
    if (selected.kind !== 'stadium') return newsletterArticleTable(addActions);
    const greetingRank = article => article.kind === 'board' ? 0 : article.kind === 'youth' ? 5 : article.kind === 'coach' ? ['herren-1','herren-2','frauen-1','frauen-2'].indexOf(teamFor(article)?.slug) + 1 || 99 : 99;
    const greetings = manual.filter(article => greetingRank(article) < 99).sort((a,b) => greetingRank(a) - greetingRank(b));
    const grouped = new Set(greetings.map(article => article.id));
    const sportEntries = [];
    const sports = ['herren','frauen'].map(teamGroup => {
      const entries = [...manual, ...automatic].filter(article => article.kind === 'sports' && teamFor(article)?.slug.startsWith(teamGroup + '-')).sort((a,b) => Number(teamFor(a).slug.split('-')[1]) - Number(teamFor(b).slug.split('-')[1]));
      if (!entries.length) return '';
      entries.forEach(article => grouped.add(article.id));
      sportEntries.push(...entries);
      return group(`edSport-${teamGroup}`, `Sport: Tabellen & Ergebnisse ${teamGroup === 'herren' ? 'Herren' : 'Frauen'}`, entries, list(entries, '', article => `${teamFor(article).slug.split('-')[1]}. Mannschaft`), { automatic: entries.every(article => article.automatic_sports), nested: true });
    }).join('');
    const youth = automatic.filter(article => !grouped.has(article.id)).sort((a,b) => (teamFor(a)?.sort_order ?? a.position) - (teamFor(b)?.sort_order ?? b.position));
    const remaining = manual.filter(article => !grouped.has(article.id));
    return `<div id="edManualArticles">${group('edGreetingsHeading', 'Grußworte', greetings, list(greetings, 'Noch keine Grußworte angelegt.'))}${group('edOtherHeading', 'Weitere Beiträge', remaining, list(remaining, 'Noch keine weiteren Beiträge angelegt.') + addActions)}</div>
      ${group('edSportHeading', 'Sport', sportEntries, (sports || '<p class="empty">Noch keine Sportbeiträge angelegt. Bitte Sportdaten aktualisieren.</p>') + '<p id="edSportsMessage" class="small" role="status"></p><div class="toolbar ed-card-actions"><button class="secondary" id="edSports">Sportdaten aktualisieren</button></div>', { automatic: sportEntries.every(article => article.automatic_sports) })}
      ${group('edYouthSportHeading', 'Sport kompakt (Jugend)', youth, `<p class="small">Tabellen und Ergebnisse werden beim Abruf automatisch freigegeben. Hier kannst du den gespeicherten Stand ansehen.</p>${list(youth, 'Noch keine Jugend-Sportdaten angelegt.', article => `Sport kompakt · ${(teamFor(article)?.name || article.title).replace(/^Sport(?: kompakt)?\s*[·:]\s*/i, '')}`)}`, { automatic: true })}`;
  }

  function coverCard() {
    const settings = editorialCoverDefaults(selected, articles);
    const field = (name, flag, label, max) => `<div class="ed-cover-field"><label class="ed-cover-check"><input type="checkbox" name="${flag}" ${settings[flag] ? 'checked' : ''}> ${label}</label><input name="${name}" aria-label="${label}" maxlength="${max}" value="${esc(settings[name])}" ${settings[flag] ? '' : 'disabled'}></div>`;
    const selectedArticles = new Map(settings.articles.map(item => [item.id,item.alias]));
    const choices = entries => entries.map(article => `<div class="ed-cover-choice"><label class="ed-cover-check"><input type="checkbox" data-cover-article="${esc(article.id)}" ${selectedArticles.has(article.id) ? 'checked' : ''}><span>${esc(coachLabel(article))}${article.status === 'waived' ? '<small>Verzicht · erscheint nicht im Heft</small>' : !article.body.trim() || article.kind === 'coach' && article.status !== 'ready' ? '<small>Erscheint erst mit einem verfügbaren Beitrag im Heft</small>' : ''}</span></label><input data-cover-alias="${esc(article.id)}" aria-label="Cover-Alias für ${esc(coachLabel(article))}" placeholder="Alias (optional)" maxlength="100" value="${esc(selectedArticles.get(article.id) || '')}" ${selectedArticles.has(article.id) ? '' : 'disabled'}></div>`).join('') || '<p class="small">Noch keine Beiträge vorhanden.</p>';
    const greetings = articles.filter(article => ['board','youth','coach'].includes(article.kind));
    const other = articles.filter(article => ['free','event'].includes(article.kind));
    const activeTeams = teams.filter(team => team.active !== false && /^(herren|frauen)-[1-9][0-9]*$/.test(team.slug || ''));
    return `<details class="ed-context-card ed-plan-group" id="edCoverCard" data-plan-group="edCoverHeading" aria-labelledby="edCoverHeading" ${expandedPlanGroups.has(`${selected.id}:edCoverHeading`) ? 'open' : ''}><summary><strong id="edCoverHeading">Titelblatt</strong></summary><p class="small">Wähle die Angaben und Verweise für das Cover. Beiträge und Spiele führen beim Anklicken direkt zur passenden Heftseite.</p>
      <form id="edCoverSettingsForm"><div class="ed-cover-fields">${field('namePart1','showNamePart1','Großer Name · Teil 1',40)}${field('namePart2','showNamePart2','Großer Name · Teil 2',40)}${field('number','showNumber','Heft-/Ausgabenummer',20)}${field('headline','showHeadline','Überschrift auf dem Cover',180)}<div class="ed-cover-field"><label class="ed-cover-check"><input type="checkbox" name="showDate" ${settings.showDate ? 'checked' : ''}> Erscheinungsdatum</label><span>${dateLabel(selected.publishes_on)}</span><small>Änderbar unter „Planung & Termine“.</small></div></div>
      <details class="ed-cover-selection" data-plan-group="edCoverArticles" ${expandedPlanGroups.has(`${selected.id}:edCoverArticles`) ? 'open' : ''}><summary>Beiträge auf dem Titelblatt</summary>${choices(other)}</details>
      <details class="ed-cover-selection" data-plan-group="edCoverGreetings" ${expandedPlanGroups.has(`${selected.id}:edCoverGreetings`) ? 'open' : ''}><summary>Grußworte auf dem Titelblatt</summary>${choices(greetings)}</details>
      <details class="ed-cover-selection" data-plan-group="edCoverTeams" ${expandedPlanGroups.has(`${selected.id}:edCoverTeams`) ? 'open' : ''}><summary>Spiele der aktiven Mannschaften</summary><p class="small">Je Mannschaft wird das nächste Spiel aus dem gespeicherten Sportdatenstand angekündigt.</p>${activeTeams.map(team => `<label class="ed-cover-check"><input type="checkbox" data-cover-team="${esc(team.slug)}" ${settings.teamSlugs === null || settings.teamSlugs.includes(team.slug) ? 'checked' : ''}>${esc(team.name)}</label>`).join('')}</details>
      <p class="small">„Als Standard speichern“ speichert diese Angaben auch für neue Stadionhefte: Texte, Schalter, Grußwort-Auswahl mit Alias und Mannschaften. Datum, Titelbild, freie Beiträge und Veranstaltungen gehören zur jeweiligen Ausgabe.</p><p id="edCoverSettingsMessage" class="small" role="status"></p><div class="toolbar ed-card-actions"><button type="submit">Titelblatt speichern</button><button type="submit" class="secondary" id="edSaveCoverDefaults">Als Standard speichern</button></div></form>
      <details class="ed-cover-settings" data-plan-group="edCoverImage" ${expandedPlanGroups.has(`${selected.id}:edCoverImage`) ? 'open' : ''}><summary>Titelbild & Bildnachweis</summary><form id="edCoverForm" class="fields">${selected.cover_url ? `<img class="ed-cover-thumb" src="${esc(selected.cover_url)}" alt="${esc(selected.cover_alt || 'Aktuelles Titelbild')}">` : ''}<label class="wide">Titelbild (JPG, PNG, WebP · bis 5 MB)<input id="edCoverFile" type="file" accept="image/jpeg,image/png,image/webp" ${selected.cover_path || selected.cover_url ? '' : 'required'}></label><label>Bildbeschreibung<input name="alt" maxlength="300" value="${esc(selected.cover_alt || selected.title)}" required></label><label>Bildnachweis<input name="credit" maxlength="300" value="${esc(selected.cover_credit || '')}" placeholder="Foto: …"></label><p class="wide small" id="edCoverMessage" role="status"></p><div class="wide toolbar ed-card-actions"><button type="submit" id="edSaveCoverImage">${selected.cover_path || selected.cover_url ? 'Bildangaben speichern' : 'Titelbild speichern'}</button></div></form></details></details>`;
  }
  function canLeaveCover() {
    if (stadiumCalendarDirty) {
      $('#edStadiumRedactionCard').open = true;
      $('#edStadiumCalendarMessage').textContent = 'Bitte zuerst die Kalendereinstellungen speichern oder verwerfen.';
      $('#edStadiumCalendarForm button[type=submit]').focus();
      return false;
    }
    if (!coverDirty) return true;
    if (selected?.kind === 'newsletter') {
      const header=newsletterDirtyForm==='edNewsletterHeaderForm';
      const card=header?'edNewsletterHeaderCard':'edNewsletterRedactionCard';
      $('#'+card).open=true;
      $('#'+(header?'edNewsletterHeaderMessage':'edNewsletterSettingsMessage')).textContent='Bitte zuerst die Änderungen speichern oder verwerfen.';
      $('#'+(header?'edNewsletterHeaderForm':'edNewsletterSettingsForm')+' button[type=submit]').focus();
      return false;
    }
    $('#edCoverCard').open = true;
    $('#edCoverSettingsMessage').textContent = 'Bitte zuerst die Änderungen am Titelblatt speichern.';
    $('#edCoverSettingsForm button[type=submit]').focus();
    return false;
  }
  function wireCoverSettings() {
    const form = $('#edCoverSettingsForm');
    if (!form) return;
    const syncFields = () => {
      for (const [name,flag] of [['number','showNumber'],['headline','showHeadline'],['namePart1','showNamePart1'],['namePart2','showNamePart2']]) form.elements[name].disabled = !form.elements[flag].checked;
      for (const checkbox of form.querySelectorAll('[data-cover-article]')) form.querySelector(`[data-cover-alias="${CSS.escape(checkbox.dataset.coverArticle)}"]`).disabled = !checkbox.checked;
    };
    form.oninput = () => { coverDirty = true; syncFields(); $('#edCoverSettingsMessage').textContent = 'Ungespeicherte Änderungen am Titelblatt.'; };
    form.onsubmit = async event => {
      event.preventDefault();
      if (busy) return;
      const saveDefaults = event.submitter?.id === 'edSaveCoverDefaults';
      const settings = {};
      for (const name of ['number','headline','namePart1','namePart2']) settings[name] = form.elements[name].value;
      for (const name of ['showNumber','showHeadline','showNamePart1','showNamePart2','showDate']) settings[name] = form.elements[name].checked;
      settings.articles = [...form.querySelectorAll('[data-cover-article]:checked')].map(checkbox => ({id:checkbox.dataset.coverArticle,alias:form.querySelector(`[data-cover-alias="${CSS.escape(checkbox.dataset.coverArticle)}"]`).value}));
      settings.teamSlugs = [...form.querySelectorAll('[data-cover-team]:checked')].map(checkbox => checkbox.dataset.coverTeam);
      lock(form,true);
      try {
        await call(saveDefaults ? 'save_cover_defaults' : 'save_cover_settings',{issueId:selected.id,version:selected.version,settings});
        coverDirty = false;
        await refresh();
        $('#edCoverSettingsMessage').textContent = saveDefaults ? 'Titelblatt und Standard für neue Stadionhefte gespeichert.' : 'Titelblatt gespeichert. Bitte die aktualisierte Heftvorschau prüfen.';
      } catch (error) { $('#edCoverSettingsMessage').textContent = error.message; }
      finally { lock(form,false); syncFields(); }
    };
  }

  function detail() {
    if (!selected) return;
    const release = editorialReleaseState(selected, articles);
    const manual = articles.filter(article => !article.automatic_sports);
    const automatic = articles.filter(article => article.automatic_sports);
    const visibleManual = selected.kind === 'stadium' ? stadiumVisibleArticles(selected,manual) : manual;
    const imported = selected.kind === 'newsletter' ? (selected.newsletter_selection?.articles?.length || 0) : 0;
    const ready = visibleManual.filter(
      (article) => article.status === "ready",
    ).length;
    const waived = visibleManual.filter(article => article.kind === "coach" && article.status === "waived").length;
    const progress = `<div class="ed-progress"><progress max="${Math.max(1, visibleManual.length + imported)}" value="${ready + waived + imported}" aria-label="Erledigte Beiträge"></progress><span>${ready + waived} von ${visibleManual.length} redaktionellen Beiträgen erledigt · ${ready} freigegeben${waived ? ` · ${waived} Verzicht` : ''}${imported ? ` · ${imported} Artikel aus dem Stadionheft` : ''}</span></div>`;
    $("#edDetail").innerHTML =
      `<div class="list-heading"><div><span class="editorial-eyebrow">${kindLabel(selected.kind)}</span><h3>${esc(selected.title)}</h3></div><button type="button" class="ghost ed-delete-newsletter" id="edDeleteIssue">${kindLabel(selected.kind)} löschen</button></div>
      ${selected.kind === 'newsletter' ? newsletterPublicationCard(release, progress) + newsletterCard(manual, automatic) + newsletterBannersCard(selected,newsletterSectionOpen('banners'),esc) + newsletterLayoutCard()
        : stadiumPublicationCard(release, progress) + coverCard() + stadiumRedactionCard(manual, automatic) + stadiumLayoutCard()}`;
    $('#edDeleteIssue').onclick = () => deleteIssue(selected);
    $('#edOpenCalendar').onclick = openPlanCalendar;
    wireCoverSettings();
    wireNewsletterActions();
    if (selected.kind === 'newsletter') {
      wireNewsletterLayout();
      wireNewsletterSections();
      wireNewsletterBanners($('#edNewsletterBanners'),{issue:selected,esc,colors:defaultTeamColors,theme:defaultBrandTheme,
        save:async banners=>{
          if (busy || !canLeaveCover()) throw new Error('Bitte die aktuelle Bearbeitung zuerst abschließen.');
          busy=true;
          try {
            await call('save_newsletter_banners',{issueId:selected.id,version:selected.version,banners});
            await refresh();
            show('Banner gespeichert. Die Position legst du unter „Layout & Reihenfolge“ fest.');
          } finally {busy=false;}
        }});
    }
    else { wireStadiumLayout(); wireStadiumSettings(); }
    $("#edDetail").querySelectorAll('[data-plan-group]').forEach(group => {
      const key = `${selected.id}:${group.dataset.planGroup}`;
      group.ontoggle = () => group.open ? expandedPlanGroups.add(key) : expandedPlanGroups.delete(key);
    });
    wirePublicationActions();
    $("#edEditIssue").onclick = () => openIssue(selected);
    $("#edAddArticle").onclick = () => openArticle(null);
    $("#edDetail")
      .querySelectorAll("[data-article]")
      .forEach(
        (button) =>
          (button.onclick = () =>
            openArticle(articles.find((a) => a.id === button.dataset.article))),
      );
    if ($("#edSports")) $("#edSports").onclick = refreshSports;
    if ($("#edExport")) $("#edExport").onclick = () => {
      const content = [
        selected.title,
        `${kindLabel(selected.kind)} · ${dateLabel(selected.publishes_on)}`,
        ...stadiumLayoutEntries(selected,articles,teams).filter(entry => entry.type === 'article' && !entry.hidden).map(entry => articles.find(article => article.id === entry.articleId)).map(
          (a) =>
            `\n${a.title}\n${a.subtitle ? a.subtitle + '\n' : ''}${a.author ? a.author + "\n" : ""}[${statusLabel[a.status]}]\n\n${a.body_format?.length ? editorialBlocks(a.body,a.body_format).map(editorialListText).join("\n") : a.body}`,
        ),
      ].join("\n");
      const url = URL.createObjectURL(
        new Blob([content], { type: "text/plain;charset=utf-8" }),
      );
      const link = document.createElement("a");
      link.href = url;
      link.download = `${selected.kind}-${selected.publishes_on}.txt`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
  }
  function stadiumPublicationCard(release, progress) {
    const status = release.currentPublication ? 'Veröffentlicht' : selected.published_at ? 'Neue Fassung in Bearbeitung' : release.ready ? 'Bereit für Veröffentlichung' : 'In Bearbeitung';
    const pending = [release.pending ? `${release.pending} sichtbare Beiträge warten auf Freigabe.` : '',release.automaticPending ? `${release.automaticPending} Sportübersichten benötigen einen Datenabruf.` : '',release.missingCover ? 'Ein Titelbild fehlt noch.' : '',!release.reviewed ? 'Bitte vor Veröffentlichung die aktuelle Vorschau prüfen.' : ''].filter(Boolean).join(' ');
    const advertising = stadiumBlockHidden(selected,'sponsors') ? 'Sponsorenanzeigen sind ausgeblendet.' : selected.advertising ? `${selected.advertising.ads.length} Sponsorenanzeigen übernommen.` : 'Sponsorenanzeigen werden beim Öffnen der Vorschau übernommen.';
    return `<section class="ed-context-card" id="edPublicationCard"><h4>Vorschau & Veröffentlichung</h4>${progress}
      <div class="ed-release" role="status"><strong>${status}</strong>${pending ? `<p>${esc(pending)}</p>` : ''}</div>
      <div class="ed-timeline ed-timeline-calendar"><span><small>Redaktionsstart</small>${dateLabel(selected.starts_on)}</span><span><small>Redaktionsschluss</small>${dateLabel(selected.closes_on)}</span><span class="ed-send-date"><small>Erscheinung</small>${dateLabel(selected.publishes_on)}</span>
      <button type="button" class="ghost ed-calendar-trigger" id="edOpenCalendar" aria-label="Heftkalender öffnen" title="Heftkalender öffnen"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18m-13 5h3m2 0h3m-8 3h3"/></svg></button></div>
      <p class="small" id="edAdvertisingStatus">${advertising}</p>
      ${selected.published_at ? `<p><a target="_blank" rel="noopener" href="/stadionheft/${encodeURIComponent(selected.id)}">Veröffentlichte Ausgabe öffnen</a></p>` : ''}
      <div class="toolbar ed-publication-actions ed-card-actions"><button type="button" class="ghost" id="edEditIssue">Planung bearbeiten</button><button type="button" class="ghost" id="edExport">Texte exportieren</button><button type="button" id="edPreviewIssue" class="secondary">Heft vorab ansehen</button><button type="button" id="edPublishIssue" class="primary-action" ${release.canPublish ? '' : 'disabled'}>${selected.published_at ? 'Neue Fassung veröffentlichen' : 'Heft veröffentlichen'}</button></div></section>`;
  }
  function stadiumRedactionCard(manual, automatic) {
    const settings = stadiumLayoutSettings(selected);
    return `<details class="ed-context-card ed-newsletter-section" id="edStadiumRedactionCard" data-plan-group="edStadiumRedactionCard" ${expandedPlanGroups.has(`${selected.id}:edStadiumRedactionCard`) ? 'open' : ''}>
      <summary><strong>Redaktion</strong><span>Beiträge, Sport & Vereinstermine</span></summary><div class="ed-accordion-content">
      <form class="fields" id="edStadiumCalendarForm"><label>Terminausblick in Wochen<input name="eventForecastWeeks" type="number" min="1" max="12" required value="${settings.eventForecastWeeks}"></label><label>Höchstzahl der Termine<input name="eventLimit" type="number" min="1" max="10" required value="${settings.eventLimit}"></label>
      <p class="small wide">Die Heftvorschau übernimmt veröffentlichte Vereinstermine ab dem Erscheinungsdatum und ergänzt freigegebene Veranstaltungsbeiträge.</p>
      <div class="toolbar ed-card-actions wide"><button type="submit">Kalendereinstellungen speichern</button><button type="button" class="ghost" id="edStadiumCalendarDiscard" disabled>Verwerfen</button><span class="small" id="edStadiumCalendarMessage" role="status"></span></div></form>
      ${articlePlan(manual, automatic)}</div></details>`;
  }
  function openPlanCalendar() {
    if (busy || !canLeaveCover()) return;
    month = selected.publishes_on.slice(0,7);
    $('#edCalendarDialog').showModal();
    calendar();
  }
  function newsletterTargets() {
    const delivery=selected.newsletter_delivery;
    return delivery && delivery.status!=='cancelled' ? newsletterRecipientList(delivery) : newsletterEditors;
  }
  function newsletterRecipientsHtml() {
    const recipients=newsletterTargets();
    return `<div class="ed-recipients"><strong>Alle aktiven Abonnenten und die Redaktion</strong><p class="small">Redaktion (${recipients.length}) · Jede Adresse erhält die Ausgabe einmal.</p><ul>${recipients.map(address=>`<li>${esc(address)}</li>`).join('')}</ul></div>`;
  }
  function newsletterLogRecipients(event) {
    if(event.audience==='subscribers'){
      const count=event.subscriber_count==null?'Alle aktiven Abonnenten':Number(event.subscriber_count)+' aktive Abonnenten';
      return esc(count)+' und Redaktion<br>'+newsletterRecipientList(event).map(address=>esc(address)).join(' · ')+(event.provider_id?`<br>Resend-ID: ${esc(event.provider_id.split(',')[0])}`:'');
    }
    const ids=event.provider_id?.split(',') || [];
    return newsletterRecipientList(event).map((address,index)=>esc(address)+(ids[index]?`<br>Resend-ID: ${esc(ids[index])}`:'')).join('<br>');
  }
  function canFollowUp(delivery) {
    return delivery?.status==='sent' && delivery.audience==='subscribers';
  }
  function newsletterPublicationCard(release, progress) {
    const delivery=selected.newsletter_delivery;
    const approved=delivery&&['scheduled','processing','retry','sent','needs_review'].includes(delivery.status);
    const pending=[release.pending ? release.pending+' Beiträge warten auf Freigabe.' : '', release.automaticPending ? release.automaticPending+' Sportübersichten benötigen einen Datenabruf.' : '', !release.reviewed ? 'Bitte die aktuelle E-Mail-Vorschau prüfen.' : ''].filter(Boolean).join(' ');
    return `<section class="ed-context-card" id="edPublicationCard"><h4>Vorschau & Versandfreigabe</h4>${progress}<div class="ed-release" role="status"><strong>${esc(newsletterDeliveryLabel(selected))}</strong>${pending ? `<p>${esc(pending)}</p>` : !approved && release.ready ? '<p>Alle Beiträge sind bereit zur Versandfreigabe.</p>' : ''}${newsletterRecipientsHtml()}${delivery?.last_error?`<p>${esc(delivery.last_error)}</p>`:''}${delivery?.sent_at?`<p>Übergabe an Resend: ${new Date(delivery.sent_at).toLocaleString('de-DE',{timeZone:'Europe/Berlin'})}</p>`:''}</div><div class="ed-timeline ed-timeline-calendar"><span><small>Redaktionsstart</small>${dateLabel(selected.starts_on)}</span><span><small>Redaktionsschluss</small>${dateLabel(selected.closes_on)}</span><span class="ed-send-date"><small>Versandtermin</small>${dateLabel(selected.publishes_on)} · ${esc((selected.newsletter_send_time||'18:00').slice(0,5))} Uhr (Europe/Berlin)</span><button type="button" class="ghost ed-calendar-trigger" id="edOpenCalendar" aria-label="Newsletter-Kalender öffnen" title="Kalender öffnen" aria-haspopup="dialog" aria-controls="edCalendarDialog"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 11h18M8 15h2M14 15h2M8 18h2"/></svg></button></div><div class="toolbar ed-newsletter-actions ed-card-actions"><button class="ghost" id="edEditIssue">Planung bearbeiten</button><button id="edPreviewIssue" class="secondary">E-Mail vorab ansehen</button><button class="ghost" id="edRefreshNewsletterLog">Versandprotokoll</button>${delivery?.status==='scheduled'?'<button class="ghost" id="edCancelNewsletter">Freigabe zurücknehmen</button>':''}<div class="ed-newsletter-send-actions">${canFollowUp(delivery)?'<button class="primary-action" id="edFollowup" aria-haspopup="dialog">An neue Abonnenten senden</button>':`<button class="primary-action" id="edReleaseNewsletter" ${release.ready&&release.reviewed&&!approved?'':'disabled'}>Zum Versand freigeben</button><button class="primary-action" id="edSendNewsletterNow" ${release.ready&&release.reviewed&&(!approved||delivery?.status==='scheduled')?'':'disabled'}>VERSENDEN</button>`}</div></div><p class="small">${canFollowUp(delivery)?'Vor dem Nachversand siehst du die Zahl der neuen Empfänger. Der Inhalt der freigegebenen E-Mail bleibt erhalten.':'Erst die ausdrückliche Versandfreigabe plant die Übergabe an Resend. Änderungen vor dem Versand erfordern eine aktuelle Vorschau und eine neue Freigabe. Bei einem vergangenen Termin startet nach der Freigabe ein Countdown von 15 Sekunden.'}</p></section>`;
  }
  function newsletterArticleTable(addActions) {
    const entries=newsletterLayout({...selected,articles},{full:true,includeHidden:true,includeStadium:false}).filter(item=>item.type==='article');
    const imported=entries.filter(article=>article.imported).length,events=entries.filter(article=>!article.imported&&article.kind==='event').length;
    const icon=(imported,event=false)=>`<svg class="ed-source-icon" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${event?'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4M16 3v4M3 11h18M8 15h2M14 15h2M8 18h2"/>':imported?'<path d="M12 5c-3-2-7-2-10-1v15c3-1 7-1 10 1 3-2 7-2 10-1V4c-3-1-7-1-10 1Z"/><path d="M12 5v15M5 8h3M5 12h3M16 8h3M16 12h3"/>':'<path d="m16 3 5 5-12 12-6 1 1-6L16 3Z"/><path d="m14 5 5 5M4 15l5 5"/>'}</svg>`;
    const rows=entries.map(article=>{
      const state=article.imported?'ready':article.status;
      const status=article.imported?'Im Heft freigegeben':article.automatic_sports&&state==='ready'?'Automatisch freigegeben':statusLabel[state]||'Offen';
      const title=article.imported?`<button type="button" class="ed-article-title" data-imported-article="${esc(article.id)}" aria-label="Untertitel bearbeiten für ${esc(article.title)}">${esc(article.title)}</button>`:`<button type="button" class="ed-article-title" data-article="${esc(article.id)}" aria-label="Beitrag bearbeiten: ${esc(article.title)}">${esc(article.title)}</button>`;
      return `<tr data-newsletter-article-row="${esc(article.layoutKey)}" data-source="${article.imported?'stadium':article.kind==='event'?'event':'own'}"><td><span class="ed-newsletter-article-source ${article.imported?'ed-source-heft':'ed-source-own'}">${icon(article.imported,!article.imported&&article.kind==='event')}<span>${article.imported?'Stadionheft':article.kind==='event'?'Veranstaltung':'Eigener Beitrag'}</span></span></td><td>${title}${article.subtitle?`<small class="ed-article-author">${esc(article.subtitle)}</small>`:''}${article.author?`<small class="ed-article-author">${esc(article.author)}</small>`:''}</td><td>${esc(newsletterArticleCategory(article))}</td><td><span class="ed-status ed-status-${esc(state||'draft')}">${esc(status)}</span></td></tr>`;
    }).join('');
    return `<section id="edManualArticles" class="ed-redaction-articles"><div class="ed-articles-heading"><h4 id="edNewsletterArticlesHeading">Artikelübersicht</h4></div><p class="small ed-articles-count">${entries.length} ${entries.length===1?'Eintrag':'Einträge'} · ${imported} aus dem Stadionheft · ${entries.length-imported-events} eigene Beiträge${events?' · '+events+(events===1?' Veranstaltung':' Veranstaltungen'):''}</p>${imported?`<p class="small">Stadionheft: <strong>${esc(selected.newsletter_selection?.title || 'Ausgewählte Ausgabe')}</strong></p>`:''}<div class="ed-newsletter-article-table-scroll" role="region" aria-label="Artikelübersicht" tabindex="0"><table id="edNewsletterArticleTable" class="ed-newsletter-article-table" aria-labelledby="edNewsletterArticlesHeading"><colgroup><col class="ed-source-col"><col><col class="ed-category-col"><col class="ed-status-col"></colgroup><thead><tr><th scope="col">Herkunft</th><th scope="col">Artikel</th><th scope="col">Kategorie</th><th scope="col">Status</th></tr></thead><tbody>${rows||'<tr><td colspan="4" class="empty">Noch keine Artikel ausgewählt. Übernimm Heftartikel oder füge einen eigenen Beitrag hinzu.</td></tr>'}</tbody></table></div>${addActions}</section>`;
  }
  function newsletterSectionOpen(section) {
    return newsletterSections.get(selected.id)===section;
  }
  function newsletterCard(manual,automatic) {
    return newsletterSettingsCard('header') + `<details class="ed-context-card ed-newsletter-section" id="edNewsletterRedactionCard" data-newsletter-section="redaction" ${newsletterSectionOpen('redaction')?'open':''}><summary><strong>Redaktion</strong><span>Termine, Textlänge & Beiträge</span></summary><div class="ed-accordion-content">${newsletterSettingsCard('redaction')}${articlePlan(manual,automatic)}<p class="small"><a href="/newsletter/abmelden?vorschau=1" target="_blank" rel="noopener">Abmeldung & Bestätigungsmail ansehen ↗</a></p></div></details>`;
  }
  function wireNewsletterSections() {
    const sections=[...$('#edDetail').querySelectorAll('[data-newsletter-section]')];
    for(const section of sections){
      section.querySelector(':scope > summary').onclick=event=>{if(!section.open&&coverDirty){event.preventDefault();canLeaveCover();}};
      section.ontoggle=()=>{
        if(section.open){newsletterSections.set(selected.id,section.dataset.newsletterSection);for(const other of sections)if(other!==section)other.open=false;}
        else if(newsletterSections.get(selected.id)===section.dataset.newsletterSection)newsletterSections.set(selected.id,null);
      };
    }
  }
  function layoutRow(entry, index, entries, description) {
    const title = esc(entry.title || 'Beitrag ohne Überschrift');
    const action = entry.hidden ? 'Einblenden' : 'Ausblenden';
    const eye = entry.hidden
      ? '<path d="M3 3l18 18M10 5.2c.7-.1 1.3-.2 2-.2 6 0 9.5 7 9.5 7s-.7 1.3-2.1 2.8M6.4 6.4A17 17 0 0 0 2.5 12s3.5 7 9.5 7c1.7 0 3.2-.5 4.5-1.3M10 10a2.8 2.8 0 0 0 4 4" />'
      : '<path d="M2.5 12S6 5 12 5s9.5 7 9.5 7-3.5 7-9.5 7-9.5-7-9.5-7Z" /><circle cx="12" cy="12" r="3" />';
    return `<li draggable="true" data-layout-key="${esc(entry.key)}" class="${entry.hidden ? 'ed-layout-hidden' : ''}">
      <button type="button" class="ghost ed-layout-handle" data-layout-handle aria-label="${title} verschieben" title="Zum Verschieben ziehen">⠿</button>
      <div class="ed-layout-copy"><strong>${title}</strong><span><span class="ed-layout-category">${esc(entry.category)}</span>${entry.hidden ? '<small class="ed-layout-hidden-label">Ausgeblendet</small>' : description ? `<small>${esc(description)}</small>` : ''}</span></div>
      <div class="ed-layout-actions">
        <button type="button" class="ghost ed-layout-visibility" data-layout-toggle aria-label="Sichtbarkeit für ${title}" aria-pressed="${!entry.hidden}" title="${action}">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${eye}</svg>
        </button>
        <div class="ed-layout-arrows"><button type="button" class="ghost" data-layout-move="up" aria-label="${title} nach oben" ${index ? '' : 'disabled'}>↑</button><button type="button" class="ghost" data-layout-move="down" aria-label="${title} nach unten" ${index < entries.length-1 ? '' : 'disabled'}>↓</button></div>
      </div>
    </li>`;
  }

  function newsletterLayoutCard() {
    const layoutArticles = articles.map(article => ({...article,
      team_slug:teams.find(team => team.id === article.team_id)?.slug,
      department_group:departments.find(department => department.id === article.department_id)?.audience_group,
    }));
    const entries = newsletterLayout({...selected,articles:layoutArticles},{includeHidden:true,includeStadium:Boolean(selected.newsletter_settings?.stadiumIssue||stadiumArchiveChoices.length)});
    const custom = Boolean(selected.newsletter_settings?.layoutOrder?.length || selected.newsletter_settings?.articleOrder?.length);
    return `<details class="ed-context-card ed-newsletter-section" id="edNewsletterLayoutCard" data-newsletter-section="layout" ${newsletterSectionOpen('layout')?'open':''} aria-labelledby="edNewsletterLayoutHeading">
      <summary><strong id="edNewsletterLayoutHeading">Layout & Reihenfolge</strong><span>Artikel, Banner, Hinweise & Sponsoren</span></summary>
      <div class="ed-accordion-content"><div class="ed-layout-heading"><span class="small">Alle geplanten Elemente</span><button type="button" class="ghost" id="edNewsletterLayoutReset" ${custom ? '' : 'disabled'}>Standardreihenfolge</button></div>
      <p class="small">Ziehe die Elemente am Griff oder nutze die Pfeile. Mit dem Auge blendest du sie ein oder aus.</p>
      <div class="ed-layout-fixed"><strong>E-Mail-Header</strong><small>Fester Anfang</small></div>
      <ol class="ed-newsletter-layout" id="edNewsletterLayoutList">${entries.map((entry,index) => layoutRow({...entry,key:entry.layoutKey},index,entries,entry.type !== 'article' ? 'Newsletter-Block' : entry.imported ? 'Aus dem Stadionheft' : 'Eigener Beitrag')).join('')}</ol>
      <div class="ed-layout-fixed"><strong>Kontakt & Abmeldung</strong><small>Fester Abschluss</small></div>
      <p class="small" id="edNewsletterLayoutStatus" role="status" aria-live="polite">${custom ? 'Eigene Reihenfolge gespeichert.' : 'Die Standardreihenfolge wird verwendet.'}</p></div></details>`;
  }

  function stadiumLayoutCard() {
    const settings = stadiumLayoutSettings(selected);
    const entries = stadiumLayoutEntries(selected,articles,teams);
    const open = expandedPlanGroups.has(`${selected.id}:edStadiumLayoutCard`);
    return `<details class="ed-context-card ed-newsletter-section" id="edStadiumLayoutCard" data-plan-group="edStadiumLayoutCard" ${open ? 'open' : ''}>
      <summary><strong>Layout & Reihenfolge</strong><span>Heftblöcke anordnen und ausblenden</span></summary>
      <div class="ed-accordion-content"><div class="ed-layout-heading"><span class="small">Geplante Heftblöcke</span><button type="button" class="ghost" id="edStadiumLayoutReset" ${settings.order.length ? '' : 'disabled'}>Standardreihenfolge</button></div>
      <p class="small">Ziehe die Blöcke am Griff oder nutze die Pfeile. Mit dem Auge blendest du sie ein oder aus. Titelblatt und Inhaltsverzeichnis werden automatisch erstellt.</p>
      <ol class="ed-newsletter-layout" id="edStadiumLayoutList">${entries.map((entry,index) => layoutRow(entry,index,entries,statusLabel[entry.status])).join('')}</ol>
      <p class="small">Bei Standardreihenfolge werden Anzeigen automatisch verteilt. Bei eigener Reihenfolge stehen sie gesammelt am gewählten Platz.</p>
      <p class="small" id="edStadiumLayoutStatus" role="status" aria-live="polite">${settings.order.length ? 'Eigene Reihenfolge gespeichert.' : 'Die Standardreihenfolge wird verwendet.'}</p></div></details>`;
  }

  async function saveStadiumLayout(changes, {focusKey = null, visibility = false, calendarSettings = false} = {}) {
    if (busy || (calendarSettings ? coverDirty : !canLeaveCover())) return;
    const selector = calendarSettings ? '#edStadiumCalendarMessage' : '#edStadiumLayoutStatus';
    busy = true;
    $(selector).textContent = 'Änderungen werden gespeichert …';
    try {
      const settings = {...stadiumLayoutSettings(selected), ...changes};
      await call('save_stadium_layout',{issueId:selected.id,version:selected.version,settings});
      stadiumCalendarDirty = false;
      await refresh();
      $(selector).textContent = 'Gespeichert. Bitte die aktualisierte Heftvorschau prüfen.';
      if (focusKey) $(`[data-layout-key="${CSS.escape(focusKey)}"] [data-layout-${visibility ? 'toggle' : 'handle'}]`)?.focus({preventScroll:true});
    } catch (error) {
      if (!calendarSettings) detail();
      $(selector).textContent = error.message;
    } finally { busy = false; }
  }

  function wireStadiumLayout() {
    const list = $('#edStadiumLayoutList');
    wireLayoutList(list, (order, focusKey) => saveStadiumLayout({order},{focusKey}), key => {
      const hidden = new Set(stadiumLayoutSettings(selected).hidden);
      if (hidden.has(key)) hidden.delete(key); else hidden.add(key);
      saveStadiumLayout({hidden:[...hidden]},{focusKey:key,visibility:true});
    });
    $('#edStadiumLayoutReset').onclick = () => saveStadiumLayout({order:[]});
  }

  function wireStadiumSettings() {
    const sections = [...$('#edDetail').querySelectorAll('#edCoverCard,#edStadiumRedactionCard,#edStadiumLayoutCard')];
    for (const section of sections) section.querySelector(':scope > summary').onclick = event => {
      if (section.open) return;
      if (!canLeaveCover()) {event.preventDefault();return;}
      for (const other of sections) if (other !== section) other.open = false;
    };
    const form = $('#edStadiumCalendarForm');
    form.oninput = () => {
      stadiumCalendarDirty = true;
      $('#edStadiumCalendarDiscard').disabled = false;
      $('#edStadiumCalendarMessage').textContent = 'Ungespeicherte Änderungen.';
    };
    form.onsubmit = event => {
      event.preventDefault();
      const values = Object.fromEntries(new FormData(form));
      saveStadiumLayout({eventForecastWeeks:Number(values.eventForecastWeeks),eventLimit:Number(values.eventLimit)},{calendarSettings:true});
    };
    $('#edStadiumCalendarDiscard').onclick = () => {
      if (busy) return;
      form.reset();
      stadiumCalendarDirty = false;
      $('#edStadiumCalendarDiscard').disabled = true;
      $('#edStadiumCalendarMessage').textContent = '';
    };
  }

  async function saveNewsletterLayout(changes,focusKey=null) {
    if (busy || !canLeaveCover()) return;
    busy = true;
    $('#edNewsletterLayoutStatus').textContent = 'Änderungen werden gespeichert …';
    try {
      await call('save_newsletter_layout',{issueId:selected.id,version:selected.version,...changes});
      await refresh();
      $('#edNewsletterLayoutStatus').textContent = changes.visibility ? 'Sichtbarkeit gespeichert.' : 'Reihenfolge gespeichert.';
      if (focusKey) $(`[data-layout-key="${CSS.escape(focusKey)}"] [data-layout-${changes.visibility ? 'toggle' : 'handle'}]`)?.focus({preventScroll:true});
    } catch (error) {
      // Restore the last saved sequence after a conflict or failed request.
      detail();
      $('#edNewsletterLayoutStatus').textContent = error.message;
    } finally { busy = false; }
  }

  function wireNewsletterLayout() {
    wireLayoutList($('#edNewsletterLayoutList'),(layoutOrder,key)=>saveNewsletterLayout({layoutOrder},key),key=>{
      saveNewsletterLayout({visibility:{key,hidden:!newsletterLayoutHidden(selected,key)}},key);
    });
    $('#edNewsletterLayoutReset').onclick=()=>saveNewsletterLayout({layoutOrder:[]});
  }
  function wireLayoutList(list, onOrder, onVisibility) {
    if (!list) return;
    const keys = () => [...list.children].map(row => row.dataset.layoutKey);
    const original = keys();
    let dragging = null;
    const restore = () => { for (const key of original) { const row=[...list.children].find(row=>row.dataset.layoutKey===key); if(row)list.append(row); } };
    const finish = (save=true) => {
      const focusKey=dragging?.dataset.layoutKey;
      dragging?.classList.remove('is-dragging');
      dragging=null;
      if (save && JSON.stringify(keys()) !== JSON.stringify(original)) onOrder(keys(),focusKey);
      else restore();
    };
    const moveTo = (target,y) => {
      if (!dragging || !target || target.parentElement !== list || target === dragging) return;
      const rect=target.getBoundingClientRect();
      list.insertBefore(dragging,y < rect.top+rect.height/2 ? target : target.nextSibling);
    };
    list.addEventListener('dragstart',event=>{
      if (busy || coverDirty || stadiumCalendarDirty) {event.preventDefault();return;}
      dragging=event.target.closest('[data-layout-key]');
      if (!dragging) return;
      dragging.classList.add('is-dragging');
      event.dataTransfer.effectAllowed='move';
      event.dataTransfer.setData('text/plain',dragging.dataset.layoutKey);
    });
    list.addEventListener('dragover',event=>{if(!dragging)return;event.preventDefault();event.dataTransfer.dropEffect='move';moveTo(event.target.closest('[data-layout-key]'),event.clientY);});
    list.addEventListener('drop',event=>{if(!dragging)return;event.preventDefault();finish();});
    list.addEventListener('dragend',()=>{if(dragging)finish(false);});
    list.addEventListener('click',event=>{
      const toggle = event.target.closest('[data-layout-toggle]');
      if (toggle) {
        if (!busy && canLeaveCover()) onVisibility?.(toggle.closest('[data-layout-key]').dataset.layoutKey);
        return;
      }
      const button=event.target.closest('[data-layout-move]');
      if(!button || busy || !canLeaveCover())return;
      const row=button.closest('[data-layout-key]'),order=keys(),index=order.indexOf(row.dataset.layoutKey);
      const target=index+(button.dataset.layoutMove==='up'?-1:1);
      if(target<0||target>=order.length)return;
      [order[index],order[target]]=[order[target],order[index]];
      onOrder(order,row.dataset.layoutKey);
    });
    // Native HTML drag-and-drop is unavailable in many mobile email editors.
    // Touch/pen dragging uses the same list and persistence path.
    list.addEventListener('pointerdown',event=>{
      const handle=event.target.closest('[data-layout-handle]');
      if(!handle||event.pointerType==='mouse'||busy||coverDirty||stadiumCalendarDirty)return;
      event.preventDefault();
      dragging=handle.closest('[data-layout-key]');dragging.classList.add('is-dragging');
      const pointerId=event.pointerId;
      const move=e=>{if(e.pointerId!==pointerId)return;e.preventDefault();moveTo(document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-layout-key]'),e.clientY);};
      const end=e=>{if(e.pointerId!==pointerId)return;cleanup();finish(e.type==='pointerup');};
      const cleanup=()=>{document.removeEventListener('pointermove',move);document.removeEventListener('pointerup',end);document.removeEventListener('pointercancel',end);};
      document.addEventListener('pointermove',move,{passive:false});document.addEventListener('pointerup',end);document.addEventListener('pointercancel',end);
    });
  }

  const newsletterTime = date => new Date(date).toLocaleString('de-DE',{timeZone:'Europe/Berlin'});
  function newsletterProtocol(issue=selected) {
    const delivery=issue.newsletter_delivery;
    const entries=[...(issue.newsletter_log||[])].reverse().map(event=>({
      date:event.created_at,
      label:(event.audience==='subscribers'?'':'Früherer Testversand · ')+newsletterDeliveryEventLabel(event),
      version:event.issue_version,
      info:(event.send_mode==='immediate'?'Sofortversand':'Terminversand')+'<br>'+newsletterLogRecipients(event)+(event.detail?`<br>${esc(event.detail)}`:''),
    }));
    const labels={preparing:'Vorbereitung läuft',processing:'Übergabe läuft',sent:'An Resend übergeben',cancelled:'Vor dem Versand abgebrochen',needs_review:'Versandstatus bitte prüfen'};
    for (const item of delivery?.followups || []) entries.push({
      date:item.sent_at || item.created_at,
      label:'Nachversand · '+labels[item.status],
      version:delivery.issue_version,
      info:Number(item.subscriber_count)+(item.subscriber_count===1?' neuer Abonnent':' neue Abonnenten')+(item.broadcast_id?`<br>Resend-ID: ${esc(item.broadcast_id)}`:''),
    });
    entries.sort((a,b)=>Date.parse(b.date)-Date.parse(a.date));
    const lookup=canFollowUp(delivery)?`<form id="edRecipientForm">
      <div class="toolbar"><label>Einzelne E-Mail-Adresse prüfen<input type="email" name="address" autocomplete="off" required maxlength="254"></label>
      <button type="submit" class="secondary">Versand prüfen</button></div>
      <p class="small" role="status">Die Versanddaten von Resend können bis zu 15 Minuten verzögert sein.</p>
    </form>`:'';
    return `<section class="ed-context-card" aria-labelledby="edNewsletterLogHeading"><h4 id="edNewsletterLogHeading">${esc(issue.title || 'Newsletter')}</h4>${lookup}
      ${entries.length?`<ol class="ed-newsletter-log">${entries.map(entry=>`<li><strong>${esc(entry.label)}</strong><p>${esc(newsletterTime(entry.date))} Uhr · Fassung ${Number(entry.version)} · ${entry.info}</p></li>`).join('')}</ol>`:'<p class="small">Noch kein Versand protokolliert. Nach dem Versand erscheinen hier Zeitpunkt, Empfänger und Versandstatus.</p>'}
      <p class="small">„An Resend übergeben“ bestätigt die Annahme der E-Mail durch Resend. Die Zustellung im Posteingang bleibt offen.</p></section>`;
  }
  function wireRecipientLookup(issue) {
    const form=$('#edRecipientForm');
    if (!form) return;
    const message=form.querySelector('[role=status]');
    const labels={
      sent:'Resend hat diese Adresse beim Erstversand angeschrieben.',
      followup:'Resend hat diese Adresse beim Nachversand angeschrieben.',
      copy:'Die Suite hat eine Redaktionskopie an Resend übergeben.',
      accepted:'Nachversand an Resend übergeben. Die Versandbestätigung für diese Adresse steht noch aus.',
      pending:'Der Nachversand läuft oder der Versandstatus ist ungeklärt.',
      unknown:'Für diese Adresse ist kein Versand nachweisbar.',
    };
    form.oninput=()=>{message.textContent='';};
    form.onsubmit=async event=>{
      event.preventDefault();
      const input=form.elements.address, button=form.querySelector('button');
      if (button.disabled) return;
      input.disabled=button.disabled=true;
      message.textContent='Versand wird geprüft …';
      try {
        const result=await call('newsletter_recipient',{issueId:issue.id,version:issue.version,address:input.value});
        message.textContent=labels[result.status] || 'Versandstatus unbekannt.';
      } catch(error) {message.textContent=error.message;}
      finally {input.disabled=button.disabled=false;}
    };
  }

  async function populateStadiumChoices(select, value = '', fresh = false) {
    select.disabled = true;
    select.innerHTML = '<option value="">Stadionhefte werden geladen …</option>';
    if (fresh || !stadiumArchiveChoices.length) {
      const result = await call('newsletter_stadium_archive');
      stadiumArchiveChoices = result.covers;
    }
    if (/^\d{4}-\d{2}-ausgabe-\d+$/.test(value)) value = '';
    select.required = stadiumArchiveChoices.length > 0;
    select.innerHTML = stadiumArchiveChoices.length ? stadiumArchiveChoices.map((cover,index) => `<option value="${esc(cover.id)}">${esc(cover.title)} · ${dateLabel(cover.date)}${index === 0 ? ' · aktuellste Ausgabe' : ''}</option>`).join('') : '<option value="">Noch kein Stadionheft in der Club Suite veröffentlicht</option>';
    if (value && !stadiumArchiveChoices.some(cover => cover.id === value)) {
      select.insertAdjacentHTML('afterbegin', `<option value="${esc(value)}">Gespeicherte Ausgabe ${esc(value)} · nicht als Suite-Ausgabe verfügbar</option>`);
    }
    select.value = value || stadiumArchiveChoices[0]?.id || '';
    select.disabled = false;
  }

  function newsletterSettingsCard(section) {
    const settings=newsletterDefaults(selected),header=section==='header';
    const field=(name,flag,label,limit,multiline=false)=>`<div class="ed-cover-field"><label class="ed-cover-check"><input type="checkbox" name="${flag}" ${settings[flag]?'checked':''}> ${label}</label>${multiline?`<textarea name="${name}" maxlength="${limit}" rows="3">${esc(settings[name])}</textarea>`:`<input name="${name}" maxlength="${limit}" value="${esc(settings[name])}">`}</div>`;
    if(header)return `<details class="ed-context-card ed-newsletter-section" id="edNewsletterHeaderCard" data-newsletter-section="header" ${newsletterSectionOpen('header')?'open':''}><summary><strong>E-Mail-Header</strong><span>Name, Ausgabe & Kopfgestaltung</span></summary><div class="ed-accordion-content"><form id="edNewsletterHeaderForm" data-newsletter-form="header"><div class="ed-cover-fields">${field('name','showName','Newsletter-Name',80)}${field('number','showNumber','Ausgabenummer',30)}${field('headline','showHeadline','Überschrift',180)}${field('kicker','showKicker','Dachzeile',120)}${field('intro','showIntro','Einleitung',1000,true)}<div class="ed-cover-field"><label class="ed-cover-check"><input type="checkbox" name="showDate" ${settings.showDate?'checked':''}> Erscheinungsmonat anzeigen</label><span>${dateLabel(selected.publishes_on)}</span><small>Änderbar über „Planung bearbeiten“ oben.</small></div><div class="ed-cover-field"><label>E-Mail-Betreff<input name="subject" maxlength="180" value="${esc(settings.subject)}" placeholder="${esc(selected.title)}"></label></div><div class="ed-cover-field"><label>Vorschautext im Posteingang<input name="preheader" maxlength="200" value="${esc(settings.preheader)}"></label></div></div><p id="edNewsletterHeaderMessage" class="small" role="status"></p><div class="toolbar ed-card-actions"><button type="button" class="secondary" id="edPreviewNewsletterHeader">Header vorab ansehen</button><button type="submit">Header speichern</button><button type="button" class="ghost" data-newsletter-discard>Änderungen verwerfen</button></div></form></div></details>`;
    return `<form id="edNewsletterSettingsForm" data-newsletter-form="redaction"><div class="ed-cover-fields"><div class="ed-cover-field"><label for="edNewsletterStadiumIssue">Stadionheft im Newsletter</label><select id="edNewsletterStadiumIssue" name="stadiumIssue" required disabled><option value="">Stadionhefte werden geladen …</option></select></div><div class="ed-cover-field"><label for="edNewsletterMaxWords">Maximale Wörter je Artikel</label><input id="edNewsletterMaxWords" name="maxWords" type="number" min="20" max="500" required value="${settings.maxWords}"><small>Das Limit gilt für den Beitragstext. Sporttabellen bleiben vollständig.</small></div></div>${newsletterEventFields(settings,newsletterLayoutHidden(selected,'block:announcements'))}<p id="edNewsletterSettingsMessage" class="small" role="status"></p><div class="toolbar ed-card-actions"><button type="submit">Redaktionseinstellungen speichern</button><button type="button" class="ghost" data-newsletter-discard>Änderungen verwerfen</button></div></form>`;
  }
  function readNewsletterSettingsForm(form) {
    const settings={...newsletterDefaults(selected)};
    delete settings.banners; // Independently saved, potentially carrying temporary preview URLs.
    for (const input of form.querySelectorAll('[name]')) {
      if (input.name === 'eventLimit' && !input.value) settings.eventLimit = null;
      else if (input.type === 'number' && input.disabled && !(Number.isSafeInteger(input.valueAsNumber) && input.valueAsNumber > 0)) continue;
      else settings[input.name] = input.type === 'checkbox' ? input.checked : input.type === 'number' ? Number(input.value) : input.value;
    }
    if (form.selectedEventIds) settings.selectedEventIds = form.selectedEventIds;
    return settings;
  }
  function wireNewsletterSettings() {
    const admin=$('#edNewsletterSettingsForm');
    wireNewsletterEvents(admin,{settings:newsletterDefaults(selected),call,esc,dateLabel});
    populateStadiumChoices(admin.elements.stadiumIssue,newsletterDefaults(selected).stadiumIssue).catch(error=>{$('#edNewsletterSettingsMessage').textContent=error.message;});
    for(const form of [$('#edNewsletterHeaderForm'),admin]){
      const messageId=form===admin?'edNewsletterSettingsMessage':'edNewsletterHeaderMessage';
      const sync=()=>{for(const [name,flag] of [['name','showName'],['number','showNumber'],['headline','showHeadline'],['kicker','showKicker'],['intro','showIntro']])if(form.elements[name])form.elements[name].disabled=!form.elements[flag].checked;};
      sync();
      form.oninput=()=>{coverDirty=true;newsletterDirtyForm=form.id;sync();$('#'+messageId).textContent='Ungespeicherte Änderungen.';};
      form.onsubmit=async event=>{
        event.preventDefault();if(busy)return;
        if(form===admin&&form.elements.stadiumIssue.disabled){$('#'+messageId).textContent='Bitte warten, bis die Stadionhefte geladen sind.';return;}
        const settings=readNewsletterSettingsForm(form);lock(form,true);$('#'+messageId).textContent='Änderungen werden gespeichert …';
        try{await call('save_newsletter_settings',{issueId:selected.id,version:selected.version,settings});coverDirty=false;newsletterDirtyForm=null;await refresh();$('#'+messageId).textContent='Änderungen gespeichert.';}
        catch(error){$('#'+messageId).textContent=error.message;}
        finally{lock(form,false);sync();}
      };
      form.querySelector('[data-newsletter-discard]').onclick=async()=>{if(busy)return;coverDirty=false;newsletterDirtyForm=null;try{await refresh();}catch(error){show(error.message,true);}};
    }
    $('#edPreviewNewsletterHeader').onclick=()=>{
      try {
        const brand=selected.brand_settings || {color_scheme:defaultTeamColors,theme_key:defaultBrandTheme};
        const newsletter_settings=readNewsletterSettingsForm($('#edNewsletterHeaderForm'));
        const html=renderNewsletterHeader({...selected,brand,newsletter_settings},newsletterAssets.template);
        const selector=$('#edHeaderScheme'),frame=$('#edNewsletterHeaderFrame');
        $('#edHeaderContrast').hidden=!html.includes('class="newsletter-light-header"');
        selector.value='auto';
        selector.onchange=()=>{
          // Emulate just the header query inside the private preview.
          frame.srcdoc=selector.value==='auto'?html:html.replace('@media (prefers-color-scheme: dark)',selector.value==='dark'?'@media all':'@media not all');
        };
        selector.onchange();
        $('#edNewsletterHeaderDialog').showModal();
      }
      catch(error){$('#edNewsletterHeaderMessage').textContent=error.message;}
    };
  }
  $('#edCalendarClose').onclick=()=>$('#edCalendarDialog').close();
  $('#edNewsletterProtocolClose').onclick=()=>$('#edNewsletterProtocolDialog').close();
  $('#edNewsletterProtocolDialog').onclose=()=>$('#edNewsletterProtocolContent').replaceChildren();
  $('#edNewsletterHeaderClose').onclick=()=>$('#edNewsletterHeaderDialog').close();
  let newsletterPreviewReader = null;
  async function newsletterMail(snapshot, preview = true) {
    // Refresh the publication list for each preview/export, including issues
    // published by another editor since this workspace was opened.
    // Local demo publications have no public Suite URL.
    const showStadium = !newsletterLayoutHidden(snapshot,'block:stadium');
    const current = snapshot.demo || !showStadium ? {issues:[]} : await call('list');
    const stadiumCover = showStadium ? (await call('newsletter_stadium_cover',{stadiumIssue:newsletterDefaults(snapshot).stadiumIssue})).cover : null;
    let readerUrl = null;
    if (preview) {
      if (newsletterPreviewReader) URL.revokeObjectURL(newsletterPreviewReader);
      newsletterPreviewReader = URL.createObjectURL(new Blob([suitePhotoPreviewHtml(renderNewsletterReader(snapshot,newsletterAssets.template,{stadiumIssues:current.issues,stadiumCover,...(snapshot.demo ? {stadiumOrigin:location.origin} : {})}))],{type:'text/html;charset=utf-8'}));
      readerUrl = newsletterPreviewReader;
    }
    return renderEditorialNewsletter(snapshot, newsletterAssets.template, {readerUrl,
      preview,
      stadiumIssues: current.issues,
      stadiumCover,
      ...(snapshot.demo ? {stadiumOrigin:location.origin,unsubscribePreviewUrl:location.origin+'/newsletter/abmelden?vorschau=1'} : {}),
    });
  }
  function wireNewsletterActions() {
    if (selected.kind !== 'newsletter') return;
    wireNewsletterSettings();
    $('#edRefreshNewsletterLog').onclick=async()=>{
      const issueId=selected.id;$('#edNewsletterProtocolContent').textContent='Versandprotokoll wird geladen …';$('#edNewsletterProtocolDialog').showModal();
      try {
        const result=await call('list');
        const issue=result.issues.find(issue=>issue.id===issueId);
        if (!$('#edNewsletterProtocolDialog').open || selected?.id!==issueId) return;
        $('#edNewsletterProtocolContent').innerHTML=issue?newsletterProtocol(issue):'<p>Diese Ausgabe ist nicht mehr verfügbar.</p>';
        if (issue) wireRecipientLookup(issue);
      }
      catch(error){$('#edNewsletterProtocolContent').textContent=error.message;}
    };
    if ($('#edFollowup')) $('#edFollowup').onclick = openFollowup;
    if ($('#edSendNewsletterNow')) $('#edSendNewsletterNow').onclick=()=>{
      if(busy||!canLeaveCover())return;
      const form=$('#edNewsletterSendForm');form.reset();form.dataset.issueId=selected.id;form.dataset.version=String(selected.version);form.dataset.recipients=JSON.stringify(newsletterTargets());
      $('#edNewsletterSendSummary').innerHTML=`<p><strong>${esc(selected.title)}</strong></p><p>Betreff: ${esc(newsletterDefaults(selected).subject||selected.title)}</p>${newsletterRecipientsHtml()}`;
      $('#edNewsletterSendMessage').textContent='';$('#edNewsletterSendDialog').showModal();form.elements.confirmation.focus();
    };
    if ($('#edReleaseNewsletter')) $('#edReleaseNewsletter').onclick = () => {
      if(busy||!canLeaveCover())return;
      const form=$('#edNewsletterReleaseForm');form.reset();
      form.dataset.issueId=selected.id;form.dataset.version=String(selected.version);form.dataset.recipients=JSON.stringify(newsletterTargets());
      $('#edNewsletterReleaseSummary').innerHTML=`<p><strong>${esc(selected.title)}</strong></p><p>Betreff: ${esc(newsletterDefaults(selected).subject||selected.title)}</p><p>Versand: ${dateLabel(selected.publishes_on)} · ${esc((selected.newsletter_send_time||'18:00').slice(0,5))} Uhr (Europe/Berlin)</p>${newsletterRecipientsHtml()}`;
      $('#edNewsletterReleaseMessage').textContent='';$('#edNewsletterReleaseDialog').showModal();
      form.elements.confirmation.focus();
    };
    if($('#edCancelNewsletter'))$('#edCancelNewsletter').onclick=async()=>{
      if(busy||!window.confirm('Versandfreigabe für diese Ausgabe zurücknehmen?'))return;
      busy=true;
      try{await call('cancel_newsletter',{issueId:selected.id,version:selected.version});await refresh();show('Freigabe zurückgenommen. Diese Ausgabe wird nicht automatisch versendet.');}
      catch(error){show(error.message,true);}finally{busy=false;}
    };
    $('#edNewsletterSelectArticles').onclick = () => openNewsletterSource();
    for (const button of $('#edNewsletterArticleTable').querySelectorAll('[data-imported-article]')) {
      button.onclick = () => openNewsletterSource(button.dataset.importedArticle);
    }
  }
  const followupDialog=$('#edFollowupDialog'), followupForm=$('#edFollowupForm');
  const followupMessage=$('#edFollowupMessage'), followupSummary=$('#edFollowupSummary');
  let followupSelection=null;
  async function openFollowup() {
    if (busy || !canLeaveCover()) return;
    const request={issueId:selected.id,version:selected.version};
    followupSelection=request;
    followupForm.reset();
    followupForm.hidden=true;
    followupSummary.textContent=selected.title;
    followupMessage.textContent='Neue Abonnenten werden mit den bisherigen Empfängern abgeglichen …';
    followupDialog.showModal();
    try {
      const result=await call('preview_newsletter_followup',request);
      if (followupSelection!==request) return;
      const {count,token,subject,issueVersion,sentAt,headerAdjusted}=result;
      followupSummary.innerHTML=`<strong>${esc(subject)}</strong><p class="small">Fassung ${Number(issueVersion)} vom ${esc(newsletterTime(sentAt))} Uhr</p>
        <p><strong>${count===1?'1 neuer Abonnent':Number(count)+' neue Abonnenten'}</strong></p>
        <p class="small">Nur seit dem Erstversand neu angelegte, aktive Kontakte. Bisherige Empfänger und die Redaktion bleiben ausgenommen.</p>
        ${headerAdjusted?'<p class="small">Für den Dark Mode wird die Darstellung des Kopfbereichs angepasst. Texte und Links bleiben unverändert.</p>':''}`;
      followupMessage.textContent=count?'Du sendest diese Ausgabe sofort an die ausgewählten Empfänger.':'Es gibt keine neuen Empfänger für diese Ausgabe.';
      if (!count) return;
      followupSelection={...request,count,token};
      followupForm.hidden=false;
      followupForm.elements.confirmation.focus();
    } catch(error) {if (followupSelection===request) followupMessage.textContent=error.message;}
  }
  $('#edFollowupClose').onclick=()=>{if (!busy) followupDialog.close();};
  followupDialog.oncancel=event=>{if (busy) event.preventDefault();};
  followupDialog.onclose=()=>{followupSelection=null;};
  followupForm.onsubmit=async event=>{
    event.preventDefault();
    if (busy || !followupSelection?.count || followupForm.elements.confirmation.value!=='NACHSENDEN') return;
    lock(followupForm,true);
    followupMessage.textContent='Empfänger werden erneut geprüft und der Nachversand wird vorbereitet …';
    try {
      const result=await call('send_newsletter_followup',{...followupSelection,audience:'new_subscribers',confirmation:'NACHSENDEN'});
      followupDialog.close();
      show(`Nachversand für ${result.count===1?'einen neuen Abonnenten':result.count+' neue Abonnenten'} an Resend übergeben.`);
    } catch(error) {
      followupMessage.textContent=error.message;
      followupForm.hidden=true;
    } finally {lock(followupForm,false);}
  };
  $('#edNewsletterSendClose').onclick=()=>{if(!busy)$('#edNewsletterSendDialog').close();};
  $('#edNewsletterSendDialog').addEventListener('cancel',event=>{if(busy)event.preventDefault();});
  $('#edNewsletterSendForm').onsubmit=async event=>{
    event.preventDefault();if(busy)return;
    const form=event.currentTarget;
    if(form.elements.confirmation.value!=='VERSENDEN'){$('#edNewsletterSendMessage').textContent='Bitte exakt VERSENDEN eingeben.';return;}
    busy=true;lock(form,true);$('#edNewsletterSendMessage').textContent='Newsletter wird an Resend übergeben …';
    try{
      const result=await call('send_newsletter_now',{audience:'subscribers',issueId:form.dataset.issueId,version:Number(form.dataset.version),confirmation:form.elements.confirmation.value,expectedRecipients:JSON.parse(form.dataset.recipients)});
      $('#edNewsletterSendDialog').close();await refresh();
      const sent=result.delivery?.status==='sent';
      show(sent?'Newsletter für Abonnenten und Redaktion an Resend übergeben. Details findest du im Versandprotokoll.':'Der Versandauftrag ist gespeichert. Den aktuellen Stand findest du im Versandprotokoll.',!sent);
    }catch(error){$('#edNewsletterSendMessage').textContent=error.message+' Bitte den Versandstatus im Protokoll prüfen.';}
    finally{busy=false;lock(form,false);}
  };
  $('#edNewsletterReleaseClose').onclick=()=>{if(!busy)$('#edNewsletterReleaseDialog').close();};
  $('#edNewsletterReleaseDialog').addEventListener('cancel',event=>{if(busy)event.preventDefault();});
  $('#edNewsletterReleaseForm').onsubmit=async event=>{
    event.preventDefault();if(busy)return;
    const form=event.currentTarget;
    if(form.elements.confirmation.value!=='FREIGABE'){$('#edNewsletterReleaseMessage').textContent='Bitte exakt FREIGABE eingeben.';return;}
    const approval={audience:'subscribers',issueId:form.dataset.issueId,version:Number(form.dataset.version),confirmation:'FREIGABE',expectedRecipients:JSON.parse(form.dataset.recipients)};
    lock(form,true);
    try{
      const result=await call('approve_newsletter',approval);
      $('#edNewsletterReleaseDialog').close();
      if(result.countdownStartedAt){
        beginNewsletterCountdown({...approval,countdownStartedAt:result.countdownStartedAt});
        return;
      }
      await refresh();
      show('Newsletter freigegeben. Der Versand an alle aktiven Abonnenten und die Redaktion erfolgt zum bestätigten Termin.');
    }catch(error){$('#edNewsletterReleaseMessage').textContent=error.message;}
    finally{lock(form,false);}
  };

  function beginNewsletterCountdown(approval) {
    const dialog=$('#edCountdownDialog'),cancel=$('#edCountdownCancel');
    const current=()=>selected?.id===approval.issueId&&selected.version===approval.version&&filter==='newsletter';
    if(!current())return;
    let timer,finished=false;
    const stop=()=>{
      finished=true;
      clearTimeout(timer);
      window.removeEventListener('pagehide',abort);
      window.removeEventListener('popstate',abort);
      dialog.onclose=null;
    };
    const abort=()=>{
      if(finished)return;
      stop();
      dialog.close();
      show('Abgebrochen. Die Ausgabe bleibt ohne Freigabe. Mit VERSENDEN kannst du sie später manuell versenden.');
    };
    async function tick(){
      if(finished)return;
      if(!dialog.open||!dialog.isConnected||!current())return abort();
      const left=Math.max(0,deadline-performance.now());
      const seconds=Math.ceil(left/1000);
      $('#edCountdown').textContent=String(seconds);
      $('#edCountdownProgress').value=seconds;
      if(left>0){
        timer=setTimeout(tick,Math.ceil(left-(seconds-1)*1000));
        return;
      }
      stop();
      busy=true;
      cancel.disabled=true;
      cancel.textContent='Versand läuft …';
      try{
        const result=await call('approve_newsletter',approval);
        await refresh();
        show(result.delivery?.status==='sent'?'Newsletter für Abonnenten und Redaktion an Resend übergeben.':'Versandauftrag gespeichert. Den aktuellen Stand findest du im Versandprotokoll.');
      }catch(error){show(error.message+' Bitte den Versandstatus im Protokoll prüfen.',true);}
      finally{busy=false;dialog.close();}
    }
    $('#edCountdownTitle').textContent=selected.title;
    cancel.disabled=false;
    cancel.textContent='Abbrechen';
    cancel.onclick=abort;
    dialog.oncancel=event=>{event.preventDefault();abort();};
    dialog.onclose=abort;
    window.addEventListener('pagehide',abort);
    window.addEventListener('popstate',abort);
    dialog.showModal();
    const deadline=performance.now()+15000;
    tick();
  }
  let newsletterSourceDraft = null;
  function updateNewsletterSourceCount() {
    const count = $('#edNewsletterSourceArticles').querySelectorAll('input:checked').length;
    $('#edNewsletterSourceCount').textContent = `${count} von höchstens 30 Artikeln ausgewählt`;
    $('#edNewsletterSourceSave').disabled = count > 30 || Boolean($('#edNewsletterSourceIssue').value && !newsletterSourceDraft);
  }
  async function loadNewsletterSource(version, checkedIds = [], draftSubtitles = {}) {
    const form = $('#edNewsletterSourceForm');
    const sourceIssueId = $('#edNewsletterSourceIssue').value;
    newsletterSourceDraft = null;
    $('#edNewsletterSourceArticles').innerHTML = '';
    $('#edNewsletterSourceInfo').textContent = '';
    $('#edNewsletterSourceMessage').textContent = '';
    $('#edNewsletterSourceLatest').hidden = true;
    lock(form,true);
    try {
      if (sourceIssueId) {
        const result = await call('newsletter_source',{sourceIssueId,full:true,...(version ? {sourceVersion:version} : {})});
        newsletterSourceDraft = result.source;
        $('#edNewsletterSourceInfo').textContent = `${result.source.title} · veröffentlicht am ${new Date(result.source.published_at).toLocaleDateString('de-DE')}`;
        const limit = newsletterDefaults(selected).maxWords;
        const saved = selected.newsletter_selection;
        const previous = saved?.issue_id === sourceIssueId ? saved.articles : [];
        $('#edNewsletterSourceArticles').innerHTML = result.source.articles.length ? result.source.articles.map(article=>{
          const subtitle = draftSubtitles[article.id] ?? previous.find(item=>item.id===article.id)?.subtitle ?? article.subtitle ?? '';
          const excerpt = article.kind === 'sports' ? 'Sportübersicht mit Tabelle, letzter Partie und nächsten Spielen' : newsletterWordExcerpt(article.body || article.excerpt,limit);
          return `<div class="ed-newsletter-source-item"><label class="ed-newsletter-source-option"><input type="checkbox" value="${esc(article.id)}" ${checkedIds.includes(article.id) ? 'checked' : ''}><span><strong>${esc(article.title)}</strong><small>${esc(excerpt)}</small></span></label>
            <label class="ed-source-subtitle">Untertitel im Newsletter (optional)<input data-source-subtitle maxlength="240" value="${esc(subtitle)}"></label></div>`;
        }).join('') : '<p>Dieses Heft enthält keine verfügbaren Textbeiträge.</p>';
        $('#edNewsletterSourceLatest').hidden = !(issues.find(issue=>issue.id===sourceIssueId)?.published_version > result.source.issue_version);
      }
    } catch (error) { $('#edNewsletterSourceMessage').textContent = error.message; }
    finally { lock(form,false); updateNewsletterSourceCount(); }
  }
  async function openNewsletterSource(articleId) {
    if (!canLeave()) return;
    const form = $('#edNewsletterSourceForm');
    const selection = selected.newsletter_selection;
    $('#edNewsletterSourceDialog').showModal();
    $('#edNewsletterSourceArticles').innerHTML = '';
    $('#edNewsletterSourceMessage').textContent = 'Stadionhefte werden geladen …';
    lock(form,true);
    try {
      const result = await call('list');
      issues = result.issues;
      const published = issues.filter(issue=>issue.kind==='stadium' && issue.published_version && issue.published_at).sort((a,b)=>b.published_at.localeCompare(a.published_at));
      const options = published.map(issue=>({id:issue.id,title:issue.title}));
      if (selection && !options.some(issue=>issue.id===selection.issue_id)) options.push({id:selection.issue_id,title:selection.title});
      $('#edNewsletterSourceIssue').innerHTML = '<option value="">Keine Artikel übernehmen</option>' + options.map(issue=>`<option value="${esc(issue.id)}">${esc(issue.title)}</option>`).join('');
      $('#edNewsletterSourceIssue').value = selection?.issue_id || '';
      await loadNewsletterSource(selection?.issue_version,selection?.articles.map(article=>article.id) || []);
      if (articleId) {
        const input = [...$('#edNewsletterSourceArticles').querySelectorAll('input:checked')].find(item=>item.value===articleId);
        input?.closest('.ed-newsletter-source-item').querySelector('[data-source-subtitle]').focus();
      }
      if (!published.length && !selection) $('#edNewsletterSourceInfo').textContent = 'Sobald ein Stadionheft veröffentlicht ist, kannst du hier seine Artikel auswählen.';
    } catch (error) {
      lock(form,false);
      $('#edNewsletterSourceSave').disabled = true;
      $('#edNewsletterSourceMessage').textContent = error.message;
    }
  }
  $('#edNewsletterSourceIssue').onchange = () => { dirty = true; loadNewsletterSource(); };
  $('#edNewsletterSourceArticles').oninput = () => { dirty = true; updateNewsletterSourceCount(); };
  function selectedNewsletterSources() {
    const checked = [...$('#edNewsletterSourceArticles').querySelectorAll('input:checked')];
    const articleIds = checked.map(input=>input.value);
    const subtitles = Object.fromEntries(checked.map(input=>[input.value,input.closest('.ed-newsletter-source-item').querySelector('[data-source-subtitle]').value]));
    return {articleIds,subtitles};
  }
  $('#edNewsletterSourceLatest').onclick = () => {
    const {articleIds,subtitles} = selectedNewsletterSources();
    dirty = true;
    loadNewsletterSource(undefined,articleIds,subtitles);
  };
  $('#edNewsletterSourceForm').onsubmit = async event => {
    event.preventDefault();
    if (busy || $('#edNewsletterSourceSave').disabled) return;
    const form = event.currentTarget;
    const {articleIds,subtitles} = selectedNewsletterSources();
    lock(form,true);
    try {
      await call('save_newsletter_selection',{issueId:selected.id,version:selected.version,sourceIssueId:newsletterSourceDraft?.issue_id || null,sourceVersion:newsletterSourceDraft?.issue_version,articleIds,subtitles});
      dirty = false;
      await refresh();
      $('#edNewsletterSourceDialog').close();
      show('Artikelauswahl gespeichert. Bitte die aktualisierte E-Mail-Vorschau prüfen.');
    } catch (error) { $('#edNewsletterSourceMessage').textContent = error.message; }
    finally { lock(form,false); updateNewsletterSourceCount(); }
  };
  async function deleteIssue(issue) {
    if (!issue || busy || !canLeaveCover()) return;
    const label = kindLabel(issue.kind);
    const consequence = issue.kind === 'newsletter' ? ' Bereits versendete E-Mails bleiben bei den Empfängern erhalten.' : issue.published_at ? ' Der öffentliche Leselink wird dadurch ungültig.' : '';
    if (!window.confirm(`${label} „${issue.title}“ einschließlich aller Beiträge und gespeicherten Fassungen endgültig löschen?${consequence}`)) return;
    busy = true;
    try {
      await call(issue.kind === 'stadium' ? 'delete_stadium' : 'delete_newsletter', {issueId:issue.id, version:issue.version});
      if (selected?.id === issue.id) { selected = null; articles = []; }
      await refresh();
      show(`${label} gelöscht.`);
    } catch (error) { show(error.message, true); }
    finally { busy = false; }
  }
  async function selectIssue(id, force = false) {
    if (!force && (busy || !canLeaveCover())) return;
    const request = ++selectionRequest;
    const next = issues.find((issue) => issue.id === id && issue.kind === filter);
    if (!next) return;
    $("#edDetail").innerHTML =
      '<p class="empty" role="status">Beiträge werden geladen …</p>';
    try {
      const includeBannerImages=next.newsletter_settings?.banners?.some(block=>block.items.some(item=>item.mode==='upload'));
      const result = await call("articles", { issueId: id, ...(includeBannerImages?{includeBannerImages:true}:{}) });
      if (request !== selectionRequest) return;
      if(result.issue)Object.assign(next,result.issue);
      selected = next;
      articles = result.articles;
      onIssueChange({kind:filter,issueId:next.id},{replace:force});
      issueList();
      detail();
    } catch (error) {
      if (request === selectionRequest)
        $("#edDetail").textContent = error.message;
    }
  }
  let subscriberRequest=0;
  async function refreshSubscribers() {
    if (filter!=='newsletter') return;
    const request=++subscriberRequest;
    const count=$('#edSubscriberCount'),time=$('#edSubscriberTime'),button=$('#edRefreshSubscribers');
    button.disabled=true;
    count.textContent='…';
    time.textContent='Wird geladen …';
    try {
      const result=await call('newsletter_subscribers');
      if (request!==subscriberRequest) return;
      if (!Number.isSafeInteger(result.count) || result.count<0 || !Number.isFinite(Date.parse(result.checkedAt))) throw new Error();
      const at=new Date(result.checkedAt).toLocaleTimeString('de-DE',{timeZone:'Europe/Berlin',hour:'2-digit',minute:'2-digit'});
      count.textContent=result.count.toLocaleString('de-DE');
      time.textContent=`${result.demo?'Beispiel':'Nordstern Post'} · ${at} Uhr`;
    } catch {
      if (request!==subscriberRequest) return;
      count.textContent='–';
      time.textContent='Zurzeit nicht verfügbar';
    } finally {
      if (request===subscriberRequest) button.disabled=false;
    }
  }
  $('#edRefreshSubscribers').onclick=refreshSubscribers;
  function workspaceHeading() {
    const newsletter = filter === 'newsletter';
    $('#edNewsletterSubscribers').hidden=!newsletter;
    if (newsletter) void refreshSubscribers();
    else subscriberRequest++;
    $('#edWorkspaceHeading').textContent = kindLabel(filter);
    $('#edWorkspaceDescription').textContent = newsletter ? 'Nach der Freigabe geht die Ausgabe zum Versandtermin an alle aktiven Abonnenten und die Redaktion.' : 'Heftausgaben planen, Beiträge bearbeiten und veröffentlichen.';
    $('#edNewIssue').textContent = `＋ ${kindLabel(filter)} anlegen`;
    $('#edCalendarHeading').textContent = newsletter ? 'Newsletter-Kalender' : 'Heftkalender';
    $('#edCalendarDialogHeading').textContent = newsletter ? 'Newsletter-Kalender' : 'Heftkalender';
    $('#edCalendarDialogBody').previousElementSibling.textContent = newsletter ? 'Redaktions- und Versandtermine · Uhrzeiten in Europe/Berlin' : 'Redaktionsstart, Redaktionsschluss und Erscheinung der Stadionhefte';
    root.querySelector('.editorial-legend .ed-publish').textContent = newsletter ? '● Versandtermin' : '● Erscheinung';
    $('#edCalendarDialogBody').append($('#edCalendarPanel'));
    $('#edIssueListHeading').textContent = newsletter ? 'Newsletter-Ausgaben' : 'Stadionhefte';
    $('#edIssueKindHint').textContent = newsletter ? 'Newsletter starten mit einem freien Inhaltsplan. Erscheinungsdatum und Versandzeit legen den Termin fest; erst die separate Freigabe mit FREIGABE aktiviert den Versand.' : 'Im Stadionheft werden Grußworte, Trainerbegrüßungen und Sportdaten als feste Beiträge angelegt.';
  }
  async function refresh(preferredId = selected?.id) {
    const request = ++refreshRequest, kind = filter;
    const data = await call("list");
    if (request !== refreshRequest || kind !== filter) return;
    issues = data.issues;
    newsletterEditors = data.newsletterEditors || [];
    departments = data.departments;
    teams = data.teams || [];
    people = data.people || [];
    rewriteAvailable = data.rewriteAvailable;
    loaded = true;
    calendar();
    issueList();
    const next = issues.find(issue => issue.id === preferredId && issue.kind === filter) || issues.find(issue => issue.kind === filter && !(issue.kind === 'newsletter' && issue.published_at));
    if (next) await selectIssue(next.id, true);
    else {
      selected = null;
      articles = [];
      onIssueChange({kind:filter,issueId:null},{replace:true});
      $('#edDetail').innerHTML = '<p class="empty">Wähle eine Ausgabe aus oder lege eine neue an.</p>';
    }
  }
  async function openIssue(issue = null) {
    if (busy || !canLeaveCover()) return;
    editingIssue = issue;
    const form = $("#edIssueForm");
    form.reset();
    $("#edIssueMessage").textContent = "";
    $("#edIssueHeading").textContent = issue
      ? `${kindLabel(filter)} bearbeiten`
      : `${kindLabel(filter)} anlegen`;
    form.elements.kind.value = filter;
    form.elements.kind.disabled = Boolean(issue);
    if (issue)
      for (const key of [
        "kind",
        "title",
        "starts_on",
        "closes_on",
        "publishes_on",
      ])
        form.elements[key].value = issue[key];
    else {
      const today = new Date().toLocaleDateString("sv-SE", {
        timeZone: "Europe/Berlin",
      });
      form.elements.starts_on.value = today;
    }
    form.elements.newsletter_send_time.value = issue?.newsletter_send_time?.slice(0,5) || '18:00';
    form.elements.newsletter_send_time.disabled = filter !== 'newsletter';
    $('#edNewsletterSendTimeField').hidden = filter !== 'newsletter';
    dirty = false;
    $('#edNewsletterStadiumIssueField').hidden = filter !== 'newsletter' || Boolean(issue);
    form.elements.stadiumIssue.disabled = true;
    $("#edIssueDialog").showModal();
    if (filter === 'newsletter' && !issue) {
      const submit = form.querySelector('button[type=submit]');
      submit.disabled = true;
      try {
        await populateStadiumChoices(form.elements.stadiumIssue,issue?.newsletter_settings?.stadiumIssue || '',true);
        submit.disabled = false;
      } catch (error) { $('#edIssueMessage').textContent = error.message; }
    } else form.querySelector('button[type=submit]').disabled = false;
  }
  function hydrateArticle(article) {
    editing = article;
    $("#edDeleteArticle").classList.toggle("hidden", !article?.id || !editorialCanDeleteArticle(article, teams.find(team => team.id === article.team_id)));
    const form = $("#edArticleForm");
    const automatic = Boolean(article?.automatic_sports),linkedEvent=article?.kind==='event'&&article.event_snapshot?.source_kind==='club_event';
    $("#edArticleHeading").textContent = automatic ? 'Sportdaten ansehen' : linkedEvent ? 'Veranstaltung ansehen' : article?.kind === 'coach' ? coachLabel(article) : 'Beitrag bearbeiten';
    for (const key of ['title', 'subtitle', 'author', 'body']) form.elements[key].readOnly = automatic||linkedEvent;
    form.elements.department_id.disabled = automatic||linkedEvent;
    $("#edSaveArticle").classList.toggle('hidden', automatic);
    $("#edApproveArticle").classList.toggle('hidden', automatic);
    for (const key of ["title", "subtitle", "author", "body", "status", "department_id"])
      form.elements[key].value =
        article?.[key] ?? (key === "status" ? "draft" : "");
    articleEditor.load(article?.body_format);
    $("#edApprovalStatus").textContent =
      automatic ? (article.status === 'ready' ? 'Automatisch freigegeben' : 'Datenabruf erforderlich') : statusLabel[article?.status || 'draft'];
    $("#edHistory").disabled = !article?.id;
    $("#edRetryRewrite").classList.toggle(
      "hidden",
      !article?.id || article.kind === "sports" || linkedEvent,
    );
    $("#edSource").textContent = linkedEvent ? [dateLabel(article.event_snapshot.date),article.event_snapshot.end_date&&article.event_snapshot.end_date!==article.event_snapshot.date?'bis '+dateLabel(article.event_snapshot.end_date):'',article.event_snapshot.time,article.event_snapshot.location].filter(Boolean).join(' · ') : article?.source_snapshot
      ? `Datenabruf: ${new Date(article.source_snapshot.fetchedAt).toLocaleString("de-DE")}. Tabelle, letzte Partie und nächste Spiele. Jugend kompakt. ${article.source_snapshot.warning || ""}`
      : "";
    $("#edSaveArticle").textContent = linkedEvent ? "Veranstaltungsdaten aktualisieren" :
      article?.kind === "sports"
        ? "Beitrag speichern"
        : "Speichern & überarbeiten";
    $("#edRewriteHint").textContent = linkedEvent ? "Die Angaben stammen aus der zentralen Veranstaltung. Titel, Beschreibung, Termin, Ort, Bild und Anmeldelink werden dort gepflegt. Änderungen werden beim Öffnen der Ausgabe und vor einer neuen Vorschau übernommen und müssen erneut geprüft werden." :
      article?.status === "waived" ? "Verzicht: Für diesen Trainerbeitrag wird kein weiterer Text erwartet. Er erscheint nicht im Heft. Ein vorhandener Entwurf bleibt erhalten. Zum Bearbeiten den Verzicht aufheben." : automatic ? "Diese Sportübersicht wird automatisch erzeugt und freigegeben. Änderungen erfolgen über „Sportdaten aktualisieren“." : article?.kind === "sports"
        ? "Sportdaten bleiben unverändert durch KI. Der Abruf ersetzt den Beitrag mit einem neuen Quellenstand. Die nächsten Spiele der Aktiven erscheinen auch auf dem Titelblatt."
        : rewriteAvailable
          ? "Beim Speichern werden Rechtschreibung und Lesefluss automatisch verbessert. Das Original bleibt im Verlauf. Überarbeitete Texte stehen anschließend auf „In Prüfung“."
          : "Die KI-Überarbeitung ist noch nicht eingerichtet. Deine Texte werden trotzdem gespeichert; Original und Verlauf bleiben erhalten.";
    const candidates = editorialPersonCandidates(article, people);
    const chosen = article?.people_snapshot || [];
    form.elements.author.readOnly = automatic || linkedEvent || article?.kind !== 'free' && chosen.length > 0;
    $('#edPersonSelection').hidden = Boolean(article && !['board', 'youth', 'coach', 'free'].includes(article.kind));
    const options = [...candidates];
    for (const person of chosen) if (!options.some(candidate => candidate.id === person.person_id)) options.push({ id: person.person_id, display_name: person.name, role: person.role + ' · Zuordnung nicht mehr verfügbar', unavailable: true });
    mountPersonAutocomplete(options, chosen.map(person => person.person_id));
    $('#edGalleryEditor legend').textContent = selected.kind === 'newsletter' ? 'Bilder zum Newsletter-Beitrag' : 'Bildgruppen zum Beitrag';
    $('#edGalleryEditor p').textContent = selected.kind === 'newsletter' ? 'Wähle für jede Bildgruppe ein Titelbild. In der Vorschau öffnet ein Klick darauf die Galerie. In der Mail führt es direkt zur Galerie der veröffentlichten Ausgabe.' : 'Jeder Upload bildet eine eigene Gruppe. Wähle je Gruppe ein Titelbild für die Heftseite. Ein Klick darauf öffnet alle Bilder der Gruppe.';
    editingGalleries = structuredClone(article?.gallery_groups || []);
    $("#edGalleryEditor").hidden = Boolean(article && article.kind !== "free");
    renderGalleryEditor();
    if (!article || article.kind === "free") loadTeamPhotoChoices();
    dirty = false;
    updateApprovalButton();
    wordCount();
  }
  async function loadTeamPhotoChoices() {
    const request = ++teamPhotoRequest;
    teamPhotos = [];
    $('#edTeamPhotoSelect').innerHTML = '<option value="">Mannschaftsbilder werden geladen …</option>';
    $('#edTeamPhotoStatus').textContent = '';
    $('#edTeamPhotoPreview').hidden = true;
    try {
      const result = await call('team_photos');
      if (request !== teamPhotoRequest) return;
      teamPhotos = result.photos || [];
      $('#edTeamPhotoSelect').innerHTML = '<option value="">Bitte Mannschaft auswählen</option>' + teamPhotos.map(photo => `<option value="${esc(photo.team_id)}">${esc(photo.name)}</option>`).join('');
      $('#edTeamPhotoStatus').textContent = teamPhotos.length ? 'Bilder aus der Mannschaftsverwaltung · kein erneuter Upload nötig.' : 'Noch keine Mannschaftsbilder hinterlegt. Lade sie zuerst unter Mitarbeitende → Mannschaften hoch.';
    } catch (error) {
      if (request !== teamPhotoRequest) return;
      $('#edTeamPhotoSelect').innerHTML = '<option value="">Mannschaftsbilder nicht verfügbar</option>';
      $('#edTeamPhotoStatus').textContent = error.message;
    }
  }
  $('#edTeamPhotoSelect').onchange = () => {
    const photo = teamPhotos.find(photo => photo.team_id === $('#edTeamPhotoSelect').value);
    const preview = $('#edTeamPhotoPreview');
    preview.hidden = !photo;
    if (photo) { preview.src = photo.preview_url || photo.photo_url; preview.dataset.photoFull = photo.photo_url; preview.alt = `Mannschaftsbild ${photo.name}`; }
  };
  $('#edAddTeamPhoto').onclick = () => {
    const photo = teamPhotos.find(photo => photo.team_id === $('#edTeamPhotoSelect').value);
    if (!photo) { $('#edTeamPhotoStatus').textContent = 'Bitte zuerst eine Mannschaft auswählen.'; return; }
    if (editingGalleries.length >= 6) { $('#edTeamPhotoStatus').textContent = 'Bis zu sechs Bildgruppen pro Beitrag möglich.'; return; }
    const id = crypto.randomUUID();
    editingGalleries.push({id:crypto.randomUUID(),title:photo.name,cover_id:id,images:[{id,team_id:photo.team_id,alt:`Mannschaftsbild ${photo.name}`,photo_url:photo.photo_url}]});
    dirty = true;
    renderGalleryEditor();
    updateApprovalButton();
    $('#edTeamPhotoStatus').textContent = 'Mannschaftsbild hinzugefügt. Bitte den Beitrag speichern und anschließend freigeben.';
  };
  function renderGalleryEditor() {
    $('#edGalleryGroups').innerHTML = editingGalleries.map((group,index)=>`<section class="ed-gallery-group" data-group="${esc(group.id)}"><div class="toolbar"><label>Gruppentitel<input data-group-title maxlength="180" value="${esc(group.title)}" placeholder="Zum Beispiel: Sommerfest – Spiele"></label><button type="button" class="ghost" data-remove-group>Gruppe entfernen</button></div><div class="ed-gallery-images">${group.images.map(image=>`<div class="ed-gallery-image" data-image="${esc(image.id)}"><img src="${esc(image.dataUrl || image.photo_url || '')}" alt="${esc(image.alt)}"><label><input type="radio" name="gallery-cover-${index}" value="${esc(image.id)}" data-gallery-cover ${group.cover_id===image.id?'checked':''}> Titelbild</label><label>Bildbeschreibung<input data-image-alt maxlength="300" value="${esc(image.alt)}"></label><button type="button" class="ghost" data-remove-image>Bild entfernen</button></div>`).join('')}</div></section>`).join('');
    $('#edGalleryFiles').value='';
  }
  $('#edGalleryGroups').addEventListener('input',event=>{
    const group=editingGalleries.find(g=>g.id===event.target.closest('[data-group]')?.dataset.group);
    if(!group)return;
    if(event.target.matches('[data-group-title]'))group.title=event.target.value;
    if(event.target.matches('[data-gallery-cover]'))group.cover_id=event.target.value;
    if(event.target.matches('[data-image-alt]'))group.images.find(image=>image.id===event.target.closest('[data-image]').dataset.image).alt=event.target.value;
  });
  $('#edGalleryGroups').addEventListener('click',event=>{
    const button=event.target.closest('[data-remove-group],[data-remove-image]');
    if(!button || busy)return;
    const group=editingGalleries.find(g=>g.id===button.closest('[data-group]').dataset.group);
    if(button.hasAttribute('data-remove-group'))editingGalleries=editingGalleries.filter(g=>g!==group);
    else {
      group.images=group.images.filter(image=>image.id!==button.closest('[data-image]').dataset.image);
      if(!group.images.length)editingGalleries=editingGalleries.filter(g=>g!==group);
      else if(!group.images.some(image=>image.id===group.cover_id))group.cover_id=group.images[0].id;
    }
    dirty=true;renderGalleryEditor();updateApprovalButton();
  });
  $('#edGalleryFiles').addEventListener('change',async event=>{
    const files=[...event.target.files];
    if(!files.length)return;
    const form=$('#edArticleForm');lock(form,true);
    $('#edArticleMessage').textContent='Bilder werden vorbereitet …';
    try {
      if(editingGalleries.length>=6 || files.length>20)throw new Error('Bis zu sechs Gruppen mit jeweils höchstens 20 Bildern möglich.');
      const images=[];
      for(const file of files){
        images.push({id:crypto.randomUUID(),alt:file.name.replace(/\.[^.]+$/,''),dataUrl:await editorialUploadJpeg(file)});
      }
      editingGalleries.push({id:crypto.randomUUID(),title:'',cover_id:images[0].id,images});
      dirty=true;renderGalleryEditor();$('#edArticleMessage').textContent='Bildgruppe vorbereitet. Titelbild auswählen und Beitrag speichern.';
    } catch(error){$('#edArticleMessage').textContent=error.message;}
    finally{lock(form,false);updateApprovalButton();event.target.value='';}
  });
  function openArticle(article) {
    if (busy || !canLeaveCover()) return;
    dictation.reset();
    $("#edArticleForm").reset();
    $("#edArticleMessage").textContent = "";
    $("#edRevisionList").innerHTML = "";
    $("#edArticleForm").elements.department_id.innerHTML =
      '<option value="">Vereinsweit / ohne Abteilung</option>' +
      departments
        .map((d) => `<option value="${esc(d.id)}">${esc(d.label)}</option>`)
        .join("");
    hydrateArticle(article);
    $("#edArticleDialog").showModal();
  }
  function wordCount() {
    const field = $("#edArticleForm").elements.body;
    const count = newsletterWordCount(field.value);
    const limit = newsletterDefaults(selected).maxWords;
    const hint = selected.kind === 'newsletter' && !['sports','event'].includes(editing?.kind)
      ? (count > limit ? ` · „Weiterlesen“ nach ${limit} Wörtern` : ` · E-Mail-Limit ${limit} Wörter`) : '';
    const tooLong = field.value.length > field.maxLength;
    $("#edWordCount").textContent = `${count} Wörter · ${field.value.length} Zeichen${tooLong ? " · Bitte auf 30.000 Zeichen kürzen" : hint}`;
    $("#edWordCount").classList.toggle("ed-too-long",tooLong);
  }
  function canLeave() {
    if (!canLeaveCover()) return false;
    if (dictation.active) { dictation.stop(); show("Diktat wird beendet. Bitte danach den Text speichern oder den Editor schließen."); return false; }
    if (busy) {
      show("Bitte den laufenden Speichervorgang abwarten.");
      return false;
    }
    if (dirty && !window.confirm("Ungespeicherte Änderungen verwerfen?"))
      return false;
    dirty = false;
    $("#edArticleDialog").close();
    $("#edIssueDialog").close();
    $("#edEventDialog").close();
    $("#edNewsletterSourceDialog").close();
    return true;
  }
  function lock(form, value) {
    busy = value;
    form
      .querySelectorAll("input,textarea,select,button")
      .forEach((node) => (node.disabled = value));
    if (form.id === "edArticleForm") articleEditor.setLocked(value,editing?.kind === "sports");
  }
  function mountPersonAutocomplete(options, chosenIds) {
    const host = $('#edPersonCandidates');
    const selectedIds = new Set(chosenIds);
    host.innerHTML = `<div class="ed-person-chips" id="edPersonChips"></div><div class="ed-person-combobox"><label for="edPersonSearch">Person suchen oder auswählen</label><input id="edPersonSearch" type="text" role="combobox" aria-autocomplete="list" aria-haspopup="listbox" aria-expanded="false" aria-controls="edPersonList" autocomplete="off" placeholder="Name oder Funktion eingeben …"><div id="edPersonList" role="listbox" aria-label="Personenvorschläge" aria-multiselectable="true" hidden></div></div><p class="small" id="edPersonCount" role="status" aria-live="polite"></p>`;
    const search = $('#edPersonSearch'), list = $('#edPersonList');
    let active = -1, matches = [];
    const normalize = value => String(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('de');
    const close = () => { list.hidden = true; search.setAttribute('aria-expanded','false'); search.removeAttribute('aria-activedescendant'); active = -1; };
    const highlight = () => {
      list.querySelectorAll('[role="option"]').forEach((option,index) => option.classList.toggle('active',index === active));
      if (active >= 0) { search.setAttribute('aria-activedescendant',`edPersonOption${active}`); list.children[active]?.scrollIntoView({block:'nearest'}); }
      else search.removeAttribute('aria-activedescendant');
    };
    const renderList = () => {
      const terms = normalize(search.value).split(/\s+/).filter(Boolean);
      matches = options.filter(person => terms.every(term => normalize(person.display_name + ' ' + person.role).includes(term)));
      list.innerHTML = matches.map((person,index) => `<div role="option" id="edPersonOption${index}" data-person-index="${index}" aria-selected="${selectedIds.has(person.id)}" aria-disabled="${!selectedIds.has(person.id) && (selectedIds.size >= 4 || person.unavailable) ? 'true' : 'false'}"><span aria-hidden="true">${selectedIds.has(person.id) ? '✓' : '+'}</span><span><strong>${esc(person.display_name)}</strong><small>${esc(person.role)}${person.photo_url || person.has_photo ? '' : ' · Kein Bild hinterlegt'}</small></span></div>`).join('') || '<p class="small">Keine passende Person gefunden.</p>';
      list.hidden = false;
      search.setAttribute('aria-expanded','true');
      active = -1; highlight();
    };
    const renderChips = () => {
      $('#edPersonChips').innerHTML = options.filter(person => selectedIds.has(person.id)).map(person => `<span class="ed-person-chip"><input type="checkbox" name="person_ids" value="${esc(person.id)}" checked hidden><span>${esc(person.display_name)}</span><button type="button" class="ghost" data-remove-person="${esc(person.id)}" aria-label="${esc(person.display_name)} entfernen">×</button></span>`).join('');
      $('#edPersonCount').textContent = `${selectedIds.size} von 4 Personen ausgewählt.`;
    };
    const changed = () => {
      renderChips();
      host.dispatchEvent(new Event('change',{bubbles:true}));
      host.dispatchEvent(new Event('input',{bubbles:true}));
    };
    const choose = index => {
      const person = matches[index];
      if (!person) return;
      if (selectedIds.has(person.id)) selectedIds.delete(person.id);
      else if (selectedIds.size < 4 && !person.unavailable) selectedIds.add(person.id);
      else return;
      changed(); search.value = ''; close(); search.focus(); close();
    };
    search.onfocus = renderList;
    search.onclick = () => { if (list.hidden) renderList(); };
    search.oninput = event => { event.stopPropagation(); renderList(); };
    search.onkeydown = event => {
      if (event.key === 'Escape' && !list.hidden) { event.preventDefault(); event.stopPropagation(); close(); }
      else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault(); if (list.hidden) renderList();
        active = matches.length ? active < 0 ? (event.key === 'ArrowDown' ? 0 : matches.length - 1) : (active + (event.key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length : -1; highlight();
      } else if (event.key === 'Enter') { event.preventDefault(); if (!list.hidden && active >= 0) choose(active); }
      else if (event.key === 'Tab') close();
    };
    list.onmousedown = event => event.preventDefault();
    list.onclick = event => { const option = event.target.closest('[data-person-index]'); if (option) choose(Number(option.dataset.personIndex)); };
    host.onclick = event => {
      const remove = event.target.closest('[data-remove-person]');
      if (remove) { selectedIds.delete(remove.dataset.removePerson); changed(); search.focus(); close(); }
    };
    host.onfocusout = event => { if (!host.contains(event.relatedTarget)) close(); };
    renderChips();
  }
  $("#edIssueForm").oninput = () => (dirty = true);
  $("#edArticleForm").oninput = () => {
    dirty = true;
    updateApprovalButton();
    wordCount();
  };
  $('#edPersonCandidates').onchange = () => {
    if (!editing || editing.kind === 'free') return;
    const ids = [...$('#edPersonCandidates').querySelectorAll('input:checked')].map(input => input.value);
    const names = ids.map(id => people.find(person => person.id === id)?.display_name).filter(Boolean);
    $('#edArticleForm').elements.author.value = names.join(' & ');
    $('#edArticleForm').elements.author.readOnly = ids.length > 0;
  };
  $("#edArticleClose").onclick = canLeave;
  $("#edIssueClose").onclick = canLeave;
  $("#edNewsletterSourceClose").onclick = canLeave;
  for (const dialog of [$("#edArticleDialog"), $("#edIssueDialog"), $("#edNewsletterSourceDialog")])
    dialog.addEventListener("cancel", (event) => {
      event.preventDefault();
      canLeave();
    });
  window.addEventListener("beforeunload", (event) => {
    if (dirty || busy) {
      event.preventDefault();
      event.returnValue = "";
    }
  });
  $("#edIssueForm").onsubmit = async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const payload = Object.fromEntries(new FormData(form));
    payload.kind = editingIssue?.kind || filter;
    if (
      payload.starts_on > payload.closes_on ||
      payload.closes_on > payload.publishes_on
    ) {
      $("#edIssueMessage").textContent =
        "Bitte Start, Schluss und Erscheinung in dieser Reihenfolge angeben.";
      return;
    }
    lock(form, true);
    $("#edIssueMessage").textContent = "Ausgabe wird gespeichert …";
    try {
      const result = await call("save_issue", {
        ...payload,
        id: editingIssue?.id,
        version: editingIssue?.version,
      });
      dirty = false;
      selected = result.issue;
      if (!editingIssue) onIssueChange({kind:filter,issueId:selected.id});
      month = selected.publishes_on.slice(0, 7);
      $("#edIssueDialog").close();
      lock(form, false);
      await refresh();
      show("Ausgabe gespeichert.");
    } catch (error) {
      $("#edIssueMessage").textContent = error.message;
    } finally {
      lock(form, false);
      form.elements.kind.disabled = Boolean(editingIssue);
    }
  };
  $("#edArticleForm").onsubmit = async (event) => {
    event.preventDefault();
    if (editing?.automatic_sports || editing?.status === "waived") return;
    const form = event.currentTarget;
    const payload = Object.fromEntries(new FormData(form));
    if (payload.body.length > form.elements.body.maxLength) {
      $("#edArticleMessage").textContent = "Bitte den Beitrag auf höchstens 30.000 Zeichen kürzen.";
      return;
    }
    payload.body_format = editing?.kind === 'sports' ? [] : articleEditor.format;
    if (!editing || editing.kind === "free") payload.gallery_groups = editingGalleries;
    payload.person_ids = new FormData(form).getAll('person_ids');
    payload.rewrite = event.submitter?.dataset.rewrite === "true";
    if (dirty || payload.rewrite) payload.status = "review";
    lock(form, true);
    $("#edArticleMessage").textContent =
      "Text wird gespeichert und gegebenenfalls überarbeitet …";
    try {
      const result = await call("save_article", {
        ...payload,
        id: editing?.id,
        version: editing?.version,
        issueId: selected.id,
      });
      hydrateArticle(result.article);
      articles = articles
        .filter((a) => a.id !== result.article.id)
        .concat(result.article)
        .sort((a, b) => a.position - b.position);
      await refresh();
      $("#edArticleMessage").textContent =
        result.warning ||
        (result.rewritten
          ? "Gespeichert und sprachlich überarbeitet. Das Original ist im Verlauf erhalten."
          : "Beitrag gespeichert.");
    } catch (error) {
      $("#edArticleMessage").textContent = error.message;
    } finally {
      lock(form, false);
      $("#edHistory").disabled = !editing?.id;
      updateApprovalButton();
    }
  };
  $("#edHistory").onclick = async () => {
    try {
      const { revisions } = await call("revisions", { id: editing.id });
      $("#edRevisionList").innerHTML =
        `<details open><summary>Original der aktuellen Fassung</summary><pre>${esc(editing.original_body)}</pre></details>` +
        revisions
          .map(
            (r) =>
              `<details><summary>Version ${r.version} · ${new Date(r.created_at).toLocaleString("de-DE")}</summary>${r.snapshot.subtitle ? `<p><strong>${esc(r.snapshot.subtitle)}</strong></p>` : ''}${r.snapshot.body_format?.length ? '<div class="ed-version">' + editorialBodyHtml(editorialBlocks(r.snapshot.body,r.snapshot.body_format),esc) + '</div>' : '<pre>' + esc(r.snapshot.body) + '</pre>'}</details>`,
          )
          .join("");
    } catch (error) {
      $("#edArticleMessage").textContent = error.message;
    }
  };
  async function refreshSports() {
    if (busy || !canLeaveCover()) return;
    let sports = articles.filter((a) => a.kind === "sports");
    if (
      sports.some((a) => a.body) &&
      !window.confirm(
        "Sportdaten für die Aktiven und A–D-Jugend mit aktuellen Tabellen, letzter Partie und nächsten Spielen neu erzeugen? Bisherige Texte bleiben im Verlauf. Alle Sportdaten werden bei erfolgreichem Abruf automatisch freigegeben.",
      )
    )
      return;
    busy = true;
    root
      .querySelectorAll("button")
      .forEach((button) => (button.disabled = true));
    $("#edCoverSettingsForm")?.querySelectorAll("input,button").forEach(node => node.disabled = true);
    const warnings = [];
    try {
      const prepared = await call("prepare_sports", { issueId: selected.id });
      sports = prepared.articles;
      for (let index = 0; index < sports.length; index++) {
        const article = sports[index];
        $("#edSportsMessage").textContent =
          `Sportdaten ${index + 1}/${sports.length}: ${article.title}`;
        try {
          const result = await call("sports", {
            id: article.id,
            version: article.version,
          });
          articles = articles.map((a) =>
            a.id === article.id ? result.article : a,
          );
          if (result.warning)
            warnings.push(`${article.title}: ${result.warning}`);
        } catch (error) {
          warnings.push(`${article.title}: ${error.message}`);
        }
      }
    } catch (error) {
      warnings.push(error.message);
    } finally {
      busy = false;
      root
        .querySelectorAll("button")
        .forEach((button) => (button.disabled = false));
      await refresh();
      $("#edSportsMessage").textContent = warnings.length
        ? `Abruf beendet. ${warnings.join(" · ")}`
        : "Tabellen, letzte Partien und nächste Spiele aktualisiert und automatisch freigegeben.";
    }
  }
  function updateApprovalButton() {
    const waived = editing?.status === 'waived';
    $('#edHistory').disabled = busy || !editing?.id;
    $('#edDictation').hidden = waived || $('#edArticleForm').elements.body.readOnly;
    dictation.setEnabled(!editing?.automatic_sports && !waived && (!busy || dictation.active));
    $('#edWaiveArticle').classList.toggle('hidden', editing?.kind !== 'coach');
    $('#edWaiveArticle').textContent = waived ? 'Verzicht aufheben' : 'Verzicht';
    $('#edWaiveArticle').disabled = busy || dirty || !editing?.id;
    $('#edWaiveArticle').title = dirty ? 'Bitte Änderungen zuerst speichern.' : 'Für dieses Grußwort wird kein weiterer Text erwartet; es erscheint nicht im Heft.';
    if (editing?.kind === 'coach') {
      for (const key of ['title', 'subtitle', 'body']) $('#edArticleForm').elements[key].readOnly = waived;
      $('#edArticleForm').elements.author.readOnly = waived || Boolean(editing.people_snapshot?.length);
      $('#edArticleForm').elements.department_id.disabled = busy || waived;
      $('#edPersonSelection').disabled = busy || waived;
      for (const selector of ['#edSaveArticle','#edRetryRewrite','#edApproveArticle']) $(selector).classList.toggle('hidden', waived);
    } else $('#edPersonSelection').disabled = false;

    articleEditor.setLocked(busy,editing?.kind === "sports");
    $("#edApproveArticle").disabled =
      busy ||
      editing?.automatic_sports ||
      dirty ||
      !editing?.id ||
      !editing.body.trim() ||
      editing.status === "ready" ||
      waived;
    $("#edApproveArticle").textContent =
      editing?.status === "ready" && !dirty
        ? "✓ Freigegeben"
        : "Beitrag freigeben";
    $("#edApproveArticle").title = dirty
      ? "Bitte Änderungen zuerst speichern und die Fassung prüfen."
      : "";
  }
  $('#edWaiveArticle').onclick = async () => {
    if (busy || dirty || editing?.kind !== 'coach') return;
    const form = $('#edArticleForm');
    lock(form, true);
    try {
      const result = await call('waive_article', {id: editing.id, version: editing.version, waived: editing.status !== 'waived'});
      hydrateArticle(result.article);
      await refresh();
      $('#edArticleMessage').textContent = result.article.status === 'waived'
        ? 'Verzicht gespeichert. Der Beitrag ist erledigt und erscheint nicht im Heft.'
        : 'Verzicht aufgehoben. Der Beitrag wartet wieder auf Bearbeitung und Freigabe.';
    } catch (error) { $('#edArticleMessage').textContent = error.message; }
    finally { lock(form, false); updateApprovalButton(); }
  };
  $("#edApproveArticle").onclick = async () => {
    if (dirty || !editing || editing.automatic_sports || editing.status === "waived") return;
    const form = $("#edArticleForm");
    lock(form, true);
    try {
      const result = await call("approve_article", {
        id: editing.id,
        version: editing.version,
      });
      hydrateArticle(result.article);
      await refresh();
      $("#edArticleMessage").textContent =
        "Diese Fassung ist freigegeben. Weitere Änderungen erfordern eine neue Freigabe.";
    } catch (error) {
      $("#edArticleMessage").textContent = error.message;
    } finally {
      lock(form, false);
      updateApprovalButton();
    }
  };
  $("#edDeleteArticle").onclick = async () => {
    if (
      busy || !editing?.id || !editorialCanDeleteArticle(editing, teams.find(team => team.id === editing.team_id)) ||
      !window.confirm(
        `„${editing.title}“ aus dem Entwurf löschen? Der Beitrag und sein Verlauf werden entfernt${editing.kind === "event" ? ", ebenso die Ankündigung auf dem Cover" : ""}. Eine bereits veröffentlichte Ausgabe bleibt unverändert.`,
      )
    )
      return;
    const form = $("#edArticleForm");
    lock(form, true);
    try {
      await call("delete_article", { id: editing.id, version: editing.version });
      dictation.reset();
      editing = null;
      editingGalleries = [];
      dirty = false;
      $("#edArticleDialog").close();
      await refresh();
    } catch (error) {
      $("#edArticleMessage").textContent = error.message;
    } finally {
      lock(form, false);
      updateApprovalButton();
    }
  };
  let eventChoices = [],
    previewUrl = null,
    previewLoading = false;
  $("#edEventForm").oninput = () => (dirty = true);
  $("#edEventClose").onclick = canLeave;
  $("#edEventDialog").addEventListener("cancel", (event) => {
    event.preventDefault();
    canLeave();
  });
  $("#edEventSource").onchange = (event) => {
    const selectedEvent = eventChoices.find(
      (item) => item.source_id === event.target.value,
    );
    const form = $("#edEventForm");
    for (const name of ["title", "date", "end_date", "time", "location", "description"])
      form.elements[name].value = selectedEvent?.[name] || "";
    form.elements.category.value = selectedEvent?.category || "auto";
    for(const name of ['title','date','end_date','time','location','description'])form.elements[name].readOnly=selectedEvent?.source_kind==='club_event';
    form.elements.description.required=selectedEvent?.source_kind!=='club_event';
    form.elements.category.disabled=selectedEvent?.source_kind==='club_event';
    dirty = true;
  };
  $("#edEventForm").onsubmit = async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const values = {
      ...Object.fromEntries(new FormData(form)),
      source_id: $("#edEventSource").value || null,
      source_kind: eventChoices.find(item=>item.source_id===$('#edEventSource').value)?.source_kind,
    };
    lock(form, true);
    try {
      await call("add_event", { issueId: selected.id, event: values });
      dirty = false;
      $("#edEventDialog").close();
      await refresh();
      show(
        "Veranstaltung aufgenommen. Bitte den zugehörigen Beitrag prüfen und freigeben.",
      );
    } catch (error) {
      $("#edEventMessage").textContent = error.message;
    } finally {
      lock(form, false);
    }
  };
  function setPreviewProgress(message) {
    const wasLoading = previewLoading;
    previewLoading = Boolean(message);
    $('#edPreviewLoading').hidden = !previewLoading;
    $('#edPreviewProgress').textContent = message;
    $('#edPreviewClose').disabled = previewLoading;
    const frame = $('#edMagazineFrame');
    frame.style.visibility = previewLoading ? 'hidden' : '';
    frame.inert = previewLoading;
    frame.setAttribute('aria-busy', String(previewLoading));
    if (wasLoading && !previewLoading && $('#edPreviewDialog').open)
      $('#edPreviewClose').focus({preventScroll:true});
  }
  async function previewProgress(message) {
    setPreviewProgress(message);
    // Give the browser time to paint the status before building the reader.
    await new Promise(resolve => setTimeout(resolve, 0));
  }
  function loadPreviewFrame(url) {
    return loadEditorialPreviewFrame($('#edMagazineFrame'), url, {readerReady: selected.kind === 'stadium'});
  }
  function closePreview() {
    if (previewLoading) return;
    $("#edPreviewDialog").close();
    $("#edMagazineFrame").removeAttribute("src");
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      previewUrl = null;
    }
  }
  $("#edPreviewClose").onclick = closePreview;
  $("#edPreviewDialog").addEventListener("cancel", (event) => {
    event.preventDefault();
    closePreview();
  });
  function wirePublicationActions() {
    $("#edAddEvent").onclick = async () => {
      if (busy || !canLeaveCover()) return;
      const form = $("#edEventForm");
      form.reset();
      for(const name of ['title','date','end_date','time','location','description'])form.elements[name].readOnly=false;
      form.elements.description.required=true;form.elements.category.disabled=false;
      const newsletter = selected.kind === 'newsletter';
      $('#edEventHeading').textContent = newsletter ? 'Veranstaltung in den Newsletter aufnehmen' : 'Veranstaltung ins Heft aufnehmen';
      form.elements.description.closest('label').firstChild.textContent = newsletter ? 'Beschreibung im Newsletter' : 'Beschreibung im Heft';
      form.querySelector('p.small').textContent = newsletter
        ? 'Termine erscheinen im kompakten Einschub nach dem Grußwort, getrennt nach Vereinsveranstaltungen, Flohmärkten und Sportevents. Den Ausblick und einzelne Kalendertermine stellst du unter „Redaktion“ ein. Für mehrtägige Events kannst du ein Enddatum angeben. Ein eigenes Bild wird klein rechts angezeigt; ohne Bild entfällt die Bildspalte. Der Beitrag muss anschließend freigegeben werden.'
        : 'Der Termin erscheint als eigener Beitrag im Heft und lässt sich in der Titelblatt-Karte für das Cover auswählen. Bitte bei wiederkehrenden Stories das gewünschte Veranstaltungsdatum prüfen. Der Beitrag muss anschließend freigegeben werden.';
      $("#edEventMessage").textContent = "";
      dirty = false;
      $("#edEventDialog").showModal();
      try {
        const result = await call("events");
        eventChoices = result.events;
        $("#edEventSource").innerHTML =
          '<option value="">Eigene Veranstaltung</option>' +
          eventChoices
            .map(
              (item) =>
                `<option value="${esc(item.source_id)}">${esc(item.title)} · ${dateLabel(item.date)}${item.recurring ? " · wiederkehrend" : ""}</option>`,
            )
            .join("");
      } catch (error) {
        $("#edEventMessage").textContent =
          "Vorhandene Termine konnten nicht geladen werden. Eigene Veranstaltungen können weiterhin angelegt werden.";
      }
    };
    if ($('#edCoverFile')) $('#edCoverFile').onchange = () => {
      $('#edSaveCoverImage').textContent = $('#edCoverFile').files.length ? 'Titelbild & Bildangaben speichern' : selected.cover_path || selected.cover_url ? 'Bildangaben speichern' : 'Titelbild speichern';
    };
    if ($("#edCoverForm"))
      $("#edCoverForm").onsubmit = async (event) => {
        event.preventDefault();
        if (busy || !canLeaveCover()) return;
        const form = event.currentTarget,
          file = $("#edCoverFile").files[0];
        if (file && (
          !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
          file.size > 5 * 1024 * 1024
        )) {
          $("#edCoverMessage").textContent =
            "Bitte JPG, PNG oder WebP bis 5 MB auswählen.";
          return;
        }
        const fields = Object.fromEntries(new FormData(form));
        lock(form, true);
        try {
          const dataUrl = file ? await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = () =>
              reject(new Error("Bild konnte nicht gelesen werden."));
            reader.readAsDataURL(file);
          }) : undefined;
          await call("cover", {
            issueId: selected.id,
            version: selected.version,
            dataUrl,
            alt: fields.alt,
            credit: fields.credit,
          });
          await refresh();
          $("#edCoverMessage").textContent = file ? "Titelbild und Bildangaben gespeichert." : "Bildbeschreibung und Bildnachweis gespeichert.";
          show($("#edCoverMessage").textContent);
        } catch (error) {
          $("#edCoverMessage").textContent = error.message;
        } finally {
          lock(form, false);
        }
      };
    $("#edPreviewIssue").onclick = async () => {
      if (busy || !canLeaveCover()) return;
      busy = true;
      $("#edPreviewIssue").disabled = true;
      const newsletter = selected.kind === 'newsletter';
      try {
        $('#edPreviewHeading').textContent = newsletter ? 'Newsletter · E-Mail-Entwurf' : 'Heftvorschau · Entwurf';
        setPreviewProgress(newsletter ? 'Newsletterdaten und Beiträge werden geladen …' : 'Heftdaten und Beiträge werden geladen …');
        $('#edPreviewDialog').showModal();
        const result = await call("preview_issue", {
          issueId: selected.id,
          version: selected.version,
        });
        await previewProgress(newsletter ? 'E-Mail-Vorschau wird aufgebaut …' : 'Heftseiten werden aufgebaut …');
        const html = newsletter ? (await newsletterMail(result.snapshot)).html : suitePhotoPreviewHtml(renderEditorialMagazine(result.snapshot, true));
        $('#edMagazineFrame').title = newsletter ? 'Newsletter als E-Mail ansehen' : 'Stadionheft vor Veröffentlichung ansehen';
        $('#edMagazineFrame').setAttribute('sandbox', newsletter ? 'allow-same-origin allow-popups allow-popups-to-escape-sandbox' : 'allow-scripts allow-popups allow-popups-to-escape-sandbox');
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        previewUrl = URL.createObjectURL(
          new Blob([html], { type: "text/html" }),
        );
        await previewProgress('Vorschau und Bilder werden geladen …');
        await loadPreviewFrame(previewUrl);
        await previewProgress('Freigabestatus wird aktualisiert …');
        await refresh();
        setPreviewProgress('');
      } catch (error) {
        setPreviewProgress('');
        closePreview();
        show(error.message, true);
      } finally {
        busy = false;
        if ($("#edPreviewIssue")) $("#edPreviewIssue").disabled = false;
      }
    };
    if ($("#edPublishIssue"))
      $("#edPublishIssue").onclick = async () => {
        if (busy || !canLeaveCover()) return;
        if (
          !window.confirm(
            "Diese geprüfte Heftfassung jetzt veröffentlichen? Die Ausgabe ist anschließend über ihren Leselink erreichbar.",
          )
        )
          return;
        busy = true;
        $("#edPublishIssue").disabled = true;
        try {
          const result = await call("publish_issue", {
            issueId: selected.id,
            version: selected.version,
          });
          await refresh();
          show(
            result.demo
              ? "Heft lokal in der Vorschau veröffentlicht."
              : "Heft veröffentlicht. Der Leselink ist jetzt verfügbar.",
          );
        } catch (error) {
          show(error.message, true);
        } finally {
          busy = false;
          detail();
        }
      };
  }

  $("#edNewIssue").onclick = () => openIssue();
  function moveMonth(delta) {
    const date = new Date(`${month}-01T12:00:00Z`);
    date.setUTCMonth(date.getUTCMonth() + delta);
    month = date.toISOString().slice(0, 7);
    calendar();
  }
  $("#edPrev").onclick = () => moveMonth(-1);
  $("#edNext").onclick = () => moveMonth(1);
  $("#edToday").onclick = () => {
    month = new Date()
      .toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" })
      .slice(0, 7);
    calendar();
  };
  workspaceHeading();
  calendar();
  return {
    canLeave,
    get selectedIssueId() { return selected?.id || null; },
    async open({kind = filter, issueId} = {}) {
      if (busy || !canLeaveCover() || !['stadium','newsletter'].includes(kind)) return;
      let preferredId = issueId || selected?.id;
      if (kind !== filter) {
        views[filter] = {month, selectedId:selected?.id};
        filter = kind;
        preferredId = issueId || views[kind]?.selectedId;
        month = views[kind]?.month || new Date().toLocaleDateString('sv-SE', {timeZone:'Europe/Berlin'}).slice(0,7);
        selectionRequest++;
        selected = null;
        articles = [];
        $('#edDetail').innerHTML = '<p class="empty" role="status">Ausgaben werden geladen …</p>';
      }
      workspaceHeading();
      calendar();
      issueList();
      try {
        await refresh(preferredId);
      } catch (error) {
        if (kind !== filter) return;
        show(`${kindLabel(filter)} konnte nicht geladen werden: ${error.message}`, true);
        $('#edDetail').textContent = `${kindLabel(filter)} konnte nicht geladen werden. Bitte versuche es erneut.`;
        if (!loaded)
          $("#edIssues").textContent =
            `${kindLabel(filter)} ist noch nicht verfügbar. Bitte wende dich an die Administration.`;
      }
    },
  };
}
