# Reckless Records Studio – Qualität und Umsetzungsplan

## Was diese Pipeline prüft

Der Workflow `.github/workflows/quality-checks.yml` führt bei Pull Requests gegen `main` und bei Pushes auf `main` bzw. Feature-Branches folgende Prüfungen aus:

1. Installation mit `npm ci`.
2. Syntaxprüfung der Electron-Hauptdatei, des Preloads und des Renderer-Einstiegspunkts.
3. Architektur-Smoke-Tests für die wichtigsten Electron-Sicherheitsgrenzen.
4. Vite-Produktionsbuild.

Lokal können dieselben Schritte mit `npm run check`, `npm test` und `npm run build` ausgeführt werden.

## Aussagekraft und Grenzen

Die Tests sind bewusst als Architektur-Smoke-Tests benannt. Sie prüfen Quelltext-Invarianten und ersetzen keine interaktiven Windows-, Audio-, Supabase- oder laut.fm-Integrationstests. Ein grüner Build beweist insbesondere nicht, dass ein 24/7-Livestream sendet.

## Empfohlene vollständige Produkt-Roadmap

### 1. Stabilität und Sicherheit
- Ergänzung echter Unit- und Integrationstests für Authentifizierung, MFA, Rollen und IPC.
- Content-Security-Policy anhand aller tatsächlich benötigten Domains definieren und im Windows-Build testen.
- IPC-Handler zentral auf Eingaben, Berechtigungen, Timeouts und Fehlerantworten prüfen.
- Backup-Export und -Import mit realen Datenbeständen testen.
- Sichtbaren Diagnosebereich mit Sync-, API-, Audio- und Update-Status ergänzen.

### 2. Cloud-Daten und Synchronisation
- Gemeinsames Datenmodell für lokale und entfernte Workspace-Daten festlegen.
- Konfliktstrategie, Löschmarkierungen, Offline-Warteschlange und Wiederholungslogik definieren.
- RLS-Policies für jede Tabelle und Storage-Aktion mit mehreren Rollen testen.
- Service- und Admin-Schlüssel ausschließlich serverseitig halten.

### 3. Gemeinsame Audio-Architektur
- Gemeinsame Schnittstelle für Quelle, Queue, Transportstatus, Metering und Play-Events definieren.
- Auto-DJ, Live-Regie und Musikbibliothek schrittweise an diese Schnittstelle anbinden.
- Übergänge, fehlende Dateien, Decode-Fehler und Gerätewechsel testen.

### 4. Musikbibliothek und Planung
- Metadatenanalyse (BPM, Tonart, Tags) als Hintergrundjob ergänzen.
- Duplikaterkennung über Audio-Fingerprints aufbauen.
- Clockwheels, Tageszeitregeln und Interpretenabstände ergänzen.
- Alle Regeln mit reproduzierbaren Test-Playlists validieren.

### 5. 24/7-Cloud-Ausspielung
- Eigenständigen Broadcast-Dienst (z. B. Liquidsoap) auf einem verwalteten Linux-Host betreiben.
- Senderzugangsdaten in serverseitigen Secrets speichern; niemals im Renderer.
- Healthchecks, Neustart, Fallback-Rotation, Monitoring und Alarmierung ergänzen.
- laut.fm-Ingest mit echten Senderzugängen und ausdrücklicher Freigabe testen.
- 48–72 Stunden Dauerlauf vor Umschaltung nachweisen.

### 6. Release-Gates
- Kein Release ohne erfolgreichen Qualitätsworkflow.
- Windows-Installer auf einem echten Windows-System installieren und starten.
- MFA, Rollen, Cloud-Sync, Audioausgabe, Updates und Backup manuell abnehmen.
- Broadcast-Änderungen erst nach erfolgreichem Dauerlauf und dokumentiertem Rollback freigeben.
