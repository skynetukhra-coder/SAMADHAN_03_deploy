const mysql = require('mysql2/promise');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '.env') });
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const dbConfig = {
  host: process.env.DB_HOST || 'localhost',
  port: process.env.DB_PORT ? parseInt(process.env.DB_PORT, 10) : 3306,
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '1234',
  database: process.env.DB_NAME || 'samadhan1'
};

let pool = null;

async function getPool() {
  if (pool) return pool;

  try {
    // Try connecting directly to the target database first (Hostinger/shared MySQL often forbids CREATE DATABASE)
    const directPool = mysql.createPool(dbConfig);
    try {
      const testConn = await directPool.getConnection();
      testConn.release();
      pool = directPool;
    } catch (directErr) {
      await directPool.end().catch(() => {});
      if (directErr.code === 'ER_BAD_DB_ERROR' || directErr.errno === 1049) {
        const connection = await mysql.createConnection({
          host: dbConfig.host,
          port: dbConfig.port,
          user: dbConfig.user,
          password: dbConfig.password
        });
        await connection.query(`CREATE DATABASE IF NOT EXISTS \`${dbConfig.database}\``);
        await connection.end();
        pool = mysql.createPool(dbConfig);
      } else {
        throw directErr;
      }
    }

    console.log('MySQL Connection Pool created successfully.');
    
    // Initialize database tables
    await initializeDb();
    
    return pool;
  } catch (error) {
    console.error('================================================================');
    console.error('DATABASE CONNECTION WARNING: Could not connect to MySQL.');
    console.error('Details:', error.message);
    console.error('Please configure your credentials in the backend .env file and restart.');
    console.error('================================================================');
    return null;
  }
}

async function initializeDb() {
  if (!pool) return;

  const conn = await pool.getConnection();
  try {
    // 1. Create Users Table
    await conn.query(`
      CREATE TABLE IF NOT EXISTS users (
        user_id INT AUTO_INCREMENT PRIMARY KEY,
        username VARCHAR(100) NOT NULL UNIQUE,
        password VARCHAR(255) NOT NULL,
        full_name VARCHAR(255) NOT NULL,
        designation VARCHAR(100) NOT NULL,
        group_name VARCHAR(100) NOT NULL,
        email VARCHAR(255) NOT NULL UNIQUE,
        psa_ddo VARCHAR(255),
        psa_ddo_code VARCHAR(100),
        address TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);



    // 2. Create Tokens Table
    await conn.query(`
      CREATE TABLE IF NOT EXISTS tokens (
        token_number VARCHAR(50) PRIMARY KEY,
        category VARCHAR(100) NOT NULL,
        status VARCHAR(50) DEFAULT 'Pending',
        allocated_table VARCHAR(50),
        remarks TEXT,
        submitted_on DATETIME NOT NULL
      )
    `);

    // 3. Create Feedback Table
    await conn.query(`
      CREATE TABLE IF NOT EXISTS feedback (
        id INT AUTO_INCREMENT PRIMARY KEY,
        token_number VARCHAR(50) NOT NULL,
        rating_pension INT DEFAULT 0,
        rating_accounts INT DEFAULT 0,
        rating_gpf INT DEFAULT 0,
        comments TEXT,
        submitted_on DATETIME NOT NULL,
        FOREIGN KEY (token_number) REFERENCES tokens(token_number) ON DELETE CASCADE
      )
    `);

    // 3.5 Create DDO Master Table
    await conn.query(`
      CREATE TABLE IF NOT EXISTS ddo_master (
        PSA_CODE VARCHAR(50) PRIMARY KEY,
        PSA_NAME VARCHAR(255) NOT NULL,
        ADDRESS VARCHAR(255)
      )
    `);

    // 4. Create Pension Cases Master Table (Alipurduar & general pension return cases)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS pension_cases (
        id INT AUTO_INCREMENT PRIMARY KEY,
        csl_no INT,
        no_of_cases INT DEFAULT 1,
        psa_code VARCHAR(50) NOT NULL,
        psa_name VARCHAR(255) NOT NULL,
        deptt VARCHAR(255),
        pnsnr_name VARCHAR(255) NOT NULL,
        designation VARCHAR(255),
        email VARCHAR(100),
        secn VARCHAR(100),
        chg VARCHAR(50),
        app_no VARCHAR(100),
        file_id VARCHAR(100),
        return_date VARCHAR(50),
        pnsn_class VARCHAR(100),
        status VARCHAR(50) DEFAULT 'RETURN',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_psa_code (psa_code),
        INDEX idx_pnsnr_name (pnsnr_name)
      )
    `);

    // 5. Ensure Details Table exists with all pension case tracking columns
    await conn.query(`
      CREATE TABLE IF NOT EXISTS details (
        id INT AUTO_INCREMENT PRIMARY KEY,
        TOKEN_NO VARCHAR(50),
        PSA_NAME VARCHAR(255),
        PSA_CODE VARCHAR(50),
        ADDRESS VARCHAR(255),
        REPRESENTATIVE_NAME VARCHAR(255),
        MOBILE VARCHAR(20),
        EMAIL VARCHAR(100),
        SERVICE_PENSION VARCHAR(100),
        SERVICE_ACCOUNTS VARCHAR(100),
        SERVICE_GPF VARCHAR(100),
        SERVICE_WORKSHOP VARCHAR(100),
        TABLE_PENSION VARCHAR(50),
        TABLE_ACCOUNTS VARCHAR(50),
        TABLE_GPF VARCHAR(50),
        REMARKS_PENSION VARCHAR(255),
        REMARKS_ACCOUNTS VARCHAR(255),
        REMARKS_GPF VARCHAR(255),
        FEEDBACK VARCHAR(255),
        STATUS VARCHAR(50) DEFAULT 'Pending',
        CREATED_AT DATETIME DEFAULT CURRENT_TIMESTAMP,
        BO_PENSION VARCHAR(100),
        ALLOCATED_AT_PENSION DATETIME,
        BO_ACCOUNTS VARCHAR(100),
        ALLOCATED_AT_ACCOUNTS DATETIME,
        BO_GPF VARCHAR(100),
        ALLOCATED_AT_GPF DATETIME,
        AAO_PENSION VARCHAR(100),
        COMPLETED_AT_PENSION DATETIME,
        AAO_ACCOUNTS VARCHAR(100),
        COMPLETED_AT_ACCOUNTS DATETIME,
        AAO_GPF VARCHAR(100),
        COMPLETED_AT_GPF DATETIME,
        PNSNR_NAME VARCHAR(255),
        PNSNR_DESIGNATION VARCHAR(255),
        DEPTT VARCHAR(255),
        SECN VARCHAR(100),
        CHG VARCHAR(50),
        APP_NO VARCHAR(100),
        FILE_ID VARCHAR(100),
        RETURN_DATE VARCHAR(50),
        PNSN_CLASS VARCHAR(100),
        CASE_STATUS VARCHAR(50)
      )
    `);

    // Safe migration: Add missing columns to existing details table if any
    const detailColumns = [
      ['SERVICE_WORKSHOP', 'VARCHAR(100)'],
      ['PNSNR_NAME', 'VARCHAR(255)'],
      ['PNSNR_DESIGNATION', 'VARCHAR(255)'],
      ['DEPTT', 'VARCHAR(255)'],
      ['SECN', 'VARCHAR(100)'],
      ['CHG', 'VARCHAR(50)'],
      ['APP_NO', 'VARCHAR(100)'],
      ['FILE_ID', 'VARCHAR(100)'],
      ['RETURN_DATE', 'VARCHAR(50)'],
      ['PNSN_CLASS', 'VARCHAR(100)'],
      ['CASE_STATUS', 'VARCHAR(50)']
    ];

    for (const [colName, colType] of detailColumns) {
      try {
        await conn.query(`ALTER TABLE details ADD COLUMN \`${colName}\` ${colType}`);
      } catch (e) {
        // Ignore column duplicate error (1060)
        if (e.errno !== 1060 && !e.message?.includes('Duplicate column')) {
          console.error(`Migration warning for column ${colName}:`, e.message);
        }
      }
    }

    // Seed Alipurduar DDOs into ddo_master
    const alipurduarDdos = [
      ['ALAAGD001', 'ASSISTANT DIRECTOR OF AGRICULTURAL MARKETING (TRAINING & CANNING), ALIPURDUAR', 'ALIPURDUAR'],
      ['ALABCW001', 'PROJECT OFFICER-CUM-DIST-WELFARE OFFICER, BACKARD CLASSES WELFARE & TD,ALIPURDUAR', 'ALIPURDUAR'],
      ['ALAHFA001', 'SUPERINTENDENT, DISTRICT HOSPITAL, ALIPURDUAR', 'ALIPURDUAR'],
      ['ALAMCA001', 'ASSISTANT DIRECTOR, BUREAU OF APPLIED ECONOMICS & STATISTICS, ALIPURDUAR', 'ALIPURDUAR'],
      ['ALAPWD001', 'EXECUTIVE ENGINEER, P.W.D. ALIPURDUAR DIVISION', 'ALIPURDUAR'],
      ['ALDSYA001', 'DISTRICT YOUTH OFFICER, ALIPURDUAR', 'ALIPURDUAR'],
      ['DAEPWR417', 'EXE ENGINEER, P W D(R), NATIONAL HIGHWAY DIVN NO-X, ALIPURDUAR', 'ALIPURDUAR'],
      ['JABFSA001', 'SUB-DIVISIONAL CONTROLLER, FOOD & SUPPLIES, ALIPURDUAR', 'ALIPURDUAR'],
      ['JACAGD512', 'ASSTT DIRECTOR OF AGRICULTURE (ADMN), ALIPURDUAR SUB DIVN', 'ALIPURDUAR'],
      ['JACFRD486', 'DEPUTY FIELD DIRECTOR, BUXA TIGER RESERVE (WEST), ALIPURDUAR COURT', 'ALIPURDUAR'],
      ['JACFRD487', 'DEPUTY FIELD DIRECTOR, BUXA TIGER RESERVE (EAST) DIVISION', 'ALIPURDUAR'],
      ['JACHFA254', 'BLOCK MEDICAL OFFICER OF HEALTH, ALIPURDUAR-II', 'ALIPURDUAR'],
      ['JACHFA255', 'BLOCK MEDICAL OFFICER OF HEALTH, KALCHINI, ALIPURDUAR', 'ALIPURDUAR'],
      ['JACHFA291', 'SUPERINTENDENT, BIRPARA STATE GENERAL HOSPITAL', 'ALIPURDUAR'],
      ['JACIWA412', 'EXE ENGINEER, I & W DTE, ALIPURDUAR IRRIGATION DIVISION', 'ALIPURDUAR'],
      ['JACJDA043', 'ADDL CHIEF JUDICIAL MAGISTRATE, ALIPURDUAR,', 'ALIPURDUAR'],
      ['JACPRA531', 'BLOCK DEVELOPMENT OFFICER, ALIPURDUAR-I, ALIPURDUAR', 'ALIPURDUAR'],
      ['JACPRA536', 'BLOCK DEVELOPMENT OFFICER, FALAKATA', 'ALIPURDUAR'],
      ['JACPWC450', 'EXE ENGINEER, P W D, ALIPURDUAR CONSTRUCTION DIVN', 'ALIPURDUAR'],
      ['ALDHMA001', 'SUPERINTENDENT OF POLICE, ALIPURDUAR', 'ALIPURDUAR']
    ];

    for (const ddo of alipurduarDdos) {
      await conn.query(
        'INSERT INTO ddo_master (PSA_CODE, PSA_NAME, ADDRESS) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE PSA_NAME = VALUES(PSA_NAME), ADDRESS = VALUES(ADDRESS)',
        ddo
      );
    }

    // Seed Pension Cases Table with the official 35 records from Excel
    const [existingCases] = await conn.query('SELECT COUNT(*) as count FROM pension_cases');
    if (existingCases[0].count === 0) {
      console.log('Seeding initial pension cases database from Excel records...');
      const casesSeed = [
        [206, 1, 'ALAAGD001', 'ASSISTANT DIRECTOR OF AGRICULTURAL MARKETING (TRAINING & CANNING), ALIPURDUAR', 'AGRICULTURE', 'NITAI CHANDRA GOPE', 'ORDERLY PEON', '', 'Pen.VII', '1', '1123340853', '1200362873', '2023-12-18', 'CP CASE', 'RETURN'],
        [207, 1, 'ALABCW001', 'PROJECT OFFICER-CUM-DIST-WELFARE OFFICER, BACKARD CLASSES WELFARE & TD,ALIPURDUAR', 'BACKWARD CLASSES WELFARE', 'JAIREN NARJINARY', 'REARER-CUM-MALI', 'podwoapd2014@gmail.com', 'Pen.VII', '3', '1117127075', '1200135026', '2017-07-10', 'FAMILY PENSION ', 'RETURN'],
        [210, 3, 'ALAHFA001', 'SUPERINTENDENT, DISTRICT HOSPITAL, ALIPURDUAR', 'HEALTH & FAMILY WELFARE', 'SWAPNA  CHAKI', 'G.N.M.GR.II', '', 'Pen.VII', '4', '1519175678', '1200317225', '2019-07-15', 'FAMILY PENSION ', 'RETURN'],
        [211, 3, 'ALAHFA001', 'SUPERINTENDENT, DISTRICT HOSPITAL, ALIPURDUAR', 'HEALTH & FAMILY WELFARE', 'CHANARIA  BASFORE', 'SWEEPER', '', 'Pen.VII', '6', '1121291271', '2241444329', '2022-07-08', 'FAMILY PENSION ', 'RETURN'],
        [212, 3, 'ALAHFA001', 'SUPERINTENDENT, DISTRICT HOSPITAL, ALIPURDUAR', 'HEALTH & FAMILY WELFARE', 'KRISHNA  ADHIKARY', 'STAFF NURSE GR-II', '', 'Pen.VII', '1', '1524352353', '1200312678', '2024-07-11', 'SUPERANNUATION PENSION', 'RETURN'],
        [215, 1, 'ALAMCA001', 'ASSISTANT DIRECTOR, BUREAU OF APPLIED ECONOMICS & STATISTICS, ALIPURDUAR', 'PLANNING STATISTICS AND PROGRAM MONITORING', 'SAMANTA  MUNDA', 'MESSENGER PEON', '', 'Pen.VII', '4', '1025367281', '2242405003', '2025-04-08', 'SUPERANNUATION PENSION', 'RETURN'],
        [216, 1, 'ALAPWD001', 'EXECUTIVE ENGINEER, P.W.D. ALIPURDUAR DIVISION', 'PUBLIC WORKS', 'KALIPADA  GHOSH', 'HEAD CLERK', '', 'Pen.VII', '1', '1126389147', '1200236034', '2026-07-01', 'CP CASE', 'RETURN'],
        [218, 1, 'ALDSYA001', 'DISTRICT YOUTH OFFICER, ALIPURDUAR', 'SPORTS & YOUTH SERVICES', 'REKHA  ORAON(CHICK BARAIK)', 'PEON GR-I', '', 'Pen.VII', '4', '1026388337', '2242621460', '2026-07-24', 'SUPERANNUATION PENSION', 'RETURN'],
        [219, 2, 'DAEPWR417', 'EXE ENGINEER, P W D(R), NATIONAL HIGHWAY DIVN NO-X, ALIPURDUAR', 'PUBLIC WORKS (ROADS)', 'PIUSH ORAON', 'ROAD MAZDOOR', 'eenhd10pwd@gmail.com', 'Pen.XIII', '2', '1117120533', '1200213893', '2017-04-21', 'CP CASE', 'RETURN'],
        [220, 2, 'DAEPWR417', 'EXE ENGINEER, P W D(R), NATIONAL HIGHWAY DIVN NO-X, ALIPURDUAR', 'PUBLIC WORKS (ROADS)', 'DEBRAJ PRASAD  MAHALI', 'CHOWKIDAR', 'eenhd10pwd@gmail.com', 'Pen.VII', '4', '1122294562', '2242269369', '2022-03-01', 'FAMILY PENSION ', 'RETURN'],
        [221, 1, 'JABFSA001', 'SUB-DIVISIONAL CONTROLLER, FOOD & SUPPLIES, ALIPURDUAR', 'FOOD & SUPPLY', 'RAKHAL KRISHNA CHOWDHURY', 'CHIEF INSPECTOR', '', 'Pen.VII', '5', '1524346335', '1200135051', '2024-03-15', 'SUPERANNUATION PENSION', 'RETURN'],
        [222, 1, 'JACAGD512', 'ASSTT DIRECTOR OF AGRICULTURE (ADMN), ALIPURDUAR SUB DIVN', 'AGRICULTURE', 'SUBHASH CHANDRA GHOSH', 'KAMDAR', '', 'Pen.VII', '6', '1126383846', '1200134927', '2026-03-27', 'CP CASE', 'RETURN'],
        [223, 4, 'JACFRD486', 'DEPUTY FIELD DIRECTOR, BUXA TIGER RESERVE (WEST), ALIPURDUAR COURT', 'FOREST', 'KIRAN BARDEWA', 'FOREST GUARD', 'dfdbtrw-wb@nic.in', 'Pen.XIII', '1', '1116088613', '1200101084', '2016-04-05', 'CP CASE', 'RETURN'],
        [224, 4, 'JACFRD486', 'DEPUTY FIELD DIRECTOR, BUXA TIGER RESERVE (WEST), ALIPURDUAR COURT', 'FOREST', 'TAPAN KUMAR PAUL', 'UPPER DIVISION CLERK', 'dfdbtrw-wb@nic.in', 'Pen.VII', '5', '1124350277', '1200315352', '2024-05-21', 'FAMILY PENSION ', 'RETURN'],
        [225, 4, 'JACFRD486', 'DEPUTY FIELD DIRECTOR, BUXA TIGER RESERVE (WEST), ALIPURDUAR COURT', 'FOREST', 'GOPAL CHANDRA PALIT', 'HEAD CLERK', 'dfdbtrw-wb@nic.in', 'Pen.VII', '4', '1118152898', '1200329030', '2018-07-06', 'CP CASE', 'RETURN'],
        [226, 4, 'JACFRD486', 'DEPUTY FIELD DIRECTOR, BUXA TIGER RESERVE (WEST), ALIPURDUAR COURT', 'FOREST', 'BIJAY BISWAKARMA', 'BUNGLOW CHOWKIDAR', 'dfdbtrw-wb@nic.in', 'Pen.VII', '1', '1126391800', '2242623578', '2026-08-14', 'FAMILY PENSION ', 'RETURN'],
        [227, 1, 'JACFRD487', 'DEPUTY FIELD DIRECTOR, BUXA TIGER RESERVE (EAST) DIVISION', 'FOREST', 'BELA  DUTTA', 'UPPER DIVISION CLERK', 'dyfdb-wb@nic.in', 'Pen.VII', '1', '1126393118', '1200314280', '2026-08-28', 'CP CASE', 'RETURN'],
        [229, 2, 'JACHFA254', 'BLOCK MEDICAL OFFICER OF HEALTH, ALIPURDUAR-II', 'HEALTH & FAMILY WELFARE', 'SUBENDRA NATH DAS', 'HEALTH ASSISTANT', '', 'Pen.VII', '1', '1518160281', '1200314960', '2018-10-15', 'SUPERANNUATION PENSION', 'RETURN'],
        [231, 2, 'JACHFA254', 'BLOCK MEDICAL OFFICER OF HEALTH, ALIPURDUAR-II', 'HEALTH & FAMILY WELFARE', 'DILIP KUMAR CHAKRABORTY', 'HEALTH ASSISTANT', '', 'Pen.VII', '5', '1126392748', '1200228501', '2026-09-09', 'FAMILY PENSION ', 'RETURN'],
        [232, 3, 'JACHFA255', 'BLOCK MEDICAL OFFICER OF HEALTH, KALCHINI, ALIPURDUAR', 'HEALTH & FAMILY WELFARE', 'TAPAN KUMAR SARKAR', 'HEALTH INSPECTOR (M)', 'bmoh_kalchini@rediffmail.com', 'Pen.VII', '1', '1126391888', '2241440745', '2026-08-19', 'CP CASE', 'RETURN'],
        [233, 3, 'JACHFA255', 'BLOCK MEDICAL OFFICER OF HEALTH, KALCHINI, ALIPURDUAR', 'HEALTH & FAMILY WELFARE', 'ASHA  DAS', 'HEALTH SUPERVISOR (F)', 'bmoh_kalchini@rediffmail.com', 'Pen.XIII', '4', '1116085877', '2241565343', '2016-02-01', 'FAMILY PENSION ', 'RETURN'],
        [234, 3, 'JACHFA255', 'BLOCK MEDICAL OFFICER OF HEALTH, KALCHINI, ALIPURDUAR', 'HEALTH & FAMILY WELFARE', 'MALLIKA  DEY', 'HEALTH ASSISTANT (F)', 'bmoh_kalchini@rediffmail.com', 'Pen.VII', '3', '1018149989', '2241439937', '2018-05-30', 'SPECIAL PENSION', 'RETURN'],
        [236, 2, 'JACHFA291', 'SUPERINTENDENT, BIRPARA STATE GENERAL HOSPITAL', 'HEALTH & FAMILY WELFARE', 'DIPAK KUMAR SARKAR', 'MEDICAL OFFICER', 'birparasgh@gmail.com', 'Pen.X', '4', '1026387459', '2242620924', '2026-09-15', 'SUPERANNUATION PENSION', 'RETURN'],
        [237, 2, 'JACHFA291', 'SUPERINTENDENT, BIRPARA STATE GENERAL HOSPITAL', 'HEALTH & FAMILY WELFARE', 'JHARNA  BISWAS', 'SISTER-IN-CHARGE GR.I(II)', 'birparasgh@gmail.com', 'RRC-III', '1', '1520228344', '2241706597', '2021-09-01', 'SUPERANNUATION PENSION', 'RETURN'],
        [241, 6, 'JACIWA412', 'EXE ENGINEER, I & W DTE, ALIPURDUAR IRRIGATION DIVISION', 'IRRIGATION & WATERWAYS', 'GOBINDA  THAKUR', 'WORK ASSISTANT', 'eeapdid@gmail.com', 'Pen.VII', '5', '1123325918', '2242277888', '2023-04-26', 'FAMILY PENSION ', 'RETURN'],
        [242, 6, 'JACIWA412', 'EXE ENGINEER, I & W DTE, ALIPURDUAR IRRIGATION DIVISION', 'IRRIGATION & WATERWAYS', 'SOMA  MAHATO', 'KHALASI', 'eeapdid@gmail.com', 'Pen.VII', '6', '1021277968', '2242160924', '2021-09-06', 'SUPERANNUATION PENSION', 'RETURN'],
        [243, 6, 'JACIWA412', 'EXE ENGINEER, I & W DTE, ALIPURDUAR IRRIGATION DIVISION', 'IRRIGATION & WATERWAYS', 'MANIKA  GHOSH', 'KHALASI', 'eeapdid@gmail.com', 'Pen.VII', '1', '1126391047', '2242619356', '2026-08-27', 'FAMILY PENSION ', 'RETURN'],
        [244, 6, 'JACIWA412', 'EXE ENGINEER, I & W DTE, ALIPURDUAR IRRIGATION DIVISION', 'IRRIGATION & WATERWAYS', 'BISWAJIT  LASPALI', 'KHALASI', 'eeapdid@gmail.com', 'Pen.VII', '3', '1117128463', '2241799336', '2017-07-21', 'FAMILY PENSION ', 'RETURN'],
        [245, 6, 'JACIWA412', 'EXE ENGINEER, I & W DTE, ALIPURDUAR IRRIGATION DIVISION', 'IRRIGATION & WATERWAYS', 'GAYATRI  DUTTA', 'KHALASI', 'eeapdid@gmail.com', 'Pen.VII', '5', '1126391041', '2241453114', '2026-08-27', 'CP CASE', 'RETURN'],
        [246, 6, 'JACIWA412', 'EXE ENGINEER, I & W DTE, ALIPURDUAR IRRIGATION DIVISION', 'IRRIGATION & WATERWAYS', 'BALARAM  GHOSH', 'KHALASI', 'eeapdid@gmail.com', 'Pen.XIII', '5', '1115072381', '2241566493', '2016-07-08', 'FAMILY PENSION ', 'RETURN'],
        [247, 1, 'JACJDA043', 'ADDL CHIEF JUDICIAL MAGISTRATE, ALIPURDUAR,', 'JUDICIAL', 'PARESH CHANDRA ROY', 'EJLASH PEON', '', 'Pen.VII', '5', '1522314451', '2241930073', '2022-11-11', 'SUPERANNUATION PENSION', 'RETURN'],
        [249, 1, 'JACPRA531', 'BLOCK DEVELOPMENT OFFICER, ALIPURDUAR-I, ALIPURDUAR', 'PANCHAYAT & R.D.', 'ABHIJIT  MALLICK', 'ASSISTANT OPERATOR', '', 'Pen.VII', '1', '1225366160', '2242393953', '2025-03-12', 'FAMILY PENSION ', 'RETURN'],
        [250, 1, 'JACPRA536', 'BLOCK DEVELOPMENT OFFICER, FALAKATA', 'PANCHAYAT & R.D.', 'JAYANTI  ADHIKARI', 'WOMEN DEVELOPMENT OFFICER', '', 'Pen.VII', '1', '1026385660', '2242619925', '2026-07-30', 'SUPERANNUATION PENSION', 'RETURN'],
        [251, 1, 'JACPWC450', 'EXE ENGINEER, P W D, ALIPURDUAR CONSTRUCTION DIVN', 'PUBLIC WORKS CONSTRUCTION', 'SHYAMAL KUMAR SARKAR', 'WORK PEON', '', 'Pen.XIII', '2', '1116106018', '1200156267', '2016-09-12', 'CP CASE', 'RETURN'],
        [263, 1, 'ALDHMA001', 'SUPERINTENDENT OF POLICE, ALIPURDUAR', 'HOME(POLICE)', 'SANKAR ROY', 'SUB INSPECTOR OF POLICE', '', 'PC.III', '4', '1126389216', '2242621993', '2026-06-24', 'FAMILY PENSION ', 'PR']
      ];

      for (const c of casesSeed) {
        await conn.query(
          `INSERT INTO pension_cases (
            csl_no, no_of_cases, psa_code, psa_name, deptt, pnsnr_name, designation, email, secn, chg, app_no, file_id, return_date, pnsn_class, status
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          c
        );
      }
      console.log('Pension cases seeded successfully.');
    }

  } catch (err) {
    console.error('Error initializing tables:', err.message);
  } finally {
    conn.release();
  }
}

// Export a function that queries database, handling errors gracefully
async function query(sql, params) {
  const p = await getPool();
  if (!p) {
    throw new Error('Database pool not initialized. Check connection credentials.');
  }
  return p.query(sql, params);
}

// Run a callback inside a MySQL transaction
async function withTransaction(callback) {
  const p = await getPool();
  if (!p) {
    throw new Error('Database pool not initialized. Check connection credentials.');
  }
  const conn = await p.getConnection();
  try {
    await conn.beginTransaction();
    const result = await callback(conn);
    await conn.commit();
    return result;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

module.exports = {
  query,
  getPool,
  withTransaction
};
