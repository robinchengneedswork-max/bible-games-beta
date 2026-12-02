# Sounds

Everything here is **CC0** (public domain dedication): free for any use, no credit required. Credited anyway.

| Files | From | Licence |
|---|---|---|
| `shot-ppq.wav`, `shot-ppq-far.wav` (Walther PPQ 9mm, near / mid distance), `shot-1911.wav` (1911 .45, near) | **The Free Firearm Sound Library**, OpenGameArt — https://opengameart.org/content/the-free-firearm-sound-library | CC0 |
| `footstep00-09.ogg`, `metalClick.ogg`, `metalLatch.ogg`, `metalPot1-3.ogg`, `beltHandle1-2.ogg`, `cloth1-3.ogg`, `dropLeather.ogg` | **50 RPG sound effects** by Kenney (www.kenney.nl), OpenGameArt — https://opengameart.org/content/50-rpg-sound-effects | CC0 |

The gunshots were cut from the library's 96 kHz / 24-bit originals by `tools/prep-sounds.js` (first shot, 1.6-2.2 s,
faded, 48 kHz 16-bit). Rerun it on a fresh download to rebuild them. Wind, the steel shatter, the shot-timer beep
and the echo are synthesised in `src/audio.js`, so they need no files.
