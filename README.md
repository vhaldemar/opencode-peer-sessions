# opencode-peer-sessions

An OpenCode plugin: messages between **equal** sessions of one OpenCode server (in different directories of the same server). No sub-agents and no hierarchy: any session can name any other and send it a letter.

## How it works

- Each copy of the plugin (one per directory) keeps a record of its session in the shared plugin storage: name, directory, state (busy / idle), title, time of last life and inbound policy. A session is present for 24 hours after its last sign of life.
- The signs of life are the hooks `session.prompt` (a turn started) and `experimental.idle` (a turn ended), and any call of a tool or a command of the plugin.
- Tools of the model:
  - `peer_list` — the sessions this one can talk to.
  - `peer_send` — a letter to another session. While the receiver is busy, the letter reaches it on its next step (`delivery: "steer"`); an idle session gets it as a new turn (`"queue"`). Delivered means "the letter is accepted", not "read".
- The inbound policy (option `inboundPolicy`): `accept` (default), `auto` (only from the same directory), `hold` (kept in a queue), `refuse`.
- User commands (commands of the interface part: the model takes no part in them and they spend no turn):
  - `/peers`, `/peers-inbox` — a window with the other sessions, the name of this session and the messages held for it. Inside the window: `r` — ask again, `1`–`9` — pass the held message with that number to this session, `d` — forget all the held messages, `Esc` — close.
  - `/peer-name <name>` — the name of this session (one word of up to 64 signs); without a name, a dialog that says the current name and asks for a new one. All three commands are in the command palette too (Ctrl+P).

## Install

From the GitHub repository (the package is not published to npm):

```json
{
  "plugins": [{ "package": "https://github.com/vhaldemar/opencode-peer-sessions" }]
}
```

Or from a local directory:

```json
{
  "plugins": [{ "package": "/path/to/opencode-peer-sessions" }]
}
```

Plugin options:

| Option | Meaning |
|---|---|
| `name` | the name other sessions use to address the sessions of this directory |
| `inboundPolicy` | `accept` \| `auto` \| `hold` \| `refuse` |

## Development

- SDK — `@opencode/plugin@2.5.1`, entered through `@opencode/plugin/effect` (`Plugin.define`, `Effect`).
- `npm run typecheck`, `npm test`.
- The stand on a real OpenCode: `bash probe/run.sh` — an isolated server, a model without intelligence and one letter between two sessions.
- The journal of the plugin: the variable `PEER_SESSIONS_LOG` sets the file (by default `~/.local/share/opencode/log/opencode-peer-sessions.log`).

## Limitations

- Sessions of one OpenCode server: separate `opencode` processes do not see each other.
- The policies `auto`, `hold` and `refuse` are verified by unit tests only.
- The plugin is verified on OpenCode 2.5.1.

## License

MIT, see [LICENSE](LICENSE). The borrowed ideas and their license are in [NOTICES](NOTICES).

## Comparison with [jkrandom-sudo/opencode-plugin-peers](https://github.com/jkrandom-sudo/opencode-plugin-peers)

Both plugins let independent OpenCode sessions exchange letters without sub-agents. The main difference is the version of OpenCode: this plugin is written on the OpenCode v2 plugin interface (`@opencode/plugin`, verified on 2.5.1), and opencode-plugin-peers on the former one (`@opencode-ai/plugin` 1.x).

| | opencode-plugin-peers | opencode-peer-sessions |
|---|---|---|
| OpenCode plugin interface | former, `@opencode-ai/plugin` 1.x (support declared from 1.18.0) | v2, `@opencode/plugin` (verified on 2.5.1) |
| Who sees whom | Separate `opencode` processes on one machine | Sessions of one OpenCode server |
| Child sessions as addressees | Yes | No, equal sessions only |
| Commands | The result inside the session | A window of the interface; the model takes no part |

## What is taken from [jkrandom-sudo/opencode-plugin-peers](https://github.com/jkrandom-sudo/opencode-plugin-peers)

- The inbound policy (`accept` / `auto` / `hold` / `refuse`) and the queue of held messages with a command to look at it.
- The idea of addressing by a name that must not be ambiguous.

No file of that project is used here. Its license is in [NOTICES](NOTICES).
