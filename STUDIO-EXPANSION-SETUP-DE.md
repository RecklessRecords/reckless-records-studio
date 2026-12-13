# Reckless Records Studio – Erweiterte Cloud- und Audiofunktionen

## Workspace-Layout · Version 0.0.1555

- Website/Admin-Übersicht und Reckless Mail nutzen ebenfalls die volle verfügbare Seitenbreite.
- Show Planner, laut.fm-Control, Admin, Jingle Maker, Newsroom, Promo und Production Desk verwenden flüssig skalierende Arbeits-Spalten.
- Sehr breite Desktop-Bildschirme erhalten größere, aber begrenzte Arbeitsflächen und Karten; auf kleineren Fenstern wechseln die Ansichten weiterhin kontrolliert in ein- oder zweispaltige Layouts.
- Keine Datenbank- oder SQL-Änderung.

## Desktop-Layout · Version 0.0.1554

- Das Studio-Hauptfenster startet beim Öffnen maximiert.
- Das separate Website-/Admin-Fenster startet ebenfalls maximiert.
- Der zentrale Inhaltsbereich und alle Seiten nutzen die verfügbare Fensterbreite statt eines begrenzten, mittig stehenden Layouts.
- Der laut.fm-Control-Bereich erhält auf breiten Monitoren eine flexible Zweispaltenaufteilung; auf schmaleren Fenstern wechselt er in eine Spalte.

## MFA-Fehlerbehebung · Version 0.0.1553

- Der TOTP-Setup-Ablauf erstellt jetzt unmittelbar vor jeder Verifikation eine frische Supabase-Challenge und übergibt deren ID zusammen mit dem 6-stelligen Code.
- Bereits verifizierte Faktoren erhalten die Challenge ebenfalls erst beim Absenden des Codes; abgelaufene Challenge-IDs werden nicht wiederverwendet.
- Das Supabase-QR-SVG wird als Bilddatenquelle gerendert, statt rohes SVG direkt als `img src` zu verwenden.
- Beim Abbrechen einer noch nicht verifizierten MFA-Einrichtung wird der temporäre Faktor bestmöglich entfernt. Bereits verifizierte Faktoren bleiben unangetastet.

# Studio-Upgrade 0.0.1550

## Neue Funktionen
- **AI Jingle Maker:** Die Edge Function erzeugt Sprache und ein instrumentales Musikbett. Der Desktop-Renderer mischt und komprimiert beide Quellen zu einem privaten WAV-Master und legt ihn direkt in der Jingle-Bibliothek ab. Für das Musikmodell ist ein Eleven Music API-Zugang erforderlich.
- **Media Manager:** Private Bilderbibliothek mit Suche, Kategorien/Ordner-Tags, Großbild-Vorschau, Download und wiederverwendbaren 16:9- bzw. 1:1-Zuschnitten.
- **Artikel-Editor:** Cover, Galerie und Inline-Bilder aus dem Media Manager, SEO-Titel und Meta-Beschreibung, Entwurfs-/Prüf-/Geplant-Status, Termin-Metadaten, Live-Vorschau sowie Cloud-Synchronisierung über die vorhandene `articles`-Tabelle.
- **On-Air Safety:** Der lokale Player überwacht den Fortschritt, meldet Wiedergabe-Stillstand und Medienfehler und bietet Notfall-Jingle sowie eine manuelle Ersatzrotation. Das ist kein Messgerät für Stille im laut.fm-Livestream.
- **Werbung / Promo:** Werbekampagnen können einen privaten Spot erhalten und ihre Frequenz als Werbeblöcke in freie Zeiten im Show Planner verteilen. Promo Studio speichert Kanaltexte, Bildmaterial und Status; es veröffentlicht nicht automatisch auf Social Media.
- **AI Radio Producer:** Die OpenAI Responses API (GPT-6.2 Sol) plant aus dem Briefing und den tatsächlichen Musik-/Jingle-/Werbeinventaren einen strukturierten Tagesablauf. Die Edge Function prüft Track-/Asset-IDs, Zeitfenster und Überschneidungen, ergänzt Pflichtslots und liefert editierbare Programmblöcke zurück.

## Supabase / SQL
Für diese Version wurde keine neue Datenbanktabelle und keine neue SQL-Migration hinzugefügt. Die bestehenden Tabellen `media_assets`, `audio_generation_jobs`, `shows` und die private `studio-media`-Storage-Policy werden weiterverwendet. Die bereits vorhandenen Migrationen `studio-cloud-expansion.sql` und `jingle-generation-expansion.sql` bleiben Voraussetzung für die Jingle-Aufträge.

## Edge Function aktualisieren
Nach dem Release die geänderte Edge Function deployen:
```bash
supabase functions deploy jingle-generate
supabase functions deploy radio-producer
```
Die Server-Secrets `ELEVENLABS_API_KEY` und `OPENAI_API_KEY` bleiben ausschließlich in Supabase. `ELEVENLABS_API_KEY` muss Zugriff auf ElevenLabs Text-to-Speech und die Music API mit `music_v2_5` besitzen. `OPENAI_API_KEY` wird vom AI Radio Producer für die OpenAI Responses API benötigt. Optional kann `OPENAI_RADIO_PRODUCER_MODEL` das Standardmodell `gpt-6.2-sol` überschreiben. Beide APIs werden serverseitig aufgerufen; Schlüssel werden niemals in der Desktop-App abgelegt. Die Funktionen geben bei fehlenden Schlüsseln oder fehlender Tarifberechtigung einen klaren Fehlerstatus zurück.

## Funktionsgrenzen
- Die Medien- und Artikelbibliothek ist privat und authentifizierten Studio-Mitgliedern zugänglich. Artikel werden über die vorhandene `articles`-Tabelle synchronisiert; Cover, Galerie, Inline-Marker und SEO-Daten liegen rückwärtskompatibel als Metadatenmarker im vorhandenen Body-Feld.
- Der Status „Geplant“ wird gespeichert und in der Redaktion angezeigt; er löst noch keine automatische Veröffentlichung auf der Website aus.
- Die Promo-Funktion speichert und formatiert Inhalte. Sie postet nicht selbstständig auf Instagram, Facebook, TikTok oder Discord.
- Die lokalen Kampagnen-Zähler erfassen Starts im Studio-Player, nicht bestätigte Ausspielungen im laut.fm-Encoder.
- Wiedergabe-Watchdog und Notfallsteuerung betreffen die lokale Desktop-Wiedergabe. Die App misst keine Stille im laut.fm-Livestream, sendet weiterhin nicht direkt in den laut.fm-Encoder und läuft nicht als Dienst, wenn sie geschlossen ist.
- Der AI Radio Producer benötigt das Supabase-Server-Secret `OPENAI_API_KEY`; ohne Secret wird die Funktion kontrolliert mit Status 503 beendet. Die KI darf nur Track-/Asset-IDs aus dem übergebenen Inventar auswählen; Server-Validierung prüft IDs, Zeitfenster und Überschneidungen vor dem Speichern.
- Für diese Erweiterung wurden keine neuen Tabellen oder SQL-Spalten benötigt. Die bereits bestehenden Migrationen müssen im Supabase-Projekt allerdings schon angewendet sein.

---

## Datenbankmigrationen

Im Supabase Dashboard den SQL Editor öffnen und die Migrationen in dieser Reihenfolge vollständig ausführen:

1. `supabase/studio-cloud-expansion.sql`
2. `supabase/jingle-generation-expansion.sql`

Die Migrationen ergänzen gemeinsam genutzte Sendungsdaten, Werbekampagnen, private Audio-Generierungsaufträge und die Metadaten für Jingle-Struktur, Stimmcharakter und Ziel-Länge.

## KI-Jingle-Produktion aktivieren

Der Jingle Maker nutzt die Supabase Edge Function `jingle-generate`:
1. `supabase functions deploy jingle-generate`
2. In Supabase Edge Functions → Secrets das Secret `ELEVENLABS_API_KEY` hinterlegen.
3. Der API-Zugang muss ElevenLabs Text-to-Speech und die Music API (Modell `music_v2_5`) erlauben.
4. Im Maker Voice-ID, Text, Stil, Struktur und gewünschtes Musikbett eingeben. Die Funktion erstellt Sprecher- und Musikquelle; die Studio-App mischt, komprimiert und speichert danach einen fertigen privaten WAV-Master.

## AI Radio Producer aktivieren

1. `supabase functions deploy radio-producer`
2. In Supabase Edge Functions → Secrets das Secret `OPENAI_API_KEY` hinterlegen.
3. Optional `OPENAI_RADIO_PRODUCER_MODEL` auf eine andere unterstützte Responses-API-Modell-ID setzen (Standard: `gpt-6.2-sol`).
4. Im Show Planner Briefing, Datum und Zeitfenster wählen. Die KI erhält das echte Musik-/Jingle-/Werbeinventar; die Serverfunktion prüft IDs, Zeiten, Pflichtslots und Überschneidungen vor der Rückgabe.

## Version 0.0.1547 – Team Desk und Musikbibliothek

- Team Desk: Owner/Admin können eine Einladung per E-Mail auslösen. Der eingeladene Nutzer setzt sein eigenes Passwort über Supabase Auth.
- Die neue Edge Function `create-team-invite` prüft die Sitzung und Owner/Admin-Rolle serverseitig. Vergabe von Owner/Admin-Rollen ist über die UI gesperrt.
- Für die Funktion muss `SUPABASE_SERVICE_ROLE_KEY` als Supabase Edge Function Secret gesetzt sein. Niemals diesen Schlüssel in die Desktop-App eintragen.
- Deploy: `supabase functions deploy create-team-invite`
- Musikbibliothek: mehrere einzelne Audiodateien oder ein vollständiger Ordner können in einem Batch importiert werden. Dateien bis 100 MB werden einzeln verarbeitet; fehlgeschlagene Dateien werden im Importstatus gezählt.
- Offline-Importe landen in IndexedDB; bei aktiver Anmeldung werden Dateien in den privaten `rr-audio`-Bucket hochgeladen.
- laut.fm-Sendeplan zeigt jetzt den Playlist-Namen neben der Playlist-ID; Playlist-Einträge zeigen Tracknamen, wenn die Radioadmin-API diese Metadaten liefert oder die Track-Suche eine eindeutige ID-Übereinstimmung findet. Andernfalls bleibt die Track-ID als Fallback sichtbar.
- Show Planner zeigt neben dem Blocktitel auch den Moderator/Host direkt auf dem Zeitachsen-Block.


## Version 0.0.1547 – Multi-Source Radio Analytics

### laut.fm Radioadmin
- The desktop main process now exposes `GET /stations/{station_id}/stats` and `GET /stations/{station_id}/tracks/stats` using the already encrypted Radioadmin token.
- The Analytics page displays `listeners_now`, `position_now`, `switchons_log`, `tlh_log`, and today's per-track statistics.
- The station is matched by the exact Radioadmin station name `recklessrecords`; the app does not silently use the first station in a multi-station account.
- Historical track statistics can be requested for `24h` or a calendar date by the preload bridge when needed.

### Public laut.fm
- Public station info, current song, current listeners, and last songs are loaded from the public laut.fm API.
- Public live listeners are not presented as historical reach.

### RadioReg
- The app discovers the active stream by matching the exact RecklessRecords stream or organization name from `GET https://api.radioreg.net/stream`.
- For a matched stream it loads the public song history and vote totals.
- The public API documentation describes stream history and votes as unauthenticated endpoints. If the directory has no active matching stream or CORS/network access fails, the module shows a source-specific unavailable status instead of fabricated metrics.

### External directory links
- MeinRadioPlayer: public now-playing and recent-track listing.
- Online Radio Box: public playlist page advertises a seven-day track history.
- radio.de: additional directory listing.
- RecklessRecords website: own public site.
- These pages are linked, not scraped. No public API or owner analytics endpoint was verified for them, so they are not counted as live audience metrics.

### Boundaries
- Radioadmin statistics require the saved laut.fm Radioadmin token and a station account that exposes the exact `recklessrecords` station.
- RadioReg votes represent votes on RadioReg, not listener counts.
- Third-party directory pages may be cached or delayed; their page views/followers are not exposed as reliable station analytics.
- Studio play events remain separate from stream reach and third-party directory data.
