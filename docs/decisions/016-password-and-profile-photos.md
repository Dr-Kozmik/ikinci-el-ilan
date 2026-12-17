# ADR-016 — One-time campus verification, passwords and profile photos

Date: 2026-12-17. Status: accepted, requested by the owner.

## Decision
Registration at `/kayit` verifies the exact `ogr.akdeniz.edu.tr` student address with a short-lived, single-use OTP. After verification the member supplies a masked name, optional department, avatar and a password of 10–128 characters. Passwords are handled and hashed by Better Auth; they are never placed in browser storage. `/giris` uses email and password without sending another email. Existing OTP members can verify once to create their first password without replacing their profile or listings. Once a credential exists, registration OTP cannot be used as an alternate sign-in method. Direct email/password sign-up remains disabled.

`/sifremi-unuttum` sends a purpose-specific recovery OTP only to an existing verified, unbanned campus account. `/dogrula?purpose=reset` accepts the recovery code and new password. Successful recovery revokes existing sessions and the old password. Address/IP throttles, resend cooldown, origin enforcement, hashed verification codes and generic account-existence responses remain mandatory. The public API is explicitly allowlisted; all other Better Auth endpoints stay closed. Existing sessions remain usable during rollout.

Profile photos are optional and replace the previous prohibition in ADR-013. Animal avatars remain the fallback and full names remain masked. Photos use private S3 storage, server-side image decoding and WebP re-encoding without EXIF/GPS metadata. Every new or replaced profile photo starts PENDING; only the owner and campus moderators can read it until approved. Approved photos are visible only to authenticated members of the same campus. Versioned URLs reject replaced photos; no public bucket or arbitrary image URLs. Moderator decisions are recorded in the append-only audit log. Review them at `/yonetim/fotograflar`, including a separate profile-photo section.

Listings retain up to six moderated images. Multi-selection checks the remaining quota and per-file size before sending. Sequential uploads show progress; a failed batch refreshes the successfully saved images and preserves its draft. Existing listing-photo moderation is unchanged.

## Alternatives and limits
Continuing OTP on every login was rejected because it makes routine access depend on school mailbox spam filtering. Password recovery still depends on email delivery; changing authentication does not solve Microsoft's phishing false positives. No promise of inbox placement is made. The additive photo migration preserves existing profile, account and listing rows. There is no payment, shipping or student-document collection.

## Verification
See `docs/evidence/PASSWORD_FLOW.md` for executed checks and any remaining limits. Future deployments must use the Hostinger runtime settings and canonical `https://kampus360.online` URL; SMTP credentials stay outside git.
