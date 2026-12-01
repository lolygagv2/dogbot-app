# Even Realities G2 — Program Notes (merged 2026-08-04)

_Originally a 2026-08-02 research handoff. Updated 2026-08-04 to merge what actually happened across three parallel Claude Code sessions (wimzrelay, wimzapp, /home). This is the shared cross-repo picture; per-track detail lives in the sources listed under each track._

## Project map

| Track | Path | Repo | Status |
|---|---|---|---|
| Claude Code on glasses | (global npm: `@evenrealities/even-terminal`) | — | **Working on hardware 2026-08-04** |
| Custom HUD scaffold | `~/g2-claude-hud` | none yet | Working scaffold, parked (superseded by even-terminal) |
| Ring Lab (STDFORU ring proof) | `~/ringlab` | lolygagv2/ringrepo (private) | Phase 1 done → led to phase 2 |
| MentraOS fork w/ ring input | `~/mentraos` (branch `ring-input`) | lolygagv2/mentraos-ring (private) | **Ring capture verified on hardware 2026-08-04**; Swift not yet compiled (needs Mac/Codemagic) |
| ESP32 ring relay | `~/ringrelay-idf` (mirrored in fork `hardware/ring-relay/idf/`) | in fork | Working; button codes decoded |
| gongan translator | `~/gongan` | **not a git repo yet** | Server app written (Jul 28), untested on hardware. Note: `~/wimzapp/gongan/` is an empty stray dir — ignore/delete. |

## Track 1: Claude Code on the glasses (wimzrelay session, 2026-08-02→04)

**Working.** `@evenrealities/even-terminal` (official npm, installed globally) runs Claude Code as a child process, streams the terminal to the G2 display, and maps ring gestures to keystrokes. Run e.g. `even-terminal -p 3600 -t <token>`; connect the Even app **manually** with URL + token — its printed QR encodes the WSL NAT IP, which the phone can't reach.

WSL networking (applies to ANY server the phone must reach):
- WSL is NAT mode; phone must use the **Windows LAN IP**, with ports forwarded into WSL via `C:\Users\Public\g2-portproxy.ps1` (run elevated; currently forwards 5173, 8300, 3600). WSL IP is hardcoded in it and **changes across reboots** — `hostname -I`, edit, re-run.
- **NordVPN on the PC blocks inbound LAN below Windows Firewall** — enable "Local network discovery" or disconnect. Phone must be on the same Wi-Fi, no phone-side VPN.
- **Tailscale is now the preferred path (set up 2026-08-11):** WSL machine `aisensei` = **100.96.90.69**, phone `iphone-14-pro-max` = 100.83.77.13, both on hill.morgan@'s tailnet. Even app connects to `http://100.96.90.69:3600` — no portproxy, no WSL-IP-changed-on-reboot problem, no NordVPN issue, works off home Wi-Fi. If it drops: `sudo tailscale up` in WSL + toggle in phone app. The portproxy/LAN notes above remain as fallback.
- Other escape hatch: `even-terminal --expose pinggy` (temp public tunnel).

Custom HUD scaffold at `~/g2-claude-hud` (Even Hub SDK plugin on :5173 + zero-dep event bridge on :8300; hooks in `~/.claude/settings.json` POST session events to it). Parked but functional — useful base for custom glasses displays.

## Track 2: Ring input → MentraOS (wimzapp session, 2026-08-03→04)

Goal chain: cheap STDFORU "TikTok" ring as glasses controller → MentraOS fork → gongan. Full architecture doc: `mobile/RING_INPUT_FORK.md` in the fork; detailed memory in wimzapp's project memory (`mentraos-ring-fork`, `ring-lab-g2-project`).

Highlights (hardware-verified unless noted):
- MentraOS routes all controller input through one `touch_event` pipe; the fork's `MediaRemoteRing.swift` impersonates a controller — zero JS consumer changes. Ring events reach a backgrounded miniapp even with the phone locked.
- **Lock-safe gesture budget is only `single_tap` / `swipe_up` / `swipe_down`.** Design all ring UX around those three.
- **STDFORU ring firmware consumes double-clicks** (double-O = redial, double-up = home). No same-button-repeat gestures; use two-button chords.
- The ring is **Bluetooth Classic HID** (keyboard "D02"), not BLE. ESP32 relay requires ESP-IDF + Bluedroid Classic-only HID host (`esp_bt_hid_host_*`); NimBLE / Arduino ESP32 / `esp_hidh` unified API are dead ends. Button codes + O-hold length disambiguation documented in wimzapp memory.
- The G2's Even firmware menu is R1-only, but it isn't needed: `RingLauncher.tsx` draws its own app menu via `engine.display.text()`.
- iOS now-playing claim gets evicted by MentraOS's own audio; defended by observers + 4s poll (`reassertIfNeeded`), silent player at volume 1.0.
- G2 display gotcha (unconfirmed): `G2.sendTextAt` silently drops text when `use_native_dashboard` (default TRUE) is showing.

## Track 3: gongan — diarized Korean→English captions (`~/gongan`)

MentraOS *server* app (Bun/TS, written 2026-07-28): glasses mics → Deepgram streaming STT (ko, diarize) → LLM translation with rolling context → speaker-tagged (①②③) English on the glasses, plus a phone webview "reply composer" (English → register-matched Korean + romanization + TTS whisper). Untested on hardware; test protocol in its README (simulated glasses first). Not yet under git.

## Platform research (2026-08-02, still valid)

- **Even Hub** plugins = web apps in a phone WebView; glasses render output, send input over BLE. Display 576×288/eye, monochrome green, 16 gray levels. No camera/speaker. Inputs: temple touchpads, 4-mic array, R1 ring. Only plugins ship today; widgets/AI skills "later."
- npm: `@evenrealities/even_hub_sdk` (EvenAppBridge), `@evenrealities/evenhub-simulator`, `@evenrealities/evenhub-cli` (`qr` for dev mode, `pack` → `.ehpk`), and `@evenrealities/even-terminal`. Docs: https://hub.evenrealities.com/docs · portal: https://evenhub.evenrealities.com
- Community: `pangoleen/awesome-even-realities-g2`, `even-g2-notes`, `even-toolkit`, `even-g2-protocol`, `OpenEvenSdk`.
- **CORRECTION (2026-08-04):** the earlier claim that `g2-kit-unofficial` contains "R1 ring auth + 27 decoded protobufs" is **wrong** (verified against the repo). Also from the R1-clone audit: the phone applies zero ring authenticity checks, but the valuable ring→glasses link is undecoded — cloning the R1 is not worth building.

---

# UPDATE 2026-08-04/05 — ring input SHIPPED, glasses control working

_Written at the end of the session that built it. The sections above are the
original 2026-08-02 research and are still accurate about the platform; this
part supersedes anything above about how we'd control the glasses._

## What exists now

| Thing | Where | State |
|---|---|---|
| **Ring Lab** | `/home/morgan/ringlab` → `lolygagv2/ringrepo` | Flutter probe app, on TestFlight. Proved the ring's buttons reach an iPhone. Done, archived. |
| **MentraOS fork** | `/home/morgan/mentraos` branch `ring-input` → `lolygagv2/mentraos-ring` | The real work. Ring launcher on the glasses + ring input for miniapps. |
| **ESP32 relay** | `mentraos/hardware/ring-relay/idf/` | Firmware, working. Reads the ring, bridges to the phone. |
| **gongan** | `/home/morgan/gongan` | Korean→English diarized captions, cloud MentraOS app. Untouched this session. |

Fork identity: `MENTRAOS_BUNDLE_ID` + `MENTRAOS_APPLE_TEAM_ID` env vars
(upstream hardcodes `com.mentra.mentra` / team `T5XXXL6N36`). Built via
Codemagic on branch `ring-input`.

## The big architectural findings

**1. The Even firmware menu is unreachable, and it doesn't matter.**
The G2's built-in menu is rendered by the glasses' own firmware and only the
R1 ring can drive it (the R1 pairs *directly to the glasses*, which a normal
BLE/media ring cannot). BUT that menu does not launch anything itself — it
sends a package name to the phone and the **phone** calls
`useAppStatusStore.start()`. So we draw our own menu on the glasses from the
phone (`src/effects/RingLauncher.tsx`, via `engine.display.text()`) and launch
everything ourselves. The firmware menu is not needed.

**2. No shipped Mentra miniapp listens for phone-routed touch input.**
This is why the ring appeared to "do nothing" at first. `DeviceEventRouter`
forwards `touch_event` to the local miniapp runtime **with no foreground
check**, so a backgrounded miniapp receives ring events with the phone locked
— but only if it subscribes via `session.input.onTouch`, and none of Mentra's
do. Our translation miniapp fork is the first subscriber.

**3. R1 cloning is not worth it.** MentraOS applies zero authenticity checks
to a ring, so an ESP32 could impersonate an R1 *to the phone* — but that gains
nothing over what we built. The ring→glasses link (the only valuable half) is
an unverified TODO in the driver plus an undecoded status enum, and the glasses
firmware side is a black box. The community `g2-kit-unofficial` does **not**
contain R1 auth despite what the section above claims — verified against the
actual repo. Don't re-plan around it.

## The ring itself (hardware truth)

The cheap "TikTok ring" (STDFORU, advertises as **`D02`**, addr
`8A:CA:8D:FE:2C:69`) is **Bluetooth CLASSIC HID — a keyboard**, not BLE, despite
every listing saying BLE. That is why iOS bound its double-presses as system
keys (double-O = redial, double-up = Home) and never passed them to any app.

**Confirmed button codes** (reports arrive as `03 XX YY`; strip the `03`
report-ID prefix):

| Button | Single | Hold | Double |
|---|---|---|---|
| O | `04 00` | `00 01 00` (fires once) | — (redial, never reaches the wire) |
| Up | `20 00` | `01 00` (autorepeats 600ms) | `00 01` |
| Down | `10 00` | `02 00` (autorepeats 600ms) | `00 02` |

Length disambiguates O-hold (3 payload bytes) from a double (2) — matching on
two bytes alone collides. Codes may change if the ring's MODE changes; holding
both arrows both enters pairing mode AND cycles modes.

## Dead ends — do not retry

- **NimBLE** — BLE only, cannot see a Classic device at any distance.
- **Arduino ESP32** — ships without `CONFIG_BT_HID_HOST_ENABLED`; the link
  fails, and editing `sdkconfig.h` does NOT help because `libbt.a` is
  precompiled. Arduino cannot do Classic HID host, full stop.
- **`esp_hidh` unified API** — initialises BLE HID host first and aborts
  everything when `esp_ble_gattc_app_register` fails.
- **The answer** is ESP-IDF + Bluedroid Classic-only `esp_bt_hid_host_*`.

## Why the relay exists at all

Talking to the ring directly from iOS meant the media-remote path, which needs
the system "now playing" slot. That slot is contested — any music app, and
MentraOS's own mic/TTS code, evicts it, after which presses silently stop
(observed: Apple Music took the transport back mid-session). It also exposed
only 3 gestures. The relay has **no audio session at all**, so that failure is
structurally impossible, and delivers **8 gestures**, all working with the
phone locked.

## Dev environment (ESP32)

ESP-IDF v6.0.2 at `~/.espressif`; project at `~/ringrelay-idf`, mirrored into
the fork. Build/flash from WSL. The board reaches WSL via:

```powershell
usbipd attach --wsl --busid 11-1     # Windows, admin
```
```bash
sudo chmod 666 /dev/ttyUSB0          # WSL, needed after every attach
```

**Opening the serial port RESETS the ESP32** (auto-reset circuit). Much of the
apparent instability during development was the monitoring tool rebooting the
board; it is far more stable unattached.

## Current UX model (after redesign)

- **Double-press UP** → app menu on the glasses
- **Arrows** move; **holding** an arrow autorepeats to scroll
- **O** opens the app, or **switches to it** if already running (uses
  `setForeground`, not a toggle — otherwise you cannot switch between two
  running apps without quitting one)
- **O held** quits; **double-press DOWN** dismisses
- Menu closed: every gesture passes through to the running app

Settings has ONE switch ("Ring control") plus a live `relay: CONNECTED …`
status line. Neither the ring nor the relay appears in iOS Settings → Bluetooth
— app-managed CoreBluetooth connections never do, so that status line is the
only connection indicator.

## Next

Ring work is considered **done**. Next focus is **gongan** (`/home/morgan/gongan`)
— a cloud MentraOS app (`@mentra/sdk`, `AppServer`/`onSession`) doing Deepgram
diarized Korean→English captions. **Open question:** ring events land in the
phone's *local miniapp* runtime, while gongan is a *cloud* app — the
`DeviceEventRouter` comment says the Cloud V1 legs for touch events were
removed, so forwarding ring input to a cloud session may need adding.

---

# UPDATE 2026-08-06 — gongan pivoted to a fork miniapp (wimzrelay session)

Discovered: the fork's runtime **dropped cloud-v1 apps** (`apps.ts`: "cloud-v1
app entries are no longer supported") — console-registered cloud apps like
gongan can never appear in it; its app list is local miniapp bundles only.
"Cloud V2" (debug settings) is audio/caption transport only. Fork Google
login hangs (upstream GoogleService plist ≠ fork bundle id) — **use email
login**; Firebase repair optional later.

What shipped:
- gongan server (`lolygagv2/gongan`): direct WS endpoint `:3200/ws/captions`
  (start/PCM/stop in → speaker-tagged ko+en captions out). Verified E2E with
  real Korean audio. Cloud-app mode unchanged (works in official Mentra app).
- `miniapps/gongan` in the fork (`c75be478af`): forked from translation;
  mic → own WS instead of session.translation.to(). Ring: tap O =
  pause/resume, swipe down = clear. Phone UI: status/server URL/captions.
  Installs via Miniapp Development → manual URL `http://<windows-ip>:3120`
  (dev QR encodes the WSL IP — unusable, same trap as ever).
- Launcher display-hold fix (`894dd00fca`) still unpushed with the above;
  push + Codemagic is Morgan's call. Miniapp needs NO rebuild — dev-installs
  into the existing TestFlight build.
- `g2-portproxy.ps1` now lists 3200/3120/3121 (re-run elevated pending).

---

# CORRECTION 2026-08-06 (supersedes the update above)

**gongan is NOT a MentraOS app of any kind — not cloud, not miniapp.** The
authoritative spec is `/home/morgan/gongan/gongan_real.md`: a STANDALONE
Flutter iOS app (Codemagic → TestFlight) that owns the whole phone stack —
direct G2 BLE (display + G2 mic), DJI Mic Mini receiver as wired USB stereo
(TX1=L, TX2=R; 3 mic channels total), STDFORU ring via media commands,
Deepgram + Anthropic called directly from the app. Hard deadline Oct 2026.
Tonight's cloud app + WS server + fork miniapp were built without that spec
and are deprecated for gongan (the fork's launcher display-hold fix remains
valid — that's the separate daily-driver fork project). Read gongan_real.md
fully before touching gongan.
