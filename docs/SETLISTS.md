# Setlists · From a lyric book to a live show

[Open the player](https://jedix420.github.io/musicandbeats/#setlists) · [Download the example book](https://jedix420.github.io/musicandbeats/setlist/sample.pdf)

## Build the set

Start with a text-based PDF. Give every song a heading and place chords over their words. One song per page works well. For several songs on one page, use numbered headings, explicit titles or a line of three hyphens between songs. If the text cannot be selected in a PDF reader, run OCR first or paste the chart. Lyrics alone cannot determine the harmony.

Choose **Import PDF** to start a set or **Add songs** to append to the current set. Check the detected song tabs, especially for two-column layouts, titles with credits, and songs spanning several pages. **Split at cursor** starts a new song at the insertion point. **Join previous** repairs a split. **Skip song** leaves that song out. Changes are applied when you save.

Here is a short text chart you can paste.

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

| What you want | What to change |
| --- | --- |
| Start with a pickup or go straight into the verse | Choose the count-in separately from the intro. Set intro or outro bars to zero to omit generated bars. Written opening and closing sections take priority. |
| Set the pace | Enter 30–240 BPM or adjust it live. In 6/8, BPM counts two dotted-quarter pulses per bar. In 4/4 and 3/4 it counts quarter notes. |
| Make two changes in a bar | Write `\| G D \|`, set a default beat length, or enter individual lengths in **Timing**. One chord lasts a bar by default. Repeated sections share edits. |
| Change a single hit | Write `[Am:2]` for two beats. Use `[N.C.]` to leave space in chords and bass. Edit chart text before setting timing overrides, since text edits reset them. |
| Adjust for guitar | **Capo** raises the band while keeping your shapes on screen. **Transpose** shifts the shapes and the sound. Slash chords such as D/F♯ change the bass. Review warnings about simplified extended chords. |
| Leave room for your instrument | Tap a speaker icon to mute a part. Choose a sound, chord style or bassline, then set levels in **Mix**. Changes are saved per song. |

## Rehearse and perform

Start with **Play**. The orange beat lights show the pulse. Read the current and upcoming chords in the bottom display. Tap a section, lyric or chord to move there. The loop button repeats the current section. Scrolling by hand pauses lyric following. Use the target icon to resume. **Aa** cycles through four text sizes.

Use **Stage** for a larger chart. Press Space to play or pause, the left and right arrows to jump sections, and Page Up or Page Down to select songs. Escape closes an overlay, exits Stage or stops playback. The stop button rewinds and restores the count-in. The set normally pauses between songs. Enable continuous playback in **…** to advance automatically. Keep the player visible and exit the editor before starting the show.

If you use live effects, connect and enable monitoring in Jam Studio first. Setlists keeps active inputs connected and shows a disconnect button. The exported backing excludes live inputs. For a timing check, use wired output and your audio interface. The browser cannot remove Bluetooth or hardware delay. Test the actual setup at rehearsal volume.

## Before leaving for the venue

- Open the HTTPS app online and let its service worker finish installing. Test a reload and playback with the network off. Keep the tab in front. Hiding the tab pauses playback and disconnects live input.
- Save and verify a **setlist backup**. A backup includes charts, order, tempo, sounds, mixer settings and timing. Restore it from **My setlists** on a second device. The original PDF stays separate. Browser data is specific to the device, browser and site address. Clearing that data removes your sets.
- For a fallback player, export each song as a stereo WAV. The file omits count-in clicks and includes one second for decay. WAV export is limited to 12 minutes per song.
- Check the last chorus, the ending and the next song. A printed chart often omits holds, pickups and repeat counts. The player follows the written beat map and cannot infer a recording's exact phrasing.

## Design and implementation

The reading surface occupies the largest part of the screen. The charcoal chassis and animated landscape carry over from Jam Studio. White lyrics and mint chord symbols remain on a dark, low-glare sheet. The current line has a left rule, the sounding chord has a solid highlight, and the orange transport stays visible. A phone moves the set and band into a drawer. Reduced motion disables the moving backdrop and smooth lyric scroll.

1. **Read.** The `#setlists` route loads the player on demand. The local [PDF.js distribution](../setlist/vendor/LICENSE-PDFJS.txt) and worker extract positioned text. The importer groups baselines and columns and maps chord positions onto lyric text. No uploads, AI services or account are involved. PDF limits are 24 MB and 120 pages. A set holds up to 100 songs.
2. **Arrange.** The chart parser builds timed sections, lines and chord events in beats. It handles written repeats and creates missing intros and endings. The band softens the intro, lifts the chorus and resolves the final bar. The player and the WAV renderer use the same arrangement and Studio sound bank.
3. **Play.** An interactive Web Audio context schedules the band ahead against its audio clock. The chart uses the output timestamp when available and falls back to browser latency estimates. Tempo changes affect future scheduled notes. Device, operating system and output buffering still matter.
4. **Keep.** The browser stores normalized charts and settings separately from the four-bar jam. The application cache includes the player, PDF reader and sounds. The library checks for storage errors and conflicting changes from other tabs. If saving fails, export before closing.

Run the test commands in the [README](../README.md). Before release, import the four-page sample and check for 118 chord events across all four songs. Verify capo, tempo, a short chord, an instrumental ending, a loop, automatic advance, a reload, backup restore, and a WAV on the target device.
