const jwt = require('jsonwebtoken');

const JWT_SECRET = process.env.JWT_SECRET || 'samadhan_secret_jwt_key_2026_xyz';

/**
 * Determine normalized portal role from user designation.
 * @param {string} designation
 * @returns {'ADMIN'|'USER'|'AAO'|'BO'}
 */
function getRoleFromDesignation(designation) {
  const norm = (designation || '').trim().toUpperCase();
  if (norm === 'ADMIN') return 'ADMIN';
  if (norm === 'USER') return 'USER';
  if (norm.includes('ASSTT') || norm.includes('ASST.') || norm.includes('ASSISTANT ACCOUNTS')) {
    return 'AAO';
  }
  return 'BO';
}

/**
 * Verify Bearer JWT token and attach user payload to req.user.
 */
function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

  if (!token) {
    return res.status(401).json({ error: 'Authentication required. Please log in.' });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = decoded;
    req.userRole = getRoleFromDesignation(decoded.designation);
    return next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired session. Please log in again.' });
  }
}

/**
 * Restrict access to specific portal roles.
 * @param  {...string} allowedRoles
 */
function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    const role = req.userRole || getRoleFromDesignation(req.user.designation);
    if (!allowedRoles.includes(role)) {
      return res.status(403).json({ error: 'Access denied for your role.' });
    }
    return next();
  };
}

module.exports = {
  JWT_SECRET,
  getRoleFromDesignation,
  requireAuth,
  requireRole
};
