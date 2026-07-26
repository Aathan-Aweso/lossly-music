# The Blend Engine

DJ-style transitions between tracks: instead of a fixed crossfade, the outgoing
track is taken out and the next brought in **on a shared bar line**, with their
tempos matched, so the two grooves lock together rather than talk over each
other.

Status: **analysis pipeline complete, playback engine not yet built.** Every
track gets a beat grid and cue points today, and `/api/mix/transition` returns a
full blend plan — but the player still does a hard cut between tracks. See
[Roadmap](#roadmap).

---

## Why the overlap is measured in bars, not seconds

The obvious design — "crossfade the last 10 seconds" — falls apart because 10
seconds is a different musical distance in every track. At 90 BPM it is 15
beats; at 174 BPM it is 29. Landing mid-bar is exactly what makes a transition
sound accidental.

So the overlap is specified as a number of **bars** (32 beats by default), and
its duration in seconds is derived from tempo:

| Outgoing tempo | 32-beat overlap |
| -------------- | --------------- |
| 90 BPM         | 21.3 s          |
| 128 BPM        | 15.0 s          |
| 174 BPM        | 11.0 s          |

This is why a blend can be 15s on one pair and 10s on another and be correct
both times. Nothing is configured per pair — the seconds fall out of the music.

---

## Architecture

```
   import a track
         │
         ▼
   ┌───────────┐   polls Mongo for unanalysed tracks
   │ analyzer  │   (Python sidecar: madmom + librosa)
   │  worker   │
   └─────┬─────┘
         │ writes Song.analysis
         ▼
   ┌───────────┐   GET /api/mix/transition?from=&to=
   │  Node API │   plans the blend from two analyses
   └─────┬─────┘
         │ blend plan
         ▼
   ┌───────────┐
   │  player   │   schedules the transition  (NOT BUILT YET)
   └───────────┘
```

Analysis is **preprocessed, never done at playback time**. It needs the fully
decoded track, takes seconds to minutes per file, and never changes — so doing
it in the browser would mean downloading an entire FLAC before playing a note.

---

## The analyzer

`analyzer/` runs as its own container, polling for tracks whose
`analysis.version` is missing or older than the current schema.

### Why it is a separate container

madmom has the best open-source downbeat tracker, but its last release (0.16.1,
2018) imports `collections.MutableSequence` — removed in Python 3.10 — and uses
`np.float`, removed in NumPy 1.24. It therefore needs **Python 3.9 and
numpy<1.24**, pins that would be painful to force onto the rest of the stack.
Isolating it keeps the Node image modern.

### What it extracts

| Field | Meaning |
| ----- | ------- |
| `bpm` | Tempo, derived from the beat grid |
| `beatGrid[]` | Every beat onset, in seconds |
| `downbeats[]` | Bar starts — what phrases align to |
| `downbeatSource` | `madmom` (model-tracked) or `inferred` (fallback) |
| `key`, `scale`, `camelot` | Musical key; Camelot code drives harmonic matching |
| `keyConfidence` | Correlation strength of the key estimate |
| `lufs` | Integrated loudness, for gain-matching the two decks |
| `introEnd` | Earliest sensible mix-in point, snapped to a bar |
| `outroStart` | Latest sensible mix-out point, snapped to a bar |
| `version` | Schema version; bumping it triggers re-analysis |

### Tempo accuracy, and one trap worth knowing

librosa lays its beats on the grid implied by its **own** tempo estimate. So a
coarse tempo produces a coarse grid, and the error cannot be recovered by
measuring the beats — they are already wrong together. Measured against a
synthetic 120 BPM click track, librosa reported **117.45 BPM**: a 2.5% error,
which accumulates to roughly **400 ms of drift across a 32-beat blend**. A beat
at that tempo is 500 ms, so the tracks would visibly walk apart by the end.

`refine_tempo()` fixes this by fitting to **onsets**, which are detected
independently of the tempo estimate. Each onset is treated as a unit phasor at a
candidate period and the period maximising `|Σ e^(2πi·t/T)|` wins — a
comb-filter/Fourier fit that also yields the grid's phase. Measured result:
exact at 90, 120, 128, 140 and 174 BPM, with zero drift.

### Downbeat quality

`madmom` uses a trained RNN and is markedly better on tracks with pickup bars or
unusual intros. If it is unavailable the analyzer still runs, choosing the bar
phase whose beats carry the most onset energy — beat one is usually the loudest
in the bar. That fallback is decent but not equivalent, so the source is
recorded per track. Check which you are getting:

```bash
curl -s localhost:5001/api/mix/status | jq .downbeatSources
```

---

## Planning a transition

`server/modules/mix/service.js` turns two analyses into a plan.

```bash
curl -s "localhost:5001/api/mix/transition?from=<id>&to=<id>" \
  -H "Authorization: Bearer $TOKEN" | jq
```

```jsonc
{
  "ok": true,
  "strategy": "beat-match",
  "phraseBeats": 32,
  "overlapSeconds": 15.0,
  "tempo": {
    "playbackRate": 0.98462,   // apply to the incoming deck
    "interpretation": "straight",
    "stretchPercent": 1.54,
    "withinTolerance": true
  },
  "harmonic": { "compatible": true, "relation": "adjacent on the wheel" },
  "gainOffsetDb": 3,           // lift the incoming deck to match loudness
  "from": { "mixOutAt": 251.25, "bpm": 128, "camelot": "8A" },
  "to":   { "mixInAt": 16.615,  "bpm": 130, "camelot": "9A" }
}
```

### Tempo matching

The incoming track is pulled onto the outgoing track's tempo — never the other
way round, because the listener is already inside that groove and the floor
should not shift under them.

`playbackRate` also shifts pitch, exactly as a DJ's pitch fader does. Beyond
about **6%** that becomes obvious, so `MAX_TEMPO_STRETCH` rejects wider gaps.

Half- and double-time are considered too: a 175 BPM track over a 90 BPM one is
unmixable at 1:1 but sits almost perfectly at half time. The beats still land;
the track just counts differently.

### Harmonic matching

Keys are compared on the Camelot wheel. Compatible means same code, same number
with a different letter (relative major/minor), or ±1 step around the wheel —
which wraps, so 12A and 1A are neighbours. Incompatible pairs are still
reported rather than blocked; it is information for the player, not a veto.

### When it cannot beat-match

The planner never fails. If either track is unanalysed, its schema version is
stale, or the tempo gap is too wide, it returns a plain crossfade carrying a
human-readable `reason`, so playback always has something to schedule.

---

## Running it

The analyzer starts with the stack and works through the library on its own:

```bash
docker compose --profile cli up -d --build
docker compose logs -f analyzer
```

```
analysed 'Nude' in 12.3s — 128.00 BPM, key Am (8A), 94 downbeats via madmom
```

Progress:

```bash
curl -s localhost:5001/api/mix/status | jq
```

```json
{ "total": 412, "analysed": 380, "pending": 30, "failed": 2, "complete": false,
  "downbeatSources": { "madmom": 380 }, "analysisVersion": 1 }
```

### Tuning

| Variable | Default | Effect |
| -------- | ------- | ------ |
| `ANALYZER_PHRASE_BEATS` | `32` | Bars per blend. 16 is punchier, 64 more gradual |
| `ANALYZER_POLL_SECONDS` | `20` | How often the worker checks for new tracks |
| `ANALYZER_MAX_ATTEMPTS` | `3` | Retries before a track is left alone |

### Re-analysing everything

Bump `ANALYSIS_VERSION` in **both** `analyzer/analyze.py` and
`server/modules/mix/service.js` — they must agree — then restart. The worker
re-processes anything below the new version.

---

## Operational notes

- The worker claims tracks with `find_one_and_update`, so two workers never take
  the same file and the service can be scaled up without coordination.
- A file that always fails stops after `ANALYZER_MAX_ATTEMPTS` with the error
  recorded on the track, rather than blocking the queue forever.
- The analyzer mounts the audio **read-only**. It writes only to MongoDB.
- `/api/songs` projects out `beatGrid` and `downbeats` — they run to hundreds of
  floats per track. Fetch the full grid per track from `/api/mix/:id/analysis`.

---

## Testing

```bash
# planner (Node)
node scratch/mix_test.js          # tempo, Camelot wheel, cue selection, fallbacks

# analyzer (Python), against synthetic audio with known ground truth
python analyzer_test.py           # tempo exactness, key detection, cue points
```

The analyzer tests assert against generated click tracks and triads where the
answer is known in advance — an A-minor triad must resolve to Camelot `8A`, a
120 BPM click track to exactly 120.

---

## Roadmap

The remaining half is the playback engine. The player is currently a single
`<audio>` element (`client/src/contexts/PlayerContext.js`), and you cannot blend
two tracks with one deck.

1. **Dual decks in Web Audio.** Two `<audio>` elements →
   `MediaElementSource` → per-deck `GainNode` → destination. Streaming is
   preserved, unlike `decodeAudioData`, which would pull a whole ~100 MB FLAC
   into memory.
2. **Schedule on the `AudioContext` clock**, never `setTimeout` — timer drift is
   precisely what ruins beat alignment.
3. **Equal-power crossfade**, not linear, or the middle of the blend dips.
4. **Bass swap.** A `BiquadFilterNode` lowshelf cutting lows on the outgoing
   deck as the incoming arrives; two kick drums at once turn to mud.
5. **Prefetch the next track ~45 s early** so both are buffered through the
   overlap. Briefly doubles bandwidth, which is fine self-hosted.
6. **Apply `gainOffsetDb`** so the blend neither swells nor dips.

Beyond that: real time-stretching (a phase vocoder) would lift the 6% tempo
limit by decoupling tempo from pitch, but it is a substantially larger piece of
work than everything above combined.
