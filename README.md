# Travel Horizon — fresh MERN starter
Requires Node 20+ and a new MongoDB database. No previous project required.
1. Install MongoDB Community and start its service, or create a new Atlas project/cluster/database named travel_fresh. For Atlas create a database user and allow your IP, then use its connection URI.
2. Open server in VS Code terminal. Run `npm install`, `Copy-Item .env.example .env` (PowerShell). Edit .env: set a unique JWT secret, admin email/password and Mongo URI. Never commit .env.
3. Run `npm run seed` then `npm run dev`.
4. In a second terminal open client, run `npm install` then `npm run dev`. Open http://localhost:5174.
5. Register a customer, browse departures, reserve with dummy ID files, test admin login. Configure separate Razorpay test keys to test checkout.

Implemented starter: password/JWT auth, single seeded admin, departure creation/listing, traveler-specific uploads, booking list, pending reservation and cancellation before order creation, Razorpay order and capture verification. Do not use real IDs or live payments: uploads are local private files with MIME-only checks, seat checks are not atomic, payment expiry/reconciliation and document cleanup are incomplete. OTP, password reset, refunds, reviews, notifications, invoices, package editing and production hardening are not implemented. Dependencies and end-to-end behavior have not been tested here. Backend syntax checked only. Use a new database and test credentials.
