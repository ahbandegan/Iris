#!/usr/bin/env bash
# ==============================================================================
# Iris Push Engine (iris-server) — Server Installation & Lifecycle Manager
# Supports: install | update | status | uninstall
# Compatible with: Ubuntu, Debian, RHEL, Rocky, AlmaLinux, Fedora (x86_64/arm64)
# ==============================================================================

set -Eeuo pipefail

APP_NAME="iris-server"
SERVICE_NAME="iris-server"
SYSTEM_USER="iris"
DEFAULT_INSTALL_DIR="/opt/iris-server"
DEFAULT_PORT="3000"
DEFAULT_CORS_ORIGIN="*"
DEFAULT_TTL_SEC="86400"
DEFAULT_NODE_MAJOR="24"
CLI_SYMLINK="/usr/local/bin/iris-ctl"
LOG_FILE="/tmp/iris-server-manage.log"

SCRIPT_SOURCE="${BASH_SOURCE[0]:-$0}"
SCRIPT_DIR="$(cd "$(dirname "$SCRIPT_SOURCE")" 2>/dev/null && pwd || pwd)"

INSTALL_DIR="${IRIS_INSTALL_DIR:-$DEFAULT_INSTALL_DIR}"
REPO_URL="${IRIS_REPO_URL:-}"
REPO_BRANCH="${IRIS_REPO_BRANCH:-main}"
APP_PORT="$DEFAULT_PORT"
CORS_ORIGIN="$DEFAULT_CORS_ORIGIN"
DB_MODE="docker"
EXTERNAL_DB_URL=""
NON_INTERACTIVE="false"
PURGE_DATA="false"
ACTION=""

SPINNER_PID=""
TTY_INPUT="/dev/stdin"

# ------------------------------------------------------------------------------
# Terminal Colors & Styling
# ------------------------------------------------------------------------------
init_colors() {
  if [[ -t 1 && -z "${NO_COLOR:-}" ]]; then
    C_RESET=$'\033[0m'
    C_BOLD=$'\033[1m'
    C_DIM=$'\033[2m'
    C_VIOLET=$'\033[38;5;141m'
    C_INDIGO=$'\033[38;5;99m'
    C_CYAN=$'\033[38;5;51m'
    C_GREEN=$'\033[38;5;82m'
    C_YELLOW=$'\033[38;5;220m'
    C_RED=$'\033[38;5;203m'
    C_WHITE=$'\033[38;5;255m'
    C_MUTED=$'\033[38;5;245m'
  else
    C_RESET=""
    C_BOLD=""
    C_DIM=""
    C_VIOLET=""
    C_INDIGO=""
    C_CYAN=""
    C_GREEN=""
    C_YELLOW=""
    C_RED=""
    C_WHITE=""
    C_MUTED=""
  fi

  if [[ ! -t 0 && -r /dev/tty ]]; then
    TTY_INPUT="/dev/tty"
  fi
}

cleanup() {
  local exit_code=$?
  stop_spinner 2>/dev/null || true
  if [[ -t 1 ]]; then
    printf "\033[?25h" 2>/dev/null || true
  fi
  return "$exit_code"
}

on_error() {
  local line_no="$1"
  stop_spinner 2>/dev/null || true
  printf "\n%s  ✖ Operation failed at line %s.%s\n" "$C_RED$C_BOLD" "$line_no" "$C_RESET" >&2
  if [[ -s "$LOG_FILE" ]]; then
    printf "%s  Last 20 lines of %s:%s\n" "$C_MUTED" "$LOG_FILE" "$C_RESET" >&2
    printf "%s  ──────────────────────────────────────────────────────────────────%s\n" "$C_MUTED" "$C_RESET" >&2
    tail -n 20 "$LOG_FILE" | sed 's/^/    /' >&2
    printf "%s  ──────────────────────────────────────────────────────────────────%s\n" "$C_MUTED" "$C_RESET" >&2
  fi
}

trap cleanup EXIT
trap 'on_error $LINENO' ERR

# ------------------------------------------------------------------------------
# UI Helpers
# ------------------------------------------------------------------------------
print_banner() {
  local version="1.0.0"
  if [[ -f "$INSTALL_DIR/package.json" ]]; then
    version="$(extract_json_field "$INSTALL_DIR/package.json" "version" || echo "1.0.0")"
  elif [[ -f "$SCRIPT_DIR/package.json" ]]; then
    version="$(extract_json_field "$SCRIPT_DIR/package.json" "version" || echo "1.0.0")"
  fi
  [[ -z "$version" ]] && version="1.0.0"

  local ver_pad=$((41 - 28 - ${#version}))
  [[ $ver_pad -lt 0 ]] && ver_pad=0

  printf "\n"
  printf "  %s╭────────────────────────────────────────────────────────────────────╮%s\n" "$C_VIOLET" "$C_RESET"
  printf "  %s│%s  %s██╗██████╗ ██╗███████╗%s   %sIris Push Notification Engine%s            %s│%s\n" "$C_VIOLET" "$C_RESET" "$C_CYAN$C_BOLD" "$C_RESET" "$C_WHITE$C_BOLD" "$C_RESET" "$C_VIOLET" "$C_RESET"
  printf "  %s│%s  %s██║██╔══██╗██║██╔════╝%s   %sSelf-Hosted NestJS | Prisma | Socket.IO%s  %s│%s\n" "$C_VIOLET" "$C_RESET" "$C_CYAN$C_BOLD" "$C_RESET" "$C_MUTED" "$C_RESET" "$C_VIOLET" "$C_RESET"
  printf "  %s│%s  %s██║██████╔╝██║███████╗%s   %sv%s%s %s-%s %sServer Lifecycle Manager%s%*s%s│%s\n" \
    "$C_VIOLET" "$C_RESET" "$C_INDIGO$C_BOLD" "$C_RESET" "$C_GREEN" "$version" "$C_RESET" "$C_MUTED" "$C_RESET" "$C_MUTED" "$C_RESET" "$ver_pad" "" "$C_VIOLET" "$C_RESET"
  printf "  %s│%s  %s██║██╔══██╗██║╚════██║%s                                            %s│%s\n" "$C_VIOLET" "$C_RESET" "$C_INDIGO$C_BOLD" "$C_RESET" "$C_VIOLET" "$C_RESET"
  printf "  %s│%s  %s██║██║  ██║██║███████║%s   %sinstall%s | %supdate%s | %sstatus%s | %suninstall%s    %s│%s\n" "$C_VIOLET" "$C_RESET" "$C_VIOLET$C_BOLD" "$C_RESET" "$C_WHITE" "$C_RESET" "$C_WHITE" "$C_RESET" "$C_WHITE" "$C_RESET" "$C_WHITE" "$C_RESET" "$C_VIOLET" "$C_RESET"
  printf "  %s│%s  %s╚═╝╚═╝  ╚═╝╚═╝╚══════╝%s                                            %s│%s\n" "$C_VIOLET" "$C_RESET" "$C_VIOLET$C_BOLD" "$C_RESET" "$C_VIOLET" "$C_RESET"
  printf "  %s╰────────────────────────────────────────────────────────────────────╯%s\n\n" "$C_VIOLET" "$C_RESET"
}

print_box_kv() {
  local bc="$1" label="$2" vc="$3" val="$4"
  local label_w=21
  local max_val_w=44
  local trimmed_val="$val"
  if [[ "${#trimmed_val}" -gt "$max_val_w" ]]; then
    trimmed_val="${trimmed_val:0:$((max_val_w - 3))}..."
  fi
  local pad=$((max_val_w - ${#trimmed_val}))
  printf "  %s│%s %-${label_w}s %s%s%s%*s %s│%s\n" \
    "$bc" "$C_RESET" "$label" "$vc" "$trimmed_val" "$C_RESET" "$pad" "" "$bc" "$C_RESET"
}

print_box_note() {
  local bc="$1" tc="$2" text="$3"
  local max_w=66
  local trimmed="$text"
  if [[ "${#trimmed}" -gt "$max_w" ]]; then
    trimmed="${trimmed:0:$((max_w - 3))}..."
  fi
  local pad=$((max_w - ${#trimmed}))
  printf "  %s│%s %s%s%s%*s %s│%s\n" \
    "$bc" "$C_RESET" "$tc" "$trimmed" "$C_RESET" "$pad" "" "$bc" "$C_RESET"
}

section() {
  printf "\n%s  ▸ %s%s\n" "$C_VIOLET$C_BOLD" "$1" "$C_RESET"
  printf "%s  ──────────────────────────────────────────────────────────────────%s\n" "$C_MUTED" "$C_RESET"
}

info() {
  printf "  %sℹ%s  %s\n" "$C_CYAN$C_BOLD" "$C_RESET" "$1"
}

success() {
  printf "  %s✔%s  %s\n" "$C_GREEN$C_BOLD" "$C_RESET" "$1"
}

warn() {
  printf "  %s▲%s  %s%s%s\n" "$C_YELLOW$C_BOLD" "$C_RESET" "$C_YELLOW" "$1" "$C_RESET"
}

fail() {
  printf "  %s✖%s  %s%s%s\n" "$C_RED$C_BOLD" "$C_RESET" "$C_RED" "$1" "$C_RESET" >&2
  exit 1
}

stop_spinner() {
  if [[ -n "${SPINNER_PID:-}" ]]; then
    kill "$SPINNER_PID" 2>/dev/null || true
    wait "$SPINNER_PID" 2>/dev/null || true
    SPINNER_PID=""
  fi
}

run_step() {
  local label="$1"
  shift

  if [[ -t 1 ]]; then
    local frames=('⠋' '⠙' '⠹' '⠸' '⠼' '⠴' '⠦' '⠧' '⠇' '⠏')
    local start_ts
    start_ts="$(date +%s)"

    "$@" >>"$LOG_FILE" 2>&1 &
    local cmd_pid=$!

    printf "\033[?25l"
    (
      local i=0
      while kill -0 "$cmd_pid" 2>/dev/null; do
        local now_ts elapsed
        now_ts="$(date +%s)"
        elapsed=$((now_ts - start_ts))
        printf "\r  %s%s%s  %s %s(%ss)%s\033[K" \
          "$C_CYAN" "${frames[$i]}" "$C_RESET" "$label" "$C_MUTED" "$elapsed" "$C_RESET"
        i=$(((i + 1) % ${#frames[@]}))
        sleep 0.1
      done
    ) &
    SPINNER_PID=$!

    local status=0
    wait "$cmd_pid" || status=$?
    stop_spinner
    printf "\033[?25h"

    local end_ts elapsed
    end_ts="$(date +%s)"
    elapsed=$((end_ts - start_ts))

    if [[ $status -eq 0 ]]; then
      printf "\r  %s✔%s  %s %s(%ss)%s\033[K\n" \
        "$C_GREEN$C_BOLD" "$C_RESET" "$label" "$C_MUTED" "$elapsed" "$C_RESET"
    else
      printf "\r  %s✖%s  %s %s(failed after %ss)%s\033[K\n" \
        "$C_RED$C_BOLD" "$C_RESET" "$label" "$C_RED" "$elapsed" "$C_RESET"
      return "$status"
    fi
  else
    printf "  • %s...\n" "$label"
    "$@" >>"$LOG_FILE" 2>&1
    printf "  ✔ %s\n" "$label"
  fi
}

prompt_value() {
  local prompt_text="$1"
  local default_val="$2"
  local reply=""

  if [[ "$NON_INTERACTIVE" == "true" ]]; then
    printf "%s" "$default_val"
    return 0
  fi

  if [[ -n "$default_val" ]]; then
    printf "  %s?%s  %s %s[%s]%s: " "$C_VIOLET$C_BOLD" "$C_RESET" "$prompt_text" "$C_MUTED" "$default_val" "$C_RESET" >/dev/tty 2>/dev/null || \
      printf "  ?  %s [%s]: " "$prompt_text" "$default_val" >&2
  else
    printf "  %s?%s  %s: " "$C_VIOLET$C_BOLD" "$C_RESET" "$prompt_text" >/dev/tty 2>/dev/null || \
      printf "  ?  %s: " "$prompt_text" >&2
  fi

  IFS= read -r reply <"$TTY_INPUT" || true
  if [[ -z "$reply" ]]; then
    printf "%s" "$default_val"
  else
    printf "%s" "$reply"
  fi
}

prompt_confirm() {
  local prompt_text="$1"
  local default_answer="${2:-n}"
  local hint="y/N"
  [[ "$default_answer" =~ ^[Yy]$ ]] && hint="Y/n"

  if [[ "$NON_INTERACTIVE" == "true" ]]; then
    [[ "$default_answer" =~ ^[Yy]$ ]] && return 0 || return 1
  fi

  local reply=""
  printf "  %s?%s  %s %s[%s]%s: " "$C_YELLOW$C_BOLD" "$C_RESET" "$prompt_text" "$C_MUTED" "$hint" "$C_RESET" >/dev/tty 2>/dev/null || \
    printf "  ?  %s [%s]: " "$prompt_text" "$hint" >&2
  IFS= read -r reply <"$TTY_INPUT" || true
  reply="${reply:-$default_answer}"
  [[ "$reply" =~ ^[Yy]([Ee][Ss])?$ ]]
}

# ------------------------------------------------------------------------------
# System & Utility Helpers
# ------------------------------------------------------------------------------
require_root() {
  if [[ "${EUID:-$(id -u)}" -ne 0 ]]; then
    fail "This action requires root privileges. Please run with: sudo $0 $ACTION"
  fi
}

detect_pkg_manager() {
  if command -v apt-get >/dev/null 2>&1; then
    echo "apt"
  elif command -v dnf >/dev/null 2>&1; then
    echo "dnf"
  elif command -v yum >/dev/null 2>&1; then
    echo "yum"
  else
    echo "unknown"
  fi
}

extract_json_field() {
  local file="$1"
  local key="$2"
  if command -v node >/dev/null 2>&1; then
    node -e "const d = require(process.argv[1]); console.log(d[process.argv[2]] ?? '');" "$file" "$key" 2>/dev/null
  else
    sed -nE "s/^[[:space:]]*\"${key}\"[[:space:]]*:[[:space:]]*\"([^\"]*)\".*/\1/p" "$file" | head -n 1
  fi
}

get_env_val() {
  local key="$1"
  local env_file="$2"
  if [[ ! -r "$env_file" ]]; then
    return 1
  fi
  local line
  line="$(grep -E "^[[:space:]]*${key}=" "$env_file" | tail -n 1 || true)"
  [[ -z "$line" ]] && return 1
  line="${line#*=}"
  line="${line%%#*}"
  line="$(printf "%s" "$line" | sed -E 's/^[[:space:]]+|[[:space:]]+$//g; s/^"(.*)"$/\1/; s/^\x27(.*)\x27$/\1/')"
  printf "%s" "$line"
}

random_hex() {
  local bytes="${1:-32}"
  if command -v openssl >/dev/null 2>&1; then
    openssl rand -hex "$bytes"
  else
    od -An -tx1 -N "$bytes" /dev/urandom | tr -d ' \n'
  fi
}

detect_install_dir() {
  if [[ -f "$INSTALL_DIR/package.json" && -f "$INSTALL_DIR/prisma/schema.prisma" ]]; then
    return 0
  fi
  if [[ -f "$SCRIPT_DIR/package.json" && -f "$SCRIPT_DIR/prisma/schema.prisma" && "$SCRIPT_DIR" == "$DEFAULT_INSTALL_DIR" ]]; then
    INSTALL_DIR="$SCRIPT_DIR"
    return 0
  fi
  if [[ -f "/etc/systemd/system/${SERVICE_NAME}.service" ]]; then
    local wd
    wd="$(sed -nE 's/^WorkingDirectory=(.+)$/\1/p' "/etc/systemd/system/${SERVICE_NAME}.service" | head -n 1 || true)"
    if [[ -n "$wd" && -d "$wd" ]]; then
      INSTALL_DIR="$wd"
      return 0
    fi
  fi
  return 1
}

has_systemd() {
  command -v systemctl >/dev/null 2>&1 && [[ -d /run/systemd/system ]]
}

docker_compose_cmd() {
  if docker compose version >/dev/null 2>&1; then
    docker compose "$@"
  elif command -v docker-compose >/dev/null 2>&1; then
    docker-compose "$@"
  else
    fail "Docker Compose is not installed."
  fi
}

is_local_repo() {
  [[ -f "$SCRIPT_DIR/package.json" && -f "$SCRIPT_DIR/prisma/schema.prisma" ]]
}

# ------------------------------------------------------------------------------
# Prerequisite Installers
# ------------------------------------------------------------------------------
install_base_packages() {
  local pm
  pm="$(detect_pkg_manager)"
  case "$pm" in
    apt)
      export DEBIAN_FRONTEND=noninteractive
      run_step "Updating apt package index" apt-get update -y
      run_step "Installing core system utilities" apt-get install -y curl git ca-certificates gnupg openssl
      ;;
    dnf)
      run_step "Installing core system utilities" dnf install -y curl git ca-certificates gnupg2 openssl
      ;;
    yum)
      run_step "Installing core system utilities" yum install -y curl git ca-certificates gnupg2 openssl
      ;;
    *)
      warn "Unknown package manager; assuming curl, git, and openssl are available."
      ;;
  esac
}

ensure_nodejs() {
  local current_major=0
  if command -v node >/dev/null 2>&1; then
    current_major="$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)"
  fi

  if [[ "$current_major" -ge 22 ]]; then
    success "Node.js v$(node -v | tr -d 'v') detected (>= v22 required)"
    return 0
  fi

  local pm
  pm="$(detect_pkg_manager)"
  case "$pm" in
    apt)
      run_step "Configuring NodeSource Node.js ${DEFAULT_NODE_MAJOR}.x repository" \
        bash -c "curl -fsSL https://deb.nodesource.com/setup_${DEFAULT_NODE_MAJOR}.x | bash -"
      run_step "Installing Node.js ${DEFAULT_NODE_MAJOR}.x LTS" apt-get install -y nodejs
      ;;
    dnf|yum)
      run_step "Configuring NodeSource Node.js ${DEFAULT_NODE_MAJOR}.x repository" \
        bash -c "curl -fsSL https://rpm.nodesource.com/setup_${DEFAULT_NODE_MAJOR}.x | bash -"
      run_step "Installing Node.js ${DEFAULT_NODE_MAJOR}.x LTS" "$pm" install -y nodejs
      ;;
    *)
      fail "Node.js >= 22 is required. Please install Node.js 24 LTS manually and re-run."
      ;;
  esac

  success "Installed Node.js $(node -v)"
}

ensure_docker() {
  if command -v docker >/dev/null 2>&1 && (docker compose version >/dev/null 2>&1 || command -v docker-compose >/dev/null 2>&1); then
    if has_systemd; then
      systemctl enable --now docker >>"$LOG_FILE" 2>&1 || true
    fi
    success "Docker Engine & Compose plugin ready"
    return 0
  fi

  run_step "Installing Docker Engine & Compose plugin" \
    bash -c "curl -fsSL https://get.docker.com | sh"

  if has_systemd; then
    run_step "Enabling Docker service" systemctl enable --now docker
  fi
}

ensure_system_user() {
  if id -u "$SYSTEM_USER" >/dev/null 2>&1; then
    return 0
  fi
  useradd --system --home-dir "$INSTALL_DIR" --shell /usr/sbin/nologin "$SYSTEM_USER" >>"$LOG_FILE" 2>&1 || \
    useradd -r -d "$INSTALL_DIR" -s /sbin/nologin "$SYSTEM_USER" >>"$LOG_FILE" 2>&1
  success "Created dedicated system user '${SYSTEM_USER}'"
}

# ------------------------------------------------------------------------------
# Source Sync, Database & Systemd Setup
# ------------------------------------------------------------------------------
sync_source_files() {
  mkdir -p "$INSTALL_DIR"

  if is_local_repo; then
    local abs_src abs_dst
    abs_src="$(cd "$SCRIPT_DIR" && pwd)"
    abs_dst="$(cd "$INSTALL_DIR" && pwd)"

    if [[ "$abs_src" == "$abs_dst" ]]; then
      info "Using existing workspace at ${INSTALL_DIR}"
      return 0
    fi

    run_step "Copying application files to ${INSTALL_DIR}" \
      bash -c "tar -C '${abs_src}' --exclude='node_modules' --exclude='dist' --exclude='.git' --exclude='.env' -cf - . | tar -C '${abs_dst}' -xf -"
  else
    if [[ -z "$REPO_URL" ]]; then
      REPO_URL="$(prompt_value "Git repository URL for Iris server" "")"
    fi
    [[ -z "$REPO_URL" ]] && fail "No local repository found and no --repo URL provided."

    if [[ -d "$INSTALL_DIR/.git" ]]; then
      run_step "Pulling latest changes from repository" \
        git -c "safe.directory=${INSTALL_DIR}" -C "$INSTALL_DIR" pull --ff-only origin "$REPO_BRANCH"
    else
      run_step "Cloning Iris repository (${REPO_BRANCH})" \
        git clone --branch "$REPO_BRANCH" --depth 1 "$REPO_URL" "$INSTALL_DIR"
    fi
  fi
}

write_env_file() {
  local env_path="${INSTALL_DIR}/.env"
  local jwt_secret admin_key db_pass db_url

  if [[ -f "$env_path" ]]; then
    cp "$env_path" "${env_path}.bak.$(date +%Y%m%d%H%M%S)"
    warn "Existing .env backed up before updating configuration"
  fi

  jwt_secret="$(random_hex 32)"
  admin_key="$(random_hex 24)"
  db_pass="$(random_hex 16)"

  if [[ "$DB_MODE" == "docker" ]]; then
    db_url="postgresql://postgres:${db_pass}@127.0.0.1:5432/iris_db?schema=public"
  else
    db_url="$EXTERNAL_DB_URL"
  fi

  cat >"$env_path" <<EOF
# Server Configuration
PORT=${APP_PORT}
NODE_ENV=production

# Database (PostgreSQL)
POSTGRES_USER=postgres
POSTGRES_PASSWORD=${db_pass}
POSTGRES_DB=iris_db
DATABASE_URL="${db_url}"

# Security & Authentication
JWT_SECRET="${jwt_secret}"
JWT_EXPIRES_IN="365d"
ADMIN_API_KEY="${admin_key}"

# CORS & Delivery Settings
CORS_ORIGIN="${CORS_ORIGIN}"
DEFAULT_MESSAGE_TTL_SEC=${DEFAULT_TTL_SEC}
EOF

  chmod 600 "$env_path"
  success "Generated secure production configuration at ${env_path}"
}

start_and_wait_postgres() {
  [[ "$DB_MODE" != "docker" ]] && return 0

  pushd "$INSTALL_DIR" >/dev/null
  run_step "Starting PostgreSQL 16 container (iris_db)" docker_compose_cmd up -d

  local wait_cmd='
    for i in $(seq 1 30); do
      if docker exec iris_db pg_isready -U postgres -d iris_db >/dev/null 2>&1; then
        exit 0
      fi
      sleep 2
    done
    exit 1
  '
  run_step "Waiting for PostgreSQL to accept connections" bash -c "$wait_cmd"
  popd >/dev/null
}

build_and_migrate() {
  pushd "$INSTALL_DIR" >/dev/null

  if [[ -f "package-lock.json" ]]; then
    run_step "Installing Node.js dependencies (npm ci)" npm ci
  else
    run_step "Installing Node.js dependencies (npm install)" npm install
  fi

  run_step "Generating Prisma Client" npx prisma generate

  if [[ -d "prisma/migrations" ]] && [[ -n "$(ls -A prisma/migrations 2>/dev/null || true)" ]]; then
    run_step "Applying Prisma database migrations" npx prisma migrate deploy
  else
    run_step "Pushing Prisma schema to PostgreSQL" npx prisma db push
  fi

  run_step "Building production bundle (nest build)" npm run build

  popd >/dev/null
}

write_systemd_service() {
  if ! has_systemd; then
    warn "systemd is not active on this host; skipping service unit creation."
    warn "Start manually with: cd ${INSTALL_DIR} && npm run start:prod"
    return 0
  fi

  local node_bin
  node_bin="$(command -v node)"

  cat >"/etc/systemd/system/${SERVICE_NAME}.service" <<EOF
[Unit]
Description=Iris Self-Hosted Push Notification Engine
After=network-online.target docker.service
Wants=network-online.target

[Service]
Type=simple
User=${SYSTEM_USER}
Group=${SYSTEM_USER}
WorkingDirectory=${INSTALL_DIR}
Environment=HOME=${INSTALL_DIR}
EnvironmentFile=${INSTALL_DIR}/.env
ExecStart=${node_bin} ${INSTALL_DIR}/dist/main.js
Restart=always
RestartSec=5
TimeoutStopSec=15
KillSignal=SIGTERM
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ReadWritePaths=${INSTALL_DIR}

[Install]
WantedBy=multi-user.target
EOF

  run_step "Reloading systemd & starting ${SERVICE_NAME}.service" \
    bash -c "systemctl daemon-reload && systemctl enable --now ${SERVICE_NAME}"
}

verify_health_endpoint() {
  local port="${1:-$DEFAULT_PORT}"
  local check_cmd="
    for i in \$(seq 1 20); do
      if curl -fsS http://127.0.0.1:${port}/api/v1/health >/dev/null 2>&1; then
        exit 0
      fi
      sleep 1
    done
    exit 1
  "
  if has_systemd; then
    run_step "Verifying live /api/v1/health endpoint" bash -c "$check_cmd"
  fi
}

install_cli_shortcut() {
  chmod +x "${INSTALL_DIR}/install.sh"
  ln -sf "${INSTALL_DIR}/install.sh" "$CLI_SYMLINK"
  success "Installed global CLI shortcut: iris-ctl"
}

# ------------------------------------------------------------------------------
# Commands: install | update | status | uninstall
# ------------------------------------------------------------------------------
cmd_install() {
  require_root
  : >"$LOG_FILE"

  section "Configuration"
  if [[ "$NON_INTERACTIVE" != "true" ]]; then
    INSTALL_DIR="$(prompt_value "Installation directory" "$INSTALL_DIR")"
    APP_PORT="$(prompt_value "HTTP / Socket.IO listening port" "$APP_PORT")"
    CORS_ORIGIN="$(prompt_value "Allowed CORS origin" "$CORS_ORIGIN")"

    if prompt_confirm "Use bundled Docker PostgreSQL 16 (iris_db)?" "y"; then
      DB_MODE="docker"
    else
      DB_MODE="external"
      EXTERNAL_DB_URL="$(prompt_value "PostgreSQL DATABASE_URL" "postgresql://postgres:password@localhost:5432/iris_db?schema=public")"
    fi
  elif [[ "$DB_MODE" == "external" && -z "$EXTERNAL_DB_URL" ]]; then
    fail "--db-url is required when using --db-mode external"
  fi

  section "System Prerequisites"
  install_base_packages
  ensure_nodejs
  if [[ "$DB_MODE" == "docker" ]]; then
    ensure_docker
  fi

  section "Deploying Iris Server"
  sync_source_files
  ensure_system_user

  if [[ ! -f "${INSTALL_DIR}/.env" ]]; then
    write_env_file
  elif prompt_confirm "Existing .env found. Overwrite with fresh JWT & Admin secrets?" "n"; then
    write_env_file
  else
    info "Preserving existing ${INSTALL_DIR}/.env"
  fi

  local resolved_port
  resolved_port="$(get_env_val "PORT" "${INSTALL_DIR}/.env" || echo "$APP_PORT")"

  start_and_wait_postgres
  build_and_migrate

  chown -R "${SYSTEM_USER}:${SYSTEM_USER}" "$INSTALL_DIR"
  chmod 600 "${INSTALL_DIR}/.env"
  install_cli_shortcut
  write_systemd_service
  verify_health_endpoint "$resolved_port"

  local admin_key host_ip
  admin_key="$(get_env_val "ADMIN_API_KEY" "${INSTALL_DIR}/.env" || echo "<see .env>")"
  host_ip="$(hostname -I 2>/dev/null | awk '{print $1}' || echo "127.0.0.1")"
  [[ -z "$host_ip" ]] && host_ip="127.0.0.1"

  printf "\n"
  printf "  %s╭────────────────────────────────────────────────────────────────────╮%s\n" "$C_GREEN" "$C_RESET"
  print_box_note "$C_GREEN" "$C_GREEN$C_BOLD" "[OK] Iris Server Installation Complete!"
  printf "  %s├────────────────────────────────────────────────────────────────────┤%s\n" "$C_GREEN" "$C_RESET"
  print_box_kv "$C_GREEN" "Install Path:" "$C_WHITE" "$INSTALL_DIR"
  print_box_kv "$C_GREEN" "REST API:" "$C_CYAN" "http://${host_ip}:${resolved_port}/api/v1"
  print_box_kv "$C_GREEN" "Socket.IO NS:" "$C_CYAN" "ws://${host_ip}:${resolved_port}/iris"
  print_box_kv "$C_GREEN" "Admin API Key:" "$C_YELLOW" "$admin_key"
  printf "  %s├────────────────────────────────────────────────────────────────────┤%s\n" "$C_GREEN" "$C_RESET"
  print_box_note "$C_GREEN" "$C_WHITE$C_BOLD" "Manage anytime: iris-ctl status | update | uninstall"
  printf "  %s╰────────────────────────────────────────────────────────────────────╯%s\n\n" "$C_GREEN" "$C_RESET"
}

cmd_update() {
  require_root
  : >"$LOG_FILE"

  section "Updating Iris Server"
  if ! detect_install_dir; then
    fail "Could not locate an existing Iris installation at ${INSTALL_DIR}."
  fi
  info "Target installation: ${INSTALL_DIR}"

  local prev_version="unknown" new_version="unknown"
  [[ -f "${INSTALL_DIR}/package.json" ]] && prev_version="$(extract_json_field "${INSTALL_DIR}/package.json" "version" || echo "unknown")"

  if [[ -f "${INSTALL_DIR}/.env" ]]; then
    cp "${INSTALL_DIR}/.env" "${INSTALL_DIR}/.env.pre-update.$(date +%Y%m%d%H%M%S)"
    success "Backed up .env configuration"
  fi

  if [[ -d "${INSTALL_DIR}/.git" ]] && [[ "$SCRIPT_DIR" == "$INSTALL_DIR" || ! -f "$SCRIPT_DIR/package.json" ]]; then
    run_step "Fetching latest updates via git" \
      bash -c "git -c 'safe.directory=${INSTALL_DIR}' -C '${INSTALL_DIR}' fetch --all --prune && git -c 'safe.directory=${INSTALL_DIR}' -C '${INSTALL_DIR}' pull --ff-only"
  elif is_local_repo && [[ "$(cd "$SCRIPT_DIR" && pwd)" != "$(cd "$INSTALL_DIR" && pwd)" ]]; then
    run_step "Syncing updated source files to ${INSTALL_DIR}" \
      bash -c "tar -C '${SCRIPT_DIR}' --exclude='node_modules' --exclude='dist' --exclude='.git' --exclude='.env' -cf - . | tar -C '${INSTALL_DIR}' -xf -"
  else
    warn "No remote git repository detected; rebuilding current source in ${INSTALL_DIR}"
  fi

  ensure_nodejs

  local db_url=""
  db_url="$(get_env_val "DATABASE_URL" "${INSTALL_DIR}/.env" || true)"
  if [[ "$db_url" == *"127.0.0.1:5432"* || "$db_url" == *"localhost:5432"* ]] && [[ -f "${INSTALL_DIR}/docker-compose.yml" ]] && command -v docker >/dev/null 2>&1; then
    DB_MODE="docker"
    start_and_wait_postgres
  else
    DB_MODE="external"
  fi

  build_and_migrate
  ensure_system_user
  chown -R "${SYSTEM_USER}:${SYSTEM_USER}" "$INSTALL_DIR"
  [[ -f "${INSTALL_DIR}/.env" ]] && chmod 600 "${INSTALL_DIR}/.env"
  install_cli_shortcut

  if has_systemd && systemctl list-unit-files "${SERVICE_NAME}.service" >/dev/null 2>&1; then
    run_step "Restarting ${SERVICE_NAME}.service" systemctl restart "$SERVICE_NAME"
    local port
    port="$(get_env_val "PORT" "${INSTALL_DIR}/.env" || echo "$DEFAULT_PORT")"
    verify_health_endpoint "$port"
  fi

  [[ -f "${INSTALL_DIR}/package.json" ]] && new_version="$(extract_json_field "${INSTALL_DIR}/package.json" "version" || echo "unknown")"
  success "Iris updated cleanly (${prev_version} → ${new_version})"
  printf "\n"
}

cmd_status() {
  section "Iris Server Status"

  local installed="false"
  if detect_install_dir; then
    installed="true"
  fi

  if [[ "$installed" == "false" ]]; then
    warn "Iris server is not installed at ${INSTALL_DIR}."
    printf "\n"
    return 0
  fi

  local version="unknown" port="$DEFAULT_PORT" git_info="local"
  [[ -f "${INSTALL_DIR}/package.json" ]] && version="$(extract_json_field "${INSTALL_DIR}/package.json" "version" || echo "unknown")"
  port="$(get_env_val "PORT" "${INSTALL_DIR}/.env" || echo "$DEFAULT_PORT")"
  if [[ -d "${INSTALL_DIR}/.git" ]] && command -v git >/dev/null 2>&1; then
    local branch sha
    branch="$(git -c "safe.directory=${INSTALL_DIR}" -C "$INSTALL_DIR" rev-parse --abbrev-ref HEAD 2>/dev/null || echo "?")"
    sha="$(git -c "safe.directory=${INSTALL_DIR}" -C "$INSTALL_DIR" rev-parse --short HEAD 2>/dev/null || echo "?")"
    git_info="${branch}@${sha}"
  fi

  local svc_state="unavailable" svc_color="$C_MUTED" svc_pid="-" svc_mem="-" svc_since="-"
  if has_systemd; then
    svc_state="$(systemctl is-active "$SERVICE_NAME" 2>/dev/null || echo "inactive")"
    case "$svc_state" in
      active)
        svc_color="$C_GREEN$C_BOLD"
        svc_pid="$(systemctl show -p MainPID --value "$SERVICE_NAME" 2>/dev/null || echo "-")"
        local mem_bytes
        mem_bytes="$(systemctl show -p MemoryCurrent --value "$SERVICE_NAME" 2>/dev/null || echo "")"
        if [[ "$mem_bytes" =~ ^[0-9]+$ ]] && [[ "$mem_bytes" -lt 1000000000000 ]]; then
          svc_mem="$((mem_bytes / 1024 / 1024)) MB"
        fi
        svc_since="$(systemctl show -p ActiveEnterTimestamp --value "$SERVICE_NAME" 2>/dev/null || echo "-")"
        ;;
      activating|reloading)
        svc_color="$C_YELLOW$C_BOLD"
        ;;
      *)
        svc_color="$C_RED$C_BOLD"
        ;;
    esac
  fi

  local db_state="not found" db_color="$C_MUTED"
  if command -v docker >/dev/null 2>&1; then
    local raw_db
    raw_db="$(docker inspect --format '{{.State.Status}} ({{if .State.Health}}{{.State.Health.Status}}{{else}}running{{end}})' iris_db 2>/dev/null || true)"
    if [[ -n "$raw_db" ]]; then
      db_state="$raw_db"
      if [[ "$raw_db" == *"healthy"* || "$raw_db" == "running"* ]]; then
        db_color="$C_GREEN$C_BOLD"
      else
        db_color="$C_YELLOW$C_BOLD"
      fi
    fi
  fi

  local api_status="unreachable" api_color="$C_RED$C_BOLD" clients="-" uptime="-"
  if command -v curl >/dev/null 2>&1; then
    local health_json
    health_json="$(curl -fsS --max-time 3 "http://127.0.0.1:${port}/api/v1/health" 2>/dev/null || true)"
    if [[ -n "$health_json" ]]; then
      api_status="ok"
      api_color="$C_GREEN$C_BOLD"
      if command -v node >/dev/null 2>&1; then
        clients="$(node -e "try{const j=JSON.parse(process.argv[1]);console.log(j.connectedClients??'-')}catch{console.log('-')}" "$health_json")"
        uptime="$(node -e "try{const j=JSON.parse(process.argv[1]);console.log((j.uptimeSeconds??'-')+'s')}catch{console.log('-')}" "$health_json")"
      fi
    fi
  fi

  printf "  %s┌────────────────────────────────────────────────────────────────────┐%s\n" "$C_INDIGO" "$C_RESET"
  print_box_kv "$C_INDIGO" "Install Directory:" "$C_WHITE" "$INSTALL_DIR"
  print_box_kv "$C_INDIGO" "Version / Source:" "$C_WHITE" "v${version} (${git_info})"
  print_box_kv "$C_INDIGO" "Node.js Runtime:" "$C_WHITE" "$(node -v 2>/dev/null || echo 'not installed')"
  printf "  %s├────────────────────────────────────────────────────────────────────┤%s\n" "$C_INDIGO" "$C_RESET"
  print_box_kv "$C_INDIGO" "Systemd Service:" "$svc_color" "${svc_state} (PID: ${svc_pid}, RAM: ${svc_mem})"
  print_box_kv "$C_INDIGO" "Active Since:" "$C_MUTED" "$svc_since"
  print_box_kv "$C_INDIGO" "PostgreSQL (iris_db):" "$db_color" "$db_state"
  printf "  %s├────────────────────────────────────────────────────────────────────┤%s\n" "$C_INDIGO" "$C_RESET"
  print_box_kv "$C_INDIGO" "Health Probe:" "$api_color" "${api_status} (127.0.0.1:${port}/api/v1/health)"
  print_box_kv "$C_INDIGO" "Socket.IO Clients:" "$C_CYAN" "${clients} connected (uptime: ${uptime})"
  printf "  %s└────────────────────────────────────────────────────────────────────┘%s\n" "$C_INDIGO" "$C_RESET"

  if has_systemd && command -v journalctl >/dev/null 2>&1; then
    printf "\n  %sRecent Logs (last 8 lines):%s\n" "$C_MUTED$C_BOLD" "$C_RESET"
    journalctl -u "$SERVICE_NAME" -n 8 --no-pager -o cat 2>/dev/null | sed 's/^/    /' || \
      warn "Unable to read journalctl logs (try running with sudo)."
  fi
  printf "\n"
}

cmd_uninstall() {
  require_root
  : >"$LOG_FILE"

  section "Uninstalling Iris Server"
  if ! detect_install_dir; then
    warn "No installation directory found at ${INSTALL_DIR}; checking systemd & containers anyway."
  else
    info "Found installation at ${INSTALL_DIR}"
  fi

  if ! prompt_confirm "Are you sure you want to uninstall ${SERVICE_NAME}?" "n"; then
    info "Uninstall cancelled."
    exit 0
  fi

  local purge_db="false"
  local remove_files="false"
  if [[ "$PURGE_DATA" == "true" ]]; then
    purge_db="true"
    remove_files="true"
  else
    if prompt_confirm "Delete PostgreSQL Docker volume (iris_pgdata) and all database records?" "n"; then
      purge_db="true"
    fi
    if prompt_confirm "Remove application directory (${INSTALL_DIR})?" "n"; then
      remove_files="true"
    fi
  fi

  if has_systemd; then
    if systemctl is-active --quiet "$SERVICE_NAME" 2>/dev/null || systemctl is-enabled --quiet "$SERVICE_NAME" 2>/dev/null; then
      run_step "Stopping and disabling ${SERVICE_NAME}.service" \
        bash -c "systemctl stop ${SERVICE_NAME} || true; systemctl disable ${SERVICE_NAME} || true"
    fi
    if [[ -f "/etc/systemd/system/${SERVICE_NAME}.service" ]]; then
      rm -f "/etc/systemd/system/${SERVICE_NAME}.service"
      run_step "Reloading systemd daemon" systemctl daemon-reload
    fi
  fi

  if [[ -L "$CLI_SYMLINK" ]]; then
    rm -f "$CLI_SYMLINK"
    success "Removed ${CLI_SYMLINK}"
  fi

  if [[ -f "${INSTALL_DIR}/docker-compose.yml" ]] && command -v docker >/dev/null 2>&1; then
    pushd "$INSTALL_DIR" >/dev/null
    if [[ "$purge_db" == "true" ]]; then
      run_step "Removing PostgreSQL container & data volume" docker_compose_cmd down -v
    else
      run_step "Stopping PostgreSQL container (preserving data volume)" docker_compose_cmd down
    fi
    popd >/dev/null
  fi

  if [[ "$remove_files" == "true" && -d "$INSTALL_DIR" ]]; then
    run_step "Removing ${INSTALL_DIR}" rm -rf "$INSTALL_DIR"
    if id -u "$SYSTEM_USER" >/dev/null 2>&1; then
      userdel "$SYSTEM_USER" >>"$LOG_FILE" 2>&1 || true
      success "Removed system user '${SYSTEM_USER}'"
    fi
  elif [[ -d "$INSTALL_DIR" ]]; then
    info "Preserved directory ${INSTALL_DIR} (and .env)"
  fi

  printf "\n"
  success "Iris Server has been uninstalled."
  printf "\n"
}

# ------------------------------------------------------------------------------
# Interactive Menu & CLI Argument Parser
# ------------------------------------------------------------------------------
print_help() {
  cat <<EOF
Usage: sudo $0 <command> [options]

Commands:
  install       Install Iris Server, PostgreSQL 16 (Docker), and systemd service
  update        Pull/sync updates, rebuild, migrate Prisma schema, and restart service
  status        Show service state, PostgreSQL health, live /health probe, and logs
  uninstall     Stop & remove systemd service, CLI shortcut, and optionally purge data
  help          Show this help message

Options:
  --dir <path>         Installation directory (default: ${DEFAULT_INSTALL_DIR})
  --port <port>        HTTP/Socket.IO port (default: ${DEFAULT_PORT})
  --cors <origin>      Allowed CORS origin (default: ${DEFAULT_CORS_ORIGIN})
  --db-mode <mode>     Database mode: docker | external (default: docker)
  --db-url <url>       PostgreSQL connection string when using --db-mode external
  --repo <url>         Git repository URL when installing via curl pipe
  --branch <name>      Git branch name (default: main)
  --purge              Remove installation directory and PostgreSQL volume on uninstall
  -y, --yes            Non-interactive mode (accept defaults)
  -h, --help           Show this help message
EOF
}

show_interactive_menu() {
  while true; do
    local quick_state="${C_MUTED}not installed${C_RESET}"
    if detect_install_dir; then
      if has_systemd && systemctl is-active --quiet "$SERVICE_NAME" 2>/dev/null; then
        quick_state="${C_GREEN}installed • running${C_RESET}"
      else
        quick_state="${C_YELLOW}installed • stopped${C_RESET}"
      fi
    fi

    printf "  %sDetected State:%s %s (%s)\n\n" "$C_MUTED" "$C_RESET" "$quick_state" "$INSTALL_DIR"
    printf "  %s1)%s  Install Iris Server\n" "$C_CYAN$C_BOLD" "$C_RESET"
    printf "  %s2)%s  Update Iris Server\n" "$C_CYAN$C_BOLD" "$C_RESET"
    printf "  %s3)%s  Status & Live Health\n" "$C_CYAN$C_BOLD" "$C_RESET"
    printf "  %s4)%s  Uninstall Iris Server\n" "$C_RED$C_BOLD" "$C_RESET"
    printf "  %s0)%s  Exit\n\n" "$C_MUTED" "$C_RESET"

    local choice
    choice="$(prompt_value "Select an option [0-4]" "3")"
    case "$choice" in
      1) ACTION="install"; cmd_install; break ;;
      2) ACTION="update"; cmd_update; break ;;
      3) ACTION="status"; cmd_status; break ;;
      4) ACTION="uninstall"; cmd_uninstall; break ;;
      0|q|Q|exit) printf "\n"; exit 0 ;;
      *) warn "Invalid selection: '$choice'. Please enter 0-4." ;;
    esac
  done
}

parse_args() {
  while [[ $# -gt 0 ]]; do
    case "$1" in
      install|update|status|uninstall|help)
        ACTION="$1"
        shift
        ;;
      --dir)
        INSTALL_DIR="${2:?Missing value for --dir}"
        shift 2
        ;;
      --port)
        APP_PORT="${2:?Missing value for --port}"
        shift 2
        ;;
      --cors)
        CORS_ORIGIN="${2:?Missing value for --cors}"
        shift 2
        ;;
      --db-mode)
        DB_MODE="${2:?Missing value for --db-mode}"
        [[ "$DB_MODE" == "docker" || "$DB_MODE" == "external" ]] || fail "--db-mode must be 'docker' or 'external'"
        shift 2
        ;;
      --db-url)
        EXTERNAL_DB_URL="${2:?Missing value for --db-url}"
        shift 2
        ;;
      --repo)
        REPO_URL="${2:?Missing value for --repo}"
        shift 2
        ;;
      --branch)
        REPO_BRANCH="${2:?Missing value for --branch}"
        shift 2
        ;;
      --purge)
        PURGE_DATA="true"
        shift
        ;;
      -y|--yes|--non-interactive)
        NON_INTERACTIVE="true"
        shift
        ;;
      -h|--help)
        ACTION="help"
        shift
        ;;
      *)
        fail "Unknown argument: '$1'. Run '$0 --help' for usage."
        ;;
    esac
  done
}

main() {
  init_colors
  parse_args "$@"

  if [[ "$ACTION" == "help" ]]; then
    print_help
    exit 0
  fi

  print_banner

  case "$ACTION" in
    "") show_interactive_menu ;;
    install) cmd_install ;;
    update) cmd_update ;;
    status) cmd_status ;;
    uninstall) cmd_uninstall ;;
  esac
}

main "$@"
