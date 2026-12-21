# Local testing

```
npm install        # once
npm start          # serves this folder and prints the address
```

Options: `node dev-server.mjs [static-dir] [--port 8080] [--host 127.0.0.1] [--open] [--quiet]`

- Pass a folder to serve something else, e.g. `node dev-server.mjs ../public`.
- If the port is taken it moves to the next free one and prints the real address.
- It also runs a Wisp tunnel at `/wisp/`, and `proxy.html` uses it automatically when opened from
  localhost, so the browser page works with no external server. (A tunnel saved in Settings wins.)
- Service workers need https or localhost, so open the proxy at the `Local` address, not the LAN one.
- With the default host it only listens on this machine and the tunnel may reach your own local
  services (handy for testing). With `--host 0.0.0.0` that access is switched off.
