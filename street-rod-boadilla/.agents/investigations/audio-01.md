# AUDIO-01 · Race radio levels

**Status** Confirmed · **Stage** Verified · **Scope** Race radio · **Opened** 2026-12-27

## Reason

The maintainer heard *Bad Times* below *Magical Sound Shower* and requested a 20-second start and 10% more gain.

## Explanation

Compare the opening and the entire recording at full radio volume. Check that the gain follows the source timeline after the seek and that looping skips the opening without resetting a paused track.

## Evidence

FFmpeg N-92722 on Windows applied the [player's](../../src/game/race-music.ts) linear gain segments with `volume` evaluated per frame, then `atrim` and `ebur128=peak=true`. These measurements exclude the engine and approximate the curve without browser smoothing.

| Playback | Integrated loudness (LUFS) | First 20 seconds of original file (LUFS) |
| --- | ---: | ---: |
| Magical Sound Shower | -28.2 | -30.1 |
| Bad Times before change | -28.3 | -30.5 |
| Bad Times from 20 seconds with 1.1 times gain | -27.3 | Skipped |

The original curve brought the two recordings within 0.1 LU overall. The first 20 seconds of *Bad Times* remained 0.4 LU quieter than the corresponding section of *Magical Sound Shower*. The isolated measurements did not establish the cause of the perceived difference while driving.

## History

- 2026-12-27 · Opened to compare playback levels before changing the radio.
- 2026-12-27 · Confirmed the measured levels and checked the [new playback settings](../notes/2026-12-27-bad-times.md) in Chrome.

## Next step

Revisit the mix with engine audio if the difference persists during driving.
