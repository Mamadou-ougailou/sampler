class SamplerEngine {
  constructor(samplesInput, opts = {}) {
    this.ORDER = [12,13,14,15, 8,9,10,11, 4,5,6,7, 0,1,2,3];
    this.GRID_SIZE = 16;
    this.slots = new Array(this.GRID_SIZE).fill(null);
    for (let k = 0; k < Math.min(samplesInput.length, this.GRID_SIZE); k++) {
      this.slots[this.ORDER[k]] = samplesInput[k];
    }
  this.state = this.slots.map(() => ({ buffer:null, loading:false, bytesTotal:0, bytesRecv:0, trim: { start:0, end:1 } }));
    this.onStatus   = opts.onStatus   || (()=>{});
    this.onProgress = opts.onProgress || (()=>{});
    this.onReady    = opts.onReady    || (()=>{});
    this.onPlay     = opts.onPlay     || (()=>{});
    this.onError    = opts.onError    || (()=>{});
    this.audioCtx = opts.audioContext || null;
  }

  async ensureAudioContext() {
    if (!this.audioCtx)
      this.audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (this.audioCtx.state === "suspended")
      await this.audioCtx.resume();
    return this.audioCtx;
  }

  async loadAllParallel() {
    await this.ensureAudioContext();
    const tasks = this.slots.map((s, i) => s ? this.loadAndDecode(i) : Promise.resolve());
    return Promise.allSettled(tasks);
  }

  async loadAndDecode(i) {
    const s = this.slots[i], st = this.state[i];
    if (!s || st.loading || st.buffer) return;
    st.loading = true;
    this.onStatus(i, { phase: "connect", message: "Connexion…" });
    try {
      const res = await fetch(s.url);
      if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
      const total = Number(res.headers.get("content-length") || 0) || null;
      st.bytesTotal = total || 0;
      const reader = res.body.getReader(); const chunks = []; let recv = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value); recv += value.length;
        st.bytesRecv = recv;
        this.onProgress(i, recv, total);
      }
      const blob = new Blob(chunks, { type: res.headers.get("content-type") || "application/octet-stream" });
      const ctx = await this.ensureAudioContext();
      const buf = await ctx.decodeAudioData(await blob.arrayBuffer());
      st.buffer = buf;
      this.onStatus(i, { phase: "ready", message: `Prêt (${this.#niceBytes(blob.size)})` });
      this.onProgress(i, total ?? recv, total ?? recv);
      this.onReady(i, buf.duration);
    } catch (e) {
      this.onError(i, e);
      this.onStatus(i, { phase: "error", message: String(e.message || e) });
    } finally {
      st.loading = false;
    }
  }

  async play(i, opts = {}) {
    const st = this.state[i];
    if (!st?.buffer) return false;
    const ctx = await this.ensureAudioContext();
    const src = ctx.createBufferSource();
    src.buffer = st.buffer;
    src.connect(ctx.destination);
    // opts.start and opts.duration are in seconds
    const bufferDuration = st.buffer.duration || 0;
    let offset = 0;
    let duration = undefined;
    if (opts && typeof opts.start === 'number' && Number.isFinite(opts.start)) {
      offset = Math.max(0, Math.min(bufferDuration, opts.start));
    }
    if (opts && typeof opts.duration === 'number' && Number.isFinite(opts.duration)) {
      duration = Math.max(0, Math.min(bufferDuration - offset, opts.duration));
    }
    try {
      if (typeof duration === 'number') src.start(0, offset, duration);
      else src.start(0, offset);
    } catch (e) {
      // fallback to simple start
      src.start(0);
    }
    this.onPlay(i);
    return true;
  }

  getSlots() { return this.slots.slice(); }
  getState(i) { return this.state[i]; }

  #niceBytes(n) {
    if (!Number.isFinite(n)) return "";
    const u = ["B", "KB", "MB", "GB"];
    let i = 0, v = n;
    while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
    return v.toFixed(v >= 10 || i === 0 ? 0 : 1) + " " + u[i];
  }
}
window.SamplerEngine = SamplerEngine;
export { SamplerEngine };