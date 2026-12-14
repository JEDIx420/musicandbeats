<div align="center">
  <img src="./assets/readme/logo.svg" width="720" alt="Music & Beats" />

  <h2>Loop. Play. Create.</h2>
  <p><strong>A browser music workstation designed first for desktop and tablet.</strong></p>
  <p>Touch-first on iPad. Keyboard-and-mouse friendly on desktop. Responsive on smaller screens.</p>

  <p>
    <a href="https://jedix420.github.io/musicandbeats/"><strong>🎵 Play Jam Studio</strong></a>
    &nbsp;•&nbsp;
    <a href="https://jedix420.github.io/musicandbeats/#setlists"><strong>Play Setlists</strong></a>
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

## Setlists for live backing tracks

[Create a setlist](https://jedix420.github.io/musicandbeats/#setlists/new) or [open the player](https://jedix420.github.io/musicandbeats/#setlists) and press **Play** to try the four-song example. **Studio** returns to your jam.

[Arrange with JSON](https://jedix420.github.io/musicandbeats/#setlists/arrange) to give each verse, chorus and ending its own backing. Choose **Import JSON → Try an example** to hear the difference between two choruses. For your own song, open **Edit setlist → AI prompt**. Copy the formatting instructions into a chat of your choice and bring the answer back as a file or pasted JSON. **Feel** also works entirely by hand. [See the arrangement guide](./docs/SETLISTS.md#arrange-by-section).

1. Choose **Import PDF or chart**, **Paste text** or **Write a song**. Try the [sample PDF](https://jedix420.github.io/musicandbeats/setlist/sample.pdf). Files stay on your device. Scans need text recognition first.
2. Name the set and review the **Running order**. Drag a song number or use the arrows to move it. On phones, tap a title to edit it and **Order** to return.
3. Press **Preview** and try the 13 backing styles under **Genre**. New charts start with **Worship band**. Try **Feel** for drum dynamics, piano riffs and bass lines in each section. Switching genres keeps the tempo. Change BPM directly or accept the suggested tempo. Lyrics without chords play with **Drums only**. Use **Add chords** to try a repeating pattern, then edit it in **Chart**.
4. Choose the meter, capo, count-in, intro and outro in **Arrangement**. Use **Timing** to set beats per chord or lyric line. When two lyric versions are detected, check each language separately.
5. Choose **Save setlist**, then **Play**. Tap a lyric, chord or section to jump there. **Stage** enlarges the chart. Adjust **Drums**, **Chords**, **Bass** and **Mix** while rehearsing. Open **Edit setlist** to reorder songs or turn on automatic advance.

The setlist name opens **My setlists**. On phones, open **Songs** first. Sets live in this browser on this device. Use **Export → Download setlist** for a portable backup or **Current song · WAV** for audio. [Read the performance and offline guide](./docs/SETLISTS.md).

## Jam Studio

[Open Jam Studio](https://jedix420.github.io/musicandbeats/) and press **Play**. On desktop, iPad or phone, the same link opens the instrument. For Jam Studio alone, download [index.html](./index.html) and open it in a browser. All sounds and typefaces are embedded.

- **Drums** opens a 16-step editor with four tracks. Tap **Kick**, **Snare**, **Hi-hat** or **Rim** to hear each sound. Drag across steps to paint or erase hits. **Style** offers 21 rhythms. Set **Energy** from 1 to 5 and tap **Variation** to change the beat while keeping your rim steps.
- Choose **1–4** above the piano to show up to 49 keys. **− / +** moves the keyboard one octave. **Stack** puts higher notes on top. Use the expand icon for larger keys. On tall phones, combining Stack and Expand gives each octave a separate row. Play nearer the front of the keys on touchscreens for a stronger attack. The browser remembers your preferred span and stack setting.
- Tap the landscape above the chord bars to pick one of five animated **backgrounds**. Your browser remembers the picture separately from the music. Switching backgrounds keeps the loop playing and preserves the arrangement, mix and undo history.
- **Chords**, **Bass** and **Lead** each have their own sound bank.
- **Edit chords** opens all four bars. Select one or more bars, choose or type a chord for each and tap **Apply**. You can also tap a bar directly on the landscape.
- **Write** starts a fresh progression. Tap a pad to fill the next empty bar or tap **Add** on any bar. You can change filled bars, switch sound panels and undo edits as you go. Filling the fourth slot starts the loop. **Cancel** keeps your previous progression.
- **Edit pads** lets you select a pad and change its chord. It works during Write and in the Chords and Bass panels. Editing a pad leaves the bars alone. Use the pad again to add its new chord. A custom chord can use any root, chord type and bass note, such as D/F#. Use the key menu to choose whether to transpose custom chords.
- Drag **Bend** beside the piano left or right by up to two semitones, or up for vibrato. With no key held it plays a test note. Arrow keys and MIDI pitch bend and modulation also work.
- **Save** downloads 1–64 bars as WAV or MIDI. The four-bar progression repeats or trims to the requested length. Use **Save jam** and **Open jam** to move the editable arrangement between browsers. Live lead notes and fills are played on top of the loop. Older six-track jams keep their kick, snare and hi-hat edits. Original kit rim steps carry over. Open hats, claps and other percussion are omitted from playback and new exports.

### Guitar and vocals

1. Plug your guitar into the interface’s instrument input or connect a microphone. Connect the interface before opening the [HTTPS studio](https://jedix420.github.io/musicandbeats/), especially on iPad. Use wired headphones and start with the volume low.
2. Choose **Guitar** or **Vocals**. Swipe across the picture, drag with a mouse or use the arrows to browse 18 presets per track. Open **Gallery** to see them all, filter by sound or tap a star to save a favorite in this browser. Tap a tile to apply the effect immediately. **Preview** works without connecting a device. Chords, Bass and Lead also have both swipe and gallery views.
3. Press **Connect** and allow microphone access. Open **Input** to choose a device and channel. Check the meter while playing and reduce gain if it turns red. Both tracks can share one interface when the browser exposes two channels. With a mono input, **Switch input** moves it to the other track.
4. Turn on **Monitor** to hear the effects, then press **Play**. Adjust the four knobs or tap **Bypass**. For the shortest dry monitoring path, use your interface’s direct monitoring and leave **Monitor** off. Bluetooth can add an audible delay. **Input → Record offset** adjusts the timing of recorded takes only. Increase it if your performance sounds late on playback.
5. Press **Record · 4 bars**. Four clicks lead into bar one. Record one part at a time, then layer the second over the first. Each take is mono with the effects applied. Changing tempo changes its speed and pitch. Tap the name beside a waveform to mute, or use **Mix** to set levels.

**Save jam before closing the tab.** Only the backing is automatically saved. **Save jam** embeds both takes and their mix in the editable file. **Audio loop · WAV** includes the unmuted takes. Each take can also be downloaded separately at its original tempo. MIDI contains only the backing parts.

The studio processes the input on your device. It releases the input when you disconnect or hide the tab. Recording needs a browser with AudioWorklet support. Available devices, channels and latency depend on your browser, system and interface.

## Install on mobile

Open [Jam Studio](https://jedix420.github.io/musicandbeats/) in your browser. The menu in **Jam settings → Install on your device** includes the steps for your phone, tablet and computer.

- **iPhone and iPad** — In Safari, choose **Share → Add to Home Screen**. Enable **Open as Web App** if shown, then tap **Add**.
- **Android** — In Chrome, open **⋮** and choose **Install and create shortcut** or **Add to Home screen**, then **Install**.

Launch it once while online to cache the studio and its sounds. Your last backing is saved locally. Use **Save jam** to keep an editable backup including audio before switching devices, browsers or domains. Use **Open jam** to load it again.

## Development

Jam Studio lives in `index.html`. Serve the repository over HTTP to test the separate `setlist/` modules. The web manifest, icons and service worker use relative paths so the same files work under a GitHub Pages project or at the root of a domain.

Run `node test-studio.mjs` and `node --test test-pages.mjs test-live-*.mjs test-setlist-*.mjs` with Node 22 to check recording, project round trips, playback, exports, installation assets and offline routes. The tests use generated signals and require no microphone access.
