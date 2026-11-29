# Email authentication

Every page is behind an authentication gate: **sign up → confirm email → log in**.

## Current setup (Supabase project vrdxrbryognzqbjnlndr)

- Credentials are stored by Supabase Auth (`auth.users`, bcrypt-hashed). Keys come from `web/app/.env`.
- **Confirm email** is ON and new sign-ups are allowed (Authentication → Sign In / Providers).
- **Redirect URLs** allowed: `http://localhost:5173/**` (npm run dev), `http://localhost:8080/**` (Docker),
  `http://localhost:4173/**` (vite preview). Add your production domain here when you deploy.
- The project uses Supabase's **default email sender and templates**, so the sign-up email contains a
  **"Confirm your mail" link** (not a 6-digit code). Clicking it verifies the email and returns the user to
  the app's login screen, where they log in.
- The default sender is rate-limited to a few emails per hour: fine for testing, not for real users.

## Optional: 6-digit codes and higher email limits

1. Authentication → Emails → SMTP Settings: set up custom SMTP (e.g. Resend, Brevo, SendGrid, Gmail app password).
2. Authentication → Emails → Templates: add `{{ .Token }}` to **Confirm sign up** and **Reset password**.
3. The app already supports codes: users click "Got a 6-digit code instead?" on the verify screen.

## Offline / no configuration (local mode)

Without Supabase keys, accounts are stored only in this browser (PBKDF2-hashed) and the verification
code is shown in an on-screen "Local inbox". Development and demos only.
