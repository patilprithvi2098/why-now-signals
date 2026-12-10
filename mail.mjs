// Sends one email from the user's own Gmail, only when they press Send and confirm.
const fail = (status, message) => Object.assign(new Error(message), { status });

export function checkMail({ to, subject, body } = {}) {
  if (!/^[^\s@,;<>]+@[^\s@,;<>]+\.[a-z]{2,}$/i.test(to ?? "")) throw fail(400, "Enter one email address in To.");
  if (!subject?.trim?.() || subject.length > 200 || /[\r\n]/.test(subject)) throw fail(400, "Enter a subject of up to 200 characters.");
  if (!body?.trim?.() || body.length > 5000) throw fail(400, "Write a message of up to 5000 characters.");
  return { to, subject: subject.trim(), text: body };
}

export async function sendMail(input) {
  const message = checkMail(input);
  const user = process.env.GMAIL_USER?.trim();
  const pass = process.env.GMAIL_APP_PASSWORD?.replace(/[\s"']/g, ""); // Google shows it in groups of four
  if (!user || !pass) throw fail(503, "Add GMAIL_USER and GMAIL_APP_PASSWORD to .env.local and restart the server.");
  const { createTransport } = await import("nodemailer");
  const transport = createTransport({ service: "gmail", auth: { user, pass } });
  await transport.sendMail({ from: user, ...message }).catch((e) => {
    console.error(e.message);
    throw fail(502, e.code === "EAUTH" ? "Gmail refused the sign-in. Check the app password." : "Gmail could not send it.");
  });
  return { sent: true, to: message.to, from: user };
}
