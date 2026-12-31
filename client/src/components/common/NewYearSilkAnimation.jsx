import React, { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Sparkles, X } from 'lucide-react';

const BRAND_LETTERS = ['S', 'W', 'A', 'R', 'A', 'D', 'A'];

/**
 * Aruvi-inspired New Year 2027 Silk Animation for Swarada Saree Center:
 * 1. Stitched thread outline draws on ivory silk-paper
 * 2. Procedural crimson & gold two-thread woven silk snaps open behind Swarada
 * 3. Letters leap in, numeral reel rolls from 2026 to 2027, and a lotus seal stamps
 * 4. Draped silk falls cleanly away to reveal the live storefront (non-blocking)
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
  const pointerRef = useRef({ x: 0.5, y: 0.45 });

  // Sequence timeline (~4.0s total)
  useEffect(() => {
    if (!visible) return undefined;

    const timers = [
      setTimeout(() => setPhase('bloom'), 720),
      setTimeout(() => setPhase('seal'), 1620),
      setTimeout(() => setPhase('fall'), 3050),
      setTimeout(() => setVisible(false), 4150),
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

  // Real-time two-thread woven silk + specular zari canvas renderer ("Two threads and one lamp")
  useEffect(() => {
    if (!visible) return undefined;
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return undefined;

    let rafId = 0;
    let width = 0;
    let height = 0;
    let dpr = 1;

    // Seed golden zari sparkles gently drifting across the woven cloth
    const sparks = Array.from({ length: 34 }, (_, i) => ({
      x: ((i * 73) % 100) / 100,
      y: ((i * 41) % 100) / 100,
      size: 1 + (i % 3) * 0.65,
      speedY: 0.04 + (i % 5) * 0.014,
      phase: i * 0.7,
    }));

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 1.75);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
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

      // Base deep kumkum silk warp gradient mixed with crimson weft sheen
      const baseGrad = ctx.createLinearGradient(0, 0, width, height);
      baseGrad.addColorStop(0, '#3D0817');
      baseGrad.addColorStop(0.32, '#641B32');
      baseGrad.addColorStop(0.65, '#7D1B38');
      baseGrad.addColorStop(1, '#3B0715');
      ctx.fillStyle = baseGrad;
      ctx.fillRect(0, 0, width, height);

      // Draped silk folds ("each point mixes warp + weft; crests catch a stripe of lamp light")
      const foldCount = width < 640 ? 4 : 7;
      for (let i = 0; i < foldCount; i++) {
        const u = i / foldCount;
        const sway = Math.sin(t * 1.15 + i * 1.2 + (px - 0.5) * 2.2) * (width * 0.025);
        const cx = width * (u + 0.08) + sway;
        const bandWidth = width / foldCount;

        const foldGrad = ctx.createLinearGradient(cx - bandWidth * 0.65, 0, cx + bandWidth * 0.65, height * 0.25);
        foldGrad.addColorStop(0, 'rgba(32, 4, 13, 0.42)');
        foldGrad.addColorStop(0.42, 'rgba(138, 28, 61, 0.18)');
        foldGrad.addColorStop(0.54, 'rgba(243, 214, 117, 0.13)'); // silk specular stripe
        foldGrad.addColorStop(0.66, 'rgba(165, 36, 72, 0.14)');
        foldGrad.addColorStop(1, 'rgba(28, 4, 11, 0.45)');
        ctx.fillStyle = foldGrad;
        ctx.fillRect(cx - bandWidth, 0, bandWidth * 2, height);
      }

      // Fine warp & weft weave texture lines
      ctx.lineWidth = 1;
      const step = width < 640 ? 10 : 8;
      ctx.strokeStyle = 'rgba(212, 175, 55, 0.045)';
      ctx.beginPath();
      for (let y = 0; y < height; y += step) {
        const wave = Math.sin(y * 0.015 + t * 1.4) * 3;
        ctx.moveTo(0, y + wave);
        ctx.lineTo(width, y - wave);
      }
      ctx.stroke();

      // Traveling diagonal silk lamp highlight stripe
      const stripeProgress = ((t * 0.34 + px * 0.35) % 1.8) - 0.4;
      const sx = stripeProgress * width;
      const lampGrad = ctx.createLinearGradient(sx - 220, 0, sx + 220, height * 0.7);
      lampGrad.addColorStop(0, 'rgba(255, 240, 190, 0)');
      lampGrad.addColorStop(0.46, 'rgba(243, 226, 184, 0.06)');
      lampGrad.addColorStop(0.5, 'rgba(255, 243, 200, 0.15)');
      lampGrad.addColorStop(0.54, 'rgba(212, 175, 55, 0.06)');
      lampGrad.addColorStop(1, 'rgba(255, 240, 190, 0)');
      ctx.fillStyle = lampGrad;
      ctx.fillRect(0, 0, width, height);

      // Woven top & bottom Gold Zari Temple Borders (Paithani / Kanjivaram inspired hem)
      const borderH = width < 640 ? 30 : 42;
      const drawZariBorder = (yPos, isBottom) => {
        const bg = ctx.createLinearGradient(0, yPos, 0, yPos + borderH);
        bg.addColorStop(0, isBottom ? '#9A7428' : '#F3E2B8');
        bg.addColorStop(0.5, '#D4AF37');
        bg.addColorStop(1, isBottom ? '#F3E2B8' : '#9A7428');
        ctx.fillStyle = bg;
        ctx.fillRect(0, yPos, width, borderH);

        // Woven inner maroon stripe on zari border
        ctx.fillStyle = '#4E0D20';
        ctx.fillRect(0, yPos + 5, width, 2);
        ctx.fillRect(0, yPos + borderH - 7, width, 2);

        // Temple gumbaz triangles stitched along the border
        const toothW = width < 640 ? 18 : 24;
        ctx.fillStyle = '#641B32';
        ctx.beginPath();
        for (let x = 0; x <= width + toothW; x += toothW) {
          const baseY = isBottom ? yPos : yPos + borderH;
          const tipY = isBottom ? yPos - 9 : yPos + borderH + 9;
          ctx.moveTo(x, baseY);
          ctx.lineTo(x + toothW * 0.5, tipY);
          ctx.lineTo(x + toothW, baseY);
        }
        ctx.fill();
      };

      drawZariBorder(0, false);
      drawZariBorder(height - borderH, true);

      // Woven house border lettering along the lower zari pallu
      ctx.save();
      ctx.font = `600 ${width < 640 ? 9 : 11}px Cinzel, Georgia, serif`;
      ctx.fillStyle = 'rgba(72, 12, 30, 0.85)';
      ctx.textAlign = 'center';
      ctx.fillText(
        '✦  SWARADA SAREE CENTER  •  KOLHAPUR  •  HAPPY NEW YEAR 2027  ✦',
        width * 0.5,
        height - borderH * 0.42
      );
      ctx.restore();

      // Golden zari thread glints & gentle New Year sparks
      for (const s of sparks) {
        const sy = ((s.y + t * s.speedY) % 1) * height;
        const sxPos = s.x * width + Math.sin(t * 1.3 + s.phase + py * 2) * 14;
        const twinkle = 0.25 + 0.75 * Math.max(0, Math.sin(t * 3.1 + s.phase));

        ctx.save();
        ctx.globalAlpha = twinkle * 0.85;
        ctx.fillStyle = '#F7E39C';
        ctx.beginPath();
        ctx.arc(sxPos, sy, s.size, 0, Math.PI * 2);
        ctx.fill();

        if (s.size > 1.5 && twinkle > 0.7) {
          ctx.strokeStyle = 'rgba(255, 245, 200, 0.6)';
          ctx.lineWidth = 0.7;
          ctx.beginPath();
          ctx.moveTo(sxPos - 4, sy);
          ctx.lineTo(sxPos + 4, sy);
          ctx.moveTo(sxPos, sy - 4);
          ctx.lineTo(sxPos, sy + 4);
          ctx.stroke();
        }
        ctx.restore();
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

      {/* Falling crimson & gold silk canvas ("The silk that hides the change") */}
      <div
        className={`absolute inset-0 transition-all duration-700 ease-[cubic-bezier(0.22,1.15,0.36,1)] ${
          isSilkOpen ? 'translate-y-0 opacity-100' : '-translate-y-full opacity-95'
        }`}
      >
        <canvas ref={canvasRef} className="block w-full h-full" />
      </div>

      {/* Skip button (never holds a visitor) */}
      {!isFalling && (
        <button
          type="button"
          onClick={() => setVisible(false)}
          className="fixed top-5 right-5 sm:top-7 sm:right-7 z-30 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border border-[#D4AF37]/60 bg-[#2E0612]/70 backdrop-blur-md text-[#F3E2B8] hover:bg-[#480C1E] text-xs font-semibold tracking-wider uppercase transition-all cursor-pointer shadow-lg"
        >
          <span>Skip</span>
          <X className="w-3.5 h-3.5" />
        </button>
      )}

      {/* Center Stitched Stage */}
      <div className="relative z-20 h-full w-full flex flex-col items-center justify-center px-6 text-center select-none">
        {/* Expanding shockwave ring when the 2027 seal stamps */}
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
              stroke={isSilkOpen ? '#F3E2B8' : '#7A1A31'}
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeDasharray="240"
              className="animate-[ny-stitch-draw_0.85s_ease-out_forwards] transition-colors duration-500"
            />
            {/* Lotus Petal Crest */}
            <path
              d="M 90 8 C 98 20, 102 28, 90 38 C 78 28, 82 20, 90 8 Z M 90 38 C 102 32, 114 28, 116 18 C 106 20, 96 26, 90 38 Z M 90 38 C 78 32, 66 28, 64 18 C 74 20, 84 26, 90 38 Z"
              fill={isSilkOpen ? 'rgba(243, 226, 184, 0.22)' : 'rgba(122, 26, 55, 0.08)'}
              stroke={isSilkOpen ? '#D4AF37' : '#641B32'}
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
              ? 'text-[#F3E2B8] opacity-100 translate-y-0'
              : 'text-[#641B32] opacity-80 translate-y-2'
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
                  ? 'text-[#FAF7F2] drop-shadow-[0_4px_18px_rgba(0,0,0,0.45)]'
                  : 'text-[#641B32]'
              }`}
            >
              {ch}
            </span>
          ))}
        </h1>

        {/* "ESTD" / "HAPPY NEW YEAR" + Rolling Mechanical Numeral Reel (2026 -> 2027) */}
        <div
          className={`mt-4 sm:mt-5 flex flex-col items-center gap-3 transition-all duration-500 ${
            isSilkOpen ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-3'
          }`}
        >
          <div className="inline-flex items-center gap-2 text-[#F3E2B8] font-royal text-xs sm:text-sm tracking-[0.34em] uppercase">
            <Sparkles className="w-3.5 h-3.5 text-[#D4AF37]" />
            <span>Happy New Year</span>
            <Sparkles className="w-3.5 h-3.5 text-[#D4AF37]" />
          </div>

          {/* 4-Digit Odometer Reel rolling to 2027 */}
          <div
            className="inline-flex items-center gap-1.5 sm:gap-2 px-4 sm:px-5 py-2 rounded-xl border border-[#D4AF37]/55 bg-[#2A0610]/70 shadow-[0_10px_30px_rgba(0,0,0,0.45)]"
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
                className="relative h-10 sm:h-12 w-7 sm:w-9 overflow-hidden rounded bg-[#480C1E]/80 border border-[#D4AF37]/30"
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

        {/* Stamped Lotus Seal */}
        <div
          className={`mt-5 sm:mt-6 transition-all ${
            isSealed
              ? 'animate-[ny-seal-stamp_0.48s_cubic-bezier(0.22,1.25,0.36,1)_forwards]'
              : 'opacity-0 scale-150 pointer-events-none'
          }`}
        >
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full border border-[#F3E2B8]/70 bg-gradient-to-r from-[#C5A05A] via-[#F3E2B8] to-[#D4AF37] text-[#3D0817] shadow-xl">
            <span className="text-[10px] sm:text-xs font-royal font-bold tracking-[0.22em] uppercase">
              ✦ Pure Silk • Woven Tradition ✦
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};

export default NewYearSilkAnimation;
