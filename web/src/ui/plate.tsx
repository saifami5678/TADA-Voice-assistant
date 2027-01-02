/**
 * The table between the two of you: a plate of fine grains that a voice sets
 * shaking. Grains leave the places that move and settle on the lines that stay
 * still, which is how Ernst Chladni first made sound visible in 1787. The shape
 * of the speaker's mouth picks the pattern, so every vowel draws its own figure.
 */
import { useEffect, useRef } from 'preact/hooks';
import { signal } from '@preact/signals';
import { VOWELS, mouth, place } from '../lib/formants';
import { phase, settings } from '../app/state';
import { tada } from '../app/tada';

/** The vowel being sounded right now, in the phonetic alphabet. */
export const vowel = signal('');

const VERTEX = `#version 300 es
in vec4 grain;
uniform vec2 mode, seat, size; uniform float amp, time, turn, unit; uniform mediump float rim;
uniform vec3 human, machine;
out vec4 tint;
const float PI = 3.14159265;
float still(vec2 p) { return cos(mode.x*PI*p.x)*cos(mode.y*PI*p.y) - cos(mode.y*PI*p.x)*cos(mode.x*PI*p.y); }
void main() {
  vec2 p = grain.xy;
  float c = cos(turn), s = sin(turn);
  float lift = rim > .5 ? 0. : still(mat2(c, s, -s, c) * p * .5) * amp * sin(time * 11. + grain.w * 1.3);
  float far = -p.y;
  vec3 eye = vec3(p.x, far * .5 + lift * .86 - .02, 2.75 + far * .86 - lift * .5);
  gl_Position = vec4(eye.xy * size + seat * eye.z, 0., eye.z);
  gl_PointSize = unit * (.7 + fract(grain.w * 7.3) * .9) * 2.75 / eye.z;
  float near = smoothstep(1.1, -1.1, far);
  tint = vec4(mix(human, machine, grain.z), rim > .5 ? .3 + .3 * near : (.5 + .4 * near) * (.8 + abs(lift) * 4.));
}`;
const FRAGMENT = `#version 300 es
precision mediump float;
in vec4 tint; uniform mediump float rim; out vec4 colour;
void main() { float a = rim > .5 ? 1. : smoothstep(.5, .12, length(gl_PointCoord - .5)); colour = vec4(tint.rgb, tint.a * a); }`;

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.trim().slice(i, i + 2), 16) / 255) as [number, number, number];

export function Plate() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = ref.current!;
    const g = el.getContext('webgl2', { antialias: false, alpha: true, premultipliedAlpha: false, powerPreference: 'low-power' });
    if (!g) return;
    const program = g.createProgram()!;
    for (const [type, src] of [[g.VERTEX_SHADER, VERTEX], [g.FRAGMENT_SHADER, FRAGMENT]] as const) { const s = g.createShader(type)!; g.shaderSource(s, src); g.compileShader(s); g.attachShader(program, s); }
    g.linkProgram(program);
    if (!g.getProgramParameter(program, g.LINK_STATUS)) { console.warn('Tada: the picture is unavailable.', g.getProgramInfoLog(program)); return; }
    g.useProgram(program);
    const u = Object.fromEntries(['mode', 'seat', 'size', 'amp', 'time', 'turn', 'unit', 'rim', 'human', 'machine'].map((n) => [n, g.getUniformLocation(program, n)]));
    const css = getComputedStyle(el);
    g.uniform3fv(u.human, rgb(css.getPropertyValue('--human')));
    g.uniform3fv(u.machine, rgb(css.getPropertyValue('--machine')));
    g.enable(g.BLEND);
    g.blendFuncSeparate(g.SRC_ALPHA, g.ONE_MINUS_SRC_ALPHA, g.ONE, g.ONE_MINUS_SRC_ALPHA);

    // Without a graphics chip the processor draws this too, and Tada needs it for thinking. Then the picture stays small and slow.
    const info = g.getExtension('WEBGL_debug_renderer_info');
    const weak = /swiftshader|llvmpipe|software|basic render/i.test(String(info ? g.getParameter(info.UNMASKED_RENDERER_WEBGL) : g.getParameter(g.RENDERER)));
    const most = weak ? 5000 : 13000;
    const grains = new Float32Array(most * 4);
    for (let i = 0; i < most; i++) { const r = Math.sqrt(Math.random()); const a = Math.random() * 2 * Math.PI; grains.set([r * Math.cos(a), r * Math.sin(a), (1 - r * Math.sin(a)) / 2, Math.random() * 10], i * 4); }
    // Sand heaps up: each grain has its own place in the heap, a little to one side of the still line.
    const heap = Float32Array.from({ length: most }, () => (Math.random() + Math.random() + Math.random() - 1.5) * 0.2);
    const ring = new Float32Array(181 * 4);
    for (let i = 0; i <= 180; i++) { const a = (i / 90) * Math.PI; ring.set([1.045 * Math.cos(a), 1.045 * Math.sin(a), (1 - Math.sin(a)) / 2, 0], i * 4); }
    const at = g.getAttribLocation(program, 'grain');
    const buffers = [grains, ring].map((data) => { const b = g.createBuffer()!; g.bindBuffer(g.ARRAY_BUFFER, b); g.bufferData(g.ARRAY_BUFFER, data, data === grains ? g.DYNAMIC_DRAW : g.STATIC_DRAW); return b; });
    g.enableVertexAttribArray(at);

    let count = weak ? 5000 : 9000; let n = 3; let m = 7; let energy = 0.5; let turn = 0; let owner = 0.5; let since = 0; let drawn = 0; let slow = 0; let vowelAt = 0; let raf = 0;
    /** Where the plate sits, in pixels: the middle of whatever room the words leave. It glides there, so a growing answer never makes it jump. */
    const seat = { x: 0, y: 0, w: 0 }; const aim = { x: 0, y: 0, w: 0 }; let looked = 0; const born = performance.now();
    const sound = new Float32Array(2048);
    const still = matchMedia('(prefers-reduced-motion: reduce)');

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const p = phase.value;
      const calm = still.matches || settings.value.calm;
      // While Tada thinks, the processor is better spent on the answer than on the picture.
      const gap = calm ? 400 : p === 'thinking' ? (weak ? 300 : 90) : weak ? 80 : p === 'off' ? 50 : slow > 24 ? 48 : 0;
      if (now - drawn < gap) return;
      const dt = Math.min(0.1, (now - drawn) / 1000);
      drawn = now;

      const meter = p === 'speaking' ? tada.sound.outMeter : p === 'listening' || p === 'hearing' ? tada.sound.micMeter : undefined;
      let voice = null;
      if (meter) { meter.getFloatTimeDomainData(sound); voice = mouth(sound, tada.sound.rate); }
      // At rest the plate belongs to both of you, each on your own side.
      const who = p === 'speaking' || p === 'thinking' ? 1 : p === 'hearing' ? 0 : 0.5;
      if (who !== owner) { owner = who; since = now; }
      let aimN = 3 + 0.3 * Math.sin(now / 5200); let aimM = 7 + 0.4 * Math.sin(now / 7300); let aimE = 0.1;
      if (voice && (p === 'speaking' || p === 'hearing')) {
        const q = place(voice.f1, voice.f2);
        aimN = 1.3 + 3.4 * q.y; aimM = aimN + 1.3 + 4.4 * (1 - q.x); aimE = Math.min(1, 0.3 + voice.loud * 7);
        if (now - vowelAt > 110) { vowelAt = now; vowel.value = VOWELS.map(([s, a, b]) => { const w = place(a, b); return [s, Math.hypot(w.x - q.x, w.y - q.y)] as const; }).sort((a, b) => a[1] - b[1])[0][0]; }
      } else {
        if (vowel.value && now - vowelAt > 260) vowel.value = '';
        if (p === 'thinking') { aimN = 3.4 + 1.4 * Math.sin(now / 900); aimM = 7.5 + 1.8 * Math.sin(now / 1300); aimE = 0.42; }
      }
      const ease = 1 - Math.exp(-dt * 7);
      n += (aimN - n) * ease; m += (aimM - m) * ease; energy += (aimE - energy) * (1 - Math.exp(-dt * (aimE > energy ? 14 : 3)));
      turn += dt * (p === 'thinking' ? 0.5 : 0.015);

      const a = n * Math.PI; const b = m * Math.PI; const c = Math.cos(turn); const s = Math.sin(turn);
      const pull = (calm ? 30 : 60 * dt) * (0.25 + energy) * 0.42; const shake = Math.sqrt(dt * 60) * (0.003 + energy * 0.021);
      const front = (now - since) / 620;
      for (let i = 0, k = 0; i < count; i++, k += 4) {
        let x = grains[k]; let y = grains[k + 1];
        const px = (c * x - s * y) * 0.5; const py = (s * x + c * y) * 0.5;
        const ax = Math.cos(a * px); const bx = Math.cos(b * px); const ay = Math.cos(a * py); const by = Math.cos(b * py);
        const f = ax * by - bx * ay;
        const fx = -a * Math.sin(a * px) * by + b * Math.sin(b * px) * ay; const fy = -b * ax * Math.sin(b * py) + a * bx * Math.sin(a * py);
        const k1 = (pull * (f - heap[i])) / (a * a + b * b); const j = shake * Math.min(1, Math.abs(f) * 0.9 + 0.34);
        x -= k1 * (c * fx + s * fy) - (Math.random() - 0.5) * j; y -= k1 * (-s * fx + c * fy) - (Math.random() - 0.5) * j;
        if (x * x + y * y > 1) { const r = Math.sqrt(Math.random()) * 0.98; const t = Math.random() * 6.2832; x = r * Math.cos(t); y = r * Math.sin(t); }
        grains[k] = x; grains[k + 1] = y;
        // Each voice colours the plate from its own side: yours from below, Tada's from above.
        if (owner === 0.5) grains[k + 2] += (Math.min(1, Math.max(0, 0.5 - y * 0.95)) - grains[k + 2]) * Math.min(1, dt * 2);
        else if (front > (owner ? 1 + y : 1 - y) / 2) grains[k + 2] += (owner - grains[k + 2]) * Math.min(1, dt * 7);
      }

      const ratio = weak ? 0.75 : Math.min(2, devicePixelRatio || 1); const w = Math.round(el.clientWidth * ratio); const h = Math.round(el.clientHeight * ratio);
      if (!w || !h) return;
      if (el.width !== w || el.height !== h) { el.width = w; el.height = h; g.viewport(0, 0, w, h); }
      g.clearColor(0, 0, 0, 0); g.clear(g.COLOR_BUFFER_BIT);
      g.uniform2f(u.mode, n, m); g.uniform1f(u.amp, calm ? 0 : energy * 0.085); g.uniform1f(u.time, now / 1000); g.uniform1f(u.turn, turn);
      if (now - looked > 160) {
        looked = now;
        const gap = el.parentElement!.querySelector('.gap')?.getBoundingClientRect(); const own = el.getBoundingClientRect();
        if (gap) { aim.x = gap.x + gap.width / 2 - own.x; aim.y = gap.y + gap.height / 2 - own.y; aim.w = gap.height < 90 ? 0 : Math.max(150, Math.min(gap.width * 0.92, gap.height * 1.86)); }
        if (!seat.w || now - born < 1500) Object.assign(seat, aim); // while the page is still arranging itself, it does not glide
      }
      const glide = calm ? 1 : 1 - Math.exp(-dt * 4);
      seat.x += (aim.x - seat.x) * glide; seat.y += (aim.y - seat.y) * glide; seat.w += (aim.w - seat.w) * glide;
      if (seat.w < 20) return; // no room for it: the words come first
      // Seen from this height the plate is 0.846 wide and its middle sits 0.07 below the line of sight.
      const scale = seat.w / 0.846;
      g.uniform2f(u.size, (2 * scale) / el.clientWidth, (2 * scale) / el.clientHeight);
      g.uniform2f(u.seat, (2 * seat.x) / el.clientWidth - 1, 1 - (2 * (seat.y - 0.07 * scale)) / el.clientHeight);
      g.uniform1f(u.unit, Math.max(1.2, seat.w / 430) * ratio);
      g.uniform1f(u.rim, 1); g.bindBuffer(g.ARRAY_BUFFER, buffers[1]); g.vertexAttribPointer(at, 4, g.FLOAT, false, 0, 0); g.drawArrays(g.LINE_STRIP, 0, 181);
      g.uniform1f(u.rim, 0); g.bindBuffer(g.ARRAY_BUFFER, buffers[0]); g.bufferSubData(g.ARRAY_BUFFER, 0, grains, 0, count * 4); g.vertexAttribPointer(at, 4, g.FLOAT, false, 0, 0); g.drawArrays(g.POINTS, 0, count);

      // Fewer grains where the device struggles, more where it does not.
      const cost = performance.now() - now;
      slow += (Math.max(cost, gap ? 0 : dt * 1000) - slow) * 0.06;
      if (slow > 26 && count > 5000) count -= 60; else if (slow < 18 && !gap && count < most) count += 40;
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); g.getExtension('WEBGL_lose_context')?.loseContext(); };
  }, []);
  return <canvas ref={ref} class="plate" aria-hidden="true" />;
}
