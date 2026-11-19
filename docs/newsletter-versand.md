# Newsletter freigeben und zeitgesteuert versenden

Eine Newsletter-Ausgabe hat neben den Beitragsfreigaben eine eigene Versandfreigabe. Beim Anlegen oder unter **Planung & Termine** werden Erscheinungsdatum und Versandzeit gespeichert. Die Zeitzone ist **Europe/Berlin**; Sommer- und Winterzeit werden berücksichtigt. Für vorhandene Ausgaben wird 18:00 Uhr vorbelegt. Ein vergangener Termin muss vor der Freigabe geändert werden.

1. Beiträge fertigstellen und einzeln freigeben.
2. Die aktuelle E-Mail-Vorschau öffnen und prüfen.
3. **Zum Versand freigeben** öffnen. Betreff, Ausgabe, Versandtermin und Empfänger prüfen.
4. Exakt **FREIGABE** eingeben und verbindlich bestätigen.
5. Die Ausgabe erhält den Status **Freigegeben · Versand geplant**. **Freigabe zurücknehmen** stoppt sie, solange die Übergabe noch nicht begonnen hat.

Es werden aktuell ausschließlich Testmails an **jerome.ernsberger@gmail.com** gesendet. Diese Adresse ist sowohl in der Datenbank als auch im Worker fest eingeschränkt; weder Formularfelder noch Resend-Segmente können den Empfängerkreis erweitern. Der Abmeldelink in diesen Testmails öffnet die unverbindliche Abmeldevorschau. Für einen späteren echten Verteiler sind eine eigene Erweiterung und eine ausdrückliche Umstellung erforderlich.

Die Freigabe friert Betreff, HTML, Textalternative, Absender und Lesefassung ein. Ändert jemand die Ausgabe oder einen Beitrag vor dem Versand, wird der Auftrag storniert. Danach müssen Vorschau und Freigabe wiederholt werden. Im laufenden oder unklaren Versand werden weitere Bearbeitungen vorübergehend abgewiesen.

Ein eigener Cron-Job prüft jede Minute auf fällige, ausdrücklich freigegebene Aufträge. Die Edge Function `newsletter-delivery` übergibt die gespeicherte Fassung an Resend. Der tatsächliche Versand beginnt beim nächsten Cron-Lauf nach dem Termin. Die Lesefassung wird vor der Übergabe erreichbar; erst die bestätigte Annahme durch Resend setzt den Versandstatus und verschiebt die Ausgabe ins veröffentlichte Archiv. **An Resend übergeben** bestätigt die Annahme durch den Anbieter, nicht die Zustellung im Posteingang.

Parallele Worker reservieren einen Auftrag nur einmal. Wiederholungen verwenden dieselbe Resend-Idempotenzkennung und denselben Inhalt. Nach acht Fehlern oder nach 23 Stunden seit dem ersten Versuch wird der Status **Versandstatus bitte prüfen** gesetzt. Dann vor weiteren Schritten in Resend prüfen, ob die Mail angenommen wurde. Es gibt keinen automatischen Neuversand mit einer anderen Kennung. Bereits übergebene Ausgaben lassen sich nicht erneut freigeben oder löschen.

Die Migration plant keine vorhandenen Ausgaben ein. Das frühere **Als veröffentlicht markieren** löst keinen Versand aus und ist als Browseraktion durch die ausdrückliche Versandfreigabe ersetzt. HTML-/Textexporte bleiben verfügbar.

Serverkonfiguration: `RESEND_API_KEY`, optional `NEWSLETTER_FROM` (sonst bestehender Absender `BSV Nordstern Radolfzell <info@bsvnordstern.de>`), `SOCIAL_WORKER_CRON_SECRET` und der entsprechende Vault-Eintrag `social_worker_cron_secret`. Browser haben keinen direkten Zugriff auf Versandaufträge oder Versand-RPCs; die Admin-API prüft die aktuelle Redaktionsberechtigung, der Worker den Cron-Schlüssel. Es sind keine zusätzlichen Resend-Broadcasts oder Verteileränderungen nötig.

Validierung ohne echte E-Mails:

```sh
node --test tests/newsletter-delivery.test.mjs
node scripts/test-newsletter-db.mjs
npx --yes deno@2.9.6 test --no-check --allow-read --allow-env tests/editorial-api.test.ts
```

Die Datenbankprüfung verwendet einen isolierten PostgreSQL-Container; die Worker-Tests simulieren Resend. Die lokale Browservorschau speichert Freigaben nur im Browser und besitzt keinen Versand-Worker.

## Sofortversand und Versandprotokoll

Zusätzlich zur Terminfreigabe gibt es **VERSENDEN**. Der Dialog nennt Ausgabe, Betreff und den einzigen Testempfänger. Erst die exakte Eingabe **VERSENDEN** und die erneute Bestätigung starten die unmittelbare Übergabe an Resend. Beiträge und aktuelle Vorschau müssen weiterhin geprüft sein. Das geplante Erscheinungsdatum darf dabei bereits vergangen sein; es wird durch den Sofortversand nicht geändert.

Bei einer bereits eingeplanten Ausgabe zieht die Aktion denselben Versandauftrag vor. Gespeicherte E-Mail und Idempotenzkennung bleiben erhalten. Die API reserviert und übergibt ausschließlich diese bestätigte Ausgabe sofort; sie wartet nicht auf den nächsten Cron-Lauf und verarbeitet dabei keine fremden Newsletter. Bereits laufende oder übergebene Aufträge können nicht ein zweites Mal gestartet werden.

Das **Versandprotokoll** bleibt bei der Ausgabe gespeichert und zeigt Bestätigung, Versandversuche, Fehler und die bestätigte Resend-Annahme mit Datum/Uhrzeit, Fassung, Versandart, Empfänger und Resend-ID. **Protokoll aktualisieren** lädt auch spätere Ergebnisse des Terminversands oder einer Wiederholung. Logeinträge lassen sich weder aus dem Browser noch durch normale Service-Updates verändern oder löschen. „An Resend übergeben“ bestätigt die Annahme durch den Anbieter; eine Zustellbestätigung ist damit nicht verbunden.
