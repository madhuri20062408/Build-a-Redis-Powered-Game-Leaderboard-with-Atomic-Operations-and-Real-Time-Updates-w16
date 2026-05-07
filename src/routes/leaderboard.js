const express = require('express');
const redis = require('../redis');

const router = express.Router();

// POST /api/leaderboard/scores: Update a player's score
router.post('/scores', async (req, res) => {
  const { playerId, points } = req.body;

  if (!playerId || typeof points !== 'number') {
    return res.status(400).json({ error: 'playerId and points (number) are required' });
  }

  try {
    const leaderboardKey = 'leaderboard:global';
    const newScore = await redis.zincrby(leaderboardKey, points, playerId);

    // Publish event for SSE (Requirement 8 logic)
    await redis.publish('game-events', JSON.stringify({
      event: 'leaderboard_updated',
      data: { playerId, newScore: parseFloat(newScore) }
    }));

    res.status(200).json({ playerId, newScore: parseFloat(newScore) });
  } catch (err) {
    console.error('Error updating score:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/leaderboard/top/{count}: Get top players
router.get('/top/:count', async (req, res) => {
  const count = parseInt(req.params.count) || 10;

  try {
    const leaderboardKey = 'leaderboard:global';
    // Get members and scores in descending order
    const membersWithScores = await redis.zrevrange(leaderboardKey, 0, count - 1, 'WITHSCORES');
    
    const result = [];
    for (let i = 0; i < membersWithScores.length; i += 2) {
      result.push({
        rank: (i / 2) + 1,
        playerId: membersWithScores[i],
        score: parseFloat(membersWithScores[i+1])
      });
    }

    res.status(200).json(result);
  } catch (err) {
    console.error('Error fetching top scores:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/leaderboard/player/{playerId}: Get player's rank and context
router.get('/player/:playerId', async (req, res) => {
  const { playerId } = req.params;

  try {
    const leaderboardKey = 'leaderboard:global';
    
    // Get score and rank (0-indexed)
    const [score, rankIndex, totalCount] = await Promise.all([
      redis.zscore(leaderboardKey, playerId),
      redis.zrevrank(leaderboardKey, playerId),
      redis.zcard(leaderboardKey)
    ]);

    if (score === null || rankIndex === null) {
      return res.status(404).json({ error: 'Player not found' });
    }

    const rank = rankIndex + 1;
    const percentile = ((totalCount - rank) / totalCount * 100).toFixed(2);

    // Get nearby players
    // Above: ranks rank-2, rank-1 (indices rankIndex-2, rankIndex-1)
    const aboveMinIndex = Math.max(0, rankIndex - 2);
    const aboveMaxIndex = Math.max(-1, rankIndex - 1);
    
    // Below: ranks rank+1, rank+2 (indices rankIndex+1, rankIndex+2)
    const belowMinIndex = rankIndex + 1;
    const belowMaxIndex = Math.min(totalCount - 1, rankIndex + 2);

    const [abovePlayersRaw, belowPlayersRaw] = await Promise.all([
      aboveMaxIndex >= aboveMinIndex ? redis.zrevrange(leaderboardKey, aboveMinIndex, aboveMaxIndex, 'WITHSCORES') : Promise.resolve([]),
      belowMaxIndex >= belowMinIndex ? redis.zrevrange(leaderboardKey, belowMinIndex, belowMaxIndex, 'WITHSCORES') : Promise.resolve([])
    ]);

    const formatPlayers = (raw, startRank) => {
      const formatted = [];
      for (let i = 0; i < raw.length; i += 2) {
        formatted.push({
          rank: startRank + (i / 2),
          playerId: raw[i],
          score: parseFloat(raw[i+1])
        });
      }
      return formatted;
    };

    res.status(200).json({
      playerId,
      score: parseFloat(score),
      rank,
      percentile: parseFloat(percentile),
      nearbyPlayers: {
        above: formatPlayers(abovePlayersRaw, aboveMinIndex + 1),
        below: formatPlayers(belowPlayersRaw, belowMinIndex + 1)
      }
    });
  } catch (err) {
    console.error('Error fetching player rank:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
