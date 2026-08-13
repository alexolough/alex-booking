require('dotenv').config();
const express = require('express');
const path = require('path');
const cookieParser = require('cookie-parser');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { getDb, query, run } = require('./utils/db');
const { authRequired, adminRequired, optionalAuth, JWT_SECRET } = require('./middleware/auth');
const { notifyAdminNewBooking, notifyClientStatus, notifyNewInquiry } = require('./utils/email');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());
app.use(express.static(path.join(__dirname, 'public')));

// Serve HTML pages
app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'views', 'index.html')));
app.get('/about', (req, res) => res.sendFile(path.join(__dirname, 'views', 'about.html')));
app.get('/packages', (req, res) => res.sendFile(path.join(__dirname, 'views', 'packages.html')));
app.get('/book', (req, res) => res.sendFile(path.join(__dirname, 'views', 'book.html')));
app.get('/login', (req, res) => res.sendFile(path.join(__dirname, 'views', 'login.html')));
app.get('/register', (req, res) => res.sendFile(path.join(__dirname, 'views', 'register.html')));
app.get('/client', (req, res) => res.sendFile(path.join(__dirname, 'views', 'client-dashboard.html')));
app.get('/admin', (req, res) => res.sendFile(path.join(__dirname, 'views', 'admin-dashboard.html')));

// ========== AUTH ROUTES ==========
app.post('/api/register', async (req, res) => {
  try {
    const { email, password, full_name, phone, preferred_language } = req.body;
    if (!email || !password || !full_name) {
      return res.status(400).json({ error: 'Email, password and full name are required' });
    }
    const db = await getDb();
    const existing = query(db, 'SELECT id FROM users WHERE email = ?', [email.toLowerCase()]);
    if (existing.length) return res.status(400).json({ error: 'Email already registered' });

    const hashed = bcrypt.hashSync(password, 10);
    run(db, 'INSERT INTO users (email, password, full_name, phone, preferred_language, role) VALUES (?, ?, ?, ?, ?, ?)',
      [email.toLowerCase(), hashed, full_name, phone || null, preferred_language || 'en', 'client']);
    
    res.json({ success: true, message: 'Registration successful. Please log in.' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Registration failed' });
  }
});

app.post('/api/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    const db = await getDb();
    const users = query(db, 'SELECT * FROM users WHERE email = ?', [email.toLowerCase()]);
    if (!users.length) return res.status(401).json({ error: 'Invalid credentials' });

    const user = users[0];
    if (!bcrypt.compareSync(password, user.password)) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    const token = jwt.sign(
      { id: user.id, email: user.email, role: user.role, full_name: user.full_name },
      JWT_SECRET,
      { expiresIn: '7d' }
    );

    res.cookie('token', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      maxAge: 7 * 24 * 60 * 60 * 1000,
      sameSite: 'lax'
    });

    // Log activity
    run(db, 'INSERT INTO activity_logs (user_id, action, details) VALUES (?, ?, ?)',
      [user.id, 'login', `User logged in`]);

    res.json({
      success: true,
      user: { id: user.id, email: user.email, full_name: user.full_name, role: user.role }
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Login failed' });
  }
});

app.post('/api/logout', (req, res) => {
  res.clearCookie('token');
  res.json({ success: true });
});

app.get('/api/me', authRequired, async (req, res) => {
  const db = await getDb();
  const users = query(db, 'SELECT id, email, full_name, role, phone, preferred_language FROM users WHERE id = ?', [req.user.id]);
  if (!users.length) return res.status(404).json({ error: 'User not found' });
  res.json({ user: users[0] });
});

// ========== PUBLIC API ==========
app.get('/api/packages', async (req, res) => {
  const db = await getDb();
  const packages = query(db, 'SELECT * FROM packages WHERE is_active = 1 ORDER BY price_usd ASC');
  res.json({ packages });
});

app.post('/api/inquiry', async (req, res) => {
  try {
    const { name, email, phone, message } = req.body;
    if (!name || !email || !message) return res.status(400).json({ error: 'Name, email and message required' });
    const db = await getDb();
    const result = run(db, 'INSERT INTO inquiries (name, email, phone, message) VALUES (?, ?, ?, ?)',
      [name, email, phone || null, message]);
    const inquiry = { id: result.lastInsertRowid, name, email, phone, message };
    await notifyNewInquiry(inquiry);
    res.json({ success: true, message: 'Inquiry submitted. We will respond shortly.' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Failed to submit inquiry' });
  }
});

// ========== CLIENT BOOKING ==========
app.post('/api/bookings', authRequired, async (req, res) => {
  try {
    const { package_id, event_date, event_location, special_requests, payment_method } = req.body;
    if (!package_id || !payment_method) {
      return res.status(400).json({ error: 'Package and payment method are required' });
    }
    if (!['bitcoin', 'bank_transfer'].includes(payment_method)) {
      return res.status(400).json({ error: 'Invalid payment method. Use bitcoin or bank_transfer' });
    }

    const db = await getDb();
    const pkgs = query(db, 'SELECT * FROM packages WHERE id = ? AND is_active = 1', [package_id]);
    if (!pkgs.length) return res.status(404).json({ error: 'Package not found' });

    const result = run(db,
      `INSERT INTO bookings (user_id, package_id, event_date, event_location, special_requests, payment_method, status, payment_status)
       VALUES (?, ?, ?, ?, ?, ?, 'pending', 'pending')`,
      [req.user.id, package_id, event_date || null, event_location || null, special_requests || null, payment_method]
    );

    const bookingId = result.lastInsertRowid;
    const booking = query(db, 'SELECT * FROM bookings WHERE id = ?', [bookingId])[0];
    const user = query(db, 'SELECT * FROM users WHERE id = ?', [req.user.id])[0];

    await notifyAdminNewBooking(booking, user, pkgs[0]);

    run(db, 'INSERT INTO activity_logs (user_id, action, details) VALUES (?, ?, ?)',
      [req.user.id, 'booking_created', `Booking #${bookingId} created`]);

    res.json({
      success: true,
      booking_id: bookingId,
      message: 'Booking request submitted. Awaiting admin approval.',
      payment_info: payment_method === 'bitcoin'
        ? { method: 'Bitcoin', wallet: process.env.BITCOIN_WALLET || 'bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh', note: 'Send exact USD equivalent. Include booking ID in memo if possible.' }
        : { method: 'Bank Transfer', details: process.env.BANK_DETAILS || 'Contact admin for bank details after approval.', note: 'Transfer after approval confirmation.' }
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Failed to create booking' });
  }
});

app.get('/api/my-bookings', authRequired, async (req, res) => {
  const db = await getDb();
  const bookings = query(db, `
    SELECT b.*, p.name as package_name, p.price_usd, p.duration_minutes
    FROM bookings b
    JOIN packages p ON b.package_id = p.id
    WHERE b.user_id = ?
    ORDER BY b.created_at DESC
  `, [req.user.id]);
  res.json({ bookings });
});

// ========== ADMIN ROUTES ==========
app.get('/api/admin/stats', adminRequired, async (req, res) => {
  const db = await getDb();
  const stats = {
    total_bookings: query(db, 'SELECT COUNT(*) as c FROM bookings')[0]?.c || 0,
    pending_bookings: query(db, "SELECT COUNT(*) as c FROM bookings WHERE status = 'pending'")[0]?.c || 0,
    approved_bookings: query(db, "SELECT COUNT(*) as c FROM bookings WHERE status = 'approved'")[0]?.c || 0,
    total_clients: query(db, "SELECT COUNT(*) as c FROM users WHERE role = 'client'")[0]?.c || 0,
    new_inquiries: query(db, "SELECT COUNT(*) as c FROM inquiries WHERE status = 'new'")[0]?.c || 0,
    total_revenue_potential: query(db, "SELECT COALESCE(SUM(p.price_usd),0) as s FROM bookings b JOIN packages p ON b.package_id = p.id WHERE b.status = 'approved'")[0]?.s || 0
  };
  res.json({ stats });
});

app.get('/api/admin/bookings', adminRequired, async (req, res) => {
  const db = await getDb();
  const bookings = query(db, `
    SELECT b.*, u.full_name, u.email, u.phone, p.name as package_name, p.price_usd
    FROM bookings b
    JOIN users u ON b.user_id = u.id
    JOIN packages p ON b.package_id = p.id
    ORDER BY b.created_at DESC
  `);
  res.json({ bookings });
});

app.patch('/api/admin/bookings/:id', adminRequired, async (req, res) => {
  try {
    const { status, payment_status, admin_notes } = req.body;
    const db = await getDb();
    const bookings = query(db, 'SELECT * FROM bookings WHERE id = ?', [req.params.id]);
    if (!bookings.length) return res.status(404).json({ error: 'Booking not found' });

    const booking = bookings[0];
    const updates = [];
    const params = [];

    if (status) { updates.push('status = ?'); params.push(status); }
    if (payment_status) { updates.push('payment_status = ?'); params.push(payment_status); }
    if (admin_notes !== undefined) { updates.push('admin_notes = ?'); params.push(admin_notes); }
    updates.push('updated_at = CURRENT_TIMESTAMP');
    params.push(req.params.id);

    run(db, `UPDATE bookings SET ${updates.join(', ')} WHERE id = ?`, params);

    // Notify client on status change
    if (status && status !== booking.status) {
      const user = query(db, 'SELECT * FROM users WHERE id = ?', [booking.user_id])[0];
      await notifyClientStatus({ id: booking.id }, user, status, admin_notes || '');
    }

    run(db, 'INSERT INTO activity_logs (user_id, action, details) VALUES (?, ?, ?)',
      [req.user.id, 'booking_updated', `Booking #${req.params.id} set to ${status || payment_status}`]);

    res.json({ success: true });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Update failed' });
  }
});

app.get('/api/admin/inquiries', adminRequired, async (req, res) => {
  const db = await getDb();
  const inquiries = query(db, 'SELECT * FROM inquiries ORDER BY created_at DESC');
  res.json({ inquiries });
});

app.patch('/api/admin/inquiries/:id', adminRequired, async (req, res) => {
  const { status } = req.body;
  const db = await getDb();
  run(db, 'UPDATE inquiries SET status = ? WHERE id = ?', [status || 'read', req.params.id]);
  res.json({ success: true });
});

app.get('/api/admin/packages', adminRequired, async (req, res) => {
  const db = await getDb();
  const packages = query(db, 'SELECT * FROM packages ORDER BY price_usd ASC');
  res.json({ packages });
});

app.post('/api/admin/packages', adminRequired, async (req, res) => {
  const { name, description, duration_minutes, price_usd, max_guests } = req.body;
  const db = await getDb();
  run(db, 'INSERT INTO packages (name, description, duration_minutes, price_usd, max_guests) VALUES (?, ?, ?, ?, ?)',
    [name, description, duration_minutes || 30, price_usd, max_guests || 1]);
  res.json({ success: true });
});

app.patch('/api/admin/packages/:id', adminRequired, async (req, res) => {
  const { name, description, duration_minutes, price_usd, max_guests, is_active } = req.body;
  const db = await getDb();
  const updates = [];
  const params = [];
  if (name) { updates.push('name = ?'); params.push(name); }
  if (description !== undefined) { updates.push('description = ?'); params.push(description); }
  if (duration_minutes) { updates.push('duration_minutes = ?'); params.push(duration_minutes); }
  if (price_usd) { updates.push('price_usd = ?'); params.push(price_usd); }
  if (max_guests) { updates.push('max_guests = ?'); params.push(max_guests); }
  if (is_active !== undefined) { updates.push('is_active = ?'); params.push(is_active ? 1 : 0); }
  params.push(req.params.id);
  run(db, `UPDATE packages SET ${updates.join(', ')} WHERE id = ?`, params);
  res.json({ success: true });
});

app.get('/api/admin/users', adminRequired, async (req, res) => {
  const db = await getDb();
  const users = query(db, 'SELECT id, email, full_name, role, phone, preferred_language, created_at FROM users ORDER BY created_at DESC');
  res.json({ users });
});

app.get('/api/admin/logs', adminRequired, async (req, res) => {
  const db = await getDb();
  const logs = query(db, `
    SELECT l.*, u.full_name, u.email
    FROM activity_logs l
    LEFT JOIN users u ON l.user_id = u.id
    ORDER BY l.created_at DESC LIMIT 100
  `);
  res.json({ logs });
});

// Start
async function start() {
  // Ensure DB exists
  try {
    await getDb();
    console.log('Database ready.');
  } catch (e) {
    console.log('Initializing database...');
    require('./db/init.js');
  }

  app.listen(PORT, () => {
    console.log(`\n========================================`);
    console.log(`  Alex O'Loughlin Booking Portal`);
    console.log(`  Running at http://localhost:${PORT}`);
    console.log(`========================================`);
    console.log(`  Admin login: alexanderolough@gmail.com`);
    console.log(`  Default password: AdminSecure2026!`);
    console.log(`  (Change immediately after first login)`);
    console.log(`========================================\n`);
  });
}

start();
