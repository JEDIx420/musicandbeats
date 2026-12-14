# Third-party audio sources

Music & Beats uses optional sample-backed browser instruments while keeping the application static and local-first after each selected preset has been downloaded.

## WebAudioFont data / GeneralUser GS

Sample preset data is loaded lazily from the public `surikov/webaudiofontdata` repository through jsDelivr and is cached by the Music & Beats service worker after it is requested. The preset JavaScript files contain the encoded audio zones used by the browser sampler.

Upstream: `https://github.com/surikov/webaudiofontdata`

GeneralUser GS project/license: `https://schristiancollins.com/generaluser.php`

The WebAudioFont data repository links the source SoundFont licenses. GeneralUser GS License v2.0 permits use in software projects and modification/repackaging. The GeneralUser GS documentation also contains provenance notes for its historical constituent samples, so Music & Beats keeps the upstream attribution and does not describe the bank as CC0.

### Jam Studio

Jam Studio uses the original looper’s synthesized kick, snare and hi-hat, plus a soft rim click. All four sounds and the short stereo room impulse are generated locally. The sample layers use per-zone tuning offsets and share the synthesized voice's release and pitch controls.

The self-contained `index.html` bundles 43 selected GeneralUser GS sample zones from S. Christian Collins via [WebAudioFont data](https://github.com/surikov/webaudiofontdata/tree/master/sound). Programs 0, 24, 27, 48, 52 and 73 provide the grand piano, nylon guitar, clean electric guitar, ensemble strings, choir and flute layers. The source presets follow the `NNN0_GeneralUserGS_sf2_file.js` naming pattern. The selected zones have been trimmed, levelled and resampled to 24 kHz mono PCM. Sustained timbres have crossfaded loops. Web Audio mixes these layers with the studio's native synthesizer. The kits use generated percussion.

See the [GeneralUser GS license and sample provenance notes](https://github.com/mrbumpy409/GeneralUser-GS/blob/main/documentation/LICENSE.txt). Jam Studio embeds the audio data, and does not run the upstream preset scripts.

### Setlist worship band

The setlist player includes ten recordings from [GeneralUser GS 2.0.3 BETA](https://github.com/mrbumpy409/GeneralUser-GS/blob/main/GeneralUser-GS.sf2) by S. Christian Collins under the [GeneralUser GS License 2.0](https://github.com/mrbumpy409/GeneralUser-GS/blob/main/documentation/LICENSE.txt). The upstream documentation describes the origins and limitations of the historical samples.

The four drum lanes use Standard Kick 1, Standard Snare 1 (v1 and v3), Hi-Hat Closed (Soft and Hard) and Rim Shot. The bass layer uses Pick Bass E0, A0, D1 and G1. These samples were trimmed, faded, levelled and resampled to mono 24 kHz signed 16-bit PCM in `setlist/session-samples.js`. The browser mixes the picked attack with the existing bass voice. The setlist player loads these recordings locally, including in offline mode.

### V39 Western instrument catalog

V39 deliberately focuses the performance Lead catalog on Western General MIDI instruments and hides the earlier Indian-specific Lead entries from the current UI. The complete program mapping lives in `v39-core.js` and uses the corresponding `sound/NNN0_GeneralUserGS_sf2_file.js` presets.

Current families and GM programs include:

- Pianos & keys: Acoustic Grand (0), Bright Piano (1), Electric Grand (2), Honky Tonk (3), Electric Piano 1/2 (4/5), Harpsichord (6), Clavinet (7)
- Organs: Drawbar (16), Percussive (17), Rock (18), Church (19)
- Guitars: Nylon (24), Steel (25), Jazz (26), Clean (27), Muted (28), Overdrive (29), Distortion (30)
- Bass: Finger (33), Pick (34)
- Strings & ensemble: Violin (40), Cello (42), String Ensemble (48), Synth Strings (50), Choir Aahs (52)
- Brass & winds: Trumpet (56), Trombone (57), French Horn (60), Alto Sax (65), Tenor Sax (66), Clarinet (71), Concert Flute (73)
- Synth leads: Square (80), Saw (81), Calliope (82), Charang (84)
- Pads: New Age (88), Warm (89), Poly Synth (90), Choir (91), Metallic (93), Halo (94), Sweep (95)

These are actual sample-backed GeneralUser GS programs, not renamed copies of one placeholder oscillator patch. Music & Beats lazy-loads only the selected program rather than bundling the complete SoundFont catalog, which keeps repository and initial page weight much smaller. Subsequent use can reuse the browser/service-worker cache.

### Earlier V38 presets

V38 initially introduced these GeneralUser GS presets:

- `sound/0000_GeneralUserGS_sf2_file.js` — Acoustic Grand Piano
- `sound/0040_GeneralUserGS_sf2_file.js` — Electric Piano
- `sound/0200_GeneralUserGS_sf2_file.js` — Reed Organ
- `sound/0730_GeneralUserGS_sf2_file.js` — Flute
- `sound/0770_GeneralUserGS_sf2_file.js` — Shakuhachi
- `sound/1040_GeneralUserGS_sf2_file.js` — Sitar

V39 retains compatibility with old V38 projects but the current Lead selector prioritizes the expanded Western catalog.

## Effects implementation

The Lead effects rack is implemented with the browser Web Audio API. Its available effect vocabulary and workflow were informed by open-source browser audio projects including Tone.js (MIT), which exposes effects such as chorus, phaser, tremolo, vibrato, AutoWah, distortion, feedback delay, ping-pong delay, reverbs and stereo processing.

Tone.js: `https://github.com/Tonejs/Tone.js`

Music & Beats does not copy Tone.js source code or add Tone.js as a second transport/audio engine. The effects are native Music & Beats Web Audio graphs so they share the existing looper context and remain compatible with the current static GitHub Pages architecture.
