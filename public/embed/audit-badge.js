/**
 * Embeddable "Audit trail verified by AgentUtils" badge (#36).
 *
 * Self-contained, no network calls, ~2 KB. Renders a badge that deep-links to
 * the public /verify page. Optional attributes on the <script> tag:
 *   data-text    — custom label (default: "Audit trail verified by AgentUtils")
 *   data-target  — id of the element to mount into (default: right before the script tag)
 * The badge deliberately does NOT accept the audit segment (no data-chain):
 * a full segment in a link URL would sit in browser history, shares, and the
 * verifier's own access logs. Visitors paste the segment on /verify, where it
 * travels in a POST body.
 * All attribute values are inserted with textContent / attribute assignment —
 * never HTML interpolation — so page-controlled values cannot inject markup.
 */
(function () {
  'use strict';

  var BASE_URL = 'https://www.agent-utils.com/verify';
  var script = document.currentScript;
  if (!script) return;

  var link = document.createElement('a');
  link.href = BASE_URL;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.setAttribute('aria-label', 'Verify this audit trail on AgentUtils');
  link.style.cssText = [
    'display:inline-flex',
    'align-items:center',
    'gap:8px',
    'padding:8px 14px',
    'border-radius:9999px',
    'border:1px solid #3f3f46',
    'background:#09090b',
    'color:#e4e4e7',
    'font:600 13px/1.2 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif',
    'text-decoration:none',
    'letter-spacing:0.01em',
  ].join(';');

  var icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  icon.setAttribute('width', '16');
  icon.setAttribute('height', '16');
  icon.setAttribute('viewBox', '0 0 24 24');
  icon.setAttribute('fill', 'none');
  icon.setAttribute('aria-hidden', 'true');
  var shield = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  shield.setAttribute('d', 'M12 2 4 5v6c0 5.25 3.4 9.74 8 11 4.6-1.26 8-5.75 8-11V5l-8-3Z');
  shield.setAttribute('fill', '#10b981');
  var check = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  check.setAttribute('d', 'm8.5 12 2.5 2.5 4.5-5');
  check.setAttribute('stroke', '#09090b');
  check.setAttribute('stroke-width', '2');
  check.setAttribute('stroke-linecap', 'round');
  check.setAttribute('stroke-linejoin', 'round');
  icon.appendChild(shield);
  icon.appendChild(check);

  var label = document.createElement('span');
  label.textContent = script.getAttribute('data-text') || 'Audit trail verified by AgentUtils';

  link.appendChild(icon);
  link.appendChild(label);

  var targetId = script.getAttribute('data-target');
  var mount = targetId ? document.getElementById(targetId) : script.parentNode;
  if (!mount) return;
  if (targetId) {
    mount.textContent = '';
    mount.appendChild(link);
  } else {
    mount.insertBefore(link, script);
  }
})();
