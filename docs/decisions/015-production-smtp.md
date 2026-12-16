# ADR-015: Dedicated SMTP sender for Kampüs360

Date: 2026-12-16. Status: accepted by owner request.

Production student login codes must leave the Mailpit capture inbox and be sent from
`360@koraycalap.com`. Use a dedicated Stalwart user on server1, authenticated over
certificate-verified implicit TLS on port 465 from the application on server2.
Keep the password in Coolify runtime variables and require explicit production SMTP
configuration in Compose. Reusing the personal mailbox password would couple the
application to personal correspondence; retaining Mailpit would not deliver mail.

Local development retains Mailpit. No university allowlist, OTP expiry, attempt limit,
or account verification behavior changes. External student-inbox acceptance must be
checked with an actual authorized recipient; SMTP acceptance alone is insufficient.
