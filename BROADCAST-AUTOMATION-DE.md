# Reckless Records Studio – Broadcast Automation 0.0.1546

## Auto-DJ / lokale Playout-Automation

Die neue Auto-DJ-Seite steuert die bereits vorhandene lokale Studio-Wiedergabe.

### Funktionen
- Auto-DJ ausdrücklich starten und stoppen.
- Bereits laufende Titel werden beim Aktivieren nicht abgeschnitten; die Rotation übernimmt nach dem Ende des aktuellen Titels.
- Die manuelle Playout-Queue wird vor der zufälligen Rotation abgearbeitet.
- Gewichtete Rotation: Power (5), A (4), B (3), C (2), Recurrent (1). Tracks mit Rotation `library` werden nicht automatisch ausgewählt.
- Einstellbarer Wiederholungsabstand von 0 bis 20 Titeln; wenn sonst keine Tracks verfügbar sind, wird die Auswahl auf die erlaubten Rotationstracks erweitert.
- Wenn keine Rotationstitel verfügbar sind oder ein Audio-Start fehlschlägt, versucht die Regie nach einer kurzen Wartezeit erneut zu starten.
- Optionaler Show-Planner-Guard: automatische Rotation startet nur, wenn der lokale aktive Programmblock vom Typ `Song` ist. Ein bereits laufender Titel darf zu Ende spielen; bei einem Nicht-Song-Block wartet die Regie danach.
- Guard-Einstellung und Wiederholungsabstand werden lokal auf diesem PC gespeichert.
- Auto-DJ startet nach einem App-Neustart aus Sicherheitsgründen standardmäßig ausgeschaltet.

## Wichtige Betriebsgrenzen
- Die Audioausgabe läuft im geöffneten Reckless Records Studio auf diesem PC.
- Die Auto-DJ-Funktion ist kein laut.fm-Encoder und sendet nicht direkt in den laut.fm-Livestream.
- Die Wiedergabe endet, wenn die App geschlossen wird oder der PC herunterfährt.
- Der Show-Planner-Guard verwendet den lokalen Show Planner. Er überträgt keine Show-Blöcke an laut.fm.
- Vor der Nutzung mit echten Sendungen sind die Windows-App, Audioformate, Queue-Übergänge und Schedule-Grenzen manuell zu testen.

Für eine echte Ausspielung in den laut.fm-Stream muss separat ein unterstützter Encoder-/Ingest-Workflow mit den tatsächlichen Senderzugängen implementiert und geprüft werden.
