const nodemailer = require('nodemailer');

const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'alexanderolough@gmail.com';

let transporter = null;

function getTransporter() {
  if (transporter) return transporter;
  if (process.env.SMTP_USER && process.env.SMTP_PASS) {
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST || 'smtp.gmail.com',
      port: parseInt(process.env.SMTP_PORT || '587'),
      secure: false,
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS
      }
    });
  }
  return transporter;
}

async function sendEmail({ to, subject, html, text }) {
  const t = getTransporter();
  const payload = {
    from: `"Alex O'Loughlin Booking" <${process.env.SMTP_USER || 'noreply@bookingandmanagementforalex.com'}>`,
    to,
    subject,
    html,
    text: text || html.replace(/<[^>]+>/g, '')
  };

  if (t) {
    try {
      await t.sendMail(payload);
      console.log(`[EMAIL SENT] To: ${to} | Subject: ${subject}`);
      return true;
    } catch (e) {
      console.error('[EMAIL ERROR]', e.message);
      // Fall through to log
    }
  }

  // Always log for development / when SMTP not configured
  console.log('\n========== EMAIL NOTIFICATION ==========');
  console.log('To:', to);
  console.log('Subject:', subject);
  console.log('Body:\n', text || html);
  console.log('========================================\n');
  return false;
}

async function notifyAdminNewBooking(booking, user, pkg) {
  await sendEmail({
    to: ADMIN_EMAIL,
    subject: `[NEW BOOKING REQUEST] #${booking.id} - ${pkg.name}`,
    html: `
      <h2>New Booking Request</h2>
      <p><strong>Booking ID:</strong> #${booking.id}</p>
      <p><strong>Client:</strong> ${user.full_name} (${user.email})</p>
      <p><strong>Package:</strong> ${pkg.name}</p>
      <p><strong>Preferred Date:</strong> ${booking.event_date || 'Flexible'}</p>
      <p><strong>Location:</strong> ${booking.event_location || 'TBD'}</p>
      <p><strong>Payment Method:</strong> ${booking.payment_method}</p>
      <p><strong>Special Requests:</strong> ${booking.special_requests || 'None'}</p>
      <p>Please log in to the admin dashboard to approve or reject.</p>
    `
  });
}

async function notifyClientStatus(booking, user, status, notes = '') {
  await sendEmail({
    to: user.email,
    subject: `Your Booking Request #${booking.id} has been ${status.toUpperCase()}`,
    html: `
      <h2>Booking Update</h2>
      <p>Dear ${user.full_name},</p>
      <p>Your booking request <strong>#${booking.id}</strong> has been <strong>${status}</strong>.</p>
      ${notes ? `<p><strong>Admin notes:</strong> ${notes}</p>` : ''}
      <p>Log in to your client portal for more details.</p>
      <p>Best regards,<br>Alex O'Loughlin Management Team</p>
    `
  });
}

async function notifyNewInquiry(inquiry) {
  await sendEmail({
    to: ADMIN_EMAIL,
    subject: `[NEW INQUIRY] from ${inquiry.name}`,
    html: `
      <h2>New Website Inquiry</h2>
      <p><strong>Name:</strong> ${inquiry.name}</p>
      <p><strong>Email:</strong> ${inquiry.email}</p>
      <p><strong>Phone:</strong> ${inquiry.phone || 'N/A'}</p>
      <p><strong>Message:</strong><br>${inquiry.message}</p>
    `
  });
}

module.exports = { sendEmail, notifyAdminNewBooking, notifyClientStatus, notifyNewInquiry, ADMIN_EMAIL };
