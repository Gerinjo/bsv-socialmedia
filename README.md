# Social Media & Club Suite

Die Club Suite des **BSV Nordstern Radolfzell** verbindet Vereinsverwaltung, Mannschaften, Trainerfinanzen, Organisation und Medienarbeit in einer gemeinsamen Webanwendung.

**Anwendung:** <https://suite.bsvnordstern.de>

**Dokumentationsstand:** 4. November 2026

Das Repository enthält die Suite-Oberfläche, gemeinsame Fachlogik, Supabase-APIs und Datenbankmigrationen, die Social-Media-Renderer sowie eine lokale Vorschau mit Beispieldaten. Die öffentliche Vereinshomepage wird im Schwesterprojekt `bsv-website` gepflegt; ausgewählte Daten und Gestaltungselemente werden zwischen beiden Anwendungen ausgetauscht.

## Schnellstart für die lokale Entwicklung

Voraussetzung sind **Node.js ab 22.12.0** und npm. Die Abhängigkeiten werden über die eingecheckte `package-lock.json` installiert.

```bash
npm ci
npm run check
npm run preview
```

Die Vorschau läuft unter <http://localhost:4173>. `npm run preview` baut die Oberfläche und startet anschließend den lokalen Server. Für diese Vorschau werden keine Supabase-Zugangsdaten benötigt. Sie verwendet Beispieldaten und speichert Änderungen im lokalen Browser. KI-Überarbeitung und echte Sportdatenabrufe sind dort deaktiviert; es werden keine produktiven Verträge, Buchungen oder E-Mails angelegt.

| Lokale Ansicht | Direktlink | Beispiel-Login |
| --- | --- | --- |
| Super-Admin | [Alle Bereiche](http://localhost:4173/?previewUser=admin) | `admin` |
| Trainer | [Persönliche Ansicht](http://localhost:4173/?previewUser=trainer) | `mustm` |
| Kasse | [Kassenansicht](http://localhost:4173/?previewUser=kasse) | `kassw` |
| Jugendleitung | [Jugendleitung](http://localhost:4173/?previewUser=jugend) | `beisj` |
| Redaktion | [Redaktion](http://localhost:4173/?previewUser=editorial) | `editorial` |
| Anmeldung testen | [Lokaler Login](http://localhost:4173/?previewUser=login) | Einer der obigen Logins |

Das Startpasswort der **lokalen Beispielkonten** ist `bsv1956`. Eine im Vorschauprofil geänderte Passwortvorgabe gilt für die lokale Sitzung. Diese Angaben sind keine Zugangsanleitung für den Produktivbetrieb.

Ein anderer Port lässt sich so wählen:

```bash
PREVIEW_PORT=4174 npm run preview
```

Zum Zurücksetzen der Vorschau die Website-Daten des verwendeten localhost-Ursprungs im Browser löschen. Den Server mit `Strg+C` beenden. Nach Änderungen an eingebetteten Oberflächenmodulen erneut bauen und die Browserseite neu laden:

```bash
npm run build
```

Der bereits laufende Vorschau-Server liest anschließend den neuen Build. Ein reiner Produktionsbuild startet keinen Vorschau-Server.

Zusätzliche Werkzeuge werden nur für bestimmte Aufgaben benötigt:

| Werkzeug | Einsatz |
| --- | --- |
| ImageMagick mit dem Befehl `magick` | Lokale SVG-/JPG-Motivexporte und bestimmte Bildaufbereitungsskripte |
| Docker | Isolierte PostgreSQL-Integrationstests |
| Deno | API-Tests; die npm-Skripte starten die festgelegte Version bei Bedarf über `npx` |
| Supabase CLI bzw. verbundene Supabase-Werkzeuge | Datenbankmigrationen und Bereitstellung der Edge Functions |
| Python 3 mit Beautiful Soup | Ausdrücklicher Neuabgleich der redaktionellen Homepage-Kontakte |

## Funktionsumfang

Die geöffneten Bereiche und Unterseiten stehen in der Browseradresse, beispielsweise `/sponsoring/zuweisungen`, `/ehrenamtliche/jugendausschuss` oder `/social-media/stories`. Neuladen und kopierte Links öffnen dieselbe Ansicht nach der Anmeldung; die Browser-Tasten Zurück und Vorwärts wechseln zwischen besuchten Ansichten. Stadionheft und Newsletter merken auch die ausgewählte Ausgabe über `/redaktion/stadionheft/<id>` beziehungsweise `/redaktion/newsletter/<id>`. Bestehende Links mit `?area=…` funktionieren weiterhin und werden auf die passende Adresse umgestellt. Bereichsrechte und die Rückfragen bei ungespeicherten Eingaben gelten auch bei der Navigation über die URL.

Die sichtbaren Menüpunkte richten sich nach den Bereichsrechten des angemeldeten Kontos.

| Bereich | Aufgaben |
| --- | --- |
| **Startseite und Profil** | Persönlicher Einstieg, verfügbare Bereiche, Profil- und Passwortpflege |
| **Mein Vertrag** | Eigene Vertragsentwürfe lesen, freigegebene Erklärungen persönlich unterschreiben, PDFs und Auszahlungsabfragen aufrufen |
| **Ehrenamtliche** | Geschäftsvorstandschaft, Vorstandschaft, Jugendausschuss und Förderverein mit Personen und Vereinsfunktionen verwalten |
| **Mannschaften** | Trainerteams, zusätzliche Aufgaben, Mannschaftsbilder und Kontaktwege pflegen |
| **Trainer** | Aktive und passive Trainerprofile, Qualifikationen, Portraits und Zuordnungen verwalten |
| **Gehaltskonzept** | Saisonale Vergütungssätze, Vergütungsmonate, BSV-Anteile und Stellenreserven planen |
| **Trainerverträge** | Individuelle Vereinbarungen und Vertragsentwürfe vorbereiten, prüfen, freigeben, gegenzeichnen und archivieren |
| **Auswertung** | Saisonalen Finanzbedarf, Planung und Vertragsentscheidungen nach Mannschaft, Altersklasse, Geschlecht und weiteren Kategorien auswerten |
| **Hallentraining** | BSZ-Trainingsblöcke für zugeordnete Mannschaften buchen; Trainingstage administrieren |
| **Ressourcenverwaltung** | Vereinsbus für Auswärtsspiele und freie Veranstaltungen reservieren |
| **Schiedsrichter** | Vereinsinterne Schiri-Zuordnungen, Auszahlungen und Erstattungen vorgestreckter Gebühren bearbeiten |
| **Kassenbuch** | Bestand der Jugendkasse, Belege, Entnahmen, Einzahlungen und Erstattungsabläufe dokumentieren |
| **Social Media** | Spiele, Aufstellungen, Ergebnisse, Spielberichte, freie Beiträge, Termin-Storys und Geburtstage bearbeiten |
| **Stadionheft** | Ausgaben planen, Beiträge freigeben, Sportdaten und Anzeigen einbinden und ein öffentliches Heft veröffentlichen |
| **Newsletter** | Nordstern Post planen, Inhalte aus Stadionheften übernehmen und E-Mail-HTML sowie Text exportieren |
| **Sponsoring** | Sponsoren, Verträge, Werbeformen, Motive und Platzierungen pflegen |
| **Corporate Identity und Vereinswappen** | Vereinsfarben, Familienfarben, Saisonmotive, Vorschauen und Wappendateien verwalten |
| **Benutzerverwaltung** | Konten, Rollen, Zusatzrechte, Sperren und das Aktivitätsprotokoll verwalten |

### Mannschaften, Trainer und Vereinsfunktionen

Die Mannschaftsübersicht gliedert sich in dieser Reihenfolge:

1. **Aktive und Alte Herren · Trainerteams**
2. **Junioren · Trainerteams**
3. **Juniorinnen · Trainerteams**
4. **G- bis E-Jugend · Trainerteams**

Bei G–E werden die besetzten Trainerpositionen als **Trainer 1, Trainer 2, Trainer 3** und gegebenenfalls weitere Trainer geführt. Ab D-Jugend und bei den Aktiven gibt es die Unterscheidung zwischen Trainer und Co-Trainer. Betreuer bleiben eine eigene Funktion. Personen können mehreren Mannschaften und Vereinsfunktionen zugeordnet sein.

Personenlisten sind nach Nachname und Vorname sortiert. Passivgeschaltete Trainer behalten ihre Daten und bisherigen Zuordnungen, werden aber nicht neu zugeordnet oder auf der Homepage als aktiver Trainer veröffentlicht. Der Trainerstatus und die Sperre eines Suite-Kontos werden getrennt verwaltet.

Private Vertragskontakte, Anschrift, Geburtsdatum und Bankverbindung liegen im geschützten Dialog **Kontakt & Kontodaten** und benötigen das Recht `trainer_contracts`. Die normale Trainerverwaltung gewährt diesen Zugriff nicht automatisch.

Freigegebene Mannschaftszuordnungen und Bilder werden über den Website-Feed bereitgestellt. Traineranfragen gehen über das Mannschaftskontaktformular; die Empfänger werden serverseitig aus den aktuellen Zuordnungen und zusätzlichen Mannschaftsadressen ermittelt. Interne E-Mail-Adressen werden dabei nicht im öffentlichen Verzeichnis ausgegeben. Homepage-Onboarding und Suite-Zugang sind getrennte Abläufe: Ein importiertes Trainerprofil erzeugt noch keinen Login.

### Gehaltskonzept und Finanzübersicht

Das Gehaltskonzept wird **pro Saison** gespeichert. Die Auswahl berücksichtigt gespeicherte Saisons; der automatische Saisonwechsel richtet sich nach dem 1. Juli in `Europe/Berlin`.

Die gemeinsame Konzepttabelle enthält dieselben Betragsspalten für Jugend und Aktive: Trainer ohne gültige Lizenz, Trainer mit gültiger Lizenz, Co-Trainer und BSV-Anteil. Die Aktiven werden einzeln geführt. In der Jugend gibt es **eine gemeinsame Zeile je Altersklasse**, zum Beispiel „D-Junioren/Juniorinnen“: Der Satz gilt für D1, D2, D3 und D-Mädchen gleichermaßen.

Direkt darunter stehen zwei Kuchendiagramme für das saisonale BSV-Investment:

- **Aktive:** Herren 1/2 und Frauen 1/2 als einzelne Mannschaften.
- **Jugend:** Mannschaften derselben Altersklasse zusammengefasst, innerhalb der Altersklasse nach Junioren und Juniorinnen getrennt.

Die Diagramme zeigen Eurobeträge und Prozentanteile und aktualisieren sich während der Bearbeitung. Vergütungsmonate, BSV-Anteil, individuelle Planabweichungen und aktivierte Stellenreserven fließen ein. Ungeklärte Lizenzen ergeben eine Planungsspanne; im Kuchen steht der höhere bekannte Betrag. Fehlende Beträge bleiben als offen beziehungsweise als unvollständiger Teilbetrag erkennbar.

Anschließend folgen die **Mannschaftseinstellungen**. Dort werden Einplanung, Altersklasse, Vergütungsmonate, Stellenreserve und die individuelle Kostenaufteilung einer Spielgemeinschaft eingestellt. Die Jugendstandards stehen ausschließlich in der oberen Konzepttabelle. Standardmäßig sind zehn Vergütungsmonate vorgesehen; individuelle Vereinbarungen werden unter **Trainerverträge → Trainerzuordnung** gepflegt.

Die **Auswertung** verbindet die Planung mit freigegebenen Verträgen und unterschriebenen Auszahlungsentscheidungen. Verbindliche Vertragspositionen ersetzen die passende Planposition, statt doppelt gezählt zu werden. Filter und CSV verwenden dieselbe Auswahl. Eine dokumentierte Auszahlungsentscheidung ist noch kein Nachweis einer ausgeführten Banküberweisung.

Details: [Trainergehälter und Finanzbedarf](docs/trainer-compensation.md).

### Vertragsablauf: vom Entwurf bis zur Auszahlungsentscheidung

1. **Vorbereiten:** In der Vertragsverwaltung eine Trainerposition auswählen oder alle fehlenden Entwürfe erzeugen. Person, Mannschaft und Vergütung werden vorbelegt.
2. **Prüfen:** Vertragsdaten, Laufzeit, Bankverbindung, Lizenzstatus, BSV-Anteil und Vergütungsmonate kontrollieren. Bei geänderten Quellen **Stammdaten und Vergütung neu übernehmen** wählen und die Finanzangaben ausdrücklich bestätigen.
3. **Freigeben:** **Freigeben · PDF erstellen** legt die geprüfte Fassung unveränderlich ab. Erst danach kann der Trainer persönlich unterschreiben. Ein vorausgefüllter Entwurf ist noch nicht freigegeben.
4. **Persönlich unterschreiben:** Unter **Mein Vertrag** werden Trainervertrag, Freibetragserklärung und Verhaltenskodex getrennt gelesen und unterschrieben.
5. **Für den Verein gegenzeichnen:** Eine andere berechtigte Vereinsvertretung zeichnet in der Vertragsverwaltung gegen. Das System erlaubt keine Gegenzeichnung des eigenen Vertrags.
6. **Elternzustimmung hinterlegen:** Bei Minderjährigen muss zusätzlich die tatsächlich unterschriebene Zustimmung als PDF geprüft und in der Verwaltung bestätigt werden. Die herunterladbare Vorlage allein erfüllt diesen Schritt nicht.
7. **Abschluss prüfen:** Wenn die erforderlichen Unterschriften und Zustimmungen vorliegen und das vollständige PDF abgelegt ist, gilt der Vertrag in der Suite als abgeschlossen. Eine ausstehende PDF-Erstellung lässt sich über **Dokumente aktualisieren** erneut anstoßen.
8. **Auszahlung abfragen:** Die persönlichen Erklärungen werden frühestens zur jeweiligen Fälligkeit freigeschaltet. Die Auswahl lautet vollständige Auszahlung, vollständiger Verzicht oder Teilverzicht. Für einen Vergütungsverzicht minderjähriger Trainer verlangt die Suite eine zusätzliche Elternzustimmung für den betreffenden Block und Betrag.

Bei den zehn Standardmonaten entstehen drei Auszahlungsblöcke mit **4 / 3 / 3 Monatsansprüchen** im November, März und Juni. Die Anwendung zeigt die konkreten Termine. Fälligkeit ist der Freischalt- und Auszahlungstermin; die Erklärung bleibt auch danach verfügbar.

**Drei grüne persönliche Unterschriften schließen den Vertrag noch nicht allein ab.** Vereinsgegenzeichnung und gegebenenfalls Elternzustimmung sind zusätzliche Schritte. Bei Entwürfen zeigt „Mein Vertrag“ den nächsten Schritt und berechtigten Konten einen direkten Weg zur Bearbeitung.

Stornierte Fassungen stehen sowohl unter **Mein Vertrag** als auch in der **Vertragsverwaltung** im eingeklappten Archiv unterhalb der aktuellen Liste. Sie bleiben lesbar und herunterladbar. Für einen Neustart wird eine neue Vertragsfassung vorbereitet, geprüft und freigegeben; die Stornierung übernimmt keine Unterschriften in den neuen Entwurf.

PDF-Downloads verwenden das Schema:

```text
Trainername_Team_Position_Dokumenttyp_Vertragsreferenz.pdf
```

Beispiel: `Muster-Trainer_U13-D1-Junioren_Trainer_Vertragsakte_TV-2026-2027-00042.pdf`. Monat und Jahr ergänzen Auszahlungsabfragen; Entwürfe, unterzeichnete und stornierte Vertragsfassungen sind entsprechend gekennzeichnet. Bestehende Dokumente erhalten beim erneuten Download dieselbe verständliche Benennung.

Die Anwendung erzeugt und dokumentiert Unterlagen, Erklärungen und einfache elektronische Unterschriften. Vertragsfreigabe und Auszahlungsabfrage führen keine Banküberweisung oder automatische Spendenbescheinigung aus. Formfragen und die Prüfung einer steuerlichen Begünstigung werden in der [Vertragsdokumentation](docs/trainer-contracts.md) erläutert.

### Hallentraining, Vereinsbus und Schiedsrichter

**Termine:** Zentrale Veranstaltungen für Homepage, Newsletter und Heft mit den bisherigen Kalendergruppen, typabhängigen Turnierangaben, Anmeldelink und Bild. Entwürfe und abgesagte Termine bleiben intern; der öffentliche Feed enthält nur veröffentlichte Einträge.

**Hallentraining:** Trainer buchen verfügbare BSZ-Zeitblöcke für eine ihrer Mannschaften und geben eigene Buchungen wieder frei. Super-Admins verwalten Trainingstage und können stellvertretend buchen. Eindeutige Blöcke und Datenbanksperren schützen vor Doppelbuchungen. Termine und Blockraster werden in der Anwendung gepflegt.

**Vereinsbus:** Auswärtsspiele aus den offiziellen Mannschaftsquellen können mit anpassbarer Route, Fahrzeit und Zeitpuffern reserviert werden. Freie Events sind über das Plus im Kalender buchbar. Beide Buchungsarten verwenden dieselbe Überschneidungsprüfung; vorhandene Buchungen lassen sich mit den passenden Rechten ändern oder freigeben. Geänderte Spielpläne werden als Prüfhinweise sichtbar. [Ablauf und Betrieb](docs/ressourcenverwaltung.md).

**Schiedsrichter:** Die Verwaltungsansicht organisiert vereinsinterne Einsätze und Auszahlungen. Der gesonderte Trainerzugang unter `/schiedsrichter` prüft Mannschaft und Geburtstag. Vorgestreckte Gebühren haben einen eigenen Erstattungsablauf mit Beleg, Betragsprüfung und geschützter Kontodatenablage. [Schiedsrichter](docs/referees.md) · [Erstattungen](docs/referee-expenses.md).

**Kassenbuch:** Die Jugendkasse dokumentiert Bestand, Einzahlungen, unterschriebene Entnahmen, Belegbilder, Korrekturen und Erstattungen. Eine Versandwarteschlange verarbeitet Erinnerungen und Benachrichtigungen unabhängig von geöffneten Browsern. Die mobile Installation und Belegabläufe sind in [docs/cashbook.md](docs/cashbook.md) beschrieben.

### Social Media, Redaktion und Gestaltung

**Social Media:** Der gemeinsame Renderer unterstützt `announcement`, `lineup`, `result`, `report`, `post`, `story` und `birthday`. Spiele werden über Mannschafts-Widgets von FUSSBALL.DE synchronisiert. Mannschaftsaktivierung, Import, Medienfreigabe und Veröffentlichung sind eigenständige Einstellungen beziehungsweise Schritte. Spielberichte und freie Beiträge unterstützen Feed-Bilder und Carousels; unabhängige Storys können einmalig oder wiederkehrend geplant werden.

**Stadionheft:** Ausgaben erhalten einen Inhaltsplan mit Verantwortlichen, Sportdaten, Textbeiträgen, Bildern, Veranstaltungen und Anzeigen. Der Reader wird aus diesem Repository gebaut. Freigegebene Ausgaben sind unter `/stadionheft/<id>` lesbar; veröffentlichte Inhalte bleiben als Fassung gespeichert. [Redaktionsablauf](docs/editorial-workspace.md) · [Reader](admin-site/stadium-reader/README.md) · [Anzeigenraster](src/stadium-magazine/README.md).

**Nordstern Post:** Newsletter haben eine eigene Planung und E-Mail-Vorschau. Artikel lassen sich aus veröffentlichten Stadionheften als Auszüge mit Weiterlesen-Link übernehmen. Der Abschluss liefert HTML und Text für den Versandablauf mit Resend. Das geplante Erscheinungsdatum verschickt keine E-Mail automatisch. Veröffentlichte Lesefassungen stehen unter `/newsletter/<id>` zur Verfügung. [Newsletter](docs/newsletter.md) · [Abmeldung und Bestätigung](docs/newsletter-abmeldung.md).

**Sponsoring und Corporate Identity:** Die Suite pflegt Sponsorenverträge, Werbeformen, Motive und Platzierungen sowie Vereinsfarben, Mannschaftsfarben und Saisonmotive. Gestaltungsvorschauen werden erst durch Speichern übernommen. Die freigegebenen Grafiken und Schriftdateien liegen im Repository. [Corporate Design](docs/corporate-design.md) · [Visuelle Fassung](docs/corporate-design.html) · [Saisonmotive](docs/seasonal-brand.md) · [Vereinswappen](docs/vereinswappen.md).

Der gemeinsame E-Mail-Rahmen aus `src/club-email.mjs` vereinheitlicht Gestaltung und Sponsorenblöcke. Spezifische Newsletter- oder Veranstaltungsblöcke behalten ihre eigene Auswahl. Die entsprechenden Dateien im Schwesterprojekt `bsv-website` müssen bei Änderungen am gemeinsamen E-Mail-Standard mit abgeglichen werden.

## Anmeldung, Rollen und Datenschutz

Die Suite nutzt **Supabase Auth** und ein gemeinsames Vereinslogin. Konten werden über die Administration angelegt und über `public.social_admins` freigeschaltet. Öffentliche Selbstregistrierung ist deaktiviert. Rollen bündeln Bereichsrechte; zusätzliche Rechte lassen sich je Konto vergeben. Gesperrte oder deaktivierte Konten werden serverseitig abgewiesen.

Die im Code hinterlegten Standardrollen sind:

| Rolle | Standardbereiche |
| --- | --- |
| Super-Admin | Alle Verwaltungsbereiche |
| Benutzer | Social Media |
| Trainer | Hallentraining und Ressourcenverwaltung |
| Jugendleitung | Kassenbuch, Ehrenamtliche/Mannschaften/Trainer, Hallentraining und Ressourcenverwaltung |
| Kasse | Kassenbuch |
| Schiedsrichteradmin | Schiedsrichter |
| Sponsorenverwaltung | Sponsoring |

Maßgeblich sind die tatsächlich gespeicherte Rollenkonfiguration und persönliche Zusatzrechte. **Gehaltskonzept** (`trainer_compensation`) und **Trainerverträge** (`trainer_contracts`) sind eigene Finanzrechte. Der gemeinsame Navigationseintrag „Trainerverträge“ öffnet je nach Rechten Trainerzuordnung und/oder Vertragsverwaltung. **Mein Vertrag** verwendet die persönliche Verknüpfung `social_admins.person_id`; ein Name oder eine übergebene Personen-ID ersetzt diese Zuordnung nicht.

Wichtige Schutzmechanismen:

- Die Oberfläche zeigt passende Funktionen; die API und die Datenbank prüfen die aktuellen Rechte zusätzlich bei Zugriffen.
- Private Kontakt-, Bank-, Vertrags-, Beleg- und Signaturdaten liegen in geschützten Tabellen beziehungsweise privaten Storage-Buckets.
- Öffentliche Website-Feeds liefern nur dafür freigegebene Felder. Die internen APIs nutzen service-only RPCs und prüfen dort Benutzerstatus und Berechtigungen.
- Versionsnummern, Datenbanksperren und eindeutige Vorgangskennungen schützen vor veralteten Änderungen, Doppelbuchungen und wiederholten Aktionen.
- Unterschriften sind an die konkrete freigegebene Vertragsfassung gebunden. Archivierte PDFs und ihre Prüfsummen werden beim Download geprüft.
- Das Aktivitätsprotokoll dokumentiert Anmeldungen und Verwaltungsaktionen. Passwörter, Tokens, Beleginhalte, Bankverbindungen und gezeichnete Unterschriften gehören nicht in dieses Protokoll.

## Technischer Aufbau

Die Anwendung besteht aus einer browserseitigen Suite, einem **Sites-Worker** für die Auslieferung und einem **Supabase-Backend** mit Auth, PostgreSQL, Storage und Edge Functions.

```mermaid
flowchart TD
    Browser[Browser: Club Suite] --> Site[Sites-Worker: Oberfläche und öffentliche Lesefassungen]
    Browser -->|Anmeldung| Auth[Supabase Auth / suite-auth]
    Browser -->|Sitzungs-JWT| API[social-media-admin-api]
    API --> DB[(PostgreSQL und private RPCs)]
    API --> Files[(Private Storage-Buckets)]
    DB -->|Cron und Warteschlangen| Jobs[Social Worker / E-Mail-Worker]
    Jobs --> Instagram[Instagram-Publisher]
    Jobs --> Mail[E-Mail-Versand]
    Website[Vereinshomepage] --> Feeds[Website-Feeds und private Kontaktbrücke]
    Feeds --> DB
```

### Oberfläche und Build

`admin-site/admin-page.html` ist der Einstieg der Suite. Die zugehörigen `.mjs`- und `.css`-Dateien implementieren die einzelnen Arbeitsbereiche. Gemeinsame Modelle liegen unter `src/` und werden beim Build in die Oberfläche eingebettet. Die Oberfläche verwendet native Browser-Module und DOM-Funktionen.

```bash
npm run build
```

Der Build erzeugt unter anderem:

| Datei | Zweck |
| --- | --- |
| `dist/server/index.js` | Worker für die produktive Auslieferung einschließlich eingebetteter Oberfläche und Assets |
| `dist/.openai/hosting.json` | Hosting-Metadaten für das Buildartefakt |
| `.preview/index.html` | Gebaute Oberfläche als Grundlage der lokalen Vorschau |
| `.preview/schiedsrichter.html` | Gebaute Schiedsrichteransicht |
| `.preview/cashbook-assets.json` | Assets für lokale Routen und die installierbare App |

Der Build erzeugt außerdem gemeinsame Reader- und Icon-Assets. Änderungen erfolgen an den Quelldateien, anschließend wird neu gebaut. `dist/`, `output/` und generierte Edge-Assets sind in `.gitignore` ausgenommen; die eingecheckte `.preview/` wird durch den Build aktualisiert.

### Backend und Schnittstellen

| Komponente | Aufgabe |
| --- | --- |
| `social-media-admin-api` | Gemeinsamer geschützter API-Einstieg für die Suite-Bereiche |
| `suite-auth` | Vereinslogin und Sitzungs-/Benutzerkontext |
| `suite-trainer-accounts` | Kontrollierter administrativer Ablauf zur Anlage verknüpfter Trainerzugänge |
| `story-renderer`, `social-media-worker`, `fussball-de-sync` | Rendering, fällige Medienjobs und Spielplanimport |
| `editorial-publications` | Veröffentlichte Heft- und Newsletterfassungen |
| `website-sponsor-feed`, `website-trainers-feed` | Öffentliche freigegebene Vereinsdaten für die Homepage |
| `trainer-onboarding-import`, `trainer-contact-recipients` | Private Homepage-Anbindung für Trainerübernahme und Kontaktanfragen |
| `referee-coach-api` | Separater geschützter Schiedsrichter-/Erstattungsablauf für Trainer |
| `cashbook-alerts` | Zustellung der Kassenbenachrichtigungen aus der Warteschlange |
| `newsletter-unsubscribe-webhook` | Verarbeitung signierter Abmeldeereignisse und zugehöriger Bestätigungen |
| `stadium-magazine-feed` | Authentifizierter Stadionheft-Export für Integrationen |

Die gemeinsame serverseitige Fachlogik liegt in `supabase/functions/_shared/`. Datenbankschema, Rechte und RPC-Änderungen werden unter `supabase/migrations/` versioniert. `supabase/config.toml` legt pro Funktion unter anderem die JWT-Gateway-Prüfung fest. Funktionen ohne diese Gateway-Prüfung besitzen je nach Aufgabe eine eigene Authentifizierung, etwa über Signaturen, Cron-Secrets oder einmalige administrative Tokens; öffentliche Feeds sind bewusst auf lesende Freigabedaten beschränkt.

Supabase Cron verarbeitet unter anderem Medienjobs und Kassen-E-Mails. Die SQL-Migrationen enthalten die Zeitpläne und die bedingten Worker-Aufrufe. Der zentrale Zeitzonenbezug für Saison, Planung und Anzeige ist **Europe/Berlin**. Die aktuellen Betriebswerte und Secrets werden außerhalb des Repositorys verwaltet.

## Konfiguration und Veröffentlichung

[`.env.example`](.env.example) dokumentiert öffentliche Projektangaben und Platzhalter für serverseitige Konfiguration. Für die lokale Beispieldaten-Vorschau ist keine `.env` erforderlich. Die Datei ist eine Orientierung, kein automatischer Import in die produktiven Edge Functions. Die Browser-Projektkonfiguration ist derzeit in `admin-site/admin-page.html` eingebettet. Eine lokale `.env` ersetzt diese Werte nicht automatisch; ein Wechsel des Supabase-Projekts erfordert auch die Prüfung der eingebetteten Endpunkte und projektgebundenen Migrationen.

| Konfiguration | Einsatz |
| --- | --- |
| `SUPABASE_URL`, `SUPABASE_PROJECT_REF`, `SUPABASE_PUBLISHABLE_KEY` | Projektzuordnung und öffentliche Clientkonfiguration |
| `INSTAGRAM_TEST_MODE`, `INSTAGRAM_ACCOUNT_ID`, `INSTAGRAM_ACCESS_TOKEN`, `META_GRAPH_API_VERSION` | Instagram-Verbindung und Publishingmodus |
| `STORY_RENDER_ENDPOINT`, `STORY_RENDER_SECRET` | Optionaler Renderdienst und dessen Absicherung |
| `SOCIAL_WORKER_CRON_SECRET` | Geschützte Worker-Aufrufe; passend zum Vault-Eintrag konfigurieren |
| `GROQ_API_KEY`, `EDITORIAL_GROQ_MODEL` | Optionale sprachliche Textüberarbeitung in der Redaktion |
| `RESEND_API_KEY`, Absender- und Newsletter-Webhook-Einstellungen | E-Mail-Zustellung und Abmeldeverarbeitung |
| `REFEREE_BANK_ENCRYPTION_KEY` | Serverseitige Verschlüsselung der Erstattungs-Kontodaten |
| `RESOURCE_GEOCODER_URL`, `RESOURCE_ROUTER_URL` | Optionale abweichende Dienste für Ortssuche und Straßenrouten |

**Secrets bleiben serverseitig** in den vorgesehenen Supabase-/Hosting-Einstellungen beziehungsweise GitHub Actions Secrets. Service-Role-Schlüssel, Auth-Tokens und private Dokumente werden nicht in HTML, Konfigurationsbeispiele oder Git übernommen.

Der sichere Standard des Instagram-Publishers ist Testbetrieb: Erst der exakte Wert `INSTAGRAM_TEST_MODE=false` erlaubt echtes Publishing. Dieser Schalter betrifft **Instagram**, nicht die gesamte Suite. Vertragsfreigaben, Buchungen oder Kassenaktionen in der produktiven Anwendung speichern auch bei aktivem Instagram-Testmodus echte Vereinsdaten. Für Entwicklung und Funktionstests die lokale Vorschau beziehungsweise isolierte Testdatenbanken verwenden.

### Drei getrennte Bereitstellungsschritte

1. **Datenbank:** Benötigte Migrationen prüfen und in der passenden Reihenfolge anwenden. Neue Backend-Versionen müssen zu den vorhandenen Tabellen und RPCs passen.
2. **APIs:** Edge-Assets erzeugen und die betroffenen Edge Functions bereitstellen. JWT-Einstellungen und erforderliche statische Dateien aus `supabase/config.toml` übernehmen.
3. **Oberfläche:** Den geprüften Quellstand bauen und als neue Version der bestehenden Site veröffentlichen. Die `project_id` aus [`.openai/hosting.json`](.openai/hosting.json) beibehalten. Quellstand und Buildartefakt müssen zur gespeicherten Version gehören.

Für Änderungen an API-Antworten oder gemeinsam genutzten Modellen werden Backend und Oberfläche zusammen abgestimmt. Nach einer Veröffentlichung die Browserseite vollständig neu laden, damit eingebettete Module aus der neuen Fassung geladen werden.

Die GitHub-Workflows liegen unter [`.github/workflows/`](.github/workflows/):

- **`test.yml`:** Installiert die Abhängigkeiten und führt bei Push/PR `npm run check` aus.
- **`deploy-supabase-functions.yml`:** Erzeugt die Edge-Assets und deployt bei passenden Änderungen auf `main` die aufgeführten Funktionen. Voraussetzung ist `SUPABASE_ACCESS_TOKEN`; ohne das Secret werden die Deployment-Schritte übersprungen.
- **`render-preview.yml`:** Manueller Workflow für Motivexporte als Artefakt.

Datenbankmigrationen und die Veröffentlichung der Sites-Oberfläche erfolgen zusätzlich zum Edge-Function-Workflow. Statische SVG-Anzeigen und die eingebetteten Schrift-/Vorlagenassets müssen bei Backend-Deployments mit berücksichtigt werden.

Die ursprüngliche Anleitung zum Instagram-Produktivstart liegt unter [docs/howto-go-productive.md](docs/howto-go-productive.md). Ihr datierter Einrichtungsstand beschreibt frühere Betriebsannahmen; die aktuellen Konto-, Provider- und Secret-Einstellungen werden vor einem tatsächlichen Publishingtest geprüft.

## Tests und Prüfung

Der reguläre Projektcheck umfasst Strukturprüfungen und die Node-Tests:

```bash
npm run check
```

Für reine Node-Tests oder gezielte Bereiche:

```bash
npm test
node --test tests/trainer-compensation.test.mjs tests/trainer-contracts.test.mjs
node --test tests/trainer-contract-portal.test.mjs tests/trainer-contract-portal-download.test.mjs
```

Weitere vorhandene Prüfeinstiege:

| Befehl | Prüfumfang und Voraussetzung |
| --- | --- |
| `npm run build` | Einbettung der Module, Reader und Assets; erzeugt das Workerartefakt |
| `npm run test:auth` | Echter Auth-/Bootstrap-Handler mit lokalen Test-Sitzungen und abgefangenen Datenbankanfragen |
| `npm run test:resources:api` | Tatsächlicher API-Einstieg der Ressourcenverwaltung mit simuliertem Backend |
| `npm run test:sponsors:api` | API-Prüfungen des Sponsoringbereichs |
| `npm run test:cashbook:db` | Isolierter PostgreSQL-17-Dockercontainer; Kassenbuch und darin eingebundene Rollen-, Trainer-, Aktivitäts- und Hallentests |
| `npm run test:sponsors:db` | Isolierter PostgreSQL-17-Dockercontainer für Sponsoringmigrationen und Datenregeln |

Die Vertrags- und Finanz-API-Tests lassen sich mit derselben Import-Map ausführen, die auch die npm-API-Prüfungen verwenden:

```bash
npx --yes deno@2.9.6 test --allow-env --allow-read --no-check \
  --import-map=tests/resources-api-imports.json \
  tests/trainer-compensation-api.test.ts \
  tests/trainer-contract-api.test.ts \
  tests/trainer-contract-portal-api.test.ts \
  tests/trainer-finances-api.test.ts
```

`--no-check` ist hier Bestandteil des bestehenden Testaufrufs, keine Zusage eines vollständigen Typechecks. Unter `supabase/tests/` liegen zusätzliche SQL-Prüfungen, unter anderem für Verträge, Finanzübersicht und Ressourcen. Diese werden nach den benötigten Migrationen gezielt in einer geeigneten Testdatenbank ausgeführt; sie gehören nicht automatisch alle zu den beiden Docker-Prüfskripten.

Die lokale Browser-Vorschau ergänzt die automatisierten Tests: Formulare, unterschiedliche Rollen, Mobilansicht, Speichern/Verwerfen, PDF-Downloads, Entwurf/Freigabe/Unterschrift und Buchungskonflikte werden mit Beispieldaten geprüft. Fachmodelltests ersetzen nicht die Prüfung des tatsächlichen API-Einstiegs, und eine Vorschau mit Beispieldaten bestätigt noch keine produktiven Zugangsdaten oder externen Providerverbindungen.

## Social-Media-Motive lokal exportieren

Für die JPG-Erzeugung muss `magick` im Pfad verfügbar sein. Die Schriftdateien und deren Fontconfig liegen unter `brand/fonts/`.

```bash
npm run render:all
```

Dieser Befehl exportiert die vorhandenen Motivtypen als SVG und JPG nach `output/`. Einzelne Motive lassen sich so erzeugen:

```bash
npm run render -- --type announcement --input examples/match.json
npm run render -- --type lineup --input examples/match.json --lineup examples/lineup.json
npm run render -- --type result --input examples/match.json
npm run render -- --type report --input examples/match.json
npm run render -- --type post --input examples/post.json
npm run render -- --type story --input examples/story.json
npm run render -- --type birthday --input examples/birthday.json
```

`--photo <datei>` ergänzt ein Motivbild, `--output <verzeichnis>` wählt ein anderes Ausgabeverzeichnis. Für Berichtseiten stehen zusätzlich `--report-page`, `--report-page-count` und `--report-page-kind` zur Verfügung. Story-Motive verwenden 1080 × 1920 Pixel; Feed-Motive `post` und `report` verwenden 1080 × 1080 Pixel.

Bereits vorhandene Gestaltungsbeispiele:

| Spielankündigung | Aufstellung | Ergebnis |
| --- | --- | --- |
| ![Spielankündigung](previews/announcement.jpg) | ![Aufstellung](previews/lineup.jpg) | ![Ergebnis](previews/result.jpg) |

Das lokale SVG-/JPG-Rendering und das Online-Rendering haben eigene Ausführungswege. Für den Onlinebetrieb werden die eingebetteten Edge-Assets mit folgendem Befehl erzeugt:

```bash
npm run build:edge-assets
```

## Projektstruktur

```text
admin-site/            Suite-Oberfläche, Bereichsmodule, CSS und Buildskripte
  preview/             Lokale APIs und Beispieldaten
  stadium-reader/      Gemeinsame Darstellung für Heftvorschau und Lesefassungen
brand/                 Schriften, Logos, Farben und Gestaltungsgrundlagen
config/                Vereinsverzeichnis, Rollen- und Kontaktgrundlagen, Importkonfiguration
src/                   Gemeinsame Fachmodelle, Renderer und Dokumentlogik
  stadium-magazine/    Anzeigenformate und Layoutalgorithmen
supabase/
  functions/           Edge Functions und gemeinsame Backendmodule
  migrations/          Versionierte Schema-, Rechte- und RPC-Änderungen
  tests/               SQL- und weitere Backendprüfungen
scripts/               Build-, Vorschau-, Render-, Import- und Prüfeinstiege
examples/              Eingaben für lokale Motivexporte
previews/              Vorhandene Beispielmotive
templates/             SVG-Motive und E-Mail-Vorlagen
emails/nordstern-post/ Newslettervorlagen und übernommene Referenzausgaben
tests/                 Node- und Deno-API-Tests samt Testunterstützung
docs/                  Fachliche Abläufe und technische Detaildokumentation
.openai/hosting.json   Identität der bestehenden Sites-Veröffentlichung
.preview/              Gebaute lokale HTML-Vorschau
output/                Lokal erzeugte Motivexporte, nicht versioniert
dist/                  Produktives Worker-Buildartefakt, nicht versioniert
```

## Fehlersuche im Betrieb

| Situation | Ursache und nächster Schritt |
| --- | --- |
| Ein vorausgefüllter Vertrag lässt sich noch nicht unterschreiben. | Der Vertrag steht auf Entwurf. Die Verwaltung prüft Angaben und Vergütung und wählt **Freigeben · PDF erstellen**. Berechtigte Konten erreichen die Bearbeitung direkt aus „Mein Vertrag“. |
| Nach drei persönlichen Unterschriften bleibt der Vertrag offen. | Die unabhängige Vereinsgegenzeichnung und gegebenenfalls die geprüfte Elternzustimmung fehlen noch. Der Zähler am Vertragssymbol zeigt 0/4 bis 4/4 (drei Trainerunterschriften plus Vereinsgegenzeichnung). Blau markiert die eigene anstehende Aktion, Rot das Warten auf eine andere Person, Grün den Abschluss und Grau einen noch nicht freigeschalteten Schritt. Der Text neben den Symbolen benennt den nächsten Schritt. |
| Eine Auszahlungsabfrage ist noch nicht verfügbar. | Nach Vertragsabschluss kann die Auswahl bereits als Entwurf vorbereitet werden. Bis zum Stichtag ist sie änderbar; ab Fälligkeit wird die letzte Fassung persönlich unterschrieben. Ein vorgemerkter Entwurf zählt noch nicht als Unterschrift. Jeder Block braucht vor der Auszahlung eine unterschriebene Auswahl. Die Auswertung zeigt gesperrte Blöcke und bietet für gültige fällige Auszahlungsanträge eine separate Arbeitsliste als CSV. |
| Eine stornierte Vertragsfassung wird gesucht. | Das Archiv unterhalb der aktuellen Vertragsliste aufklappen. Suche und Mannschaftsauswahl der Verwaltung berücksichtigen auch die Archivfassungen. |
| „Mein Vertrag“ ist leer. | Das Konto braucht eine passende Personenverknüpfung und einen für diese Person vorbereiteten Vertrag. Ein gleich geschriebener Name allein stellt die Verbindung nicht her. |
| Nach einer Veröffentlichung erscheinen alte Texte oder Buttons. | Die Browserseite vollständig neu laden, etwa mit `Strg+R`. Das Nachladen von Vereinsdaten innerhalb einer geöffneten Seite ersetzt die eingebetteten Module nicht. |
| `npm run render:all` schlägt fehl. | Prüfen, ob `magick` installiert und ausführbar ist. Suite-Build und lokale JPG-Exporte haben unterschiedliche Voraussetzungen. |
| Eine Änderung wird mit Versionsmeldung abgewiesen. | Den aktuellen Datensatz neu laden und die Änderung auf diesem Stand prüfen. Änderungen aus einer anderen Sitzung können den alten Bearbeitungsstand ungültig machen. |

## Weiterführende Dokumentation

| Thema | Dokument |
| --- | --- |
| Gehaltskonzept, Investmentdiagramme und Finanzübersicht | [trainer-compensation.md](docs/trainer-compensation.md) |
| Vertragsverwaltung, persönliches Portal, PDF und Unterschriften | [trainer-contracts.md](docs/trainer-contracts.md) |
| Vereinsbus, Routing und freie Events | [ressourcenverwaltung.md](docs/ressourcenverwaltung.md) |
| Jugendkasse, Belege, Erstattungen und Benachrichtigungen | [cashbook.md](docs/cashbook.md) |
| Schiedsrichterverwaltung und Trainerzugang | [referees.md](docs/referees.md) |
| Erstattung vorgestreckter Schiedsrichtergebühren | [referee-expenses.md](docs/referee-expenses.md) |
| Redaktion und Stadionheft | [editorial-workspace.md](docs/editorial-workspace.md) |
| Nordstern Post und E-Mail-Export | [newsletter.md](docs/newsletter.md) |
| Newsletter-Abmeldung und Bestätigung | [newsletter-abmeldung.md](docs/newsletter-abmeldung.md) |
| Authentifizierter Stadionheft-Export | [stadium-magazine-feed.md](docs/stadium-magazine-feed.md) |
| Farben, Typografie und Vorlagen | [corporate-design.md](docs/corporate-design.md) · [HTML-Vorschau](docs/corporate-design.html) |
| Saisonmotive und Gestaltungsvorschläge | [seasonal-brand.md](docs/seasonal-brand.md) |
| Vereinswappen und Bildquellen | [vereinswappen.md](docs/vereinswappen.md) |
| Medienautomatik und Jobverarbeitung | [automation-architecture.md](docs/automation-architecture.md) |
| Ursprünglicher Instagram-Produktivstart | [howto-go-productive.md](docs/howto-go-productive.md) |
| Gemeinsamer Heftreader | [admin-site/stadium-reader/README.md](admin-site/stadium-reader/README.md) |
