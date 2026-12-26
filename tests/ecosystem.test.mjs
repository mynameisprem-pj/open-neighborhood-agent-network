import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { spawn, execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  checkPeerPolicy,
  filterPrivateContext
} from '../packages/network-linker/src/index.js';
import { probeAgenticSite } from '../packages/discovery-index/src/index.js';
import { html, safeUrl } from '../packages/consent-policy-ui/src/html.js';
import { App as FoodApp } from '../sites/food-restaurant/script.js';
import { App as ServicesApp } from '../sites/local-services/script.js';
import { App as BookingApp } from '../sites/appointments-booking/script.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const CHECK_PARTNER = path.join(
  ROOT_DIR,
  '.vendor',
  'agentic-web',
  'skills',
  'agentify-website',
  'scripts',
  'check_partner.mjs'
);

test('Security: checkPeerPolicy fails closed on unapproved and denied origins', () => {
  const hubManifest = {
    allowed_peers: ['http://localhost:4101', 'http://localhost:4102'],
    peer_policy: { mode: 'closed', deny_origins: ['http://localhost:4102'] }
  };

  assert.equal(checkPeerPolicy(hubManifest, 'http://localhost:4101/hearth_crumb_assistant').allowed, true);
  assert.equal(checkPeerPolicy(hubManifest, 'http://localhost:4102/civicfix_assistant').allowed, false);
  assert.equal(checkPeerPolicy(hubManifest, 'https://untrusted.example/rogue').allowed, false);
});

test('Privacy: filterPrivateContext strips non-allowlisted sly_data secrets', () => {
  const raw = {
    neighborhood: 'Oakwood',
    dietary_preference: 'vegan',
    home_gate_code: '4829#',
    saved_payment_last4: '8842'
  };
  const { filtered, strippedKeys } = filterPrivateContext(raw, ['neighborhood', 'dietary_preference']);

  assert.deepEqual(filtered, { neighborhood: 'Oakwood', dietary_preference: 'vegan' });
  assert.deepEqual(strippedKeys.sort(), ['home_gate_code', 'saved_payment_last4']);
});

test('State Grounding: all 3 vertical sites enforce expectedVersion optimistic concurrency', () => {
  FoodApp.page.clearCart();
  const added = FoodApp.page.addItem('harvest-quinoa-bowl', 1);
  assert.equal(added.ok, true);
  const staleOrder = FoodApp.page.submitOrder({
    customerName: 'Alex',
    fulfillment: 'pickup',
    expectedVersion: added.state.version - 1
  });
  assert.equal(staleOrder.ok, false);
  assert.equal(staleOrder.field, 'expectedVersion');

  const est = ServicesApp.page.configureServiceDraft({ serviceId: 'leak-drain-plumbing', estimatedHours: 2 });
  const staleDispatch = ServicesApp.page.confirmDispatch({
    customerName: 'Jordan',
    serviceAddress: '412 Elm Street',
    expectedVersion: est.state.version + 99
  });
  assert.equal(staleDispatch.ok, false);

  const held = BookingApp.page.holdSlotSelection('clinic-today-1600');
  const staleBook = BookingApp.page.confirmBooking({
    attendeeName: 'Samira',
    expectedVersion: held.state.version - 1
  });
  assert.equal(staleBook.ok, false);
});

test('Security: html`` escapes page text and safeUrl refuses script links', () => {
  const attack = `<img src=x onerror="alert('x')">`;
  const row = (v) => html`<li title="${v}">${v}</li>`;
  const escaped = '&lt;img src=x onerror=&quot;alert(&#39;x&#39;)&quot;&gt;';

  assert.equal(String(row(attack)), `<li title="${escaped}">${escaped}</li>`);
  assert.equal(String(html`<ul>${[attack].map(row)}</ul>`), `<ul>${row(attack)}</ul>`);
  assert.equal(safeUrl('javascript:alert(1)'), '#');
  assert.equal(safeUrl('https://partner.example/?prompt=a'), 'https://partner.example/?prompt=a');
});

test('Security: site pages build all markup with the escaping html`` template', async () => {
  for (const site of ['hub', 'food-restaurant', 'local-services', 'appointments-booking']) {
    const source = await fs.readFile(path.join(ROOT_DIR, 'sites', site, 'app.js'), 'utf8');
    const unescaped = source.match(/(?<!html)`\s*<[^\n]*/g) || [];
    assert.deepEqual(unescaped, [], `${site}/app.js has markup outside html\`\``);
  }
});

test('Food safety: no nut-free dish names a nut in its description', () => {
  const nuts = /almond|cashew|walnut|pecan|pistachio|hazelnut|macadamia|peanut|praline|marzipan/i;
  for (const item of FoodApp.page.getState().menu) {
    if (item.dietary.includes('nut-free')) {
      assert.doesNotMatch(`${item.name} ${item.description}`, nuts, item.id);
    }
  }
});

test('Spec: every published network has a front agent that can call an internal agent', async () => {
  for (const site of ['hub', 'food-restaurant', 'local-services', 'appointments-booking']) {
    const dir = path.join(ROOT_DIR, 'sites', site);
    const manifest = JSON.parse(await fs.readFile(path.join(dir, 'agent-manifest.json'), 'utf8'));
    const { front_man: frontMan, hocon } = manifest.networks[0];
    const { tools } = JSON.parse(await fs.readFile(path.join(dir, hocon), 'utf8'));
    const internal = tools.filter((t) => t.instructions && t.name !== frontMan).map((t) => t.name);
    const front = tools.find((t) => t.name === frontMan);
    assert.ok(internal.some((name) => front.tools.includes(name)), `${site} has no internal agent`);
  }
});

test('Cross-Origin Integration: configured origins pass probeAgenticSite & official check_partner.mjs', async (t) => {
  const fs = await import('node:fs/promises');
  const indexRaw = JSON.parse(
    await fs.readFile(path.join(ROOT_DIR, 'sites/hub/neighborhood-index.json'), 'utf8')
  );
  const hubScript = await fs.readFile(path.join(ROOT_DIR, 'sites/hub/script.js'), 'utf8');
  const hubOrigin = hubScript.match(/url:\s*'([^']+)'/)?.[1] || 'http://127.0.0.1:4100';
  const usesLocalServers = indexRaw.peers.some((p) =>
    /^http:\/\/(localhost|127\.0\.0\.1)/.test(p.origin)
  );

  if (usesLocalServers) {
    const proc = spawn(process.execPath, ['scripts/dev-servers.mjs'], {
      cwd: ROOT_DIR,
      stdio: ['ignore', 'pipe', 'pipe']
    });
    t.after(() => proc.kill());

    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Dev servers timed out starting')), 6000);
      let output = '';
      proc.stdout.on('data', (chunk) => {
        output += chunk.toString();
        if (output.includes('4103')) {
          clearTimeout(timeout);
          resolve();
        }
      });
    });
  }

  for (const peer of indexRaw.peers) {
    const peerUrl = `${peer.origin}/${peer.networkName}`;
    const probe = await probeAgenticSite(peer.origin);
    assert.equal(probe.valid, true, `Expected valid manifest at ${peer.origin}`);

    const out = execFileSync(
      process.execPath,
      [CHECK_PARTNER, peerUrl, '--origin', hubOrigin],
      { encoding: 'utf8' }
    );
    assert.match(out, new RegExp(peer.networkName));
  }
});