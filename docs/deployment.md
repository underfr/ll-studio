# Deployment

How LL Studio is checked, built and run in production: the continuous integration (issue #37), the production stack (issue #36) and the procedure to install, update and restore it on a server (issue #38).

Day-to-day operations that do not depend on the environment, such as creating the administrator account, are described in [operations.md](operations.md).

## Production architecture

```mermaid
flowchart LR
    visitor([Browser]) -- "80 / 443" --> traefik

    subgraph server [Debian server, Docker]
        traefik["traefik<br/>TLS, redirect to HTTPS,<br/>security headers"]

        subgraph edge [network edge]
            frontend["frontend<br/>Nuxt server, SSR"]
            nginx["nginx<br/>public/ and photos"]
        end

        subgraph backend [network backend, internal]
            php["php<br/>Symfony, API Platform"]
            database[("database<br/>MySQL 8.4")]
        end

        traefik -- "DOMAIN" --> frontend
        traefik -- "api.DOMAIN" --> nginx
        frontend -- "SSR calls" --> nginx
        nginx -- "FastCGI" --> php
        php --> database
    end
```

| Container | Image | Role | Data |
|---|---|---|---|
| `traefik` | `traefik:v3.8` | Only container that publishes ports (80, 443). Obtains and renews the Let's Encrypt certificates, redirects HTTP to HTTPS, routes by host name, adds the security headers. | volume `letsencrypt` |
| `frontend` | built from `docker/node/Dockerfile`, target `prod` | Nuxt server: renders the public site and serves the back office. Runs as the unprivileged `node` user. | none |
| `nginx` | built from `docker/php/Dockerfile`, target `nginx` | Serves the static files of the API and the uploaded photos, passes the rest to PHP-FPM. | volume `uploads`, read only |
| `php` | built from `docker/php/Dockerfile`, target `prod` | Symfony and API Platform under PHP-FPM, run as `www-data`. Sources, dependencies and cache are in the image. | volumes `uploads`, `jwt_keys` |
| `database` | `mysql:8.4` | Database, reachable from `php` only. | volume `database_data` |

The public site answers on `https://DOMAIN`, the API on `https://api.DOMAIN`. This mirrors the development setup, where the site and the API also have two origins (ports 3000 and 8000): the CORS rules and the refresh token cookie work the same way.

Files involved:

| File | Content |
|---|---|
| `docker/compose.prod.yaml` | The production stack. |
| `docker/.env.prod.example` | Template of the settings and secrets. The real `docker/.env.prod` stays on the server and is ignored by git. |
| `docker/traefik/dynamic.yaml` | Security headers and TLS options. |
| `docker/nginx/prod.conf` | Production configuration of nginx. |
| `docker/php/docker-entrypoint.prod.sh` | Start of the PHP container: checks the secrets, creates the JWT keys on first start. |
| `docker/scripts/smoke-test.sh` | Checks a running stack from the outside. |
| `docker/scripts/backup.sh` | Daily backup of the database and the photos. |

## Continuous integration

The workflow `.github/workflows/ci.yml` runs on GitHub Actions:

- on every push, on any branch, so that a branch is known to be green before its pull request is opened;
- on every pull request to `main` or `tests`, to check the result of the merge;
- every Monday morning, to catch security advisories published while nobody pushes;
- on demand, from the Actions tab.

| Job | What it checks |
|---|---|
| Back-end (lint) | PHP 8.4: `composer validate`, `composer install`, `lint:container`, `lint:yaml`, the coding standard (PHP CS Fixer, `--dry-run`), and PHPStan when `backend/phpstan.dist.neon` exists. |
| Front-end (build) | Node 24 and pnpm: install from the lock file (`--frozen-lockfile`), ESLint (`pnpm lint`), type check (`pnpm typecheck`, vue-tsc), production build (`nuxt build`). |
| Dependency audit | `composer audit` and `pnpm audit` on the lock files. High and critical advisories fail the job; lower ones are listed in its log. |
| PHPUnit | Unit and functional tests, against a MySQL 8.4 service and the `llstudio_test` database. |
| Vitest | Unit and component tests of the front-end. |
| Cypress (end to end) | Starts the development stack with Docker Compose, creates the schema, then runs Cypress against it, as on a workstation. Only the front-end runs its production build (`docker/compose.e2e.yaml`): the development server compiles each module on demand, and a test could click before the page was hydrated. |
| Production stack | Builds the three production images, starts `compose.prod.yaml` with throwaway secrets and a self-signed certificate, then runs `smoke-test.sh`: redirection to HTTPS, security headers, server-side rendering, API and database, CORS. |

The test suites live on the `tests` branch. A first job looks for them, and each test job is skipped when its suite is absent: the same workflow is green on `main` and runs every suite on `tests`.

Composer and pnpm downloads are cached between runs, keyed on the lock files.

When a job fails, the failed smoke test checks, the failed end-to-end tests and the end of each container log are also reported as annotations on the run: they can be read from its summary page, and from the public API, without signing in.

The CI does not deploy: the server is updated by hand, with the procedure below, from a commit the CI has validated.

## Install the server

The target is a dedicated server under Debian 13 with a public IPv4 address. The commands are run as a user with `sudo` rights unless stated otherwise.

### 1. DNS

At the registrar, point both names to the server:

| Name | Type | Value |
|---|---|---|
| `DOMAIN` (for instance `ll-studio.fr`) | `A` | IPv4 address of the server |
| `api.DOMAIN` | `A` | same address |

Add the matching `AAAA` records only if IPv6 is configured on the server: Let's Encrypt prefers IPv6 when a record exists, and the certificate request fails if nothing answers there. Check the propagation before going further:

```bash
dig +short ll-studio.fr
dig +short api.ll-studio.fr
```

### 2. Base system

```bash
sudo apt update && sudo apt full-upgrade -y
sudo apt install -y git curl ca-certificates unattended-upgrades rsync
sudo dpkg-reconfigure -plow unattended-upgrades   # security updates applied automatically
```

SSH: log in with a key, then set `PasswordAuthentication no` and `PermitRootLogin no` in `/etc/ssh/sshd_config` and restart `ssh`.

Network: only TCP ports 22, 80 and 443 must be open. With Ionos, this is the firewall policy of the server in the Cloud Panel. Note that Docker writes its own firewall rules for the published ports, which bypass `ufw`: this is why the stack publishes nothing but 80 and 443.

### 3. Docker

Docker Engine and the Compose plugin come from Docker's own repository (the Debian packages are older):

```bash
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/debian/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc
sudo tee /etc/apt/sources.list.d/docker.sources > /dev/null <<EOF
Types: deb
URIs: https://download.docker.com/linux/debian
Suites: $(. /etc/os-release && echo "$VERSION_CODENAME")
Components: stable
Signed-By: /etc/apt/keyrings/docker.asc
EOF
sudo apt update
sudo apt install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo docker run --rm hello-world
```

A dedicated user runs the application. Belonging to the `docker` group is equivalent to root access: keep this account for deployments only.

```bash
sudo adduser --disabled-password deploy
sudo usermod -aG docker deploy
sudo mkdir -p /opt/ll-studio /var/backups/ll-studio /var/log/ll-studio
sudo chown deploy: /opt/ll-studio /var/backups/ll-studio /var/log/ll-studio
```

### 4. Sources and settings

As `deploy`:

```bash
git clone https://github.com/underfr/ll-studio.git /opt/ll-studio
cd /opt/ll-studio
git checkout main          # or the release tag to deploy, for instance v1.0.0

cp docker/.env.prod.example docker/.env.prod
chmod 600 docker/.env.prod
openssl rand -hex 32       # run once per secret
nano docker/.env.prod
```

Fill in `DOMAIN`, `ACME_EMAIL`, the four secrets (`MYSQL_PASSWORD`, `MYSQL_ROOT_PASSWORD`, `APP_SECRET`, `JWT_PASSPHRASE`) and `CORS_ALLOW_ORIGIN`, whose dots must be escaped: `'^https://ll-studio\.fr$'`. Keep a copy of this file in a password manager: without it, a backup of the database cannot be used on a new server.

Every Compose command of the stack needs the same two options. An alias avoids forgetting one:

```bash
echo "alias dc='docker compose --env-file /opt/ll-studio/docker/.env.prod -f /opt/ll-studio/docker/compose.prod.yaml'" >> ~/.bashrc
source ~/.bashrc
dc config --quiet && echo "settings OK"
```

Without `--env-file`, Compose stops at once and names the first missing setting.

### 5. First start

```bash
dc build                   # a few minutes: PHP extensions, Composer, Nuxt build
dc up -d
dc ps                      # every container "running", then "healthy"
dc logs -f traefik         # wait for the certificates, then Ctrl+C
```

For a first try, `ACME_CA_SERVER` can point to the Let's Encrypt staging directory (see the template), which has no tight rate limit but issues untrusted certificates. To switch to the real ones afterwards, set it back, delete the staging certificates and restart Traefik:

```bash
dc down
docker volume rm ll-studio-prod_letsencrypt
dc up -d
```

### 6. Database schema

```bash
dc exec php bin/console doctrine:migrations:migrate --no-interaction
```

The demonstration fixtures are never loaded in production: the bundle that loads them is not even installed in the image.

### 7. Administrator account

```bash
dc exec php bin/console app:create-admin
```

The command asks for the e-mail address, the first and last names, then the password twice, hidden. It needs an interactive terminal: no `-T` option. See [operations.md](operations.md) for its rules.

### 8. Check

From the server or any other machine:

```bash
sh docker/scripts/smoke-test.sh ll-studio.fr
```

Then log in to the back office in a browser, and open its developer console: a resource blocked by the Content-Security-Policy shows up there.

## Backups

`docker/scripts/backup.sh` saves, with a timestamp, into `/var/backups/ll-studio`:

- a compressed dump of the database (`mysqldump --single-transaction`: consistent, without locking the tables, so the site stays online);
- an archive of the uploaded photos (volume `uploads`).

It keeps 14 days locally, then copies the folder off site with `rsync` when `BACKUP_REMOTE` is set. A backup kept on the same server does not survive the loss of that server: the remote target must be at another provider, or at least in another data centre (an SSH storage space, another server). The dumps contain personal data (contact messages, accounts): the files are readable by their owner only, and the remote space must be private.

Daily at 03:15, in the crontab of `deploy` (`crontab -e`):

```cron
15 3 * * * BACKUP_REMOTE=backup@storage.example.net:ll-studio/ /opt/ll-studio/docker/scripts/backup.sh >> /var/log/ll-studio/backup.log 2>&1
```

The SSH key of `deploy` must be authorised on the remote space, without a passphrase, for cron to use it.

### Restore

```bash
cd /opt/ll-studio
gunzip -c /var/backups/ll-studio/database_<stamp>.sql.gz \
    | dc exec -T database sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot'
dc exec -T php tar -C /app/public -xzf - < /var/backups/ll-studio/uploads_<stamp>.tar.gz
```

The dump recreates the database it was taken from (`--databases`). A backup that has never been restored is not a backup: restore one on a test machine every few months.

The JWT keys are not backed up: they are regenerated on the first start of a new server, which only signs the administrators out.

## Update

From a commit or tag the CI has validated, as `deploy`:

```bash
cd /opt/ll-studio
docker/scripts/backup.sh                          # 1. a backup taken just before
git fetch --tags && git checkout v1.1.0           # 2. the new version
dc build                                          # 3. new images, the site keeps running
dc run --rm php bin/console doctrine:migrations:migrate --no-interaction   # 4. schema, with the new code
dc up -d                                          # 5. containers recreated, a few seconds of downtime
sh docker/scripts/smoke-test.sh ll-studio.fr      # 6. check
docker image prune -f                             # 7. remove the old images
```

Migrations run before the containers are recreated: for a short time the old code works on the new schema. Write migrations so that this holds, by adding columns and tables before removing the old ones in a later release.

Tag each deployed version (`git tag -a v1.1.0 -m "..."` then `git push --tags` from a workstation): a rollback then has a name to return to.

## Rollback

If the new version misbehaves, return to the previous tag:

```bash
cd /opt/ll-studio
git checkout v1.0.0
dc build && dc up -d
sh docker/scripts/smoke-test.sh ll-studio.fr
```

If the faulty version changed the schema, revert its migrations **before** checking out the old code, since only the new code knows them:

```bash
dc exec php bin/console doctrine:migrations:migrate prev --no-interaction   # once per migration to revert
```

When a migration cannot be reverted, restore the dump taken at step 1 of the update. Anything written since then (messages, photos) is lost: compare the dates first.

## Security in production

| Measure | Where |
|---|---|
| HTTPS only: certificates from Let's Encrypt, renewed by Traefik; HTTP answers with a permanent redirect; TLS 1.2 minimum. | `compose.prod.yaml`, `traefik/dynamic.yaml` |
| HSTS for a year, subdomains included. | `traefik/dynamic.yaml` |
| Content-Security-Policy on the site and the API, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`; `X-Powered-By` and the server version removed. | `traefik/dynamic.yaml`, `nginx/prod.conf` |
| Only Traefik publishes ports. MySQL and PHP sit on an internal network, with no route to the Internet and no port on the host. | `compose.prod.yaml` |
| Secrets only in `docker/.env.prod` on the server (mode 600, ignored by git), never in an image: the build context excludes every `.env` file, the JWT keys and the photos of the workstation. The PHP container refuses to start with an empty secret or the placeholder of the template. | `.dockerignore`, `docker-entrypoint.prod.sh` |
| Unprivileged processes: PHP-FPM as `www-data`, Nuxt as `node`; `no-new-privileges` on every container. | Dockerfiles, `compose.prod.yaml` |
| Behind the proxies, Symfony reads the visitor's address from `X-Forwarded-For`, so the login throttling counts attempts per visitor and not for the proxy. Traefik replaces any such header sent by the client. | `compose.prod.yaml` (`SYMFONY_TRUSTED_PROXIES`) |
| Production mode: no debug, no profiler, no fixtures, opcache frozen. | `docker/php/Dockerfile`, `conf.d/app.prod.ini` |
| Logs rotated (5 files of 10 MB per container), so they cannot fill the disk. | `compose.prod.yaml` |
| Vulnerable dependencies fail the CI, and the audit also runs weekly. | `.github/workflows/ci.yml` |

Known limits, and what would remove them:

- `script-src` allows `'unsafe-inline'`, because Nuxt hands its runtime configuration to the browser through an inline script. Per-response nonces generated by the Nuxt server (for instance with the `nuxt-security` module) would allow removing it.
- Traefik reads the Docker socket, even read-only, which amounts to root access if Traefik were compromised. A socket proxy that only allows reading the container list would narrow it.
- The fonts come from Google Fonts, which the CSP has to allow. Self-hosting them, planned with the performance audit (issue #35), would remove both entries.

## Troubleshooting

| Symptom | Lead |
|---|---|
| Browser warning about the certificate | `dc logs traefik`: DNS not propagated yet, port 80 closed, or staging directory still set. |
| `dc ps` shows `php` restarting | `dc logs php`: usually a secret left empty in `docker/.env.prod`. |
| The site answers 502 or 504 | `dc ps`: a container is not healthy yet, or has stopped. |
| The back office cannot log in, CORS error in the console | `CORS_ALLOW_ORIGIN` does not match `https://DOMAIN` exactly. |
| Everyone is signed out after a change of `JWT_PASSPHRASE` | Expected. If PHP cannot read the keys any more, delete them and restart: `dc exec php rm config/jwt/private.pem config/jwt/public.pem && dc restart php`. |
