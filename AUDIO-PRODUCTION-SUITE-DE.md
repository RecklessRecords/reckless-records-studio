# Reckless Records Studio – Audio Production Suite

## Version 0.0.1544 development scope

The Audio Production Suite adds a first local-first multitrack production workspace to the desktop app.

### Included in this increment
- Import multiple local audio files and decode them for waveform display.
- Import existing private music-library tracks through the Studio's approved library bridge.
- Arrange clips on a multitrack timeline by dragging them horizontally.
- Split a clip at the playhead and jump to a position by clicking the timeline ruler.
- Spacebar toggles play/pause while the Audio Production page is active.
- Reorder tracks vertically with drag and drop.
- Non-destructive start offset, trim-in, trim-out, gain, fade-in, and fade-out controls.
- Mute and solo controls.
- Real-time multitrack playback using the Web Audio API.
- Save and reopen project metadata and source files in IndexedDB.
- Automatically save project changes locally after a short pause; starting a new project first saves the current one.
- Render a stereo PCM WAV mixdown (up to 15 minutes) with peak protection before 16-bit PCM encoding.
- Add a rendered WAV mixdown back to the existing music library. If signed in, the current library bridge uploads it to the private Supabase bucket; otherwise it is saved locally.

### Storage and operational boundaries
- Project metadata and imported source blobs for the editor are stored locally in the current Windows user profile using IndexedDB.
- Audio projects are not yet synchronized between PCs.
- Exported WAVs saved to the music library inherit its configured 100 MB file limit.
- This module is a production editor, not a broadcast encoder. It does not send audio to the live laut.fm stream and does not run as a background Windows service.
- A project should be saved before closing the app. Track edits are non-destructive, but undo/redo, automation lanes, effects inserts, stereo panning, and project cloud sync are not in this increment.

### Build
The feature is developed on feature/audio-production-suite-1544. It should be merged only after the Windows build and in-app tests pass.
