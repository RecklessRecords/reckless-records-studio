# Reckless Records Studio – Erweiterte Cloud- und Audiofunktionen

## Migration

Im Supabase Dashboard des Projekts den SQL Editor öffnen und den vollständigen Inhalt von `supabase/studio-cloud-expansion.sql` ausführen.

Die Migration ergänzt:
- Löschmarkierung und Aktualisierungszeit für gemeinsam genutzte Sendungen
- zentrale Werbekampagnen
- private Audio-Generierungsaufträge

## KI-Stimmenproduktion aktivieren

Der Jingle Maker erhält einen sicheren Supabase Edge Function-Endpunkt. Der ElevenLabs-Schlüssel gehört ausschließlich als Server-Secret in Supabase und niemals in die Desktop-App.

1. Edge Function `jingle-generate` deployen.
2. Im Supabase-Projekt unter Edge Functions / Secrets den Wert `ELEVENLABS_API_KEY` setzen.
3. Funktion mit dem Projekt verbinden; `SUPABASE_URL` und `SUPABASE_ANON_KEY` werden von Supabase bereitgestellt.
4. Benutzer müssen im Studio angemeldet sein und eine Teamrolle besitzen.

Die Funktion erzeugt eine gesprochene Radiostimme als MP3, speichert diese im privaten Bucket `studio-media` und legt einen Medieneintrag an. Das ist zunächst Sprachproduktion (TTS), keine vollständige Musikkomposition. Die erzeugten Audios werden nicht veröffentlicht.

## Wichtige Grenzen

- Der Supabase-Plan muss Edge Functions und Storage in ausreichender Kapazität unterstützen.
- Für KI-Audio ist ein eigener ElevenLabs-API-Schlüssel und ggf. ein kostenpflichtiges Kontingent erforderlich.
- Sendeautomation und Live-Stream-Ausgabe sind getrennte Komponenten. Ein Showplan allein sendet noch nicht automatisch zu laut.fm.
