"""Musical analysis for beat-matched blending.

Extracts everything the player needs to align two tracks by phrase rather than
by clock: tempo, a beat grid, downbeats, musical key, loudness and mix cue
points.

Downbeat tracking uses madmom when it is importable and falls back to inferring
downbeats from the beat grid otherwise. The fallback is meaningfully worse on
tracks with pickup bars or non-4/4 intros, so `downbeatSource` is recorded in
the output and surfaced to the client.
"""

from __future__ import annotations

import math
import warnings

import librosa
import numpy as np

warnings.filterwarnings("ignore", category=UserWarning)

# Bump when the meaning of any stored field changes; the worker re-analyses
# every track whose stored version is lower.
ANALYSIS_VERSION = 1

SAMPLE_RATE = 22050
DEFAULT_PHRASE_BEATS = 32

# ── key detection ─────────────────────────────────────────────────────────────

# Krumhansl-Schmuckler key profiles: the perceived stability of each scale
# degree, correlated against a track's averaged chroma to pick a key.
_MAJOR_PROFILE = np.array(
    [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88]
)
_MINOR_PROFILE = np.array(
    [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17]
)

_PITCH_CLASSES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]

# Camelot wheel: adjacent numbers are harmonically compatible, and A/B at the
# same number are relative minor/major. This is what makes "does this pair
# clash?" a cheap integer comparison at mix time.
_CAMELOT_MAJOR = {
    "B": "1B", "F#": "2B", "C#": "3B", "G#": "4B", "D#": "5B", "A#": "6B",
    "F": "7B", "C": "8B", "G": "9B", "D": "10B", "A": "11B", "E": "12B",
}
_CAMELOT_MINOR = {
    "G#": "1A", "D#": "2A", "A#": "3A", "F": "4A", "C": "5A", "G": "6A",
    "D": "7A", "A": "8A", "E": "9A", "B": "10A", "F#": "11A", "C#": "12A",
}


def detect_key(y: np.ndarray, sr: int) -> dict:
    """Estimate musical key by correlating averaged chroma with key profiles."""
    chroma = librosa.feature.chroma_cens(y=y, sr=sr)
    profile = chroma.mean(axis=1)

    if not np.any(profile):
        return {"key": None, "scale": None, "camelot": None, "keyConfidence": 0.0}

    best = (-2.0, 0, "major")
    for shift in range(12):
        rotated = np.roll(profile, -shift)
        for scale, reference in (("major", _MAJOR_PROFILE), ("minor", _MINOR_PROFILE)):
            # Pearson correlation between this rotation and the profile.
            corr = float(np.corrcoef(rotated, reference)[0, 1])
            if not math.isnan(corr) and corr > best[0]:
                best = (corr, shift, scale)

    confidence, tonic_idx, scale = best
    tonic = _PITCH_CLASSES[tonic_idx]
    camelot = (_CAMELOT_MAJOR if scale == "major" else _CAMELOT_MINOR).get(tonic)

    return {
        "key": f"{tonic}{'m' if scale == 'minor' else ''}",
        "scale": scale,
        "camelot": camelot,
        "keyConfidence": round(max(0.0, confidence), 3),
    }


# ── downbeats ─────────────────────────────────────────────────────────────────


def _madmom_downbeats(path: str):
    """Downbeats via madmom's RNN tracker. Returns None if unavailable."""
    try:
        from madmom.features.downbeats import (  # type: ignore
            DBNDownBeatTrackingProcessor,
            RNNDownBeatProcessor,
        )
    except Exception:
        return None

    try:
        activations = RNNDownBeatProcessor()(path)
        processor = DBNDownBeatTrackingProcessor(beats_per_bar=[3, 4], fps=100)
        result = processor(activations)
        # Rows are (time, beat_position); position 1 marks the downbeat.
        beats = [float(t) for t, _ in result]
        downbeats = [float(t) for t, pos in result if int(pos) == 1]
        if not downbeats:
            return None
        return beats, downbeats
    except Exception:
        return None


def refine_tempo(onsets: np.ndarray, bpm: float, search: float = 0.06,
                 steps: int = 1200):
    """Refine a coarse tempo estimate by fitting a periodic grid to onsets.

    librosa's beat tracker lays its beats on the grid implied by its own tempo
    estimate, so a coarse tempo produces a coarse grid and the error cannot be
    recovered from the beats themselves. Onsets are independent of that
    estimate, so we fit to them directly.

    Treats each onset as a unit phasor at the candidate period and keeps the
    period maximising |sum| — the classic comb-filter/Fourier tempo fit. The
    resulting phase also tells us where the grid starts.

    Returns (bpm, phase_seconds).
    """
    if onsets.size < 4 or bpm <= 0:
        return bpm, 0.0

    best = (-1.0, bpm, 0.0)
    # Search around the estimate and around half/double, since octave errors
    # are the common failure mode.
    for base in (bpm, bpm / 2.0, bpm * 2.0):
        if not (40.0 <= base <= 250.0):
            continue
        for candidate in np.linspace(base * (1 - search), base * (1 + search), steps):
            period = 60.0 / candidate
            z = np.exp(2j * np.pi * onsets / period).sum()
            score = float(np.abs(z)) / onsets.size
            if score > best[0]:
                phase = (float(np.angle(z)) / (2 * np.pi)) * period
                best = (score, float(candidate), phase % period)

    return best[1], best[2]


def _infer_downbeats(beats: np.ndarray, y: np.ndarray, sr: int, bar_len: int = 4):
    """Pick the bar phase whose beats carry the most onset energy.

    Without a trained downbeat model, the best cheap proxy is that beat one
    tends to be the loudest beat in the bar. We score each of the `bar_len`
    possible offsets and keep the strongest.
    """
    if len(beats) < bar_len:
        return list(beats[:1])

    onset_env = librosa.onset.onset_strength(y=y, sr=sr)
    times = librosa.times_like(onset_env, sr=sr)

    strengths = np.interp(beats, times, onset_env)

    best_offset, best_score = 0, -np.inf
    for offset in range(bar_len):
        score = float(strengths[offset::bar_len].mean())
        if score > best_score:
            best_offset, best_score = offset, score

    return [float(t) for t in beats[best_offset::bar_len]]


# ── cue points ────────────────────────────────────────────────────────────────


def _snap(value: float, grid) -> float:
    """Snap a time to the nearest grid position (a downbeat), if any exist."""
    if len(grid) == 0:
        return float(value)
    grid = np.asarray(grid, dtype=float)
    return float(grid[int(np.argmin(np.abs(grid - value)))])


def find_cue_points(y, sr, downbeats, duration, phrase_beats=DEFAULT_PHRASE_BEATS,
                    bpm=None):
    """Locate where the track is "up" musically, snapped to bar lines.

    introEnd  — the first bar where the track reaches full energy, i.e. the
                earliest sensible place to bring it in.
    outroStart— the last bar where it is still at full energy, i.e. the latest
                sensible place to start taking it out.
    """
    rms = librosa.feature.rms(y=y)[0]
    times = librosa.times_like(rms, sr=sr)

    if rms.size == 0 or not np.any(rms):
        return {"introEnd": 0.0, "outroStart": max(0.0, duration - 30.0)}

    # Threshold relative to the track's own sustained level, so quiet
    # recordings are not treated as one long intro.
    threshold = float(np.median(rms[rms > 0]) * 0.6)
    loud = np.where(rms >= threshold)[0]

    if loud.size == 0:
        return {"introEnd": 0.0, "outroStart": max(0.0, duration - 30.0)}

    intro_end = float(times[loud[0]])
    outro_start = float(times[loud[-1]])

    # Leave a whole phrase of runway before the end so the blend has room.
    if bpm:
        phrase_seconds = phrase_beats * 60.0 / bpm
        outro_start = min(outro_start, max(0.0, duration - phrase_seconds))

    intro_end = _snap(intro_end, downbeats)
    outro_start = _snap(outro_start, downbeats)

    if outro_start <= intro_end:
        outro_start = max(intro_end, duration - 30.0)

    return {
        "introEnd": round(intro_end, 3),
        "outroStart": round(outro_start, 3),
    }


# ── loudness ──────────────────────────────────────────────────────────────────


def measure_loudness(y: np.ndarray, sr: int):
    """Integrated loudness in LUFS, so decks can be gain-matched in the blend."""
    try:
        import pyloudnorm  # type: ignore

        meter = pyloudnorm.Meter(sr)
        value = float(meter.integrated_loudness(y))
        return round(value, 2) if math.isfinite(value) else None
    except Exception:
        # RMS dBFS is not LUFS, but it is a usable relative reference.
        rms = float(np.sqrt(np.mean(y ** 2)))
        return round(20 * math.log10(rms), 2) if rms > 0 else None


# ── entry point ───────────────────────────────────────────────────────────────


def analyze(path: str, phrase_beats: int = DEFAULT_PHRASE_BEATS) -> dict:
    """Analyse one audio file. Returns a dict matching the Song.analysis schema."""
    y, sr = librosa.load(path, sr=SAMPLE_RATE, mono=True)
    duration = float(len(y) / sr)

    if duration <= 0 or not np.any(y):
        raise ValueError("file decoded to silence or zero length")

    tempo, beat_frames = librosa.beat.beat_track(y=y, sr=sr, trim=False)
    bpm = float(np.atleast_1d(tempo)[0])
    beats = librosa.frames_to_time(beat_frames, sr=sr)

    madmom_result = _madmom_downbeats(path)
    if madmom_result is not None:
        madmom_beats, downbeats = madmom_result
        beats = np.asarray(madmom_beats, dtype=float)
        downbeat_source = "madmom"
        # madmom tracks beats independently of any global tempo estimate, so
        # its grid spacing is the best tempo we have.
        if len(beats) > 1:
            median_interval = float(np.median(np.diff(beats)))
            if median_interval > 0:
                bpm = 60.0 / median_interval
    else:
        # Without madmom, rebuild the grid from an onset-fitted tempo rather
        # than trusting librosa's coarse estimate.
        onsets = librosa.onset.onset_detect(y=y, sr=sr, units="time",
                                            backtrack=True)
        bpm, phase = refine_tempo(np.asarray(onsets, dtype=float), bpm)
        period = 60.0 / bpm
        beats = np.arange(phase, duration, period)
        downbeats = _infer_downbeats(beats, y, sr)
        downbeat_source = "inferred"

    key_info = detect_key(y, sr)
    cues = find_cue_points(y, sr, downbeats, duration, phrase_beats, bpm)

    return {
        "version": ANALYSIS_VERSION,
        "bpm": round(bpm, 2),
        "duration": round(duration, 3),
        "beatGrid": [round(float(t), 3) for t in beats],
        "downbeats": [round(float(t), 3) for t in downbeats],
        "downbeatSource": downbeat_source,
        "phraseBeats": phrase_beats,
        "lufs": measure_loudness(y, sr),
        **key_info,
        **cues,
    }


if __name__ == "__main__":
    import json
    import sys

    if len(sys.argv) < 2:
        print("usage: analyze.py <audiofile>", file=sys.stderr)
        raise SystemExit(2)

    result = analyze(sys.argv[1])
    # Beat grids are long; summarise unless asked for everything.
    if "--full" not in sys.argv:
        result["beatGrid"] = result["beatGrid"][:8] + ["…"]
        result["downbeats"] = result["downbeats"][:8] + ["…"]
    print(json.dumps(result, indent=2))
