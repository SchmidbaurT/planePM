# SchmidbaurPM im Codespace testen

Der Codespace ist eine reine Testumgebung mit eigener, leerer Datenbank. Er hat keine Verbindung zum Live-Server.

## Eine Änderung ansehen

1. Auf GitHub unter **Pull requests** die Änderung öffnen.
2. Rechts auf **Code** klicken, Reiter **Codespaces**, dann auf das **Plus**.
3. Im Terminal unten eingeben: `bash codespace.sh`
4. Wenn "Fertig" erscheint, die angezeigte Adresse öffnen.
5. Nur beim ersten Mal: zuerst die Adresse mit `/god-mode/` am Ende öffnen und ein Testkonto anlegen.

Die Adresse ist nur für dein GitHub-Konto sichtbar.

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
