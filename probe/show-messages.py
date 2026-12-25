"""Prints the messages of a session file of the stand as one line: the kinds of the messages in their order."""
import json, sys

try:
    data = json.load(open(sys.argv[1]))["data"]
except Exception as error:  # noqa: BLE001
    print("   not read:", error)
    sys.exit()
print("   ", " -> ".join("PEER-LETTER" if (m.get("metadata") or {}).get("peerMessage") else m.get("type", "?") for m in data))
