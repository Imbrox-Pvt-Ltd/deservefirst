# Launching the blog release on a server

Follow the steps in order. Each one ends with something to see before you go on.
Allow half a day, most of it waiting for DNS and the email provider.

The examples use two made-up domains. Replace them everywhere with your own:

| In this guide | What it is |
|---|---|
| `admin.example.com` | Where you and your writers sign in |
| `example-shops.com` | The domain blogs live under: `my-blog.example-shops.com` |
| `static.example-shops.com` | Where uploaded pictures come from |

**Buy a separate domain for the blogs.** Do not use `blogs.example.com` beside
`admin.example.com`. A theme can hold somebody else's JavaScript, and browsers
trust everything under one domain a little more than they should.

`static` works as a name because no blog can be called that. `assets` does too.

## 1. What you need

- **A server** with Linux (this guide uses Ubuntu or Debian), 4 GB of memory and
  20 GB of free disk, more if people will upload videos. Building needs the memory, and so do busy
  moments: the API alone can take more than 1.2 GB while many people upload.
- **Node.js 22**, version 22.17 or later. Not 23 or 24.
- **MariaDB 11** or MySQL 8. The release is tested on MariaDB 11.7.
- **nginx**, and a TLS certificate for the three names below.
- **An email provider** that gives you an SMTP server, a user name and a
  password. It will also give you DNS records (SPF, DKIM): add them, or your
  emails land in spam.
- **Somewhere else for backups**: another machine or a storage bucket.

You do **not** need Redis. Older notes and `REDIS_URL` mention it, and nothing in
this release uses it.

**Run one copy of each program.** Two copies of the API would each send the
scheduled work, and each would count sign-in attempts on its own.

## 2. Names and certificates

Add these DNS records, all pointing at the server's address:

```
admin.example.com            A   203.0.113.20
example-shops.com            A   203.0.113.20
*.example-shops.com          A   203.0.113.20
```

The star covers every blog and `static`. A certificate for a star has to be
proved through DNS, so use a certbot plugin for your DNS provider, or
`--manual`, which does not renew by itself:

```
sudo certbot certonly --nginx -d admin.example.com
sudo certbot certonly --dns-<provider> -d example-shops.com -d '*.example-shops.com'
```

*See:* `sudo certbot certificates` lists both.

## 3. A user, folders and the code

```
sudo adduser --system --group --home /srv/blog blog
sudo mkdir -p /srv/blog/releases /etc/blog /var/lib/blog/{files,themes,waiting} /var/backups/blog
sudo chown -R blog:blog /srv/blog /var/lib/blog
sudo chmod 700 /var/backups/blog
sudo corepack enable
```

Every release gets a folder of its own, and `current` points at the one in use.
What people write and upload lives in `/var/lib/blog`, so replacing the code
never touches it. Use the address of your repository and the name of the release:

```
sudo -u blog -H bash
cd /srv/blog/releases
git clone <repository> 1
cd 1
git checkout <release>
pnpm install --frozen-lockfile
pnpm build
ln -sfn /srv/blog/releases/1 /srv/blog/current
exit
```

*See:* `pnpm build` ends without an error, and `/srv/blog/current/apps/web/.next`
exists.

## 4. The database

Make a password and write it down for the next step:

```
openssl rand -hex 24
```

Then open the database as its administrator (`sudo mariadb`) and run:

```sql
CREATE DATABASE blog CHARACTER SET utf8mb4;
CREATE USER 'blog'@'127.0.0.1' IDENTIFIED BY '<database password>';
GRANT ALL ON blog.* TO 'blog'@'127.0.0.1';
-- An empty place to practise restoring a backup. The blog itself never opens it.
GRANT ALL ON blog_restore.* TO 'blog'@'127.0.0.1';
```

(On a server with MySQL the programs are called `mysql` and `mysqldump`; with
MariaDB, `mariadb` and `mariadb-dump`. Use the pair you have, in step 10 too.)

### A database on another machine

Skip this when the database is on this server. Otherwise everything the blog
stores crosses a network, so choose the first of these that you can have:

1. **An encrypted connection, with the certificate checked.** Copy the
   certificate of the authority that signed the database's certificate to
   `/etc/blog/database-ca.pem` (a hosting company offers it for download), let
   the user `blog` read it, and write the machine by the name in its certificate,
   not by its number:

   ```
   DATABASE_URL=mysql://blog:<database password>@db.example.com:3306/blog?tls=/etc/blog/database-ca.pem
   ```

   `?tls=system` instead uses the authorities this server trusts already. If the
   name or the authority is wrong, the API does not start and says which.
2. **A private network** that only your own machines are on. MariaDB works
   there as it is. MySQL 8 does not: choose the first way, or read the third.
3. **MySQL 8 without encryption**, only on such a private network, with
   `?allowPublicKeyRetrieval=true` at the end. **Warning:** anybody who gets
   between the two machines can then pretend to be the database and learn its
   password. Without this ending the API refuses to start and names the choice.

The API keeps up to 27 connections to it: 11 of its own and 4 for each of the
four threads that make pages. That fits the usual limit of 151. `platform doctor`
compares the two and says so when yours allows too few.

*See:* `mariadb -h 127.0.0.1 -u blog -p blog` asks for the password and opens.

## 5. The settings

One file holds them all, for both programs. Create `/etc/blog/platform.env`:

<!-- launch:settings -->
```
# The database. The password in it may hold letters and digits only; anything
# else would need percent-encoding.
DATABASE_URL=mysql://blog:<database password>@127.0.0.1:3306/blog

# Signs sessions, private links and waiting emails. Make it with:
#   openssl rand -hex 32
# Changing it later signs everybody out and loses emails still waiting.
SESSION_SECRET=<session secret>

# Two ports nobody outside the server can reach. nginx is the way in.
API_PORT=4000
WEB_PORT=5200
API_URL=http://127.0.0.1:4000

# nginx and the admin are both on this machine, and may say who a visitor is.
TRUSTED_PROXIES=127.0.0.1

# The names people use.
WEB_PUBLIC_URL=https://admin.example.com
DF_ADMIN_ORIGIN=https://admin.example.com
DF_STOREFRONT_HOST=example-shops.com
STORAGE_PUBLIC_URL=https://static.example-shops.com
# Names that are not a blog. Keep the two for this machine.
DF_PLATFORM_HOSTS=localhost,127.0.0.1,static.example-shops.com
# What somebody is told when they connect a domain of their own (step 11).
DF_DOMAIN_CNAME=example-shops.com
DF_DOMAIN_IPV4=203.0.113.20
# Your own site, and who a stranger or a suspended blog may write to. Shown on the
# page of an address with no blog. Without them that page has no links.
DF_PUBLIC_SITE_URL=https://example.com
DF_SUPPORT_EMAIL=help@example.com

# Where uploads and installed themes are kept. Outside the code's folder.
STORAGE_ROOT=/var/lib/blog/files
DF_THEME_ROOT=/var/lib/blog/themes
# Where a video waits while it arrives. The service in step 7 may write nowhere
# else, so without this line no video can be uploaded.
STORAGE_SPOOL_DIR=/var/lib/blog/waiting
# The most one video may be, in bytes. nginx has the same limit in step 8.
STORAGE_MAX_VIDEO_BYTES=1073741824

# Browsers refuse scripts a theme does not own.
DF_CSP_ENFORCE=true

# Email, as your provider gave it to you. For port 465 use SMTP_TLS=implicit.
SMTP_HOST=smtp.example.net
SMTP_PORT=587
SMTP_TLS=starttls
SMTP_USERNAME=<smtp user name>
SMTP_PASSWORD=<smtp password>
MAIL_FROM_EMAIL=no-reply@example.com
MAIL_FROM_NAME="My Blog"
```

Leave `NODE_ENV` and `HOST` out. Without them both programs run in production
mode and only this server can reach their ports.

Only the service may read the file:

```
sudo chown root:blog /etc/blog/platform.env
sudo chmod 640 /etc/blog/platform.env
```

From here on, `P` in a command stands for this. Define it once in each terminal:

```
P() { (cd /srv/blog/current && sudo -u blog node --env-file=/etc/blog/platform.env tools/platform-cli/bin/platform.mjs "$@"); }
```

*See:* `P doctor` prints a list. It changes nothing and never prints a password,
so you can show it to somebody who helps you. At this point it should have one
thing to fix, "Migrations: Not applied", and warnings that the programs and
addresses do not answer yet.

## 6. Create the tables

```
P migrate
P module:states
```

*See:* `migrate` names each file it applied, and `P doctor` has nothing left to
fix. `module:states` shows what blogs can use: `content`, `files` and
`storefront`, with `platform` and `auth` that everything needs.

**Leave the rest off.** Selling, apps and advertising are there and are not part
of this launch. If you want one later, `P module:enable <name>` turns it on for
everybody, and `P module:disable <name> --reason="..."` hides it again without
losing anything. An operator can do the same at `/platform/modules`, and can
give a module to a few chosen blogs first.

Never run `P seed` or `P db:sync` here. They are for a developer's machine, and
`seed` makes accounts whose password anybody can read.

## 7. Keep the two programs running

`/etc/systemd/system/blog-api.service`:

```ini
[Unit]
Description=Blog API and public sites
After=network-online.target mariadb.service
Wants=network-online.target

[Service]
User=blog
WorkingDirectory=/srv/blog/current
ExecStart=/usr/bin/env node --max-old-space-size=1024 --env-file=/etc/blog/platform.env apps/api/dist/main.js
Restart=always
RestartSec=3
TimeoutStopSec=30
MemoryMax=2000M
NoNewPrivileges=true
ProtectSystem=strict
ReadWritePaths=/var/lib/blog

[Install]
WantedBy=multi-user.target
```

`/etc/systemd/system/blog-admin.service`:

```ini
[Unit]
Description=Blog admin
After=blog-api.service

[Service]
User=blog
WorkingDirectory=/srv/blog/current/apps/web
ExecStart=/usr/bin/env node --env-file=/etc/blog/platform.env start.mjs
Restart=always
RestartSec=3
TimeoutStopSec=30

[Install]
WantedBy=multi-user.target
```

```
sudo systemctl daemon-reload
sudo systemctl enable --now blog-api blog-admin
```

*See:* `curl http://127.0.0.1:4000/health` answers `{"status":"ok",...}`, and
`curl -I http://127.0.0.1:5200/lookup` answers `200`.

**Memory of the API.** It rests at 100 to 300 MB. Two heavy moments, measured on
macOS and not on Linux: 944 MB while many pictures were uploaded, and 1,245 MB
with five themes of 43 MB at once. Plan for the whole process, not for the
JavaScript heap: with the five themes the heap stayed at 44 MB, because a file
being uploaded is held outside it. So `--max-old-space-size` does not limit
uploads; `MemoryMax` does. It ends and restarts the API before that can take
the memory of the database. 2000M is a limit and not a reservation, and it is
for a server with 4 GB: the other 2 GB are for the admin, the database, nginx
and the system. This guide gives those no limit of their own; if you set a
larger `innodb_buffer_pool_size` than the 128 MB it starts with, count that in.
Linux may need more or less than macOS, so after the first large uploads look at
the real figure: `systemctl show blog-api -p MemoryPeak`, or `-p MemoryCurrent`
where the system is too old to know the peak. If
`journalctl -u blog-api` names `oom-kill`, give the server more memory and raise
`MemoryMax`.

After changing a setting: `sudo systemctl restart blog-api blog-admin`. Visitors
get an error for the few seconds that takes.

A stop takes a second or two when nobody is busy, and never more than 25. New
requests are refused at once, and nginx answers 502 for them. Pages, uploads and
jobs under way get 15 seconds to finish; then they are cut off, and nothing of
them is kept half-written. That is why `TimeoutStopSec` is 30: less, and systemd
ends the API before it has closed its database connections. A large video takes
longer than 15 seconds to arrive, whatever nginx allows, so update when nobody is
uploading. If the API had to leave by force, `journalctl -u blog-api` says what it
was waiting for, on a line with `[stop]`.

The admin is two processes. They stop together, within 20 seconds, and if one
fails the other ends too, so any supervisor that restarts `start.mjs` is enough.
Give both services 30 seconds to stop, whichever supervisor you use.

## 8. nginx

`/etc/nginx/conf.d/blog.conf`:

```nginx
# Said by nginx itself, so nothing a visitor writes in these is believed.
proxy_set_header Host              $host;
proxy_set_header X-Forwarded-For   $proxy_add_x_forwarded_for;
proxy_set_header X-Forwarded-Proto $scheme;
proxy_set_header X-Forwarded-Host  $host;
proxy_http_version 1.1;

server {
    listen 80 default_server;
    return 301 https://$host$request_uri;
}

# The admin.
server {
    listen 443 ssl;
    server_name admin.example.com;
    ssl_certificate     /etc/letsencrypt/live/admin.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/admin.example.com/privkey.pem;

    # Browsers then use https only for this name, for a year, and cannot be talked
    # out of it. Add it when the certificate has renewed by itself once.
    add_header Strict-Transport-Security "max-age=31536000" always;

    # A picture may be 20 MB, a theme 50 MB and a video 1 GB. nginx allows 1 MB
    # unless told. Lower it, with STORAGE_MAX_VIDEO_BYTES, if you want no videos.
    client_max_body_size 1100m;
    # The API is stricter with whoever sends: it hangs up after 20 seconds of
    # silence, or when less than 16 KB a second arrives for a minute. The last
    # one is how long storing a large file may take once it has arrived.
    client_body_timeout 120s;
    proxy_send_timeout  120s;
    proxy_read_timeout  600s;

    location / {
        proxy_pass http://127.0.0.1:5200;
        # Uploads pass through as they arrive. Collected here first, a slow
        # sender would fill this server's disk, and the API could not hang up.
        proxy_request_buffering off;
    }
}

# Every blog.
server {
    listen 443 ssl;
    server_name example-shops.com *.example-shops.com;
    ssl_certificate     /etc/letsencrypt/live/example-shops.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/example-shops.com/privkey.pem;

    # Comments and forms only.
    client_max_body_size 1m;
    location / { proxy_pass http://127.0.0.1:4000; }
}

# Uploaded pictures, and nothing else of the API.
server {
    listen 443 ssl;
    server_name static.example-shops.com;
    ssl_certificate     /etc/letsencrypt/live/example-shops.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/example-shops.com/privkey.pem;

    location /files/ {
        limit_except GET { deny all; }
        # nginx tidies an address before it chooses a location, and passes on what
        # was asked. Both have to begin here, or `..` leads to the rest of the API.
        if ($request_uri !~ ^/files/) { return 404; }
        proxy_pass http://127.0.0.1:4000;
    }
    location / { return 404; }
}
```

**When many upload at once**, the API takes 4 files at a time from one account, 6
for one blog and 16 in all. Beyond that it answers 429 or 503 and says when to
try again, and the upload screen does so by itself for up to 15 minutes. Leave
these two answers as they are: no `error_page` for them and no
`proxy_intercept_errors`.

If you add a `proxy_set_header` inside a `server` or `location`, nginx forgets
the ones at the top for that place: repeat them there.

The admin itself forbids every other site to show it in a frame. Do not take that
header (`Content-Security-Policy: frame-ancestors 'none'`) away in nginx. The
blogs have no `Strict-Transport-Security` here on purpose: a domain somebody
connects in step 11 is theirs, and may have to work without https again.

Until you close it in step 9, **anybody who can open the admin can make an
account and a blog**. To let only your own addresses reach the admin at all, put
this inside its `location /`:

```nginx
        allow 198.51.100.7;
        deny all;
```

Then `sudo nginx -t && sudo systemctl reload nginx`. In the firewall, open ports
22, 80 and 443 only.

*See:* `P doctor` now says "answers" for the admin, blog and file addresses.

## 9. The first operator and the first post

```
P mail:test you@example.com
P operator:create you@example.com --name="Your Name"
```

1. The test email arrives. If it does not, the command says which setting to check.
2. The second command prints a link that works once, for 30 minutes. Open it and
   choose a password. For a new link, run the command again. The name is what
   readers see on your posts. You can change it at `/account`; a post already
   written keeps the old name until you choose its author again.
   Then decide who may create an account: at `/platform/users`, the button
   **New accounts: anyone** closes sign-up to everybody without an invitation.
   Invitations and `operator:create` keep working.
3. Sign in at `https://admin.example.com`, open `/create-store` and make the
   blog. Its address will be `https://<handle>.example-shops.com`.
4. **Content, Blog posts, Add blog post.** Write something, add a picture, set it
   to Visible and save.
5. A new blog is private. **Online Store, Preferences, Open store** lets everybody in.

Every blog starts with the theme Folio. For another, use **Online Store, Themes,
Upload ZIP file**. The file must be smaller than 50 MB. Unpacked, it may hold
100 MB and 5,000 files, none over 20 MB.

*See:* open the blog's address in a private window, where you are not signed in.
The post is there with its picture, and the address bar shows a lock.

Turn on two-step sign-in for the operator at `/account/security`.

## 10. Backups, and a restore you have tried

Three things together are a backup: the database, `/var/lib/blog`, and
`/etc/blog/platform.env`. Without the settings file's `SESSION_SECRET`, everybody
signs in again and emails that were waiting are lost.

Put the database password in `/etc/blog/backup.cnf` (`sudo chmod 600` it):

```ini
[client]
host=127.0.0.1
user=blog
password=<database password>
```

`/usr/local/bin/blog-backup` (`sudo chmod 755` it). The database goes first, so
that every file it names is already there when the files are copied:

<!-- launch:backup -->
```bash
#!/bin/bash
set -euo pipefail
umask 077
to=/var/backups/blog/$(date -u +%Y-%m-%dT%H%M%SZ)
mkdir -p "$to.partial"
mysqldump --defaults-extra-file=/etc/blog/backup.cnf --single-transaction --quick \
  --no-tablespaces --default-character-set=utf8mb4 blog | gzip > "$to.partial/database.sql.gz"
tar -czf "$to.partial/files.tar.gz" --exclude=./waiting -C /var/lib/blog .
cp /etc/blog/platform.env "$to.partial/platform.env"
# Only a finished backup gets the plain name.
mv "$to.partial" "$to"
# Two weeks of them.
find /var/backups/blog -mindepth 1 -maxdepth 1 -type d -mtime +14 -exec rm -rf {} +
echo "$to"
```

Run it every night from `/etc/cron.d/blog-backup`:

```
15 3 * * * root /usr/local/bin/blog-backup
```

**Copy the folder to another machine as well.** It holds passwords, so encrypt it
or send it only where you trust. A backup on the server is lost with the server.

### Try the restore now, and every few months

This builds a second copy beside the real one and touches nothing of it. As root,
with `B` set to the backup to try:

<!-- launch:restore -->
```bash
set -euo pipefail
R=/srv/blog/restore-test
mkdir -p "$R/data"
mysql --defaults-extra-file=/etc/blog/backup.cnf \
  -e 'DROP DATABASE IF EXISTS blog_restore; CREATE DATABASE blog_restore CHARACTER SET utf8mb4'
gunzip -c "$B/database.sql.gz" | mysql --defaults-extra-file=/etc/blog/backup.cnf blog_restore
tar -xzf "$B/files.tar.gz" -C "$R/data"
# The copy's own settings: another database, other folders, another port, and no email.
sed -e 's#^\(DATABASE_URL=.*\)/blog\([?].*\)\{0,1\}$#\1/blog_restore\2#' -e "s#=/var/lib/blog/#=$R/data/#" \
  -e 's#^API_PORT=.*#API_PORT=4100#' -e '/^SMTP_/d' "$B/platform.env" > "$R/platform.env"
echo 'MAIL_TRANSPORT=disabled' >> "$R/platform.env"
grep -qE '^DATABASE_URL=.*/blog_restore([?]|$)' "$R/platform.env"
chown -R blog:blog "$R" && chmod 600 "$R/platform.env"
```

Email is off in the copy on purpose: it would send again whatever was waiting.
Start it, and read a post from it by name. Put your blog's own name in place of
`my-blog`: it is the first part of its address, and may end in a few letters that
were added to make it unique.

```
cd /srv/blog/current
sudo -u blog node --env-file=/srv/blog/restore-test/platform.env apps/api/dist/main.js &
curl -H 'Host: my-blog.example-shops.com' http://127.0.0.1:4100/
```

*See:* the page of your blog, from the backup. Then stop the copy with `kill %1`
and remove both halves of it. The database is a full copy of everything, email
addresses included:

```
rm -rf /srv/blog/restore-test
mysql --defaults-extra-file=/etc/blog/backup.cnf -e 'DROP DATABASE blog_restore'
```

**When it is real**, on a new server: do steps 1 to 5, using the
`platform.env` from the backup. Load `database.sql.gz` into the empty `blog`
database, unpack `files.tar.gz` into `/var/lib/blog`, run
`sudo chown -R blog:blog /var/lib/blog`, and go on at step 7. On the same server,
stop both programs first, and drop and create `blog` before loading.

## 11. A blog on a domain of its own (optional)

Under Settings, Domains, the owner is told which DNS record to add. The server
also needs a certificate for that name and an nginx `server` block like "Every
blog" with it in `server_name`. That part is by hand for each domain.

## 12. Updating

Read the release's notes first. Then, with the new release's number for `2`:

1. Put the code in `/srv/blog/releases/2` and build it, as in step 3, **without**
   the `ln` line. The running blog does not notice.
2. Ask the new code what it would need. It changes nothing:
   ```
   cd /srv/blog/releases/2
   sudo -u blog node --env-file=/etc/blog/platform.env tools/platform-cli/bin/platform.mjs doctor
   ```
   Write down whether it says "Migrations: Not applied".
3. `sudo systemctl stop blog-admin blog-api`, then `sudo blog-backup`. In this
   order, so that nothing is written after the backup.
4. `sudo ln -sfn /srv/blog/releases/2 /srv/blog/current`
5. `P migrate`, then `sudo systemctl start blog-api blog-admin`
6. `P doctor`, and look at a post and the admin.

If this release was running before this guide existed, read
[UPGRADE.md](parity/fleet/cms-release/UPGRADE.md) first: its first update has steps
of its own.

Keep the release before it, and the backup, until you are sure.

## 13. Going back

**If no migration ran** (step 2 above did not name one), the old code still fits:

```
sudo ln -sfn /srv/blog/releases/1 /srv/blog/current
sudo systemctl restart blog-api blog-admin
```

**If one did**, the old code does not know the new tables. Stop both programs,
restore the database from the backup made in step 3 as "When it is real"
describes, point `current` back, and start. Whatever was written since the
update is lost, so decide quickly. `P doctor` says "The database is newer than
this code" if you forget the database.

## 14. Watching it

| Question | Where to look |
|---|---|
| Is it up? | Have a monitoring service open a blog's home page every minute. It needs nginx, the API and the database. `/health` on port 4000 says only that the API runs. |
| Is everything set up right? | `P doctor`. It ends with an error code when something needs fixing, so a script can run it. |
| What went wrong? | `sudo journalctl -u blog-api -u blog-admin --since "1 hour ago"` |
| Who may sign up? | `P doctor`, on the line "New accounts" |
| Who visited? | `/var/log/nginx/access.log` |
| Does email work? | `P mail:test you@example.com` |
| Is the disk filling? | `df -h`. Uploads, backups and old releases grow. |

In the logs, `[error]` is a request that failed on our side, with the number the
API's answer carries as `requestId`. When the database refused something, the line
names its code, the table and the statement, with `?` for every value: what
people wrote, their addresses and password hashes are not in it. `Failed to start`
names the setting that is wrong. `Refused a POST` in the admin's log means
`WEB_PUBLIC_URL` is not the address people use.

**Somebody chose "start fresh" and wants their blog back.** A person who never
confirmed their email address is asked, when they follow a link from us, whether
to keep what is in the account or start fresh. Starting fresh closes the earlier
account with its blogs in it. There is no button to undo that, so do it by hand,
and only when you are sure who is asking: whoever you give a blog to can read
and change everything in it. Ask for something only its writer knows, by phone or
in person, and make a backup first (step 9). Then, in `sudo mariadb blog`, with
their address for `writer@example.com`:

```sql
SELECT u.id, u.status, u.created_at, s.name AS blog, s.handle
FROM users u
LEFT JOIN memberships m ON m.user_id = u.id AND m.status = 'active' AND m.deleted_at IS NULL
LEFT JOIN stores s ON s.id = m.store_id
WHERE u.email = 'writer@example.com'
   OR (u.status = 'closed' AND u.secondary_email = 'writer@example.com');
```

The `closed` row is the earlier account, the `active` one is theirs now. Put both
ids in below. If they already work in the same company with the new account, end
that access under Settings, Users first.

<!-- launch:hand-over -->
```sql
START TRANSACTION;
UPDATE memberships SET user_id = '<their id now>', invited_by = NULL
WHERE user_id = '<closed id>' AND status = 'active' AND deleted_at IS NULL;
UPDATE role_assignments SET user_id = '<their id now>' WHERE user_id = '<closed id>';
COMMIT;
```

*See:* after signing out and in again, they find the blog. Go through Settings,
Users and Apps with them: whoever had access before still has it. A partner
account is not moved by this.

### When an organization has locked itself out

An organization can require two-step sign-in, and can say which addresses its
people and apps may come from. Nobody can save a rule that shuts them out
themselves, but an office gets a new address, or the one administrator loses a
phone. An operator lets them in again; no organization's rule keeps an operator
out of the operator pages.

1. Make sure who is asking, by a way you knew before: anybody can write that
   they are locked out.
2. Open Stores in the operator pages, and any store of that organization.
3. Choose "Lift security rules" and give the reason. Two-step sign-in is no
   longer required and every network policy is off, in all its stores, at once.
   The policies are kept, for the organization to correct and switch on again.

What was done, by whom and why is in the store's history, and the organization
sees in its own activity that the platform did it.

Address rules need `TRUSTED_PROXIES` (step 5). Without it everybody seems to come
from the admin's own server, and no such rule can be switched on. Taken away
later, it locks people out: every address is then the proxy's.

An agency's own rule goes with its people into its clients' stores. Somebody it
keeps out there needs the agency's rule lifted, in a store of the agency, and not
the client's.

### When somebody has lost their phone

They log in with one of their recovery codes. At `/account/security` a second one
turns two-step sign-in off, and it can be set up again on the new phone. The
password alone does neither, also where they are still logged in.

**Without the phone and without a recovery code there is no way back in**: a new
password does not turn two-step sign-in off, and an operator cannot either. Tell
people to keep the codes somewhere else than on the phone. For an administrator,
have a second one.

## 15. Before you tell anybody

- [ ] `P doctor` has nothing to fix, and you have read each warning.
- [ ] A post with a picture opens in a private window, on a phone too.
- [ ] `/signup` on the admin says what you chose: a form, or "by invitation".
- [ ] `http://` leads to `https://`.
- [ ] "Forgot password" sends an email that arrives, and its link works.
- [ ] A comment appears, or waits for you, as the blog's settings say.
- [ ] Your privacy page says it, if posts show pictures or videos from other sites:
      those sites see who reads the post, and can change what is shown.
- [ ] `https://static.example-shops.com/` answers 404.
- [ ] From another machine, `http://203.0.113.20:4000` and `:5200` do not answer.
- [ ] After `sudo reboot`, everything comes back by itself.
- [ ] Last night's backup exists, a copy is elsewhere, and you have restored one.
