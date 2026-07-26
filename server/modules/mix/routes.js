const router = require('express').Router();
const Song = require('../../models/Song');
const { auth } = require('../auth/middleware');
const { planTransition, ANALYSIS_VERSION } = require('./service');

// GET /api/mix/status — how much of the library the analyzer has processed.
router.get('/status', async (req, res) => {
  try {
    const [total, analysed, failed, pending] = await Promise.all([
      Song.countDocuments({}),
      Song.countDocuments({ 'analysis.version': { $gte: ANALYSIS_VERSION } }),
      Song.countDocuments({ 'analysis.error': { $ne: null, $exists: true } }),
      Song.countDocuments({ 'analysis.version': { $exists: false } }),
    ]);

    const bySource = await Song.aggregate([
      { $match: { 'analysis.downbeatSource': { $exists: true } } },
      { $group: { _id: '$analysis.downbeatSource', count: { $sum: 1 } } },
    ]);

    res.json({
      total,
      analysed,
      pending,
      failed,
      complete: total > 0 && analysed === total,
      downbeatSources: Object.fromEntries(bySource.map((r) => [r._id, r.count])),
      analysisVersion: ANALYSIS_VERSION,
    });
  } catch {
    res.status(500).json({ message: 'Error reading analysis status.' });
  }
});

// GET /api/mix/:id/analysis — the full grid for one track.
router.get('/:id/analysis', async (req, res) => {
  try {
    const song = await Song.findById(req.params.id).select('title artist analysis');
    if (!song) return res.status(404).json({ message: 'Song not found.' });
    if (!song.analysis?.version) {
      return res.status(409).json({ message: 'Track has not been analysed yet.' });
    }
    res.json({ title: song.title, artist: song.artist, analysis: song.analysis });
  } catch {
    res.status(400).json({ message: 'Invalid song id.' });
  }
});

// GET /api/mix/transition?from=<id>&to=<id>
// The blend plan the player will schedule: where each deck's phrase boundary
// sits, the tempo nudge required, and how the two keys relate.
router.get('/transition', auth, async (req, res) => {
  try {
    const { from, to } = req.query;
    if (!from || !to) {
      return res.status(400).json({ message: 'from and to song ids are required.' });
    }

    const [current, next] = await Promise.all([
      Song.findById(from).select('title artist analysis'),
      Song.findById(to).select('title artist analysis'),
    ]);

    if (!current || !next) return res.status(404).json({ message: 'Song not found.' });

    const plan = planTransition(current, next, {
      phraseBeats: Number(req.query.beats) || undefined,
    });

    res.json(plan);
  } catch (err) {
    console.error('transition planning error', err);
    res.status(400).json({ message: 'Could not plan transition.' });
  }
});

module.exports = router;
