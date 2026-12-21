# Newsletter versenden

In der [Newsletter-Übersicht](https://suite.bsvnordstern.de/redaktion/newsletter) zeigt **Aktive Abonnenten** den letzten Stand der Nordstern Post in Berliner Zeit. Beim Öffnen oder Aktualisieren zählt die Suite jede aktive Adresse im [Resend-Segment Nordstern Post](https://resend.com/docs/api-reference/segments/list-segment-contacts) einmal. Bei einem Fehler erscheint „Zurzeit nicht verfügbar“. Die Adressliste der Abonnenten bleibt auf dem Server.

## Freigabe und Zeitpunkt

1. Unter **Planung bearbeiten** Datum und Uhrzeit für **Europe/Berlin** speichern. Der Termin alleine löst keinen Versand aus.
2. Alle sichtbaren Beiträge freigeben. **E-Mail vorab ansehen** öffnen und die aktuelle Fassung prüfen.
3. **Zum Versand freigeben** wählen. Ausgabe, Betreff, Termin und Empfänger prüfen. **FREIGABE** eingeben und bestätigen.

**Der Termin liegt in der Zukunft.** Die Suite speichert die geprüfte Fassung. Der Versanddienst prüft jede Minute auf fällige Aufträge. **Freigabe zurücknehmen** stoppt die Planung vor Beginn der Übergabe. Änderungen an der Ausgabe heben eine noch ausstehende Freigabe auf.

**Der Termin ist erreicht oder vorbei.** Die Suite zeigt einen Countdown von 15 bis 0 Sekunden. Erst bei null übermittelt der Browser die endgültige Freigabe und startet den Versand. **Abbrechen**, Escape oder das Schließen der Seite vor Ablauf lassen die Ausgabe ohne Auftrag. Bei einer unterbrochenen Verbindung den Status im Versandprotokoll prüfen. Die Zeitprüfung erfolgt auf dem Server. Nach zwei Minuten verfällt eine unterbrochene Bestätigung.

**Manuell versenden.** Für einen sofortigen Versand **VERSENDEN** wählen, **VERSENDEN** eingeben und bestätigen. Das funktioniert auch nach einem abgebrochenen Countdown. Ein bereits geplanter Versand wird mit derselben Fassung vorgezogen. Der ursprüngliche Planungstermin bleibt erhalten.

## Empfänger

Alle drei Wege verwenden denselben Verteiler. Der [Resend-Broadcast](https://resend.com/docs/api-reference/broadcasts/create-broadcast) geht an die aktiven Abonnenten der Nordstern Post und enthält den persönlichen [Abmeldelink](newsletter-abmeldung.md). Die vier Mitglieder der Redaktion gehören zu jeder Ausgabe.

- jerome.ernsberger@gmail.com
- Ole.Schmal@bsvnordstern.de
- socialmedia@bsvnordstern.de
- Julian.Kemmer@bsvnordstern.de

Wer bereits aktiv abonniert hat, bekommt die Ausgabe über das Abonnement. Die übrigen Redaktionsadressen erhalten jeweils eine eigene interne Kopie mit dem Hinweis „Redaktionskopie der Nordstern Post“. Sie werden dazu keinem Abo hinzugefügt. Die Zahl der aktiven Abonnenten enthält keine zusätzlichen Redaktionskopien.

## Versandprotokoll und Wiederholungen

Die Liste im **Versandprotokoll** unterscheidet frühere Tests vom Abonnentenversand. Frühere Testfreigaben lösen keinen Abonnentenversand aus. Im Protokoll stehen der Zeitpunkt, die Fassung, die Versandart und der Status. **An Resend übergeben** bestätigt die Annahme durch den Anbieter. Die Zustellung in den Posteingang ist damit noch offen.

Der Versanddienst reserviert den Auftrag, veröffentlicht die Lesefassung und speichert vor der ersten Übergabe die Entwurfs-ID des Broadcasts sowie die zusätzlichen Redaktionsadressen. Bei einer Wiederholung prüft er den [Status desselben Broadcasts](https://resend.com/docs/api-reference/broadcasts/get-broadcast). Nur ein passender Entwurf wird zum Versand eingereicht. Die [Redaktionskopien](https://resend.com/docs/api-reference/emails/send-batch-emails) verwenden bei Wiederholungen denselben [Idempotenzschlüssel](https://resend.com/docs/dashboard/emails/idempotency-keys). Nach acht Fehlern oder spätestens beim nächsten Versuch ab 23 Stunden seit dem ersten Versuch wechselt der Status zu **Versandstatus bitte prüfen**. Vor weiteren Schritten die Annahme in Resend prüfen.

## An neue Abonnenten senden

1. Unter **Redaktion → Newsletter → Veröffentlichte Newsletter** eine bereits an Abonnenten versendete Ausgabe öffnen. Die Funktion ist auch für ältere Ausgaben mit gespeicherter Broadcast-ID verfügbar.
2. **An neue Abonnenten senden** öffnet die Prüfung. Sie zeigt den ursprünglichen Betreff, die Fassung, den Versandzeitpunkt und die Anzahl neuer Empfänger. Schließen beendet die Prüfung ohne Versand.
3. Die Auswahl prüfen, **NACHSENDEN** eingeben und **Jetzt nachsenden** wählen. Hat sich die Auswahl inzwischen geändert, die Prüfung erneut öffnen. Bei null neuen Empfängern entfällt die Bestätigung.

Die Suite vergleicht die [aktiven Segmentkontakte](https://resend.com/docs/api-reference/segments/list-segment-contacts) mit den [Resend-Empfängerereignissen](https://resend.com/docs/api-reference/broadcasts/list-broadcast-recipients) des Erstversands und den bisherigen Nachsendungen. Die Prüfung wartet mindestens 15 Minuten nach dem abgeschlossenen Erstversand, weil Resend Antworten zwischenspeichert. Berücksichtigt werden nur Kontakte, die Resend nach dem ursprünglichen Versand angelegt hat. Ein älterer Kontakt, der dem Segment später beigetreten ist, bleibt vorsichtshalber außen vor. Abmeldungen, bereits angeschriebene oder beim Erstversand unterdrückte Adressen und die Redaktion sind ausgenommen.

Im **Versandprotokoll** lässt sich eine einzelne Adresse mit **Versand prüfen** nachschlagen. Ein Versandereignis belegt den Versand durch Resend. Über den Eingang im Postfach sagt es nichts aus. Ein fehlender Eintrag kann auch an verzögerten oder nicht mehr verfügbaren Daten liegen.

Der Nachversand nutzt die gespeicherte E-Mail mit persönlichem Abmeldelink. Bei älteren Ausgaben mit der hellen Grafik `light-v1.png` zeigt die Prüfung vorab einen Hinweis auf die Dark-Mode-Anpassung. Nur der Kopf der ausgehenden Kopie erhält die transparente Grafik und die Kontrastregeln. Betreff, Text, Links, gespeicherte Originalfassung und erster Versandauftrag bleiben erhalten. Für jeden bestätigten Nachversand legt die Suite ein [eigenes Segment](https://resend.com/docs/api-reference/segments/create-segment) an und [ordnet ihm bestehende Kontakte zu](https://resend.com/docs/api-reference/contacts/add-contact-to-segment). Vor der Übergabe prüft sie beide Verteiler und den Entwurf erneut. Das neue Segment bleibt in Resend erhalten. Bei einem Abbruch können ein Segment und ein ungesendeter Entwurf zurückbleiben.

Die Suite speichert pro Ausgabe Prüfsummen für E-Mail-Adresse und Kontakt-ID. Damit schließt sie frühere Nachsendungen auch bei verzögerten Resend-Daten aus. Eine unterbrochene Vorbereitung vor dem Speichern der Broadcast-ID läuft nach zehn Minuten ab. Ist die Übergabe ungeklärt, bleibt der Nachversand gesperrt. Die Broadcast-ID im **Versandprotokoll** mit Resend abgleichen. Es gibt keinen automatischen zweiten Versandversuch.

## Betrieb und Tests

Der Server benötigt `RESEND_API_KEY`, Zugriff auf das Segment und Broadcasts über `NEWSLETTER_RESEND_CONTACTS_API_KEY` oder denselben API-Schlüssel sowie `SOCIAL_WORKER_CRON_SECRET` und den Vault-Eintrag `social_worker_cron_secret`. Optional sind `NEWSLETTER_FROM` und `NEWSLETTER_RESEND_SEGMENT_ID`. Der Admin-Zugang prüft die Berechtigung und die aktuelle Fassung. Ausschließlich der Server kann Versandaufträge eintragen und bearbeiten.

Für die Bereitstellung zuerst die Migration `20261221205600_newsletter_followups.sql` anwenden und die Header-Grafik `/brand/headers/light-v2.png` bereitstellen. Dann `social-media-admin-api` und die Oberfläche aktualisieren. Der Server benötigt Lesezugriff auf Broadcast-Empfänger sowie Schreibzugriff auf Segmente, Kontaktzuordnungen und Broadcasts.

Die lokale Vorschau simuliert Freigabe, Sofortversand und Nachversand im Browser. Unter **Veröffentlichte Newsletter → Nordstern Post · Nachversand (Beispiel)** stehen drei neue Empfänger bereit. Im Protokoll zeigt `alt@example.org` den Erstversand und `neu@example.org` nach der Bestätigung den Nachversand. Die Datenbanktests laufen in einem isolierten PostgreSQL-Container. Die automatisierten Versandtests verwenden simulierte Antworten von Resend.

```sh
node --test tests/newsletter-delivery.test.mjs
node scripts/test-newsletter-db.mjs
npx --yes deno@2.9.6 test --no-check --allow-read --allow-env --import-map=tests/resources-api-imports.json tests/editorial-api.test.ts tests/newsletter-subscribers.test.ts tests/newsletter-delivery-api.test.ts tests/newsletter-followup.test.ts
```
