# Reckless Records Studio – Audio Cloud Setup

1. Öffne dein Supabase-Projekt und den SQL Editor.
2. Führe zuerst `supabase/audio-cloud-migration.sql` vollständig aus.
3. Melde dich im Studio mit einem Konto mit Rolle `owner`, `admin`, `editor` oder `dj` an.
4. Öffne **Musikbibliothek**, importiere eine Audiodatei und warte auf die Cloud-Bestätigung.
5. Auf weiteren PCs mit demselben Teamprojekt die Cloud-Bibliothek synchronisieren.

Die Migration erstellt die private Storage-Bucket `rr-audio`, die Tabelle `music_tracks` und die Wiedergabehistorie `play_events`. Dateien werden nicht öffentlich bereitgestellt. Die Policies erlauben Teammitgliedern das Lesen und Hochladen; löschen dürfen sie eigene Dateien, Admins alle Dateien.

## Betriebsgrenzen
- Die Audio-Engine spielt im geöffneten Studio-Fenster ab. Sie ist noch kein Windows-Dienst und läuft nicht zuverlässig weiter, wenn die App beendet oder der PC ausgeschaltet wird.
- Automatische Rotation nutzt lokale Metadaten und eine einfache Priorität (Power, A, B, C, Recurrent); die Kategorie Library wird nicht automatisch abgespielt.
- Der Cloud-Sync betrifft Musik-Metadaten und Audiodateien. Bestehende lokale Tracks werden nicht automatisch hochgeladen; bitte importiere sie erneut, wenn sie in die gemeinsame Bibliothek sollen.
- Die Weboberfläche und der laut.fm-Stream werden durch diese Funktion nicht automatisch miteinander verbunden. Für echte Ausspielung im laut.fm-Signal braucht es einen unterstützten Broadcast-/Encoder-Workflow und die entsprechenden Zugangsdaten.
- Private Jingles bleiben getrennt und werden nicht veröffentlicht.
