# LORD ESCOBAR REPORT AGENCY — WhatsApp Cloud API Bot

This project prepares a single factual abuse-report letter, shows the full preview, and waits for the user to reply `.confirm` or `.cancel`. Confirmation records approval and can send one email to a single operator-configured recipient if that address has been independently verified from an official WhatsApp/Meta source. It also provides WhatsApp in-app reporting and the official WhatsApp contact page. WhatsApp's public contact page does not list a general abuse-report email address, so no address is invented or hard-coded.

## Requirements
- Node.js 20+
- A Meta Developer app with the WhatsApp product / Cloud API configured
- A WhatsApp Business phone number and access token
- A public HTTPS URL for the webhook

This is the official WhatsApp Business Cloud API integration. It does not pair a personal WhatsApp account by QR code.

## Setup
1. Extract this ZIP and open a terminal in the project folder.
2. Run `npm install`.
3. Copy `.env.example` to `.env` and fill in the Meta WhatsApp Cloud API values.
4. Run `npm start`.
5. Configure the webhook callback URL as `https://YOUR-DOMAIN/webhook`, use the same `WEBHOOK_VERIFY_TOKEN`, and subscribe to the `messages` webhook field.
6. Keep the access token and app secret private.

## Commands and workflow
- `.menu` — show commands
- `.ping` — check bot
- `.report` — begin intake
- `.confirm` — approve the displayed preview
- `.cancel` — discard an intake or draft

The intake asks for the reported account, a concern category, and a short factual summary. The bot then generates a professional letter and displays it in full. The draft remains pending until the user confirms it. Confirmation sends one email only when SMTP is configured and the operator has verified the recipient; otherwise the bot returns the approved text for manual WhatsApp reporting.

## WhatsApp reporting routes only
The bot displays only these WhatsApp routes:
- Report the specific message, chat, group, or contact using WhatsApp's in-app Report option.
- WhatsApp Help Centre: https://faq.whatsapp.com/
- WhatsApp official contact page: https://www.whatsapp.com/contact/ .

No police, cybercrime, drug-agency, or other third-party reporting channels are included. The bot does not automatically submit WhatsApp web forms. It can send one email to the single operator-configured recipient only if that address has been independently verified from an official WhatsApp/Meta source. Do not treat SMTP acceptance as proof that WhatsApp received or acted on a report.

## Safety and accuracy
- Submit only genuine, good-faith reports; allegations are described as suspected, not proven.
- No bulk, duplicate, retaliatory, or automated mass reporting.
- For suspected child sexual abuse material, never download, forward, repost, attach, or reproduce it. Include only necessary non-explicit context and report through the in-app process.
- The bot stores case records locally in `data/cases.jsonl`. Protect this file, restrict access, and retain data only as long as necessary.
- WhatsApp alone decides whether any enforcement action is warranted.


## Optional one-recipient email delivery

After the user reviews the preview and sends `.confirm`, the bot can send the letter once to the single `REPORT_EMAIL_TO` address configured by the operator. Email delivery requires SMTP settings and all of the following: `REPORT_EMAIL_VERIFIED=true`, a recipient address, and an HTTPS `REPORT_EMAIL_SOURCE_URL` identifying the official source where the operator independently verified that recipient. This project does not supply or guess a WhatsApp abuse-report email address. The verification flag is an operator attestation, not an automatic validation by WhatsApp or Meta.

If SMTP is not configured, the bot returns the letter and WhatsApp in-app reporting instructions. If delivery fails, the bot records the failure and does not automatically retry, to avoid duplicate reports. An SMTP success means only that the configured mail server accepted the message; it does not prove WhatsApp received, reviewed, or acted on it. The bot sends no attachments and must never be used to forward or store suspected child sexual abuse material.


## Free hosting on Render (testing)
1. Create a GitHub account and a new private repository. Upload the extracted project files (do not upload `.env`, access tokens, SMTP passwords, or other secrets).
2. Create a free account at https://render.com/ and choose **New → Web Service**.
3. Connect the GitHub repository. Choose **Node** if prompted. Set Build Command to `npm install` and Start Command to `npm start`. Choose the **Free** instance.
4. After deployment, copy the Render URL (for example, `https://your-service.onrender.com`). Set `PUBLIC_BASE_URL` to that URL in Render's Environment settings.
5. Add the Meta/WhatsApp environment variables from `.env.example` in Render's Environment settings. Never paste secrets into source files or public GitHub repositories.
6. In the Meta Developer dashboard, configure the WhatsApp webhook callback as `https://YOUR-RENDER-URL/webhook`, enter the same `WEBHOOK_VERIFY_TOKEN`, and subscribe to the `messages` field.
7. Open `https://YOUR-RENDER-URL/health`; it should return a small JSON health response. Then test `.ping` and `.report` with a permitted test number.

**Render free-tier caveats:** Free web services sleep after 15 minutes without inbound traffic and can take about a minute to wake. Their local filesystem is ephemeral, so the local `data/cases.jsonl` log can be lost on restarts/redeploys. Render also blocks outbound SMTP ports 25, 465, and 587, so the optional Nodemailer SMTP delivery in this project will not work from Render Free. The bot can still run and show the official reporting routes; for email sending on Render, the code would need an HTTPS email API integration. Render describes its free tier as suitable for testing/hobby projects, not production. See https://render.com/docs/free .
