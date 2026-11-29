# BLICK — Demo-Shop für Tracking und KI-Werbung

BLICK ist ein Lernshop für Workshops mit 90 fiktiven Produkten aus neun Kategorien, getrennten Teilnahmen, Shopping-Budget und persönlichen sowie gemeinsamen Auswertungen. Er verbindet Produktseiten, Klicktracking, Interessenprofile, personalisierte Anzeigen und einen vollständigen Demo-Checkout.

## Starten

Node.js ab Version 22 wird benötigt. Zusätzliche Pakete sind für diese Anwendung nicht erforderlich.

```sh
cp .env.example .env
# In .env ein eigenes ADMIN_PASSWORD setzen.
npm start
```

Den Shop unter http://127.0.0.1:3000 und das Backend unter http://127.0.0.1:3000/admin öffnen. Beenden mit `Ctrl+C`. Läuft bereits eine ältere Version, den bisherigen Prozess mit `Ctrl+C` beenden und neu starten.

Ein alternatives Beispiel mit anderem Port folgt.

```sh
PORT=3001 npm start
```

`npm run dev` startet mit automatischem Server-Neustart bei Codeänderungen. Frontend-Änderungen werden nach dem Neuladen des Browsers sichtbar. Der Server bindet an `127.0.0.1` und ist auf diesem Computer erreichbar.

## Wo der KI-Aspekt steckt

Die Anwendung unterstützt zwei Auswertungen, deren Herkunft in Profil und Anzeigen sichtbar ist.

| Betriebsart | Verhalten |
| --- | --- |
| Lokale Punkteauswertung | Gewichtet Aktionen, findet die stärkste Kategorie, bevorzugt bisher ungesehene Artikel und wählt einen vordefinierten Anzeigentext. Funktioniert offline. |
| Echte KI | Übermittelt zusammengefasste Produktaktionen an die OpenAI Responses API. Das Modell formuliert eine Interessenvermutung samt Unsicherheit, wählt bis zu acht Produkte mit Begründungen und erstellt passende Werbetexte. |

Mit gesetztem `OPENAI_API_KEY` kann jede Person beim Einstieg freiwillig der KI-Auswertung zustimmen oder sie später unter Einstellungen einschalten. Standardmodell ist `gpt-6-luna`; `OPENAI_MODEL` wählt das Modell serverseitig. Render: Service → Environment → Schlüssel und Modell setzen → Save, rebuild and deploy. Ohne Zustimmung erfolgen keine externen Aufrufe.

Die KI berücksichtigt aggregierte Aktionen, freiwillige Kategorien und Einkaufsziel, Merkliste und bewusst gewählte Warenkorbartikel. Automatisch ergänzte Artikel gelten nicht als positives Signal. Sie wählt bis zu acht Produkte, einschließlich Ergänzungen und neuer Entdeckungen, und erstellt Anzeigen sowie beim Abschluss das persönliche Interessenprofil. Admins können jedes laufende und fertige Profil einzeln ansehen und vergleichen. Fertige Auswertungen bleiben ausschließlich im RAM bis die Runde über „Alle Teilnahmen löschen“ beendet wird. Einzelne Klickereignisse werden beim Abschluss gelöscht. Teilnehmende können ihr fertiges Profil über einen separaten HttpOnly-Löschcookie ebenfalls löschen. Ein Serverneustart löscht sämtliche Daten.

Es werden standardmäßig höchstens 200 Aufrufe pro Serverstart und fünf pro Teilnahme zugelassen (davon einer für den Abschluss reserviert), höchstens zwei gleichzeitig mit maximal 25 Sekunden Wartezeit bei Auslastung, keine automatischen Wiederholungen. `OPENAI_MAX_REQUESTS` (0–1000) und `OPENAI_MAX_SESSION_REQUESTS` (0–10) können diese Grenzen ändern. Die Zähler liegen im RAM und starten bei Neustart erneut. Diese Mengenbegrenzung ist kein garantierter Dollarhöchstbetrag. Automatisches Aufladen im API-Konto ausgeschaltet lassen.

`store: false` verhindert keine Missbrauchsschutz-Protokolle bei OpenAI: Inhalte können dort standardmäßig bis zu 30 Tage aufbewahrt werden. Darauf weist die freiwillige Zustimmung hin. Die lokale Löschung entfernt keine bereits übermittelten Inhalte bei OpenAI.

Der Schlüssel bleibt serverseitig. `.env` ist in `.gitignore` aufgenommen. API-Aufrufe können Kosten im verwendeten OpenAI-Konto verursachen.

Das Modell erhält Produkt-ID, Kategorie, Aktionsart und Häufigkeit sowie den Produktkatalog und ausgeschlossene Kategorien. Sitzungs-ID, Cookies, genaue Aktionszeitstempel und vollständige Bestelldaten werden ausgelassen. Die Anwendung verwendet `store: false`. Beim Ausschalten der KI wird die laufende Auswertung abgebrochen und ihre lokale Antwort verworfen.

Die Implementierung verwendet strukturierte JSON-Ausgaben und prüft Produkt-IDs, Ausschlüsse, eindeutige Empfehlungen sowie tatsächlich beobachtete Belege. Modelltexte werden vor der Darstellung als HTML maskiert. Mehrere schnelle Aktionen werden gebündelt, zwischen Analyse-Starts liegen mindestens zwanzig Sekunden pro laufender Auswertungsfolge. Ein Aufruf wird nach fünfundzwanzig Sekunden abgebrochen. Bei Fehlern übernimmt die lokale Auswertung und das Backend zeigt den Grund an.

Grundlagen sind die offizielle Dokumentation zu [Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs?api-mode=responses) und die [Modellbeschreibung](https://developers.openai.com/api/docs/models/gpt-4.1-mini).

## Wie Werbung geschaltet wird

Nach einem Produktaufruf kann der Shop beispielsweise Gaming als stärkste Kategorie vermuten. Daraus entstehen passende Produktempfehlungen. Eine Anzeige bewirbt eines dieser Produkte mit Bild, Text und Link zur Produktseite.

Mit aktivierter KI kommen Auswahl, Begründungen und die Anzeigentexte vom Modell. Die Oberfläche zeigt „KI-generiert“. Im lokalen Modus zeigt sie „Regelbasiert personalisiert“ beziehungsweise „Allgemeine Anzeige“.

Die Anzeigen erscheinen innerhalb des Demo-Shops auf Startseite, Produktseiten und zur Kontrolle im Profil und Backend. Ein externes Werbenetzwerk ist für dieses Unterrichtsexperiment nicht angebunden.

Die Schalter wirken unabhängig voneinander.

| Schalter | Wirkung |
| --- | --- |
| Tracking | Stoppt neue Profil-Ereignisse. Bestehende Daten können weiter ausgewertet oder gelöscht werden. |
| Personalisierung | Schaltet auf allgemeine Produktauswahl und allgemeine Anzeigen um. Die echte KI pausiert. |
| Werbung | Blendet sämtliche Anzeigen im Shop aus. Empfehlungen bleiben verfügbar. |
| Dark Patterns | Schaltet alle simulierten Verkaufstricks gemeinsam ab. |
| Echte KI verwenden | Mit freiwilliger Zustimmung aktivierbar, jederzeit abschaltbar. |

## Karussell und Kategorien

Der Hero der Startseite zeigt ein horizontales Karussell mit vier verlinkten Produkten. Foto und Produktbeschriftung führen direkt zur Produktseite. Ohne Interessenprofil enthält es eine allgemeine Auswahl mit Sound Over als erstem Produkt. Bei aktiver Personalisierung verwendet es die aktuellen Empfehlungen.

Der automatische Wechsel erfolgt alle sechs Sekunden. Vor/Zurück, die Produktpunkte und eine Pause-Taste erlauben manuelle Bedienung. Bei Hover, Tastaturfokus und verborgenem Browser-Tab pausiert der Wechsel. Mit reduzierten Bewegungen startet es pausiert. Bei ausgeschalteter Werbung zeigt der Hero ein einzelnes, verlinktes Sortimentmotiv.

`/kategorien` zeigt neun bebilderte Kategorien mit tatsächlicher Produktanzahl und Einstiegspreis. Jede Kategorie besitzt eine eigene Adresse, etwa `/kategorie/sport` oder `/kategorie/kreativitaet`. Dort stehen die passenden Produkte mit Suche und Sortierung. Kategorie-Auswahl, Produkt-Breadcrumbs und Links auf der Startseite führen zu diesen Seiten. Die Adressen sind direkt aufrufbar und unterstützen die Zurück-Taste des Browsers.

## Produktseiten und Dark Patterns

Jedes Produkt hat eine direkt aufrufbare Seite wie `/produkt/p13`. Dazu gehören Foto, Beschreibung, aktueller Preis, Lieferinformationen, Merkliste, Warenkorbaktionen, Zubehör und weitere Artikel der Kategorie.

Größen passen zum Produkttyp: Easy Cap hat One Size, Off Day die Kleidergrößen XS bis XL und Cloud Socks drei Größenbereiche. Beim Everyday Runner stehen EU 36 bis 45 sowie UK, US Herren und US Damen zur Auswahl. Der Wechsel des Größensystems erhält die ausgewählte physische Größe. Die aufklappbare Tabelle verwendet als Demo-Zuordnung die [Nike-Größentabelle für Erwachsenenschuhe](https://www.nike.com/gb/size-fit/mens-footwear); Passformen realer Marken können abweichen.

Bei mehreren Größen ist vor dem Hinzufügen eine Auswahl erforderlich. Unterschiedliche Größen desselben Produkts bilden eigene Warenkorbpositionen. Die Größe lässt sich dort ändern und erscheint auch beim Prüfen und auf der Bestellbestätigung. Gleiche Varianten werden zusammengeführt. Automatisch ergänzte Socken passen zur gewählten EU-Schuhgröße. Die API akzeptiert bei `/api/cart` eine `variantId`; `/api/cart/variant` ändert eine Position anhand von `lineId` und `variantId`.

Jedes Produkt erhält pro Sitzung zufällig genau einen von vier Verkaufstricks. Die Verteilung ist ausgeglichen, je 22 oder 23 Produkte erhalten denselben Typ. Die Zuordnung bleibt bei Seitenwechseln, Neuladen und Änderungen der Schalter stabil. Eine neue Teilnahme verteilt die Beispiele neu.

Die Typen lassen sich in den Einstellungen oder im Backend abschalten. Ein deaktivierter Typ entfällt bei den betroffenen Produkten. Auf jeder Produktseite lässt sich das einzelne Beispiel zusätzlich unter „Einstellungen für dieses Produkt“ deaktivieren. Die Admin-Ansicht kann die Hauptschalter pro laufender Teilnahme ändern und Vorgaben für neue Teilnahmen festlegen.

| Verkaufstrick | Verhalten in der Demo |
| --- | --- |
| Countdown | Fünf Minuten lang 20 % Demo-Rabatt mit Originalpreis, Angebotspreis und Prozentangabe. Preis gilt auch im Warenkorb, Budget und Checkout. Bei Ablauf oder deaktiviertem Pattern gilt wieder der reguläre Preis; eine veraltete Checkout-Übersicht wird zurückgewiesen. Seitenwechsel und Neuladen setzen die Zeit nicht zurück. |
| Geringe Lagerbestände | Produktabhängige, künstlich niedrige Stückzahlen vermitteln Knappheit. |
| Live-Aktivitäten | Wechselnde Besucherzahlen, Kauf- und Warenkorbmeldungen vermitteln soziale Bestätigung. Alle Meldungen sind simuliert. |
| Sneak into Basket | Bei einem Produkt mit dieser Zuordnung wird beim bewussten Hinzufügen ein passender Zusatzartikel automatisch ergänzt, zum Beispiel Headset zum Controller oder Plektren zur Gitarre. |

Automatisch ergänzte Artikel erhöhen die Gesamtsumme. Im Warenkorb, beim Prüfen und auf der Bestätigung sind sie als automatisch ergänzt erkennbar und entfernbar. Sie zählen nicht als eigene Interessenaktion. Ein entfernter Zusatzartikel wird während derselben Sitzung nicht erneut automatisch ergänzt. Beim Ausschalten von Sneak into Basket oder des Hauptschalters werden verbleibende automatische Artikel entfernt. Bewusst hinzugefügte Artikel bleiben erhalten.

Die Einführung erklärt die Simulation vor dem ersten Stöbern. Der Checkout verwendet eine feste fiktive Lieferadresse und fiktive Zahlungsarten. Die drei Schritte sind Lieferung, Zahlung und Prüfung. Der Abschluss erzeugt eine Demo-Bestätigung mit den gekauften Artikeln und leert den Warenkorb. Sämtliche Beträge werden serverseitig berechnet. Ein zwischenzeitlich veränderter Warenkorb muss erneut geprüft werden, wiederholte Abschlussanfragen derselben Bestellung erzeugen keinen zweiten Einkauf.

## Vorschlag für einen Durchlauf

1. Unter `/teilnehmen` mit einem Spitznamen starten, Hinweise lesen und das fiktive Budget wählen, sofern die Workshop-Leitung die eigene Auswahl erlaubt. Danach Produkte ansehen, merken und zum Warenkorb hinzufügen.
2. Die Empfehlungen und Anzeige auf der Produktseite ansehen.
3. Im Warenkorb den automatisch ergänzten Artikel und die veränderte Summe entdecken.
4. Einen Demo-Kauf abschließen, die eigene Auswahl prüfen und „Teilnahme beenden & auswerten“ wählen.
5. Im Profil die erfassten Aktionen und die Begründungen untersuchen.
6. Dark Patterns, Personalisierung und Tracking nacheinander ausschalten und erneut stöbern.

## Daten und Interessenpunkte

| Aktion | Punkte |
| --- | --- |
| Produkt anklicken | 1 |
| Produktseite öffnen | 2 |
| Favorit hinzufügen | 3 |
| Zum Warenkorb hinzufügen | 5 |

Ein Produktaufruf erzeugt einen Klick und eine Seitenaktion, zusammen 3 Punkte. Entfernen aus Merkliste oder Warenkorb zieht frühere Punkte nicht ab. Die angezeigten Prozentwerte beschreiben den Anteil an den Aktionspunkten und sind keine Wahrscheinlichkeiten für tatsächliche Interessen. Mit aktiver KI bleiben diese Punkte als nachvollziehbare Referenz sichtbar, das Modell begründet seine eigene Produktauswahl gesondert.

„Trifft auf mich nicht zu“ schließt eine Kategorie von personalisierten Empfehlungen aus. „Keines interessiert mich“ zeigt eine allgemeine Auswahl. „Profil und Klickverlauf löschen“ entfernt die Interessenaktionen, Beobachtungen und KI-Antwort. Bestellungen und Teilnahme bleiben dabei erhalten. „Meine gesamte Teilnahme löschen“ entfernt zusätzlich Warenkorb, Merkliste, Bestellungen und Auswertung.

## Teilnahmen nur während der Sitzung

- `/teilnehmen`: Spitzname (kein voller Name erforderlich), Hinweise und optional eigenes Startbudget. Gleiche Spitznamen bleiben durch zufällige Teilnahme-IDs getrennt.
- **Orientierungsbudget:** Überschreiten ist erlaubt und wird ausgewertet.
- **Festes Budget:** Der Server verhindert Bestellungen, deren Summe zusammen mit früheren Bestellungen das Limit überschreitet. Automatisch ergänzte Artikel zählen mit.
- `/auswertung`: Während der Teilnahme ein Zwischenstand; nach Abschluss eine einmalig an den Browser übergebene Auswertung mit Budgetvergleich, Interessen, Anzeigen und Bestellungen. Die ausführliche Abschlussauswertung und die lokale Rückmeldung existieren im JavaScript-Arbeitsspeicher des offenen Tabs; die Zusammenfassung für den Admin bleibt im Server-RAM bis zum Rundenende. Es gibt keinen Download und keine Speicherung in Local Storage, Session Storage oder IndexedDB.
- **Teilnahme beenden:** Erstellt das finale Interessenprofil und entfernt die einzelnen Ereignisse vom Server. Die Zusammenfassung bleibt für den Admin bis zum Ende der Runde ausschließlich im RAM. Der Browser erhält einmalig den ausführlichen Bericht; dort lässt sich auch die serverseitige Zusammenfassung löschen.
- **Admin:** `/admin` erfordert `ADMIN_PASSWORD`. Übersicht je Runde mit laufenden und abgeschlossenen Einzelprofilen, gemeinsamen Kennzahlen, einzelnen Löschfunktionen und „Alle Teilnahmen dieser Runde löschen“. Letzteres beendet die Runde und löscht sämtliche zugehörigen Daten. Die Ansicht aktualisiert sich im sichtbaren Tab alle fünf Sekunden.
- **Löschen:** Admins können einzelne Teilnahmen oder alle Teilnahmen einer Runde löschen. Bei der gesamten Runde ist der Rundennamen einzugeben; die Runde wird anschließend geschlossen. Die Summen werden beim nächsten Abruf aus den verbleibenden Profilen neu berechnet. Die Anwendung erstellt keine Exporte oder Datenbank-Backups.

Anzeigenkontakte zählen bei mindestens 50 % Sichtbarkeit pro Seitenaufruf und Anzeigenplatz. Anzeigenklicks und sichtbare Countdown-/Knappheits-/Aktivitäts-Signale werden getrennt von Interessenpunkten erfasst. Ohne Tracking entstehen keine neuen Beobachtungen. Die Kennzahlen zeigen Zusammenhänge, keine bewiesene Werbewirkung. Gruppenvergleiche verwenden aktuelle Einstellungen; es gibt keine zufällige Gruppenzuteilung.

Es gibt keine Datenbank und keine Dateispeicherung für Teilnahmen. `storage.js` verwaltet ausschließlich JavaScript-Maps im Arbeitsspeicher. `DATABASE_PATH` wird nicht verwendet. Ein Server-Neustart verwirft alle Profile, Daten und Rundenvorgaben. Browserzugriff erfolgt über einen HttpOnly-/SameSite-Sitzungscookie ohne dauerhafte Laufzeit, beim Hosting zusätzlich `Secure`. Der Admin-Bericht enthält die öffentliche Teilnahme-ID, nicht den Sitzungsschlüssel. Admin-Anmeldungen verfallen nach acht Stunden oder beim Server-Neustart.

Logo- und Footer-Links navigieren innerhalb der App. Neuladen und vollständige Navigation löschen keine laufende Teilnahme; der Session-Cookie stellt sie wieder her. Es werden keine Profildaten im Browser gespeichert. Eine ausdrückliche Löschung entfernt die Teilnahme sofort. Verlassene laufende Teilnahmen verfallen nach 30 Minuten ohne Aktivität, spätestens nach zwei Stunden; der Server prüft dies vor API-Aufrufen und jede Sekunde. Die ausführliche Abschlussauswertung wird beim Verlassen aus dem Tab entfernt; die Admin-Zusammenfassung bleibt bis zum Rundenende im RAM.

Zwei Tabs desselben Browsers verwenden dieselbe Teilnahme. Explizites Beenden oder Löschen gilt für die gemeinsame Teilnahme aller Tabs. Das reine Schließen oder Neuladen eines Tabs löscht sie nicht. Für parallele Personen getrennte Geräte oder Browserprofile verwenden. Der Server ist für eine einzelne Instanz vorgesehen. Pro Runde werden höchstens 500 laufende und abgeschlossene Teilnahmen zusammen zugelassen. Das ist eine Schutzgrenze, keine durch einen Lasttest bestätigte Kapazitätsangabe.

## GitHub und Hosting

GitHub speichert den Quellcode. Für die gemeinsame Live-Admin-Ansicht und das Node-Backend ist zusätzlich ein Web-Service erforderlich; GitHub Pages allein führt diesen Server nicht aus.

Das Repository enthält `Dockerfile`, `.dockerignore`, `render.yaml` und GitHub Actions für Syntaxprüfung und Tests. `.env`, Datenbanken und Workshop-Daten sind vom Git- und Docker-Upload ausgeschlossen.

Die Render-Vorlage verwendet nun eine einzelne Docker-Web-Service-Instanz im Free-Tarif ohne Datenträger. Die Anwendung benötigt keinen dauerhaften Speicher. Neustarts oder Pausen des Hosting-Anbieters verwerfen laufende Teilnahmen; das ist bei der Workshop-Planung zu berücksichtigen. Anleitung: [Render mit Docker](https://render.com/docs/docker), [Grenzen des kostenlosen Betriebs](https://render.com/docs/free).

Beim Hosting setzen:

```env
NODE_ENV=production
HOST=0.0.0.0
ADMIN_PASSWORD=ein-eigenes-geheimes-passwort
PUBLIC_ORIGIN=https://deine-tatsaechliche-shop-adresse
```

`ADMIN_PASSWORD` muss im Produktionsbetrieb mindestens zwölf Zeichen haben; `PUBLIC_ORIGIN` muss die exakte HTTPS-Adresse ohne abschließenden Schrägstrich sein. Der Start wird ohne diese Angaben abgebrochen. Geheimnisse gehören in die Umgebungsvariablen des Hosting-Anbieters. `PORT` wird vom Anbieter gesetzt. `/healthz` dient als Healthcheck. Vor dem Workshop den vollständigen Ablauf mit zwei Geräten testen und die Löschung der Einzelereignisse beim Abschluss sowie aller Profile am Rundenende und den automatischen Ablauf verlassener Sitzungen prüfen.

Die Konfiguration ist vorbereitet; eine öffentliche Bereitstellung ist damit noch nicht erfolgt.

## Dateien und Prüfung

| Datei | Aufgabe |
| --- | --- |
| `server.js` | HTTP-Server, Sitzungscookie, Routing und API |
| `experiment.js` | Profilgewichtung, Anzeigenauswahl, Warenkorb, Dark Patterns und Checkout |
| `ai.js` | OpenAI-Anbindung, strukturierte Antworten, Validierung und Abbruch veralteter Analysen |
| `catalog.js`, `catalog-extra.js` | 90 Produkte, neun Kategorien, Preise, Größen und Zubehörzuordnungen |
| `storage.js` | Ausschließlich flüchtige Maps für laufende Teilnahmen und Workshop-Runden |
| `workshop.js` | Budget, Einzelberichte, Beobachtungen und gemeinsame Kennzahlen |
| `auth.js` | Admin-Anmeldung mit begrenzten Anmeldeversuchen |
| `public/app.js` | Shop, Produktseiten, Verwaltung und Checkout |
| `public/style.css` | Responsive Gestaltung |
| `.env.example` | Vorlage für die optionale KI-Konfiguration |
| `test/` | Regressionstests für Profil, automatische Artikel, Checkout und KI-Antworten |

```sh
npm run check
npm test
```

Die automatisierten Prüfungen decken insbesondere automatische Zusatzartikel ohne falsche Interessenpunkte, das Ausschalten der Tricks, serverseitige Summen, Änderungen während des Checkouts, doppelte Abschlussanfragen, ausgelassene Sitzungsdaten und die Validierung von Modellantworten ab. Die externe API wird dabei durch kontrollierte Antworten ersetzt. Die echte Render-Anbindung wurde mit einer fiktiven Teilnahme geprüft: gpt-6-luna lieferte eine KI-Anzeige, acht Empfehlungen und das Abschlussprofil. Das Testprofil wurde anschließend gelöscht.

Die Größen-Erweiterung ist zusätzlich durch Tests für Pflichtauswahl, getrennte Varianten, Größenänderungen, Zusammenführen, Bestellsnapshots und passende automatische Socken abgedeckt. In Safari wurden die Auswahl einer Schuhgröße, der Wechsel von EU zu US und die nachträgliche Größenänderung im Warenkorb geprüft.

In Safari wurden zuvor Produktseiten, Anzeigen, Warenkorb und Checkout geprüft. Für diese Überarbeitung wurden der automatische horizontale Wechsel, die manuelle Karussell-Bedienung, der Hero-Link zur Sound-Over-Produktseite, die Kategorieübersicht, die Sport-Kategorie bei 390 Pixeln und das produktbezogene Ausschalten von Lagerknappheit geprüft. Die generierten Produktbilder wurden in Kontaktübersichten visuell kontrolliert und für die Auslieferung als JPEG optimiert. Eine vollständige automatisierte Prüfung sämtlicher Bildschirmgrößen steht noch aus.

Alle Namen, Preise und Produktangaben sind Beispieldaten. Alle 90 Produkte referenzieren unterschiedliche Bilddateien. Alle 42 zuvor mit SVG-Illustrationen bebilderten Artikel (p49 bis p90) besitzen jetzt eigene fotorealistische Produktaufnahmen aus dem integrierten ImageGen-Tool. Zusammen mit den bisherigen 22 Bildern sind 64 Produktaufnahmen KI-generiert, darunter Springseil, Widerstandsbänder, Campingbecher, Plektren, Zubehör und weitere zuvor doppelt oder unpassend bebilderte Artikel. Sie liegen unter `public/images/p<Produktnummer>.jpg` und sind auf der Produktseite als KI-generiert gekennzeichnet. Die vollständigen verwendeten Prompts und Dateinamen stehen in `public/images/generated-assets.json`. Die übrigen Unsplash-Aufnahmen sind illustrative Stockfotos. Bildquellen und generierte Motive sind in `public/images/sources.json` zugeordnet. DM Sans stammt aus dem [Google-Fonts-Repository](https://github.com/google/fonts/tree/main/ofl/dmsans). Die Schriftlizenz liegt in `public/FONT-LICENSE.txt`.

Die neuen Workshop-Tests prüfen zusätzlich Profiltrennung, Zugriffsschutz, kumulative Budgetlimits, Abschluss, Rundenwechsel, Datenverlust bei Neustart, einmalige Abschlussauswertung, Löschung von Rohdaten beim Abschluss, flüchtige Admin-Berichte, Löschung am Rundenende und fehlende Datenbankdateien. In Safari wurde der Sitzungsablauf mit Produktaufruf, Warenkorb, Abschlussauswertung und anschließendem Verwerfen geprüft. Eine vollständige Prüfung sämtlicher Admin- und Mobilansichten steht noch aus. Der Ablauf wurde auf Render mit einer fiktiven KI-Teilnahme geprüft; ein Lasttest mit einer ganzen Workshop-Gruppe steht aus.

Die 42 ergänzten Produktbilder wurden einzeln generiert, visuell auf Motiv und Zuordnung geprüft und als JPEG mit 1.000 × 1.000 Pixeln eingebunden. Es sind keine SVG-Platzhalter mehr im aktiven Produktkatalog.

Der Einstieg erscheint als dreistufiger Dialog über dem echten Shop: Spitzname → Budget (Interessen freiwillig aufklappbar) → Hinweise und getrennte Zustimmungen für Tracking/KI. Formularwerte bleiben beim Zurückwechseln erhalten. Der Hintergrund ist unscharf und während des Einstiegs nicht bedienbar.

Der Navigationsfix wurde im Browser mit identischer Teilnahme-ID, 150-Euro-Budget, gefülltem Warenkorb und erhaltenen Interessenpunkten nach Logo-Klick und Neuladen geprüft. Der Einstiegsdialog wurde bei 390 Pixeln ohne horizontalen Überlauf geprüft. Die 43 automatisierten Tests umfassen zusätzlich Rabatt-Rundung, Warenkorb/Budget/Bestellpreise, Ablauf des Angebots und die Ablehnung veralteter Checkout-Preise.

Die Hauptaktion im letzten Einstiegsschritt lautet bei konfigurierter API „Mit KI starten“ und erklärt die Übermittlung vorher ausdrücklich. Ein separater Button „Ohne KI starten“ wählt die lokale Variante. Es gibt keine vorangekreuzte KI-Zustimmung. Anzeigen und Empfehlungen stehen von Anfang an vor dem Gesamtkatalog; bis zur ersten Modellantwort ist die lokale Anzeige gekennzeichnet. Modell-Schemas begrenzen Texte und erlauben als Belege nur tatsächlich beobachtete IDs; die Nachprüfung bleibt aktiv. Fehlercodes enthalten ausschließlich technische Kategorien, keine Modelltexte oder personenbezogenen Daten. Ein manueller Wiederholen-Button nutzt die bestehenden Aufruflimits.


Die Produktseite zeigt höchstens eine kompakte Anzeige und drei unterschiedliche Empfehlungen. Das aktuelle Produkt, die sichtbare Kombination und das beworbene Produkt werden nicht erneut in der Empfehlungsreihe gezeigt. Die zusätzliche Reihe „Mehr aus …“ entfällt. Auf der Startseite bleiben das Anzeigenkarussell und ein Werbeblock; Kategorieseiten erhalten eine kompakte Anzeige. Es gibt keine zusätzlichen Werbe-Pop-ups.

Im Warenkorb und in der Checkout-Prüfung stehen selbst gewählte Artikel und „Vom Shop ergänzt“ in getrennten Bereichen. Automatische Artikel bleiben ausdrücklich in der Gesamtsumme enthalten und können gemeinsam entfernt werden. Die automatische Auswahl wird weiterhin nicht als bewusster Interessenpunkt gewertet.

Die KI erhält zusätzlich zusammengefasste Reaktionen auf Werbung und Verkaufstricks: sichtbare Anzeigen, Anzeigenklicks, sichtbare Patterns, geöffnete Hinweise, deaktivierte Einzel-Patterns sowie automatische Ergänzungen, Entfernungen und bestellte Mengen. „Warenkorbaktionen danach“ bedeutet: tatsächliche Aktion am selben Produkt innerhalb von fünf Minuten nach einem erfassten Kontakt. Daraus lässt sich keine Ursache oder Manipulierbarkeit ableiten. Die KI stellt beim Abschluss höchstens drei offene Reflexionsfragen ausschließlich zu tatsächlich beobachteten Signalarten. Die realen Zahlen berechnet der Server. Neue Signale stoppen bei ausgeschaltetem Tracking; Übermittlung an OpenAI setzt die freiwillige KI-Zustimmung voraus. Keine Tastatureingaben, Bildschirmaufnahmen, Geräte-Fingerprints oder externen Werbenetzwerke.

Mit 53 Tests geprüft: zeitliche Produktzuordnung, Grenzen der KI-Fragen, keine falschen Interessenpunkte durch Hinweise, begrenzte Empfehlungen sowie gemeinsames Entfernen automatischer Artikel ohne Verlust eigener Auswahl. Im Browser wurden Produktseite, getrennte Warenkorbbereiche bei 390 Pixeln und Abschlussfragen mit simulierten KI-Antworten durchlaufen.

Nach dem Demo-Checkout berücksichtigt die KI nun auch die aggregierte bewusste Produktauswahl früherer Bestellungen (nur Produkt-ID und Menge). Aktueller Warenkorb und bereits bestellte Produkte bleiben getrennt; automatisch ergänzte Artikel werden nicht als bewusst bestellte Interessenbelege gewertet. Preise, Größen, Bestellnummern und Zeitstempel werden dafür nicht übermittelt. Das Einkaufsziel wird auf Deutsch übergeben, Profile sollen kurze Interessenschwerpunkte statt technischer Statusberichte beschreiben.


Beim Spitznamen wird eine zufällige Einkaufsmission aus sechs offenen Aufgaben angezeigt. Die Vorschau wird ohne anonymes Serverprofil aus einem zufälligen Session-Cookie und der Runde abgeleitet. Beim Start wird genau diese Mission in die RAM-Teilnahme übernommen; Navigation, Neuladen und erneutes Öffnen würfeln sie nicht neu. „Deine Mission“ öffnet sie im Shop erneut. Die Abschlussauswertung und der Admin-Einzelbericht stellen Aufgabe, bewusst bestellte Produkte und mitbestellte automatische Ergänzungen gegenüber. Es gibt keine automatische Bewertung, ob eine Produktauswahl „richtig“ war. Die KI kennt die zufällig zugeteilte Aufgabe als Kontext, nicht als persönliche Vorliebe. Ein neuer Serverstart löscht wie bisher alle Teilnahme- und Rundendaten.

58 Tests prüfen unter anderem Missionsstabilität vor/nach Teilnahmebeginn, ignorierte clientseitige Missionswünsche, RAM-Löschung und die Trennung von Mission und echten Interessenbelegen. Browserprüfung: Missionsvorschau, Neuladen, Nachlesen im Shop und Abschlussvergleich, einschließlich schmaler Darstellung.
