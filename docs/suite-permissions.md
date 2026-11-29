# Rollen und Berechtigungen der Club Suite

Benutzer können mehrere Rollen gleichzeitig erhalten. Die wirksamen Rechte sind die Vereinigung aller Rollenrechte und der persönlichen Zusatzrechte. Beim Entfernen einer Rolle entfallen nur ihre Rechte; Freigaben aus anderen Rollen bleiben wirksam. Rollenänderungen gelten beim nächsten API-Aufruf, unabhängig von der bestehenden Anmeldung.

In **Benutzer → Rollen & Rechte** werden die Vorlagen nach Bereichen bearbeitet. Eine Bereichs-Checkbox wählt alle veränderbaren Komponenten; die Einzel-Checkboxen erlauben eine Teilauswahl. Eine teilweise freigegebene Gruppe zeigt einen Strich. Dieselbe Auswahl steht im Bearbeitungsdialog eines Benutzers für persönliche Zusatzrechte zur Verfügung. Geerbte Rollenrechte sind dort schreibgeschützt.

| Rolle | Vorgabe |
| --- | --- |
| Super-Admin | Alle Komponenten; Systemrolle bleibt geschützt |
| Benutzer | Social Media |
| Trainer / Betreuer | Hallentraining und Ressourcen; eigener Vertrag bei vorhandener Zuordnung |
| Jugendleitung | Bisherige Rechte: Kassenbuch, Ehrenamtliche/Trainerverwaltung, Hallentraining und Ressourcen |
| Kasse | Kassenbuch gemäß Finanzzuordnung |
| Vorstand | Termine, Ehrenamtliche/Trainerverwaltung, Hallentraining und Ressourcen |
| Vereinsverwaltung | Termine und Ehrenamtliche/Trainerverwaltung |
| Förderverein | Termine und Ressourcen |
| Veranstaltungen | Termine und Ressourcen |
| Redaktion | Stadionheft und Newsletter |
| Sponsorenverwaltung | Sponsoring |
| Schiedsrichteradmin | Schiedsrichterverwaltung |

Die Vorlagen können durch Super-Admins angepasst werden. Die Zugehörigkeit zum Förderverein allein erteilt keinen Zugriff auf Personal-, Finanz- oder Benutzerverwaltung. Trainer-, Mannschafts- und Ehrenamtlichenverwaltung verwenden weiterhin ihr gemeinsames bestehendes Bereichsrecht; das wird in der Auswahl ausdrücklich beschrieben. Kassenbuch- und Vertragsfunktionen prüfen zusätzlich die finanzielle bzw. persönliche Zuordnung.

Termine, Stadionheft und Newsletter haben unabhängige Rechte. Das bisherige Recht `editorial` wird bei der Migration verlustfrei in diese drei Komponenten aufgelöst. Veröffentlichte Heftartikel bleiben als Datenquelle für Newsletter verfügbar, auch wenn der Benutzer keine Stadionhefte bearbeiten darf. Direkte Artikel- und Ausgabenaktionen prüfen die gespeicherte Art und Zugehörigkeit; eine manipulierte Ausgabe-ID erweitert keine Rechte.

`suite_role_keys` enthält die Rollen eines Benutzers. `suite_role_key` bleibt als kompatible Hauptrolle erhalten (Priorität: Super-Admin, Kasse, Jugendleitung, Trainer). `access_areas` wird serverseitig aus allen Rollen und Zusatzrechten berechnet. Rollen und Verwaltungs-RPCs sind ausschließlich über die authentifizierte Admin-API und ihre Service-Verbindung zugänglich. Der eigene Super-Admin-Zugang kann nicht herabgestuft werden.

Prüfungen: `tests/suite-access.test.mjs`, `tests/suite-start.test.mjs`, `tests/suite-dashboard.test.mjs`, `tests/suite-editorial-access.test.mjs` und `supabase/tests/suite-multi-roles.sql`. Die SQL-Prüfung nur innerhalb einer zurückgerollten Transaktion ausführen; sie ändert temporär Rollenvorlagen.

Das Admin-API-Paket wird mit `node scripts/package-edge-function.mjs social-media-admin-api /tmp/admin-api.json` vorbereitet. Dabei werden ausschließlich ungenutzte Story-Vorlagen und Story-Bilddaten aus dem Deployment ausgelassen; die beiden benötigten PDF-Schriften bleiben bytegleich erhalten. So bleibt das Funktionspaket unter der Größenbegrenzung. Zusätzliche Verbraucher dieser Assets führen absichtlich zu einem Fehler und erfordern eine Prüfung der Paketierung.
