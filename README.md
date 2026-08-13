# Alex O'Loughlin Official Booking & Management Portal

Professional dark-elegant website for managing personal appearances and fan meet-and-greets.

## Features

- **Public site**: Home, About (biography), Packages, Booking request form, Inquiry form
- **Client portal**: Login / Register, view personal booking status
- **Admin dashboard**: Stats, approve/reject bookings, mark payments, manage inquiries, view activity logs, packages overview
- **Real SQLite database** (via sql.js – pure JS, no native compilation needed)
- **Email notifications** (Nodemailer – configure SMTP or it logs to console)
- **Payment methods**: Bitcoin + Bank Transfer (manual confirmation by admin)
- **Language switcher** ready (EN primary)
- **JWT authentication** with role-based access (admin / client)

## Quick Start

```bash
cd alex-oloughlin-booking
npm install
cp .env.example .env
# Edit .env if you want real email / custom secrets
node db/init.js          # Initialize database + seed admin + packages
npm start                # Starts on http://localhost:3000
```

### Default Admin Login
- **Email**: alexanderolough@gmail.com
- **Password**: AdminSecure2026!

**Change the password immediately after first login** (or update the seed in `db/init.js`).

## Project Structure

```
alex-oloughlin-booking/
├── server.js              # Main Express server + API
├── db/init.js             # Database schema + seeding
├── utils/db.js            # SQLite helpers
├── utils/email.js         # Email notifications
├── middleware/auth.js     # JWT auth
├── views/                 # HTML pages
├── public/css/style.css   # Dark elegant theme
├── public/js/app.js       # Shared frontend helpers
└── .env.example
```

## Environment Variables

See `.env.example`. Important ones:
- `JWT_SECRET` – long random string
- `ADMIN_EMAIL` – receives notifications
- `SMTP_*` – for real emails (optional; falls back to console)
- `BITCOIN_WALLET` / `BANK_DETAILS` – shown to clients after approval

## Deployment (Custom Server)

1. Upload the folder to your VPS
2. `npm install --production`
3. Set environment variables
4. Run with PM2: `pm2 start server.js --name alex-booking`
5. Point your domain (e.g. bookingandmanagementforalex.com) to the server and put Nginx/Caddy in front for HTTPS.

## Notes

- All bookings require **admin approval** before any payment should be sent.
- This is a complete working foundation. You can extend with calendar availability, Stripe, richer i18n, image uploads, etc.
- Logo is a clean monogram ("AO") – replace `public/images/` or the CSS `.logo-mark` with a custom design if desired.
