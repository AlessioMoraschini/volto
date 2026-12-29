#!/bin/sh
# Forwards a hook payload to the local Volto server. Silent, and a no-op when no face is open.
f="$HOME/.volto/server"
[ -f "$f" ] || exit 0
read -r port token < "$f"
curl -s -m 2 --noproxy '*' -o /dev/null --data-binary @- "http://127.0.0.1:$port/hook?k=$token&term=$VOLTO_TERM" 2>/dev/null
exit 0
