# Nordstern Post in der Club Suite

Seit dem 24.09.2026 liegt die Newsletter-Pflege im Projekt `bsv-socialmedia`. Die Website bleibt Quelle der öffentlichen Vereinsinhalte und Bilder. Die bereits versendete September-Ausgabe, die bearbeitbare Website-Vorlage, HTML und Text, Resend-Metadaten, Sponsoren-Auswahl und die zugehörigen Tests wurden übernommen. `emails/nordstern-post/website-import.json` enthält Prüfsummen der sechs unverändert verschobenen Ausgabedateien.

## Newsletter und Stadionheft

Beide Formate nutzen die Redaktion für Planung, Verantwortliche, Texte und Freigaben. Ihre Ausgaben bleiben eigenständig:

| | Nordstern Post | Nordstern News / Stadionheft |
| --- | --- | --- |
| Zweck | Vereinsneuigkeiten und kurze Einladungen zum Mitmachen | Ausführliche Berichte, Mannschaften und Sportdaten |
| Gestaltung | Grün-gelbe E-Mail mit Wappen und Header-Motiv aus der Website | Blätterbares Heft mit Titelblatt, Seiten und Anzeigen |
| Abschluss | HTML- und Textdatei für einen Resend-Broadcast | Veröffentlichung mit öffentlichem Heftlink |
| Verbindung | Fester Abschnitt verlinkt veröffentlichte Stadionhefte automatisch | Bleibt eine eigene Ausgabe |

Die Newsletter-Planung führt damit in eine E-Mail-Vorschau. Ein Erscheinungsdatum plant die Ausgabe; es verschickt keine E-Mail. Der bereits bestehende manuelle Resend-Ablauf wird beibehalten.

## Übernommene redaktionelle Grundlage

Die September-Vorlage bleibt die Referenz für Gestaltung und Tonalität:

1. Begrüßung und Vereinsleben.
2. Junge Sterne: Jugend und Engagement.
3. Dabei sein: Spielplan und Termine.
4. Gemeinsam mehr ermöglichen: Förderverein und Mitmachen.
5. Nordstern News: Verweis zum digitalen Stadionheft.
6. Weitere Abteilungen, Kontakt und Abschluss.

Neue Ausgaben können diese Reihenfolge als Orientierung nutzen; die vorhandene freie Beitragsplanung wird nicht durch Pflichttexte ersetzt. Konkrete Termine, Ergebnisse und Aussagen müssen redaktionell geprüft werden. Die historische September-Ausgabe verweist ausdrücklich auf ein Beispielheft; diese Kennzeichnung bleibt im Archiv erhalten.

## Arbeit in der Suite

Veröffentlichte Newsletter stehen in der Ausgabenliste unter **Veröffentlichte Newsletter**. Dieser Archivbereich ist beim Öffnen eingeklappt; die Ausgaben erscheinen nicht mehr im Planungskalender und werden nicht automatisch im Editor geöffnet. Aufklappen und eine Ausgabe auswählen öffnet sie weiterhin zur Ansicht und Bearbeitung.

Nach Freigabe aller Beiträge und Prüfung der aktuellen E-Mail-Vorschau lässt sich die Ausgabe mit **Als veröffentlicht markieren** ins Archiv verschieben. Das dokumentiert den redaktionellen Abschluss; der tatsächliche Versand erfolgt weiterhin separat in Resend. Der Button verschickt keine E-Mails. Änderungen an einer archivierten Ausgabe verlangen vor einem erneuten Abschluss wieder Freigaben und Vorschau.

**Newsletter löschen** in der Ausgabe beziehungsweise **Löschen** im Archiv entfernt nach Bestätigung die Ausgabe, ihre Beiträge, Revisionen und gegebenenfalls gespeicherte Newsletter-Fassungen. Bereits versendete E-Mails werden dadurch nicht zurückgerufen. Die serverseitige Transaktion prüft die Ausgabeart und die Versionsnummer; Stadionhefte lassen sich über diese Aktion nicht löschen. Gemeinsame Bilddateien bleiben erhalten. Benötigt werden die Migration `20261030102401_newsletter_archive.sql` und die aktualisierte `social-media-admin-api`.

Auch bereits versendete Newsletter lassen sich aus dem Archiv löschen. Mit Migration `20261129124045_newsletter_delete_sent_editions.sql` gibt die Versandsperre abgeschlossene Aufträge im Status `sent` dafür frei; zugehöriger Versandauftrag und Versandprotokoll werden zusammen mit der Ausgabe entfernt. Laufende oder ungeklärte Aufträge (`processing`, `retry`, `needs_review`) bleiben gegen das Löschen geschützt. Die Freigabe startet keinen erneuten Versand.

Als bearbeitbarer Gestaltungsvorschlag ist **Nordstern Post · November 2026 (Beispiel)** mit fünf ausgearbeiteten Beiträgen angelegt: Begrüßung, Jugend, Heimspielbesuch, Ehrenamt und Abschluss. Die Inhalte sind ausdrücklich erfunden, stehen zur Prüfung und wurden nicht versendet. Die Vorlage für die lokale Vorschau liegt in `src/newsletter-example.mjs`; eigenständige HTML- und Textvorschauen liegen unter `previews/nordstern-post-november-2026-beispiel.*`.

Unter **Redaktion → Newsletter** eine Ausgabe auswählen oder anlegen, Texte bearbeiten und Beiträge freigeben. Ohne eigene E-Mail-Angaben dient der Ausgabentitel als Betreff und der Anfang des ersten nicht leeren Beitrags als Vorschautext. Links im Beitrag werden in der HTML-Mail anklickbar. Die Gestaltung verwendet die aus der Website-Vorlage abgeleitete Datei `templates/newsletter.html`.

Direkt nach dem Grußwort steht der kompakte Einschub **Termine im Blick**. Er besteht aus kompakten Kacheln mit Datum beziehungsweise Datumsbereich, optionaler Uhrzeit und Ort sowie einem verlinkten Titel. Auf Desktop stehen zwei Kacheln nebeneinander, auf schmalen Bildschirmen untereinander. Typbeschriftung und Farben unterscheiden die Veranstaltungen: Grün für Vereinsveranstaltungen, Ocker für Flohmärkte und Violett für Sportevents. Die Palette stammt aus dem Homepage-Kalender. Die Kategorien **Vereinsveranstaltungen**, **Flohmärkte** und **Sportevents** richten sich nach der Art der Veranstaltung, unabhängig davon, ob sie aus dem Homepage-Kalender oder der Redaktion stammt. Mitgliederversammlungen und Hauptversammlungen gehören zum Vereinsleben, Floh- und Kleidermärkte in die eigene Marktkategorie; Cups, Turniere, Camps und Meisterschaften zu den Sportevents. Bei eigenen Veranstaltungen lässt sich die Kategorie ausdrücklich auswählen.

Unter **Name, Ausgabe & Gestaltung** lässt sich je Ausgabe der **Terminausblick in Wochen** (1–12, Vorgabe 4) und die **Höchstzahl der Termine** (1–10, Vorgabe 4) einstellen. Vier Wochen passen zu monatlichen, acht zu zweimonatlichen Ausgaben. Der Zeitraum beginnt mit dem Erscheinungsdatum und umfasst genau diese Zahl von Kalenderwochen. Bereits laufende mehrtägige Veranstaltungen werden berücksichtigt. Nach dem Zusammenführen doppelter Quellen und zusammengehöriger Turniertage werden die nächsten Termine insgesamt über alle Kategorien ausgewählt. Weitere Termine bleiben über den Kalenderlink erreichbar. Gespeicherte Änderungen erfordern wie andere Newsletter-Angaben eine neue Vorschau.

Der Homepage-Kalender unter `https://bsvnordstern.de/verein/termine/` und die über **Veranstaltung auswählen** aufgenommenen Termine bilden gemeinsam die Grundlage. Doppelte Einträge desselben Events werden einmal angezeigt; ein eigenes Beitragsbild kann den Kalendereintrag ergänzen. Aufeinanderfolgende Tage desselben Cups, Turniers oder Camps werden zusammengeführt. Der **Bodensee Indoor Girls Cup 2027** erscheint dadurch als **20.–21.02.2027** statt als zwei einzelne Turniertage. Wiederkehrende Märkte und Termine an unterschiedlichen Orten werden nicht zusammengeführt. Für eigene mehrtägige Events gibt es das optionale Feld **Bis einschließlich**.

Eigene Eventbilder bilden den Kachelhintergrund. Ein dunkler Verlauf und eine dunkle Textfläche sichern die Lesbarkeit. Ohne Eventbild verwendet die Kachel nur die Farbe ihres Typs. Ersatzbilder und Beschreibungstexte entfallen. Hintergrundbilder erhalten zusätzlich eine Outlook-VML-Fassung; Typ, Datum und Titel bleiben auch bei deaktivierten Bildern lesbar. In der E-Mail werden Veranstaltungsbeiträge nicht zusätzlich unter dem Einschub ausgegeben; die vollständigen Texte bleiben über den Titel in der Lesefassung erreichbar. Diese enthält weiterhin die gespeicherten Artikel, auch wenn sie außerhalb des Ausblicks liegen. Der Helferhinweis bleibt als kurze Zeile mit `https://linktr.ee/bsvevents` erhalten. HTML und Text verwenden dieselben Kategorien, Termine, Grenzen und Links.

Der Homepage-Kalender wird beim Öffnen der Vorschau neu gelesen und als `newsletter_calendar` mit der Version der Ausgabe gespeichert. Export, Versandfreigabe und veröffentlichte Lesefassung verwenden diesen geprüften Stand. Ein fehlgeschlagener Abruf verhindert die neue Vorschau und ersetzt keine vorhandenen Termine durch eine leere Liste. Ein vom Homepage-Kalender gemeldeter Teilausfall wird in der Vorschau angezeigt. Benötigt werden die Migration `20261129102632_newsletter_calendar_snapshot.sql` und die aktualisierte `social-media-admin-api`; bestehende Vorschauen müssen danach erneut geöffnet werden.

Personen zum Artikel werden über **Person suchen oder auswählen** gewählt. Ein Klick öffnet die Vorschläge, Eingaben filtern nach Name oder Funktion. Bis zu vier Personen sind möglich; die ausgewählten Namen lassen sich einzeln entfernen. Ihre hinterlegten Porträts erscheinen links im Beitrag, der Artikeltext umfließt den Bildbereich. Auf sehr alten E-Mail-Clients ohne Float-Unterstützung kann der Text unter den Bildern stehen.

Unter **Name, Ausgabe & Gestaltung → Maximale Wörter je Artikel in der E-Mail** lässt sich das gemeinsame Limit von 20 bis 500 Wörtern einstellen (Vorgabe: 120). Die Texte bleiben vollständig gespeichert. Eigene Artikel und importierte Auszüge werden am Wortende gekürzt und erhalten immer einen **Weiterlesen**-Button. Er öffnet die vollständige Newsletter-Ausgabe in einem neuen Browserfenster beziehungsweise Tab ohne Suite- oder Heftleser-Steuerung. Ob der Browser einen Tab oder ein Fenster verwendet und seine Adressleiste anzeigt, bestimmt der Browser.

**Als veröffentlicht markieren** legt jetzt zusätzlich die vollständige Lesefassung unter `/newsletter/<Ausgaben-ID>?version=<Version>#artikel-<Artikel-ID>` ab. Vor dem Resend-Versand muss dieser Schritt abgeschlossen sein, damit die exportierten Weiterlesen-Links funktionieren. Eigene vollständige Texte und die vollständigen ausgewählten Artikel aus der festgelegten Stadionheftversion werden gemeinsam eingefroren. Änderungen an Entwürfen ändern alte Lesefassungen nicht. Vorschau-Links öffnen eine nur lokal im Browser erzeugte vollständige Fassung und veröffentlichen keine Entwürfe.

**E-Mail vorab ansehen** zeigt auch Entwürfe und kennzeichnet offene Beiträge. **E-Mail-HTML exportieren** und **E-Mail-Text exportieren** sind nach Freigabe aller Beiträge und Öffnen der aktuellen Vorschau verfügbar. Diese Exporte enthalten den aktuellen Redaktionsstand; sie sind getrennt vom allgemeinen Arbeitsstand-Export **Texte exportieren**.

Der Abschnitt **Unsere Stadionhefte** verwendet ausschließlich veröffentlichte Ausgaben der Club Suite. Die Daten stammen aus den unveränderlichen Fassungen in `editorial_publications`; Entwürfe und spätere unveröffentlichte Änderungen werden ausgeschlossen. Es gibt keinen Rückgriff auf ein externes Heftprojekt oder das Homepage-Archiv. Ohne veröffentlichte Suite-Ausgabe wird kein leerer Heftbereich angezeigt.

Beim Anlegen eines Newsletters bietet **Stadionheft im Newsletter** die veröffentlichten Suite-Ausgaben an. Die zuletzt veröffentlichte Ausgabe ist vorausgewählt; ältere Ausgaben lassen sich ausdrücklich auswählen. Pro Heft erscheint die neueste veröffentlichte Fassung einmal. Die interne Heft-ID wird gemeinsam mit der neuen Newsletter-Ausgabe gespeichert. Unter **Name, Ausgabe & Gestaltung → Stadionheft im Newsletter** oder beim Bearbeiten der Ausgabenplanung lässt sich die Auswahl später ändern. Gespeicherte Heftentscheidungen bleiben erhalten, wenn neue Hefte erscheinen. Newsletter ohne gespeicherte Auswahl verwenden die aktuellste interne Ausgabe. Frühere Homepage-Heftkennungen werden ebenfalls auf diese interne Standardauswahl umgestellt; eine nicht mehr verfügbare interne ID führt dagegen zu einer ausdrücklichen Fehlermeldung.

Das 220 Pixel breite Coverbild und der Heftlink stammen aus derselben veröffentlichten Suite-Fassung. Der Link öffnet `/stadionheft/<id>?version=<version>`. HTML, Text-Export, Versand und vollständige Lesefassung berücksichtigen dieselbe Auswahl. Damit das Cover auch lange nach dem Versand erreichbar bleibt, wird das gespeicherte Titelbild der veröffentlichten Fassung aus dem privaten Bucket `editorial-covers` nach `editorial-public-images/stadium-covers/<id>/v<version>.<format>` kopiert. Entwurfsbilder und kurzlebige signierte Bildadressen werden dafür nicht verwendet. Für die Erweiterung sind die aktualisierten Funktionen `social-media-admin-api` und `editorial-publications` sowie der UI-Build nötig. Die Auswahl liegt im bestehenden `newsletter_settings.stadiumIssue`; zusätzliche Datenbankrechte oder Migrationen sind nicht erforderlich.

Die Karte **Aus dem Stadionheft übernehmen** bietet **Heft & Artikel auswählen**. Zuerst ein veröffentlichtes Stadionheft auswählen, dann bis zu 30 Artikel ankreuzen. Die Auswahl zeigt bereits die späteren kurzen Auszüge (höchstens 420 Zeichen, möglichst am Satzende gekürzt). **Artikelauswahl speichern** übernimmt die Texte aus der veröffentlichten Fassung in den Newsletter. Im HTML- und Text-Export führt **Weiterlesen** zur vollständigen Newsletter-Lesefassung mit dem jeweiligen vollständigen Artikel. Die Artikel bleiben in der Heftreihenfolge. Zusätzliche eigene Newsletter-Beiträge sind möglich; eine Ausgabe kann auch ausschließlich aus ausgewählten Heftartikeln bestehen.

Auszüge, Titel und Heftfassung werden gemeinsam gespeichert. Spätere Änderungen am Heft ändern die Auswahl nicht automatisch. Falls eine neuere Veröffentlichung vorliegt, lässt sie sich im Auswahlfenster ausdrücklich laden. Die Links enthalten die Heftversion und öffnen auch nach einer erneuten Veröffentlichung die passende Fassung. Abwählen einzelner Artikel oder **Keine Artikel übernehmen** entfernt die Übernahme. Jede Änderung verlangt vor dem Versandexport eine neue E-Mail-Vorschau. In der lokalen Vorschau steht ein ausdrücklich gekennzeichnetes Beispielheft zum Ausprobieren bereit; dessen Leselinks funktionieren nur lokal im selben Browser.

Die historische Website-Vorlage und das Versandarchiv liegen weiterhin unverändert unter `emails/nordstern-post/`. Sie sind kein Auswahlbereich der Newsletter-Oberfläche mehr.

Der Export bettet den persönlichen Resend-Abmeldelink in eine Suite-Seite mit **Abmeldung bestätigen** ein. Erst nach diesem Klick erfolgt die Abmeldung bei Resend; ein signierter Webhook löst anschließend eine Bestätigungsmail aus. Vorschau, technische Einrichtung und Betriebsstatus sind unter [Newsletter-Abmeldung](newsletter-abmeldung.md) beschrieben. Die Dateien in einen Broadcast übernehmen, Absender und Abonnentensegment auswählen und vor dem eigentlichen Versand prüfen. Der Broadcast-Versand bleibt manuell. Die neue Abmeldebestätigung verwendet nach ihrer Einrichtung die Resend-API. Empfängeradressen bleiben dort verwaltet.

## Name, Ausgabe & Gestaltung

Die aufklappbare Karte **Name, Ausgabe & Gestaltung** speichert die Angaben für die ausgewählte Newsletter-Ausgabe:

- Newsletter-Name und manuelle Ausgabenummer.
- Überschrift, Dachzeile und Einleitung im Kopfbereich.
- Sichtbarkeit von Name, Nummer, Erscheinungsmonat, Überschrift, Dachzeile und Einleitung.
- Eigener E-Mail-Betreff und Vorschautext; leere Felder verwenden die bisherigen automatischen Werte.

Der Erscheinungsmonat kommt aus **Planung & Termine**. Eine leere Ausgabenummer wird auch bei aktiviertem Schalter nicht ausgegeben. Diese Einstellungen wirken auf HTML und Text; die festen Stadionheft-Links bleiben enthalten. Die Ausgabennummer wird nicht automatisch hochgezählt. Einstellungen anderer Ausgaben bleiben erhalten.

**Newsletter-Angaben speichern** sichert die Felder gemeinsam. Ein Versionskonflikt überschreibt keine neuere Änderung. Ungespeicherte Angaben verhindern den Wechsel zur Vorschau, zum Export oder zu einer anderen Ausgabe; **Änderungen verwerfen** lädt den gespeicherten Stand. Nach einer tatsächlichen Änderung ist vor dem Export eine neue Vorschau erforderlich.

Das E-Mail-Layout nutzt 100 Prozent der verfügbaren Breite bis maximal 960 Pixeln. Auf schmalen Bildschirmen reduzieren sich die Außenabstände, die Terminkacheln stehen untereinander. Der Header behält den gelben Abschluss. Die Outlook-Tabellenbegrenzung und der VML-Header verwenden ebenfalls 960 Pixel. Die übernommene September-Vorlage und das Versandarchiv bleiben unverändert.

## Sponsoren

Das vollständige bestehende Verfahren liegt jetzt in `scripts/newsletter-sponsors.mjs`: drei allgemeine Partner, drei Jugendpartner und vier Stadionheft-Partner; keine doppelten Partner innerhalb eines Blocks. Die Auswahl wird gemeinsam für HTML und Text in der ausgabenspezifischen `.sponsors.json` festgehalten. Öffnen einer Vorschau zieht keine neue Auswahl.

Für eine neue Ausgabe auf Basis der **vollständigen Website-Vorlage** beide Dateien unter einem neuen Namen anlegen, Inhalte aktualisieren und anschließend:

```sh
node scripts/newsletter-sponsors.mjs emails/nordstern-post/2026-10
```

Die drei HTML-Kommentarmarker und Textüberschriften der Vorlage müssen erhalten bleiben. Der Befehl verwendet den übertragenen Katalog `emails/nordstern-post/sponsor-catalog.json`, einschließlich geprüfter PNG-Bildmaße, ohne einen Website-Checkout zu benötigen. Dies ist der beim Umzug übernommene Quellenstand, kein Live-Abgleich. Aktuelle Freigaben und Zuordnungen vor einer neuen Ausgabe prüfen. Reine Stadionheftpartner kommen nicht in den allgemeinen Pool. Die veröffentlichten Logo-Adressen bleiben auf der Website.

Suite-Ausgaben laden bei ihrer ersten Vorschau die aktuell freigegebenen, aktiven und zum Erscheinungstag vertraglich gültigen Partner aus der Sponsorenverwaltung. Nach jeweils zwei Artikeln – eigene und importierte zusammengezählt – erscheint ein Block mit vier unterschiedlichen Partnern. Enthält das Artikelpaar einen Jugendbeitrag (Jugendrubrik, Jugendabteilung oder Jugendmannschaft), werden vier Jugendpartner verwendet. Ein einzelner Jugendartikel am Ende erhält ebenfalls einen Jugendblock. Sonst kommt der allgemeine Pool ohne reine Stadionheftpartner zum Einsatz.

Der Newsletter nutzt denselben organischen grün-gelben Header-Hintergrund wie die übrigen System-E-Mails, einschließlich Outlook-VML-Hintergrund. Der Header wird nicht durch eine zusätzliche Farbschicht oder die Ausgabenpalette überdeckt; Text und Wappen behalten die passenden hellen Vordergrundfarben. Das Wappen steht oben rechts, Text und Wappen mit 28 px Außenabstand (mobil 20 px). Körper und Fußbereich verwenden weiterhin die gespeicherte Ausgabenpalette.

Die vier Partner eines Blocks stehen nebeneinander in einer Zeile. Der weiße Hintergrund reicht ohne farbigen Seitenstreifen über die gesamte Newsletterbreite; das gilt auch für den Sponsorenfußbereich. Eine dezente durchgehende Linie unter den eingefügten Sponsorenblöcken trennt den nächsten Inhaltsabschnitt ab. Vorschau, Versand-HTML und vollständige Lesefassung verwenden dieselbe Darstellung.

Die Partnerpools und dauerhaft öffentlichen Kopien ihrer freigegebenen Logos werden mit der Ausgabe gespeichert. Die zufällige Reihenfolge je Block wird aus Ausgaben-ID, Blockposition und Partner-ID bestimmt und bleibt zwischen Vorschau, HTML, Text und Lesefassung gleich. Weniger als vier passende Partner verhindern den Versandexport. Eine geänderte Erscheinungsplanung lädt den Pool erneut. Das historische dateibasierte Verfahren bleibt unverändert.

Für die vollständigen Lesefassungen und Jugendzuordnung wird zusätzlich die Migration `20261030120411_newsletter_reading.sql` benötigt; danach `social-media-admin-api`, `editorial-publications` und den UI-Build bereitstellen.

## Bilder und Betrieb

Die bestehenden öffentlich erreichbaren Bilder der Website-Vorlage bleiben unverändert. Personenbilder werden aus dem zentralen Mitarbeiter- und Trainerbestand in das private Redaktionsarchiv übernommen. Zulässige Quellen sind außerdem die bisherigen Vereins-Bildverzeichnisse und die statischen Porträts unter `/portraits/` der Club Suite (`suite.bsvnordstern.de` und der zugehörige Sites-Host). Die Quelle und jede Weiterleitung werden mit derselben begrenzten Freigabeliste geprüft. Andere Hosts, fremde Pfade, eingebettete Zugangsdaten und abweichende Ports werden abgewiesen. Die Vorschau verwendet private, zeitlich begrenzte Bildlinks. Erst beim Export vollständig freigegebener Newsletter werden die archivierten Personenbilder dauerhaft für den Versand bereitgestellt. Historische Veröffentlichungen behalten ihr archiviertes Bild. Andere private Galerie-Uploads können weiterhin nicht als ablaufende Bildlinks im Newsletter versendet werden.

Die Newsletter-Gestaltung benötigt die Migration `20260924143541_editorial_newsletter_settings.sql`, die Artikelauswahl zusätzlich `20260924144820_editorial_newsletter_selection.sql`. Zuerst die Migrationen, dann die aktualisierten Funktionen `social-media-admin-api` und `editorial-publications`, danach den UI-Build bereitstellen. Der öffentliche Heft-Endpunkt unterstützt mit `version` eine bestimmte veröffentlichte Fassung; ohne Parameter bleibt die neueste Veröffentlichung der Standard. Eine nicht verfügbare Fassung ergibt 404, ohne auf andere Texte auszuweichen. Die Angaben liegen in `editorial_issues.newsletter_settings`, die Artikelauswahl in `editorial_issues.newsletter_selection` und sind Teil des versionsgeprüften Vorschau-Snapshots. Die bestehenden privaten Tabellenrechte und RLS bleiben bestehen; eine neue Tabelle oder neue Zugriffsrechte sind nicht nötig. Die lokale Vorschau speichert die gleichen Angaben im Browserspeicher. Der UI-Build enthält das Newsletter-Layout; die historischen Dateien bleiben im Projektarchiv. Neue Vorschau und Export verwenden die bestehende Newsletter-Ausgabeart und die vorhandene, versionsgeprüfte Vorschau-API. Das öffentliche Heftarchiv und die Stadionheft-Veröffentlichung bleiben eigenständige Funktionen.

Die Newsletter-Funktionen wurden am 24.09.2026 für die produktive Club Suite freigegeben. Die drei Datenbankmigrationen und die aktualisierten Edge Functions sind im Suite-Projekt bereitgestellt; der Abmelde-Webhook ist aktiviert. Die Oberfläche wird als Sites-Version unter `https://suite.bsvnordstern.de` veröffentlicht. Der Newsletter-Versand bleibt ein eigener redaktioneller Schritt.

Verifikation der Gestaltung: 225 Node-Projekttests, 26 Deno-API-Tests, Deno-Typprüfung und UI-Build erfolgreich. Die vollständige Redaktionsmigration wurde in einer isolierten PostgreSQL-17-Datenbank ausgeführt; `supabase/tests/editorial_newsletter_settings.sql`, `supabase/tests/editorial_newsletter_selection.sql` und der bestehende Veröffentlichungstest bestätigen Snapshot, Versionsschutz, Vorschaupflicht und Rechte. Der Security Advisor meldete dort keine Probleme. Browserprüfung: Speichern und Neuladen, Schutz ungespeicherter Eingaben, Vorschaupflicht nach Änderungen, 720-Pixel-Rahmen und mobile Darstellung ohne horizontalen Überlauf. Die Artikelauswahl wurde mit Speichern/Neuladen, Abwählen, Entfernen der gesamten Auswahl, gekürztem Export und einem Artikellink in den Heftleser geprüft.
