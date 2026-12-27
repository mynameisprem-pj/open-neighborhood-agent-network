# @open-neighborhood/consent-policy-ui

Accessible Shadow DOM peer-consent cards, write-action confirmation dialogs, and composed assistant CSS for Open Agentic Web sites.

## Quick Usage

```js
import { createTrustDialogs } from '@open-neighborhood/consent-policy-ui';

const dialogs = createTrustDialogs();

const consent = await dialogs.requestPeerConsent({
  peerUrl: 'https://bakery.example/hearth_crumb_assistant',
  peerTitle: 'Hearth & Crumb Kitchen',
  peerPolicy: 'closed (allowlisted)',
  taskSummary: 'Ask what vegan and gluten-free dishes are offered.',
  assistantReadableKeys: ['dietary_preference'],
  withheldKeys: ['home_gate_code', 'saved_payment_last4']
});
// consent -> { approved: true|false, scope: 'once'|'session'|'declined' }
```

Include `src/assistant-host.css` in your site to mount the official `neuro-san-web` UI cleanly in `<div data-ns-slot="...">` containers without horizontal clipping.

The card says that saved details are not attached, because a partner receives only the request text. If you let private context through with an `allow.to_downstream` rule, change `savedDetailsSection` to match.

When a page reads a partner's public facts itself, with no assistant and no request text, pass `publicRead: 'Its public menu.'`. The card then says what is read and that nothing about the visitor is sent.

## Escaping page text

`@open-neighborhood/consent-policy-ui/html` exports `html`, a template tag that escapes every value put into it, and `safeUrl`, which allows only http(s) links. Use them for anything that goes into `innerHTML`: visitor, model and partner text could otherwise run as a script and read the visitor's API key.
