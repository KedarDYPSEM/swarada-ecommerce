import React, { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Sparkles, X } from 'lucide-react';

const BRAND_LETTERS = ['S', 'W', 'A', 'R', 'A', 'D', 'A'];

const VERTEX_SHADER_SRC = `
  attribute vec2 aPosition;
  varying vec2 vUv;
  void main() {
    vUv = aPosition * 0.5 + 0.5;
    gl_Position = vec4(aPosition, 0.0, 1.0);
  }
`;

// Flowing Red Silk Cloth Shader ("Two threads and one lamp" + diagonal silk shine + woven zari borders)
const FRAGMENT_SHADER_SRC = `
  precision highp float;
  varying vec2 vUv;
  uniform float uTime;
  uniform vec2 uResolution;
  uniform vec2 uPointer;

  float clothHeight(vec2 p, float t) {
    float aspect = uResolution.x / max(uResolution.y, 1.0);
    vec2 ap = vec2(p.x * aspect, p.y);

    // Primary diagonal draped saree pleats flowing across screen
    float w1 = sin(ap.x * 4.2 + ap.y * 1.4 - t * 1.35 + sin(ap.y * 2.1 - t * 0.7) * 0.8);
    // Secondary cross-ripples from gentle breeze
    float w2 = sin(ap.x * 7.8 - ap.y * 2.6 + t * 1.9 + cos(ap.x * 3.0 + t * 0.9) * 0.6) * 0.45;
    // Fine fluttering silk fold
    float w3 = cos(ap.x * 13.5 + ap.y * 4.8 - t * 2.6) * 0.16;

    // Subtle pointer wind disturbance
    vec2 d = ap - vec2(uPointer.x * aspect, 1.0 - uPointer.y);
    float dist = length(d);
    float touch = sin(dist * 14.0 - t * 4.2) * exp(-dist * 3.2) * 0.35;

    return (w1 + w2 + w3 + touch) * 0.55;
  }

  void main() {
    vec2 uv = vUv;
    float t = uTime;

    // Compute cloth height & smooth surface normal via finite difference
    float eps = 0.004;
    float hC = clothHeight(uv, t);
    float hR = clothHeight(uv + vec2(eps, 0.0), t);
    float hU = clothHeight(uv + vec2(0.0, eps), t);

    vec3 N = normalize(vec3((hC - hR) * 18.0, (hC - hU) * 18.0, 1.0));
    vec3 V = vec3(0.0, 0.0, 1.0);

    // Single warm studio lamp gently sweeping with pointer
    vec3 L = normalize(vec3(
      (uPointer.x - 0.5) * 0.9 + sin(t * 0.55) * 0.35,
      (0.5 - uPointer.y) * 0.7 + 0.45,
      0.85
    ));

    // Micro-weave warp & weft thread pattern (two threads mixing by fold angle)
    float warp = 0.5 + 0.5 * sin(uv.x * uResolution.x * 0.65 + hC * 8.0);
    float weft = 0.5 + 0.5 * sin(uv.y * uResolution.y * 0.65 - hC * 8.0);
    float weaveMix = clamp(0.5 + N.x * 0.35 - N.y * 0.25, 0.0, 1.0);

    // Vivid Kumkum Red warp + rich Carmine/Crimson weft
    vec3 warpColor = vec3(0.76, 0.05, 0.12);
    vec3 weftColor = vec3(0.56, 0.02, 0.09);
    vec3 baseCloth = mix(weftColor, warpColor, weaveMix);
    baseCloth *= 0.92 + 0.08 * mix(weft, warp, weaveMix);

    // Diffuse lighting & deep velvet fold ambient occlusion
    float diff = max(dot(N, L), 0.0);
    float crease = smoothstep(-0.8, 0.85, hC);
    vec3 litCloth = baseCloth * (0.34 + 0.82 * diff) * (0.68 + 0.42 * crease);

    // Silk anisotropic specular band ("shines in a stripe across its threads")
    vec3 H = normalize(L + V);
    vec3 tangent = normalize(vec3(1.0, 0.25, -N.x * 0.6));
    float tDotH = dot(tangent, H);
    float aniso = pow(max(0.0, sqrt(max(0.0, 1.0 - tDotH * tDotH))), 14.0) * max(dot(N, L), 0.0);
    litCloth += vec3(1.0, 0.42, 0.38) * aniso * 0.42;

    // Warm golden rim / crest glint on sharpest folds
    float sheen = pow(max(dot(N, H), 0.0), 28.0);
    litCloth += vec3(1.0, 0.78, 0.52) * sheen * 0.22;

    // Woven Gold Zari Borders along top and bottom hems (bending naturally with cloth height!)
    float borderThick = uResolution.x < 640.0 ? 0.048 : 0.056;
    float edgeDist = min(uv.y, 1.0 - uv.y) + hC * 0.008;
    float isBorder = 1.0 - smoothstep(borderThick - 0.003, borderThick + 0.003, edgeDist);

    // Temple gumbaz triangle pattern stitched just inside the gold border
    float toothWave = abs(fract(uv.x * (uResolution.x / 22.0) + hC * 0.12) - 0.5) * 2.0;
    float toothH = borderThick + (1.0 - toothWave) * 0.016;
    float isTooth = 1.0 - smoothstep(toothH - 0.002, toothH + 0.002, edgeDist);

    // Dark maroon pinstripe inside zari border
    float innerStripe = smoothstep(0.006, 0.008, edgeDist) * (1.0 - smoothstep(0.011, 0.013, edgeDist));

    vec3 zariGold = vec3(0.86, 0.68, 0.24) * (0.65 + 0.65 * diff) + vec3(1.0, 0.92, 0.68) * pow(max(dot(N, H), 0.0), 18.0) * 0.55;
    vec3 color = mix(litCloth, vec3(0.45, 0.03, 0.08), isTooth * 0.65);
    color = mix(color, zariGold, isBorder);
    color = mix(color, vec3(0.32, 0.02, 0.07), innerStripe * isBorder);

    // Subtle zari thread sparkle flecks catching the lamp
    vec2 g = floor(uv * vec2(180.0, 110.0));
    float rnd = fract(sin(dot(g, vec2(12.9898, 78.233))) * 43758.5453);
    float sparkle = step(0.992, rnd) * pow(max(dot(N, H), 0.0), 10.0) * (0.5 + 0.5 * sin(t * 4.0 + rnd * 40.0));
    color += vec3(1.0, 0.9, 0.6) * sparkle * 0.85;

    // Gentle edge vignette for center legibility
    float vig = smoothstep(1.15, 0.25, length((uv - 0.5) * vec2(1.15, 1.0)));
    color *= (0.78 + 0.22 * vig);

    gl_FragColor = vec4(color, 1.0);
  }
`;

/**
 * Fallback smooth flowing red cloth in Canvas 2D when WebGL is unavailable.
 */
const drawFallbackCloth = (ctx, width, height, t, px, py) => {
  const base = ctx.createLinearGradient(0, 0, width, height);
  base.addColorStop(0, '#6B0712');
  base.addColorStop(0.5, '#A81020');
  base.addColorStop(1, '#58050E');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, width, height);

  const folds = 7;
  for (let i = 0; i < folds; i++) {
    const baseX = (i / (folds - 1)) * width;
    ctx.beginPath();
    ctx.moveTo(baseX - width * 0.14, 0);
    for (let y = 0; y <= height; y += 24) {
      const wave =
        Math.sin(y * 0.008 - t * 2.1 + i * 1.1 + (px - 0.5) * 2.5) * 34 +
        Math.cos(y * 0.015 + t * 1.5 + i) * 14;
      ctx.lineTo(baseX + wave, y);
    }
    ctx.lineTo(baseX + width * 0.16, height);
    ctx.lineTo(baseX + width * 0.16, 0);
    ctx.closePath();

    const g = ctx.createLinearGradient(baseX - 90, 0, baseX + 90, 0);
    g.addColorStop(0, 'rgba(60, 2, 10, 0)');
    g.addColorStop(0.45, 'rgba(225, 36, 56, 0.28)');
    g.addColorStop(0.55, 'rgba(255, 196, 150, 0.16)');
    g.addColorStop(1, 'rgba(60, 2, 10, 0)');
    ctx.fillStyle = g;
    ctx.fill();
  }

  const borderH = width < 640 ? 28 : 38;
  for (const yPos of [0, height - borderH]) {
    const bg = ctx.createLinearGradient(0, yPos, 0, yPos + borderH);
    bg.addColorStop(0, '#9A7428');
    bg.addColorStop(0.5, '#E4C158');
    bg.addColorStop(1, '#9A7428');
    ctx.fillStyle = bg;
    ctx.fillRect(0, yPos, width, borderH);
  }
  ctx.fillStyle = `rgba(255, 225, 140, ${0.06 + 0.04 * Math.sin(t + py)})`;
  ctx.fillRect(0, 0, width, height);
};

/**
 * Aruvi-inspired New Year 2027 Red Moving Silk Animation for Swarada Saree Center:
 * 1. Stitched thread outline draws on ivory silk-paper
 * 2. Real-time WebGL rippling red silk cloth drops in behind Swarada
 * 3. Letters leap in, numeral reel rolls from 2026 to 2027
 * 4. Draped red cloth falls cleanly away to reveal the live storefront
 */
export const NewYearSilkAnimation = () => {
  const location = useLocation();
  const [visible, setVisible] = useState(() => {
    if (typeof window === 'undefined') return false;
    if (location.pathname !== '/') return false;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return false;
    return true;
  });

  const [phase, setPhase] = useState('stitch'); // 'stitch' | 'bloom' | 'seal' | 'fall'
  const canvasRef = useRef(null);
  const pointerRef = useRef({ x: 0.5, y: 0.42 });

  // Sequence timeline (~4.5s total)
  useEffect(() => {
    if (!visible) return undefined;

    const timers = [
      setTimeout(() => setPhase('bloom'), 680),
      setTimeout(() => setPhase('seal'), 1650),
      setTimeout(() => setPhase('fall'), 3550),
      setTimeout(() => setVisible(false), 4650),
    ];

    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setVisible(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      timers.forEach(clearTimeout);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [visible]);

  // Real-time GPU WebGL flowing red silk renderer (+ Canvas 2D fallback)
  useEffect(() => {
    if (!visible) return undefined;
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    let rafId = 0;
    let width = 0;
    let height = 0;
    let dpr = 1;

    const gl =
      canvas.getContext('webgl', { antialias: false, powerPreference: 'high-performance' }) ||
      canvas.getContext('experimental-webgl');

    let program = null;
    let uTimeLoc = null;
    let uResLoc = null;
    let uPointerLoc = null;
    let fallbackCtx = null;

    if (gl) {
      const compile = (type, src) => {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, src);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
          gl.deleteShader(shader);
          return null;
        }
        return shader;
      };

      const vs = compile(gl.VERTEX_SHADER, VERTEX_SHADER_SRC);
      const fs = compile(gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SRC);
      if (vs && fs) {
        program = gl.createProgram();
        gl.attachShader(program, vs);
        gl.attachShader(program, fs);
        gl.linkProgram(program);
        if (gl.getProgramParameter(program, gl.LINK_STATUS)) {
          gl.useProgram(program);
          const buf = gl.createBuffer();
          gl.bindBuffer(gl.ARRAY_BUFFER, buf);
          gl.bufferData(
            gl.ARRAY_BUFFER,
            new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
            gl.STATIC_DRAW
          );
          const aPos = gl.getAttribLocation(program, 'aPosition');
          gl.enableVertexAttribArray(aPos);
          gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
          uTimeLoc = gl.getUniformLocation(program, 'uTime');
          uResLoc = gl.getUniformLocation(program, 'uResolution');
          uPointerLoc = gl.getUniformLocation(program, 'uPointer');
        } else {
          program = null;
        }
      }
    }

    if (!program) {
      fallbackCtx = canvas.getContext('2d');
    }

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      if (gl && program) {
        gl.viewport(0, 0, canvas.width, canvas.height);
      } else if (fallbackCtx) {
        fallbackCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
    };

    resize();
    window.addEventListener('resize', resize);

    const handlePointerMove = (e) => {
      if (!width || !height) return;
      const clientX = e.touches ? e.touches[0]?.clientX : e.clientX;
      const clientY = e.touches ? e.touches[0]?.clientY : e.clientY;
      if (typeof clientX === 'number' && typeof clientY === 'number') {
        pointerRef.current.x = clientX / width;
        pointerRef.current.y = clientY / height;
      }
    };

    window.addEventListener('mousemove', handlePointerMove, { passive: true });
    window.addEventListener('touchmove', handlePointerMove, { passive: true });

    const startTime = performance.now();

    const drawFrame = (now) => {
      const t = (now - startTime) * 0.001;
      const px = pointerRef.current.x;
      const py = pointerRef.current.y;

      if (gl && program) {
        gl.uniform1f(uTimeLoc, t);
        gl.uniform2f(uResLoc, canvas.width, canvas.height);
        gl.uniform2f(uPointerLoc, px, py);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      } else if (fallbackCtx) {
        drawFallbackCloth(fallbackCtx, width, height, t, px, py);
      }

      rafId = requestAnimationFrame(drawFrame);
    };

    rafId = requestAnimationFrame(drawFrame);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('mousemove', handlePointerMove);
      window.removeEventListener('touchmove', handlePointerMove);
    };
  }, [visible]);

  if (!visible) return null;

  const isSilkOpen = phase === 'bloom' || phase === 'seal' || phase === 'fall';
  const isSealed = phase === 'seal' || phase === 'fall';
  const isFalling = phase === 'fall';

  return (
    <div
      role="dialog"
      aria-label="Swarada Saree Center Happy New Year 2027 Celebration"
      className={`fixed inset-0 z-[120] overflow-hidden print:hidden transition-transform duration-1000 ease-[cubic-bezier(0.55,0.02,0.22,1)] ${
        isFalling ? 'translate-y-[108%] pointer-events-none' : 'translate-y-0'
      }`}
    >
      {/* Ivory backdrop visible briefly while red thread stitches logo before silk drops in */}
      <div
        className={`absolute inset-0 bg-[#FAF7F2] transition-opacity duration-500 ${
          isSilkOpen ? 'opacity-0' : 'opacity-100'
        }`}
      />

      {/* Flowing red silk cloth background canvas */}
      <div
        className={`absolute inset-0 transition-all duration-700 ease-[cubic-bezier(0.22,1.15,0.36,1)] ${
          isSilkOpen ? 'translate-y-0 opacity-100' : '-translate-y-full opacity-95'
        }`}
      >
        <canvas ref={canvasRef} className="block w-full h-full" />
      </div>

      {/* Subtle woven house border lettering over the lower gold zari hem */}
      {isSilkOpen && (
        <div className="pointer-events-none fixed bottom-1.5 sm:bottom-2.5 inset-x-0 z-20 text-center">
          <span className="font-royal text-[8px] sm:text-[10px] tracking-[0.28em] font-bold text-[#4A050D] uppercase">
            ✦ Swarada Saree Center • Kolhapur • Happy New Year 2027 ✦
          </span>
        </div>
      )}

      {/* Skip button (never holds a visitor) */}
      {!isFalling && (
        <button
          type="button"
          onClick={() => setVisible(false)}
          className="fixed top-6 right-5 sm:top-8 sm:right-7 z-30 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border border-[#D4AF37]/70 bg-[#3B040A]/75 backdrop-blur-md text-[#F3E2B8] hover:bg-[#5E0812] text-xs font-semibold tracking-wider uppercase transition-all cursor-pointer shadow-lg"
        >
          <span>Skip</span>
          <X className="w-3.5 h-3.5" />
        </button>
      )}

      {/* Center Stitched Stage */}
      <div className="relative z-20 h-full w-full flex flex-col items-center justify-center px-6 text-center select-none">
        {/* Expanding shockwave ring when 2027 locks in */}
        {isSealed && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <span className="w-40 h-40 rounded-full border border-[#F3E2B8]/70 animate-[ny-seal-ring_1.1s_cubic-bezier(0.16,1,0.3,1)_forwards]" />
          </div>
        )}

        {/* Stitched Thread Lotus Crest */}
        <div className="mb-3 sm:mb-4">
          <svg
            viewBox="0 0 180 64"
            className="w-36 sm:w-44 h-12 sm:h-14 overflow-visible mx-auto"
            aria-hidden="true"
          >
            {/* Horizontal red/gold running stitch thread */}
            <path
              d="M 8 34 Q 44 18 90 34 T 172 34"
              fill="none"
              stroke={isSilkOpen ? '#F3E2B8' : '#B51224'}
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeDasharray="240"
              className="animate-[ny-stitch-draw_0.85s_ease-out_forwards] transition-colors duration-500"
            />
            {/* Lotus Petal Crest */}
            <path
              d="M 90 8 C 98 20, 102 28, 90 38 C 78 28, 82 20, 90 8 Z M 90 38 C 102 32, 114 28, 116 18 C 106 20, 96 26, 90 38 Z M 90 38 C 78 32, 66 28, 64 18 C 74 20, 84 26, 90 38 Z"
              fill={isSilkOpen ? 'rgba(243, 226, 184, 0.24)' : 'rgba(181, 18, 36, 0.1)'}
              stroke={isSilkOpen ? '#D4AF37' : '#A81020'}
              strokeWidth="1.8"
              strokeLinejoin="round"
              strokeDasharray="260"
              className="animate-[ny-stitch-draw_0.95s_ease-out_forwards] transition-colors duration-500"
            />
          </svg>
        </div>

        {/* Subtitle rising */}
        <p
          className={`font-royal text-[11px] sm:text-xs tracking-[0.42em] uppercase mb-2 sm:mb-3 transition-all duration-700 ${
            isSilkOpen
              ? 'text-[#F3E2B8] drop-shadow-[0_2px_10px_rgba(0,0,0,0.5)] opacity-100 translate-y-0'
              : 'text-[#A81020] opacity-80 translate-y-2'
          }`}
        >
          Wishing You Prosperity &amp; Radiance
        </p>

        {/* SWARADA letters thrown in individually */}
        <h1
          className="font-royal text-4xl sm:text-6xl md:text-7xl font-bold tracking-[0.16em] flex items-center justify-center flex-wrap"
          aria-label="SWARADA"
        >
          {BRAND_LETTERS.map((ch, idx) => (
            <span
              key={`${ch}-${idx}`}
              style={{ animationDelay: `${idx * 48}ms` }}
              className={`inline-block animate-[ny-letter-throw_0.68s_cubic-bezier(0.22,1.35,0.36,1)_both] transition-colors duration-500 ${
                isSilkOpen
                  ? 'text-[#FAF7F2] drop-shadow-[0_4px_18px_rgba(40,0,5,0.65)]'
                  : 'text-[#8F0D1E]'
              }`}
            >
              {ch}
            </span>
          ))}
        </h1>

        {/* "HAPPY NEW YEAR" + Rolling Mechanical Numeral Reel (2026 -> 2027) */}
        <div
          className={`mt-4 sm:mt-5 flex flex-col items-center gap-3 transition-all duration-500 ${
            isSilkOpen ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-3'
          }`}
        >
          <div className="inline-flex items-center gap-2 text-[#F3E2B8] font-royal text-xs sm:text-sm tracking-[0.34em] uppercase drop-shadow-[0_2px_8px_rgba(0,0,0,0.45)]">
            <Sparkles className="w-3.5 h-3.5 text-[#D4AF37]" />
            <span>Happy New Year</span>
            <Sparkles className="w-3.5 h-3.5 text-[#D4AF37]" />
          </div>

          {/* 4-Digit Odometer Reel rolling to 2027 */}
          <div
            className="inline-flex items-center gap-1.5 sm:gap-2 px-4 sm:px-5 py-2 rounded-xl border border-[#D4AF37]/65 bg-[#380308]/70 backdrop-blur-sm shadow-[0_10px_30px_rgba(20,0,2,0.55)]"
            aria-label="2027"
          >
            {[
              { target: '2', reel: ['0', '1', '2'] },
              { target: '0', reel: ['8', '9', '0'] },
              { target: '2', reel: ['0', '1', '2'] },
              { target: '7', reel: ['4', '5', '6', '7'] },
            ].map((slot, idx) => (
              <div
                key={idx}
                className="relative h-10 sm:h-12 w-7 sm:w-9 overflow-hidden rounded bg-[#6B0712]/80 border border-[#D4AF37]/35"
              >
                <div
                  style={{
                    transform: isSilkOpen
                      ? `translateY(-${((slot.reel.length - 1) / slot.reel.length) * 100}%)`
                      : 'translateY(0%)',
                    transitionDuration: `${900 + idx * 180}ms`,
                  }}
                  className="flex flex-col transition-transform ease-[cubic-bezier(0.16,1,0.3,1)]"
                >
                  {slot.reel.map((num, nIdx) => (
                    <span
                      key={nIdx}
                      className="h-10 sm:h-12 flex items-center justify-center font-royal text-2xl sm:text-3xl font-bold text-[#F3E2B8]"
                    >
                      {num}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

export default NewYearSilkAnimation;
