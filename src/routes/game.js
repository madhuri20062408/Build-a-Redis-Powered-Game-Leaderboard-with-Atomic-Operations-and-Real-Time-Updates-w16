const express = require('express');
const redis = require('../redis');

const router = express.Router();

// POST /api/game/submit: Submit a quiz answer
router.post('/submit', async (req, res) => {
  const { gameId, roundId, playerId, answer } = req.body;

  if (!gameId || !roundId || !playerId || !answer) {
    return res.status(400).json({ error: 'gameId, roundId, playerId, and answer are required' });
  }

  try {
    const gameRoundKey = `game_round:${gameId}:${roundId}`;
    const submissionsKey = `submissions:${gameId}:${roundId}`;
    const leaderboardKey = 'leaderboard:global';
    
    // In a real app, we'd check if the answer is correct here or in Lua
    // For this task, we'll assume any answer gives 10 points if valid
    const points = 10;
    const currentTime = Date.now();

    // Call the atomic Lua script
    // Requirement 7: check active round, check duplicate, update score
    const [status, payload] = await redis.submitAnswer(
      gameRoundKey,
      submissionsKey,
      leaderboardKey,
      playerId,
      currentTime,
      points
    );

    if (status === 'ERROR') {
      if (payload === 'ROUND_EXPIRED') {
        return res.status(403).json({ status: 'ERROR', code: 'ROUND_EXPIRED' });
      }
      if (payload === 'DUPLICATE_SUBMISSION') {
        return res.status(400).json({ status: 'ERROR', code: 'DUPLICATE_SUBMISSION' });
      }
      if (payload === 'ROUND_NOT_FOUND') {
        return res.status(404).json({ status: 'ERROR', code: 'ROUND_NOT_FOUND' });
      }
      return res.status(500).json({ status: 'ERROR', message: payload });
    }

    // Publish event for SSE
    await redis.publish('game-events', JSON.stringify({
      event: 'game_submission',
      data: { gameId, roundId, playerId, newScore: parseFloat(payload) }
    }));

    res.status(200).json({ status: 'SUCCESS', newScore: parseFloat(payload) });
  } catch (err) {
    console.error('Error submitting answer:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
