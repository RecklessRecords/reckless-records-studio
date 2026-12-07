RECKLESS RECORDS STUDIO – WINDOWS 11 (VERSION 0.8.0)
====================================================

DAS IST DIE STEUERZENTRALE FÜR DEINEN LAUT.FM-SENDER
Der eigentliche Audiostream bleibt bei laut.fm. Reckless Records Studio bündelt Sender-Monitoring, Planung, Redaktion, Produktion und Promotion auf deinem PC.

STARTEN
- Node.js LTS installieren: https://nodejs.org
- ZIP entpacken, im Projektordner CMD öffnen:
  npm install
  npm start

WINDOWS-INSTALLER
  npm run dist
Der NSIS-Installer wird im Ordner dist erstellt.

MARKENAUFTRITT
- Das bereitgestellte Reckless-Records-Logo ist in Login und Kopfzeile eingebunden.
- Dark/Chrome-Optik mit Orange-Neon, Magenta und Cyan.
- Startanimation und Equalizer.

WEBSITE / BASE44 ADMIN IM DESKTOP-PROGRAMM
- Neue Navigation: Website & Admin.
- Öffnet https://recklessrecords.base44.app/Home in einem eigenen, zum Studio gehörenden Desktop-Fenster.
- Die originale Base44-Anwendung wird geladen; bestehende Seiten, Admin-Oberfläche und Backend-Funktionen werden nicht als Attrappe nachgebaut.
- Das Website-Fenster nutzt seine eigene Base44-Webanmeldung. Bitte dort anmelden, wenn eine Anmeldung verlangt wird.
- Website-Berechtigungen bleiben die Berechtigungen deines Base44-Kontos.
- Externe HTTPS-Links aus dem Website-Fenster werden im Standardbrowser geöffnet.

BASE44 USERLOGIN
- Die App nutzt @base44/sdk v0.8.x und Base44 Email/Passwort-Authentifizierung.
- Beim ersten Start Base44 App-ID, E-Mail und Base44-Passwort eintragen.
- Das Passwort wird nicht in der App gespeichert; Base44 verwaltet die Sitzung.
- App-ID aus dem Base44 Editor/API-Bereich übernehmen.
- Der User muss in deiner Base44-App existieren und ggf. E-Mail-verifiziert sein.

LAUT.FM SENDER-MONITORING
- Voreingestellter Sender: recklessrecords
- Öffentliche laut.fm API: Senderinfos, aktueller Titel, Hörer, letzte Titel, Sendeplan.
- Dashboard aktualisiert den Status regelmäßig.
- Eingebauter Stream-Player für https://stream.laut.fm/recklessrecords
- Schnellzugriff auf laut.fm Senderseite, Radioadmin und API-Dokumentation.
- Die öffentliche API ist ein Monitoring-/Lesedienst. Sie stellt in der dokumentierten Oberfläche keine Schreiboperationen für Playlists, Uploads oder Schedule-Änderungen bereit.
- Für Uploads, Musikpool, Playlists und stationseigene Einstellungen den offiziellen Radioadmin verwenden: https://radioadmin.laut.fm/
- Die App behauptet nicht, dass der laut.fm-Sender live ist, wenn die API nicht antwortet; dann zeigt sie "unbekannt".

SHOW PLANNER
- Mehrere Sende-Tage: Datum auswählen oder mit ‹ / › wechseln.
- Programmblöcke aus der linken Bibliothek per Drag-and-drop auf die Timeline ziehen.
- Bestehende Blöcke auf andere Uhrzeiten verschieben.
- Am rechten Blockrand ziehen, um die Dauer in 5-Minuten-Schritten zu verändern.
- Zeitüberschneidungen werden beim Anlegen, Verschieben und Ändern der Dauer erkannt und verhindert.
- Sendungs-Vorlagen speichern und an anderen Tagen laden.
- Auto-Plan ordnet nur den ausgewählten Tag ab 18:00 in bestehender Reihenfolge an.
- Tagesplan als JSON exportieren.

PRODUCTION DESK
- Sendungs-Checkliste: Technik, Mikrofon, Ablauf, Musikrotation, Jingles, Ankündigungen, Nachbereitung.
- Eigene Aufgaben mit Fälligkeitsdatum und Priorität.
- Run-of-Show / Moderationsnotizen pro geplanter Show.

PROMO STUDIO
- Kampagnen und Social Posts für Instagram, Facebook, Discord, Website und TikTok vorbereiten.
- Veröffentlichungsdatum planen, Text kopieren und Entwürfe lokal verwalten.
- Das Tool postet nicht automatisch auf Social-Media-Plattformen.

NEWSROOM / MEDIA
- Artikelentwürfe lokal schreiben und verwalten.
- Lokale Bildvorschau.
- Base44-Publishing benötigt die auf deiner Website bereitgestellte Backend-Funktion.

BASE44 PUBLISHING
- Publishing verwendet die angemeldete SDK-Sitzung und `base44.functions.invoke()`.
- In Base44 muss eine Backend Function (Standardname: studioPublish) deployed sein.
- Die Funktion muss serverseitig angemeldete Benutzer und die erforderliche Admin-Rolle prüfen.
- Sie muss deine tatsächlichen Base44-Entities und Felder kennen.
- Solange sie nicht deployed und getestet ist, ist Live-Publishing nicht aktiv.

AUTO-UPDATER
Der Updater ist integriert, aber ohne eigenen HTTPS-Update-Server nicht betriebsbereit. In package.json unter build.publish.url muss die Platzhalteradresse durch die echte Update-Feed-URL ersetzt werden. Releases müssen dort veröffentlicht werden.

DATENSCHUTZ / SPEICHERUNG
- Lokale Shows, Vorlagen, Artikel, Aufgaben, Kampagnen und Produktionsnotizen liegen im Windows-App-Speicher.
- Base44 verwaltet die Login-Sitzung.
- Die laut.fm-API-Abfragen sind öffentliche Lesezugriffe.
- Regelmäßig Sendepläne als JSON exportieren.

WICHTIGER LAUT.FM-HINWEIS
laut.fm verlangt rechtmäßige Nutzung und korrekte Titel-/Interpret-Metadaten. Vor dem Einpflegen von Musik sicherstellen, dass die laut.fm-Regeln und die erforderlichen Rechte eingehalten werden.


LAUT.FM CONTROL CENTER (VERSION 0.8.0)
- Authentifizierte Radioadmin-API: https://api.radioadmin.laut.fm
- Stationen aus dem angemeldeten Radioadmin-Zugang abrufen.
- DJs/Benutzer auflisten, per E-Mail einladen, Rolle ändern (owner/editor/dj) und entfernen.
- Playlists auflisten, einzelne Playlist-Details laden, neue Playlists erstellen, Titel/Beschreibung/Farbe/Shuffle ändern, Playlists löschen (laut.fm Rotation-Playlist ist serverseitig nicht löschbar).
- Tracks anhand ihrer laut.fm Track-ID zu einer Playlist hinzufügen oder daraus entfernen.
- Sendeplan vom Server laden und JSON-Änderungen an laut.fm übertragen.
- Radioadmin-Token wird mit Electron safeStorage verschlüsselt gespeichert; auf Windows nutzt Electron die Windows-geschützte Speicherung.
- Token über Radioadmin Login beziehen; niemals das normale laut.fm-Passwort in das Token-Feld eingeben.
- Der Token wird nicht im Renderer-LocalStorage abgelegt.
- API-Zugriff setzt einen gültigen Token und passende Stationsrechte voraus.
- Der verwendete API-Endpoint/Request-Aufbau orientiert sich an der öffentlichen Radioadmin OpenAPI-Dokumentation und dem laut.fm-mcp Referenzprojekt. Es handelt sich nicht um ein offizielles laut.fm Desktop-Programm.

EINSCHRÄNKUNGEN
- Die geprüfte Playlist-API unterstützt Track hinzufügen und entfernen, dokumentiert aber keinen Endpoint zum Sortieren der Playlist-Reihenfolge per Drag-and-drop.
- Track-Suche ist in der zugrundeliegenden API als deprecated markiert; in dieser Version wird deshalb Track-ID-Eingabe genutzt.
- MP3-Datei-Upload ist nicht in diesem UI-Teil enthalten.
- Vor Änderungen am Live-Sendeplan oder Löschen von DJs/Playlists wird eine Bestätigung angezeigt.


STARTFEHLER / SPLASH-SCREEN BEHEBUNG (VERSION 0.8.0)
- Splash wird unabhängig vom App-Modul nach 3,2 Sekunden ausgeblendet. Ein fehlgeschlagenes Modul kann das Ladebild nicht dauerhaft überdecken.
- Danach erscheint der Base44 User Login. Die Hauptbereiche werden erst nach erfolgreicher Anmeldung sichtbar.
- JavaScript- und Renderer-Fehler werden sichtbar im Programm angezeigt.
- Electron schreibt Start-/Rendererfehler nach startup.log im Windows-App-Datenordner (%APPDATA%/reckless-records-studio/startup.log).
- Strg+Umschalt+I öffnet die Entwicklerkonsole zur Diagnose.
- laut.fm IPC-Handler werden beim App-Start registriert.
- WebP-Bilder werden mit korrektem MIME-Type ausgeliefert.
\n\nGITHUB AUTO-UPDATER (0.9.0)\n- GitHub Releases als Update-Quelle.\n- GitHub Actions Workflow: .github/workflows/release-windows.yml\n- Veröffentlichung durch Push eines Tags vX.Y.Z.\n- Details und einmalige Einrichtung: GITHUB-UPDATER-SETUP-DE.txt\n
GitHub Repository (vorgesehen): https://github.com/LeonNeukirchinger/reckless-records-studio
