#!/bin/bash
set -u

setup=/usr/local/lib/factorydeck-runner-setup/main.ts
plan="$HOME/.config/factorydeck/runner-start.plan"
variables=(
  FACTORYDECK_URL FACTORYDECK_RUNNER_TOKEN FACTORYDECK_RUNNER_NAME
  FACTORYDECK_RUNNER_SLOTS FACTORYDECK_RUNNER_LABELS
  GH_TOKEN GH_HOST GITLAB_TOKEN GITLAB_HOST GIT_USER_NAME GIT_USER_EMAIL
  CLAUDE_CODE_OAUTH_TOKEN ANTHROPIC_API_KEY OPENAI_API_KEY
  FACTORYDECK_SKILLS_SOURCE
)

shopt -s extglob
for name in "${variables[@]}"; do
  given="${!name-}"
  given="${given##+([[:space:]])}"
  given="${given%%+([[:space:]])}"
  if [ -z "$given" ]; then
    unset "$name"
  else
    export "$name=$given"
  fi
done

if [ -n "${GH_TOKEN:-}" ] && [ "${GH_HOST:-github.com}" != github.com ] && [ -z "${GH_ENTERPRISE_TOKEN:-}" ]; then
  export GH_ENTERPRISE_TOKEN="$GH_TOKEN"
fi

mkdir -p "$(dirname "$plan")"
rm -f "$plan"
node --disable-warning=ExperimentalWarning "$setup" "$plan" "$@"
code=$?
if [ "$code" != 0 ]; then
  rm -f "$plan"
  exit "$code"
fi

mapfile -d '' -t fields <"$plan"
rm -f "$plan"
name="${fields[0]:-}"
[ -z "$name" ] || export FACTORYDECK_RUNNER_NAME="$name"

runner_args=("${fields[@]:1}")
url=()
if [ "${#runner_args[@]}" -gt 0 ] && [ "${runner_args[0]:0:1}" != - ]; then
  url=("${runner_args[0]}")
fi
factorydeck push "${url[@]}" &
exec factorydeck runner start "${runner_args[@]}"
