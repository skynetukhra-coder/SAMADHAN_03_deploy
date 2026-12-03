const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');

require('dotenv').config({ path: path.resolve(__dirname, '.env') });
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const { getPool } = require('./db');

const authRoutes = require('./routes/auth');
const tokenRoutes = require('./routes/tokens');
const feedbackRoutes = require('./routes/feedback');

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json({ inflate: false }));
app.use(express.urlencoded({ extended: true, inflate: false }));

// Initialize Database connection pool asynchronously
getPool().catch(err => {
  console.error('Failed to initialize database pool on startup:', err.message);
});

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/tokens', tokenRoutes);
app.use('/api/feedback', feedbackRoutes);

// Return 404 JSON for unmatched API endpoints instead of serving the SPA shell
app.use('/api', (req, res) => {
  res.status(404).json({ error: 'API endpoint not found' });
});

// Serve static assets in production (prefer fresh frontend/dist build, then local dist, then parent dist)
const distCandidates = [
  path.join(__dirname, '../frontend/dist'),
  path.join(__dirname, 'dist'),
  path.join(__dirname, '../dist')
];
const distPath = distCandidates.find(p => fs.existsSync(path.join(p, 'index.html'))) || distCandidates[0];

app.use(express.static(distPath));

// Wildcard route to serve index.html for React routing
app.get('*', (req, res) => {
  const indexPath = path.join(distPath, 'index.html');
  if (fs.existsSync(indexPath)) {
    return res.sendFile(indexPath);
  }
  res.status(404).json({ error: 'Endpoint not found or frontend not built' });
});

// Start Server
app.listen(PORT, () => {
  console.log(`Backend Server is listening on http://localhost:${PORT}`);
});
