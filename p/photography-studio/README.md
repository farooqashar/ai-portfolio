# Elsewhere — Photography Studio

A photography portfolio and local-only editor at `/p/photography-studio/`.
Plain HTML, CSS and ES modules; no build, dependency install, API key or backend.

## Use

Serve the repository root with `python3 -m http.server 8080`, then open
`http://localhost:8080/p/photography-studio/`.

- Filter the nine photographs, then choose one to open the darkroom.
- Import or drop JPG, PNG, WebP or AVIF images (25 MB each, 12 per tab).
- Apply a look or adjust exposure, contrast, saturation and warmth.
- Rotate, flip horizontally, or apply a centered original/1:1/4:5/16:9 frame.
- Compare against the untouched original and download the edited JPEG.

Imported photos are re-encoded in memory at a maximum edge of 2400 pixels,
which drops embedded metadata. Transparent areas are flattened onto white.
No images or edits are uploaded, saved to storage, shared publicly, or retained
across reloads. Importing is **not** publishing. Download to keep your work.
Browser Back/Forward may restore the in-memory tab, including imported photos;
use **Clear your photos** to discard them immediately.
Demo exports are limited to the bundled image's resolution (up to 1800 px).
The original file on a visitor's device is never modified.
Closing the darkroom resets its adjustments; this is disclosed inside the editor.

The existing portfolio feedback widget loads separately; photos are never
passed to it. There are no image-service requests, remote fonts or analytics
in this app. All photographs are same-origin so Canvas exports are not tainted.

## Photograph sources

The demo photos belong to Ashar Farooq and already appear in his public
[travel journal](https://ashar-travel.vercel.app), sourced from
[`farooqashar/ashar-travel`](https://github.com/farooqashar/ashar-travel)'s
`public/photos/` directory and trip metadata in `data/data.ts`.
They are not stock or AI-generated photographs. Titles are editorial;
locations are kept at trip-region level where the original metadata does
not identify a precise location. Years come from the trip dates.

| Bundled image | Original filename |
| --- | --- |
| `blue-lagoon.jpg` | `trip9_2.jpg` |
| `cape-town.jpg` | `trip8_1.jpg` |
| `wild-company.jpg` | `trip8_4.JPG` |
| `waterfront.jpg` | `trip1_5.jpg` |
| `night-columns.jpg` | `trip1_3.jpg` |
| `mexico-lettering.jpg` | `trip3_4.jpg` |
| `mountain-passage.jpg` | `trip4_3.jpg` |
| `iceland-dusk.jpg` | `trip9_1.jpg` |
| `golden-night.jpg` | `trip17_4.jpeg` |

Copies were auto-oriented, resized to fit 1800 × 1800, stripped of metadata,
and encoded as quality-85 JPEGs using ImageMagick. Originals are not included.

## Checks

From the repository root:

```sh
node scripts/check-projects.mjs
node --test scripts/test-photography-studio.mjs
```

`edit.mjs` implements both preview and export through the same pixel pipeline,
including on browsers that do not support Canvas 2D `filter`. Native dialogs
provide focus containment and Escape-to-close; range inputs support keyboard
adjustment. There are explicit statuses for invalid files and export failures.
