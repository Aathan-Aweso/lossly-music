const router = require('express').Router();
const path = require('path');
const fs = require('fs');
const multer = require('multer');

const Song = require('../../models/Song');
const User = require('../../models/User');
const { auth, requireFullAccount } = require('../auth/middleware');
const {
  ensureDirs,
  songsDir,
  coversDir,
  coverFilePath,
  buildSongDoc,
  removeSongFiles,
} = require('./service');
const {
  MAX_FILE_SIZE,
  ALLOWED_AUDIO_MIME,
  PLAY_COUNT_THRESHOLD_SECONDS,
} = require('../../config');

// ── Upload handling ───────────────────────────────────────────────────────────

const ALLOWED_EXTS = new Set(['.flac', '.wav', '.mp3', '.m4a']);

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    try {
      ensureDirs();
      cb(null, songsDir());
    } catch (err) {
      cb(err);
    }
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: MAX_FILE_SIZE },
  fileFilter: (req, file, cb) => {
    // Browsers are inconsistent about audio MIME types (FLAC especially), so we
    // accept a known-good extension as well as the declared type.
    const ext = path.extname(file.originalname).toLowerCase();
    if (ALLOWED_AUDIO_MIME.includes(file.mimetype) || ALLOWED_EXTS.has(ext)) {
      return cb(null, true);
    }
    cb(new Error('Invalid file type. Only FLAC, WAV, M4A and MP3 files are allowed.'));
  },
});

// POST /api/songs/upload — add a track to the library.
router.post('/upload', auth, requireFullAccount, (req, res) => {
  upload.single('audioFile')(req, res, async (err) => {
    if (err) {
      const status = err.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
      return res.status(status).json({ message: err.message });
    }
    if (!req.file) return res.status(400).json({ message: 'No audio file provided.' });

    try {
      const doc = await buildSongDoc(req.file, req.body, req.user._id);
      const song = await Song.create(doc);
      res.status(201).json(song);
    } catch (error) {
      // Don't leave an orphaned file behind if the database write fails.
      fs.promises.unlink(path.join(songsDir(), req.file.filename)).catch(() => {});
      console.error('Error uploading song:', error);
      res.status(500).json({ message: 'Error uploading song.' });
    }
  });
});

// ── Reads ─────────────────────────────────────────────────────────────────────

// GET /api/songs — full library, newest first.
router.get('/', async (req, res) => {
  try {
    // Beat grids run to hundreds of floats per track; the list view only
    // needs the summary fields, so they are projected out here and fetched
    // per-track from /api/mix/:id/analysis when actually needed.
    const songs = await Song.find()
      .select('-analysis.beatGrid -analysis.downbeats')
      .sort({ createdAt: -1 })
      .populate('addedBy', 'username');
    res.json(songs);
  } catch {
    res.status(500).json({ message: 'Error fetching songs.' });
  }
});

// GET /api/songs/liked — the caller's favourites.
// Declared before /:id so "liked" is not read as an id.
router.get('/liked', auth, async (req, res) => {
  try {
    const user = await User.findById(req.user._id).populate({
      path: 'favorites',
      populate: { path: 'addedBy', select: 'username' },
    });
    res.json(user?.favorites || []);
  } catch {
    res.status(500).json({ message: 'Error fetching liked songs.' });
  }
});

// GET /api/songs/search?q= — text search across title/artist/album/genre.
router.get('/search', async (req, res) => {
  try {
    const q = String(req.query.q || '').trim();
    if (!q) return res.json([]);

    // Escape the query before it becomes a regex so user input can't alter the
    // pattern (or cost us a pathological match).
    const safe = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const rx = new RegExp(safe, 'i');

    const songs = await Song.find({
      $or: [{ title: rx }, { artist: rx }, { album: rx }, { genre: rx }],
    })
      .select('-analysis.beatGrid -analysis.downbeats')
      .limit(50)
      .populate('addedBy', 'username');

    res.json(songs);
  } catch {
    res.status(500).json({ message: 'Error searching songs.' });
  }
});

// GET /api/songs/cover/:filename — artwork, falling back to the default image.
router.get('/cover/:filename', (req, res) => {
  const fallback = path.join(coversDir(), 'default-cover.png');
  const resolved = coverFilePath(req.params.filename);

  if (resolved && fs.existsSync(resolved)) {
    res.setHeader('Cache-Control', 'public, max-age=86400');
    return res.sendFile(resolved);
  }
  if (fs.existsSync(fallback)) return res.sendFile(fallback);
  res.status(404).json({ message: 'Cover art not found.' });
});

// GET /api/songs/:id — single track.
router.get('/:id', async (req, res) => {
  try {
    const song = await Song.findById(req.params.id).populate('addedBy', 'username');
    if (!song) return res.status(404).json({ message: 'Song not found.' });
    res.json(song);
  } catch {
    res.status(400).json({ message: 'Invalid song id.' });
  }
});

// ── Mutations ─────────────────────────────────────────────────────────────────

// POST /api/songs/:id/played — the client calls this once a track has been
// listened to for PLAY_COUNT_THRESHOLD_SECONDS, so the count means "played",
// not "opened".
router.post('/:id/played', auth, async (req, res) => {
  try {
    const song = await Song.findByIdAndUpdate(
      req.params.id,
      { $inc: { playCount: 1 } },
      { new: true }
    );
    if (!song) return res.status(404).json({ message: 'Song not found.' });
    res.json({ playCount: song.playCount, threshold: PLAY_COUNT_THRESHOLD_SECONDS });
  } catch {
    res.status(400).json({ message: 'Invalid song id.' });
  }
});

// POST /api/songs/:id/like — toggle the track in the caller's favourites.
router.post('/:id/like', auth, requireFullAccount, async (req, res) => {
  try {
    const song = await Song.findById(req.params.id);
    if (!song) return res.status(404).json({ message: 'Song not found.' });

    const user = await User.findById(req.user._id);
    const liked = user.favorites.some((id) => String(id) === String(song._id));

    if (liked) {
      user.favorites.pull(song._id);
    } else {
      user.favorites.push(song._id);
    }
    await user.save();

    res.json({ liked: !liked });
  } catch {
    res.status(400).json({ message: 'Invalid song id.' });
  }
});

// DELETE /api/songs/:id — only the uploader may remove a track.
router.delete('/:id', auth, requireFullAccount, async (req, res) => {
  try {
    const song = await Song.findById(req.params.id);
    if (!song) return res.status(404).json({ message: 'Song not found.' });

    if (String(song.addedBy) !== String(req.user._id)) {
      return res.status(403).json({ message: 'Not authorized.' });
    }

    removeSongFiles(song);
    await song.deleteOne();

    // Drop it from every user's favourites so the library has no dangling refs.
    await User.updateMany({ favorites: song._id }, { $pull: { favorites: song._id } });

    res.json({ message: 'Song deleted successfully.' });
  } catch (error) {
    console.error('Error deleting song:', error);
    res.status(400).json({ message: 'Error deleting song.' });
  }
});

module.exports = router;
