# Architecture, Cross-Site Linking & Trust Model

This document explains how **Open Neighborhood Agent Network** implements multi-site discovery, explicit user consent, private-detail protection, and grounded page actions in strict conformance with the [Worldwide Agentic Web Specification](https://github.com/cognizant-ai-labs/agentic-web).

---

## 1. Multi-Origin Topology & Host Isolation

The system runs as **four independent web origins**:

| Site | Local URL | Published Network URL | Role |
|---|---|---|---|
| **Oakwood Neighborhood Hub** | `http://127.0.0.1:4100` | `http://127.0.0.1:4100/neighborhood_hub` | Discovery index, multi-agent orchestrator, resident action plan |
| **Hearth & Crumb Kitchen** | `http://localhost:4101` | `http://localhost:4101/hearth_crumb_assistant` | Menu browsing, dietary filtering, live cart, confirmed orders |
| **CivicFix Local Services** | `http://localhost:4102` | `http://localhost:4102/civicfix_assistant` | Trades/errand quotes, urgency pricing, confirmed technician dispatch |
| **Oakwood Scheduling** | `http://localhost:4103` | `http://localhost:4103/oakwood_booking_assistant` | Clinic, tutoring & maker-lab slot holds, confirmed reservations |

### Why `127.0.0.1:4100` vs `localhost:4101–4103` Locally?
Browsers scope cookies by hostname (ignoring port). Serving/opening the Hub at `http://127.0.0.1:4100` while addressing the three partner businesses at `http://localhost:4101–4103` enforces **true cross-hostname origin isolation** on a single developer workstation:
- Cookies or session storage on `127.0.0.1` never reach `localhost`.
- Every cross-origin call from the Hub triggers genuine CORS preflight/header checks, loads the partner's isolated `bridge/action-bridge.html` iframe, and requires explicit visitor approval on the consent card before any network fetch occurs.

---

## 2. Linked Partner Execution & Security Boundaries

1. **Pre-Contact Consent Card:**
   - Before contacting any external origin, `engine.onConsent` mounts `@open-neighborhood/consent-policy-ui` (`<div data-onaw-trust-dialog>` inside an isolated Shadow DOM).
   - The card displays the partner's human title, site address, `peer_policy.mode`, the exact request (kept under 140 characters by `partner_rules`), and which saved details the Hub's assistant can read. It says that none are attached, because the partner receives only the request text.
   - **Allow Once** permits that single call; **Allow for Session** caches approval for that origin until reload or until the visitor clicks **Reset Session Consents**; **Decline** aborts immediately with zero network traffic sent to the partner.

2. **Client-Side BYOK Execution & Isolated Action Bridge:**
   - After consent, the Hub's browser fetches the partner's `agent-manifest.json`, `<network>.network.json`, `links.json`, and loads `bridge/action-bridge.html`. That page runs in a hidden frame on the partner's origin and shares only what `bridge/bridge-actions.js` registers.
   - Each partner shares one read with the Hub's exact origin: the menu, the service rates or the published schedule. The answer never includes a visitor's cart, estimate, work orders or bookings. Any other origin gets no tools.
   - Model inference runs strictly in the visitor's browser against the visitor's configured BYOK router and API key—never sent to the Hub host or partner hosts.
   - Partners share no write, so the Hub cannot change a cart or booking on another origin. The partner answers with prices and open slots, and the Hub pins a **1-Click Handoff Card** (`?prompt=...` prefill, never auto-submitted) so the visitor finishes on the partner's own page.
   - These demo sites have no server. The Hub sees each site's published schedule, so a slot booked in one browser still shows as open to the Hub.
   - Note on token usage: the runtime's built-in token estimate counts the short request string; executing the partner's front agent uses additional prompt tokens (~2,000–2,500 tokens per partner call) on the visitor's key.

3. **No-Key Preview:**
   - `sites/hub/preview.js` runs the caregiver example without a model. After each consent card, it reads the partner's shared facts through the same action bridge, and fixed rules pick the options.
   - It sends no request text and no saved details. Plan items carry `viaPreview`, so the Hub labels them as chosen without AI.

4. **Private Details:**
   - The Hub's assistant can read three saved preferences: neighborhood, diet and preferred time. `home_gate_code` and `saved_payment_last4` never reach it: its read tool returns only their names.
   - A partner receives only the request text. The network has no `allow.to_downstream` rule, so the runtime attaches no private context (`sly_data`).
   - The assistant may mention a preference in a request. `partner_rules` tells it never to include names, emails, phone numbers or booking codes. The runtime does not filter the text, so the visitor checks it on the consent card. After **Allow for Session**, later requests to that site go without a card.
   - `@open-neighborhood/network-linker`'s `filterPrivateContext(slyData, allowedKeys)` sorts saved details into readable and hidden for the card, and is available to sites that do forward private context.

---

## 3. Grounded Page State & Optimistic Concurrency (`expectedVersion`)

Every vertical site (`food-restaurant`, `local-services`, `appointments-booking`) shares a single state controller (`App.page` in `script.js`) between manual UI buttons and `site-actions.js`:
- **`effect: "read"`** returns a deep-cloned snapshot including an integer `version`.
- **`effect: "write"`** performs reversible state updates (e.g., adding to cart, holding a slot, configuring an estimate), increments `version`, and notifies UI subscribers immediately.
- **`effect: "irreversible"`** (checkout, technician dispatch, confirmed reservation) validates `expectedVersion` against `state.version`—refusing stale state if the visitor modified the page mid-turn—and opens the Shadow-DOM Write Confirmation Modal (`engine.onActionConfirm`) before committing.
- **Explicit Outcome Reporting:** Tool results distinguish `"succeeded"` (`ok: true`), structured domain refusal (`ok: false, reason`), `"cancelled"` (visitor declined confirmation), and `"unknown"` (unexpected throw—never retried blindly).