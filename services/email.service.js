const nodemailer = require("nodemailer");
const config = require("../config/config");

let cached = null;

function transportOptions() {
  if (config.email.useSendmail) {
    return { sendmail: true, path: config.email.sendmailPath };
  }
  return {
    host: config.email.host,
    port: config.email.port,
    secure: config.email.port == 465,
    auth: {
      user: config.email.user,
      pass: config.email.pass,
    },
  };
}

function getTransporter() {
  const options = transportOptions();
  const key = JSON.stringify(options);
  if (cached && cached.key === key) return cached.transport;
  if (cached && typeof cached.transport.close === "function")
    cached.transport.close();
  cached = { key, transport: nodemailer.createTransport(options) };
  return cached.transport;
}

function escapeHtml(value) {
  return String(value == null ? "" : value).replace(
    /[&<>"']/g,
    (c) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[c],
  );
}

async function sendContactMessage(contact) {
  const to = config.email.fromEmail;
  if (!to) {
    console.error(
      "Contact message not sent: no site email address configured.",
    );
    return false;
  }

  try {
    const html = `
      <p><strong>Name:</strong> ${escapeHtml(contact.name)}</p>
      <p><strong>Email:</strong> ${escapeHtml(contact.email)}</p>
      <p><strong>Message:</strong></p>
      <p style="white-space:pre-wrap">${escapeHtml(contact.message)}</p>
    `;

    const text =
      `Name: ${contact.name}\n` +
      `Email: ${contact.email}\n\n` +
      `${contact.message}\n`;

    const mailOptions = {
      from: config.email.from,
      to,
      replyTo: contact.email,
      subject: `New contact message from ${contact.name}`,
      text,
      html,
    };

    const mailer = getTransporter();
    await mailer.sendMail(mailOptions);
    console.log("Contact message sent to the site address.");
    return true;
  } catch (error) {
    console.error("Failed to send contact message:", error);
    return false;
  }
}

module.exports = { sendContactMessage, getTransporter };
