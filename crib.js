// Crib checker for the Noita eye messages (built by tools/build_site.py; page check.html).
// Ports of tools/explore/workbench.py shared_check, tools/congruence_check.py and
// tools/explore/closure_check.py; tools/test_crib_js.py checks that they agree with the Python.
// Texts are body-aligned: texts[name][i] is the letter shown as cell i + 1 (the first symbol of each
// message is outside). '?' is an unknown letter, '#' an unknown digit. Each character is one letter.
(function (root) {
  'use strict';
  const N = 83;
  const UNKNOWN = new Set(['?', '#']);

  // 1. Shared openings: identical symbols from cell 1 mean identical letters; at the first cell where two
  //    openings part, the letters must differ. Exact for any cipher that starts every message from one
  //    deck and moves it according to the letters.
  function shared(texts, cts, names) {
    for (let a = 0; a < names.length; a++) {
      for (let b = a + 1; b < names.length; b++) {
        const A = names[a], B = names[b];
        const ta = texts[A] || [], tb = texts[B] || [];
        const ca = cts[A], cb = cts[B];
        let t = 0;
        while (t < ca.length && t < cb.length && ca[t] === cb[t]) {
          const x = ta[t], y = tb[t];
          if (x !== undefined && y !== undefined && x !== y && !(x === '?' || y === '?') &&
              !((x === '#' || y === '#') && /^[0-9#]+$/.test(x + y))) {
            return { message: A, other: B, cell: t + 1,
              reason: `${A} and ${B} show the same symbols up to cell ${t + 1}, so their text must be the same there, but cell ${t + 1} has ${show(x)} in ${A} and ${show(y)} in ${B}.` };
          }
          t++;
        }
        if (t < ca.length && t < cb.length) {
          const x = ta[t], y = tb[t];
          if (x !== undefined && y !== undefined && !UNKNOWN.has(x) && !UNKNOWN.has(y) && x === y) {
            return { message: A, other: B, cell: t + 1,
              reason: `${A} and ${B} part at cell ${t + 1} (symbols ${ca[t]} and ${cb[t]}), so their letters must differ there, but both have ${show(x)}.` };
          }
        }
      }
    }
    return null;
  }

  // 2. Congruence: every consequence of "same text so far, same deck position", for any cipher where each
  //    letter reads its own fixed position and then rearranges the deck in its own fixed way (groups,
  //    lifts and swaps included). Union-find over substrings with congruence closure.
  function congruence(texts, cts, names) {
    const parent = [], size = [], children = [], byfirst = [], letters = [], cards = [];
    const ids = new Map();
    const node = key => {
      let n = ids.get(key);
      if (n === undefined) {
        n = parent.length;
        ids.set(key, n);
        parent.push(n); size.push(1); children.push(new Map()); byfirst.push(new Map());
        letters.push(new Set()); cards.push(new Set());
      }
      return n;
    };
    const find = n => { while (parent[n] !== n) { parent[n] = parent[parent[n]]; n = parent[n]; } return n; };
    const union = (a0, b0) => {
      const queue = [[a0, b0]];
      while (queue.length) {
        let [a, b] = queue.pop();
        let ra = find(a), rb = find(b);
        if (ra === rb) continue;
        if (size[ra] < size[rb]) [ra, rb] = [rb, ra];
        parent[rb] = ra;
        size[ra] += size[rb];
        for (const table of [children, byfirst]) {
          const into = table[ra], frm = table[rb];
          for (const [y, n] of frm) {
            if (into.has(y)) queue.push([into.get(y), n]); else into.set(y, n);
          }
          table[rb] = null;
        }
        for (const x of letters[rb]) letters[ra].add(x);
        for (const x of cards[rb]) cards[ra].add(x);
        letters[rb] = cards[rb] = null;
      }
    };
    const firstCell = new Map();
    const pending = [], eqs = [];
    for (const name of names) {
      const text = texts[name] || [];
      const ct = cts[name];
      const tok = text.map((ch, i) => UNKNOWN.has(ch) ? `u${name}:${i}` : `k${ch}`);
      const n = Math.min(tok.length, ct.length);
      for (let t = 0; t < n; t++) {
        let prev = -1;
        for (let i = t; i >= 0; i--) {          // substrings tok[i..t]: tok[i] in front of tok[i+1..t]
          const y = tok[i];
          const key = `${y}\u0001${prev}`;
          const isNew = !ids.has(key);
          const nd = node(key);
          if (isNew) {
            if (prev < 0) { if (y[0] === 'k') letters[nd].add(y.slice(1)); }
            else pending.push([prev, y, nd]);
          }
          prev = nd;
        }
        cards[prev].add(ct[t]);                   // prev is now the full prefix: this cell
        if (firstCell.has(ct[t])) eqs.push([firstCell.get(ct[t]), prev]); else firstCell.set(ct[t], prev);
      }
    }
    for (const [p, y, nd] of pending) {
      const rp = find(p);
      if (children[rp].has(y)) union(children[rp].get(y), nd); else children[rp].set(y, nd);
      const rn = find(nd);
      if (byfirst[rn].has(y)) union(byfirst[rn].get(y), p); else byfirst[rn].set(y, p);
    }
    for (const [a, b] of eqs) union(a, b);
    for (let n = 0; n < parent.length; n++) {
      if (find(n) !== n) continue;
      if (letters[n].size > 1) {
        const ls = [...letters[n]].slice(0, 2).map(show);
        return { reason: `The guess forces ${ls[0]} and ${ls[1]} to read the same deck position. Different letters must read different positions.` };
      }
      if (cards[n].size > 1) {
        const cs = [...cards[n]].slice(0, 2);
        return { reason: `The guess forces symbols ${cs[0]} and ${cs[1]} to come from the same deck position at the same point, which is impossible.` };
      }
    }
    return null;
  }

  // 3. Closure under shared shuffles (no lifts): letters in one group rearrange the deck the same way.
  //    groups: null (every letter its own shuffle) or a list of strings, one per group. A letter in no
  //    group gets its own shuffle; '#' belongs to the group containing digits when there is one.
  function closure(texts, cts, names, groups) {
    const table = new Map();
    let digitGroup = null;
    if (groups) {
      groups.forEach((g, c) => { for (const ch of g) { table.set(ch, c); if (/[0-9]/.test(ch)) digitGroup = c; } });
    }
    const label = ch => {
      if (ch === '?') return null;
      if (ch === '#') return digitGroup === null ? null : `g${digitGroup}`;
      return table.has(ch) ? `g${table.get(ch)}` : `l${ch}`;
    };
    const lens = names.map(n => Math.min((texts[n] || []).length, cts[n].length));
    const nStates = 1 + lens.reduce((a, b) => a + b, 0);
    const parent = new Int32Array(nStates * N);
    for (let i = 0; i < parent.length; i++) parent[i] = i;
    const states = new Map(), let_ = new Map(), out = new Map(), inn = new Map();
    const queue = [];
    const find = x => { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; };
    const st = r => { let s = states.get(r); if (!s) { s = new Set([Math.floor(r / N)]); states.set(r, s); } return s; };
    const tbl = (m, k) => { let v = m.get(k); if (!v) { v = new Map(); m.set(k, v); } return v; };
    const reads = new Map();
    let sid = 0;
    for (let m = 0; m < names.length; m++) {
      const name = names[m];
      const text = texts[name] || [], ct = cts[name];
      let prev = 0;
      for (let t = 0; t < lens[m]; t++) {
        const ch = text[t];
        const lab = label(ch) ?? `f${m}:${t}`;
        sid++;
        const bu = prev * N, bv = sid * N;
        for (let s = 0; s < N; s++) {
          const u = bu + s, v = bv + s;
          const o = tbl(out, u);
          if (o.has(lab)) queue.push([o.get(lab), v]); else o.set(lab, v);
          tbl(inn, v).set(lab, u);
        }
        if (!UNKNOWN.has(ch)) {
          const nd = prev * N + ct[t];
          if (!reads.has(ch)) reads.set(ch, []);
          reads.get(ch).push(nd);
          if (let_.has(nd) && let_.get(nd) !== ch) {        // every message starts from the same deck
            return { reason: `Symbol ${ct[t]} is read from the same starting deck as both ${show(let_.get(nd))} and ${show(ch)}.` };
          }
          let_.set(nd, ch);
        }
        prev = sid;
      }
    }
    for (const nodes of reads.values()) for (const v of nodes.slice(1)) queue.push([nodes[0], v]);
    while (queue.length) {
      const [a, b] = queue.pop();
      let ra = find(a), rb = find(b);
      if (ra === rb) continue;
      const la = let_.get(ra), lb = let_.get(rb);
      if (la !== undefined && lb !== undefined && la !== lb) {
        return { reason: `The guess forces ${show(la)} and ${show(lb)} to read the same deck position. Different letters must read different positions.` };
      }
      let sa = st(ra), sb = st(rb);
      if (sa.size < sb.size) { [ra, rb] = [rb, ra]; [sa, sb] = [sb, sa]; }
      for (const x of sb) if (sa.has(x)) return { reason: 'The guess forces two different symbols into the same deck position at the same point, which is impossible.' };
      parent[rb] = ra;
      for (const x of sb) sa.add(x);
      states.delete(rb);
      if (lb !== undefined) let_.set(ra, lb);
      for (const m of [out, inn]) {
        const small = m.get(rb);
        if (!small) continue;
        m.delete(rb);
        const big = tbl(m, ra);
        for (const [lab, v] of small) { if (big.has(lab)) queue.push([big.get(lab), v]); else big.set(lab, v); }
      }
    }
    return null;
  }

  function show(ch) { return ch === ' ' ? 'a space' : `“${ch}”`; }

  // The first cut-off T (every message read up to cell T) at which a check fails. Checks only gain
  // constraints as text is added, so a binary search finds it.
  function firstFailure(check, texts, cts, names) {
    const cut = T => Object.fromEntries(names.map(n => [n, (texts[n] || []).slice(0, T)]));
    const maxT = Math.max(0, ...names.map(n => (texts[n] || []).length));
    if (!check(cut(maxT))) return null;
    let lo = 0, hi = maxT;                         // check(cut(lo)) passes, check(cut(hi)) fails
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (check(cut(mid))) hi = mid; else lo = mid; }
    return hi;
  }

  root.EyeCrib = { N, shared, congruence, closure, firstFailure };
  if (typeof module !== 'undefined') module.exports = root.EyeCrib;
})(typeof window !== 'undefined' ? window : globalThis);
