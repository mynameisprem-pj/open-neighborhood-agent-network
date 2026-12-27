import { App } from './script.js';
import { boot } from './runtime/index.js';
import { bootNeighborhoodSite, sendPromptToAssistant } from '../../packages/agentic-runtime-core/src/index.js';
import { createTrustDialogs } from '../../packages/consent-policy-ui/src/index.js';
import { runPreview } from './preview.js';
import { html, safeUrl } from '../../packages/consent-policy-ui/src/html.js';

const peerGrid = document.getElementById('peer-grid');
const planContainer = document.getElementById('plan-container');
const clearPlanBtn = document.getElementById('clear-plan-btn');
const exampleCard = document.getElementById('example-card');
const exampleBtn = document.getElementById('example-btn');
const previewBtn = document.getElementById('preview-btn');
const previewStatus = document.getElementById('preview-status');
const exampleText = document.getElementById('example-text');
const sharedBox = document.getElementById('priv-shared-list');
const blockedBox = document.getElementById('priv-blocked-list');
const auditListEl = document.getElementById('audit-list');
const refreshPeersBtn = document.getElementById('refresh-peers-btn');
const resetConsentBtn = document.getElementById('reset-consent-btn');
const customPeerForm = document.getElementById('custom-peer-form');

const SAMPLE_PROMPTS_BY_CAT = {
  food: 'Ask Hearth & Crumb Kitchen which dishes are vegan and gluten-free and what they cost, then pin it to my plan.',
  services: 'Ask CivicFix Local Services what a one-hour leaky sink repair costs and when they can come, then pin it to my plan.',
  appointments: 'Ask Oakwood Community Scheduling which tutoring slots are open and what they cost, then pin it to my plan.'
};

let runtimeCtx = null;

function renderSnapshot(snap = App.page.getSnapshot()) {
  // 1. Render Probed Neighborhood Directory
  peerGrid.innerHTML = snap.directory
    .map((p) => {
      const online = p.status === 'online';
      const prompt = SAMPLE_PROMPTS_BY_CAT[p.category] || `Ask ${p.title} what it offers.`;
      return html`
        <article class="peer-card">
          <div>
            <div class="peer-top">
              <span class="cat-tag">${p.category}</span>
              <span class="status-dot ${online ? 'status-online' : 'status-offline'}">
                ${online ? '● Site verified' : '○ Offline'}
              </span>
            </div>
            <h3>${p.title}</h3>
            <p class="peer-summary">${p.summary}</p>
            <div class="peer-meta">${p.networkUrl}</div>
          </div>
          <div class="peer-actions">
            <button type="button" class="btn btn-ask" data-ask-prompt="${prompt}">
              Ask via Hub
            </button>
            <a class="btn btn-visit" href="${safeUrl(p.siteUrl)}" target="_blank" rel="noopener">
              Open Site ↗
            </a>
          </div>
        </article>
      `;
    })
    .join('');

  // 2. Render Saved Action Plan Handoffs
  if (snap.planItems.length === 0) {
    planContainer.innerHTML = html`<p style="color:var(--muted);font-size:13px;margin:0;">Your multi-site action plan is empty. Ask the Hub assistant to consult local partners and pin options here!</p>`;
  } else {
    const { steps, total, unpricedCount } = snap.plan;
    planContainer.innerHTML = html`
      <ol class="plan-list">
        ${steps.map(
          (item) => html`
          <li class="plan-item">
            <span class="plan-step" aria-hidden="true">${item.step ?? '•'}</span>
            <div class="plan-body">
              <div class="cat-tag">${item.when || item.category}</div>
              <strong>${item.businessTitle}</strong>
              <div class="plan-summary">${item.summary}</div>
            </div>
            <div class="plan-side">
              <span class="plan-cost">${item.cost === null ? 'No price yet' : `$${item.cost.toFixed(2)}`}</span>
              <div class="plan-buttons">
                <a class="plan-cta" href="${safeUrl(item.handoffUrl)}" target="_blank" rel="noopener">Continue on Site →</a>
                <button type="button" class="plan-remove" data-remove-plan="${item.id}" aria-label="Remove ${item.businessTitle}">✕</button>
              </div>
            </div>
          </li>
        `
        )}
      </ol>
      <div class="plan-total">
        <span>Quoted total${unpricedCount ? ` (${unpricedCount} without a price)` : ''}</span>
        <strong>$${total.toFixed(2)}</strong>
      </div>
      <p class="plan-note">Nothing is booked yet. Confirm each step on its own site.</p>
      ${steps.some((item) => item.viaPreview)
        ? html`<p class="plan-note"><strong>No-key preview:</strong> each business's own site gave the prices, and fixed rules picked the options. No AI was used. To have the assistant do this, add a key, clear the plan and ask it.</p>`
        : ''}
    `;
  }
  exampleCard.hidden = snap.planItems.length > 0;
  clearPlanBtn.hidden = snap.planItems.length === 0;

  // 3. Render Privacy Vault (sly_data Filter)
  const raw = snap.rawResidentProfile || {};
  const allowSet = new Set(snap.allowedPeerContextKeys || []);
  sharedBox.innerHTML = Object.entries(raw)
    .filter(([k]) => allowSet.has(k))
    .map(([k, v]) => html`<div>✓ <strong>${k.replace(/_/g, ' ')}:</strong> ${v}</div>`)
    .join('');
  blockedBox.innerHTML = Object.entries(raw)
    .filter(([k]) => !allowSet.has(k))
    .map(([k, v]) => html`<div>✕ <strong>${k.replace(/_/g, ' ')}:</strong> ${v}</div>`)
    .join('');
}

function askAssistant(btn, prompt) {
  const res = sendPromptToAssistant(runtimeCtx?.engine, prompt, { autoSendIfKeyPresent: true });
  if (!res.ok) return;
  const originalLabel = btn.textContent;
  btn.textContent = res.sent ? '✓ Asking Hub…' : '✓ Loaded in Chat →';
  setTimeout(() => {
    btn.textContent = originalLabel;
  }, 1600);
}

peerGrid.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-ask-prompt]');
  if (btn) askAssistant(btn, btn.dataset.askPrompt);
});

exampleBtn.addEventListener('click', () => askAssistant(exampleBtn, exampleText.textContent.trim()));

previewBtn.addEventListener('click', async () => {
  previewBtn.disabled = true;
  try {
    await runPreview({
      page: App.page,
      requestConsent: createTrustDialogs().requestPeerConsent,
      onStatus: (text) => {
        previewStatus.textContent = text;
      },
      onAudit: (type, details) => runtimeCtx?.audit.record(type, details)
    });
  } finally {
    previewBtn.disabled = false;
  }
});

clearPlanBtn.addEventListener('click', () => {
  previewStatus.textContent = '';
  App.page.clearPlan();
});

planContainer.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-remove-plan]');
  if (btn) App.page.removePlanItem(btn.dataset.removePlan);
});

refreshPeersBtn.addEventListener('click', () => App.page.refreshDirectory());

customPeerForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const title = document.getElementById('peer-title').value;
  const origin = document.getElementById('peer-origin').value;
  const category = document.getElementById('peer-cat').value;
  const res = await App.page.addCustomSite({ title, origin, category });
  if (res.ok) customPeerForm.reset();
});

App.page.subscribe(renderSnapshot);

// Probe all local business manifests immediately, then boot Hub runtime
await App.page.refreshDirectory();
previewBtn.disabled = false;

runtimeCtx = await bootNeighborhoodSite({
  bootRuntime: boot,
  mountSelector: '#assistant-root',
  siteName: 'Oakwood Neighborhood Hub',
  privateContextProvider: () => App.page.getSnapshot().rawResidentProfile,
  assistantReadableKeys: App.page.getSnapshot().allowedPeerContextKeys,
  peerTitlesByOrigin: {
    'https://hearth-crumb-food.vercel.app': 'Hearth & Crumb Kitchen',
    'https://civicfix-services.vercel.app': 'CivicFix Local Services',
    'https://oakwood-booking.vercel.app': 'Oakwood Community Scheduling'
  },
  onAuditEvent: (events) => {
    auditListEl.innerHTML = events
      .slice(0, 6)
      .map(
        (ev) => html`
        <li class="audit-item">
          <span><strong>${ev.type.replace(/_/g, ' ')}</strong> ${ev.peerTitle ? `• ${ev.peerTitle}` : ''}</span>
          <span style="color:var(--muted);">${ev.outcome}</span>
        </li>
      `
      )
      .join('');
  }
});

resetConsentBtn.addEventListener('click', () => {
  runtimeCtx.dialogs.clearSessionConsents();
  runtimeCtx.engine.consent?.clear?.();
  auditListEl.innerHTML = html`<li class="audit-item"><span>Session peer consents reset — next partner call will prompt again.</span></li>`;
});