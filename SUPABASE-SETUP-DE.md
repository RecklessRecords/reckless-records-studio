# Supabase-Einrichtung für Reckless Records Studio

Projekt: `ydlckcxfrvvbmaoqpnmn`
Project URL: `https://ydlckcxfrvvbmaoqpnmn.supabase.co`

## 1. Datenbank einrichten
1. Im Supabase-Dashboard **SQL Editor** öffnen.
2. **New query** wählen.
3. Den Inhalt von [supabase/schema.sql](supabase/schema.sql) vollständig einfügen und ausführen.
4. Unter **Authentication → Providers → Email** die E-Mail-Anmeldung aktivieren.
5. Unter **Authentication → URL Configuration** später die Redirect-URLs der Desktop-App ergänzen, sobald der OAuth-/Deep-Link-Flow eingerichtet ist.

## 2. Erstes Konto zum Management machen
1. Unter **Authentication → Users** das eigene Konto anlegen (oder nach Freigabe über den Studio-Login registrieren).
2. Die E-Mail-Adresse notieren.
3. Im SQL Editor ausführen und die Beispieladresse ersetzen:

```sql
update public.profiles
set role = 'management'
where email = 'DEINE-EMAIL@example.com';
```

Neue Konten erhalten absichtlich zunächst die Rolle `besucher`. So bekommt niemand automatisch Administratorrechte.

## 3. Schlüssel
- Project URL und `sb_publishable_...` gehören in die lokale App-Konfiguration bzw. in Build-Konfiguration. Der Publishable Key ist kein Admin-Geheimnis.
- Niemals `service_role`, `sb_secret_...` oder das Datenbankpasswort in die Desktop-App, in GitHub oder in Chat-Nachrichten eintragen.
- Der Schutz der Tabellen erfolgt über Auth und Row Level Security (RLS).

## 4. Geplante Migration
Die App verwendet derzeit noch Base44 für den Login und die Website-Admin-Verknüpfung. Das Schema allein schaltet diese Abhängigkeiten noch nicht ab. Im nächsten Schritt werden Login, Sitzungsverwaltung und die lokalen Datenmodule auf Supabase umgestellt; danach folgen Medien und die eigenständige Website-/Publishing-API.
