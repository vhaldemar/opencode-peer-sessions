#!/bin/bash
# The live stand of the plugin: one isolated server of OpenCode, a model
# without intelligence, two sessions in it, and one letter between them. The
# server, the data and the config live in a separate directory and touch
# nothing of the OpenCode of this machine.
#
# Usage, from the root of the repository:
#   bash probe/run.sh [port]
set -u
HERE="$(cd "$(dirname "$0")" && pwd)"
REPO="$(cd "$HERE/.." && pwd)"
P="${P:-/tmp/opencode/peer-sessions-probe}"
PORT="${1:-41734}"
BUN="${BUN:-$REPO/node_modules/.bin/bun}"
[ -x "$BUN" ] || BUN="$(command -v bun)"
MODEL_PORT=$((PORT + 1))

# What the previous run left running is stopped: the stand has its own ports and files.
for f in "$P/server.pid" "$P/model.pid"; do [ -f "$f" ] && kill "$(cat "$f")" 2>/dev/null; done
for port in $PORT $MODEL_PORT; do fuser -k -n tcp "$port" >/dev/null 2>&1; done
sleep 1
rm -rf "$P"; mkdir -p "$P"/{config,data,state,cache,run}
export OPENCODE_DISABLE_AUTOUPDATE=1 OPENCODE_DISABLE_MODELS_FETCH=1
export OPENCODE_CONFIG_DIR="$P/config" XDG_DATA_HOME="$P/data" XDG_STATE_HOME="$P/state" XDG_CACHE_HOME="$P/cache"
export PEER_SESSIONS_LOG="$P/plugin.log"
# A throwaway password of the server: the windows and the requests below use it.
export OPENCODE_PASSWORD="probe-$PORT-throwaway" OPENCODE_SERVER_PASSWORD="probe-$PORT-throwaway"

(cd "$HERE" && nohup "$BUN" run model-server.ts "$MODEL_PORT" > "$P/model.out" 2>&1 & echo $! > "$P/model.pid")
export OPENCODE_CONFIG_CONTENT=$(cat <<JSON
{"plugins":[{"package":"$REPO"}],"provider":{"fake":{"npm":"@ai-sdk/openai-compatible","name":"Fake","options":{"baseURL":"http://127.0.0.1:$MODEL_PORT/v1","apiKey":"fake"},"models":{"fake":{"name":"Fake"}}}},"model":"fake/fake"}
JSON
)
(cd "$P/run" && nohup opencode serve --hostname 127.0.0.1 --port "$PORT" > "$P/server.out" 2>&1 & echo $! > "$P/server.pid")
for _ in $(seq 1 60); do
  (echo > "/dev/tcp/127.0.0.1/$PORT") 2>/dev/null && (echo > "/dev/tcp/127.0.0.1/$MODEL_PORT") 2>/dev/null && break
  sleep 0.5
done
# The plugin is loaded a few seconds after the server starts.
for _ in $(seq 1 40); do [ -f "$P/plugin.log" ] && break; sleep 0.5; done

api() { curl -s --max-time 20 -H "Authorization: Basic $(printf 'opencode:%s' "$OPENCODE_PASSWORD" | base64 -w0)" "$@"; }

# One turn of a window of a session: `opencode run`, connected to the server of the stand.
talk() { (cd "$P/run" && opencode run --server "http://127.0.0.1:$PORT" --format json --title "$1" "$2" > "$P/run-$1.json" 2>&1); }
id_of() { grep -o '"sessionID":"ses_[A-Za-z0-9]*"' "$P/run-$1.json" | head -1 | cut -d'"' -f4; }

messages() {
  api --max-time 20 "http://127.0.0.1:$PORT/api/session/$1/message?directory=$P/run" > "$P/messages-$1.json"
  python3 "$HERE/show-messages.py" "$P/messages-$1.json"
}

echo "== 1. bob shows life and rests"
talk bob "introduce yourself"; BOB=$(id_of bob)
echo "== 2. alice lists the peers and sends a letter to the only other session"
talk alice "ping"; ALICE=$(id_of alice)
echo "sessions: alice=$ALICE bob=$BOB"
echo "== 3. the letter woke bob: the turn of a resting session"
sleep 6

echo "=== bob, after the letter (a synthetic message with the letter, then its answer)"
messages "$BOB"
echo "=== alice"
messages "$ALICE"
echo "=== the commands of the plugin: $(api "http://127.0.0.1:$PORT/api/command" | python3 -c 'import sys,json; d=json.load(sys.stdin); d=d.get("data",d); print(sorted(c["name"] for c in d if c["name"].startswith("peer")))')"
echo "=== the journal of the plugin"
cat "$P/plugin.log" | grep -v '"message":"plugin loaded"'
echo "   ... and $(grep -c '"message":"plugin loaded"' "$P/plugin.log") lines of loading"

kill "$(cat "$P/server.pid")" "$(cat "$P/model.pid")" 2>/dev/null
