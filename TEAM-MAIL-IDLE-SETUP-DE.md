# Team-Mail und Inaktivitätsabmeldung

## Inaktivitätsabmeldung
Nach erfolgreicher Anmeldung startet pro Desktop-Sitzung ein Aktivitäts-Timer. Nach 30 Minuten ohne Tastatur-, Mausbewegungs-, Klick-, Mausrad- oder Touch-Eingabe erscheint eine Sicherheitsabfrage. Jede weitere Benutzerinteraktion bzw. die Bestätigung „Ja, weiterarbeiten“ setzt den Timer zurück. Ohne Aktivität meldet die App nach insgesamt 60 Minuten Inaktivität ab und verwirft die lokal gespeicherte Supabase-Sitzung.

Die Zeit gilt pro Rechner/Sitzung; Aktivität an einem anderen Rechner verlängert die lokale Sitzung nicht.

## Team-Mail aktivieren
1. Im Supabase-Dashboard das richtige Projekt öffnen.
2. **SQL Editor -> New query** öffnen.
3. Den vollständigen Inhalt von [supabase/team-mail-migration.sql](supabase/team-mail-migration.sql) einfügen und ausführen.
4. App auf den beteiligten Rechnern aktualisieren und mit persönlichen Teamkonten anmelden.
5. Über **Team-Mail** Nachrichten im E-Mail-Layout verfassen, im Posteingang lesen, beantworten oder an einzelne Teammitglieder bzw. den Team-Verteiler senden. Die App zeigt die im Profil hinterlegten E-Mail-Adressen als Absender und Empfänger an.

Die Nachrichten liegen in public.team_messages; Row Level Security begrenzt den Zugriff auf Absender, Empfänger und Team-Broadcasts. Das Postfach fragt neue Nachrichten alle 15 Sekunden ab, solange der Team-Mail-Bereich geöffnet ist. Nachrichten können bis zu 10.000 Zeichen und Betreffzeilen bis zu 160 Zeichen enthalten.

## Datenschutz und Grenzen
- Ein Broadcast wird als Nachricht mit recipient_id = NULL gespeichert und ist für angemeldete Konten sichtbar.
- Direkte Nachrichten sind nur für Absender und Empfänger lesbar.
- Es gibt kein allgemeines Update- oder Delete-Recht auf Nachrichten.
- Lesebestätigungen erfolgen ausschließlich über die eng begrenzte RPC-Funktion.
- Das ist ein internes Postfach, kein SMTP-/Internet-E-Mail-Dienst. Es sendet keine Nachrichten an externe E-Mail-Adressen.
