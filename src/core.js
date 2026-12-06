// 共通ランタイム: スプライト描画とステートマシン。ゲームとツールの両方が読み込む。
(function () {
  const SF = (window.SF = window.SF || {});
  SF.data = SF.data || {};
  const cache = new Map();

  // "*.walk" の * をバリアント(スプライトID)に置き換える。anim が null の状態は何も描かない。
  SF.resolveAnim = (ref, variant) => (ref && variant ? String(ref).replace('*', variant) : ref || null);

  SF.getAnim = function (ref) {
    if (!ref) return null;
    const [spriteId, animId] = String(ref).split('.');
    const sprite = SF.data.sprites && SF.data.sprites[spriteId];
    const anim = sprite && sprite.anims && sprite.anims[animId];
    return anim ? { sprite, anim, spriteId, animId } : null;
  };

  SF.frameAt = function (ref, t) {
    const a = SF.getAnim(ref); if (!a) return 0;
    const n = a.anim.frames.length, f = Math.floor(Math.max(0, t) * (a.anim.fps || 1));
    return a.anim.loop === false ? Math.min(f, n - 1) : f % n;
  };

  SF.animDone = function (ref, t) {
    const a = SF.getAnim(ref); if (!a || a.anim.loop !== false) return false;
    return Math.max(0, t) * (a.anim.fps || 1) >= a.anim.frames.length;
  };

  function frameCanvas(spriteId, sprite, animId, i) {
    const key = spriteId + '.' + animId + '#' + i;
    if (cache.has(key)) return cache.get(key);
    const [w, h] = sprite.size, rows = sprite.anims[animId].frames[i] || [];
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d');
    for (let y = 0; y < h; y++) {
      const row = rows[y] || '';
      for (let x = 0; x < w; x++) {
        const ch = row[x];
        if (!ch || ch === '.' || ch === ' ') continue;
        const col = sprite.palette[ch]; if (!col) continue;
        g.fillStyle = col; g.fillRect(x, y, 1, 1);
      }
    }
    cache.set(key, c); return c;
  }
  SF.clearSpriteCache = () => cache.clear();
  SF.frameCanvas = function (ref, i) { const a = SF.getAnim(ref); return a ? frameCanvas(a.spriteId, a.sprite, a.animId, i) : null; };

  SF.drawSprite = function (ctx, ref, t, x, y, scale = 1, flip = false) {
    if (!ref) return;
    const a = SF.getAnim(ref);
    if (!a) { ctx.fillStyle = '#f0f'; ctx.fillRect(Math.round(x) - 4 * scale, Math.round(y) - 8 * scale, 8 * scale, 8 * scale); return; }
    const c = frameCanvas(a.spriteId, a.sprite, a.animId, SF.frameAt(ref, t));
    const [ox, oy] = a.sprite.origin || [a.sprite.size[0] / 2, a.sprite.size[1]];
    ctx.save(); ctx.imageSmoothingEnabled = false;
    ctx.translate(Math.round(x), Math.round(y));
    if (flip) ctx.scale(-1, 1);
    ctx.drawImage(c, -ox * scale, -oy * scale, c.width * scale, c.height * scale);
    ctx.restore();
  };

  SF.Fsm = class {
    constructor(entityId, variant) {
      this.def = SF.data.states && SF.data.states[entityId];
      if (!this.def) throw new Error('states にないエンティティ: ' + entityId);
      this.entityId = entityId; this.variant = variant || (this.def.variants && this.def.variants[0]) || null; this.listeners = [];
      this.state = this.def.initial; this.t = 0;
    }
    get node() { return this.def.states[this.state]; }
    get anim() { return SF.resolveAnim(this.node && this.node.anim, this.variant); }
    can(ev) { return !!(this.node && this.node.on && this.node.on[ev]); }
    send(ev) {
      const next = this.node && this.node.on && this.node.on[ev];
      if (!next || !this.def.states[next]) return false;
      const prev = this.state; this.state = next; this.t = 0;
      for (const cb of this.listeners) cb(prev, next, ev);
      return true;
    }
    force(state) { if (this.def.states[state]) { const p = this.state; this.state = state; this.t = 0; for (const cb of this.listeners) cb(p, state, '(force)'); } }
    update(dt) {
      this.t += dt;
      const n = this.node;
      if (!n || !n.auto) return;
      const ref = SF.resolveAnim(n.anim, this.variant);
      // アニメが無い(null や未作成)状態は 0.35 秒で終わったものとして auto を送る。ゲームとツールで同じ動きにするため。
      if (SF.getAnim(ref) ? SF.animDone(ref, this.t) : this.t >= 0.35) this.send(n.auto);
    }
    onChange(cb) { this.listeners.push(cb); return this; }
  };

  SF.validate = function () {
    const out = [];
    const st = SF.data.states || {};
    for (const [eid, def] of Object.entries(st)) {
      if (!def.states[def.initial]) out.push(`${eid}: initial "${def.initial}" がない`);
      for (const [sid, s] of Object.entries(def.states)) {
        const vs = String(s.anim || '').includes('*') ? (def.variants || []) : [null];
        if (s.anim) for (const v of vs) { const r = SF.resolveAnim(s.anim, v); if (!SF.getAnim(r)) out.push(`${eid}.${sid}: アニメ "${r}" がない`); }
        for (const [ev, to] of Object.entries(s.on || {})) if (!def.states[to]) out.push(`${eid}.${sid}: on.${ev} → "${to}" がない`);
        if (s.auto && !(s.on || {})[s.auto]) out.push(`${eid}.${sid}: auto "${s.auto}" が on にない`);
      }
    }
    for (const [sid, sp] of Object.entries(SF.data.sprites || {})) {
      for (const [aid, an] of Object.entries(sp.anims || {})) an.frames.forEach((fr, i) => {
        if (fr.length !== sp.size[1]) out.push(`${sid}.${aid}[${i}]: 行数 ${fr.length} ≠ ${sp.size[1]}`);
        fr.forEach((row, y) => { if (row.length !== sp.size[0]) out.push(`${sid}.${aid}[${i}] 行${y}: 幅 ${row.length} ≠ ${sp.size[0]}`);
          for (const ch of row) if (ch !== '.' && !sp.palette[ch]) { out.push(`${sid}.${aid}[${i}]: 色 "${ch}" がパレットにない`); break; } });
      });
    }
    return out;
  };
})();
