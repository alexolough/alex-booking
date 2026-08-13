const initSqlJs = require('sql.js');
const fs = require('fs');
const path = require('path');

const DB_PATH = path.join(__dirname, '../db/database.sqlite');
let SQL = null;
let dbInstance = null;

async function getDb() {
  if (dbInstance) return dbInstance;
  if (!SQL) SQL = await initSqlJs();

  if (fs.existsSync(DB_PATH)) {
    const buffer = fs.readFileSync(DB_PATH);
    dbInstance = new SQL.Database(buffer);
  } else {
    // Auto init if missing
    require('../db/init.js');
    // Wait a bit then reload (simple approach)
    await new Promise(r => setTimeout(r, 500));
    if (fs.existsSync(DB_PATH)) {
      const buffer = fs.readFileSync(DB_PATH);
      dbInstance = new SQL.Database(buffer);
    } else {
      dbInstance = new SQL.Database();
    }
  }
  return dbInstance;
}

function saveDb(db) {
  const data = db.export();
  fs.writeFileSync(DB_PATH, Buffer.from(data));
}

function query(db, sql, params = []) {
  try {
    const stmt = db.prepare(sql);
    stmt.bind(params);
    const results = [];
    while (stmt.step()) {
      results.push(stmt.getAsObject());
    }
    stmt.free();
    return results;
  } catch (e) {
    console.error('Query error:', e.message, sql);
    return [];
  }
}

function run(db, sql, params = []) {
  try {
    db.run(sql, params);
    saveDb(db);
    return { lastInsertRowid: db.exec('SELECT last_insert_rowid()')[0]?.values[0][0] };
  } catch (e) {
    console.error('Run error:', e.message, sql);
    throw e;
  }
}

module.exports = { getDb, saveDb, query, run };
