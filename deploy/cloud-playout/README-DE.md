# Reckless Records – Cloud-Node (Vorbereitung)

Dieser Dienst ist das sichere Server-Grundgerüst. Er prüft die Konfiguration, verbindet sich serverseitig mit Supabase und registriert/aktualisiert den Node-Heartbeat. Er sendet **noch kein Audio**. Der Modus ist absichtlich auf `preflight` festgeschrieben; ein anderer Wert verhindert die Bereitschaft.

## Voraussetzungen
- Ubuntu Server 24.04 LTS (empfohlen), Docker Engine und Docker Compose Plugin
- Supabase-Migrationen #40 und #41 geprüft und in korrekter Reihenfolge angewendet
- Supabase `service_role`-Key ausschließlich auf dem Server
- Später: separate laut.fm-Source-/Ingest-Zugangsdaten (nicht der Radioadmin-API-Token)

## Start auf dem künftigen Server
1. Repository auschecken und in `deploy/cloud-playout` wechseln.
2. `cp .env.example .env` und Werte eintragen.
3. `docker compose up -d --build`
4. `docker compose logs -f playout-agent`
5. Lokal auf dem Server `curl http://127.0.0.1:8787/healthz` prüfen.

Port 8787 ist ausschließlich an Loopback gebunden. Für externen Zugriff später nur über einen authentifizierten Reverse Proxy/VPN freigeben. Die Supabase-Service-Rolle darf niemals in die Electron-App, ins Frontend, in Git oder in ein öffentliches Ticket gelangen.

## Was bereits vorbereitet ist
- Container mit Node 22, unprivilegiertem Benutzer, read-only Root-Dateisystem und ohne Linux-Capabilities
- automatischer Neustart und Docker-Healthcheck
- Konfigurationsprüfung ohne Ausgabe von Secrets
- Heartbeat-Registrierung in `playout_nodes`
- vorbereitete atomare Queue-Lifecycle-RPCs (`claim_next_playout_item`, `start_playout_item`, `finish_playout_item`) in Migration `20261214000300`; service_role-only und mit `FOR UPDATE SKIP LOCKED`
- Health-Endpunkte `/healthz` und `/readyz`

## Noch zwingend vor Live-Betrieb
- Migration #40 (Funktionsrechte/Rollen) und anschließend #41 (Cloud-Playout-Schema) reviewen, anwenden und mit allen Rollen testen.
- Atomare Queue-Claim-RPC mit Idempotenz und Lease/Timeout ergänzen; erst danach darf ein Worker Queue-Einträge übernehmen.
- Audio-Adapter implementieren und mit Liquidsoap/Encoder in einer isolierten Testumgebung prüfen.
- Fallback-Audio, Reconnect, Track-Ende, Übergänge, Lautstärke/Normalisierung und Wiederanlauf nach Strom-/Netzausfall testen.
- Tatsächliche laut.fm-Ingest-Daten separat eintragen und einen kontrollierten Sendetest durchführen.
- Monitoring/Alarmierung, Firewall, SSH-Härtung, Backups und Update-/Rollback-Prozess einrichten.

**Wichtig:** Ein grüner Healthcheck bedeutet nur, dass der Kontroll-Agent Supabase erreicht. Er ist kein Nachweis für Audioausgabe oder einen aktiven Livestream. Bis die genannten Schritte abgeschlossen sind, darf der Dienst nicht als Sendeserver verwendet werden.
