# Reckless Records Studio – Erweiterte Cloud- und Audiofunktionen

## Datenbankmigrationen

Im Supabase Dashboard den SQL Editor öffnen und die Migrationen in dieser Reihenfolge vollständig ausführen:

1. `supabase/studio-cloud-expansion.sql`
2. `supabase/jingle-generation-expansion.sql`

Die Migrationen ergänzen gemeinsam genutzte Sendungsdaten, Werbekampagnen, private Audio-Generierungsaufträge und die Metadaten für Jingle-Struktur, Stimmcharakter und Ziel-Länge.

## KI-Stimmenproduktion aktivieren

Der Jingle Maker verwendet die Supabase Edge Function `jingle-generate`. Der ElevenLabs-Schlüssel gehört ausschließlich als Server-Secret in Supabase und niemals in die Desktop-App, den Renderer oder GitHub.

1. Sicherstellen, dass beide Datenbankmigrationen erfolgreich ausgeführt wurden.
2. Die Edge Function aus `supabase/functions/jingle-generate/index.ts` in das verbundene Supabase-Projekt deployen (Supabase CLI: `supabase functions deploy jingle-generate`).
3. Im Supabase-Projekt unter **Edge Functions → Secrets** das Secret `ELEVENLABS_API_KEY` setzen. Alternativ über die CLI: `supabase secrets set ELEVENLABS_API_KEY=DEIN_ELEVENLABS_API_KEY`.
4. Die Studio-App mit einem Supabase-Konto anmelden, dessen Profilrolle `owner`, `admin`, `editor` oder `dj` ist.
5. Im AI Jingle Maker einen Text, eine ElevenLabs Voice-ID, eine Struktur und einen Stimmcharakter wählen und **Private KI-Sprachversion generieren** ausführen.

Die Funktion prüft die Supabase-Sitzung und Teamrolle, legt einen Generierungsauftrag an, ruft ElevenLabs Text-to-Speech auf, speichert das MP3 im privaten Bucket `studio-media` und erstellt einen privaten Medieneintrag. Bei Fehlern wird der Auftrag als fehlgeschlagen markiert; bereits hochgeladene Dateien werden soweit möglich wieder entfernt.

## Funktionsumfang und Grenzen

- Diese Integration erzeugt gesprochene KI-Radiostimmen als MP3 (Text-to-Speech).
- Die Ziel-Länge ist ein Richtwert; die tatsächliche Dauer hängt vom Text und der Sprechgeschwindigkeit ab.
- Die konkrete Sprecherstimme wird durch die eingegebene ElevenLabs Voice-ID bestimmt.
- Der Stimmcharakter steuert die ElevenLabs-Sprechparameter. Stil und Jingle-Struktur werden als Produktionsmetadaten am Auftrag gespeichert.
- Es entstehen noch keine komponierte Musik, echte Gesangsspuren, Duette, Chöre oder automatisch gemischten Soundeffekte. Diese können anschließend im Audio Production Studio ergänzt werden.
- Die erzeugten Dateien bleiben im privaten Supabase-Bucket und werden nicht automatisch veröffentlicht.
- Für KI-Audio sind ein eigener ElevenLabs-API-Schlüssel und gegebenenfalls ein kostenpflichtiges Kontingent erforderlich.
- Der Supabase-Plan muss Edge Functions und Storage in ausreichender Kapazität unterstützen.
- Sendeautomation und Live-Stream-Ausgabe sind getrennte Komponenten. Ein Showplan oder KI-Jingle allein sendet noch nicht automatisch zum laut.fm-Livestream.
