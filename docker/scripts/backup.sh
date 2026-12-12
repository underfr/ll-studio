#!/usr/bin/env bash
# Backup of the production data: MySQL dump and uploaded photos.
#
# Run daily by cron, as the deployment user (docs/deployment.md):
#
#   15 3 * * * /opt/ll-studio/docker/scripts/backup.sh >> /var/log/ll-studio/backup.log 2>&1
#
# Settings, all optional:
#   BACKUP_DIR      local folder            (default /var/backups/ll-studio)
#   RETENTION_DAYS  days kept locally       (default 14)
#   BACKUP_REMOTE   off-site rsync target, for instance
#                   backup@storage.example.net:ll-studio/ (SSH key, no password)
set -euo pipefail

cd "$(dirname "$0")/../.."

backup_dir=${BACKUP_DIR:-/var/backups/ll-studio}
retention_days=${RETENTION_DAYS:-14}
compose=(docker compose --env-file docker/.env.prod -f docker/compose.prod.yaml)
stamp=$(date +%Y-%m-%d_%H%M)

# Backups contain personal data (contact messages, accounts): owner only.
umask 077
mkdir -p "$backup_dir"

log() { echo "$(date '+%F %T') $*"; }

# 1. Database. --single-transaction gives a consistent dump of the InnoDB
#    tables without locking them: the site stays online. The password is
#    read inside the container and never appears on the host.
log "dumping the database..."
"${compose[@]}" exec -T database sh -c \
    'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" exec mysqldump -uroot --single-transaction --routines --triggers --no-tablespaces --databases "$MYSQL_DATABASE"' \
    | gzip > "$backup_dir/database_$stamp.sql.gz.part"
mv "$backup_dir/database_$stamp.sql.gz.part" "$backup_dir/database_$stamp.sql.gz"

# 2. Photos sent from the back office (uploads volume).
log "archiving the uploaded photos..."
"${compose[@]}" exec -T php tar -C /app/public -czf - uploads \
    > "$backup_dir/uploads_$stamp.tar.gz.part"
mv "$backup_dir/uploads_$stamp.tar.gz.part" "$backup_dir/uploads_$stamp.tar.gz"

# 3. Local retention.
find "$backup_dir" -maxdepth 1 -type f \( -name 'database_*' -o -name 'uploads_*' \) \
    -mtime "+$retention_days" -delete

# 4. Off-site copy: a backup kept on the same server does not survive the
#    loss of that server.
if [[ -n "${BACKUP_REMOTE:-}" ]]; then
    log "copying to $BACKUP_REMOTE..."
    rsync -a --exclude '*.part' "$backup_dir/" "$BACKUP_REMOTE"
fi

log "backup $stamp done."
