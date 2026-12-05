#!/bin/bash
set -u
shopt -s extglob

status_file=/proc/self/status
cgroup_root=/sys/fs/cgroup
data_root=/var/lib/docker
run_root=/var/run
dockerd_log=/var/log/dockerd.log
wait_seconds=30
probe_seconds=2
pause_seconds=0.5
runner_uid=1000
no_daemon_message='No Docker daemon in this runner: projects whose checks need their own services cannot run here.'

exec_runner() {
  local session=() command=(factorydeck-runner-start)
  [ -z "${own_session:-}" ] || session=(setsid)
  [ -z "${runner_only:-}" ] || command=(factorydeck runner start)
  if [ "$(id -u)" = 0 ]; then
    export HOME=/home/runner USER=runner LOGNAME=runner
    exec "${session[@]}" setpriv --reuid="$runner_uid" --regid="$runner_uid" --init-groups -- "${command[@]}" "$@"
  fi
  exec "${session[@]}" "${command[@]}" "$@"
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
  local LC_ALL=C.UTF-8
  line="$(grep -v '^[[:space:]]*$' "$dockerd_log" 2>/dev/null | tail -n 1)"
  printf '%s' "${line:0:200}"
}

microseconds() {
  local whole="${1%%.*}" fraction=
  [[ "$1" != *.* ]] || fraction="${1#*.}"
  fraction="${fraction}000000"
  echo $((10#${whole:-0} * 1000000 + 10#${fraction:0:6}))
}

seconds_of() {
  printf '%d.%06d' $(($1 / 1000000)) $(($1 % 1000000))
}

now_microseconds() {
  local now="${EPOCHREALTIME/[.,]/}"
  echo $((10#$now))
}

start_daemon() {
  nest_cgroups
  rm -f "$run_root/docker.pid" "$run_root/docker/containerd/containerd.pid"
  mkdir -p "$data_root" "$(dirname "$dockerd_log")"
  setsid dockerd --data-root "$data_root" --shutdown-timeout 5 >"$dockerd_log" 2>&1 &
  dockerd_pid=$!
  local probe_us
  probe_us="$(microseconds "$probe_seconds")"
  local deadline=$(($(now_microseconds) + $(microseconds "$wait_seconds"))) remaining
  while :; do
    stop_if_signalled
    remaining=$((deadline - $(now_microseconds)))
    ((remaining > 0)) || break
    if timeout "$(seconds_of $((remaining < probe_us ? remaining : probe_us)))" docker info >/dev/null 2>&1; then
      return 0
    fi
    stop_if_signalled
    if (($(now_microseconds) >= deadline)) || ! kill -0 "$dockerd_pid" 2>/dev/null; then
      break
    fi
    sleep "$pause_seconds"
  done
  stop_if_signalled
  echo "Docker did not start: $(last_error_line)" >&2
  stop_daemon
  return 1
}

stop_daemon() {
  [ -n "${dockerd_pid:-}" ] || return 0
  kill -TERM "$dockerd_pid" 2>/dev/null || true
  while kill -0 "$dockerd_pid" 2>/dev/null; do
    wait "$dockerd_pid" 2>/dev/null
  done
  dockerd_pid=
}

stop_if_signalled() {
  [ -n "$pending_signal" ] || return 0
  stop_daemon
  exit $((128 + $(kill -l "$pending_signal")))
}

case "${1:-}" in
  --version | --help) runner_only=1 exec_runner "$@" ;;
esac

case "$(docker_mode)" in
  external) exec_runner "$@" ;;
  off)
    echo "$no_daemon_message" >&2
    exec_runner "$@"
    ;;
esac

interrupted=0
pending_signal=
runner_pid=
forward() {
  interrupted=1
  if [ -n "$runner_pid" ]; then
    kill -"$1" "$runner_pid" 2>/dev/null || true
  else
    pending_signal=$1
  fi
}
trap 'forward TERM' TERM
trap 'forward INT' INT
trap 'forward HUP' HUP

start_daemon || exec_runner "$@"
stop_if_signalled

own_session=1 exec_runner "$@" &
runner_pid=$!
if [ -n "$pending_signal" ]; then
  kill -"$pending_signal" "$runner_pid" 2>/dev/null || true
fi
while :; do
  interrupted=0
  wait "$runner_pid"
  runner_status=$?
  [ "$interrupted" = 1 ] || break
done

stop_daemon
exit "$runner_status"
