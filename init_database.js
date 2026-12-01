const mysql = require('mysql2/promise');
const xlsx = require('xlsx');
const path = require('path');
const fs = require('fs');

require('dotenv').config({ path: path.resolve(__dirname, 'backend/.env') });
require('dotenv').config({ path: path.resolve(__dirname, '.env') });

async function main() {
  const host = process.env.DB_HOST || 'localhost';
  const port = process.env.DB_PORT ? parseInt(process.env.DB_PORT, 10) : 3306;
  const user = process.env.DB_USER || 'root';
  const password = process.env.DB_PASSWORD || '1234';
  const targetDb = process.env.DB_NAME || 'samadhan1';

  console.log(`Connecting to MySQL on ${host}:${port}...`);
  const connection = await mysql.createConnection({
    host,
    port,
    user,
    password,
    multipleStatements: true
  });

  console.log('Connected to MySQL server.');

  await connection.query(
    `CREATE DATABASE IF NOT EXISTS \`${targetDb}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
  );
  console.log(`Ensured database: ${targetDb}`);

  const sqlPath = path.join(__dirname, 'samadhan_db.sql');
  if (fs.existsSync(sqlPath)) {
    console.log(`Executing schema and initial data in ${targetDb}...`);
    const sqlContent = fs.readFileSync(sqlPath, 'utf8');
    await connection.changeUser({ database: targetDb });
    await connection.query(sqlContent);
    console.log(`Successfully imported samadhan_db.sql into ${targetDb}.`);
  }

  // Optional Excel sync via CLI argument or EXCEL_PATH env variable
  const excelPath = process.argv[2] || process.env.EXCEL_PATH;
  if (excelPath && fs.existsSync(excelPath)) {
    console.log(`Reading Excel file from ${excelPath}...`);
    const wb = xlsx.readFile(excelPath);
    const sheet = wb.Sheets[wb.SheetNames[0]];
    const rows = xlsx.utils.sheet_to_json(sheet);
    console.log(`Parsed ${rows.length} rows from Excel.`);

    const excelDateToIso = (serial) => {
      if (!serial) return '';
      if (typeof serial === 'string' && serial.includes('-')) return serial.trim();
      const utcDays = Math.floor(serial - 25569);
      const dateInfo = new Date(utcDays * 86400 * 1000);
      return dateInfo.toISOString().split('T')[0];
    };

    await connection.changeUser({ database: targetDb });
    for (const r of rows) {
      const psaCode = (r['PSA_CODE'] || r['PSA CODE'] || '').toString().trim();
      const psaName = (r['PSA_NAME'] || r['PSA NAME'] || '').toString().trim();
      const address = 'ALIPURDUAR';

      if (psaCode && psaName) {
        await connection.query(
          `INSERT INTO ddo_master (PSA_CODE, PSA_NAME, ADDRESS)
           VALUES (?, ?, ?)
           ON DUPLICATE KEY UPDATE PSA_NAME = VALUES(PSA_NAME), ADDRESS = VALUES(ADDRESS)`,
          [psaCode, psaName, address]
        );
      }

      const cslNo = r['CSL_NO.'] ? parseInt(r['CSL_NO.'], 10) : null;
      const noOfCases = r['NO. OF\r\nCASES'] ? parseInt(r['NO. OF\r\nCASES'], 10) : 1;
      const deptt = (r['DEPTT. '] || r['DEPTT'] || r['DEPTT.'] || '').toString().trim();
      const pnsnrName = (r['PNSNR_NAME'] || '').toString().trim();
      const designation = (r['DESIGNATION'] || '').toString().trim();
      const email = (r['E-MAIL'] || r['EMAIL'] || '').toString().trim();
      const secn = (r['SECN'] || '').toString().trim();
      const chg = (r['CHG'] || '').toString().trim();
      const appNo = (r['APP_NO'] || '').toString().trim();
      const fileId = (r['FILE_ID'] || '').toString().trim();
      const returnDate = excelDateToIso(r['RETURN_DATE']);
      const pnsnClass = (r['PNSN_CLASS'] || '').toString().trim();
      const status = (r['STATUS'] || 'RETURN').toString().trim();

      const [existing] = await connection.query(
        'SELECT id FROM pension_cases WHERE (app_no = ? AND ? != "") OR (UPPER(TRIM(pnsnr_name)) = UPPER(TRIM(?)) AND psa_code = ?)',
        [appNo, appNo, pnsnrName, psaCode]
      );

      if (existing.length === 0 && pnsnrName) {
        await connection.query(
          `INSERT INTO pension_cases
           (csl_no, no_of_cases, psa_code, psa_name, deptt, pnsnr_name, designation, email, secn, chg, app_no, file_id, return_date, pnsn_class, status)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [cslNo, noOfCases, psaCode, psaName, deptt, pnsnrName, designation, email, secn, chg, appNo, fileId, returnDate, pnsnClass, status]
        );
      }
    }
  } else {
    console.log('No Excel path provided (skipping optional Excel sync).');
  }

  await connection.changeUser({ database: targetDb });
  const [userCount] = await connection.query('SELECT COUNT(*) as cnt FROM users');
  const [ddoCount] = await connection.query('SELECT COUNT(*) as cnt FROM ddo_master');
  const [caseCount] = await connection.query('SELECT COUNT(*) as cnt FROM pension_cases');
  console.log(`[${targetDb}] Status:`);
  console.log(` - users: ${userCount[0].cnt} rows`);
  console.log(` - ddo_master: ${ddoCount[0].cnt} rows`);
  console.log(` - pension_cases: ${caseCount[0].cnt} rows`);

  await connection.end();
  console.log('Database initialization completed successfully.');
}

main().catch(err => {
  console.error('Error during database initialization:', err);
  process.exit(1);
});
