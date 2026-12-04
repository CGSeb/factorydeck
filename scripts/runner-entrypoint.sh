#!/bin/bash
set -u
shopt -s extglob

status_file=/proc/self/status
cgroup_root=/sys/fs/cgroup
data_root=/var/lib/docker
dockerd_log=/var/log/dockerd.log
wait_seconds=30
runner_uid=1000
no_daemon_message='No Docker daemon in this runner: projects whose checks need their own services cannot run here.'

exec_runner() {
  if [ "$(id -u)" = 0 ]; then
    export HOME=/home/runner USER=runner LOGNAME=runner
    exec setpriv --reuid="$runner_uid" --regid="$runner_uid" --init-groups -- factorydeck runner start "$@"
  fi
  exec factorydeck runner start "$@"
}

docker_mode() {
  if [ -n "${DOCKER_HOST:-}" ]; then
    echo external
    return
  fi
  local setting="${FACTORYDECK_DOCKER:-}"
  setting="${setting##+([[:space:]])}"
  setting="${setting%%+([[:space:]])}"
  if [ "${setting,,}" = off ]; then
    echo off
    return
  fi
  local capabilities
  capabilities="$(awk '/^CapEff:/ { print $2 }' "$status_file" 2>/dev/null)"
  if [[ "$capabilities" =~ ^[0-9a-fA-F]+$ ]] && (((16#$capabilities >> 21) & 1)) && [ "$(id -u)" = 0 ]; then
    echo daemon
  else
    echo off
  fi
}

nest_cgroups() {
  [ -f "$cgroup_root/cgroup.controllers" ] || return 0
  mkdir -p "$cgroup_root/init" 2>/dev/null || return 0
  xargs -rn1 <"$cgroup_root/cgroup.procs" >"$cgroup_root/init/cgroup.procs" 2>/dev/null || true
  sed -e 's/ / +/g' -e 's/^/+/' <"$cgroup_root/cgroup.controllers" >"$cgroup_root/cgroup.subtree_control" 2>/dev/null || true
}

last_error_line() {
  local line
  line="$(grep -v '^[[:space:]]*$' "$dockerd_log" 2>/dev/null | tail -n 1)"
  printf '%s' "${line:0:200}"
}

start_daemon() {
  nest_cgroups
  mkdir -p "$data_root" "$(dirname "$dockerd_log")"
  dockerd --data-root "$data_root" --shutdown-timeout 5 >>"$dockerd_log" 2>&1 &
  dockerd_pid=$!
  local deadline=$((SECONDS + wait_seconds))
  while :; do
    if docker info >/dev/null 2>&1; then
      return 0
    fi
    if ((SECONDS >= deadline)) || ! kill -0 "$dockerd_pid" 2>/dev/null; then
      break
    fi
    sleep 0.5
  done
  echo "Docker did not start: $(last_error_line)" >&2
  stop_daemon
  return 1
}

stop_daemon() {
  [ -n "${dockerd_pid:-}" ] || return 0
  kill -TERM "$dockerd_pid" 2>/dev/null || true
  wait "$dockerd_pid" 2>/dev/null || true
  dockerd_pid=
}

case "${1:-}" in
  --version | --help) exec_runner "$@" ;;
esac

case "$(docker_mode)" in
  external) exec_runner "$@" ;;
  off)
    echo "$no_daemon_message" >&2
    exec_runner "$@"
    ;;
esac

start_daemon || exec_runner "$@"

interrupted=0
forward() {
  interrupted=1
  kill -"$1" "$runner_pid" 2>/dev/null || true
}
trap 'forward TERM' TERM
trap 'forward INT' INT
trap 'forward HUP' HUP

exec_runner "$@" &
runner_pid=$!
while :; do
  interrupted=0
  wait "$runner_pid"
  runner_status=$?
  [ "$interrupted" = 1 ] || break
done

stop_daemon
exit "$runner_status"
