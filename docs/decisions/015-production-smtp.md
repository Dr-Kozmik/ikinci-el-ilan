> Superseded operationally on 2026-12-17: canonical site `https://kampus360.online`, sender `Kampüs360 <noreply@kampus360.online>`, SMTP `smtp.hostinger.com:465` with TLS and mailbox credentials. Personal `koraycalap.com` receiving mail remains on Stalwart. Resend is retained only as historical context below.

# ADR-015: Dedicated SMTP sender for Kampüs360

Date: 2026-12-16. Status: accepted by owner request.

Production student login codes must leave the Mailpit capture inbox and be sent from
`360@koraycalap.com`. Use Resend SMTP from the application on server2 over
certificate-verified implicit TLS on port 465, with a sending-only API key in
Coolify runtime variables. Full-access setup credentials stay outside the app.
Require explicit production SMTP configuration in Compose. Local SMTP delivery was
accepted by the university provider but reported in junk; the owner chose managed
SMTP delivery. The recipient's exact spam verdict was not available, so this is
not evidence that IP reputation was the sole cause or a guarantee of inbox placement.

Authenticate `koraycalap.com` using Resend's issued DKIM and return-path records.
Disable open/click tracking and require TLS. Keep existing root MX, SPF and personal
mailboxes on Stalwart/server1; do not enable Resend receiving for the root domain.

Local development retains Mailpit. No university allowlist, OTP expiry, attempt limit,
or account verification behavior changes. External student-inbox acceptance must be
checked with an actual authorized recipient; SMTP acceptance alone is insufficient.
