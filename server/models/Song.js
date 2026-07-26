const mongoose = require('mongoose');

const songSchema = new mongoose.Schema({
  title: {
    type: String,
    required: true,
    trim: true
  },
  artist: {
    type: String,
    required: true,
    trim: true
  },
  album: {
    type: String,
    trim: true
  },
  duration: {
    type: Number,
    required: true
  },
  audioFile: {
    type: String,
    required: true
  },
  coverArt: {
    type: String,
    default: 'default-cover.png'
  },
  genre: {
    type: String,
    trim: true
  },
  releaseDate: {
    type: Date
  },
  bitrate: {
    type: Number,
    required: true,
    default: 1411 // CD quality (kbps)
  },
  format: {
    type: String,
    required: true,
    default: 'FLAC'
  },
  hasDolbyAtmos: {
    type: Boolean,
    default: false
  },
  playCount: {
    type: Number,
    default: 0
  },
  // Written by the Python analyzer sidecar, read by the player to beat-match
  // transitions. Absent until the track has been analysed.
  analysis: {
    version: Number,          // bumped when field meanings change; triggers re-analysis
    bpm: Number,
    duration: Number,
    beatGrid: [Number],       // beat onsets, seconds
    downbeats: [Number],      // bar starts, seconds — what phrases align to
    downbeatSource: String,   // 'madmom' (tracked) | 'inferred' (weaker)
    phraseBeats: Number,      // beats per phrase used when picking cues
    key: String,              // e.g. 'Am'
    scale: String,            // 'major' | 'minor'
    camelot: String,          // e.g. '8A' — adjacent codes mix harmonically
    keyConfidence: Number,
    lufs: Number,             // integrated loudness, for gain-matching decks
    introEnd: Number,         // earliest sensible mix-in point, seconds
    outroStart: Number,       // latest sensible mix-out point, seconds
    analyzedAt: Date,
    attempts: Number,
    claimedAt: Date,          // set while a worker holds the track
    error: String,
  },
  addedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  createdAt: {
    type: Date,
    default: Date.now
  }
});

// Index for search functionality
songSchema.index({ title: 'text', artist: 'text', album: 'text', genre: 'text' });

module.exports = mongoose.model('Song', songSchema); 