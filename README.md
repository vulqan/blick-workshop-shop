# BLICK — Workshop-Shop für Tracking und Werbung

BLICK ist ein Lernshop mit 90 fiktiven Produkten aus neun Kategorien, zufälligen Einkaufsmissionen, Budget, persönlichen Interessenprofilen und einer gemeinsamen Admin-Auswertung.

## Starten

Node.js ab Version 22, keine zusätzlichen Pakete erforderlich.

```sh
cp .env.example .env
# Eigenes ADMIN_PASSWORD in .env setzen.
npm start
```

Shop: http://127.0.0.1:3000 · Verwaltung: http://127.0.0.1:3000/admin

`npm run dev` startet mit automatischem Neustart bei Änderungen. `PORT=3001 npm start` wählt einen anderen Port.

## Personalisierung ohne externe Sitzungsanalyse

Während der Teilnahme werden keine Daten an OpenAI gesendet. Werbung, Empfehlungen, Interessenprofile und Reflexionsfragen werden auf dem Shop-Server berechnet. Beim Hosting ist das der Render-Server, nicht ausschließlich der Browser. Auch ein hinterlegter API-Schlüssel aktiviert keine externe Analyse.

Die Auswahl berücksichtigt erfasste Produktaktionen, freiwillig angegebene Kategorien, Merkliste, bewusst gewählte Warenkorbartikel und bewusst bestellte Produkte. Automatisch ergänzte Artikel gelten nicht als Interessenbeleg. Eine zufällige Mission kann anfangs Vorschläge liefern; sie zählt nicht als persönliches Interesse.

| Signal | Punkte |
| --- | --- |
| Produkt anklicken | 1 |
| Produktseite öffnen | 2 |
| Zur Merkliste hinzufügen | 3 |
| Zum Warenkorb hinzufügen | 5 |
| Freiwillig angegebene Kategorie | 3 |
| Bewusst bestelltes Produkt | 4 |

Ein Produktaufruf erzeugt Klick und Detailansicht, zusammen drei Punkte. Bereits als Ereignis erfasste Merkliste- und Warenkorbaktionen werden nicht nochmals aus dem aktuellen Zustand gezählt. Bestellte Mengen erhöhen den Kaufbonus nicht mehrfach. Prozentwerte sind Anteile an Punkten, keine Wahrscheinlichkeiten für tatsächliche Interessen.

Die lokale Auswertung beschreibt Schwerpunkte und Unsicherheit. Sie behauptet keine dauerhaften Vorlieben oder nachgewiesene Manipulierbarkeit. Anzeigenkontakte, Anzeigenklicks, sichtbare Verkaufstricks und spätere Warenkorbaktionen werden gesondert verglichen. Eine Aktion am selben Produkt innerhalb von fünf Minuten nach einem Kontakt zeigt einen zeitlichen Zusammenhang, keine Ursache. Abschlussfragen beziehen sich nur auf tatsächlich beobachtete Signalarten.

## Optionale KI-Vorbereitung vor dem Workshop

Der Shop funktioniert vollständig mit vorhandenen Werbetexten. Optional kann ein Admin unter „Werbetexte vor dem Workshop vorbereiten“ neue Texte erzeugen lassen. Dafür müssen sämtliche laufenden und abgeschlossenen Teilnahmen aller Runden gelöscht sein. Während der Vorbereitung können keine neuen Teilnahmen starten.

Diese einzige externe Funktion sendet ausschließlich den festen fiktiven Katalog mit Produkt-ID, Name, Kurzbeschreibung und Kategorie an OpenAI. Sie sendet keine Namen, Missionszuordnungen, Klicks, Budgets, Cookies, Warenkörbe oder Profile. Das Modell erstellt 90 allgemeine Produkttexte und fünf allgemeine Reflexionsfragen; die spätere Auswahl erfolgt ausschließlich lokal. Die Oberfläche unterscheidet vorbereitete KI-Texte und vorhandene Texte. Das persönliche Profil bleibt in beiden Fällen eine lokale Regel-Auswertung.

Optional in Render unter Environment hinterlegen:

```env
OPENAI_API_KEY=dein-geheimer-schluessel
OPENAI_MODEL=gpt-6-luna
```

Der Schlüssel bleibt serverseitig; `.env` ist vom Git- und Docker-Upload ausgeschlossen. Es gibt keinen externen KI-Schalter für Teilnehmende. Alte Anfragen mit `ai: true` werden abgewiesen. Ein vorhandener Schlüssel kann hinterlegt bleiben, ohne während einer Teilnahme verwendet zu werden.

Die Vorbereitung erfolgt nur durch bewussten Admin-Klick, höchstens zweimal pro Serverstart, mit mindestens fünf Minuten Abstand. Ein Aufruf wird nach 60 Sekunden abgebrochen; es gibt keine automatischen Wiederholungen. Diese Begrenzung ist kein garantierter Dollarhöchstbetrag. Die Antwort wird auf vollständige bekannte Produkt-IDs und Textlängen geprüft. Bei Fehlern bleibt der Shop mit vorhandenen Texten bedienbar. Vorbereitete Texte liegen ausschließlich im RAM und gehen bei Neustart verloren. `store: false` wird gesetzt; es wird keine Zusage über die Aufbewahrung des statischen Katalogs beim Anbieter gemacht.

## Shop und Ablauf

Der Einstieg ist ein kompakter dreistufiger Dialog über dem unscharfen Shop: Spitzname mit zufälliger Mission, Budget mit freiwilligen Interessen, Hinweise und Tracking-Auswahl. Die Mission bleibt beim Neuladen und Navigieren erhalten und kann im Shop erneut geöffnet werden. Der Logo-Klick beendet keine Teilnahme.

Startseite, Kategorieübersicht und neun eigene Kategorieseiten bieten Suche, Sortierung und verlinkte Produkte. Das Anzeigenkarussell besitzt Vor/Zurück und Pause; es pausiert bei Hover, Tastaturfokus und verborgenem Tab. Produktseiten zeigen Foto, Beschreibung, Preise, passende Größen, Merkliste und Warenkorb. Caps verwenden One Size, Kleidung XS–XL, Schuhe EU/UK/US mit Größentabelle. Varianten bleiben im Warenkorb getrennt und können geändert werden.

Eine Produktseite zeigt höchstens eine kompakte Anzeige und drei unterschiedliche Empfehlungen. Aktuelles Produkt, sichtbare Kombination und beworbenes Produkt werden nicht erneut vorgeschlagen. Anzeigen erscheinen nur innerhalb des Demo-Shops; es wird keine externe Werbekampagne gebucht.

Jedes Produkt erhält pro Teilnahme zufällig genau einen simulierten Verkaufstrick. Die Verteilung bleibt innerhalb der Teilnahme stabil:

| Verkaufstrick | Verhalten |
| --- | --- |
| Countdown | Fünf Minuten 20 % Demo-Rabatt, Originalpreis und Angebotspreis; serverseitig auch in Warenkorb, Budget und Checkout berücksichtigt. |
| Geringer Lagerbestand | Künstlich niedrige Stückzahl. |
| Live-Aktivitäten | Simulierte Besucher- und Kaufmeldungen. |
| Sneak into Basket | Passender Zusatzartikel wird automatisch in den Warenkorb gelegt. |

Automatische Artikel stehen im Warenkorb und in der Checkout-Prüfung separat unter „Vom Shop ergänzt“. Sie sind im Gesamtpreis enthalten und entfernbar. Entfernte Zusatzartikel werden in derselben Teilnahme nicht erneut automatisch ergänzt. Beim Abschalten des Tricks werden verbleibende automatische Artikel entfernt; eigene Artikel bleiben erhalten.

Tracking, Personalisierung, Werbung und Dark Patterns lassen sich unabhängig abschalten. Zusätzlich sind einzelne Tricktypen und Beispiele pro Produkt deaktivierbar. Ausgeschlossene Kategorien erscheinen nicht in Empfehlungen; sind alle ausgeschlossen, erscheint keine personalisierte Anzeige.

Der fiktive Checkout umfasst Lieferung, Zahlung und Prüfung. Er verwendet keine echten Zahlungs- oder Adressdaten. Preise und Budget werden serverseitig geprüft; veraltete Preise erfordern eine erneute Prüfung. Ein wiederholter Abschluss erzeugt keine doppelte Bestellung. Am Ende werden Mission, bewusste Käufe, automatische Ergänzungen, Beobachtungen und das individuelle lokale Profil gegenübergestellt. Admins sehen einzelne laufende und abgeschlossene Profile sowie gemeinsame Kennzahlen.

## Interaktiver Interessenrückblick

Im laufenden Profil und beim Abschluss führt ein dreiteiliger Rückblick durch Fokus, erfasste Spur und eigene Reflexion. Animierte Balken zeigen die tatsächlichen Punkteanteile; Produktbilder stammen ausschließlich aus vorhandenen Interessenbelegen. Kapitel und aufdeckbare Fragen lassen sich mit Maus, Touch und Tastatur bedienen. Bei reduzierter Bewegung entfallen sämtliche Animationen dieses Bereichs. Es gibt keine künstliche Wartezeit, Tonspur oder zusätzliche Datenerfassung.

Die detaillierten Zahlen, Mission, Bestellungen und Erklärungen bleiben aufklappbar. Im laufenden Profil sind Kategorien dort weiterhin korrigierbar; die Admin-Einzelberichte behalten ihre vollständige Darstellung. Desktop und 390-Pixel-Ansicht sowie Kapitelwechsel, Fragen und Abschluss wurden im Browser geprüft.

## Daten nur im Arbeitsspeicher

Es gibt keine Datenbank, Teilnehmerdateien oder Speicherung von Profildaten im Browser. Laufende Teilnahmen und fertige Berichte liegen in JavaScript-Maps im RAM des Servers. Zufällige HttpOnly-/SameSite-Cookies ermöglichen Zugriff auf die eigene Teilnahme und deren Löschung; beim Hosting zusätzlich Secure. Zwei Tabs desselben Browserprofils teilen eine Teilnahme. Für mehrere Personen getrennte Geräte oder Browserprofile verwenden.

Beim Abschluss werden die einzelnen Klickereignisse gelöscht. Die zusammengefasste persönliche Auswertung bleibt für die Workshop-Leitung bis zum Löschen am Rundenende im RAM. Teilnehmende können ihre fertige Teilnahme ebenfalls löschen. „Profil und Klickverlauf löschen“ entfernt Interessen und Beobachtungen, erhält jedoch Bestellungen und Budgetverlauf; alte Bestellungen und Warenkorbinhalte erzeugen danach nicht wieder das gelöschte Profil. „Meine gesamte Teilnahme löschen“ entfernt auch diese Daten.

Verlassene laufende Teilnahmen verfallen nach 30 Minuten ohne Aktivität, spätestens nach zwei Stunden. Ein Serverneustart löscht alle Teilnahmen, Berichte, Rundenvorgaben und vorbereiteten Texte. Ein Browser-Neuladen löscht keine aktive Teilnahme. Admin-Anmeldungen verfallen nach acht Stunden oder Neustart. Pro Runde sind höchstens 500 laufende und fertige Teilnahmen zusammen erlaubt; dies ist keine durch Lasttest bestätigte Kapazität.

## Hosting und Prüfung

GitHub enthält den Quellcode. Der Node-Server läuft auf Render; GitHub Pages allein führt ihn nicht aus. `Dockerfile`, `.dockerignore`, `render.yaml` und GitHub Actions sind enthalten. Eine einzelne Instanz ohne dauerhaften Datenträger ist vorgesehen. Pausen oder Neustarts beim Hosting verwerfen RAM-Daten.

Erforderliche Hosting-Einstellungen:

```env
NODE_ENV=production
HOST=0.0.0.0
ADMIN_PASSWORD=ein-eigenes-geheimes-passwort
PUBLIC_ORIGIN=https://deine-shop-adresse
```

Das Admin-Passwort muss mindestens zwölf Zeichen haben; PUBLIC_ORIGIN ist die exakte HTTPS-Adresse ohne abschließenden Schrägstrich. PORT setzt der Anbieter. `/healthz` ist der Healthcheck. Geheimnisse gehören ausschließlich in die Hosting-Umgebungsvariablen.

```sh
npm run check
npm test
```

54 Tests prüfen unter anderem Preisberechnung, Größen, Checkout, Missionen, Profiltrennung, RAM-Löschung, Admin-Schutz und die externe Datengrenze. Ein vollständiger HTTP-Durchlauf mit abgefangenem Netzwerk beweist: Teilnahme, Werbung, Kauf und Auswertung lösen keine externe Anfrage aus. Eine ausdrücklich gestartete Admin-Vorbereitung sendet ausschließlich die erlaubten statischen Katalogfelder. Ein Lasttest mit einer ganzen Workshop-Gruppe steht aus.

| Datei | Aufgabe |
| --- | --- |
| `server.js` | HTTP, Sitzungen, geschützte Admin- und Vorbereitungsrouten |
| `local-analysis.js` | Lokale Profile, Empfehlungen, Anzeigenwahl und Abschlussfragen |
| `ad-content.js` | Vorhandene Texte und optionale isolierte Katalogvorbereitung |
| `ai.js` | Kompatibilität für ausschließlich lokale Sitzungsanalyse |
| `experiment.js`, `pricing.js` | Warenkorb, Preise, Verkaufstricks und Checkout |
| `workshop.js`, `storage.js`, `missions.js`, `signals.js` | RAM-Teilnahmen, Missionen, Beobachtungen und Berichte |
| `public/app.js`, `public/style.css` | Shop und Verwaltung |
| `test/` | Automatisierte Prüfungen |

## Bilder und Beispieldaten

Alle Namen, Preise und Produktangaben sind Beispieldaten. Alle 90 Produkte referenzieren unterschiedliche Bilddateien. Alle 42 zuvor mit SVG-Illustrationen bebilderten Artikel (p49 bis p90) besitzen jetzt eigene fotorealistische Produktaufnahmen aus dem integrierten ImageGen-Tool. Zusammen mit den bisherigen 22 Bildern sind 64 Produktaufnahmen KI-generiert, darunter Springseil, Widerstandsbänder, Campingbecher, Plektren, Zubehör und weitere zuvor doppelt oder unpassend bebilderte Artikel. Sie liegen unter `public/images/p<Produktnummer>.jpg` und sind auf der Produktseite als KI-generiert gekennzeichnet. Die vollständigen verwendeten Prompts und Dateinamen stehen in `public/images/generated-assets.json`. Die übrigen Unsplash-Aufnahmen sind illustrative Stockfotos. Bildquellen und generierte Motive sind in `public/images/sources.json` zugeordnet. DM Sans stammt aus dem [Google-Fonts-Repository](https://github.com/google/fonts/tree/main/ofl/dmsans). Die Schriftlizenz liegt in `public/FONT-LICENSE.txt`.
