#!/bin/bash
set -u

setup=/usr/local/lib/factorydeck-runner-setup/main.ts
plan="$HOME/.config/factorydeck/runner-start.plan"
variables=(
  FACTORYDECK_URL FACTORYDECK_RUNNER_TOKEN FACTORYDECK_RUNNER_NAME
  FACTORYDECK_RUNNER_SLOTS FACTORYDECK_RUNNER_LABELS
  GH_TOKEN GH_HOST GITLAB_TOKEN GITLAB_HOST GIT_USER_NAME GIT_USER_EMAIL
  LINEAR_API_KEY JIRA_EMAIL JIRA_API_TOKEN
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

export PATH="$HOME/.local/share/factorydeck/agent-clis/bin:$PATH"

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

factorydeck push &
exec factorydeck runner start "${fields[@]:1}"
