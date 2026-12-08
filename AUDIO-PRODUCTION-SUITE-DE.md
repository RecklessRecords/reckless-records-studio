# Reckless Records Studio – Audio Production Suite

## Version 0.0.1544 development scope

The Audio Production Suite adds a local-first multitrack production workspace to the Reckless Records Studio desktop app.

### Included in this increment
- Import multiple local audio files and decode them for waveform display.
- Import existing private music-library tracks through the Studio's approved library bridge.
- Arrange clips on a multitrack timeline by dragging them horizontally.
- Split a clip at the playhead and jump to a position by clicking the timeline ruler.
- Reorder tracks vertically with drag and drop.
- Non-destructive start offset, trim-in, trim-out, gain, stereo pan, fade-in, and fade-out controls per track.
- Mute and solo controls.
- Undo/redo for editing operations (toolbar buttons, Ctrl+Z, Ctrl+Y, and Ctrl+Shift+Z).
- Spacebar toggles play/pause while the Audio Production page is active.
- Real-time multitrack playback using the Web Audio API with a master dynamics compressor.
- Save and reopen project metadata and source files in IndexedDB.
- Automatically save project changes locally after a short pause; project switching first saves the current project.
- Render a stereo PCM WAV mixdown (up to 15 minutes) with peak protection before 16-bit PCM encoding.
- A 100 MB size preflight before sending a WAV mixdown to the private cloud music library.
- Add a rendered WAV mixdown back to the existing music library. If signed in, the current library bridge uploads it to the private Supabase bucket; otherwise it is saved locally.

### Storage and operational boundaries
- Project metadata and imported source blobs for the editor are stored locally in the current Windows user profile using IndexedDB.
- Project edits are automatically saved locally after a short pause; project switching first saves the current project.
- Audio projects are not yet synchronized between PCs.
- Exported WAVs saved to the music library inherit its configured 100 MB file limit.
- This module is a production editor, not a broadcast encoder. It does not send audio to the live laut.fm stream and does not run as a background Windows service.
- A project should be saved before closing the app. Track edits are non-destructive, but undo/redo history is held in memory and resets when a different project is loaded.
- Audio effects beyond per-track gain/pan/fades and the master dynamics compressor, automation lanes, and project cloud sync are not in this increment.

### Build and verification
- Ubuntu renderer build is checked in GitHub Actions.
- A Windows NSIS installer is generated as a non-publishing GitHub Actions artifact for manual testing.
- Merge only after the Windows installer and core audio workflows have been manually tested on a Windows PC.
