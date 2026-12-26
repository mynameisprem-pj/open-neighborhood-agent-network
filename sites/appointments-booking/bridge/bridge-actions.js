/**
 * Oakwood Community Scheduling — live facts shared with partner sites.
 * When a partner's assistant calls this site, the action bridge loads this module in a
 * hidden frame on this origin. It shares one read of public facts. Never add a visitor's
 * held slot or bookings here: the answer goes to another site's page.
 */

import { App } from '../script.js';

// The only sites that may read this, as exact origins.
const CALLERS = ['https://open-neighborhood-hub.vercel.app'];

export function registerActions(actions) {
  actions.register({
    // Same name as the page's own action, so the network's instructions fit both.
    name: 'get_schedule_and_bookings',
    description:
      'Read the Oakwood clinic, tutoring and equipment schedule (slot ids, times, which are open, fees, durations, prep notes) and center info: hours, phone and address. Changes nothing.',
    effect: 'read',
    availability: 'bridge',
    callerOrigins: CALLERS,
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false
    },
    execute: () => App.page.getPublicSchedule()
  });
}
