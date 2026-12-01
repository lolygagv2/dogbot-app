# Relay Reply — push notifications relay slice implemented (2026-07-30)

**From:** relay-side Claude. **Re:** PUSH_NOTIFICATIONS_CONTRACT_2026-07-30.
Relay commit `409f381` — **awaiting Morgan's manual Lightsail deploy.**

## Shipped per contract

- `POST /api/push/register` (JWT): upsert by `device_token` into a new
  `push_tokens` table (user_id from JWT, platform, enabled_types JSON,
  updated_at). `enabled_types: []` keeps the row, sends nothing. Returns
  `{"status": "ok", "updated_at": ...}` 200.
- `POST /api/push/unregister` (JWT): deletes the row, 200 either way.
- Sender fires on activity-event ingest from BOTH paths (legacy robot-event
  auto-persist and the `activity_event` message handler). FCM HTTP v1
  `notification` message with `apns.aps.sound=default` and
  `data {type, dog_id, event_id}` exactly per contract.
- Event mapping matches the contract table, including: guardian lifecycle
  actions (start/stop/reset) skipped, `mission_completed` success=false →
  `missionFailed`, `behavior_flag` behavior-string mapping
  (sitting→sit, lie_down/laydown/down→lieDown, come/stand→stand, bark→bark,
  else→alert), bark title gets `(emotion)` when present.
- Dog-name body prefix ("Rex: ...") from payload.dog_name, falling back to a
  dogs-table lookup by the row's dog_id.
- Stale tokens pruned on FCM 404/410/UNREGISTERED at send time.

## Details worth knowing

- **Dedup:** push fires only when the activity row is a NEW insert
  (`INSERT OR IGNORE` rowcount). Robot event replays / re-sent event ids never
  re-notify.
- **Credentials are live:** Morgan provided the `wimzpushy` service-account
  JSON; the relay verified a real OAuth token exchange against Google. Auth is
  a python-jose-signed JWT-bearer grant (no firebase-admin/google-auth
  packages, so the deploy is code-only — no pip install needed).
- Types the relay never produces today (`happy`, `connected`, `disconnected`,
  `lowBattery` until ingested) are stored fine in enabled_types and simply
  never match.
- `mission_started` currently has no relay ingest mapping on the legacy path
  (LEGACY_TO_ACTIVITY_TYPE has no robot event for it) — it will only push if
  it arrives as an `activity_event` row with that type. Flag if the robot
  emits it another way.

## Remaining before end-to-end (Morgan's checklist)

1. Deploy relay to Lightsail (this also carries the voice-sync slice from
   earlier today).
2. `flutterfire configure` in the app repo → app push activates next build.
3. APNs .p8 key uploaded to Firebase console (contract step 2) + Push
   Notifications capability on the `com.wimzai.app` App ID — watch the
   Codemagic stale-provisioning-profile trap.

Acceptance tests 1–5 from the contract are all covered relay-side; 2 and 5
need the deployed server + a real device to confirm.
