# Local Windows deployment

Run the setup steps in README first. For automatic startup, create a Windows Task Scheduler task triggered at the current user's logon. Set the executable to the full path of the installed `node.exe`, arguments to `server.js`, and working directory to this project's absolute path. Use the normal user account and prevent duplicate instances. Do not reuse another computer's exported task. Verify `/api/health` after restart. A browser shortcut to `http://127.0.0.1:3000` can open the portal.

Back up the database through Settings. Store a verified copy outside the computer. See `scripts/recovery.mjs` for the recovery utility; stop the server before restoring and test with a disposable database first.

The portfolio source excludes the original Windows installer and customer-specific launch scripts. No security policy changes are required or recommended.
