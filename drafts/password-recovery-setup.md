# Password recovery draft

- Supabase Site URL was http://localhost:3000; Redirect URLs empty. Before live release set Site URL to https://crm.modernwaterpurifier.in and allow EXACT redirect https://crm.modernwaterpurifier.in/?reset=password. Keep the previous Pages URL for ordinary login fallback; reset requests are restricted to the canonical domain. The isolated test build uses its existing explicit HTTPS override.
- Uses default implicit recovery flow. The reset route strips the fragment before network calls, keeps the recovery session only in memory, verifies identity with Supabase before update, then requests global signout. No roles or data changed.
- Preview cannot request reset email unless its exact HTTPS origin is explicitly configured as VITE_CRM_RESET_ORIGIN. Test only with isolated project and approved test email. Verify actual mail/link, password change, login and staff permissions before release. Do not reset any real account in testing.
- No production changes made.

## Brevo tracking-safe email code
The real email test proved delivery and SPF/DKIM/DMARC; Brevo rewrites clickable links. Set only the isolated test project Reset Password email template to a link-free body containing {{ .Token }}. The approved app origin shows a code form, checks type recovery and verified identity in an isolated memory-only session, then changes the password and signs out. Never store or log the OTP or use it in a URL. Keep default template in production until the full isolated test and release are approved.

Email OTP length may vary by Supabase project (6–10 digits). Accept complete numeric codes in that range; only Supabase can verify a code. Do not change the provider's OTP length or other OTP flows.
