const router = require('express').Router();
const jwt = require('jsonwebtoken');
const { body, validationResult } = require('express-validator');
const User = require('../../models/User');
const { auth } = require('./middleware');
const { JWT_SECRET, JWT_SESSION_TTL } = require('../../config');

function issueToken(userId) {
  return jwt.sign({ userId }, JWT_SECRET, { expiresIn: JWT_SESSION_TTL });
}

function userPublic(u) {
  return { id: u._id, _id: u._id, username: u.username, email: u.email, isGuest: !!u.isGuest };
}

router.post('/register',
  [
    body('username').trim().isLength({ min: 3 }),
    body('email').isEmail().normalizeEmail(),
    body('password').isLength({ min: 6 }),
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

    try {
      const { username, email, password } = req.body;
      const existing = await User.findOne({ $or: [{ email }, { username }] });
      if (existing) return res.status(400).json({ message: 'Username or email already in use.' });

      const user = await User.create({ username, email, password });
      res.status(201).json({ token: issueToken(user._id), user: userPublic(user) });
    } catch (err) {
      console.error('register error', err);
      res.status(500).json({ message: 'Server error' });
    }
  }
);

// normalizeEmail must match /register exactly. Without it, registering as
// "Aathan@Gmail.com" stored "aathan@gmail.com" while login queried the raw
// string, so the lookup missed and a correct password returned
// "Invalid credentials". (The schema's lowercase:true applies to writes, not
// to query values, so it does not cover this.)
router.post('/login',
  [body('email').isEmail().normalizeEmail(), body('password').exists()],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

    try {
      const { email, password } = req.body;
      const user = await User.findOne({ email });
      if (!user || !(await user.comparePassword(password))) {
        return res.status(400).json({ message: 'Invalid credentials.' });
      }
      res.json({ token: issueToken(user._id), user: userPublic(user) });
    } catch (err) {
      console.error('login error', err);
      res.status(500).json({ message: 'Server error' });
    }
  }
);

// Sign in as the shared read-only guest. Lets anyone with the URL browse and
// play the library without an account. Guests cannot upload, delete or edit —
// see requireFullAccount, which the mutating routes enforce.
router.post('/guest', async (req, res) => {
  try {
    let guest = await User.findOne({ isGuest: true });
    if (!guest) {
      guest = await User.create({
        username: 'guest',
        email: 'guest@lossly.local',
        // Random and never surfaced: the account is only reachable via this
        // route, so there is no password for anyone to guess or reuse.
        password: require('crypto').randomBytes(32).toString('hex'),
        isGuest: true,
      });
    }
    res.json({ token: issueToken(guest._id), user: userPublic(guest) });
  } catch (err) {
    console.error('guest login error', err);
    res.status(500).json({ message: 'Could not start guest session.' });
  }
});

router.get('/me', auth, async (req, res) => {
  try {
    const user = await User.findById(req.user._id).select('-password');
    res.json(user);
  } catch {
    res.status(500).json({ message: 'Server error' });
  }
});

module.exports = router;
