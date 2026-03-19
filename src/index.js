const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');
const redis = require('./redis');

dotenv.config();

const app = express();
const port = process.env.API_PORT || 3000;

app.use(cors());
app.use(express.json());

// Health endpoint
app.get('/health', async (req, res) => {
  try {
    const ping = await redis.ping();
    if (ping === 'PONG') {
      res.status(200).json({ status: 'OK', redis: 'Connected' });
    } else {
      res.status(500).json({ status: 'ERROR', redis: 'Disconnected' });
    }
  } catch (err) {
    res.status(500).json({ status: 'ERROR', message: err.message });
  }
});

// Import and use routes
const sessionsRouter = require('./routes/sessions');
const leaderboardRouter = require('./routes/leaderboard');
const gameRouter = require('./routes/game');
const adminRouter = require('./routes/admin');
const eventsRouter = require('./routes/events');

app.use('/api/sessions', sessionsRouter);
app.use('/api/leaderboard', leaderboardRouter);
app.use('/api/game', gameRouter);
app.use('/api/admin', adminRouter);
app.use('/api/events', eventsRouter);

app.listen(port, () => {
  console.log(`API Server listening on port ${port}`);
});
