#!/usr/bin/env bash
set -euo pipefail
umask 077
export LC_ALL=C

root="$PWD/.ordertrack/postgres"
primary="$root/primary"
standby="$root/standby"
primary_port=55432
standby_port=55433

if [[ -z "${PG_BIN:-}" ]]; then
  PG_BIN="$(pg_config --bindir)"
fi

mkdir -p "$root"
if ! mkdir "$root/control.lock" 2>/dev/null; then
  echo "Другая команда уже управляет PostgreSQL OrderTrack: $root/control.lock" >&2
  exit 1
fi
trap 'rmdir "$root/control.lock"' EXIT

start_server() {
  local data="$1" port="$2" log="$3"
  if ! "$PG_BIN/pg_ctl" -D "$data" status >/dev/null 2>&1; then
    "$PG_BIN/pg_ctl" -D "$data" -l "$log" -w start \
      -o "-h 127.0.0.1 -p $port -c unix_socket_directories= -c wal_level=replica -c wal_keep_size=128MB"
  fi
}

stop_server() {
  if "$PG_BIN/pg_ctl" -D "$1" status >/dev/null 2>&1; then
    "$PG_BIN/pg_ctl" -D "$1" -w stop -m fast
  fi
}

case "${1:-}" in
  start)
    if [[ ! -s "$root/admin-password" ]]; then openssl rand -hex 24 > "$root/admin-password"; fi
    if [[ ! -s "$root/replication-password" ]]; then openssl rand -hex 24 > "$root/replication-password"; fi
    if [[ ! -d "$primary" ]]; then
      new_primary="$(mktemp -d "$root/primary-init.XXXXXX")"
      "$PG_BIN/initdb" -D "$new_primary" --username=ordertrack_admin \
        --pwfile="$root/admin-password" --auth=scram-sha-256 --encoding=UTF8 --locale=C --no-instructions
      mv "$new_primary" "$primary"
    fi
    start_server "$primary" "$primary_port" "$root/primary.log"
    replication_password="$(cat "$root/replication-password")"
    PGPASSWORD="$(cat "$root/admin-password")" "$PG_BIN/psql" \
      -h 127.0.0.1 -p "$primary_port" -U ordertrack_admin -d postgres -X -v ON_ERROR_STOP=1 \
      -v replication_password="$replication_password" <<'SQL'
SELECT 'CREATE ROLE ordertrack LOGIN PASSWORD ''ordertrack_demo'''
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='ordertrack') \gexec
SELECT format('CREATE ROLE ordertrack_repl LOGIN REPLICATION PASSWORD %L', :'replication_password')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='ordertrack_repl') \gexec
SELECT 'CREATE DATABASE ordertrack OWNER ordertrack'
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname='ordertrack') \gexec
SQL
    if [[ ! -d "$standby" ]]; then
      new_standby="$(mktemp -d "$root/standby-init.XXXXXX")"
      "$PG_BIN/pg_basebackup" -D "$new_standby" -R -X stream --checkpoint=fast \
        -d "host=127.0.0.1 port=$primary_port user=ordertrack_repl password=$replication_password application_name=ordertrack_standby" -w
      mv "$new_standby" "$standby"
    fi
    start_server "$standby" "$standby_port" "$root/standby.log"
    printf 'PostgreSQL OrderTrack: основной сервер 127.0.0.1:%s, реплика 127.0.0.1:%s\n' "$primary_port" "$standby_port"
    ;;
  stop)
    stop_server "$standby"
    stop_server "$primary"
    ;;
  *)
    echo "Использование: $0 start|stop" >&2
    exit 2
    ;;
esac
