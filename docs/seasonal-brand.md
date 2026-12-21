# Saisonmotive und Schneefall

Die freigestellten Weihnachts- und Ostermotive wurden mit dem integrierten Imagegen-Werkzeug als Bearbeitung der vorhandenen v2-Motive erstellt. Originalausgaben mit Alpha liegen unter:

- `admin-site/assets/brand-themes/sources/christmas-v3.png`
- `admin-site/assets/brand-themes/sources/easter-v3.png`

Die optimierten PNGs und WebPs liegen daneben unter `admin-site/assets/brand-themes/`. `src/brand-theme-versions.mjs` bestimmt die aktuellen Varianten. `node scripts/build-brand-theme-art.mjs` erzeugt die optimierten Motive und die eingebetteten WebPs für SVG-Vorschauen. Frühere v1/v2-Dateien bleiben für vorhandene Newsletterlinks erhalten. Neue Weihnachts- und Osternachrichten verwenden v3-PNGs; Fußball und Sommer bleiben bei v2.

Die Vereinshomepage verwendet eigene 1024-Pixel-WebPs unter `bsv-website/public/images/brand-themes/`. Das zentrale Theme wird dort wie bisher über die öffentliche Designkonfiguration übernommen; die neue Grafik enthält eine Krippe mit Maria, Josef und Jesus sowie Geschenke beziehungsweise zusätzliche Eier, Nest und Glocken.

Organische Wellen und Kreislinien gestalten den Kopf von Newsletter und Stadionheft. Das Farbschema **BSV · Weiß & Dunkelgrün** nutzt abgestufte helle Grautöne, auch mit den Motiven **Winter** und **Weihnachten**. Bei **Weihnachten** mit einer dunklen Palette verwendet der Kopf BSV-Dunkelgrün und warmes Gold. Die Formen entstehen aus `src/christmas-header.mjs`. Die Weihnachtsgrafik liegt unter `/brand/headers/christmas-v1.png`. Für ältere Links bleibt `/brand/headers/light-v1.png` erhalten.

Im hellen Newsletter-Kopf enthält `/brand/headers/light-v2.png` nur die halbtransparenten Wellen und Linien. Die Grundfarbe liegt auf einer eigenen Tabellenzelle. So bleibt sie auch bei automatischer Farbumkehr der Mail-App sichtbar. Für den Dark Mode legt die Vorlage Schrift und Hintergrund gemeinsam über `prefers-color-scheme` und Outlooks `data-ogsc` fest. Die [Dark-Mode-Unterstützung der Mail-Apps](https://www.litmus.com/blog/the-ultimate-guide-to-dark-mode-for-email-marketers) unterscheidet sich. Der Test `node tests/newsletter-contrast.test.mjs` prüft die Farben über allen Pixeln des Motivs sowie die Anpassung früherer Ausgaben beim Nachversand.

`src/seasonal-snow.mjs` und `admin-site/seasonal-snow.css` basieren auf dem gemeinsamen Schneeeffekt mit der Vereinshomepage. In der Suite erscheint der Schnee bei Weihnachten und Winter, in der Homepage-Beispielkarte und deren Vergrößerung. Die dekorative Ebene blockiert keine Klicks, ist für Screenreader ausgeblendet und wird bei reduzierter Bewegung, im Hintergrund oder im Druck deaktiviert. Der Wechsel zu einem anderen Motiv entfernt die Schneeflocken. Vorschauänderungen speichern kein Theme automatisch. Änderungen im Schwesterprojekt `bsv-website` müssen dort gesondert übernommen werden.

## Winter

Das Saisonmotiv `winter` zeigt einen Schneemann mit grün-weißem Strickschal und grüner Mütze, einen Fußball und eine kleine verschneite Tanne. Das freigestellte Original wurde mit dem integrierten Imagegen-Werkzeug erzeugt und liegt unter `admin-site/assets/brand-themes/sources/winter-v1.png`; der vollständige Prompt steht direkt daneben in `winter-v1.prompt.txt`. Die optimierten Dateien `winter-v1.webp` und `winter-v1.png` werden für die eingebetteten SVG-Vorschauen beziehungsweise den dauerhaften Newsletterpfad `/brand/themes/winter-v1.png` verwendet.

Das unabhängige Farbschema **Winter** in `src/suite-brand.mjs` behält das originale BSV-Dunkelgrün `#164f32` als Hauptfarbe für Panels und Bedienelemente. Eisblau `#bde4ed`, Schneeweiß `#f5fafc` und sanftes Gold `#ead8a4` ergänzen einen dunklen Hintergrund `#0c2630`; Textfarben sind `#c7dfe3` und `#142e36`. Motiv und Palette lassen sich einzeln kombinieren und werden erst durch **BSV-Standard speichern** übernommen.

Migration `20261208100725_winter_theme.sql` ergänzt den erlaubten Theme-Schlüssel und die Validierung der bestehenden Speicherfunktion. Vor dem produktiven Einsatz ist sie zusammen mit dem Suite-Build bereitzustellen. Die Umsetzung aktiviert kein gespeichertes Theme automatisch.

## Verwendete Bildprompts

Modus: integriertes Imagegen, jeweils Bildbearbeitung mit dem vorhandenen v2-Motiv als Referenz und `transparent_background=true`.

### Weihnachten

Use case: precise-object-edit. Edit target: the attached photographic Christmas tree cutout used as a club website motif. Preserve this exact realistic evergreen tree, golden star, warm white fairy lights and gold ornaments, with the complete tree visible and uncropped. Add a harmonious scene at the foot of the tree: a clearly recognizable small wooden Christmas nativity stable with Mary, Joseph and baby Jesus in the manger, plus six wrapped gifts of different sizes in forest green, cream and gold with ribbon bows around and beside the stable. The tree remains the dominant subject; the nativity and gifts form a compact but clearly visible foreground across the bottom quarter. Match the existing photographic lighting and perspective. A square composition with small transparent margins and natural contact shadows only under the objects, no floor or background panel. Genuinely transparent alpha background throughout the empty space. No text, logos, watermark, border, or snow animation. Return one finished standalone image.

### Ostern

Use case: precise-object-edit. Edit target: the attached photographic Easter hare cutout used as a club website motif. Keep the same realistic friendly hare, its fur, ears, pose, expression, lighting, and the existing green-and-cream patterned eggs. Enrich the scene at the hare's feet with about ten additional beautiful Easter eggs in varied sizes, mainly cream, sage green, forest green and soft gold, several delicate botanical and striped patterns, a low small nest with a few eggs, and two small golden decorative Easter bells with soft green ribbons. Arrange everything naturally as a lush but compact spring display at the base, without covering the hare's face or ears. Keep the whole hare and objects uncropped. Match the high quality photographic style and soft lighting of the edit target. A square composition with small transparent margins. Genuinely transparent alpha background, no background scene or floor, only subtle contact shadows beneath the objects. No text, logos, watermark or border. Return one finished standalone image.


## Farbschemavorschläge

Im BSV-Standard stehen neben den ursprünglichen Vereinsfarben fünf Vorschläge bereit: Girls’ Day, CSD/Regenbogen, Sommerfest, Vereinsjubiläum und Flutlichtcup. Die Auswahl ist eine Vorschau. Erst **BSV-Standard speichern** übernimmt die sieben Farben. Der Speichern-Button wird bei Änderungen hervorgehoben; **Änderungen zurücksetzen** stellt den gespeicherten Stand wieder her. Unter **Einzelne Farben anpassen** bleiben alle Farbfelder zugänglich. Palette und saisonales Motiv lassen sich unabhängig kombinieren; es gibt keine automatische Umschaltung an Terminen.

`src/suite-brand.mjs` enthält die Vorschläge und erkennt die passende Palette aus den gespeicherten sieben Hex-Farben. Individuelle Abweichungen werden als eigenes Farbschema angezeigt. Die CSD-Palette ergänzt eine Leiste in sechs Regenbogenfarben in Suite, Vorschauen, SVG-Downloads, Briefvorlage, E-Mail-HTML und Stadionheft. Die E-Mail-Leiste nutzt Tabellenzellen mit Hintergrundfarben und benötigt weder Bilder noch CSS-Verläufe. Die Vereinshomepage erkennt denselben CSD-Farbstand in `bsv-website/src/utils/club-brand.mjs` und zeigt die Leiste ebenfalls. Beide Modelle werden mit denselben sieben CSD-Farbwerten geprüft. Veröffentlichte Ausgaben verwenden weiterhin ihre gespeicherten Farben, statt den aktuellen globalen Stand nachzuladen.


## Girls’ Day

Als eigenes Theme `girls_day` stehen vier jubelnde, KI-generierte junge Fußballerinnen in Grün-Weiß zur Auswahl. Das freigestellte Original liegt unter `admin-site/assets/brand-themes/sources/girls_day-v1.png`, der verwendete Bildprompt direkt daneben. Die Suite bettet ein 480-Pixel-WebP in SVG-Vorschauen ein; Newsletter erhalten das dauerhafte PNG `/brand/themes/girls_day-v1.png`. Die Vereinshomepage verwendet ein transparentes 1024-Pixel-WebP. Die Auswahl ist unabhängig vom Girls’-Day-Farbschema und wird erst durch Speichern übernommen.

Migration `20261103103932_girls_day_theme.sql` erweitert ausschließlich die erlaubten Theme-Schlüssel und die Validierung der bestehenden service-only Speicherfunktion. Aktuelles Theme, Farben, Berechtigungen und gespeicherte Veröffentlichungen werden nicht umgestellt. Die Speicherprüfung wurde in einer zurückgerollten Transaktion für gültiges Theme, unbekanntes Theme und fehlende Berechtigung geprüft.


## BSV green palettes and Girls’ Day revision (2026-11-03)

Two additional proposals, `bsv_meadow` and `bsv_light`, keep the BSV green identity. The light proposal uses a pale green hero with dark green foreground roles, including newsletter headers/footers and website links. Choosing a proposal remains a draft until the existing Save action.

Girls’ Day v2 changes the players’ socks to black; the v1 image and durable newsletter URL remain available. SVG previews and newsletter headers add a crisp Girls’ Day title and visible AI disclosure. The website uses the football player’s desktop height calculation for this motif, with responsive sizing on smaller screens, a separate title badge, and the existing linked AI disclosure. The original edit prompt is stored beside the source PNG. No saved live theme or palette is activated during implementation or QA.
