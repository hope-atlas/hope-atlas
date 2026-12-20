/* Correction form: composes an e-mail in the visitor's own mail program. Nothing is sent from this page
   and nothing is stored; no personal details are asked for. */
(function () {
  'use strict';
  const f = document.getElementById('correct'), out = document.getElementById('correct-out');
  if (!f) return;
  const to = (window.HOPE_SITE && window.HOPE_SITE.contact) || '';
  if (!to) { out.textContent = 'The contact address will be published at launch; until then, corrections to the records themselves can go to MissingMigrants@iom.int.'; }
  f.addEventListener('submit', (e) => {
    e.preventDefault();
    const v = Object.fromEntries(new FormData(f).entries());
    if (!v.what.trim()) { out.textContent = 'Please say what is wrong or missing.'; return; }
    const body = [`Record: ${v.record || '(not given)'}`, `I am: ${v.who || '(not given)'}`, '', 'What is wrong or missing:', v.what, '', `Source: ${v.source || '(none)'}`].join('\n');
    const addr = to || 'MissingMigrants@iom.int';
    location.href = `mailto:${addr}?subject=${encodeURIComponent('HOPE Atlas correction' + (v.record ? ': ' + v.record : ''))}&body=${encodeURIComponent(body)}`;
    out.textContent = 'Your mail program should open with the message ready. Nothing has been sent from this page.';
  });
})();
