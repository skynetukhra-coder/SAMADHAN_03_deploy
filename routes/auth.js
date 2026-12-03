const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../db');
const { JWT_SECRET } = require('../middleware/auth');
const { computeOverallStatus } = require('../utils/department');

// Helper: auto-save pensioner case if not already in pension_cases
async function ensurePensionCaseExists(conn, {
  pnsnr_name, psa_ddo_code, psa_ddo, deptt, pnsnr_designation,
  email, secn, chg, app_no, file_id, return_date, pnsn_class, case_status
}) {
  if (!pnsnr_name || !pnsnr_name.trim()) return;
  const cleanName = pnsnr_name.trim();
  const cleanCode = (psa_ddo_code || '').trim();
  const cleanPsa = (psa_ddo || '').trim();

  let matchSql = 'SELECT id FROM pension_cases WHERE UPPER(TRIM(pnsnr_name)) = UPPER(?) AND ';
  const matchParams = [cleanName];
  if (cleanCode && cleanPsa) {
    matchSql += '(psa_code = ? OR psa_name = ?)';
    matchParams.push(cleanCode, cleanPsa);
  } else if (cleanCode) {
    matchSql += 'psa_code = ?';
    matchParams.push(cleanCode);
  } else {
    matchSql += 'psa_name = ?';
    matchParams.push(cleanPsa);
  }

  const [existing] = await conn.query(matchSql, matchParams);
  if (existing.length === 0) {
    await conn.query(
      `INSERT INTO pension_cases (
        psa_code, psa_name, deptt, pnsnr_name, designation, email, secn, chg, app_no, file_id, return_date, pnsn_class, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        cleanCode, cleanPsa, deptt || null, cleanName, pnsnr_designation || null,
        email || null, secn || null, chg || null, app_no || null, file_id || null, return_date || null,
        pnsn_class || null, case_status || 'RETURN'
      ]
    );
  }
}

// Helper: persist new DDO/Code/Address or updated Address into ddo_master
async function ensureDdoMasterSaved(conn, { psa_ddo, psa_ddo_code, address }) {
  const cleanName = (psa_ddo || '').trim();
  const cleanCode = (psa_ddo_code || '').trim().toUpperCase();
  const cleanAddress = (address || '').trim();
  if (!cleanName && !cleanCode) return;

  if (cleanCode) {
    await conn.query(
      `INSERT INTO ddo_master (PSA_CODE, PSA_NAME, ADDRESS)
       VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE
         PSA_NAME = COALESCE(NULLIF(VALUES(PSA_NAME), ''), PSA_NAME),
         ADDRESS = COALESCE(NULLIF(VALUES(ADDRESS), ''), ADDRESS)`,
      [cleanCode, cleanName || cleanCode, cleanAddress || null]
    );
    return;
  }

  if (cleanAddress) {
    await conn.query(
      `UPDATE ddo_master
       SET ADDRESS = ?
       WHERE UPPER(TRIM(PSA_NAME)) = UPPER(?)`,
      [cleanAddress, cleanName]
    );
  }
}

// 1. REGISTER
router.post('/register', async (req, res) => {
  const {
    psa_ddo, psa_ddo_code, address, rep_name, mobile, email, services, token_mode, selected_token,
    pnsnr_name, pnsnr_designation, deptt, secn, chg, app_no, file_id, return_date, pnsn_class, case_status
  } = req.body;

  if (!psa_ddo || !rep_name || !mobile || !email) {
    return res.status(400).json({ error: 'Please provide all required fields' });
  }

  if (!/^\d{10}$/.test(String(mobile).trim())) {
    return res.status(400).json({ error: 'Mobile Number must be strictly 10 digits.' });
  }

  const servicesArr = Array.isArray(services) ? services.map(s => String(s).toUpperCase()) : [];
  if (servicesArr.length === 0) {
    return res.status(400).json({ error: 'Please select at least one required service.' });
  }

  const wantsPension = servicesArr.includes('PENSION');
  const wantsAccounts = servicesArr.includes('ACCOUNTS');
  const wantsGpf = servicesArr.includes('GPF');
  const wantsWorkshop = servicesArr.includes('WORKSHOP');
  const primaryService = servicesArr.find(s => s !== 'WORKSHOP') || servicesArr[0];
  const formatCategory = (s) => (s === 'GPF' ? 'GPF' : s.charAt(0) + s.slice(1).toLowerCase());

  try {
    if (token_mode === 'existing' && selected_token && selected_token !== 'NEW') {
      let normalizedTokenNo = String(selected_token).trim().toUpperCase();
      if (/^\d+$/.test(normalizedTokenNo)) {
        normalizedTokenNo = 'TKN' + normalizedTokenNo.padStart(3, '0');
      }

      const result = await db.withTransaction(async (conn) => {
        const [tokenRows] = await conn.query(
          `SELECT TABLE_PENSION, TABLE_ACCOUNTS, TABLE_GPF,
                  SERVICE_PENSION, SERVICE_ACCOUNTS, SERVICE_GPF,
                  BO_PENSION, BO_ACCOUNTS, BO_GPF,
                  ALLOCATED_AT_PENSION, ALLOCATED_AT_ACCOUNTS, ALLOCATED_AT_GPF
           FROM details
           WHERE TOKEN_NO = ?
           ORDER BY id DESC`,
          [normalizedTokenNo]
        );

        if (tokenRows.length === 0) {
          return { notFound: true };
        }

        // Find active (non-resolved) table assignments per department on this token
        const activeTableFor = (tableCol, svcCol, boCol, allocCol) => {
          const match = tokenRows.find(
            r => r[tableCol] && r[svcCol] && !['Resolved', 'Completed', 'Closed'].includes(r[svcCol])
          );
          return match
            ? { table: match[tableCol], bo: match[boCol], allocatedAt: match[allocCol] }
            : { table: null, bo: null, allocatedAt: null };
        };

        const penAlloc = wantsPension
          ? activeTableFor('TABLE_PENSION', 'SERVICE_PENSION', 'BO_PENSION', 'ALLOCATED_AT_PENSION')
          : { table: null, bo: null, allocatedAt: null };
        const accAlloc = wantsAccounts
          ? activeTableFor('TABLE_ACCOUNTS', 'SERVICE_ACCOUNTS', 'BO_ACCOUNTS', 'ALLOCATED_AT_ACCOUNTS')
          : { table: null, bo: null, allocatedAt: null };
        const gpfAlloc = wantsGpf
          ? activeTableFor('TABLE_GPF', 'SERVICE_GPF', 'BO_GPF', 'ALLOCATED_AT_GPF')
          : { table: null, bo: null, allocatedAt: null };

        const svcPension = wantsPension ? (penAlloc.table ? 'In Progress' : 'Pending') : null;
        const svcAccounts = wantsAccounts ? (accAlloc.table ? 'In Progress' : 'Pending') : null;
        const svcGpf = wantsGpf ? (gpfAlloc.table ? 'In Progress' : 'Pending') : null;
        const svcWorkshop = wantsWorkshop ? 'Completed' : null;
        const overallStatus = computeOverallStatus(svcPension, svcAccounts, svcGpf, svcWorkshop);

        await conn.query(
          `INSERT INTO details (
            TOKEN_NO, PSA_NAME, PSA_CODE, ADDRESS, REPRESENTATIVE_NAME, MOBILE, EMAIL,
            SERVICE_PENSION, SERVICE_ACCOUNTS, SERVICE_GPF, SERVICE_WORKSHOP,
            TABLE_PENSION, TABLE_ACCOUNTS, TABLE_GPF,
            BO_PENSION, BO_ACCOUNTS, BO_GPF,
            ALLOCATED_AT_PENSION, ALLOCATED_AT_ACCOUNTS, ALLOCATED_AT_GPF,
            STATUS,
            PNSNR_NAME, PNSNR_DESIGNATION, DEPTT, SECN, CHG, APP_NO, FILE_ID, RETURN_DATE, PNSN_CLASS, CASE_STATUS
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            normalizedTokenNo, psa_ddo, psa_ddo_code || null, address || null, rep_name, String(mobile).trim(), email,
            svcPension, svcAccounts, svcGpf, svcWorkshop,
            penAlloc.table, accAlloc.table, gpfAlloc.table,
            penAlloc.bo, accAlloc.bo, gpfAlloc.bo,
            penAlloc.allocatedAt, accAlloc.allocatedAt, gpfAlloc.allocatedAt,
            overallStatus,
            pnsnr_name || null, pnsnr_designation || null, deptt || null, secn || null, chg || null,
            app_no || null, file_id || null, return_date || null, pnsn_class || null, case_status || 'RETURN'
          ]
        );

        const category = formatCategory(primaryService);
        await conn.query(
          `INSERT IGNORE INTO tokens (token_number, category, status, allocated_table, remarks, submitted_on)
           VALUES (?, ?, ?, ?, ?, NOW())`,
          [normalizedTokenNo, category, overallStatus, penAlloc.table || accAlloc.table || gpfAlloc.table || null, '']
        );

        try {
          await ensureDdoMasterSaved(conn, { psa_ddo, psa_ddo_code, address });
        } catch (ddoErr) {
          console.error('Error syncing ddo_master on existing token:', ddoErr);
        }

        try {
          await ensurePensionCaseExists(conn, {
            pnsnr_name, psa_ddo_code, psa_ddo, deptt, pnsnr_designation,
            email, secn, chg, app_no, file_id, return_date, pnsn_class, case_status
          });
        } catch (pcErr) {
          console.error('Error auto-inserting new pensioner into pension_cases:', pcErr);
        }

        return { tokenNo: normalizedTokenNo };
      });

      if (result.notFound) {
        return res.status(404).json({ error: 'Selected token number was not found for clubbing.' });
      }

      return res.status(201).json({
        message: 'New entry added under token ' + result.tokenNo,
        token_number: result.tokenNo
      });
    }

    // Generate sequential unique token inside a locked transaction
    const tokenNo = await db.withTransaction(async (conn) => {
      const [maxRows] = await conn.query(
        `SELECT MAX(num) AS maxNum FROM (
           SELECT CAST(SUBSTRING(TOKEN_NO, 4) AS UNSIGNED) AS num FROM details WHERE TOKEN_NO LIKE 'TKN%'
           UNION ALL
           SELECT CAST(SUBSTRING(token_number, 4) AS UNSIGNED) AS num FROM tokens WHERE token_number LIKE 'TKN%'
         ) AS all_tokens FOR UPDATE`
      );

      const lastNum = maxRows[0]?.maxNum || 0;
      const newToken = 'TKN' + String(lastNum + 1).padStart(3, '0');

      const svcPension = wantsPension ? 'Pending' : null;
      const svcAccounts = wantsAccounts ? 'Pending' : null;
      const svcGpf = wantsGpf ? 'Pending' : null;
      const svcWorkshop = wantsWorkshop ? 'Completed' : null;
      const overallStatus = computeOverallStatus(svcPension, svcAccounts, svcGpf, svcWorkshop);

      await conn.query(
        `INSERT INTO details (
          TOKEN_NO, PSA_NAME, PSA_CODE, ADDRESS, REPRESENTATIVE_NAME, MOBILE, EMAIL,
          SERVICE_PENSION, SERVICE_ACCOUNTS, SERVICE_GPF, SERVICE_WORKSHOP, STATUS,
          PNSNR_NAME, PNSNR_DESIGNATION, DEPTT, SECN, CHG, APP_NO, FILE_ID, RETURN_DATE, PNSN_CLASS, CASE_STATUS
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          newToken, psa_ddo, psa_ddo_code || null, address || null, rep_name, String(mobile).trim(), email,
          svcPension, svcAccounts, svcGpf, svcWorkshop, overallStatus,
          pnsnr_name || null, pnsnr_designation || null, deptt || null, secn || null, chg || null,
          app_no || null, file_id || null, return_date || null, pnsn_class || null, case_status || 'RETURN'
        ]
      );

      const category = formatCategory(primaryService);
      await conn.query(
        `INSERT INTO tokens (token_number, category, status, submitted_on) VALUES (?, ?, ?, NOW())`,
        [newToken, category, overallStatus]
      );

      try {
        await ensureDdoMasterSaved(conn, { psa_ddo, psa_ddo_code, address });
      } catch (ddoErr) {
        console.error('Error syncing ddo_master on new token:', ddoErr);
      }

      try {
        await ensurePensionCaseExists(conn, {
          pnsnr_name, psa_ddo_code, psa_ddo, deptt, pnsnr_designation,
          email, secn, chg, app_no, file_id, return_date, pnsn_class, case_status
        });
      } catch (pcErr) {
        console.error('Error auto-inserting new pensioner into pension_cases:', pcErr);
      }

      return newToken;
    });

    return res.status(201).json({
      message: 'User registered successfully',
      token_number: tokenNo
    });
  } catch (err) {
    console.error('Registration error:', err);
    return res.status(500).json({ error: 'Failed to register user. Database error.' });
  }
});

// 2. LOGIN
router.post('/login', async (req, res) => {
  const { identifier, password } = req.body;

  if (!identifier || !password) {
    return res.status(400).json({ error: 'Please enter credentials and password' });
  }

  try {
    const cleanId = String(identifier).trim();
    const cleanPw = String(password).trim();

    const [users] = await db.query(
      'SELECT * FROM users WHERE email = ? OR username = ?',
      [cleanId, cleanId]
    );

    if (users.length === 0) {
      return res.status(401).json({ error: 'Invalid username/email or password' });
    }

    const user = users[0];
    const storedPw = (user.password || '').trim();
    let isMatch = false;

    if (storedPw.startsWith('$2a$') || storedPw.startsWith('$2b$') || storedPw.startsWith('$2y$')) {
      isMatch = await bcrypt.compare(cleanPw, storedPw);
    } else {
      isMatch = (cleanPw === storedPw);
      if (isMatch) {
        // Transparently upgrade legacy plaintext password to bcrypt hash
        try {
          const hashed = await bcrypt.hash(cleanPw, 10);
          await db.query('UPDATE users SET password = ? WHERE user_id = ?', [hashed, user.user_id]);
        } catch (hashErr) {
          console.error('Warning: Failed to upgrade password hash:', hashErr.message);
        }
      }
    }

    if (!isMatch) {
      return res.status(401).json({ error: 'Invalid username/email or password' });
    }

    const token = jwt.sign(
      {
        id: user.user_id,
        username: user.username,
        name: user.full_name,
        email: user.email,
        designation: user.designation,
        group_name: user.group_name
      },
      JWT_SECRET,
      { expiresIn: '24h' }
    );

    delete user.password;

    return res.json({
      message: 'Login successful',
      token,
      user
    });
  } catch (err) {
    console.error('Login error:', err);
    return res.status(500).json({ error: 'Server error during login' });
  }
});

// 3. GET DDO/PSA LIST (merged with latest saved addresses/custom DDOs from details)
router.get('/ddos', async (req, res) => {
  try {
    const [masterRows] = await db.query(
      'SELECT PSA_NAME, PSA_CODE, ADDRESS FROM ddo_master ORDER BY PSA_NAME ASC'
    );
    const [detailRows] = await db.query(
      `SELECT PSA_NAME, PSA_CODE, ADDRESS
       FROM details
       WHERE (PSA_NAME IS NOT NULL AND TRIM(PSA_NAME) != '')
          OR (PSA_CODE IS NOT NULL AND TRIM(PSA_CODE) != '')
       ORDER BY id DESC`
    );

    const ddoMap = new Map();
    const makeKey = (name, code) => {
      const c = (code || '').trim().toUpperCase();
      if (c) return `CODE:${c}`;
      return `NAME:${(name || '').trim().toUpperCase()}`;
    };

    for (const r of masterRows) {
      const key = makeKey(r.PSA_NAME, r.PSA_CODE);
      ddoMap.set(key, {
        PSA_NAME: (r.PSA_NAME || '').trim(),
        PSA_CODE: (r.PSA_CODE || '').trim(),
        ADDRESS: (r.ADDRESS || '').trim()
      });
    }

    // detailRows are ordered newest-first; prefer newest non-empty saved address and include custom DDOs added via registration
    const seenDetailAddress = new Set();
    for (const r of detailRows) {
      const name = (r.PSA_NAME || '').trim();
      const code = (r.PSA_CODE || '').trim().toUpperCase();
      const addr = (r.ADDRESS || '').trim();
      if (!name && !code) continue;

      let key = makeKey(name, code);
      if (!ddoMap.has(key) && name) {
        const nameKey = `NAME:${name.toUpperCase()}`;
        if (ddoMap.has(nameKey)) key = nameKey;
      }

      if (ddoMap.has(key)) {
        const existing = ddoMap.get(key);
        if (!seenDetailAddress.has(key) && addr) {
          existing.ADDRESS = addr;
          seenDetailAddress.add(key);
        }
        if (!existing.PSA_CODE && code) existing.PSA_CODE = code;
      } else {
        ddoMap.set(key, {
          PSA_NAME: name || code,
          PSA_CODE: code,
          ADDRESS: addr
        });
        if (addr) seenDetailAddress.add(key);
      }
    }

    const merged = Array.from(ddoMap.values()).sort((a, b) =>
      (a.PSA_NAME || '').localeCompare(b.PSA_NAME || '')
    );
    return res.json(merged);
  } catch (err) {
    console.error('Error fetching DDOS list:', err);
    return res.status(500).json({ error: 'Database error' });
  }
});

module.exports = router;
