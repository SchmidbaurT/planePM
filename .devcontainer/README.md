# SchmidbaurPM im Codespace testen

Der Codespace ist eine reine Testumgebung mit eigener, leerer Datenbank. Er hat keine Verbindung zum Live-Server.

## Eine Änderung ansehen

1. Auf GitHub unter **Pull requests** die Änderung öffnen.
2. Rechts auf **Code** klicken, Reiter **Codespaces**, dann auf das **Plus**.
3. Im Terminal unten eingeben: `bash codespace.sh`
4. Wenn "Fertig" erscheint, die angezeigte Adresse öffnen.
5. Nur beim ersten Mal: zuerst die Adresse mit `/god-mode/` am Ende öffnen und ein Testkonto anlegen.
6. Beispielprojekte anlegen: `bash codespace.sh beispieldaten`

Die Adresse ist nur für dein GitHub-Konto sichtbar.

## Beispielprojekte

Der Befehl legt den Arbeitsbereich "Beispielbetrieb" mit acht erfundenen Projekten an. Alle Termine richten sich nach dem heutigen Tag.

| Projekt                           | Das lässt sich damit prüfen                                    |
| --------------------------------- | -------------------------------------------------------------- |
| Trafocontainer Nord (TCN)         | Normaler Ablauf, mitten in der Fertigung                       |
| Schaltanlagencontainer West (SCW) | Verzug, überfällige Aufgaben, einmal verschobener Liefertermin |
| Batteriecontainer Süd (BCS)       | Frühe Phase, Konstruktion läuft                                |
| Krankabine Hafen (KRH)            | Störung: Lackieren ist blockiert, weil der Farbton fehlt       |
| Krankabine Werft (KRW)            | Fast fertig, Abnahme steht an                                  |
| Krankabine Stahlwerk (KRS)        | Noch nicht gestartet                                           |
| Schaltschrank Pumpwerk (SSP)      | Kurzes Projekt ohne Lackierung                                 |
| Steuerschrank Förderband (SSF)    | Terminkonflikt zwischen zwei Aufgaben                          |

Dazu kommen drei Ressourcen mit Belegung, Meilensteine und die Projektvorlage "Container Standard".

Alles zurücksetzen: `bash codespace.sh beispieldaten neu`. Das löscht nur den "Beispielbetrieb", selbst angelegte Bereiche bleiben.

## Neuen Stand holen

Kommen zu einem Pull Request neue Änderungen dazu:

```bash
git pull
bash codespace.sh
```

Einen anderen Pull Request im selben Codespace ansehen, hier zum Beispiel Nummer 7:

```bash
gh pr checkout 7
bash codespace.sh
```

Oben in der Ausgabe steht immer, welcher Branch und welcher Stand läuft.

## Weitere Befehle

| Befehl                     | Wirkung                                                 |
| -------------------------- | ------------------------------------------------------- |
| `bash codespace.sh status` | Zeigt Branch, Stand, Adresse und ob alle Dienste laufen |
| `bash codespace.sh stop`   | Hält alles an, Testdaten bleiben erhalten               |
| `bash codespace.sh log`    | Zeigt die Meldungen der Dienste, beenden mit Strg+C     |

## Gut zu wissen

- Testdaten bleiben beim Anhalten und Neustarten erhalten. Wird der Codespace gelöscht oder neu aufgebaut ("Rebuild"), können sie weg sein.
- Ändert ein Pull Request die Datenbank, steht das in seiner Beschreibung. Dafür am besten einen eigenen Codespace öffnen.
- Öffentlich geteilte Seiten (`/spaces`) laufen in der Testumgebung nicht mit.
- Keine echten Kundendaten eingeben.
- Der Codespace kostet Rechenzeit aus dem GitHub-Kontingent. Nach dem Testen auf <https://github.com/codespaces> über **Stop codespace** anhalten.
