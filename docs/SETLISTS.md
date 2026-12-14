# Setlists · From a lyric book to a live show

[Create a setlist](https://jedix420.github.io/musicandbeats/#setlists/new) · [Open the player](https://jedix420.github.io/musicandbeats/#setlists) · [Download the example PDF](https://jedix420.github.io/musicandbeats/setlist/sample.pdf)

## Try a first set

1. Open **New setlist** and choose **Import PDF or chart**. Select the four-song example above. You can also drop a file on the player, choose **Paste text → Review songs**, or start with **Write a song**.
2. Check the **Running order** and enter a setlist name. Select a song to see its title, BPM and five editing tabs. On phones, choose **Order** to return to the list.
3. Press **Preview**. It plays up to 15 seconds, skipping the count-in and starting after the intro when possible. Try changing the **Genre** and BPM while it plays. **Stop preview** ends the audition.
4. Choose **Save setlist**, then **Play** to hear the full arrangement. A new set opens on its first song. The player saves live changes to tempo, sounds and mix automatically.

Tap the setlist name to reopen a set under **My setlists**. On phones, open **Songs** first. Choose **Add songs** to extend the current set or **Edit setlist** to rename and reorder it. On desktop, **Edit song** opens the current chart. On phones, tap **Edit setlist**, pick a song and choose **Chart**. The genre button below the title goes straight to the backing styles. Opening the editor pauses playback. Save the draft before leaving the editor.

## Arrange by section

To hear the feature first, [open the arranger](https://jedix420.github.io/musicandbeats/#setlists/arrange) and choose **Import JSON → Try an example**. Select **Chorus · 1** and press **Hear section**, then try **Chorus · 2**. The final pass switches to a rock groove and swell guitar. The [example file](./arrangement-example.json) shows the exact settings.

1. Import a PDF as usual. In the review screen, select a song and press **AI prompt**. This also works in **Edit setlist**. For a fresh chart, use **New setlist → Get AI formatting prompt**.
2. Choose **This song**, **Full set** or **Template** when a chart is open. A song or set includes lyrics, chords, alternate text and settings. The template leaves your library out. The app contacts no AI service. You decide what to share when you paste.
3. Leave **Suggest missing chords** on to ask for playable changes where a song only has lyrics. Turn it off to keep those songs drums only. Describe the live part in **How should it feel?** For example, “I'm playing acoustic guitar. Keep the first verse to piano. Bring in a light beat in verse two, build through the bridge, then play the last chorus with full drums. End with eight bars of fading pad.”
4. Press **Copy formatting prompt**. Paste it into your preferred chat. With a blank template, also supply a PDF or chart there. Ask for the complete JSON response.
5. Return to **Import JSON**. Upload the file or paste the answer and choose **Review JSON**. If an instruction refers to a missing section, **Match a section** lets you pick a section or a specific repeat. **Skip this instruction** leaves the lyrics and chords intact. A single imported song can replace the selected song. You can also append songs or replace the draft. The saved set stays unchanged until **Save setlist**.
6. For a drums-only song, use **Add chords** to try a starter progression. In **Feel**, select each section to audition from that point. Check the start and end energy, drums and chord style. Each edit here affects the selected pass. Check timing, repeated sections and inferred chords by ear. **Reset song dynamics** removes all section rules for this song. **Export → Arrangement JSON** saves an editable copy. Live playback and **Current song · WAV** use the same rules.

The format is `musicandbeats.arrangement`, version 1. Each song has a title and chart in `source`. Its optional `feel` rules use the section name without brackets. A rule on `Chorus` affects every chorus. Adding `"occurrence": 2` overrides only the second one. The next section returns to the song settings. Keep the targeted headings and repeats aligned when editing or switching lyric versions.

Rules can change energy, end energy, groove, swing, instruments, chord style, bass line, drum intensity and fills. A custom `pattern` uses four binary strings in kick, snare, hi-hat and rim order. Each string covers one bar of 16 steps in 4/4 or 12 steps in 3/4 or 6/8. Set the generated intro or outro to 0–8 bars. A written section takes priority. For a longer ending or chord changes, write the bars in `[Outro]`. A chart can support different arrangements, so treat a generated one as a starting point for rehearsal.

### Build a worship backing

Choose **Arrangement** to set the song's groove, chord style and bass line. In **Feel**, tap a section and press **Hear section** to try changes for that pass. Existing section rules take priority over the song settings. A custom drum grid replaces the groove picker for that section so experimenting with the other parts keeps the written hits.

| Part | Ideas for rehearsal |
| --- | --- |
| **Chords** (`style`) | Try **Flow** with Studio Grand. The chords ring while upper notes move gently. Use **Sustain** to leave more room for the vocal. |
| **Bass** (`line`) | **Walk** leads into the next change with melodic approach notes. **Drive** follows the kick for a stronger chorus. |
| **Groove** (`groove`) | Try **Gather** for a warm half-time verse, **Anthem** for a syncopated chorus or **Praise** for an upbeat song. Each works in 4/4, 3/4 and 6/8. |
| **Piano riff** (`riff`, section only) | **Answer** replies every two bars. **Climb** rises and **Cascade** descends. Try one in a turnaround or instrumental break. The riff follows the chords and shares their mixer fader and mute. |

For example, add `{"section":"Chorus","occurrence":2,"groove":"Anthem","line":"Drive","riff":"Off"}` to a song's `feel` array to give its second chorus more drive while dropping an inherited riff. Put `riff` only in a section rule. A song without a riff setting plays without a piano hook.

## Check the running order

Drag a song by its number or use the up and down arrows. Use the bin beside a song to remove it. **Undo** restores the previous draft after a move, removal, split, join, starter chord insertion or set-wide genre change. Use it before making another edit.

Review songs marked **Check chart** before performing. A number like `(4)` at the end of a lyric repeats that line four times. Check inferred chords and repeats in **Chart**. If two songs landed in one chart, put the cursor at the beginning of the second song in **Chart** and choose **Split at cursor**. If a song was split in two, select the second part and choose **Join previous**. These tools are available for single-language charts. Check the boundaries of songs spanning pages and books with multiple columns.

## Choose the backing

**Genre** offers 13 starting mixes. Try Ambient worship for sustained pads, Piano worship for arpeggios, Worship anthem for guitar swells or Gospel for organ accents. Acoustic, Pop, Rock, Soul, Funk, Latin, House and Lo-fi offer other combinations of drums, chord voicings, bass, playing style and mix.

New PDF and text charts start with **Worship band**, a flowing grand piano with walking bass and half-time drums. Saved songs keep their own mix. The editor uses the printed BPM when recognized and otherwise starts at 76 BPM. Changing genre keeps the meter, tempo and muted parts. Choose **Use … BPM** to accept a style's suggested tempo. **Apply genre to all songs** changes the whole band's sound across the set and keeps each song's tempo.

For a solo guitar part, try muting **Chords** and playing over bass and drums. In the player, tap the speaker beside a part to mute it or the part name to change its sound. Choose a playing style under **Chords** or a bassline under **Bass**. **Mix** controls levels, tone, space and swing. On a phone, the mixer icon opens **Backing band**.

### Lyrics without chords

**Drums only** means the player found lyrics without playable chords. The beat and lyric cues still work. Each line gets a bar by default. Use **Timing** to give longer lines more beats, or type the actual chord changes into **Chart**.

For a rehearsal idea, open **Genre → Add chords**, select a guitar key and one of three repeating patterns, then choose **Use chords**. Review the inserted symbols in **Chart**. The pattern cycles through the lyrics and puts a second chord on longer lines. **Starter chords** are suggestions. The player cannot identify a song's original harmony from lyrics alone.

### Two lyric versions

For a non-Latin original followed by a transliteration, put a blank line before a standalone heading such as `English`, `Transliteration` or `Romanized`, then begin the alternate lyrics on the next line. When recognized, the running order shows **2 languages**. The two versions come from the supplied text. The app does not translate lyrics.

Switch between **Original** and the alternate label in the editor. Check the chart and timing for each version. They share the band's sound, tempo and arrangement, but the words, chords and individual beat lengths are separate. **Use chords** inserts the pattern into each version that has no chords. In the player, the language button beside the genre switches versions and rewinds the song. Pick the version before starting.

## Write and time a chart

Use selectable PDF text, plain text or ChordPro. Scanned pages need text recognition first. Put a title above each song, line up chords above the words or place them inline, and use `---` on its own line between songs. One song per page also works well. PDFs can be up to 24 MB and 120 pages. A set holds up to 100 songs.

Paste this example to try a slash chord, two short changes and a repeated chorus.

```text
Title: Open Road
Tempo: 92
Meter: 4/4
Capo: 2

[Verse]
G         D/F#
Open the door
[Em:2]Step into the [C:2]light

[Chorus x2]
[G]On the open [D]road
[C]We're heading [G]home

[Outro]
| C D | G |
```

| Control | What to check |
| --- | --- |
| BPM and meter | Choose 30–240 BPM. In 4/4 and 3/4 the pulse is a quarter note. In 6/8 count two dotted-quarter beats per bar. |
| Arrangement | Choose 0–4 count-in bars and 0–8 bars each for intro and outro. Zero omits the generated section. Written opening and closing sections take priority. |
| Key on sheet | This is a label. **Capo fret** raises the band's pitch and keeps your guitar shapes on screen. **Transpose** shifts both the shapes and the sound. In D/F♯ the bass plays F♯. |
| Beats per chord | Zero follows the meter. To fit two chords into one bar, write `\| G D \|`. Use `[Am:2]` to hold a chord for two beats or `[N.C.]` to leave space in the chords and bass. |
| Timing | Set each chord or drums-only line to 1–64 beats. Repeats share the same timing. **Reset timing** clears overrides for this lyric version. Finish chart edits first because changing the text also clears its overrides. |

## Rehearse and perform

Use **Stage** for a larger chart. **Aa** cycles through four text sizes. The orange lights show the pulse. The bottom display shows the current and next chords, or the beat in drums-only mode. Tap a section, lyric or chord to jump there. Loop the current section to rehearse a change. Scrolling by hand pauses lyric following. Tap the target icon to resume following.

Space plays or pauses. Left and right arrows jump sections. Page Up and Page Down select songs. Escape closes an overlay, exits Stage or stops playback. **Stop** rewinds and restores the count-in. Songs normally stop at the end. For a continuous set, enable **Play the next song automatically** in the editor's running order and save.

For live effects, connect and enable monitoring in Jam Studio first. Setlists keeps active inputs connected and shows a disconnect button. Check timing with wired output and your audio interface. The browser cannot remove Bluetooth or hardware delay.

## Before leaving for the venue

- Open the HTTPS app online and let installation finish. Test a reload and playback with the network off. Keep the player visible during the show. Hiding the tab pauses playback and disconnects live inputs.
- Choose **Export → Download setlist**. The JSON backup includes both lyric versions, song order, timing, tempo, sounds and mixer settings. The PDF stays separate. Use **My setlists → Restore** or **New setlist → Restore backup**, review the draft and save. Browser data belongs to this device, browser and site address. Clearing it removes your sets.
- For a fallback player, choose **Export → Current song · WAV** for each song. The stereo backing omits the count-in and live inputs and includes one second of decay. WAV export is limited to 12 minutes per song.
- Check the last chorus, the ending and the transition to the next song. The player follows the beat lengths you give it. A lyric sheet can leave out pickups, holds or repeats.

## How it works

The `#setlists` route loads the player on demand. The `#setlists/new` shortcut opens the new-set editor and returns the address to `#setlists`. The [local PDF.js distribution](../setlist/vendor/LICENSE-PDFJS.txt) and worker extract positioned text on the device. No upload, AI service or account is required.

The parser maps chord positions to lyric text and builds a timeline in beats. The live player and WAV renderer use the same arrangement and Studio sounds. Web Audio schedules the band ahead on its audio clock. Lyric cues use the output timestamp when available, with browser latency estimates as a fallback. Actual latency depends on the device and output route.

The browser stores charts and settings separately from the four-bar jam. The application cache includes the editor, player, PDF reader, example book and sounds. The library checks for storage failures and conflicting writes from another tab. If saving fails, export a backup before closing.

Run the [README test commands](../README.md#development). The four-page example yields 118 chord events including the default intros and outros. Also rehearse a drums-only chart, a language switch, section looping, automatic advance, offline reload, backup restore and WAV export on the target device.
