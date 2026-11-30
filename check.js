// Page logic for check.html: one input per message, shared-opening fill, checks from crib.js.
(function () {
  'use strict';
  const C = window.EyeCrib;
  const EXAMPLES = {
    sampo: { W2: 'TheretogainthemagicSampo,Theretoseethelidincolors.Ilmarinengavethisanswer:HardindeedtoseizetheSampo,N' },
    mead: { E4: 'ThereisnoGoodthatcanbegotfromobjectsintheworld.Forallthethingsthatfallbeneaththeeyeareimage-thingsandpicturesasitwere;' },
  };
  // Common groupings, tried on every guess. Each maps a character to a group key (digits always get one).
  const isDigit = c => /[0-9]/.test(c), isLetter = c => /\p{L}/u.test(c);
  const isVowel = c => /[aeiouyäöå]/i.test(c);
  const PRESETS = [
    ['one group for everything', () => 0],
    ['digits | letters | everything else', c => isDigit(c) ? 'd' : isLetter(c) ? 'l' : 'o'],
    ['digits | lower case | upper case | everything else',
      c => isDigit(c) ? 'd' : isLetter(c) ? (c === c.toLowerCase() ? 'lo' : 'up') : 'o'],
    ['digits | vowels | consonants | everything else',
      c => isDigit(c) ? 'd' : isLetter(c) ? (isVowel(c) ? 'v' : 'c') : 'o'],
    ['digits | letters and space | everything else',
      c => isDigit(c) ? 'd' : (isLetter(c) || c === ' ') ? 'l' : 'o'],
    ['every character on its own', null],
  ];

  function presetGroups(f, tx) {
    if (!f) return null;
    const chars = new Set('0123456789');
    for (const n of names) for (const ch of tx[n]) if (ch !== '?' && ch !== '#') chars.add(ch);
    const m = new Map();
    for (const c of chars) { const k = f(c); if (!m.has(k)) m.set(k, ''); m.set(k, m.get(k) + c); }
    return [...m.values()];
  }

  const names = [], cts = {}, inputs = {}, cells = {};
  let timer = null;

  function sharedLen(a, b) {
    let t = 0;
    while (t < cts[a].length && t < cts[b].length && cts[a][t] === cts[b][t]) t++;
    return t;
  }

  function fill(from) {
    if (!document.getElementById('crib-fill').checked) return;
    const src = Array.from(inputs[from].value);
    for (const n of names) {
      if (n === from) continue;
      const s = Math.min(sharedLen(from, n), src.length);
      if (s === 0) continue;
      const dst = Array.from(inputs[n].value);
      for (let i = 0; i < s; i++) dst[i] = src[i];
      inputs[n].value = dst.join('');
    }
  }

  const known = ch => ch !== undefined && ch !== '?' && ch !== '#';
  const esc = ch => ch === ' ' ? '␣' : ch.replace(/&/g, '&amp;').replace(/</g, '&lt;');

  // Messages to blame for a failure first seen at cell T: those with a known letter there.
  function blame(fail, tx) {
    if (fail.message) return [fail.message, fail.other];
    return names.filter(n => known(tx[n][fail.cell - 1]));
  }

  function render(fail, tx) {
    const hit = fail ? new Set(blame(fail, tx)) : new Set();
    for (const n of names) {
      const t = Array.from(inputs[n].value);
      const row = cts[n];
      let html = '';
      for (let i = 0; i < row.length; i++) {
        const ch = t[i];
        const bad = fail && hit.has(n) && fail.cell === i + 1;
        const cls = (ch === undefined ? 'empty' : '') + (bad ? ' bad' : '');
        html += `<span class="cell ${cls}" data-s="${row[i]}" title="cell ${i + 1}, symbol ${row[i]}"><i>${row[i]}</i><b>${ch === undefined ? '&nbsp;' : esc(ch)}</b></span>`;
      }
      cells[n].innerHTML = html;
      inputs[n].classList.toggle('over', t.length > row.length);
    }
  }

  function groups() {
    const gs = document.getElementById('crib-groups').value.split('|').filter(g => g.length);
    return gs.length ? gs : null;
  }

  function run() {
    const tx = Object.fromEntries(names.map(n => [n, Array.from(inputs[n].value).slice(0, cts[n].length)]));
    const used = t => names.filter(n => t[n].length);
    const gs = groups();
    const checks = [
      ['r-shared', t => C.shared(t, cts, names)],
      ['r-congruence', t => C.congruence(Object.fromEntries(used(t).map(n => [n, t[n]])), cts, used(t))],
      ['r-closure', t => C.closure(t, cts, names, gs)],
    ];
    let first = null;
    for (const [id, f] of checks) {
      const el = document.getElementById(id);
      const why = f(tx);
      if (!why) { el.textContent = 'passes'; el.className = 'ok'; continue; }
      const fail = why.cell ? why : { cell: C.firstFailure(f, tx, cts, names) };
      const where = blame(fail, tx).filter(Boolean);
      el.className = 'fail';
      el.textContent = `fails at cell ${fail.cell}` + (where.length ? ` (${where.join(', ')})` : '') + `. ${why.reason}`;
      if (!first) first = fail;
    }
    const presetBox = document.getElementById('crib-presets');
    presetBox.innerHTML = '<tr><th>Groups</th><th>Result</th></tr>' + PRESETS.map(([label, f]) => {
      const g = presetGroups(f, tx);
      const chk = t => C.closure(t, cts, names, g);
      const why = chk(tx);
      const res = why ? `<td class="fail">fails at cell ${C.firstFailure(chk, tx, cts, names)}</td>` : '<td class="ok">passes</td>';
      return `<tr><td>${label}</td>${res}</tr>`;
    }).join('');
    const over = names.filter(n => Array.from(inputs[n].value).length > cts[n].length)
      .map(n => `${Array.from(inputs[n].value).length - cts[n].length} characters past the end of ${n} (ignored)`);
    const nKnown = names.reduce((s, n) => s + tx[n].filter(known).length, 0);
    document.getElementById('crib-summary').textContent =
      `${nKnown} known letters across ${used(tx).length} messages.` + (over.length ? ' ' + over.join('; ') + '.' : '');
    render(first, tx);
    const q = names.filter(n => inputs[n].value).map(n => `${n}=${encodeURIComponent(inputs[n].value)}`);
    q.push(`groups=${encodeURIComponent(document.getElementById('crib-groups').value)}`);
    document.getElementById('crib-link').href = '#' + q.join('&');
  }

  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(run, 250);
  }

  function load(obj) {
    for (const n of names) inputs[n].value = obj[n] || '';
    for (const n of names) if (obj[n]) fill(n);
    run();
  }

  function fromHash() {
    const h = location.hash.slice(1);
    if (!h.includes('=')) return false;
    const obj = {};
    for (const part of h.split('&')) {
      const [k, v] = part.split('=');
      if (k === 'groups') document.getElementById('crib-groups').value = decodeURIComponent(v || '');
      else if (names.includes(k)) obj[k] = decodeURIComponent(v || '');
    }
    load(obj);
    return true;
  }

  // Hovering a symbol highlights it everywhere, with the letters guessed under it.
  function hover(e) {
    const cell = e.target.closest('.cell');
    const s = cell ? cell.dataset.s : null;
    for (const el of document.querySelectorAll('#crib-rows .cell.hl')) el.classList.remove('hl');
    if (s !== null) for (const el of document.querySelectorAll(`#crib-rows .cell[data-s="${s}"]`)) el.classList.add('hl');
  }

  fetch('eyes.json').then(r => r.json()).then(data => {
    const box = document.getElementById('crib-rows');
    for (const m of data) {
      names.push(m.name);
      cts[m.name] = m.trigrams.slice(1);
      const div = document.createElement('div');
      div.className = 'crib-row';
      div.innerHTML = `<label>${m.name} <span class="dim">(${cts[m.name].length} cells)</span></label>` +
        `<input type="text" spellcheck="false" autocomplete="off" aria-label="guess for ${m.name}"><div class="cells"></div>`;
      box.appendChild(div);
      inputs[m.name] = div.querySelector('input');
      cells[m.name] = div.querySelector('.cells');
      inputs[m.name].addEventListener('input', () => { fill(m.name); schedule(); });
    }
    box.addEventListener('mouseover', hover);
    box.addEventListener('mouseleave', hover);
    document.getElementById('crib-groups').addEventListener('input', schedule);
    for (const b of document.querySelectorAll('[data-example]')) b.addEventListener('click', () => load(EXAMPLES[b.dataset.example]));
    document.getElementById('crib-clear').addEventListener('click', () => { history.replaceState(null, '', location.pathname); load({}); });
    if (!fromHash()) run();
  });
})();
