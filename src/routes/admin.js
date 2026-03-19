const express = require('express');
const redis = require('../redis');

const router = express.Router();

// GET /api/admin/sessions/user/:userId: View all active sessions for a user
router.get('/sessions/user/:userId', async (req, res) => {
  const { userId } = req.params;

  try {
    const userSessionsKey = `user_sessions:${userId}`;
    const sessionIds = await redis.smembers(userSessionsKey);

    if (sessionIds.length === 0) {
      return res.status(200).json([]);
    }

    const sessionPromises = sessionIds.map(async (sessionId) => {
      const sessionKey = `session:${sessionId}`;
      const sessionData = await redis.hgetall(sessionKey);
      
      if (Object.keys(sessionData).length === 0) {
        // Session expired but ID still in set (shouldn't happen with our logic but good to handle)
        return null;
      }
      
      return {
        sessionId,
        ...sessionData
      };
    });

    const sessions = (await Promise.all(sessionPromises)).filter(s => s !== null);
    res.status(200).json(sessions);
  } catch (err) {
    console.error('Error fetching admin sessions:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// DELETE /api/admin/sessions/:sessionId: Invalidate a specific session
router.delete('/sessions/:sessionId', async (req, res) => {
  const { sessionId } = req.params;

  try {
    const sessionKey = `session:${sessionId}`;
    const sessionData = await redis.hgetall(sessionKey);

    if (Object.keys(sessionData).length === 0) {
      return res.status(404).json({ error: 'Session not found' });
    }

    const userId = sessionData.userId;
    const userSessionsKey = `user_sessions:${userId}`;

    // Atomic delete and remove from set
    const pipeline = redis.pipeline();
    pipeline.del(sessionKey);
    pipeline.srem(userSessionsKey, sessionId);
    await pipeline.exec();

    res.status(204).send();
  } catch (err) {
    console.error('Error deleting session:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
