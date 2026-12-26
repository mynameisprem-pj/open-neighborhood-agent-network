/**
 * CivicFix Local Services — live facts shared with partner sites.
 * When a partner's assistant calls this site, the action bridge loads this module in a
 * hidden frame on this origin. It shares one read of public facts. Never add a visitor's
 * estimate or work orders here: the answer goes to another site's page.
 */

import { App } from '../script.js';

// The only sites that may read this, as exact origins.
const CALLERS = ['https://open-neighborhood-hub.vercel.app'];

export function registerActions(actions) {
  actions.register({
    // Same name as the page's own action, so the network's instructions fit both.
    name: 'get_services_and_estimate',
    description:
      'Read the CivicFix services (ids, callout fees, hourly rates, minimum hours, arrival windows) and provider info: hours, phone, office and urgent surcharge. Changes nothing.',
    effect: 'read',
    availability: 'bridge',
    callerOrigins: CALLERS,
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false
    },
    execute: () => App.page.getPublicServices()
  });
}
