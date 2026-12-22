# 📁 Matts Files

A **hyper-optimized, lightweight file manager + IPK installer** for old LG webOS TVs.
Browse local/USB files, download IPKs from a URL, and install them with one tap — no bloat.

Built for **LG 50UM7300AUE** (webOS 4.x) and similar low-RAM TVs.

## ✨ Features

- **Install IPK from URL** — paste a direct `.ipk` link, hit *Download + Install*
- **Browse USB / local files** — navigate shared folders, double-tap any `.ipk` to install
- **Recent history** — see everything you've installed, re-run with one tap
- **Keyboard-first** — built for the TV remote (↑/↓ to navigate, Enter to select)
- **Native download** — uses the TV's own `curl`/`wget`, bypasses the browser's CORS block
- **Root-powered install** — shells out to `arcm install` via a bundled native service
- **Tiny** — ~11 KB IPK, no frameworks, no heavy dependencies

## 🏗️ Architecture

```
webos-filemanager/
├── appinfo.json          # webOS app manifest (type: web)
├── index.html            # UI (pure HTML/CSS, dark Uchiha-red theme)
├── app.js                # app logic (ES5, no frameworks)
├── icon.png / icon-large.png
├── service/              # native Node.js service (runs as root on the TV)
│   ├── service.js        # install / list / download commands
│   ├── services.json     # service API declaration
│   └── package.json
├── build.py              # packages app + service into an .ipk
├── server.py             # local test server (fakes luna for desktop browser)
├── test/                 # desktop test harness
├── manifest.json         # Homebrew Channel release manifest
└── release/              # built .ipk lands here
```

### How IPK install works

webOS web apps **can't install IPKs directly**. This app bundles a **native service**
that runs as root and shells out to:

```sh
arcm install --ipk /path/to/file.ipk
```

The web UI handles the download (via the service's `download` command, which uses
`curl`/`wget` natively — no CORS issues) and then calls the service's `install` command.

## 📦 Building

```sh
python3 build.py
# → release/org.mattkland.webosfilemgr_0.1.0_all.ipk
```

## 📲 Installing on your TV

**Option A — USB (recommended, most reliable):**
1. Copy the `.ipk` from `release/` to a FAT32 USB drive
2. Plug USB into the TV
3. Open **Homebrew Channel** → find `Matts Files` → tap it
4. Done!

**Option B — Homebrew Channel repo:**
Add this app to your Homebrew Channel via a custom repo (see `manifest.json`).

**Option C — Dev Manager (⚠️ may wipe root):**
Install the IPK via webOS Dev Manager. *Note: on some TVs this has wiped root +
Homebrew before — use USB instead if possible.*

## 🧪 Testing on your computer

```sh
python3 server.py
# → http://localhost:8090
```

The test server fakes the `luna` service API so you can click around the UI in a
desktop browser. Service calls hit `/service/<method>` and run locally.

## 🔐 Permissions

| Permission | Why |
|---|---|
| `internetClient` | Download IPKs from URLs |
| `access.sharedfiles` | Browse USB / local storage |
| `access.device-ids` | Identify the TV (service registration) |

## 📄 License

MIT — see [LICENSE](LICENSE).

---

Made with ❤️ for the webOS TV community.
