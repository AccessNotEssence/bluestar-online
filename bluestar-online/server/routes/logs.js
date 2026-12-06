const express = require('express');
const router = express.Router();
const { logRepository } = require('../utils/logRepository');

// GET /api/logs - List all observation logs metadata in filename order
router.get('/', (req, res) => {
  const logs = logRepository.getAllLogsMeta();
  res.json({
    total: logs.length,
    logs
  });
});

// GET /api/logs/search?q=...&limit=... - Search logs by keyword
router.get('/search', (req, res) => {
  const q = String(req.query.q || '').trim();
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 10, 1), 40);
  const results = logRepository.searchLogs(q, limit);
  res.json({
    query: q,
    total: results.length,
    results
  });
});

// GET /api/logs/:id - Get full content of a single log entry
router.get('/:id', (req, res) => {
  const log = logRepository.getLogById(req.params.id);
  if (!log) {
    return res.status(404).json({ error: `Log entry '${req.params.id}' not found.` });
  }
  res.json(log);
});

module.exports = router;
