# Local administrator login

The administrator email and password are configured locally in the repository
root `.env` file. Use the values of `BOOTSTRAP_ADMIN_EMAIL` and
`BOOTSTRAP_ADMIN_PASSWORD` on the `/login` page at `http://localhost:3001`.

The existing administrator is listed in **Admin → Users** after signing in;
its email can be copied from that page. To view the local bootstrap values,
open the root `.env` from the frontend directory:

```powershell
notepad ..\.env
```

The actual password is intentionally not copied into this document because
Markdown files in the frontend project may be committed or shared. The
database stores a password hash, so an existing password cannot be viewed
from the Admin page or recovered from the database.

If the credentials have not been provisioned, or you need to set a new
password, update the local root `.env` values and run the bootstrap command
from the frontend directory in PowerShell:

```powershell
Set-Location ..\backend
npm run auth:bootstrap-admin
```

The bootstrap command reads the root `.env` and requires
`BOOTSTRAP_ADMIN_PASSWORD` to contain at least 12 characters. Keep `.env`
local; do not commit or share it.
