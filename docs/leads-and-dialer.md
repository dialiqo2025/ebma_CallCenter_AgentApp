# Mobile leads and dialer

Home has Dial and Leads buttons below Follow Up. Dial contains Manual Dial / Lead Dial modes. The bottom navigation contains Home, History, and Profile. Styling uses the existing dark theme and floating navigation, with scroll padding for smaller phones.

## Flows

- Campaign detection validates both the API status and matching campaign UUID, repairing stale saved campaign types instead of treating HTTP 200 error bodies as inbound campaigns.
- My Leads: agent-scoped, debounced search; pagination; refresh; detail view; create/edit; notes; callbacks.
- Manual Dial: paste or enter a number, use the keypad, long-press zero for `+`, and long-press backspace to clear. Calls use the existing SIP stack and retain their lead ID for wrap-up.
- Preview campaigns (`dial_method=2`): explicitly reserve the next lead, inspect it, call it, or skip it. The pending lead ID is stored per tenant/agent/campaign and restored after restart. Browsing and refreshing My Leads do not reserve campaign leads.
- Auto/predictive campaigns (`1`/`3`): explicit resume/pause and a 30-second idle heartbeat, matching the portal. Inbound-only campaigns cannot place manual calls. Manual campaigns (`0`) use manual entry or My Leads.
- Outbound manual calls pause campaign origination and blended inbound queue participation. They remain paused after wrap-up until explicitly resumed.
- Wrap-up saves the configured disposition and stores notes via `/notes`. If later steps fail, retries in the same session do not submit the disposition or saved note twice.
- Number masking uses the portal's `number_masking=0` flag in lead views and outbound call screens.

## Existing API contracts

| Feature | Endpoint |
| --- | --- |
| Campaign configuration | `GET /{outbound,blended,inbound}-campaign/:uuid` |
| My Leads / details | `GET /lead-management`, `GET /lead-management/:uuid` |
| Create / edit | `POST /lead-management/agent`, `PUT /lead-management/agent/:uuid` |
| Reserve next lead (mutates queue) | `GET /agent-call-center/all-leads` |
| Skip | `PATCH /agent-call-center/skip/:uuid` |
| Manual call lead registration | `POST /manual-dial` |
| Campaign control | `POST /inbound-campaign/call-queue/resume`, `PATCH /agent-call-center/pause` |
| Blended queue control | `POST /inbound-campaign/call-queue` |
| Notes | `GET /notes/:leadUuid`, `POST /notes` |
| Callback | `POST /follow-up` |
| Disposition | Existing hangup / inbound submit routes |

Callbacks use `Callback` and `YYYY-MM-DD HH:mm:ss` in the company's configured timezone, as required by the current backend. The form labels this explicitly; it does not convert device-local time to UTC.

## Backend companion fix

Deploy the `talkify_backend` change to `AgentCallCenterService.updateAgentStatus` with this app. Repeated pauses, including a campaign without an originate row, now succeed. Database exceptions still fail. Without this fix, the current backend can reject a valid manual-call setup with an already-paused error.

## Verification

```sh
# Mobile repository
npx tsc --noEmit
node --test tests/leads.test.cjs
npx expo export --platform android --output-dir /tmp/talkify-leads-android-export

# Backend repository
node --test scripts/test-pause-idempotency.cjs
npx tsc --noEmit --incremental false
```

Browser layout checks use an isolated harness and mocked API responses. They do not verify native audio or live telephony.

Before rollout, use a development build on a physical device with a test agent to check manual call audio, preview call/skip, auto/blended resume and pause, disposition and note persistence, callbacks in the agent portal, and interruption by break/logout. No live calls or production lead mutations were made during local validation.

Lead Dial's Play icon and Resume button both call `/inbound-campaign/call-queue/resume` directly. The payload uses the current extension and campaign UUID; blended campaigns send `campaign_type: "2"` and `campaign_flag: "blended"`. Authorization comes from the active session. No browser headers or copied bearer token are stored. The same resume route is used by the idle heartbeat and campaign wrap-up continuation.

User and administrator logout attempt `POST /inbound-campaign/call-queue/logout` before the login-session logout requests and credential removal. The request uses the active session token, extension, campaign UUID, portal campaign type, and `pause: "true"`. Lead Dial heartbeat is stopped and an in-flight campaign resume is awaited first. Queue notification failures do not prevent local sign-out; user-initiated logout displays a failure notice.

## Lead information during calls

Incoming calls, active calls and wrap-up share a linked lead card. SIP lead headers (including `X-Leaduuid`) resolve through `GET /lead-management/:id`. If no ID arrives, the app searches the agent-scoped listing and accepts only one exact phone match; ambiguous, private and incomplete results do not attach a lead. Lookup errors have a retry action and do not block answering or ending a call.

The card opens a dismissible lead panel with real profile/custom fields, notes (`GET /notes/:leadId`, `POST /notes`), and existing full-details editing/callback scheduling. Missing business fields are not replaced with example data. Number masking follows campaign configuration. A note draft is shared with wrap-up, so it survives the call ending.

Next Lead during a call asks for confirmation, pauses campaign dialing, ends that call, and opens disposition. Save & Next Lead persists disposition and notes first. Preview campaigns then reserve a record through `/agent-call-center/all-leads` and open the existing Call/Skip controls. Automatic and predictive campaigns submit the agent back to `/inbound-campaign/call-queue/submit` and restart `/agent-call-center/resume`; they do not request a preview record or show a false "No leads available" message. If no record is currently available, the saved disposition completes successfully and the agent remains ready in the queue. Inbound-only campaigns do not offer outbound next-lead dialing.

Transfer now loads the portal's `/extension?list=all` directory and offers search or external-number entry, with explicit confirmation and SIP REFER through the existing mobile call session. The directory does not provide verified live agent availability, so the app does not label agents as Available/On Call. The reference's Add Call/conference, attended transfer, and recording toggles are not implemented by this mobile call engine and are not displayed as functioning controls.

Validation uses mocked API contracts, screen rendering checks and an Android JS export. Physical-device checks with a test call are still needed for SIP lead headers, answer/end while a panel is open, note persistence, transfers, and next-lead wrap-up. No production calls or CRM mutations were performed during development.
