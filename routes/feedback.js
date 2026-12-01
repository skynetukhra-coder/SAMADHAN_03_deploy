const express = require('express');
const router = express.Router();
const db = require('../db');
const { requireAuth, requireRole } = require('../middleware/auth');
const { resolveDepartmentGroup, COMPLETED_STATUSES } = require('../utils/department');

// 1. SUBMIT FEEDBACK (server-side mobile verification + FK safety)
router.post('/', async (req, res) => {
  const { token_number, mobile, rating_pension, rating_accounts, rating_gpf, comments } = req.body;

  if (!token_number) {
    return res.status(400).json({ error: 'Token number is required' });
  }

  if (!mobile || !/^\d{10}$/.test(String(mobile).trim())) {
    return res.status(400).json({ error: 'Verified 10-digit mobile number is required' });
  }

  try {
    const [detailRows] = await db.query('SELECT * FROM details WHERE TOKEN_NO = ?', [token_number]);
    if (detailRows.length === 0) {
      return res.status(404).json({ error: 'Token not found' });
    }

    const cleanMobile = String(mobile).trim();
    const mobileMatch = detailRows.some(r => (r.MOBILE || '').trim() === cleanMobile);
    if (!mobileMatch) {
      return res.status(403).json({ error: 'Mobile verification failed for this token.' });
    }

    const [existingFb] = await db.query('SELECT id FROM feedback WHERE token_number = ? LIMIT 1', [token_number]);
    if (existingFb.length > 0) {
      return res.status(409).json({ error: 'Feedback has already been submitted for this token.' });
    }

    const firstRow = detailRows[0];
    const fallbackCategory = firstRow.SERVICE_PENSION
      ? 'Pension'
      : (firstRow.SERVICE_ACCOUNTS ? 'Accounts' : 'GPF');

    await db.withTransaction(async (conn) => {
      // Ensure parent token exists in tokens table before inserting feedback
      await conn.query(
        `INSERT IGNORE INTO tokens (token_number, category, status, allocated_table, remarks, submitted_on)
         VALUES (?, ?, 'Resolved', ?, '', NOW())`,
        [
          token_number,
          fallbackCategory,
          firstRow.TABLE_PENSION || firstRow.TABLE_ACCOUNTS || firstRow.TABLE_GPF || null
        ]
      );

      await conn.query(
        `INSERT INTO feedback (token_number, rating_pension, rating_accounts, rating_gpf, comments, submitted_on)
         VALUES (?, ?, ?, ?, ?, NOW())`,
        [token_number, rating_pension || 0, rating_accounts || 0, rating_gpf || 0, comments || '']
      );

      await conn.query(
        `UPDATE details
         SET SERVICE_PENSION = CASE WHEN SERVICE_PENSION = 'Completed' THEN 'Resolved' ELSE SERVICE_PENSION END,
             SERVICE_ACCOUNTS = CASE WHEN SERVICE_ACCOUNTS = 'Completed' THEN 'Resolved' ELSE SERVICE_ACCOUNTS END,
             SERVICE_GPF = CASE WHEN SERVICE_GPF = 'Completed' THEN 'Resolved' ELSE SERVICE_GPF END,
             STATUS = CASE
               WHEN (SERVICE_PENSION IS NULL OR SERVICE_PENSION IN ('Completed', 'Resolved', 'Closed'))
                AND (SERVICE_ACCOUNTS IS NULL OR SERVICE_ACCOUNTS IN ('Completed', 'Resolved', 'Closed'))
                AND (SERVICE_GPF IS NULL OR SERVICE_GPF IN ('Completed', 'Resolved', 'Closed'))
               THEN 'Resolved'
               ELSE STATUS
             END
         WHERE TOKEN_NO = ?`,
        [token_number]
      );

      const [statusRows] = await conn.query('SELECT STATUS FROM details WHERE TOKEN_NO = ?', [token_number]);
      if (statusRows.length > 0 && statusRows.every(r => COMPLETED_STATUSES.includes(r.STATUS))) {
        await conn.query("UPDATE tokens SET status = 'Resolved' WHERE token_number = ?", [token_number]);
      }
    });

    res.status(201).json({ message: 'Feedback submitted successfully' });
  } catch (err) {
    console.error('Feedback submission error:', err);
    res.status(500).json({ error: 'Failed to submit feedback. Server error.' });
  }
});

// Helper subquery aggregating details per TOKEN_NO to prevent JOIN row multiplication
const AGGREGATED_DETAILS_SUBQUERY = `
  SELECT
    TOKEN_NO,
    MAX(SERVICE_PENSION) AS SERVICE_PENSION,
    MAX(SERVICE_ACCOUNTS) AS SERVICE_ACCOUNTS,
    MAX(SERVICE_GPF) AS SERVICE_GPF,
    GROUP_CONCAT(DISTINCT NULLIF(REMARKS_PENSION, '') SEPARATOR '; ') AS REMARKS_PENSION,
    GROUP_CONCAT(DISTINCT NULLIF(REMARKS_ACCOUNTS, '') SEPARATOR '; ') AS REMARKS_ACCOUNTS,
    GROUP_CONCAT(DISTINCT NULLIF(REMARKS_GPF, '') SEPARATOR '; ') AS REMARKS_GPF
  FROM details
  WHERE TOKEN_NO IS NOT NULL
  GROUP BY TOKEN_NO
`;

function buildFeedbackWhere(dept) {
  if (dept === 'PENSION') return 'WHERE d.SERVICE_PENSION IS NOT NULL';
  if (dept === 'ACCOUNTS') return 'WHERE d.SERVICE_ACCOUNTS IS NOT NULL';
  if (dept === 'GPF') return 'WHERE d.SERVICE_GPF IS NOT NULL';
  return '';
}

function buildFeedbackRemarksExpr(dept) {
  if (dept === 'PENSION') return "COALESCE(d.REMARKS_PENSION, '')";
  if (dept === 'ACCOUNTS') return "COALESCE(d.REMARKS_ACCOUNTS, '')";
  if (dept === 'GPF') return "COALESCE(d.REMARKS_GPF, '')";
  return "COALESCE(NULLIF(d.REMARKS_PENSION, ''), NULLIF(d.REMARKS_ACCOUNTS, ''), NULLIF(d.REMARKS_GPF, ''), '')";
}

// 2. GET DASHBOARD METRICS AND RECENT FEEDBACKS (BO / ADMIN)
router.get('/stats', requireAuth, requireRole('BO', 'ADMIN'), async (req, res) => {
  const effectiveGroup = req.query.group_name || req.user?.group_name;
  const dept = resolveDepartmentGroup(effectiveGroup);

  try {
    let totalQuery = `
      SELECT COUNT(DISTINCT TOKEN_NO) as count FROM details
      WHERE SERVICE_PENSION IS NOT NULL OR SERVICE_ACCOUNTS IS NOT NULL OR SERVICE_GPF IS NOT NULL
    `;
    let inProgressQuery = `
      SELECT (
        (SELECT COUNT(*) FROM details WHERE SERVICE_PENSION = 'In Progress') +
        (SELECT COUNT(*) FROM details WHERE SERVICE_ACCOUNTS = 'In Progress') +
        (SELECT COUNT(*) FROM details WHERE SERVICE_GPF = 'In Progress')
      ) as count
    `;
    let resolvedQuery = `
      SELECT (
        (SELECT COUNT(*) FROM details WHERE SERVICE_PENSION IN ('Resolved', 'Completed', 'Closed')) +
        (SELECT COUNT(*) FROM details WHERE SERVICE_ACCOUNTS IN ('Resolved', 'Completed', 'Closed')) +
        (SELECT COUNT(*) FROM details WHERE SERVICE_GPF IN ('Resolved', 'Completed', 'Closed'))
      ) as count
    `;

    if (dept === 'PENSION') {
      totalQuery = `SELECT COUNT(*) as count FROM details WHERE SERVICE_PENSION IS NOT NULL`;
      inProgressQuery = `SELECT COUNT(*) as count FROM details WHERE SERVICE_PENSION = 'In Progress'`;
      resolvedQuery = `SELECT COUNT(*) as count FROM details WHERE SERVICE_PENSION IN ('Resolved', 'Completed', 'Closed')`;
    } else if (dept === 'ACCOUNTS') {
      totalQuery = `SELECT COUNT(*) as count FROM details WHERE SERVICE_ACCOUNTS IS NOT NULL`;
      inProgressQuery = `SELECT COUNT(*) as count FROM details WHERE SERVICE_ACCOUNTS = 'In Progress'`;
      resolvedQuery = `SELECT COUNT(*) as count FROM details WHERE SERVICE_ACCOUNTS IN ('Resolved', 'Completed', 'Closed')`;
    } else if (dept === 'GPF') {
      totalQuery = `SELECT COUNT(*) as count FROM details WHERE SERVICE_GPF IS NOT NULL`;
      inProgressQuery = `SELECT COUNT(*) as count FROM details WHERE SERVICE_GPF = 'In Progress'`;
      resolvedQuery = `SELECT COUNT(*) as count FROM details WHERE SERVICE_GPF IN ('Resolved', 'Completed', 'Closed')`;
    }

    const feedbackFilter = buildFeedbackWhere(dept);
    const remarksExpr = buildFeedbackRemarksExpr(dept);

    const [totalTokensRow] = await db.query(totalQuery);
    const [inProgressRow] = await db.query(inProgressQuery);
    const [resolvedRow] = await db.query(resolvedQuery);
    const [totalFeedbackRow] = await db.query(
      `SELECT COUNT(*) as count
       FROM feedback f
       LEFT JOIN (${AGGREGATED_DETAILS_SUBQUERY}) d ON f.token_number = d.TOKEN_NO
       ${feedbackFilter}`
    );

    const [recentFeedbacks] = await db.query(
      `SELECT
         f.token_number,
         CASE
           WHEN d.SERVICE_PENSION IS NOT NULL THEN 'Pension'
           WHEN d.SERVICE_ACCOUNTS IS NOT NULL THEN 'Accounts'
           ELSE 'GPF'
         END as category,
         f.submitted_on,
         f.comments as feedback,
         ${remarksExpr} as remarks,
         'Completed' as status
       FROM feedback f
       LEFT JOIN (${AGGREGATED_DETAILS_SUBQUERY}) d ON f.token_number = d.TOKEN_NO
       ${feedbackFilter}
       ORDER BY f.submitted_on DESC
       LIMIT 10`
    );

    res.json({
      totalTokens: totalTokensRow[0]?.count || 0,
      inProgress: inProgressRow[0]?.count || 0,
      resolved: resolvedRow[0]?.count || 0,
      totalFeedback: totalFeedbackRow[0]?.count || 0,
      recentFeedback: recentFeedbacks
    });
  } catch (err) {
    console.error('Error fetching dashboard statistics:', err);
    res.status(500).json({
      totalTokens: 0,
      inProgress: 0,
      resolved: 0,
      totalFeedback: 0,
      recentFeedback: []
    });
  }
});

// 3. GET ALL DETAILED FEEDBACKS (BO / ADMIN)
router.get('/list', requireAuth, requireRole('BO', 'ADMIN'), async (req, res) => {
  const effectiveGroup = req.query.group_name || req.user?.group_name;
  const dept = resolveDepartmentGroup(effectiveGroup);

  try {
    const feedbackFilter = buildFeedbackWhere(dept);
    const remarksExpr = buildFeedbackRemarksExpr(dept);

    const [rows] = await db.query(
      `SELECT
         f.token_number,
         CASE
           WHEN d.SERVICE_PENSION IS NOT NULL THEN 'Pension'
           WHEN d.SERVICE_ACCOUNTS IS NOT NULL THEN 'Accounts'
           ELSE 'GPF'
         END as category,
         f.submitted_on,
         f.comments as feedback,
         ${remarksExpr} as remarks,
         'Completed' as status
       FROM feedback f
       LEFT JOIN (${AGGREGATED_DETAILS_SUBQUERY}) d ON f.token_number = d.TOKEN_NO
       ${feedbackFilter}
       ORDER BY f.submitted_on DESC`
    );
    res.json(rows);
  } catch (err) {
    console.error('Error fetching feedbacks list:', err);
    res.status(500).json({ error: 'Database error' });
  }
});

module.exports = router;
