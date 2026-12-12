# Push notification events

The mobile app registers its native Android FCM or iOS APNs token at login and refreshes it through `POST /mobile-notification/register-device` when the operating system rotates the token. Full logout removes the stored device tokens.

| Event | Trigger | Foreground behavior | Background, locked, or terminated behavior | User action |
| --- | --- | --- | --- | --- |
| `incoming_call` | PBX/FreeSWITCH through `POST /notification`, or an authenticated agent through `POST /mobile-notification/incoming-call/for-extension` | The system banner and duplicate sound are suppressed. The app opens its incoming-call screen. A push is ignored and dismissed if another call or wrap-up is already active. | Android FCM or iOS APNs shows a high-priority call notification. Call pushes expire after 60 seconds. | Default tap opens the incoming-call screen. Registered **Accept** and **Decline** actions open the app and answer or reject the matching SIP call when it is still ringing. |
| `sip_registration_lost` | Client detects registration remaining offline for 30 seconds, or authenticated `POST /mobile-notification/sip-registration-lost` | The system notification is suppressed and the app shows a reconnect alert. | A local or server push shows a connection-lost notification. Server pushes expire after five minutes and collapse under one tag. | Tapping reconnects SIP. Successful registration clears existing connection-lost notifications. |

Current structured payload fields are `type`, `caller_id`, `caller_name`, `notify_call_type`, and `call_uuid`. The app also accepts the older Android payload where call fields are nested in `data.body`, including a JSON-encoded body. An empty `call_uuid` falls back to the caller ID so the notification is still usable.

Notification permission denial prevents banners and token registration. The app logs that state and continues with in-app SIP calling while it remains active. Push delivery starts only after a valid native token has been stored and the backend Firebase/APNs credentials are configured.

Incoming-call delivery is limited to an agent whose latest login/break/logout state is logged in and whose live report has no active phone number. Transient entries such as Incoming, ACW, and ACW End do not incorrectly mark the agent as logged out.
