import { join } from "node:path"
import { tmpdir } from "node:os"

// The journal of the plugin goes to a file of this run, not to the journal of the plugin of the user.
process.env.PEER_SESSIONS_LOG = join(tmpdir(), `opencode-plugin-peer-sessions-test-${process.pid}.log`)
