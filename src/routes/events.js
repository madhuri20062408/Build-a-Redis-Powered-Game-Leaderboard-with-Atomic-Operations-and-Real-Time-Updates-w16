const express = require('express');
const Redis = require('ioredis');
const dotenv = require('dotenv');

dotenv.config();

const router = express.Router();

// GET /api/events: SSE endpoint for real-time updates
router.get('/', (req, res) => {
  // Set SSE headers
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  // Create a dedicated Redis subscriber client
  const subscriber = new Redis(process.env.REDIS_URL || 'redis://localhost:6379');

  subscriber.subscribe('game-events', (err) => {
    if (err) {
      console.error('Failed to subscribe to game-events:', err);
      res.status(500).end();
      return;
    }
    console.log('SSE client subscribed to game-events');
  });

  subscriber.on('message', (channel, message) => {
    if (channel === 'game-events') {
      try {
        const { event, data } = JSON.parse(message);
        res.write(`event: ${event}\n`);
        res.write(`data: ${JSON.stringify(data)}\n\n`);
      } catch (err) {
        console.error('Error parsing Redis message:', err);
      }
    }
  });

  // Handle client disconnection
  req.on('close', () => {
    console.log('SSE client disconnected');
    subscriber.quit();
  });
});

module.exports = router;
