# Offline Jukebox

Open the site over HTTPS (or serve the portfolio locally with `python3 -m http.server 8000` and open `http://localhost:8000/p/offline-music/`). Choose **Save All for Offline** once and wait for **Ready offline** before disconnecting. Keep using the same browser profile and address; private sessions, clearing site data, or browser storage eviction can remove the saved library.

The 30 tracks were digitized by the [Library of Congress National Jukebox](https://www.loc.gov/collections/national-jukebox/). `tracks.json` links every recording to its catalog record and credits the sources of the lyric excerpts. These early recordings are public domain in the United States; other countries may have different rules. Local copies were transcoded to mono MP3 at 64 kbps without changing the performances.

The app has no server-side code or external playback dependencies. The service worker caches its shell separately from downloaded audio, handles byte ranges so that saved tracks are seekable, and reports progress as each complete file is saved. Bump the shell cache version in `sw.js` when revising the precached files for a new release.

Run the Jukebox tests from the repository root with `node --test p/offline-music/test.mjs`.
