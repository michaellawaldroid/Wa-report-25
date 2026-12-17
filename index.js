import "dotenv/config";
import express from "express";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import nodemailer from "nodemailer";
import { parsePhoneNumberFromString } from "libphonenumber-js";

const app = express();
const PORT = Number(process.env.PORT || 3000);
const { GRAPH_API_VERSION: V, WA_PHONE_NUMBER_ID: ID, WA_ACCESS_TOKEN: TOKEN,
  WEBHOOK_VERIFY_TOKEN: VERIFY, META_APP_SECRET: SECRET } = process.env;
const BASE = (process.env.PUBLIC_BASE_URL || "").replace(/\/$/, "");
const REQUIRE_SIGNATURE = (process.env.REQUIRE_WEBHOOK_SIGNATURE ?? "true") === "true";
const CASES = path.resolve(process.env.CASES_FILE || "./data/cases.jsonl");
const sessions = new Map();
const EMAIL_HOST = process.env.SMTP_HOST;
const EMAIL_PORT = Number(process.env.SMTP_PORT || 587);
const EMAIL_USER = process.env.SMTP_USER;
const EMAIL_PASS = process.env.SMTP_PASS;
const REPORT_EMAIL_TO = process.env.REPORT_EMAIL_TO;
const REPORT_EMAIL_VERIFIED = process.env.REPORT_EMAIL_VERIFIED === "true";
const REPORT_EMAIL_SOURCE_URL = process.env.REPORT_EMAIL_SOURCE_URL || "";
const emailConfigured = Boolean(EMAIL_HOST && EMAIL_USER && EMAIL_PASS && REPORT_EMAIL_TO && REPORT_EMAIL_VERIFIED && REPORT_EMAIL_SOURCE_URL.startsWith("https://"));
const mailer = emailConfigured ? nodemailer.createTransport({
  host: EMAIL_HOST, port: EMAIL_PORT, secure: EMAIL_PORT === 465,
  auth: { user: EMAIL_USER, pass: EMAIL_PASS },
  requireTLS: EMAIL_PORT !== 465
}) : null;

for (const [key, value] of Object.entries({ GRAPH_API_VERSION: V, WA_PHONE_NUMBER_ID: ID,
  WA_ACCESS_TOKEN: TOKEN, WEBHOOK_VERIFY_TOKEN: VERIFY, META_APP_SECRET: SECRET, PUBLIC_BASE_URL: BASE })) {
  if (!value || /YOUR_|CREATE_A_LONG/.test(value)) {
    console.error(`Configure ${key} in .env before starting.`);
    process.exit(1);
  }
}
const safeEqual = (a, b) => {
  const x = Buffer.from(a || ""), y = Buffer.from(b || "");
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

app.use(express.json({ limit: "1mb", verify: (req, res, buf) => { req.rawBody = Buffer.from(buf); } }));
app.use("/assets", express.static(path.resolve("assets")));
app.get("/health", (_, res) => res.json({ ok: true, service: "LORD ESCOBAR REPORT AGENCY", mode: "WhatsApp Cloud API" }));
app.get("/webhook", (req, res) => {
  if (req.query["hub.mode"] === "subscribe" && safeEqual(req.query["hub.verify_token"], VERIFY))
    return res.status(200).send(req.query["hub.challenge"]);
  return res.sendStatus(403);
});
app.post("/webhook", (req, res) => {
  if (REQUIRE_SIGNATURE) {
    const sig = req.get("x-hub-signature-256") || "";
    const expected = "sha256=" + crypto.createHmac("sha256", SECRET).update(req.rawBody || Buffer.from("")).digest("hex");
    if (!safeEqual(sig, expected)) return res.sendStatus(401);
  }
  res.sendStatus(200);
  processIncoming(req.body).catch(err => console.error("Webhook processing error:", err.message));
});

async function send(to, text) {
  const response = await fetch(`https://graph.facebook.com/${V}/${ID}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", to, type: "text", text: { preview_url: true, body: text } })
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`WhatsApp API returned ${response.status}: ${JSON.stringify(data)}`);
  return data;
}
function reportingChannels() {
  return `WHATSAPP REPORTING ONLY\n• Report the specific message, chat, group, or contact inside WhatsApp using its Report option. Help Centre: https://faq.whatsapp.com/\n• WhatsApp official contact page: https://www.whatsapp.com/contact/\n\nEMAIL DELIVERY\nAfter .confirm, the bot can send one copy to the single WhatsApp/Meta support email address configured by the operator, but only when the operator has independently verified that address from an official WhatsApp/Meta source. WhatsApp does not publish a general abuse-report email address on its public contact page; do not guess or use unofficial addresses. SMTP acceptance does not prove WhatsApp received or reviewed the report.`;
}
const menu = `♛ LORD ESCOBAR REPORT AGENCY ♛\n\n.menu — Show menu\n.ping — Check bot\n.report — Prepare a factual abuse report\n.confirm — Approve the report preview\n.cancel — Cancel intake or discard a draft\n\nThe bot prepares one report at a time. After .confirm it sends one email only to the single operator-configured, verified recipient. It never mass-reports or repeats submissions.`;
async function showMenu(to) { return send(to, menu); }
async function save(record) {
  await fs.mkdir(path.dirname(CASES), { recursive: true });
  await fs.appendFile(CASES, JSON.stringify(record) + "\n", { mode: 0o600 });
}
function reference() { return "LE-" + Date.now() + "-" + crypto.randomBytes(2).toString("hex").toUpperCase(); }
function makeLetter(record) {
  return `Subject: Request for review of a suspected WhatsApp policy violation\n\nHello WhatsApp Support Team,\n\nI am submitting a good-faith report concerning the WhatsApp account/number ${record.reportedNumber}. The concern selected is: ${record.category}.\n\nFactual summary supplied by the reporter:\n${record.description}\n\nI cannot independently determine whether a violation occurred. I respectfully ask WhatsApp to review the account and the relevant information available through its reporting process, and to take any action it considers appropriate under its policies and applicable law.\n\nReport reference: ${record.reference}\n\nThank you for reviewing this report.\n\nRegards,\nThe reporting user`;
}
async function processIncoming(payload) {
  for (const entry of payload.entry || [])
    for (const change of entry.changes || [])
      for (const message of change.value?.messages || [])
        if (message.type === "text" && message.text?.body)
          await handle(message.from, message.text.body.trim());
}
async function handle(from, raw) {
  const command = raw.toLowerCase();
  let state = sessions.get(from);
  if (command === ".menu") { sessions.delete(from); return showMenu(from); }
  if (command === ".ping") return send(from, "PONG ✓\nLORD ESCOBAR REPORT AGENCY is online.");
  if (command === ".report") {
    sessions.set(from, { step: "number" });
    return send(from, "REPORT INTAKE\nEnter the reported WhatsApp number in international format, e.g. +2348012345678. Report only a genuine concern. Do not send or upload explicit material.");
  }
  if (command === ".cancel") { sessions.delete(from); return send(from, "Intake or draft cancelled. Nothing was submitted. Send .menu for options."); }
  if (command === ".confirm") {
    if (!state || state.step !== "preview" || !state.record)
      return send(from, "There is no report preview awaiting approval. Send .report to prepare one.");
    const record = state.record;
    if (record.confirmationProcessed) return send(from, `This report has already been processed. Reference: ${record.reference}`);
    record.confirmationProcessed = true;
    record.approvedAt = new Date().toISOString();
    record.status = "Approved; email delivery not configured";
    // Persist the one-time confirmation marker before attempting delivery to prevent repeat sends.
    await save(record);
    sessions.delete(from);
    let delivery = "EMAIL NOT SENT\nAutomatic email is not configured. The letter is included below for manual submission through WhatsApp in-app reporting.";
    if (emailConfigured) {
      try {
        record.status = "Approved; email sending started";
        await save({ reference: record.reference, event: "email_send_started", at: new Date().toISOString(), recipient: REPORT_EMAIL_TO });
        const result = await mailer.sendMail({
          from: EMAIL_USER,
          to: REPORT_EMAIL_TO,
          subject: `WhatsApp safety report ${record.reference}`,
          text: `${record.letter}\n\nSubmitted by the reporting user through an automated reporting assistant. Please assess independently.\n\nReport reference: ${record.reference}`
        });
        record.status = "Email accepted by configured SMTP server; recipient/platform action not confirmed";
        record.emailMessageId = result.messageId;
        record.emailSentAt = new Date().toISOString();
        await save(record);
        delivery = `EMAIL ACCEPTED BY MAIL SERVER ✓\nRecipient: ${REPORT_EMAIL_TO}\nMessage ID: ${result.messageId || "Not supplied"}\nThis confirms SMTP acceptance only, not receipt by WhatsApp or action on the report.`;
      } catch (error) {
        record.status = "Approved; email delivery failed; automatic retry disabled to prevent duplicate reports";
        record.emailError = String(error.message).slice(0, 500);
        await save(record);
        delivery = `EMAIL DELIVERY FAILED ✗\n${record.emailError}\nNo automatic retry was made. Use the official channels below if you still wish to submit the report.`;
      }
    }
    return send(from, `REPORT PROCESSED\nReference: ${record.reference}\n\n${delivery}\n\n${record.letter}\n\n${reportingChannels()}\n\nDo not attach, forward, download, or repost suspected child sexual abuse material. Do not submit duplicate or knowingly false reports.`);
  }
  if (!state) return send(from, "Unknown command. Send .menu.");

  if (state.step === "number") {
    const parsed = parsePhoneNumberFromString(raw);
    if (!parsed?.isValid()) return send(from, "That number does not look valid. Include + and the country code, e.g. +2348012345678.");
    state.number = parsed.number;
    state.step = "category";
    return send(from, "Choose the concern:\n1 — Suspected child sexual exploitation/abuse\n2 — Suspected illegal drug promotion\n3 — Both concerns\n4 — Other suspected policy violation");
  }
  if (state.step === "category") {
    const categories = {
      "1": "Suspected child sexual exploitation or abuse",
      "2": "Suspected promotion or advertising of illegal drugs",
      "3": "Suspected child sexual exploitation/abuse and illegal drug promotion",
      "4": "Other suspected WhatsApp policy violation"
    };
    if (!categories[raw]) return send(from, "Reply with a number from 1 to 4.");
    state.category = categories[raw];
    state.step = "details";
    return send(from, "Describe the concern in plain, factual, non-graphic language (at least 20 characters). Include only relevant dates, message context, and where it appeared. Do NOT upload, forward, download, quote, or describe explicit material, and do not include unrelated private information.");
  }
  if (state.step === "details") {
    if (raw.length < 20) return send(from, "Please add a little more factual context (at least 20 characters). Keep it non-graphic and do not include explicit material.");
    const record = {
      reference: reference(), createdAt: new Date().toISOString(), submittedBy: from,
      reportedNumber: state.number, category: state.category,
      description: raw.slice(0, 1800), status: "Preview — awaiting user's confirmation"
    };
    record.letter = makeLetter(record);
    state.record = record;
    state.step = "preview";
    return send(from, `REPORT PREVIEW — NOT SUBMITTED\nReference: ${record.reference}\nReported account: ${record.reportedNumber}\nConcern: ${record.category}\n\n${record.letter}\n\nReview the letter carefully. If it is accurate and you want to proceed, reply .confirm. To discard it, reply .cancel.\n\n${reportingChannels()}\n\nOn .confirm, the bot sends one email only if the operator has configured an SMTP account and a recipient verified from an official source. Otherwise it returns the final copy and official reporting links.`);
  }
}
app.listen(PORT, () => console.log(`LORD ESCOBAR REPORT AGENCY listening on ${PORT}`));
