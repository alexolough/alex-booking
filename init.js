const initSqlJs = require('sql.js');
const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');

const DB_PATH = path.join(__dirname, 'database.sqlite');

async function init() {
  const SQL = await initSqlJs();
  let db;

  if (fs.existsSync(DB_PATH)) {
    const buffer = fs.readFileSync(DB_PATH);
    db = new SQL.Database(buffer);
    console.log('Database already exists. Skipping full init.');
  } else {
    db = new SQL.Database();
    console.log('Creating new database...');
  }

  // Users table
  db.run(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT UNIQUE NOT NULL,
      password TEXT NOT NULL,
      full_name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'client',
      phone TEXT,
      preferred_language TEXT DEFAULT 'en',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // Packages
  db.run(`
    CREATE TABLE IF NOT EXISTS packages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      description TEXT,
      duration_minutes INTEGER,
      price_usd REAL,
      max_guests INTEGER DEFAULT 1,
      is_active INTEGER DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // Bookings
  db.run(`
    CREATE TABLE IF NOT EXISTS bookings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      package_id INTEGER,
      event_date TEXT,
      event_location TEXT,
      special_requests TEXT,
      payment_method TEXT,
      payment_status TEXT DEFAULT 'pending',
      status TEXT DEFAULT 'pending',
      admin_notes TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id),
      FOREIGN KEY (package_id) REFERENCES packages(id)
    )
  `);

  // Inquiries / Logs
  db.run(`
    CREATE TABLE IF NOT EXISTS inquiries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT,
      email TEXT,
      phone TEXT,
      message TEXT,
      source TEXT DEFAULT 'website',
      status TEXT DEFAULT 'new',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // Activity logs
  db.run(`
    CREATE TABLE IF NOT EXISTS activity_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      action TEXT,
      details TEXT,
      ip_address TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // Seed admin
  const adminEmail = 'alexanderolough@gmail.com';
  const existing = db.exec(`SELECT id FROM users WHERE email = '${adminEmail}'`);
  if (!existing.length || !existing[0].values.length) {
    const hashed = bcrypt.hashSync('AdminSecure2026!', 10);
    db.run(
      `INSERT INTO users (email, password, full_name, role) VALUES (?, ?, ?, ?)`,
      [adminEmail, hashed, "Alex O'Loughlin Admin", 'admin']
    );
    console.log('Admin user created: alexanderolough@gmail.com / AdminSecure2026!');
  }

  // Seed packages
  const packages = db.exec('SELECT COUNT(*) as c FROM packages');
  const count = packages[0]?.values[0][0] || 0;
  if (count === 0) {
    const pkgs = [
      ['VIP Private Meet & Greet', 'Exclusive 1-on-1 private meet and greet with photo opportunity and signed memorabilia. Perfect for true fans.', 30, 2500, 2],
      ['Premium Fan Experience', 'Small group session (up to 5 guests) with Q&A, group photo, and individual autographs.', 45, 1500, 5],
      ['Personal Appearance - Corporate', 'Professional appearance at corporate events, conferences or brand activations. Includes short speech/Q&A.', 60, 15000, 50],
      ['Charity / Special Event Appearance', 'Appearance at charity galas or special community events (negotiable for causes close to heart).', 45, 8000, 100],
      ['Virtual Meet & Greet', 'Private video call session. Ideal for international fans.', 20, 800, 1]
    ];
    pkgs.forEach(p => {
      db.run(
        `INSERT INTO packages (name, description, duration_minutes, price_usd, max_guests) VALUES (?, ?, ?, ?, ?)`,
        p
      );
    });
    console.log('Sample packages seeded.');
  }

  // Save DB
  const data = db.export();
  const buffer = Buffer.from(data);
  fs.writeFileSync(DB_PATH, buffer);
  console.log('Database initialized and saved to', DB_PATH);
  db.close();
}

init().catch(console.error);
