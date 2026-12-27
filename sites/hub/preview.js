/**
 * No-key preview of the caregiver example.
 * It asks for consent, then reads each partner's public facts through the partner's own
 * action bridge, as the assistant does. Fixed rules pick the options: no AI model runs.
 */

import { ActionBridgeClient } from './runtime/action-transport.js';

const money = (n) => Number(n.toFixed(2));

function pickGrabBar({ services }) {
  const service = services.find((s) => /grab bar/i.test(s.summary));
  const when = service?.windows.find((w) => w.startsWith('Today'));
  if (!when) return null;
  return {
    summary: `${service.name}, ${service.minHours} hour, so the bar is up before he is home. The bar itself is not included.`,
    when,
    cost: money(service.calloutFee + service.hourlyRate * service.minHours),
    suggestedPrompt: 'Set up one hour of handyman work today to fit a grab bar.'
  };
}

function pickPhysio({ providers }) {
  const provider = providers.find((p) => /physical therapy/i.test(p.name));
  const slot = provider?.slots.find((s) => s.available && /^Tomorrow.*AM$/.test(s.label));
  if (!slot) return null;
  return {
    summary: `${provider.name}, ${provider.durationMinutes} minutes. ${provider.prepNote}`,
    when: slot.label,
    cost: provider.fee,
    suggestedPrompt: `Hold the physical therapy slot: ${slot.label}.`
  };
}

function pickDinner({ menu }) {
  const safe = menu
    .filter((d) => d.category === 'Nourish Bowls' && ['gluten-free', 'nut-free'].every((tag) => d.dietary.includes(tag)))
    .slice(0, 2);
  if (safe.length < 2) return null;
  const names = safe.map((d) => d.name).join(' and ');
  return {
    summary: `${names}. Both are listed as gluten-free and nut-free. Ask the kitchen about cross-contact.`,
    when: 'Tomorrow • order for dinner',
    cost: money(safe.reduce((sum, d) => sum + d.price, 0)),
    suggestedPrompt: `Add one ${safe[0].name} and one ${safe[1].name} to my cart.`
  };
}

export const PREVIEW_STEPS = [
  { step: 1, peerId: 'civicfix-services', action: 'get_services_and_estimate', reads: 'Its public list of services, prices and arrival times.', pick: pickGrabBar },
  { step: 2, peerId: 'oakwood-booking', action: 'get_schedule_and_bookings', reads: 'Its public schedule of open times and fees.', pick: pickPhysio },
  { step: 3, peerId: 'hearth-crumb-food', action: 'get_menu_and_cart', reads: 'Its public menu, prices and dietary labels.', pick: pickDinner }
];

export async function readFromPartner(origin, action) {
  const bridge = new ActionBridgeClient(`${origin}/bridge/action-bridge.html`);
  try {
    await bridge.connect();
    return await bridge.request('execute', { name: action, args: {}, requestId: crypto.randomUUID(), slyData: {} });
  } finally {
    bridge.dispose();
  }
}

/** Runs the three steps in order. A partner that is declined or fails is skipped and reported. */
export async function runPreview({ page, requestConsent, onStatus, onAudit, read = readFromPartner }) {
  const skipped = [];
  for (const { step, peerId, action, reads, pick } of PREVIEW_STEPS) {
    const peer = page.peers.find((p) => p.id === peerId);
    const title = peer?.title || peerId;
    try {
      if (!peer) throw new Error('Not in the directory');
      onStatus(`Step ${step} of ${PREVIEW_STEPS.length}: waiting for your approval to ask ${title}.`);
      const { approved } = await requestConsent({ peerUrl: peer.origin, peerTitle: title, peerPolicy: 'closed', publicRead: reads });
      onAudit(approved ? 'peer_consented' : 'peer_declined', { peerTitle: title, outcome: approved ? 'public read only' : 'nothing read' });
      if (!approved) {
        skipped.push(`${title} (you declined)`);
        continue;
      }
      onStatus(`Step ${step} of ${PREVIEW_STEPS.length}: reading live facts from ${title}…`);
      const choice = pick(await read(peer.origin, action));
      if (!choice) {
        skipped.push(`${title} (nothing fits today)`);
        continue;
      }
      page.addPlanHandoff({ ...choice, step, businessTitle: title, category: peer.category, targetSiteUrl: peer.origin, viaPreview: true });
    } catch (error) {
      console.warn('Preview step failed:', title, error);
      skipped.push(`${title} (no answer)`);
    }
  }
  onStatus(skipped.length ? `Left out: ${skipped.join(', ')}.` : '');
  return { skipped };
}
