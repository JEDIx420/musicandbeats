<div align="center">
  <img src="./assets/readme/logo.svg" width="720" alt="Music & Beats" />

  <h2>Loop. Play. Create.</h2>
  <p><strong>A browser music workstation designed first for desktop and tablet.</strong></p>
  <p>Touch-first on iPad. Keyboard-and-mouse friendly on desktop. Responsive on smaller screens.</p>

  <p>
    <a href="https://jedix420.github.io/musicandbeats/"><strong>🎵 Play Jam Studio</strong></a>
    &nbsp;•&nbsp;
    <a href="https://github.com/JEDIx420/musicandbeats"><strong>GitHub repo</strong></a>
    &nbsp;•&nbsp;
    <a href="#jam-studio">Quick start</a>
    &nbsp;•&nbsp;
    <a href="#install-on-mobile">Install on mobile</a>
  </p>

  <p>
    <img alt="Desktop" src="https://img.shields.io/badge/designed%20for-desktop-111827?style=for-the-badge" />
    <img alt="Tablet" src="https://img.shields.io/badge/designed%20for-tablet-7c3aed?style=for-the-badge" />
    <img alt="PWA" src="https://img.shields.io/badge/PWA-installable-2563eb?style=for-the-badge" />
    <img alt="Web Audio" src="https://img.shields.io/badge/Web%20Audio-realtime-059669?style=for-the-badge" />
  </p>
</div>

## Jam Studio

[Open Jam Studio](https://jedix420.github.io/musicandbeats/) and press **Play**. On desktop, iPad or phone, the same link opens the instrument. For offline playback, download [index.html](./index.html) and open it in a browser. All sounds and typefaces are embedded.

- **Drums** opens a 16-step editor with four tracks. Tap **Kick**, **Snare**, **Hi-hat** or **Rim** to hear each sound. Drag across steps to paint or erase hits. **Style** offers 21 rhythms. Set **Energy** from 1 to 5 and tap **Variation** to change the beat while keeping your rim steps.
- Choose **1–4** above the piano to show up to 49 keys. **− / +** moves the keyboard one octave. **Stack** puts higher notes on top. Use the expand icon for larger keys. On tall phones, combining Stack and Expand gives each octave a separate row. Play nearer the front of the keys on touchscreens for a stronger attack. The browser remembers your preferred span and stack setting.
- Tap the landscape above the chord bars to pick one of five animated **backgrounds**. Your browser remembers the picture separately from the music. Switching backgrounds keeps the loop playing and preserves the arrangement, mix and undo history.
- **Chords**, **Bass** and **Lead** each have their own sound bank. Choose **Write** and tap four pads for a new progression. Tap a bar to edit its chord. Choose **Edit pads** (the pencil on a phone) and tap a pad to customise its sound for future performances. A custom chord can use any root, chord type and bass note, such as D/F#. Use the key menu to choose whether to transpose custom chords.
- Drag **Bend** beside the piano left or right by up to two semitones, or up for vibrato. With no key held it plays a test note. Arrow keys and MIDI pitch bend and modulation also work.
- **Save** downloads 1–64 bars as WAV or MIDI. The four-bar progression repeats or trims to the requested length. Use **Save jam** and **Open jam** to move the editable arrangement between browsers. Live lead notes and fills are played on top of the loop. Older six-track jams keep their kick, snare and hi-hat edits. Original kit rim steps carry over. Open hats, claps and other percussion are omitted from playback and new exports.

## Install on mobile

Open [Jam Studio](https://jedix420.github.io/musicandbeats/) in your browser. The menu in **Jam settings → Install on your device** includes the steps for your phone, tablet and computer.

- **iPhone and iPad** — In Safari, choose **Share → Add to Home Screen**. Enable **Open as Web App** if shown, then tap **Add**.
- **Android** — In Chrome, open **⋮** and choose **Install and create shortcut** or **Add to Home screen**, then **Install**.

Launch it once while online to cache the studio and its sounds. Your last jam is saved locally. Use **Save jam** to keep an editable backup before switching devices, browsers or domains. Use **Open jam** to load it again.

## Development

The playable studio lives in `index.html`. The web manifest, icons and service worker use relative paths so the same files work under a GitHub Pages project or at the root of a domain.

Run `node test-studio.mjs` and `node --test test-pages.mjs` with Node 22 to check the audio and export logic, installation assets and offline routes.
