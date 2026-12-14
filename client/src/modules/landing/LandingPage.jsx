import React, { useState, useEffect, useRef } from 'react';
import {
  ArrowRight,
  Layers,
  ShieldCheck,
  Gauge,
  Bug,
  Check,
  CheckCircle2,
  Network,
  TrendingUp,
  Activity,
  Cpu,
} from 'lucide-react';
import { BrandLogo } from '../../shared/components/BrandLogo';

const HERO_VIEWS = [
  {
    id: 'checks',
    label: 'PR Checks',
    src: '/screenshots/overview-checks.png',
    alt: 'Test360 AI pull request checks dashboard showing failed API check and stack details',
    caption: 'Unit, API, browser, and load verification surfaced in one calm view.',
  },
  {
    id: 'codemap',
    label: 'Code Map',
    src: '/screenshots/code-map.png',
    alt: 'Test360 AI code map showing routes, controllers, services, and database models',
    caption: 'Trace every route, controller, service, and schema touched by a change.',
  },
  {
    id: 'tests',
    label: 'Generated Tests',
    src: '/screenshots/generated-tests.png',
    alt: 'Test360 AI generated test cases paired with ready-to-run Supertest code',
    caption: 'Boundary edge cases paired directly with runnable Jest and Supertest suites.',
  },
  {
    id: 'history',
    label: 'PR History',
    src: '/screenshots/pr-history.png',
    alt: 'Test360 AI pull request quality and API speed trend chart',
    caption: 'Track mutation kill score and response latency across every pull request.',
  },
];

const WORKFLOW_STEPS = [
  {
    step: '01',
    title: 'Connect your repository',
    desc: 'Paste a GitHub URL once. Test360 reads your backend tree in memory and discovers your Express architecture automatically.',
    image: '/screenshots/repositories.png',
    alt: 'Test360 AI connected repositories view',
    caption: 'Attach repositories, verify HMAC webhooks under 100ms, or scan on demand.',
  },
  {
    step: '02',
    title: 'Map the blast radius',
    desc: 'When a pull request opens, Babel AST visitors trace modified files across routes, middleware, controllers, and Mongoose models.',
    image: '/screenshots/code-map.png',
    alt: 'Test360 AI interactive code dependency map',
    caption: 'See every downstream endpoint and database model impacted by a diff.',
  },
  {
    step: '03',
    title: 'Ship with verified confidence',
    desc: 'Inspect synthesized edge cases, exact failing lines, mutation kill scores, and p90 API latency before merging to main.',
    image: '/screenshots/overview-checks.png',
    alt: 'Test360 AI pull request scorecard highlighting an API validation bug',
    caption: 'Catch broken inputs, missing auth guards, and regressions before production.',
  },
];

const SPARKLINE_BASE = [34, 42, 38, 46, 39, 35, 41, 37, 44, 38, 36, 40];

/**
 * Smoothly animates a number from 0 to target on mount / visibility
 */
const useCountUp = (target, duration = 1200, delay = 1100, decimals = 0) => {
  const [value, setValue] = useState(0);

  useEffect(() => {
    let rafId;
    const timeoutId = setTimeout(() => {
      const start = performance.now();
      const tick = (now) => {
        const progress = Math.min(1, (now - start) / duration);
        const eased = 1 - Math.pow(1 - progress, 3);
        const current = target * eased;
        setValue(decimals > 0 ? Number(current.toFixed(decimals)) : Math.round(current));
        if (progress < 1) rafId = requestAnimationFrame(tick);
      };
      rafId = requestAnimationFrame(tick);
    }, delay);

    return () => {
      clearTimeout(timeoutId);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [target, duration, delay, decimals]);

  return value;
};

/**
 * Scroll-triggered staggered reveal wrapper (loads sections progressively as you scroll)
 */
const Reveal = ({ children, delay = 0, className = '' }) => {
  const ref = useRef(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { threshold: 0.14, rootMargin: '0px 0px -40px 0px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      style={{ transitionDelay: `${delay}ms` }}
      className={`transition-all duration-700 ease-out ${
        visible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-6'
      } ${className}`}
    >
      {children}
    </div>
  );
};

export const LandingPage = ({ onNavigateAuth }) => {
  const [activeHeroView, setActiveHeroView] = useState(HERO_VIEWS[0].id);
  const [activeStep, setActiveStep] = useState(0);
  const [scrolled, setScrolled] = useState(false);

  // Live animated telemetry state
  const killScore = useCountUp(94.2, 1300, 1250, 1);
  const routesCount = useCountUp(63, 1100, 1250, 0);
  const [liveAckMs, setLiveAckMs] = useState(39);
  const [liveP90Ms, setLiveP90Ms] = useState(38);
  const [sparkBars, setSparkBars] = useState(SPARKLINE_BASE);

  // 3D Cursor-tracking parallax state (smoothed via rAF)
  const stageRef = useRef(null);
  const targetTilt = useRef({ rx: 0, ry: 0, tx: 0, ty: 0, gx: 50, gy: 50 });
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, tx: 0, ty: 0, gx: 50, gy: 50 });

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 18);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Gentle live telemetry heartbeat so data feels genuinely alive
  useEffect(() => {
    const interval = setInterval(() => {
      setLiveAckMs((prev) => {
        const delta = Math.floor(Math.random() * 5) - 2;
        return Math.max(34, Math.min(47, prev + delta));
      });
      setLiveP90Ms((prev) => {
        const delta = Math.floor(Math.random() * 5) - 2;
        return Math.max(32, Math.min(45, prev + delta));
      });
      setSparkBars((prev) => {
        const nextVal = Math.max(26, Math.min(54, prev[prev.length - 1] + (Math.floor(Math.random() * 11) - 5)));
        return [...prev.slice(1), nextVal];
      });
    }, 2400);
    return () => clearInterval(interval);
  }, []);

  // Smooth rAF interpolation for 3D hero parallax
  useEffect(() => {
    let rafId;
    const animate = () => {
      setTilt((prev) => {
        const t = targetTilt.current;
        const lerp = 0.085;
        const rx = prev.rx + (t.rx - prev.rx) * lerp;
        const ry = prev.ry + (t.ry - prev.ry) * lerp;
        const tx = prev.tx + (t.tx - prev.tx) * lerp;
        const ty = prev.ty + (t.ty - prev.ty) * lerp;
        const gx = prev.gx + (t.gx - prev.gx) * lerp;
        const gy = prev.gy + (t.gy - prev.gy) * lerp;
        return { rx, ry, tx, ty, gx, gy };
      });
      rafId = requestAnimationFrame(animate);
    };
    rafId = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const handleStageMouseMove = (e) => {
    const el = stageRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width; // 0..1
    const ny = (e.clientY - rect.top) / rect.height; // 0..1
    const dx = nx - 0.5; // -0.5..0.5
    const dy = ny - 0.5;
    targetTilt.current = {
      rx: -dy * 10,
      ry: dx * 12,
      tx: dx * 22,
      ty: dy * 18,
      gx: nx * 100,
      gy: ny * 100,
    };
  };

  const handleStageMouseLeave = () => {
    targetTilt.current = { rx: 0, ry: 0, tx: 0, ty: 0, gx: 50, gy: 50 };
  };

  const currentHero = HERO_VIEWS.find((v) => v.id === activeHeroView) || HERO_VIEWS[0];
  const currentStep = WORKFLOW_STEPS[activeStep] || WORKFLOW_STEPS[0];

  const scrollToSection = (id) => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen landing-atmosphere text-zinc-100 font-sans antialiased relative overflow-x-clip">
      {/* Subtle tactile film grain overlay */}
      <div aria-hidden="true" className="fixed inset-0 pointer-events-none z-50 landing-grain" />

      {/* Top Navigation — borderless, frosted glass on scroll */}
      <header
        className={`sticky top-0 z-40 transition-all duration-300 ${
          scrolled
            ? 'bg-zinc-950/75 backdrop-blur-xl shadow-[0_1px_0_rgba(255,255,255,0.04)]'
            : 'bg-transparent'
        }`}
      >
        <div className="max-w-7xl mx-auto px-6 sm:px-10 h-20 flex items-center justify-between">
          <BrandLogo size="md" />

          <nav className="hidden md:flex items-center space-x-10 text-sm text-zinc-400">
            <button
              type="button"
              onClick={() => scrollToSection('how-it-works')}
              className="hover:text-zinc-50 transition-colors"
            >
              How it works
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('features')}
              className="hover:text-zinc-50 transition-colors"
            >
              Product tour
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('security')}
              className="hover:text-zinc-50 transition-colors"
            >
              Security
            </button>
          </nav>

          <div className="flex items-center space-x-3">
            <button
              type="button"
              onClick={() => onNavigateAuth('login')}
              className="px-4 py-2 text-sm font-medium text-zinc-300 hover:text-white transition-colors"
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => onNavigateAuth('register')}
              className="px-5 py-2.5 text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-500 rounded-xl shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] transition-all"
            >
              Get started
            </button>
          </div>
        </div>
      </header>

      <main className="relative z-10">
        {/* ================================================================
            HERO SECTION: Command Hierarchy, Stagger + Headline Stall, 3D Parallax
           ================================================================ */}
        <section
          ref={stageRef}
          onMouseMove={handleStageMouseMove}
          onMouseLeave={handleStageMouseLeave}
          className="pt-16 pb-28 sm:pt-24 sm:pb-36 px-6 sm:px-10 max-w-7xl mx-auto"
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-14 lg:gap-12 items-center">
            {/* Left Editorial Copy Column */}
            <div className="lg:col-span-5 space-y-8">
              <div className="anim-eyebrow inline-flex items-center space-x-2.5 px-3.5 py-1.5 rounded-full bg-white/[0.04] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] text-xs font-medium text-zinc-300">
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400" />
                </span>
                <span>Autonomous QA for Node.js &amp; Express</span>
              </div>

              <h1 className="anim-headline text-5xl sm:text-6xl lg:text-[4.15rem] font-extrabold tracking-[-0.035em] text-zinc-50 leading-[1.06]">
                Catch bugs in{' '}
                <span className="bg-gradient-to-r from-indigo-300 via-indigo-400 to-emerald-300 bg-clip-text text-transparent">
                  every pull request
                </span>{' '}
                before you merge.
              </h1>

              <p className="anim-subcopy text-base sm:text-lg text-zinc-400 leading-[1.78] max-w-lg">
                Connect a GitHub repository to map affected routes, synthesize boundary-case tests
                with local AI, and verify API performance automatically on every PR.
              </p>

              {/* Enlarged Dominant CTA */}
              <div className="anim-cta flex flex-col sm:flex-row items-stretch sm:items-center gap-4 pt-2">
                <button
                  type="button"
                  onClick={() => onNavigateAuth('register')}
                  className="group px-8 py-4 rounded-xl bg-gradient-to-r from-indigo-600 via-indigo-500 to-violet-500 hover:from-indigo-500 hover:via-indigo-400 hover:to-violet-400 text-white font-semibold text-base shadow-[inset_0_1px_0_rgba(255,255,255,0.25),0_18px_40px_-10px_rgba(99,102,241,0.65)] hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.3),0_22px_48px_-10px_rgba(99,102,241,0.8)] hover:-translate-y-0.5 transition-all duration-200 inline-flex items-center justify-center space-x-2.5"
                >
                  <span>Start testing free</span>
                  <ArrowRight
                    size={18}
                    className="transition-transform duration-200 group-hover:translate-x-1"
                  />
                </button>

                <button
                  type="button"
                  onClick={() => onNavigateAuth('login')}
                  className="px-6 py-4 rounded-xl bg-white/[0.035] hover:bg-white/[0.07] text-zinc-200 font-medium text-base transition-colors inline-flex items-center justify-center"
                >
                  Sign in
                </button>
              </div>

              <div className="anim-meta pt-2 flex flex-wrap items-center gap-x-6 gap-y-2.5 text-xs text-zinc-400">
                <span className="inline-flex items-center space-x-2">
                  <Check size={14} className="text-emerald-400" />
                  <span>GitHub PR webhooks</span>
                </span>
                <span className="inline-flex items-center space-x-2">
                  <Check size={14} className="text-emerald-400" />
                  <span>Unit, API, UI &amp; load tiers</span>
                </span>
                <span className="inline-flex items-center space-x-2">
                  <Check size={14} className="text-emerald-400" />
                  <span>Local QLoRA model</span>
                </span>
              </div>
            </div>

            {/* Right 3D Parallax Interactive Product Stage */}
            <div
              className="anim-hero-stage lg:col-span-7 relative py-6"
              style={{ perspective: '1400px' }}
            >
              <div
                className="relative will-change-transform"
                style={{
                  transformStyle: 'preserve-3d',
                  transform: `rotateX(${tilt.rx.toFixed(2)}deg) rotateY(${tilt.ry.toFixed(2)}deg)`,
                }}
              >
                {/* Main Product Frame — tonal surface, soft deep shadow, no boxed hairline */}
                <div className="relative rounded-2xl bg-zinc-900/80 shadow-[inset_0_1px_0_rgba(255,255,255,0.09),0_36px_90px_-24px_rgba(0,0,0,0.9)] overflow-hidden">
                  {/* Dynamic cursor-tracking specular sheen */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 z-20 transition-opacity duration-300"
                    style={{
                      background: `radial-gradient(460px circle at ${tilt.gx}% ${tilt.gy}%, rgba(255,255,255,0.07), transparent 60%)`,
                    }}
                  />

                  {/* Browser Chrome & View Switcher */}
                  <div className="px-5 py-3.5 bg-zinc-950/75 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center space-x-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-zinc-700/90" />
                      <span className="w-2.5 h-2.5 rounded-full bg-zinc-700/90" />
                      <span className="w-2.5 h-2.5 rounded-full bg-zinc-700/90" />
                    </div>

                    <div className="flex items-center bg-white/[0.04] rounded-xl p-1 text-xs">
                      {HERO_VIEWS.map((view) => (
                        <button
                          key={view.id}
                          type="button"
                          onClick={() => setActiveHeroView(view.id)}
                          className={`px-3 py-1.5 rounded-lg font-medium transition-all ${
                            activeHeroView === view.id
                              ? 'bg-indigo-600 text-white shadow-sm'
                              : 'text-zinc-400 hover:text-zinc-100'
                          }`}
                        >
                          {view.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Software Screenshot */}
                  <div className="bg-zinc-950">
                    <img
                      src={currentHero.src}
                      alt={currentHero.alt}
                      className="w-full h-auto block"
                    />
                  </div>

                  {/* Caption Bar */}
                  <div className="px-5 py-3.5 bg-zinc-950/60 flex items-center justify-between text-xs text-zinc-400">
                    <span>{currentHero.caption}</span>
                    <span className="hidden sm:inline-flex items-center space-x-1.5 font-mono text-[11px] text-emerald-400 shrink-0 ml-4">
                      <Activity size={12} />
                      <span>ACK {liveAckMs}ms</span>
                    </span>
                  </div>
                </div>

                {/* Floating 3D Layer 1 (Top-Left): Live AST Blast Radius Chip */}
                <div
                  className="hidden sm:flex items-center space-x-3 absolute -top-5 -left-6 px-4 py-2.5 rounded-xl bg-zinc-900/95 backdrop-blur-md shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_20px_40px_-10px_rgba(0,0,0,0.85)] anim-float-slow pointer-events-none"
                  style={{
                    transform: `translateZ(48px) translate3d(${(tilt.tx * 0.65).toFixed(1)}px, ${(tilt.ty * 0.65).toFixed(1)}px, 0)`,
                  }}
                >
                  <div className="w-8 h-8 rounded-lg bg-emerald-500/15 flex items-center justify-center text-emerald-400">
                    <Network size={15} />
                  </div>
                  <div>
                    <div className="text-[11px] text-zinc-400 leading-none">AST Blast Radius</div>
                    <div className="text-xs font-mono font-semibold text-zinc-100 mt-1">
                      {routesCount} routes mapped
                    </div>
                  </div>
                </div>

                {/* Floating 3D Layer 2 (Bottom-Right): Live Latency Sparkline Card */}
                <div
                  className="hidden sm:block absolute -bottom-6 -right-5 px-4 py-3 rounded-xl bg-zinc-900/95 backdrop-blur-md shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_24px_48px_-12px_rgba(0,0,0,0.9)] anim-float-delayed pointer-events-none"
                  style={{
                    transform: `translateZ(68px) translate3d(${(tilt.tx * 0.95).toFixed(1)}px, ${(tilt.ty * 0.95).toFixed(1)}px, 0)`,
                  }}
                >
                  <div className="flex items-center justify-between space-x-6 mb-2">
                    <span className="text-[11px] text-zinc-400 flex items-center space-x-1.5">
                      <Cpu size={12} className="text-indigo-400" />
                      <span>p90 API Latency</span>
                    </span>
                    <span className="text-xs font-mono font-semibold text-emerald-400">
                      {liveP90Ms}ms
                    </span>
                  </div>
                  <div className="flex items-end space-x-1 h-7">
                    {sparkBars.map((val, idx) => (
                      <span
                        key={idx}
                        className="w-2 rounded-sm bg-gradient-to-t from-indigo-600/70 to-emerald-400/90 transition-all duration-700"
                        style={{ height: `${Math.round((val / 56) * 100)}%` }}
                      />
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Live Animated Telemetry Strip — clean tonal row, zero borders */}
          <div className="anim-meta mt-20 sm:mt-24 grid grid-cols-2 lg:grid-cols-4 gap-6 sm:gap-8">
            <div className="p-6 rounded-2xl bg-white/[0.025] shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]">
              <div className="text-xs text-zinc-400">Webhook Ingestion SLA</div>
              <div className="mt-2 flex items-baseline space-x-2">
                <span className="text-3xl font-bold font-mono tracking-tight text-zinc-50">
                  {liveAckMs}ms
                </span>
                <span className="text-xs text-emerald-400 font-medium">&lt; 100ms</span>
              </div>
            </div>

            <div className="p-6 rounded-2xl bg-white/[0.025] shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]">
              <div className="text-xs text-zinc-400">Mutation Kill Score</div>
              <div className="mt-2 flex items-baseline space-x-2">
                <span className="text-3xl font-bold font-mono tracking-tight text-zinc-50">
                  {killScore}%
                </span>
                <span className="text-xs text-indigo-300 font-medium">AST faults</span>
              </div>
            </div>

            <div className="p-6 rounded-2xl bg-white/[0.025] shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]">
              <div className="text-xs text-zinc-400">Routes Discovered</div>
              <div className="mt-2 flex items-baseline space-x-2">
                <span className="text-3xl font-bold font-mono tracking-tight text-zinc-50">
                  {routesCount}
                </span>
                <span className="text-xs text-zinc-400">zero config</span>
              </div>
            </div>

            <div className="p-6 rounded-2xl bg-white/[0.025] shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]">
              <div className="text-xs text-zinc-400">Execution Tiers</div>
              <div className="mt-2 flex items-baseline space-x-2">
                <span className="text-3xl font-bold font-mono tracking-tight text-zinc-50">
                  4
                </span>
                <span className="text-xs text-zinc-400">Unit · API · UI · Load</span>
              </div>
            </div>
          </div>
        </section>

        {/* ================================================================
            HOW IT WORKS: Open Spacing, Staggered Scroll Reveal, Borderless
           ================================================================ */}
        <section
          id="how-it-works"
          className="landing-section-wash py-28 sm:py-36 px-6 sm:px-10 max-w-7xl mx-auto"
        >
          <Reveal className="max-w-2xl mb-16 space-y-4">
            <span className="text-xs font-semibold uppercase tracking-[0.18em] text-indigo-400">
              How it works
            </span>
            <h2 className="text-3xl sm:text-4xl lg:text-[2.75rem] font-bold tracking-[-0.025em] text-zinc-50 leading-[1.14]">
              From repository setup to pull request confidence in three steps
            </h2>
          </Reveal>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
            {/* Step List — tonal surfaces instead of boxed hairlines */}
            <div className="lg:col-span-5 space-y-4">
              {WORKFLOW_STEPS.map((item, idx) => {
                const isSelected = activeStep === idx;
                return (
                  <Reveal key={item.step} delay={idx * 100}>
                    <button
                      type="button"
                      onClick={() => setActiveStep(idx)}
                      className={`w-full text-left p-6 sm:p-7 rounded-2xl transition-all duration-300 ${
                        isSelected
                          ? 'bg-gradient-to-br from-indigo-500/[0.14] to-white/[0.03] shadow-[inset_0_1px_0_rgba(129,140,248,0.35),0_16px_40px_-16px_rgba(0,0,0,0.7)]'
                          : 'bg-white/[0.02] hover:bg-white/[0.045]'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-2.5">
                        <span
                          className={`text-xs font-mono font-semibold tracking-wider ${
                            isSelected ? 'text-indigo-300' : 'text-zinc-500'
                          }`}
                        >
                          STEP {item.step}
                        </span>
                        {isSelected && (
                          <span className="inline-flex items-center space-x-1.5 text-[11px] text-emerald-400 font-medium">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                            <span>Active preview</span>
                          </span>
                        )}
                      </div>
                      <h3 className="text-lg font-semibold text-zinc-50">{item.title}</h3>
                      <p className="text-sm sm:text-[15px] text-zinc-400 leading-[1.75] mt-2">
                        {item.desc}
                      </p>
                    </button>
                  </Reveal>
                );
              })}
            </div>

            {/* Matching Screenshot Frame */}
            <Reveal delay={180} className="lg:col-span-7">
              <div className="rounded-2xl bg-zinc-900/70 shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_32px_80px_-24px_rgba(0,0,0,0.85)] overflow-hidden">
                <div className="bg-zinc-950">
                  <img
                    src={currentStep.image}
                    alt={currentStep.alt}
                    className="w-full h-auto block transition-opacity duration-300"
                  />
                </div>
                <div className="px-6 py-4 bg-zinc-950/60 flex items-center justify-between text-xs text-zinc-400">
                  <span>{currentStep.caption}</span>
                  <span className="font-mono text-zinc-500 shrink-0 ml-4">
                    {currentStep.step} / 03
                  </span>
                </div>
              </div>
            </Reveal>
          </div>
        </section>

        {/* ================================================================
            PRODUCT TOUR: Generous Rhythm, Borderless Elevated Visuals
           ================================================================ */}
        <section
          id="features"
          className="py-24 sm:py-36 px-6 sm:px-10 max-w-7xl mx-auto space-y-32"
        >
          {/* Showcase 1: Code Map */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-14 items-center">
            <Reveal className="lg:col-span-7 order-2 lg:order-1">
              <div className="rounded-2xl bg-zinc-950 shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_32px_80px_-24px_rgba(0,0,0,0.9)] overflow-hidden">
                <img
                  src="/screenshots/code-map.png"
                  alt="Test360 AI code dependency map highlighting routes, controllers, and models"
                  className="w-full h-auto block"
                />
              </div>
            </Reveal>

            <Reveal delay={120} className="lg:col-span-5 order-1 lg:order-2 space-y-6">
              <div className="inline-flex items-center space-x-2 text-xs font-semibold uppercase tracking-[0.14em] text-emerald-400">
                <Network size={15} />
                <span>Code impact mapping</span>
              </div>
              <h3 className="text-3xl sm:text-4xl font-bold tracking-[-0.025em] text-zinc-50 leading-[1.15]">
                Know every route and model touched by a change
              </h3>
              <p className="text-base text-zinc-400 leading-[1.8]">
                Test360 parses your Express codebase with Babel AST to map how routes, middleware,
                controllers, and Mongoose models connect — so a change never silently breaks a
                downstream endpoint.
              </p>
              <ul className="space-y-3.5 text-sm sm:text-[15px] text-zinc-300 pt-2">
                <li className="flex items-center space-x-3">
                  <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />
                  <span>Highlights modified files and transitive blast radius</span>
                </li>
                <li className="flex items-center space-x-3">
                  <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />
                  <span>Inspect route handlers, schema fields, and env keys</span>
                </li>
              </ul>
            </Reveal>
          </div>

          {/* Showcase 2: Generated Tests */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-14 items-center">
            <Reveal className="lg:col-span-5 space-y-6">
              <div className="inline-flex items-center space-x-2 text-xs font-semibold uppercase tracking-[0.14em] text-indigo-400">
                <Layers size={15} />
                <span>Generated test suites</span>
              </div>
              <h3 className="text-3xl sm:text-4xl font-bold tracking-[-0.025em] text-zinc-50 leading-[1.15]">
                Readable test cases paired with runnable code
              </h3>
              <p className="text-base text-zinc-400 leading-[1.8]">
                Every pull request gets Zod-verified boundary checks for zero values, negative
                inputs, missing auth headers, and NoSQL injections — compiled into ready-to-run
                Jest and Supertest suites.
              </p>
              <ul className="space-y-3.5 text-sm sm:text-[15px] text-zinc-300 pt-2">
                <li className="flex items-center space-x-3">
                  <CheckCircle2 size={16} className="text-indigo-400 shrink-0" />
                  <span>Deterministic Jest, Supertest, Playwright, and load templates</span>
                </li>
                <li className="flex items-center space-x-3">
                  <CheckCircle2 size={16} className="text-indigo-400 shrink-0" />
                  <span>Clear rationale for why every check exists</span>
                </li>
              </ul>
            </Reveal>

            <Reveal delay={120} className="lg:col-span-7">
              <div className="rounded-2xl bg-zinc-950 shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_32px_80px_-24px_rgba(0,0,0,0.9)] overflow-hidden">
                <img
                  src="/screenshots/generated-tests.png"
                  alt="Test360 AI generated test suite viewer"
                  className="w-full h-auto block"
                />
              </div>
            </Reveal>
          </div>

          {/* Open 3-Card Summary Row — borderless tonal cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-7 pt-6">
            {[
              {
                icon: Bug,
                color: 'text-indigo-400',
                bg: 'bg-indigo-500/10',
                title: 'Edge-case bug detection',
                desc: 'Automatically tests zero values, negative numbers, malformed IDs, and missing fields before code merges.',
              },
              {
                icon: Gauge,
                color: 'text-emerald-400',
                bg: 'bg-emerald-500/10',
                title: 'API speed tracking',
                desc: 'Monitors endpoint response times under concurrent traffic and spots p90/p95 slowdowns early.',
              },
              {
                icon: TrendingUp,
                color: 'text-indigo-400',
                bg: 'bg-indigo-500/10',
                title: 'PR quality trends',
                desc: 'Compare pull requests side-by-side and post concise markdown scorecards directly on GitHub.',
              },
            ].map((item, idx) => {
              const Icon = item.icon;
              return (
                <Reveal key={item.title} delay={idx * 100}>
                  <div className="h-full p-8 rounded-2xl bg-white/[0.025] hover:bg-white/[0.04] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] transition-colors space-y-4">
                    <div
                      className={`w-11 h-11 rounded-xl ${item.bg} flex items-center justify-center`}
                    >
                      <Icon size={20} className={item.color} />
                    </div>
                    <h4 className="text-lg font-semibold text-zinc-50">{item.title}</h4>
                    <p className="text-sm sm:text-[15px] text-zinc-400 leading-[1.75]">
                      {item.desc}
                    </p>
                  </div>
                </Reveal>
              );
            })}
          </div>
        </section>

        {/* ================================================================
            SECURITY SECTION: Borderless Architectural Container
           ================================================================ */}
        <section id="security" className="py-20 sm:py-28 px-6 sm:px-10 max-w-7xl mx-auto">
          <Reveal>
            <div className="rounded-3xl bg-gradient-to-br from-white/[0.04] via-white/[0.02] to-transparent shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] p-10 sm:p-14 flex flex-col lg:flex-row lg:items-center justify-between gap-12">
              <div className="max-w-xl space-y-4">
                <div className="inline-flex items-center space-x-2 text-xs font-semibold uppercase tracking-[0.14em] text-emerald-400">
                  <ShieldCheck size={15} />
                  <span>Isolated execution</span>
                </div>
                <h2 className="text-2xl sm:text-3xl font-bold tracking-[-0.02em] text-zinc-50 leading-snug">
                  Every check runs inside an isolated container
                </h2>
                <p className="text-base text-zinc-400 leading-[1.78]">
                  Untrusted pull request code executes inside locked-down Docker sandboxes with
                  capped CPU and memory, read-only root filesystems, and zero external network
                  access.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-4 shrink-0 text-xs sm:text-sm">
                {[
                  { label: 'Permissions', value: 'Non-root user' },
                  { label: 'Filesystem', value: 'Read-only root' },
                  { label: 'Resources', value: 'Capped CPU & RAM' },
                  { label: 'Network', value: 'Isolated by default' },
                ].map((spec) => (
                  <div
                    key={spec.label}
                    className="p-5 rounded-2xl bg-zinc-950/75 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]"
                  >
                    <div className="text-zinc-500 text-xs">{spec.label}</div>
                    <div className="text-zinc-100 font-semibold mt-1.5">{spec.value}</div>
                  </div>
                ))}
              </div>
            </div>
          </Reveal>
        </section>

        {/* ================================================================
            BOTTOM CTA: Enlarged Dominant Action
           ================================================================ */}
        <section className="py-24 sm:py-32 px-6 sm:px-10 max-w-7xl mx-auto">
          <Reveal>
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-10">
              <div className="space-y-3 max-w-xl">
                <h2 className="text-3xl sm:text-4xl font-bold tracking-[-0.025em] text-zinc-50 leading-tight">
                  Start checking your pull requests today
                </h2>
                <p className="text-base sm:text-lg text-zinc-400 leading-relaxed">
                  Create an account and connect your GitHub repository in under a minute.
                </p>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-4 shrink-0">
                <button
                  type="button"
                  onClick={() => onNavigateAuth('register')}
                  className="group px-8 py-4 rounded-xl bg-gradient-to-r from-indigo-600 via-indigo-500 to-violet-500 hover:from-indigo-500 hover:to-violet-400 text-white font-semibold text-base shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_16px_36px_-10px_rgba(99,102,241,0.6)] hover:-translate-y-0.5 transition-all inline-flex items-center justify-center space-x-2.5"
                >
                  <span>Create free account</span>
                  <ArrowRight
                    size={17}
                    className="transition-transform duration-200 group-hover:translate-x-1"
                  />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateAuth('login')}
                  className="px-6 py-4 rounded-xl bg-white/[0.035] hover:bg-white/[0.07] text-zinc-200 font-medium text-base transition-colors"
                >
                  Sign in
                </button>
              </div>
            </div>
          </Reveal>
        </section>
      </main>

      {/* Footer — clean & borderless */}
      <footer className="py-12 px-6 sm:px-10">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-zinc-500">
          <BrandLogo size="sm" />
          <div className="flex items-center space-x-8">
            <button
              type="button"
              onClick={() => onNavigateAuth('login')}
              className="hover:text-zinc-200 transition-colors"
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => onNavigateAuth('register')}
              className="hover:text-zinc-200 transition-colors"
            >
              Register
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
