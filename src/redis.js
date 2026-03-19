const Redis = require('ioredis');
const dotenv = require('dotenv');

dotenv.config();

const redis = new Redis(process.env.REDIS_URL || 'redis://localhost:6379');

redis.on('error', (err) => {
  console.error('Redis connection error:', err);
});

redis.on('connect', () => {
  console.log('Connected to Redis');
});

// Define Lua scripts
redis.defineCommand('invalidateAndCreateSession', {
  numberOfKeys: 1,
  lua: `
    local user_sessions_key = KEYS[1]
    local new_session_id = ARGV[1]
    local session_data = cjson.decode(ARGV[2])
    
    -- Invalidate old sessions
    local old_sessions = redis.call('SMEMBERS', user_sessions_key)
    for _, sid in ipairs(old_sessions) do
        redis.call('DEL', 'session:' .. sid)
    end
    
    -- Update the session set
    redis.call('DEL', user_sessions_key)
    redis.call('SADD', user_sessions_key, new_session_id)
    
    -- Create the new session hash
    local session_key = 'session:' .. new_session_id
    for k, v in pairs(session_data) do
        redis.call('HSET', session_key, k, v)
    end
    redis.call('EXPIRE', session_key, 1800) -- 30 minutes TTL
    
    return 1
  `
});

redis.defineCommand('submitAnswer', {
  numberOfKeys: 3,
  lua: `
    local game_round_key = KEYS[1]
    local submissions_key = KEYS[2]
    local leaderboard_key = KEYS[3]
    
    local player_id = ARGV[1]
    local current_time = tonumber(ARGV[2])
    local points = tonumber(ARGV[3])
    
    local end_time = redis.call('HGET', game_round_key, 'endTime')
    if not end_time then
        return { "ERROR", "ROUND_NOT_FOUND" }
    end
    
    if current_time > tonumber(end_time) then
        return { "ERROR", "ROUND_EXPIRED" }
    end
    
    local has_submitted = redis.call('SISMEMBER', submissions_key, player_id)
    if has_submitted == 1 then
        return { "ERROR", "DUPLICATE_SUBMISSION" }
    end
    
    redis.call('SADD', submissions_key, player_id)
    local new_score = redis.call('ZINCRBY', leaderboard_key, points, player_id)
    
    return { "SUCCESS", tostring(new_score) }
  `
});

module.exports = redis;
