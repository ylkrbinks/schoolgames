// Mode debug « souris et fluidité » de l'Arène.
// Activation : paramètre d'URL ?perf (ou #… avec ?perf) ou touche F8 en jeu.
// Mesure en direct : temps de frame, frames > 33 ms et > 100 ms, long tasks (PerformanceObserver),
// movementX/Y par événement (min/max, pics, intervalle entre événements), événements souris par frame,
// corrections réseau (position et angle), compilations de shaders (renderer.info.programs),
// mémoire JS (chutes = passages du ramasse-miettes) et octets alloués par frame.
// Tout est enregistré dans un journal circulaire (window.__perf.log) ; F9 l'affiche dans la console.

const RING = 600;

export function createPerfDebug({ renderer, host }) {
  const params = new URLSearchParams(location.search);
  let on = params.has('perf');
  const mem = () => performance.memory?.usedJSHeapSize || 0;

  const stats = {
    frames: 0, over33: 0, over100: 0, worst: 0,
    longTasks: 0, longWorst: 0,
    mouseEvents: 0, coalesced: 0, maxEventsPerFrame: 0, dxMin: 0, dxMax: 0, dyMin: 0, dyMax: 0,
    maxGap: 0, spikes: 0, rejected: 0,
    posCorrections: 0, angleCorrections: 0, resets: 0,
    programs: 0, programsAdded: 0,
    gcCount: 0, gcFreed: 0, allocPerFrame: 0,
    resizes: 0,
  };
  const log = [];
  const push = (e) => { if (log.length >= RING) log.shift(); log.push(e); };

  let lastEvt = 0, eventsThisFrame = 0, lastMem = mem(), lastPrograms = -1, frameEvents = [];
  let box = null, boxAt = 0;

  let observer = null;
  function startObserver() {
    if (observer || typeof PerformanceObserver === 'undefined') return;
    try {
      observer = new PerformanceObserver((list) => {
        for (const e of list.getEntries()) {
          stats.longTasks++;
          stats.longWorst = Math.max(stats.longWorst, e.duration);
          push({ t: Math.round(e.startTime), k: 'longtask', ms: Math.round(e.duration) });
        }
      });
      observer.observe({ type: 'longtask', buffered: false });
    } catch { observer = null; }
  }
  if (on) startObserver();

  function ensureBox() {
    if (box || !host) return;
    box = document.createElement('pre');
    box.className = 'fps-perf';
    box.style.cssText = 'position:absolute;left:8px;top:64px;z-index:50;margin:0;padding:8px 10px;font:11px/1.35 ui-monospace,monospace;color:#e8f0ff;background:rgba(10,14,22,.72);border-radius:6px;pointer-events:none;white-space:pre';
    host.appendChild(box);
  }

  const api = {
    get on() { return on; },
    stats, log,
    toggle() {
      on = !on;
      if (on) { startObserver(); ensureBox(); }
      if (box) box.style.display = on ? '' : 'none';
    },
    reset() {
      for (const k in stats) stats[k] = 0;
      log.length = 0;
      lastPrograms = -1;
      lastMem = mem();
    },
    // Appelé pour chaque événement souris reçu (avant filtrage). `n` = sous-événements regroupés.
    mouse(dx, dy, ts, n, rejected) {
      if (!on) return;
      stats.mouseEvents++;
      stats.coalesced += n;
      eventsThisFrame++;
      if (dx < stats.dxMin) stats.dxMin = dx;
      if (dx > stats.dxMax) stats.dxMax = dx;
      if (dy < stats.dyMin) stats.dyMin = dy;
      if (dy > stats.dyMax) stats.dyMax = dy;
      const gap = lastEvt ? ts - lastEvt : 0;
      lastEvt = ts;
      if (gap > stats.maxGap) stats.maxGap = gap;
      if (gap > 50) push({ t: Math.round(ts), k: 'mousegap', ms: Math.round(gap), dx });
      if (Math.abs(dx) > 300 || Math.abs(dy) > 300) { stats.spikes++; push({ t: Math.round(ts), k: 'spike', dx, dy, gap: Math.round(gap), rejected }); }
      if (rejected) stats.rejected++;
    },
    // Correction appliquée par un message serveur (kind = 'pos' | 'angle').
    correction(kind, info) {
      if (kind === 'angle') stats.angleCorrections++; else if (kind === 'pos') stats.posCorrections++; else stats.resets++;
      if (on) push({ t: Math.round(performance.now()), k: 'corr-' + kind, ...info });
    },
    // Fin de frame : ms = durée depuis la frame précédente.
    frame(ms, now) {
      if (!on) return;
      stats.frames++;
      if (ms > stats.worst) stats.worst = ms;
      if (ms > 33) stats.over33++;
      if (ms > 100) { stats.over100++; push({ t: Math.round(now), k: 'frame', ms: Math.round(ms), ev: eventsThisFrame, notes: frameEvents.join(',') }); }
      if (eventsThisFrame > stats.maxEventsPerFrame) stats.maxEventsPerFrame = eventsThisFrame;
      eventsThisFrame = 0;
      const progs = renderer.info.programs?.length ?? 0;
      if (lastPrograms >= 0 && progs > lastPrograms) {
        stats.programsAdded += progs - lastPrograms;
        const list = renderer.info.programs.slice(lastPrograms).map((pr) => (pr.name || String(pr.cacheKey).slice(0, 90)) + '#' + pr.id).join(',');
        push({ t: Math.round(now), k: 'shader', added: progs - lastPrograms, total: progs, ms: Math.round(ms), names: list, notes: frameEvents.join(',') });
      }
      lastPrograms = progs;
      stats.programs = progs;
      frameEvents.length = 0;
      const m = mem();
      if (m && lastMem) {
        const d = m - lastMem;
        if (d < -1e6) { stats.gcCount++; stats.gcFreed += -d; push({ t: Math.round(now), k: 'gc', freedKB: Math.round(-d / 1024), ms: Math.round(ms) }); }
        else if (d > 0) stats.allocPerFrame += (d - stats.allocPerFrame) * 0.05;
      }
      lastMem = m;
      if (now - boxAt > 250) {
        boxAt = now;
        ensureBox();
        if (box) {
          box.textContent =
            `PERF (F8 masquer, F9 journal)\n` +
            `frames ${stats.frames}  pire ${stats.worst.toFixed(1)} ms\n` +
            `>33 ms ${stats.over33}  >100 ms ${stats.over100}\n` +
            `long tasks ${stats.longTasks} (pire ${Math.round(stats.longWorst)} ms)\n` +
            `souris ${stats.mouseEvents} évts (${stats.coalesced} bruts)  max/frame ${stats.maxEventsPerFrame}\n` +
            `dx [${stats.dxMin}, ${stats.dxMax}]  dy [${stats.dyMin}, ${stats.dyMax}]\n` +
            `écart max ${Math.round(stats.maxGap)} ms  pics ${stats.spikes}  rejetés ${stats.rejected}\n` +
            `corrections : position ${stats.posCorrections}  angle ${stats.angleCorrections}  (réapparitions ${stats.resets})\n` +
            `shaders ${stats.programs} (+${stats.programsAdded} en jeu)\n` +
            `GC ${stats.gcCount} (${Math.round(stats.gcFreed / 1048576)} Mo)  alloc ~${Math.round(stats.allocPerFrame / 1024)} Ko/frame\n` +
            `redimensionnements ${stats.resizes}`;
        }
      }
    },
    note(s) { if (on) frameEvents.push(s); },
    dump() { console.table(log); console.log(JSON.stringify(stats)); },
    destroy() { observer?.disconnect(); box?.remove(); },
  };
  if (on) ensureBox();
  return api;
}
