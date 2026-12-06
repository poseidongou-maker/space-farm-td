// states.js の書き出し(data/states.js と同じ書式で出力する)
(function () {
  const SFT = (window.SFT = window.SFT || {});
  const HEADER =
    '// 状態遷移の定義。ツール(tools/index.html)で編集して書き出し、このファイルを差し替える。\n' +
    '// anim の "*" はバリアント(スプライトID)に置き換わる。anim が null の状態は何も描かない。\n' +
    'window.SF = window.SF || {}; SF.data = SF.data || {};\n';
  const J = (v) => JSON.stringify(v);
  const pad = (s, n) => (s.length >= n ? s : s + ' '.repeat(n - s.length));
  const objLine = (o) => {
    const ks = Object.keys(o || {});
    return ks.length ? '{ ' + ks.map((k) => J(k) + ': ' + J(o[k])).join(', ') + ' }' : '{}';
  };
  const val = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? objLine(v) : Array.isArray(v) ? '[' + v.map(J).join(', ') + ']' : J(v));

  SFT.serializeStates = function (all) {
    let out = HEADER + 'SF.data.states = {\n';
    const eids = Object.keys(all || {});
    eids.forEach((eid, ei) => {
      const d = all[eid];
      const head = [];
      if ('label' in d) head.push('"label": ' + J(d.label));
      if ('variants' in d) head.push('"variants": ' + val(d.variants || []));
      head.push('"initial": ' + J(d.initial));
      for (const k of Object.keys(d)) if (!['label', 'variants', 'initial', 'states'].includes(k)) head.push(J(k) + ': ' + val(d[k]));
      out += '  ' + J(eid) + ': {\n    ' + head.join(', ') + ',\n    "states": {\n';
      const states = d.states || {};
      const sids = Object.keys(states);
      const kw = Math.max(0, ...sids.map((s) => (J(s) + ':').length));
      const aw = Math.max(0, ...sids.filter((s) => states[s].anim != null).map((s) => (J(states[s].anim) + ',').length));
      sids.forEach((sid, si) => {
        const s = states[sid];
        const rest = [];
        if ('note' in s) rest.push('"note": ' + J(s.note));
        rest.push('"on": ' + objLine(s.on));
        if (s.auto) rest.push('"auto": ' + J(s.auto));
        for (const k of Object.keys(s)) if (!['anim', 'note', 'on', 'auto'].includes(k)) rest.push(J(k) + ': ' + val(s[k]));
        const a = s.anim == null ? 'null,' : pad(J(s.anim) + ',', aw);
        out += '      ' + pad(J(sid) + ':', kw) + ' { "anim": ' + a + ' ' + rest.join(', ') + ' }' + (si < sids.length - 1 ? ',' : '') + '\n';
      });
      out += '    }\n  }' + (ei < eids.length - 1 ? ',' : '') + '\n';
    });
    return out + '};\n';
  };
})();
