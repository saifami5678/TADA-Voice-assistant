import { useEffect, useRef } from 'preact/hooks';
import { VOWELS, mouth, place } from '../lib/formants';
import { phase } from '../app/state';
import { tada } from '../app/tada';

interface Point { x: number; y: number; loud: number; who: 0 | 1; t: number }
const REST = place(500, 1400);
const TRAIL = 900;

/** The IPA vowel chart, live. The dot is the speaker's mouth: yours while you talk, Tada's while it does. */
export function MouthMap() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = ref.current!;
    const g = el.getContext('2d')!;
    const buf = new Float32Array(2048);
    const still = matchMedia('(prefers-reduced-motion: reduce)');
    const trail: Point[] = [];
    let dot = { ...REST, loud: 0 };
    let who: 0 | 1 = 1;
    let css = getComputedStyle(el);
    const recolour = () => { css = getComputedStyle(el); };
    const dark = matchMedia('(prefers-color-scheme: dark)');
    dark.addEventListener('change', recolour);
    let raf = 0;
    let idle = 0;
    let drawnAt = 0;

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const p = phase.value;
      // While Tada thinks, the processor is better spent on the answer than on a smooth dot.
      if (p === 'thinking' && now - drawnAt < 90) return;
      drawnAt = now;
      const meter = p === 'speaking' ? tada.sound.outMeter : p === 'listening' || p === 'hearing' ? tada.sound.micMeter : undefined;
      let m = null;
      if (meter) { meter.getFloatTimeDomainData(buf); m = mouth(buf, tada.sound.rate); }
      if (m && (p === 'speaking' || p === 'hearing' || m.loud > 0.02)) {
        who = p === 'speaking' ? 1 : 0;
        const to = place(m.f1, m.f2);
        dot = { x: dot.x + (to.x - dot.x) * 0.28, y: dot.y + (to.y - dot.y) * 0.28, loud: dot.loud + (Math.min(1, m.loud * 7) - dot.loud) * 0.35 };
        trail.push({ ...dot, who, t: now });
        idle = 0;
      } else {
        const spin = p === 'thinking' && !still.matches ? 0.035 : 0;
        const to = { x: REST.x + Math.cos(now / 260) * spin, y: REST.y + Math.sin(now / 260) * spin * 1.6 };
        dot = { x: dot.x + (to.x - dot.x) * 0.12, y: dot.y + (to.y - dot.y) * 0.12, loud: dot.loud * 0.9 };
        idle++;
      }
      while (trail.length && now - trail[0].t > TRAIL) trail.shift();
      if (idle > 90 && p !== 'thinking' && el.dataset.drawn === `${el.clientWidth}x${el.clientHeight}`) return;
      draw(now);
    };

    const draw = (now: number) => {
      const ratio = Math.min(2, devicePixelRatio || 1);
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (el.width !== Math.round(w * ratio) || el.height !== Math.round(h * ratio)) { el.width = Math.round(w * ratio); el.height = Math.round(h * ratio); recolour(); }
      el.dataset.drawn = `${w}x${h}`;
      g.setTransform(ratio, 0, 0, ratio, 0, 0);
      g.clearRect(0, 0, w, h);
      const pad = Math.max(26, Math.min(w, h) * 0.1);
      const bw = Math.min(w - pad * 2, (h - pad * 2) * 1.5);
      const bh = Math.min(h - pad * 2, bw / 1.18);
      const ox = (w - bw) / 2;
      const oy = (h - bh) / 2;
      const at = (q: { x: number; y: number }) => [ox + q.x * bw, oy + q.y * bh] as const;
      const line = css.getPropertyValue('--chart-line');
      const ink = css.getPropertyValue('--chart-ink');
      const tint = [css.getPropertyValue('--you-mark'), css.getPropertyValue('--tada-mark')];

      g.lineWidth = 1.5; g.strokeStyle = line; g.lineJoin = 'round';
      const edge = (y: number) => [at({ x: y * 0.36, y }), at({ x: 1 - y * 0.24, y })];
      g.beginPath();
      const [a, b] = edge(0); const [d, c] = edge(1);
      g.moveTo(...a); g.lineTo(...b); g.lineTo(...c); g.lineTo(...d); g.closePath();
      for (const y of [1 / 3, 2 / 3]) { const [l, r] = edge(y); g.moveTo(...l); g.lineTo(...r); }
      g.moveTo(...at({ x: 0.5, y: 0 })); g.lineTo(...at({ x: 0.57, y: 1 }));
      g.stroke();

      const size = Math.max(17, Math.min(30, bw / 14));
      for (const [v, f1, f2] of VOWELS) {
        const q = place(f1, f2);
        const near = Math.max(0, 1 - Math.hypot(q.x - dot.x, (q.y - dot.y) * 0.85) / 0.17) * Math.min(1, dot.loud * 2.2);
        const [x, y] = at(q);
        g.font = `${near > 0.35 ? 700 : 400} ${size * (1 + near * 0.55)}px ${v === 'a' ? '"Segoe UI", "Helvetica Neue", Arial' : 'Andika'}, sans-serif`; // Andika draws a and ɑ alike, and here they are different sounds
        g.textAlign = 'center'; g.textBaseline = 'middle';
        const gw = g.measureText(v).width;
        g.fillStyle = css.getPropertyValue('--field');
        g.fillRect(x - gw / 2 - 4, y - size * 0.62, gw + 8, size * 1.24);
        g.fillStyle = ink;
        g.fillText(v, x, y);
      }

      g.lineCap = 'round';
      for (let i = 1; i < trail.length; i++) {
        const p0 = trail[i - 1]; const p1 = trail[i];
        if (p1.t - p0.t > 130 || p0.who !== p1.who) continue;
        const age = 1 - (now - p1.t) / TRAIL;
        g.globalAlpha = Math.max(0, age) * 0.75;
        g.strokeStyle = tint[p1.who];
        g.lineWidth = 2 + p1.loud * 13 * age;
        g.beginPath(); g.moveTo(...at(p0)); g.lineTo(...at(p1)); g.stroke();
      }
      g.globalAlpha = 1;
      const [x, y] = at(dot);
      g.fillStyle = tint[phase.value === 'thinking' || phase.value === 'off' ? 1 : who];
      g.beginPath(); g.arc(x, y, 7 + dot.loud * 15, 0, Math.PI * 2); g.fill();
    };
    void document.fonts.ready.then(() => { el.dataset.drawn = ''; });
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); dark.removeEventListener('change', recolour); };
  }, []);
  return <canvas ref={ref} class="mouth" aria-hidden="true" />;
}
