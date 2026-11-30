#!/usr/bin/env bash
# Run from the AVoiceAway repository root using Git Bash on Windows.
# Download only; do not execute third-party hooks or skill scripts automatically.
set -euo pipefail
ROOT="$(git rev-parse --show-toplevel)"
cd "$ROOT"
DEST="$ROOT/.claude/skills"
CACHE="$ROOT/.claude/skill-sources"
mkdir -p "$DEST" "$CACHE"
# Keep downloaded third-party materials out of the hackathon original-code count.
EXCLUDE="$(git rev-parse --git-path info/exclude)"
mkdir -p "$(dirname "$EXCLUDE")"
for entry in '/.claude/skills/' '/.claude/skill-sources/' '/.claude/skills-manifest.tsv'; do
  grep -Fxq "$entry" "$EXCLUDE" 2>/dev/null || printf '\n%s\n' "$entry" >> "$EXCLUDE"
done
MANIFEST="$ROOT/.claude/skills-manifest.tsv"
touch "$MANIFEST"
failures=0
fetch() {
  local name="$1" url="$2" path="$CACHE/$1"
  if [[ ! -d "$path/.git" ]]; then
    if ! GIT_TERMINAL_PROMPT=0 git clone --depth 1 "$url" "$path"; then
      printf 'UNAVAILABLE: %s\n' "$url" >&2
      return 1
    fi
  fi
  printf 'SOURCE %s %s\n' "$name" "$(git -C "$path" rev-parse HEAD)"
}
install_one() {
  local repo="$1" wanted="$2" src='' candidate name target sha
  while IFS= read -r -d '' candidate; do
    name="$(sed -n 's/^name:[[:space:]]*//p' "$candidate" | head -n 1 | tr -d '\r' | tr -d '\"' | tr -d "'")"
    if [[ "$(basename "$(dirname "$candidate")")" == "$wanted" || "$name" == "$wanted" ]]; then
      src="$(dirname "$candidate")"; break
    fi
  done < <(find "$CACHE/$repo" -name SKILL.md -type f -print0)
  if [[ -z "$src" ]]; then printf 'MISSING: %s/%s\n' "$repo" "$wanted" >&2; return 1; fi
  name="$(sed -n 's/^name:[[:space:]]*//p' "$src/SKILL.md" | head -n 1 | tr -d '\r' | tr -d '\"' | tr -d "'")"
  [[ "$name" =~ ^[a-zA-Z0-9][a-zA-Z0-9_-]*$ ]] || { printf 'Invalid skill name: %s\n' "$src" >&2; return 1; }
  target="$DEST/$name"
  sha="$(git -C "$CACHE/$repo" rev-parse HEAD)"
  if [[ -e "$target" || -L "$target" ]]; then printf 'SKIP existing: %s\n' "$name"; return 0; fi
  cp -R "$src" "$target"
  printf '%s\t%s\t%s\n' "$name" "$repo" "$sha" >> "$MANIFEST"
  printf 'INSTALLED /%s (%s)\n' "$name" "$repo"
}
install_group() {
  local repo="$1" url="$2"; shift 2
  if fetch "$repo" "$url"; then
    for skill in "$@"; do install_one "$repo" "$skill" || failures=$((failures+1)); done
  else failures=$((failures+1)); fi
}
install_group anthropic https://github.com/anthropics/skills.git frontend-design webapp-testing mcp-builder brand-guidelines doc-coauthoring claude-api pdf pptx
install_group impeccable https://github.com/pbakaus/impeccable.git impeccable
install_group vercel https://github.com/vercel-labs/agent-skills.git react-best-practices composition-patterns web-design-guidelines deploy-to-vercel
install_group superpowers https://github.com/obra/superpowers.git systematic-debugging test-driven-development brainstorming writing-plans verification-before-completion
# Reference-only by default: duplicates, templates, and unreviewed automation are not activated.
for spec in 'hackathon-marketplace https://github.com/asadullah48/hackathon-skills-marketplace.git' 'trailblazers https://github.com/ai-trailblazers/hackathon-skills.git' 'awesome https://github.com/SHADOWPR0/awesome-claude-skills.git'; do
  read -r repo url <<< "$spec"
  fetch "$repo" "$url" || failures=$((failures+1))
done
# Opt in to these third-party role skills only after reviewing their contents.
if [[ "${INSTALL_TRAILBLAZERS:-0}" == 1 && -d "$CACHE/trailblazers/.git" ]]; then
  for skill in product research ngrok; do install_one trailblazers "$skill" || failures=$((failures+1)); done
fi
printf '\nInstalled skill directories:\n'
find "$DEST" -mindepth 2 -maxdepth 2 -name SKILL.md -print
printf '\nReview skill instructions and bundled scripts before use. Restart Claude Code.\n'
printf 'Failures or unavailable requested items: %s\n' "$failures"
[[ "$failures" == 0 ]]
