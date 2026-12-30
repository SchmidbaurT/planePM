# Unsere deutschen Texte

Die Sprachdateien unter `locales/` bleiben genau so, wie Plane sie liefert. Unsere Formulierungen stehen hier:

- `de-terms.json` ersetzt einzelne Texte aus `locales/de/`, zum Beispiel „Aufgabe“ statt „Arbeitselement“. Aufbau: Datei, dann Schlüssel.
- `de-texts.json` übersetzt Texte, die Plane fest in den Quellcode geschrieben hat. Der englische Text ist der Schlüssel. Im Code steht dann `localText("Save")`.

Fehlt ein Eintrag, erscheint der Text von Plane. Andere Sprachen ändern sich nicht.

## Nach einem Update von Plane

1. Bei einem Konflikt in einer Zeile mit `localText(…)` Planes Zeile übernehmen.
2. `pnpm --filter @plane/i18n run local-texts` ausführen. Das Werkzeug setzt `localText(…)` wieder ein und nennt Texte, die beim Laden einer Datei gelesen werden und von Hand angepasst werden müssen.
3. `pnpm --filter web test` ausführen. Der Test `german-texts` meldet fehlende Übersetzungen und Begriffe, die es bei Plane nicht mehr gibt.
