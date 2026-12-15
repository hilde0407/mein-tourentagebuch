# Hinweise für die Weiterentwicklung (Mein Tourentagebuch)

- **Tests (Testauswahl):** CI und „Veröffentlichen“ führen nur die zur Änderung passenden Browser-Prüfungen aus (`tools/testauswahl.py`, Zuordnung in `tests/testkarte.json`), den vollen Lauf monatlich und auf Abruf. Regel: **neue Tests/Blöcke in die Testkarte aufnehmen**; fehlt eine Zuordnung, läuft sicherheitshalber alles. Details: `tests/README.md`.
- Reine Test-/CI-Änderungen brauchen keinen Versionssprung („Veröffentlichen“ bricht nur ab, wenn `v<Version>` schon existiert).
