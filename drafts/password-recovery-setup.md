# Password recovery draft

- Supabase Site URL was http://localhost:3000; Redirect URLs empty. Before live release set Site URL to https://modern-water-purifier-crm.pages.dev and allow EXACT redirect https://modern-water-purifier-crm.pages.dev/?reset=password.
- Uses default implicit recovery flow. The reset route strips the fragment before network calls, keeps the recovery session only in memory, verifies identity with Supabase before update, then requests global signout. No roles or data changed.
- Preview cannot request reset email unless its exact HTTPS origin is explicitly configured as VITE_CRM_RESET_ORIGIN. Test only with isolated project and approved test email. Verify actual mail/link, password change, login and staff permissions before release. Do not reset any real account in testing.
- No production changes made.
