// Turns two analysed tracks into a concrete blend plan: where each deck starts,
// how much to nudge the incoming tempo, and how long the overlap runs.
//
// Everything is anchored to downbeats rather than to the clock. That is why a
// blend can come out 15s on one pair and 10s on another and still land — the
// overlap is a fixed number of *bars*, so its duration falls out of the tempo.

// Must match ANALYSIS_VERSION in analyzer/analyze.py.
const ANALYSIS_VERSION = 1;

// How far the incoming track's tempo may be stretched via playbackRate.
// playbackRate shifts pitch too, so this is the same trade a DJ makes with a
// pitch fader; past roughly 6% it starts sounding obviously wrong.
const MAX_TEMPO_STRETCH = 0.06;

const DEFAULT_PHRASE_BEATS = 32;

function hasAnalysis(song) {
  const a = song?.analysis;
  return !!(a && a.version >= ANALYSIS_VERSION && a.bpm > 0 && a.downbeats?.length);
}

function downbeatAtOrAfter(downbeats, t) {
  for (const d of downbeats) if (d >= t - 1e-6) return d;
  return downbeats.length ? downbeats[downbeats.length - 1] : t;
}

function downbeatAtOrBefore(downbeats, t) {
  let best = downbeats.length ? downbeats[0] : t;
  for (const d of downbeats) {
    if (d <= t + 1e-6) best = d;
    else break;
  }
  return best;
}

// ── harmonic compatibility (Camelot wheel) ────────────────────────────────────

function parseCamelot(code) {
  const m = /^(\d{1,2})([AB])$/.exec(String(code || '').toUpperCase());
  if (!m) return null;
  return { number: Number(m[1]), letter: m[2] };
}

/**
 * Two keys mix cleanly when they are the same, one step around the wheel, or
 * relative major/minor of each other.
 */
function harmonicRelation(fromCode, toCode) {
  const a = parseCamelot(fromCode);
  const b = parseCamelot(toCode);
  if (!a || !b) return { compatible: null, relation: 'unknown' };

  if (a.number === b.number && a.letter === b.letter) {
    return { compatible: true, relation: 'same key' };
  }
  if (a.number === b.number) {
    return { compatible: true, relation: 'relative major/minor' };
  }
  // The wheel wraps: 12 is adjacent to 1.
  const diff = Math.min(
    Math.abs(a.number - b.number),
    12 - Math.abs(a.number - b.number)
  );
  if (diff === 1 && a.letter === b.letter) {
    return { compatible: true, relation: 'adjacent on the wheel' };
  }
  return { compatible: false, relation: 'clashing' };
}

// ── tempo matching ────────────────────────────────────────────────────────────

/**
 * Pick the playback rate that brings `toBpm` onto `fromBpm`.
 *
 * Also considers half- and double-time. A 140 BPM track over an 88 BPM one is
 * unmixable at 1:1 but sits perfectly at half time — the beats still land, the
 * track just counts differently. That is a normal DJ move, not a hack.
 */
function matchTempo(fromBpm, toBpm) {
  const candidates = [
    { rate: fromBpm / toBpm, interpretation: 'straight' },
    { rate: fromBpm / (toBpm / 2), interpretation: 'double-time' },
    { rate: fromBpm / (toBpm * 2), interpretation: 'half-time' },
  ];

  let best = candidates[0];
  for (const c of candidates) {
    if (Math.abs(Math.log(c.rate)) < Math.abs(Math.log(best.rate))) best = c;
  }

  const stretch = Math.abs(best.rate - 1);
  return {
    playbackRate: Number(best.rate.toFixed(5)),
    interpretation: best.interpretation,
    stretchPercent: Number((stretch * 100).toFixed(2)),
    withinTolerance: stretch <= MAX_TEMPO_STRETCH,
  };
}

// ── planning ──────────────────────────────────────────────────────────────────

function fallbackPlan(from, to, reason) {
  return {
    ok: false,
    strategy: 'crossfade',
    reason,
    // Still usable: a plain equal-power crossfade over the last few seconds.
    overlapSeconds: 6,
    from: { id: String(from?._id ?? ''), title: from?.title ?? null },
    to: { id: String(to?._id ?? ''), title: to?.title ?? null, playbackRate: 1 },
  };
}

/**
 * Build the blend plan for `from` → `to`.
 *
 * Returns a beat-matched plan when both tracks are analysed and their tempos
 * are close enough; otherwise a plain crossfade with `reason` explaining why,
 * so the player always has something to schedule.
 */
function planTransition(from, to, { phraseBeats } = {}) {
  if (!hasAnalysis(from) || !hasAnalysis(to)) {
    const which = !hasAnalysis(from) ? 'current' : 'next';
    return fallbackPlan(from, to, `${which} track has not been analysed yet`);
  }

  const a = from.analysis;
  const b = to.analysis;
  const beats = phraseBeats || a.phraseBeats || DEFAULT_PHRASE_BEATS;

  const tempo = matchTempo(a.bpm, b.bpm);
  if (!tempo.withinTolerance) {
    return {
      ...fallbackPlan(from, to,
        `tempo gap too wide to beat-match (${a.bpm} vs ${b.bpm} BPM, ` +
        `needs ${tempo.stretchPercent}% stretch)`),
      tempo,
    };
  }

  // The overlap runs at the outgoing track's tempo, since that is the groove
  // already playing — the listener should not feel the floor shift.
  const overlapSeconds = (beats * 60) / a.bpm;

  // Start the blend on a bar line at or after the outro cue, but never so late
  // that the overlap would run past the end of the track.
  const latestStart = Math.max(0, (a.duration || 0) - overlapSeconds);
  let mixOutAt = downbeatAtOrAfter(a.downbeats, a.outroStart ?? latestStart);
  if (mixOutAt > latestStart) mixOutAt = downbeatAtOrBefore(a.downbeats, latestStart);

  // Bring the next track in on its first bar line after the intro, so its
  // downbeat can be laid directly on top of the outgoing one.
  const mixInAt = downbeatAtOrAfter(b.downbeats, b.introEnd ?? 0);

  const harmonic = harmonicRelation(a.camelot, b.camelot);

  // Gain offset to bring the incoming deck to the outgoing deck's loudness, so
  // the blend does not swell or dip in the middle.
  const gainOffsetDb =
    Number.isFinite(a.lufs) && Number.isFinite(b.lufs)
      ? Number((a.lufs - b.lufs).toFixed(2))
      : 0;

  return {
    ok: true,
    strategy: 'beat-match',
    phraseBeats: beats,
    overlapSeconds: Number(overlapSeconds.toFixed(3)),
    tempo,
    harmonic,
    gainOffsetDb,
    from: {
      id: String(from._id),
      title: from.title,
      bpm: a.bpm,
      camelot: a.camelot,
      // Start ramping the outgoing deck down here.
      mixOutAt: Number(mixOutAt.toFixed(3)),
      downbeatSource: a.downbeatSource,
    },
    to: {
      id: String(to._id),
      title: to.title,
      bpm: b.bpm,
      camelot: b.camelot,
      // Seek the incoming deck here, then start it exactly at mixOutAt.
      mixInAt: Number(mixInAt.toFixed(3)),
      playbackRate: tempo.playbackRate,
      downbeatSource: b.downbeatSource,
    },
  };
}

module.exports = {
  ANALYSIS_VERSION,
  MAX_TEMPO_STRETCH,
  planTransition,
  matchTempo,
  harmonicRelation,
  downbeatAtOrAfter,
  downbeatAtOrBefore,
};
