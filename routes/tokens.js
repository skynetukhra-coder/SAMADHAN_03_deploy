const express = require('express');
const router = express.Router();
const db = require('../db');
const { requireAuth, requireRole } = require('../middleware/auth');
const {
  resolveDepartmentGroup,
  COMPLETED_STATUSES,
  computeOverallStatus
} = require('../utils/department');

// 1. GET ALL FEEDBACK-ELIGIBLE TOKENS (distinct per token_number)
router.get('/', async (req, res) => {
  try {
    const [rows] = await db.query(
      `SELECT TOKEN_NO AS token_number, MAX(PSA_NAME) AS psa_name
       FROM details
       WHERE REPRESENTATIVE_NAME IS NOT NULL
         AND (
           SERVICE_PENSION IN ('Completed', 'Resolved')
           OR SERVICE_ACCOUNTS IN ('Completed', 'Resolved')
           OR SERVICE_GPF IN ('Completed', 'Resolved')
         )
         AND TOKEN_NO NOT IN (SELECT DISTINCT token_number FROM feedback)
       GROUP BY TOKEN_NO
       ORDER BY CAST(SUBSTRING(TOKEN_NO, 4) AS UNSIGNED) ASC, TOKEN_NO ASC`
    );
    res.json(rows);
  } catch (err) {
    console.error('Error fetching tokens:', err);
    res.status(500).json({ error: 'Database error' });
  }
});

// 1.5 GET PREVIOUS TOKENS AND REPRESENTATIVES BY PSA NAME OR PSA CODE
router.get('/by-psa', async (req, res) => {
  const { psa_name, psa_code } = req.query;
  if (!psa_name && !psa_code) {
    return res.status(400).json({ error: 'PSA Name or PSA Code is required' });
  }
  try {
    let whereClause = '';
    let params = [];
    if (psa_code && psa_name) {
      whereClause = '(PSA_CODE = ? OR PSA_NAME = ?)';
      params = [psa_code.trim(), psa_name.trim()];
    } else if (psa_code) {
      whereClause = 'PSA_CODE = ?';
      params = [psa_code.trim()];
    } else {
      whereClause = 'PSA_NAME = ?';
      params = [psa_name.trim()];
    }

    const [rows] = await db.query(
      `SELECT 
         id AS entry_id,
         TOKEN_NO AS token_number, 
         PSA_NAME AS psa_name,
         PSA_CODE AS psa_code,
         ADDRESS AS address,
         REPRESENTATIVE_NAME AS rep_name, 
         MOBILE AS mobile, 
         EMAIL AS email, 
         SERVICE_PENSION AS service_pension, 
         SERVICE_ACCOUNTS AS service_accounts, 
         SERVICE_GPF AS service_gpf, 
         SERVICE_WORKSHOP AS service_workshop,
         STATUS AS status, 
         CREATED_AT AS created_at,
         PNSNR_NAME AS pnsnr_name,
         PNSNR_DESIGNATION AS pnsnr_designation,
         DEPTT AS deptt,
         SECN AS secn,
         CHG AS chg,
         APP_NO AS app_no,
         FILE_ID AS file_id,
         RETURN_DATE AS return_date,
         PNSN_CLASS AS pnsn_class,
         CASE_STATUS AS case_status
       FROM details 
       WHERE ${whereClause} AND TOKEN_NO IS NOT NULL 
       ORDER BY CAST(SUBSTRING(TOKEN_NO, 4) AS UNSIGNED) DESC, TOKEN_NO DESC, id DESC`,
      params
    );

    const tokenMap = new Map();
    for (const r of rows) {
      if (!tokenMap.has(r.token_number)) {
        tokenMap.set(r.token_number, {
          token_number: r.token_number,
          rep_name: r.rep_name || '',
          rep_names: [],
          pnsnr_names: [],
          mobile: r.mobile || '',
          email: r.email || '',
          service_pension: r.service_pension,
          service_accounts: r.service_accounts,
          service_gpf: r.service_gpf,
          service_workshop: r.service_workshop,
          status: r.status,
          created_at: r.created_at,
          entry_count: 0
        });
      }
      const item = tokenMap.get(r.token_number);
      item.entry_count += 1;
      const repTrimmed = (r.rep_name || '').trim();
      if (repTrimmed && !item.rep_names.includes(repTrimmed)) {
        item.rep_names.push(repTrimmed);
      }
      const pnsnrTrimmed = (r.pnsnr_name || '').trim();
      if (pnsnrTrimmed && !item.pnsnr_names.includes(pnsnrTrimmed)) {
        item.pnsnr_names.push(pnsnrTrimmed);
      }
    }

    const groupedTokens = Array.from(tokenMap.values()).map(item => ({
      ...item,
      rep_names_str: item.rep_names.length > 0 ? item.rep_names.join(', ') : 'No Name',
      pnsnr_names_str: item.pnsnr_names.length > 0 ? item.pnsnr_names.join(', ') : ''
    }));

    const [repRows] = await db.query(
      `SELECT REPRESENTATIVE_NAME AS rep_name, MOBILE AS mobile, EMAIL AS email
       FROM details 
       WHERE ${whereClause} AND REPRESENTATIVE_NAME IS NOT NULL AND TRIM(REPRESENTATIVE_NAME) != ''
       ORDER BY id DESC`,
      params
    );

    const repsMap = new Map();
    for (const r of repRows) {
      const trimmed = (r.rep_name || '').trim();
      if (trimmed && !repsMap.has(trimmed.toLowerCase())) {
        repsMap.set(trimmed.toLowerCase(), {
          rep_name: trimmed,
          mobile: r.mobile || '',
          email: r.email || ''
        });
      }
    }
    const representatives = Array.from(repsMap.values());

    const [maxTokenRow] = await db.query(
      `SELECT MAX(num) AS maxNum FROM (
         SELECT CAST(SUBSTRING(TOKEN_NO, 4) AS UNSIGNED) AS num FROM details WHERE TOKEN_NO LIKE 'TKN%'
         UNION ALL
         SELECT CAST(SUBSTRING(token_number, 4) AS UNSIGNED) AS num FROM tokens WHERE token_number LIKE 'TKN%'
       ) AS all_tokens`
    );
    const lastNum = maxTokenRow[0]?.maxNum || 0;
    const nextTokenNumber = 'TKN' + String(lastNum + 1).padStart(3, '0');

    const [masterRows] = await db.query(
      `SELECT PSA_NAME, PSA_CODE, ADDRESS
       FROM ddo_master
       WHERE ${whereClause}
       LIMIT 1`,
      params
    );

    const addressesSet = new Map();
    for (const r of rows) {
      const addr = (r.address || '').trim();
      if (addr && !addressesSet.has(addr.toLowerCase())) {
        addressesSet.set(addr.toLowerCase(), addr);
      }
    }
    if (masterRows.length > 0) {
      const masterAddr = (masterRows[0].ADDRESS || '').trim();
      if (masterAddr && !addressesSet.has(masterAddr.toLowerCase())) {
        addressesSet.set(masterAddr.toLowerCase(), masterAddr);
      }
    }
    const addresses = Array.from(addressesSet.values());
    const latestAddress = addresses[0] || '';
    const matchedDdo = masterRows.length > 0
      ? {
          psa_name: (masterRows[0].PSA_NAME || '').trim(),
          psa_code: (masterRows[0].PSA_CODE || '').trim(),
          address: latestAddress || (masterRows[0].ADDRESS || '').trim()
        }
      : rows.length > 0
        ? {
            psa_name: (rows[0].psa_name || '').trim(),
            psa_code: (rows[0].psa_code || '').trim(),
            address: latestAddress
          }
        : null;

    res.json({
      tokens: groupedTokens,
      all_entries: rows,
      representatives,
      next_token_number: nextTokenNumber,
      latest_address: latestAddress,
      addresses,
      matched_ddo: matchedDdo
    });
  } catch (err) {
    console.error('Error fetching tokens by PSA:', err);
    res.status(500).json({ error: 'Database error' });
  }
});

// 1.8 GET PENSION CASES (for auto-fetch in registration)
router.get('/pension-cases', async (req, res) => {
  const { psa_code, psa_name, search, exclude_registered } = req.query;
  try {
    let sql = `
      SELECT 
        pc.*,
        (SELECT d.TOKEN_NO FROM details d 
         WHERE (d.APP_NO = pc.app_no AND pc.app_no IS NOT NULL AND pc.app_no != '') 
            OR (UPPER(TRIM(d.PNSNR_NAME)) = UPPER(TRIM(pc.pnsnr_name))
                AND ((pc.psa_code != '' AND d.PSA_CODE = pc.psa_code) OR d.PSA_NAME = pc.psa_name))
         LIMIT 1) AS registered_token_no,
        (SELECT d.REPRESENTATIVE_NAME FROM details d 
         WHERE (d.APP_NO = pc.app_no AND pc.app_no IS NOT NULL AND pc.app_no != '') 
            OR (UPPER(TRIM(d.PNSNR_NAME)) = UPPER(TRIM(pc.pnsnr_name))
                AND ((pc.psa_code != '' AND d.PSA_CODE = pc.psa_code) OR d.PSA_NAME = pc.psa_name))
         LIMIT 1) AS registered_rep_name
      FROM pension_cases pc 
      WHERE 1=1
    `;
    const params = [];
    if (psa_code && psa_name) {
      sql += ' AND (pc.psa_code = ? OR pc.psa_name = ?)';
      params.push(psa_code.trim(), psa_name.trim());
    } else if (psa_code) {
      sql += ' AND pc.psa_code = ?';
      params.push(psa_code.trim());
    } else if (psa_name) {
      sql += ' AND pc.psa_name = ?';
      params.push(psa_name.trim());
    }

    if (search && search.trim()) {
      sql += ' AND (pc.pnsnr_name LIKE ? OR pc.app_no LIKE ? OR pc.file_id LIKE ?)';
      const s = `%${search.trim()}%`;
      params.push(s, s, s);
    }

    if (exclude_registered === 'true' || exclude_registered === '1') {
      sql += ` AND NOT EXISTS (
        SELECT 1 FROM details d 
        WHERE (d.APP_NO = pc.app_no AND pc.app_no IS NOT NULL AND pc.app_no != '') 
           OR (UPPER(TRIM(d.PNSNR_NAME)) = UPPER(TRIM(pc.pnsnr_name))
               AND ((pc.psa_code != '' AND d.PSA_CODE = pc.psa_code) OR d.PSA_NAME = pc.psa_name))
      )`;
    }

    sql += ' ORDER BY pc.id ASC';
    const [rows] = await db.query(sql, params);
    res.json(rows);
  } catch (err) {
    console.error('Error fetching pension cases:', err);
    res.status(500).json({ error: 'Database error fetching pension cases' });
  }
});

// 1.9 GET SINGLE PENSION CASE BY NAME
router.get('/pension-cases/by-name', async (req, res) => {
  const { name, psa_code, psa_name } = req.query;
  if (!name) {
    return res.status(400).json({ error: 'Pensioner name is required' });
  }
  try {
    let sql = 'SELECT * FROM pension_cases WHERE UPPER(TRIM(pnsnr_name)) = UPPER(TRIM(?))';
    const params = [name.trim()];
    if (psa_code && psa_name) {
      sql += ' AND (psa_code = ? OR psa_name = ?)';
      params.push(psa_code.trim(), psa_name.trim());
    } else if (psa_code) {
      sql += ' AND psa_code = ?';
      params.push(psa_code.trim());
    } else if (psa_name) {
      sql += ' AND psa_name = ?';
      params.push(psa_name.trim());
    }
    sql += ' ORDER BY id DESC LIMIT 1';
    const [rows] = await db.query(sql, params);
    if (rows.length === 0) {
      const [fallbackRows] = await db.query(
        'SELECT * FROM pension_cases WHERE UPPER(TRIM(pnsnr_name)) = UPPER(TRIM(?)) ORDER BY id DESC LIMIT 1',
        [name.trim()]
      );
      if (fallbackRows.length > 0) {
        return res.json(fallbackRows[0]);
      }
      return res.status(404).json({ error: 'Pensioner case not found' });
    }
    res.json(rows[0]);
  } catch (err) {
    console.error('Error fetching pension case by name:', err);
    res.status(500).json({ error: 'Database error' });
  }
});

// 2. GET ACTIVE/ALLOCATABLE TOKENS (BO / ADMIN)
router.get('/active-list', requireAuth, requireRole('BO', 'ADMIN'), async (req, res) => {
  const effectiveGroup = req.query.group_name || req.user?.group_name;
  const dept = resolveDepartmentGroup(effectiveGroup);

  try {
    let query = '';
    const buildDeptQuery = (label, svcCol, tblCol) => `
      SELECT 
        TOKEN_NO AS token_number, 
        '${label}' AS category, 
        MAX(PSA_NAME) AS psa_name,
        MAX(PSA_CODE) AS psa_code,
        GROUP_CONCAT(DISTINCT REPRESENTATIVE_NAME SEPARATOR ', ') AS rep_names,
        GROUP_CONCAT(DISTINCT PNSNR_NAME SEPARATOR ', ') AS pnsnr_names,
        GROUP_CONCAT(DISTINCT APP_NO SEPARATOR ', ') AS app_nos,
        COUNT(*) AS entry_count
      FROM details 
      WHERE ${svcCol} IS NOT NULL AND ${svcCol} NOT IN ('Resolved', 'Completed', 'Closed') AND ${tblCol} IS NULL
      GROUP BY TOKEN_NO
    `;

    if (dept === 'PENSION') {
      query = `${buildDeptQuery('Pension', 'SERVICE_PENSION', 'TABLE_PENSION')} ORDER BY CAST(SUBSTRING(TOKEN_NO, 4) AS UNSIGNED) ASC`;
    } else if (dept === 'ACCOUNTS') {
      query = `${buildDeptQuery('Accounts', 'SERVICE_ACCOUNTS', 'TABLE_ACCOUNTS')} ORDER BY CAST(SUBSTRING(TOKEN_NO, 4) AS UNSIGNED) ASC`;
    } else if (dept === 'GPF') {
      query = `${buildDeptQuery('GPF', 'SERVICE_GPF', 'TABLE_GPF')} ORDER BY CAST(SUBSTRING(TOKEN_NO, 4) AS UNSIGNED) ASC`;
    } else {
      query = `
        ${buildDeptQuery('Pension', 'SERVICE_PENSION', 'TABLE_PENSION')}
        UNION ALL
        ${buildDeptQuery('Accounts', 'SERVICE_ACCOUNTS', 'TABLE_ACCOUNTS')}
        UNION ALL
        ${buildDeptQuery('GPF', 'SERVICE_GPF', 'TABLE_GPF')}
        ORDER BY CAST(SUBSTRING(token_number, 4) AS UNSIGNED) ASC
      `;
    }

    const [rows] = await db.query(query);
    res.json(rows);
  } catch (err) {
    console.error('Error fetching active tokens:', err);
    res.status(500).json({ error: 'Database error' });
  }
});

// 3. ALLOCATE TABLE (BO / ADMIN)
router.post('/allocate', requireAuth, requireRole('BO', 'ADMIN'), async (req, res) => {
  const { token_number, category, allocated_table, remarks, bo_name } = req.body;

  if (!token_number || !allocated_table || !category) {
    return res.status(400).json({ error: 'Token number, category, and table allocation are required' });
  }

  const normalizedCat = String(category).trim().toLowerCase();
  const colMap = {
    pension: { tbl: 'TABLE_PENSION', rem: 'REMARKS_PENSION', svc: 'SERVICE_PENSION', bo: 'BO_PENSION', alloc: 'ALLOCATED_AT_PENSION' },
    accounts: { tbl: 'TABLE_ACCOUNTS', rem: 'REMARKS_ACCOUNTS', svc: 'SERVICE_ACCOUNTS', bo: 'BO_ACCOUNTS', alloc: 'ALLOCATED_AT_ACCOUNTS' },
    gpf: { tbl: 'TABLE_GPF', rem: 'REMARKS_GPF', svc: 'SERVICE_GPF', bo: 'BO_GPF', alloc: 'ALLOCATED_AT_GPF' }
  };

  const cols = colMap[normalizedCat];
  if (!cols) {
    return res.status(400).json({ error: 'Invalid service category' });
  }

  try {
    const [updateRes] = await db.query(
      `UPDATE details
       SET ${cols.tbl} = ?,
           ${cols.rem} = COALESCE(NULLIF(${cols.rem}, ''), ?),
           ${cols.svc} = 'In Progress',
           STATUS = 'In Progress',
           ${cols.bo} = ?,
           ${cols.alloc} = NOW()
       WHERE TOKEN_NO = ?
         AND ${cols.svc} IS NOT NULL
         AND ${cols.svc} NOT IN ('Resolved', 'Completed', 'Closed')`,
      [allocated_table, remarks || '', bo_name || req.user?.name || 'System BO', token_number]
    );

    if (updateRes.affectedRows === 0) {
      return res.status(404).json({ error: `No allocatable ${category} entries found for Token ${token_number}` });
    }

    await db.query(
      `INSERT INTO tokens (token_number, category, status, allocated_table, remarks, submitted_on)
       VALUES (?, ?, 'In Progress', ?, ?, NOW())
       ON DUPLICATE KEY UPDATE
         allocated_table = VALUES(allocated_table),
         remarks = IF(VALUES(remarks) != '', VALUES(remarks), remarks),
         status = 'In Progress'`,
      [token_number, category, allocated_table, remarks || '']
    );

    res.json({ message: `Successfully allocated ${allocated_table} to Token ${token_number} (${category})` });
  } catch (err) {
    console.error('Allocation error:', err);
    res.status(500).json({ error: 'Failed to allocate table due to server error' });
  }
});

// 3.5 GET ALL IN-PROGRESS TOKENS FOR LIVE DISPLAY BOARD (grouped per token)
router.get('/in-progress', requireAuth, requireRole('USER', 'BO', 'AAO', 'ADMIN'), async (req, res) => {
  try {
    const [rows] = await db.query(`
      SELECT 
        TOKEN_NO AS token_number,
        PSA_NAME AS psa_name,
        PSA_CODE AS psa_code,
        SERVICE_PENSION,
        SERVICE_ACCOUNTS,
        SERVICE_GPF,
        SERVICE_WORKSHOP,
        TABLE_PENSION,
        TABLE_ACCOUNTS,
        TABLE_GPF
      FROM details
      WHERE REPRESENTATIVE_NAME IS NOT NULL 
        AND (
          SERVICE_PENSION IN ('Pending', 'In Progress') OR 
          SERVICE_ACCOUNTS IN ('Pending', 'In Progress') OR 
          SERVICE_GPF IN ('Pending', 'In Progress')
        )
      ORDER BY CAST(SUBSTRING(TOKEN_NO, 4) AS UNSIGNED) ASC, TOKEN_NO ASC
    `);

    const tokenMap = new Map();
    for (const row of rows) {
      if (!tokenMap.has(row.token_number)) {
        tokenMap.set(row.token_number, {
          token_number: row.token_number,
          psa_name: row.psa_name,
          psa_code: row.psa_code,
          deptTables: new Map()
        });
      }
      const entry = tokenMap.get(row.token_number);

      if (row.SERVICE_PENSION === 'Pending' || row.SERVICE_PENSION === 'In Progress') {
        if (!entry.deptTables.has('Pension') || row.TABLE_PENSION) {
          entry.deptTables.set('Pension', row.TABLE_PENSION || 'Not Assigned');
        }
      }
      if (row.SERVICE_ACCOUNTS === 'Pending' || row.SERVICE_ACCOUNTS === 'In Progress') {
        if (!entry.deptTables.has('Accounts') || row.TABLE_ACCOUNTS) {
          entry.deptTables.set('Accounts', row.TABLE_ACCOUNTS || 'Not Assigned');
        }
      }
      if (row.SERVICE_GPF === 'Pending' || row.SERVICE_GPF === 'In Progress') {
        if (!entry.deptTables.has('GPF') || row.TABLE_GPF) {
          entry.deptTables.set('GPF', row.TABLE_GPF || 'Not Assigned');
        }
      }
    }

    const formattedRows = Array.from(tokenMap.values()).map(item => {
      const departments = Array.from(item.deptTables.keys());
      const tables = Array.from(item.deptTables.values());
      const uniqueTables = [...new Set(tables)];
      const tableStr = (uniqueTables.length === 1 && uniqueTables[0] === 'Not Assigned')
        ? 'Not Assigned'
        : tables.join(', ');

      return {
        token_number: item.token_number,
        psa_name: item.psa_name,
        psa_code: item.psa_code,
        department: departments.join(', '),
        table_no: tableStr
      };
    });

    res.json(formattedRows);
  } catch (err) {
    console.error('Error fetching in-progress tokens:', err);
    res.status(500).json({ error: 'Database error' });
  }
});

// 3.6 GET ALL TOKENS WITH AUDIT DETAILS FOR ADMIN DASHBOARD
router.get('/admin-list', requireAuth, requireRole('ADMIN'), async (req, res) => {
  try {
    const [rows] = await db.query(`
      SELECT 
        id AS entry_id,
        TOKEN_NO AS token_number,
        PSA_NAME AS psa_name,
        PSA_CODE AS psa_code,
        ADDRESS AS address,
        REPRESENTATIVE_NAME AS rep_name,
        MOBILE AS mobile,
        EMAIL AS email,
        SERVICE_PENSION,
        SERVICE_ACCOUNTS,
        SERVICE_GPF,
        SERVICE_WORKSHOP,
        TABLE_PENSION,
        TABLE_ACCOUNTS,
        TABLE_GPF,
        REMARKS_PENSION,
        REMARKS_ACCOUNTS,
        REMARKS_GPF,
        STATUS AS status,
        CREATED_AT,
        BO_PENSION,
        ALLOCATED_AT_PENSION,
        BO_ACCOUNTS,
        ALLOCATED_AT_ACCOUNTS,
        BO_GPF,
        ALLOCATED_AT_GPF,
        AAO_PENSION,
        COMPLETED_AT_PENSION,
        AAO_ACCOUNTS,
        COMPLETED_AT_ACCOUNTS,
        AAO_GPF,
        COMPLETED_AT_GPF,
        PNSNR_NAME AS pnsnr_name,
        PNSNR_DESIGNATION AS pnsnr_designation,
        DEPTT AS deptt,
        SECN AS secn,
        CHG AS chg,
        APP_NO AS app_no,
        FILE_ID AS file_id,
        RETURN_DATE AS return_date,
        PNSN_CLASS AS pnsn_class,
        CASE_STATUS AS case_status
      FROM details
      ORDER BY CREATED_AT DESC, id DESC
    `);
    res.json(rows);
  } catch (err) {
    console.error('Error fetching admin list:', err);
    res.status(500).json({ error: 'Database error' });
  }
});

// 3.8 GET ALL ASSIGNED TOKENS FOR BO DASHBOARD REALTIME TRACKING
router.get('/assigned-list', requireAuth, requireRole('BO', 'ADMIN'), async (req, res) => {
  const effectiveGroup = req.query.group_name || req.user?.group_name;
  const dept = resolveDepartmentGroup(effectiveGroup);

  try {
    const buildAssignedSelect = (tblCol, svcCol, boCol, allocCol, aaoCol, remCol, compCol) => `
      SELECT 
        id AS entry_id,
        TOKEN_NO AS token_number,
        PSA_NAME AS psa_name,
        PSA_CODE AS psa_code,
        REPRESENTATIVE_NAME AS rep_name,
        MOBILE AS mobile,
        EMAIL AS email,
        SERVICE_PENSION,
        SERVICE_ACCOUNTS,
        SERVICE_GPF,
        SERVICE_WORKSHOP,
        ${tblCol} AS table_no,
        ${svcCol} AS status,
        ${boCol} AS bo_name,
        ${allocCol} AS allocated_at,
        ${aaoCol} AS aao_name,
        ${remCol} AS remarks,
        ${compCol} AS completed_at,
        CREATED_AT AS submitted_on,
        PNSNR_NAME AS pnsnr_name,
        PNSNR_DESIGNATION AS pnsnr_designation,
        DEPTT AS deptt,
        SECN AS secn,
        CHG AS chg,
        APP_NO AS app_no,
        FILE_ID AS file_id,
        RETURN_DATE AS return_date,
        PNSN_CLASS AS pnsn_class,
        CASE_STATUS AS case_status
      FROM details
      WHERE ${tblCol} IS NOT NULL AND ${svcCol} IS NOT NULL
    `;

    let query = '';
    if (dept === 'PENSION') {
      query = `${buildAssignedSelect('TABLE_PENSION', 'SERVICE_PENSION', 'BO_PENSION', 'ALLOCATED_AT_PENSION', 'AAO_PENSION', 'REMARKS_PENSION', 'COMPLETED_AT_PENSION')} ORDER BY ALLOCATED_AT_PENSION DESC, id DESC`;
    } else if (dept === 'ACCOUNTS') {
      query = `${buildAssignedSelect('TABLE_ACCOUNTS', 'SERVICE_ACCOUNTS', 'BO_ACCOUNTS', 'ALLOCATED_AT_ACCOUNTS', 'AAO_ACCOUNTS', 'REMARKS_ACCOUNTS', 'COMPLETED_AT_ACCOUNTS')} ORDER BY ALLOCATED_AT_ACCOUNTS DESC, id DESC`;
    } else if (dept === 'GPF') {
      query = `${buildAssignedSelect('TABLE_GPF', 'SERVICE_GPF', 'BO_GPF', 'ALLOCATED_AT_GPF', 'AAO_GPF', 'REMARKS_GPF', 'COMPLETED_AT_GPF')} ORDER BY ALLOCATED_AT_GPF DESC, id DESC`;
    } else {
      query = `
        ${buildAssignedSelect('TABLE_PENSION', 'SERVICE_PENSION', 'BO_PENSION', 'ALLOCATED_AT_PENSION', 'AAO_PENSION', 'REMARKS_PENSION', 'COMPLETED_AT_PENSION')}
        UNION ALL
        ${buildAssignedSelect('TABLE_ACCOUNTS', 'SERVICE_ACCOUNTS', 'BO_ACCOUNTS', 'ALLOCATED_AT_ACCOUNTS', 'AAO_ACCOUNTS', 'REMARKS_ACCOUNTS', 'COMPLETED_AT_ACCOUNTS')}
        UNION ALL
        ${buildAssignedSelect('TABLE_GPF', 'SERVICE_GPF', 'BO_GPF', 'ALLOCATED_AT_GPF', 'AAO_GPF', 'REMARKS_GPF', 'COMPLETED_AT_GPF')}
        ORDER BY allocated_at DESC, entry_id DESC
      `;
    }

    const [rows] = await db.query(query);
    res.json(rows);
  } catch (err) {
    console.error('Error fetching assigned tokens:', err);
    res.status(500).json({ error: 'Database error' });
  }
});

// 4. VERIFY REPRESENTATIVE MOBILE FOR FEEDBACK FORM (server-side)
router.post('/:tokenNumber/verify-mobile', async (req, res) => {
  const { tokenNumber } = req.params;
  const { mobile } = req.body;

  if (!mobile || !/^\d{10}$/.test(String(mobile).trim())) {
    return res.status(400).json({ error: 'Please enter a valid 10-digit mobile number.' });
  }

  try {
    const [rows] = await db.query('SELECT * FROM details WHERE TOKEN_NO = ?', [tokenNumber]);
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Token not found' });
    }

    const cleanInput = String(mobile).trim();
    const matchedRow = rows.find(r => (r.MOBILE || '').trim() === cleanInput);
    if (!matchedRow) {
      return res.status(403).json({ error: 'Mobile number does not match registered representative details.' });
    }

    const hasPension = rows.some(r => COMPLETED_STATUSES.includes(r.SERVICE_PENSION));
    const hasAccounts = rows.some(r => COMPLETED_STATUSES.includes(r.SERVICE_ACCOUNTS));
    const hasGpf = rows.some(r => COMPLETED_STATUSES.includes(r.SERVICE_GPF));

    res.json({
      verified: true,
      psa_ddo: matchedRow.PSA_NAME || '',
      psa_ddo_code: matchedRow.PSA_CODE || '',
      rep_name: matchedRow.REPRESENTATIVE_NAME || '',
      email: matchedRow.EMAIL || '',
      address: matchedRow.ADDRESS || '',
      hasPension,
      hasAccounts,
      hasGpf
    });
  } catch (err) {
    console.error('Error verifying token mobile:', err);
    res.status(500).json({ error: 'Database error' });
  }
});

// 4.1 GET NON-PII TOKEN SUMMARY FOR FEEDBACK FORM
router.get('/:tokenNumber/details', async (req, res) => {
  const { tokenNumber } = req.params;

  try {
    const [rows] = await db.query(
      'SELECT PSA_NAME, PSA_CODE, SERVICE_PENSION, SERVICE_ACCOUNTS, SERVICE_GPF FROM details WHERE TOKEN_NO = ?',
      [tokenNumber]
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Token not found' });
    }

    const row = rows[0];
    let category = 'Pension';
    if (row.SERVICE_ACCOUNTS) category = 'Accounts';
    else if (row.SERVICE_GPF) category = 'GPF';

    res.json({
      psa_ddo: row.PSA_NAME,
      psa_ddo_code: row.PSA_CODE,
      category,
      requiresVerification: true,
      hasPension: rows.some(r => COMPLETED_STATUSES.includes(r.SERVICE_PENSION)),
      hasAccounts: rows.some(r => COMPLETED_STATUSES.includes(r.SERVICE_ACCOUNTS)),
      hasGpf: rows.some(r => COMPLETED_STATUSES.includes(r.SERVICE_GPF))
    });
  } catch (err) {
    console.error('Error fetching token details:', err);
    res.status(500).json({ error: 'Database error' });
  }
});

// 5. GET TOKENS BY TABLE NUMBER (AAO / ADMIN) — only explicitly allocated tokens
router.get('/table/:tableNumber', requireAuth, requireRole('AAO', 'ADMIN'), async (req, res) => {
  const { tableNumber } = req.params;
  const effectiveGroup = req.query.group_name || req.user?.group_name;
  const dept = resolveDepartmentGroup(effectiveGroup);

  try {
    const cleanTable = (tableNumber || '').trim();
    const numMatch = cleanTable.match(/\d+/);
    const numStr = numMatch ? numMatch[0] : '';
    const tableMatches = [cleanTable, numStr ? `Table ${numStr}` : '', numStr ? `table ${numStr}` : '', numStr].filter(Boolean);

    if (tableMatches.length === 0) {
      return res.json([]);
    }

    const buildTableSelect = (label, svcCol, tblCol, remCol) => `
      SELECT 
        id AS entry_id,
        TOKEN_NO AS token_number,
        '${label}' AS category,
        SERVICE_PENSION,
        SERVICE_ACCOUNTS,
        SERVICE_GPF,
        SERVICE_WORKSHOP,
        ${svcCol} AS status,
        ${tblCol} AS allocated_table,
        ${remCol} AS remarks,
        PSA_NAME AS psa_name,
        PSA_CODE AS psa_code,
        REPRESENTATIVE_NAME AS rep_name,
        MOBILE AS mobile,
        EMAIL AS email,
        CREATED_AT AS submitted_on,
        PNSNR_NAME AS pnsnr_name,
        PNSNR_DESIGNATION AS pnsnr_designation,
        DEPTT AS deptt,
        SECN AS secn,
        CHG AS chg,
        APP_NO AS app_no,
        FILE_ID AS file_id,
        RETURN_DATE AS return_date,
        PNSN_CLASS AS pnsn_class,
        CASE_STATUS AS case_status
      FROM details 
      WHERE ${tblCol} IN (?) AND ${svcCol} IS NOT NULL
    `;

    let query = '';
    let params = [];
    if (dept === 'PENSION') {
      query = `${buildTableSelect('Pension', 'SERVICE_PENSION', 'TABLE_PENSION', 'REMARKS_PENSION')} ORDER BY id ASC`;
      params = [tableMatches];
    } else if (dept === 'ACCOUNTS') {
      query = `${buildTableSelect('Accounts', 'SERVICE_ACCOUNTS', 'TABLE_ACCOUNTS', 'REMARKS_ACCOUNTS')} ORDER BY id ASC`;
      params = [tableMatches];
    } else if (dept === 'GPF') {
      query = `${buildTableSelect('GPF', 'SERVICE_GPF', 'TABLE_GPF', 'REMARKS_GPF')} ORDER BY id ASC`;
      params = [tableMatches];
    } else {
      query = `
        ${buildTableSelect('Pension', 'SERVICE_PENSION', 'TABLE_PENSION', 'REMARKS_PENSION')}
        UNION ALL
        ${buildTableSelect('Accounts', 'SERVICE_ACCOUNTS', 'TABLE_ACCOUNTS', 'REMARKS_ACCOUNTS')}
        UNION ALL
        ${buildTableSelect('GPF', 'SERVICE_GPF', 'TABLE_GPF', 'REMARKS_GPF')}
        ORDER BY entry_id ASC
      `;
      params = [tableMatches, tableMatches, tableMatches];
    }

    const [rows] = await db.query(query, params);
    res.json(rows);
  } catch (err) {
    console.error('Error fetching table tokens:', err);
    res.status(500).json({ error: 'Database error' });
  }
});

// 5.5 GET ALL ENTRIES FOR A TOKEN NUMBER (BO / AAO / ADMIN)
router.get('/:tokenNumber/all-entries', requireAuth, requireRole('BO', 'AAO', 'ADMIN'), async (req, res) => {
  const { tokenNumber } = req.params;
  const effectiveGroup = req.query.group_name || req.user?.group_name;
  const dept = resolveDepartmentGroup(effectiveGroup);

  const cleanTkn = (tokenNumber || '').trim();
  const numMatch = cleanTkn.match(/\d+/);
  const numStr = numMatch ? numMatch[0] : '';
  const paddedNum = numStr ? String(numStr).padStart(3, '0') : '';
  const possibleTokens = [
    cleanTkn,
    numStr ? `TKN${paddedNum}` : '',
    numStr ? `TKN${numStr}` : '',
    numStr ? `TKN0${numStr}` : '',
    numStr
  ].filter(Boolean);

  try {
    const [rows] = await db.query(
      `SELECT 
         id AS entry_id,
         TOKEN_NO AS token_number,
         PSA_NAME AS psa_name,
         PSA_CODE AS psa_code,
         ADDRESS AS address,
         REPRESENTATIVE_NAME AS rep_name,
         MOBILE AS mobile,
         EMAIL AS email,
         SERVICE_PENSION,
         SERVICE_ACCOUNTS,
         SERVICE_GPF,
         TABLE_PENSION,
         TABLE_ACCOUNTS,
         TABLE_GPF,
         REMARKS_PENSION,
         REMARKS_ACCOUNTS,
         REMARKS_GPF,
         BO_PENSION,
         BO_ACCOUNTS,
         BO_GPF,
         AAO_PENSION,
         AAO_ACCOUNTS,
         AAO_GPF,
         STATUS AS overall_status,
         CREATED_AT AS submitted_on,
         PNSNR_NAME AS pnsnr_name,
         PNSNR_DESIGNATION AS pnsnr_designation,
         DEPTT AS deptt,
         SECN AS secn,
         CHG AS chg,
         APP_NO AS app_no,
         FILE_ID AS file_id,
         RETURN_DATE AS return_date,
         PNSN_CLASS AS pnsn_class,
         CASE_STATUS AS case_status
       FROM details
       WHERE TOKEN_NO IN (?)
       ORDER BY id ASC`,
      [possibleTokens]
    );

    const enriched = rows.map(r => {
      let status = r.overall_status;
      let remarks = r.REMARKS_PENSION || r.REMARKS_ACCOUNTS || r.REMARKS_GPF || '';
      let tableNo = r.TABLE_PENSION || r.TABLE_ACCOUNTS || r.TABLE_GPF || null;
      let aaoName = r.AAO_PENSION || r.AAO_ACCOUNTS || r.AAO_GPF || null;
      let hasDeptService = Boolean(r.SERVICE_PENSION || r.SERVICE_ACCOUNTS || r.SERVICE_GPF);

      if (dept === 'PENSION') {
        status = r.SERVICE_PENSION || r.overall_status;
        remarks = r.REMARKS_PENSION || '';
        tableNo = r.TABLE_PENSION || null;
        aaoName = r.AAO_PENSION || null;
        hasDeptService = Boolean(r.SERVICE_PENSION);
      } else if (dept === 'ACCOUNTS') {
        status = r.SERVICE_ACCOUNTS || r.overall_status;
        remarks = r.REMARKS_ACCOUNTS || '';
        tableNo = r.TABLE_ACCOUNTS || null;
        aaoName = r.AAO_ACCOUNTS || null;
        hasDeptService = Boolean(r.SERVICE_ACCOUNTS);
      } else if (dept === 'GPF') {
        status = r.SERVICE_GPF || r.overall_status;
        remarks = r.REMARKS_GPF || '';
        tableNo = r.TABLE_GPF || null;
        aaoName = r.AAO_GPF || null;
        hasDeptService = Boolean(r.SERVICE_GPF);
      }

      return {
        ...r,
        status,
        remarks,
        table_no: tableNo,
        aao_name: aaoName,
        has_dept_service: hasDeptService
      };
    });

    res.json(enriched);
  } catch (err) {
    console.error('Error fetching token entries:', err);
    res.status(500).json({ error: 'Database error' });
  }
});

// 6. UPDATE TOKEN STATUS AND REMARKS (AAO / ADMIN)
router.post('/update-status', requireAuth, requireRole('AAO', 'ADMIN'), async (req, res) => {
  const { token_number, entry_id, status, remarks, group_name, aao_name } = req.body;

  if ((!token_number && !entry_id) || !status) {
    return res.status(400).json({ error: 'Token number/entry ID and status are required' });
  }

  try {
    const effectiveGroup = group_name || req.user?.group_name;
    const dept = resolveDepartmentGroup(effectiveGroup);
    const isCompleted = COMPLETED_STATUSES.includes(status);
    const actorName = aao_name || req.user?.name || 'System AAO';

    if (!dept && req.userRole !== 'ADMIN') {
      return res.status(400).json({ error: 'User group is not mapped to Pension, Accounts, or GPF.' });
    }

    const updateEntryRow = async (entry) => {
      const updatePension = (dept === 'PENSION' || (!dept && req.userRole === 'ADMIN')) && entry.SERVICE_PENSION;
      const updateAccounts = (dept === 'ACCOUNTS' || (!dept && req.userRole === 'ADMIN')) && entry.SERVICE_ACCOUNTS;
      const updateGpf = (dept === 'GPF' || (!dept && req.userRole === 'ADMIN')) && entry.SERVICE_GPF;

      if (!updatePension && !updateAccounts && !updateGpf) {
        return false;
      }

      let nextPension = entry.SERVICE_PENSION;
      let nextAccounts = entry.SERVICE_ACCOUNTS;
      let nextGpf = entry.SERVICE_GPF;

      const setClauses = [];
      const params = [];

      if (updatePension) {
        nextPension = status;
        setClauses.push('SERVICE_PENSION = ?', 'REMARKS_PENSION = ?', 'AAO_PENSION = ?');
        params.push(status, remarks || '', actorName);
        if (isCompleted) setClauses.push('COMPLETED_AT_PENSION = NOW()');
      }
      if (updateAccounts) {
        nextAccounts = status;
        setClauses.push('SERVICE_ACCOUNTS = ?', 'REMARKS_ACCOUNTS = ?', 'AAO_ACCOUNTS = ?');
        params.push(status, remarks || '', actorName);
        if (isCompleted) setClauses.push('COMPLETED_AT_ACCOUNTS = NOW()');
      }
      if (updateGpf) {
        nextGpf = status;
        setClauses.push('SERVICE_GPF = ?', 'REMARKS_GPF = ?', 'AAO_GPF = ?');
        params.push(status, remarks || '', actorName);
        if (isCompleted) setClauses.push('COMPLETED_AT_GPF = NOW()');
      }

      const nextOverall = computeOverallStatus(nextPension, nextAccounts, nextGpf, entry.SERVICE_WORKSHOP);
      setClauses.push('STATUS = ?');
      params.push(nextOverall, entry.id);

      await db.query(`UPDATE details SET ${setClauses.join(', ')} WHERE id = ?`, params);
      return true;
    };

    let targetTokenNo = token_number;

    if (entry_id) {
      const [entryRows] = await db.query('SELECT * FROM details WHERE id = ?', [entry_id]);
      if (entryRows.length === 0) {
        return res.status(404).json({ error: 'Entry not found' });
      }
      targetTokenNo = targetTokenNo || entryRows[0].TOKEN_NO;
      const updated = await updateEntryRow(entryRows[0]);
      if (!updated) {
        return res.status(400).json({ error: 'Selected entry does not include your department service.' });
      }
    } else if (token_number) {
      const [entryRows] = await db.query('SELECT * FROM details WHERE TOKEN_NO = ?', [token_number]);
      if (entryRows.length === 0) {
        return res.status(404).json({ error: 'Token not found' });
      }
      let anyUpdated = false;
      for (const entry of entryRows) {
        if (await updateEntryRow(entry)) anyUpdated = true;
      }
      if (!anyUpdated) {
        return res.status(400).json({ error: 'No matching department service found for this token.' });
      }
    }

    if (targetTokenNo) {
      const [allRows] = await db.query(
        'SELECT SERVICE_PENSION, SERVICE_ACCOUNTS, SERVICE_GPF, STATUS FROM details WHERE TOKEN_NO = ?',
        [targetTokenNo]
      );
      const tokenComplete = allRows.length > 0 && allRows.every(r => COMPLETED_STATUSES.includes(r.STATUS));
      const tokenSyncStatus = tokenComplete ? status : 'In Progress';
      const fallbackCategory = dept === 'ACCOUNTS' ? 'Accounts' : (dept === 'GPF' ? 'GPF' : 'Pension');

      await db.query(
        `INSERT INTO tokens (token_number, category, status, remarks, submitted_on)
         VALUES (?, ?, ?, ?, NOW())
         ON DUPLICATE KEY UPDATE status = VALUES(status), remarks = VALUES(remarks)`,
        [targetTokenNo, fallbackCategory, tokenSyncStatus, remarks || '']
      );
    }

    res.json({ message: `Successfully updated status to ${status}` });
  } catch (err) {
    console.error('Update status error:', err);
    res.status(500).json({ error: 'Failed to update token status due to server error' });
  }
});

module.exports = router;
