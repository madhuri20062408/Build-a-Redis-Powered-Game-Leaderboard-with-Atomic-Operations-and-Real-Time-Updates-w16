const express = require('express');
const { v4: uuidv4 } = require('uuid');
const redis = require('../redis');

const router = express.Router();

// POST /api/sessions: Create a new user session
router.post('/', async (req, res) => {
  const { userId, ipAddress, deviceType } = req.body;

  if (!userId) {
    return res.status(400).json({ error: 'userId is required' });
  }

  try {
    const sessionId = uuidv4();
    const userSessionsKey = `user_sessions:${userId}`;
    const createdAt = new Date().toISOString();
    const lastActive = createdAt;

    const sessionData = {
      userId,
      createdAt,
      lastActive,
      ipAddress: ipAddress || 'unknown',
      deviceType: deviceType || 'unknown'
    };

    // Use Lua script to invalidate old sessions, update the set, and create the new hash atomically
    // Requirement 4: reading set, deleting hashes, updating set (and now creating hash) in one EVAL call
    await redis.invalidateAndCreateSession(userSessionsKey, sessionId, JSON.stringify(sessionData));

    res.status(201).json({ sessionId });
  } catch (err) {
    console.error('Error creating session:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
