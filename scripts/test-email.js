require("dotenv").config();

const nodemailer = require("nodemailer");
const emailService = require("../services/email.service");
const config = require("../config/config");

async function sendTestEmail(recipientEmail) {
  const transporter = emailService.getTransporter();

  const fromAddress = config.email.from;
  if (!fromAddress) {
    console.error(
      "⚠ No From address is configured. Set the sender name/email on the admin Settings > Email tab first.",
    );
    return false;
  }

  const mailOptions = {
    from: fromAddress,
    to: recipientEmail,
    subject: "Nodemailer Test Email from Portfolio",
    text: "Hello World! Your Nodemailer configuration is working correctly.",
    html: "<h1>Hello World!</h1><p>Your Nodemailer configuration is working correctly.</p>",
  };

  try {
    console.log(`Attempting to send a test email to ${recipientEmail}...`);
    const info = await transporter.sendMail(mailOptions);
    console.log("Email sent successfully!");
    console.log("Message ID:", info.messageId);
    console.log(
      "Preview URL (if using Ethereal/Mailtrap):",
      nodemailer.getTestMessageUrl(info),
    );
    return true;
  } catch (error) {
    console.error("Failed to send email.");
    console.error("Error details:", error);
    return false;
  }
}

const recipient = process.argv[2];

if (!recipient || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) {
  console.error("Please provide a valid recipient email address.");
  console.error("Usage: node test-email.js recipient@example.com");
  process.exit(1);
}

sendTestEmail(recipient).then((sent) => {
  process.exitCode = sent ? 0 : 1;
});
