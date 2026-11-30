import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { createTimeline, spring, stagger, svg as animeSvg } from 'animejs';

const HERO_DIAGNOSTIC_EVENTS = [
  { id: 'h-1', sec: '5.4s', kind: 'hinglish', tag: 'Hinglish', label: 'matlab', fix: 'that means' },
  { id: 'h-2', sec: '9.1s', kind: 'filler', tag: 'Filler', label: 'basically', fix: 'cut filler' },
  { id: 'h-3', sec: '11.2s', kind: 'freeze', tag: 'Freeze', label: '1.5s pause', fix: 'breathe 0.5s' },
];

const HERO_WAVE_BARS = [
  { h: '28%' }, { h: '52%' }, { h: '84%' }, { h: '68%' }, { h: '92%' }, { h: '60%' },
  { h: '44%' }, { h: '80%', kind: 'crutch', evId: 'h-1' }, { h: '54%' }, { h: '36%' }, { h: '76%' },
  { h: '62%' }, { h: '88%', kind: 'crutch', evId: 'h-2' }, { h: '46%' },
  { h: '12%', kind: 'freeze', evId: 'h-3' }, { h: '10%', kind: 'freeze', evId: 'h-3' }, { h: '11%', kind: 'freeze', evId: 'h-3' }, { h: '14%', kind: 'freeze', evId: 'h-3' },
  { h: '64%' }, { h: '94%' }, { h: '78%' }, { h: '56%' }, { h: '86%' }, { h: '48%' },
  { h: '72%' }, { h: '90%' }, { h: '66%' }, { h: '42%' }, { h: '74%' }, { h: '58%' },
  { h: '40%' }, { h: '62%' }, { h: '34%' }, { h: '24%' },
];

const HERO_ANCHOR_BEATS = [
  { key: 'LEAD', text: 'Campus clinic queue app on AWS Lambda and React.' },
  { key: 'PROOF', text: 'Automated SMS turn alerts cut wait times.' },
  { key: 'IMPACT', text: 'Waiting dropped from 45 min by 60%.' },
];

const DIAGRAM_SPEC = JSON.stringify({
  layout: 'lanes',
  curve: 'curve',
  size: 'card',
  ground: 'glow dots',
  phoneLoop: true,
  motion: { cycle: 2.6, speed: 1.35, rest: 0.45 },
  alt: '16 kHz microphone audio streams via Amazon Cognito to Amazon Transcribe Streaming, then routes through AWS Lambda and API Gateway to Amazon Bedrock Nova, Amazon Polly, and Amazon DynamoDB + S3 served via Amazon CloudFront.',
  input: { label: 'Amazon Transcribe', icon: 'ui:audio-lines', meta: '16 kHz + Vocab', kindCompact: 'pill' },
  core: { label: 'AWS Lambda', icon: 'aws-lambda', kindCompact: 'core-pill' },
  lanes: [
    { label: 'Amazon Bedrock', meta: 'Nova 2 Lite', icon: 'ui:cpu', kindCompact: 'pill' },
    { label: 'Amazon Polly', meta: 'Kajal Neural', icon: 'ui:volume-2', kindCompact: 'pill' },
    { label: 'DynamoDB + S3', meta: 'Cohort & WAV', icon: 'aws-s3', kindCompact: 'pill' },
  ],
  output: { label: 'CloudFront + Cognito', icon: 'aws-cognito', kindCompact: 'pill' },
});

function AwsMark({ size = 14 }) {
  return (
    <img
      className="fm-wispr-inline"
      src="/assets/icons/aws.svg"
      alt="AWS"
      width={Math.round(size * 1.45)}
      height={size}
      style={{ objectFit: 'contain' }}
    />
  );
}

function ArrowGlyph() {
  return (
    <svg className="m-arrow" viewBox="0 0 12 12" aria-hidden="true">
      <path className="m-arrow__stem" d="M1 6h8" />
      <path className="m-arrow__head" d="M4.5 2.5 8 6l-3.5 3.5" />
    </svg>
  );
}

export function LandingPage({ onNavigateApp, onNavigateCohort }) {
  const [activeHeroEvent, setActiveHeroEvent] = useState(null);

  useEffect(() => {
    let active = true;
    let disposeWorkflowAnime = null;
    let wfObserver = null;
    let ioObserver = null;
    const cleanups = [];

    function initWorkflowAnime() {
      if (disposeWorkflowAnime) {
        disposeWorkflowAnime();
        disposeWorkflowAnime = null;
      }

      const root = document.querySelector('#workflow .dg');
      const svgEl = root?.querySelector('svg');
      const paths = root ? Array.from(root.querySelectorAll('.dg-e path.dg-line')) : [];
      const nodes = root ? Array.from(root.querySelectorAll('.dg-node')) : [];
      if (!svgEl || paths.length === 0 || nodes.length === 0) return;

      const svgBox = svgEl.getBoundingClientRect();
      if (!svgBox.width || !svgBox.height) return;
      const isVertical = root.dataset.orient === 'v' || svgBox.height > svgBox.width;
      const vbW = svgEl.viewBox?.baseVal?.width || svgBox.width;
      const vbH = svgEl.viewBox?.baseVal?.height || svgBox.height;

      const stage1Paths = [];
      const stage2Paths = [];
      const stage3Paths = [];

      paths.forEach((p) => {
        try {
          const total = p.getTotalLength();
          if (!total) return;
          const mid = p.getPointAtLength(total * 0.5);
          const norm = isVertical ? mid.y / vbH : mid.x / vbW;
          if (norm < 0.34) stage1Paths.push(p);
          else if (norm < 0.66) stage2Paths.push(p);
          else stage3Paths.push(p);
        } catch {
          // Ignore transient SVG path during resize
        }
      });

      const orbsLayer = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      orbsLayer.setAttribute('class', 'fm-flow-orbs');
      orbsLayer.setAttribute('aria-hidden', 'true');
      svgEl.appendChild(orbsLayer);

      const createOrb = () => {
        const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        g.setAttribute('class', 'fm-flow-orb');
        const halo = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        halo.setAttribute('cx', '0');
        halo.setAttribute('cy', '0');
        halo.setAttribute('r', '6.5');
        halo.setAttribute('fill', 'rgba(37, 99, 235, 0.22)');
        const core = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        core.setAttribute('cx', '0');
        core.setAttribute('cy', '0');
        core.setAttribute('r', '2.8');
        core.setAttribute('fill', '#2563eb');
        const spec = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        spec.setAttribute('cx', '-0.6');
        spec.setAttribute('cy', '-0.6');
        spec.setAttribute('r', '1');
        spec.setAttribute('fill', '#ffffff');
        g.append(halo, core, spec);
        orbsLayer.appendChild(g);
        return g;
      };

      const sortedNodes = [...nodes].sort((a, b) => {
        const ra = a.getBoundingClientRect();
        const rb = b.getBoundingClientRect();
        return isVertical ? ra.top - rb.top : ra.left - rb.left;
      });
      const inputNode = sortedNodes[0] || null;
      const coreNode =
        sortedNodes.find((n) => n.classList.contains('dg-node--core-pill') || n.textContent.includes('Lambda')) ||
        sortedNodes[1] ||
        null;
      const outputNode = sortedNodes[sortedNodes.length - 1] || null;
      const laneNodes = sortedNodes.filter((n) => n !== inputNode && n !== coreNode && n !== outputNode);

      const tl = createTimeline({
        loop: true,
        defaults: { ease: 'inOutSine' },
      });

      const nodeSpring = spring({ bounce: 0.32, duration: 520 });

      if (inputNode) {
        tl.add(inputNode, { scale: [1, 1.045, 1], duration: 480, ease: nodeSpring }, 0);
      }

      stage1Paths.forEach((p, idx) => {
        const orb = createOrb();
        const mp = animeSvg.createMotionPath(p);
        tl.add(
          orb,
          {
            ...mp,
            opacity: [0, 1, 1, 0],
            duration: 620,
            ease: 'inOutQuad',
          },
          80 + idx * 40
        );
      });

      if (coreNode) {
        tl.add(coreNode, { scale: [1, 1.06, 1], duration: 540, ease: nodeSpring }, 620);
      }

      stage2Paths.forEach((p, idx) => {
        const orb = createOrb();
        const mp = animeSvg.createMotionPath(p);
        tl.add(
          orb,
          {
            ...mp,
            opacity: [0, 1, 1, 0],
            duration: 700,
            ease: 'inOutQuad',
          },
          740 + idx * 90
        );
      });

      if (laneNodes.length > 0) {
        tl.add(
          laneNodes,
          {
            scale: [1, 1.04, 1],
            duration: 500,
            delay: stagger(85),
            ease: nodeSpring,
          },
          1320
        );
      }

      stage3Paths.forEach((p, idx) => {
        const orb = createOrb();
        const mp = animeSvg.createMotionPath(p);
        tl.add(
          orb,
          {
            ...mp,
            opacity: [0, 1, 1, 0],
            duration: 680,
            ease: 'inOutQuad',
          },
          1440 + idx * 90
        );
      });

      if (outputNode) {
        tl.add(outputNode, { scale: [1, 1.045, 1], duration: 520, ease: nodeSpring }, 2080);
      }

      tl.add({ duration: 420 }, '+=0');

      const panelEl = root.closest('.panel');
      let sectionVisible = true;
      const isDiagramPaused = () => {
        const btn = panelEl?.querySelector('.dg-pause');
        return Boolean(
          btn && (btn.classList.contains('is-paused') || btn.getAttribute('aria-pressed') === 'true')
        );
      };

      const syncPauseState = () => {
        const paused = isDiagramPaused();
        if (paused) {
          root.setAttribute('data-paused', 'true');
          tl.pause();
        } else {
          root.removeAttribute('data-paused');
          if (sectionVisible) tl.play();
        }
      };

      const handlePanelClick = (ev) => {
        if (ev.target instanceof Element && ev.target.closest('.dg-pause')) {
          requestAnimationFrame(syncPauseState);
        }
      };
      if (panelEl) {
        panelEl.addEventListener('click', handlePanelClick);
      }

      let pauseBtnObserver = null;
      if (panelEl && 'MutationObserver' in window) {
        pauseBtnObserver = new MutationObserver(() => {
          syncPauseState();
        });
        pauseBtnObserver.observe(panelEl, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ['class', 'aria-pressed'],
        });
      }

      const wfSection = document.getElementById('workflow');
      if (wfSection && 'IntersectionObserver' in window) {
        if (ioObserver) ioObserver.disconnect();
        const rect = wfSection.getBoundingClientRect();
        sectionVisible = rect.bottom > 0 && rect.top < window.innerHeight;
        ioObserver = new IntersectionObserver(
          (entries) => {
            sectionVisible = entries.some((entry) => entry.isIntersecting);
            if (sectionVisible && !isDiagramPaused()) tl.play();
            else tl.pause();
          },
          { threshold: 0.15 }
        );
        ioObserver.observe(wfSection);
      }

      syncPauseState();

      disposeWorkflowAnime = () => {
        if (panelEl) panelEl.removeEventListener('click', handlePanelClick);
        if (pauseBtnObserver) pauseBtnObserver.disconnect();
        tl.revert();
        orbsLayer.remove();
      };
    }

    async function mountKit() {
      try {
        const firstImport = !window.__fmKitMounted;
        window.__fmKitMounted = true;
        const loadKit = (url) => import(/* @vite-ignore */ new URL(url, window.location.origin).href);
        const [sysMod, motionMod, layoutMod, dgMod] = await Promise.all([
          loadKit('/assets/system.js'),
          loadKit('/assets/motion/motion.js'),
          loadKit('/assets/layout/layout.js'),
          loadKit('/assets/diagrams/diagram.js'),
        ]);
        if (!active) return;
        if (!firstImport) {
          sysMod.default?.init?.();
          motionMod.refresh?.();
          layoutMod.default?.init?.();
        }
        dgMod.default?.auto?.(document);

        initWorkflowAnime();
        const dgHost = document.querySelector('#workflow .dg');
        if (dgHost && 'MutationObserver' in window) {
          let debounceTimer = null;
          wfObserver = new MutationObserver((mutations) => {
            const touchedDiagram = mutations.some(
              (m) => m.target === dgHost || (m.target instanceof Element && m.target.classList.contains('dg-svg'))
            );
            if (!touchedDiagram) return;
            clearTimeout(debounceTimer);
            debounceTimer = setTimeout(() => {
              if (active) initWorkflowAnime();
            }, 80);
          });
          wfObserver.observe(dgHost, { childList: true });
          cleanups.push(() => clearTimeout(debounceTimer));
        }

        const preserveLazy = () => {
          document.querySelectorAll('img[data-fm-lazy]').forEach((img) => {
            if (img.getBoundingClientRect().top > window.innerHeight * 0.9 || img.closest('.nav__menu')) {
              img.loading = 'lazy';
            }
          });
        };
        const t1 = setTimeout(preserveLazy, 250);
        const t2 = setTimeout(preserveLazy, 800);
        const revealLazy = () => {
          document.querySelectorAll('img[data-fm-lazy]').forEach((img) => {
            img.loading = 'eager';
          });
        };
        window.addEventListener('click', revealLazy, { once: true, passive: true });
        cleanups.push(() => {
          clearTimeout(t1);
          clearTimeout(t2);
          window.removeEventListener('click', revealLazy);
        });
      } catch (err) {
        console.warn('Landing kit init warning:', err);
        document.documentElement.dataset.ready = '1';
      }
    }
    mountKit();
    return () => {
      active = false;
      cleanups.forEach((fn) => fn());
      if (wfObserver) wfObserver.disconnect();
      if (ioObserver) ioObserver.disconnect();
      if (disposeWorkflowAnime) disposeWorkflowAnime();
    };
  }, []);

  const handleGoApp = (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    onNavigateApp();
  };

  const handleGoCohort = (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    if (onNavigateCohort) onNavigateCohort();
    else onNavigateApp();
  };

  return createPortal(
    <>
      <header className="nav">
        <div className="wrap nav__bar">
          <a className="skip-link" href="#top">Skip to content</a>
          <a className="nav__logo" href="#top">
            <span className="mark" data-mark="ring" aria-hidden="true" />
            Fluency Mirror
          </a>

          <nav className="nav__links" aria-label="Main">
            <div className="nav__item">
              <a className="nav__link" href="#workflow">
                AWS Architecture
                <svg className="chev" viewBox="0 0 12 12" aria-hidden="true">
                  <path d="M3 4.5l3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </a>
              <div className="nav__menu">
                <div className="wrap grid">
                  <div className="menu-col span-3">
                    <p className="t-label">Serverless Pipeline</p>
                    <a href="#workflow">AWS Voice Loop<span>Transcribe Streaming → Lambda → Bedrock Nova</span></a>
                    <a href="#statement">Blind Capture<span>16 kHz PCM freezes + word timestamps</span></a>
                  </div>
                  <div className="menu-col span-3">
                    <p className="t-label">Bharat Campus Scale</p>
                    <a href="#features">9 AWS Core Services<span>Polly Kajal, Textract, DynamoDB, S3, Cognito</span></a>
                    <a href="/cohort" onClick={handleGoCohort}>Placement Cohort View<span>College batch readiness in DynamoDB</span></a>
                  </div>
                  <a className="menu-card span-3 start-10" href="/app" onClick={handleGoApp}>
                    <div className="panel">
                      <img
                        className="frame__img"
                        src="/assets/img/photo-f100898012-500.webp"
                        alt="Students practicing with laptops at university study desks"
                        width="500"
                        height="334"
                        loading="lazy"
                        data-fm-lazy="1"
                        decoding="async"
                        data-source="stand-in"
                        data-subject="campus study"
                      />
                    </div>
                    <span className="t-card">Launch Fluency Mirror</span>
                    <span className="t-small muted">Zero-key AWS voice &amp; Bedrock diagnostics</span>
                  </a>
                </div>
              </div>
            </div>
            <div className="nav__item"><a className="nav__link" href="#statement">Blind Capture</a></div>
            <div className="nav__item"><a className="nav__link" href="#features">AWS Stack</a></div>
            <div className="nav__item"><a className="nav__link" href="/cohort" onClick={handleGoCohort}>Placement Cohort</a></div>
          </nav>

          <div className="nav__actions">
            <a className="btn btn--primary" href="/app" onClick={handleGoApp}>
              Try Fluency Mirror
              <ArrowGlyph />
            </a>
          </div>

          <button className="nav__toggle" type="button" aria-expanded="false" aria-label="Menu">
            <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
              <path d="M2 5h14M2 13h14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </button>
        </div>
      </header>

      <main id="top">
        {/* SECTION 1: HERO SPLIT */}
        <section className="hero hero--split" data-enter aria-labelledby="hero-h">
          <div className="wrap">
            <div className="hero-text grid hero__grid">
              <div className="hero__text span-5">
                <p className="hero__kicker">
                  <span className="dot" aria-hidden="true" />
                  <AwsMark size={13} />
                  Campus to Cloud · Powered by AWS
                </p>
                <h1 id="hero-h">Speak clearly on the interview mic.</h1>
                <p className="hero__lead">
                  Indian engineering graduates write clean code, then stall or slip into "matlab" and "basically" live. Fluency Mirror runs 100% on AWS—pairing Amazon Transcribe Streaming, Amazon Bedrock Nova, Amazon Polly, and DynamoDB to cut pauses under 5 seconds.
                </p>
                <div className="btn-row">
                  <a className="btn btn--primary" href="/app" onClick={handleGoApp}>
                    Start 45s AWS Drill
                    <ArrowGlyph />
                  </a>
                  <a className="btn btn--secondary" href="/cohort" onClick={handleGoCohort}>
                    Placement Cohort View
                  </a>
                </div>
                <dl className="hero-facts">
                  <div><dt>Speech &amp; Vocab</dt><dd>Amazon Transcribe</dd></div>
                  <div><dt>AI &amp; Voice</dt><dd>Bedrock Nova + Polly</dd></div>
                  <div><dt>Campus Scale</dt><dd>DynamoDB + S3 + Cognito</dd></div>
                </dl>
              </div>

              <div className="hero__media span-6 start-7">
                <div className="panel" data-fx="grain-gradient" data-fx-seed="7">
                  <div className="stage">
                    <div className="at-center" style={{ '--w': '520px', width: 'calc(100% - 48px)', maxWidth: '520px' }}>
                      <div className="ui ui-panel fm-mock-panel" role="region" aria-label="Fluency Mirror AWS session diagnostics preview">
                        <div className="ui-head">
                          <span className="fm-head-wispr" aria-hidden="true">
                            <AwsMark size={12} />
                          </span>
                          <span className="ui-title">Attempt 1</span>
                          <span className="ui-chip ui-chip--accent">Transcribe + Bedrock</span>
                          <span className="ui-spacer" />
                          <span className="fm-kpi">
                            <strong>4.2s</strong>
                            <span>to point</span>
                          </span>
                        </div>

                        <div className="fm-mock-body">
                          <div className="fm-wave-box">
                            <div className="fm-wave-meta">
                              <span>0:00</span>
                              <span className="fm-wave-codec">
                                <AwsMark size={11} />
                                Amazon Transcribe · 16 kHz PCM
                              </span>
                              <span>138 WPM · 0:26</span>
                            </div>
                            <div className="fm-wave-track" aria-hidden="true">
                              <span
                                className="fm-freeze-band"
                                data-active={activeHeroEvent === 'h-3' ? 'true' : undefined}
                              />
                              <span className="fm-wave-scan" />
                              {HERO_WAVE_BARS.map((bar, idx) => (
                                <i
                                  key={idx}
                                  className={`fm-wave-bar${bar.kind ? ` fm-wave-bar--${bar.kind}` : ''}`}
                                  data-active={activeHeroEvent && bar.evId === activeHeroEvent ? 'true' : undefined}
                                  data-dim={activeHeroEvent && bar.evId !== activeHeroEvent ? 'true' : undefined}
                                  style={{ '--h': bar.h }}
                                />
                              ))}
                            </div>
                          </div>

                          <div className="fm-ev-list" onMouseLeave={() => setActiveHeroEvent(null)}>
                            {HERO_DIAGNOSTIC_EVENTS.map((ev) => (
                              <div
                                key={ev.id}
                                className="fm-ev-row"
                                data-active={activeHeroEvent === ev.id ? 'true' : undefined}
                                onMouseEnter={() => setActiveHeroEvent(ev.id)}
                              >
                                <span className="fm-ev-time">{ev.sec}</span>
                                <span className={`fm-ev-tag${ev.kind === 'freeze' ? ' fm-ev-tag--freeze' : ''}`}>
                                  {ev.tag}
                                </span>
                                <span className="fm-ev-copy">
                                  <strong>{ev.label}</strong> <span>→ {ev.fix}</span>
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>

                        <div className="fm-beats">
                          <div className="fm-beats-head">
                            <span>3 Anchor Beats · Amazon Bedrock Nova</span>
                            <span style={{ fontFamily: 'var(--font-mono)' }}>Polly Kajal</span>
                          </div>
                          {HERO_ANCHOR_BEATS.map((beat) => (
                            <div key={beat.key} className="fm-beat-row">
                              <span className="fm-beat-key">{beat.key}</span>
                              <span>{beat.text}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 2: AWS WORKFLOW & ARCHITECTURE */}
        <section className="section" id="workflow" aria-labelledby="workflow-h">
          <div className="wrap">
            <div className="section-head">
              <h2 id="workflow-h">
                How the 100% AWS voice pipeline runs.{' '}
                <span className="muted">Zero third-party APIs from mic capture to cohort analytics.</span>
              </h2>
            </div>

            <div className="grid fm-step-grid">
              <div>
                <p className="fm-step-num">01 · Textract + Custom Vocab</p>
                <p className="fm-step-copy">Parse JD and resume PDFs (Textract fallback) to sync stack terms into Amazon Transcribe Custom Vocabulary.</p>
              </div>
              <div>
                <p className="fm-step-num">02 · Cognito + Transcribe</p>
                <p className="fm-step-copy">Guest STS tokens stream 16 kHz PCM to Amazon Transcribe Streaming for exact word timestamps while text stays hidden.</p>
              </div>
              <div>
                <p className="fm-step-num">03 · Lambda + Bedrock Nova</p>
                <p className="fm-step-copy">API Gateway + AWS Lambda invoke Amazon Bedrock Nova 2 Lite for Time-to-Point, Anchor Beats, and probes.</p>
              </div>
              <div>
                <p className="fm-step-num">04 · Polly + DynamoDB + S3</p>
                <p className="fm-step-copy">Hear Indian English pacing via Amazon Polly Kajal, replay S3 WAV audio, and log Attempt 2 deltas to DynamoDB.</p>
              </div>
            </div>

            <div className="panel fill" style={{ marginTop: '28px', borderRadius: 'var(--r-lg)' }}>
              <div className="dg" data-diagram={DIAGRAM_SPEC} data-icon-base="/assets/icons" data-dg-phone="loop" />
            </div>
          </div>
        </section>

        {/* SECTION 3: BLIND CAPTURE & WHY VOICE COMES FIRST */}
        <section className="section" id="statement" data-moment="letters-assemble" aria-labelledby="statement-h">
          <div className="wrap">
            <div className="section-head" style={{ maxWidth: 'none' }}>
              <h2 id="statement-h" className="mo-la__type">Why keyboards hide the problem</h2>
            </div>

            <div className="grid grid--top fill">
              <div className="span-6" style={{ display: 'grid', gap: '20px', alignContent: 'start' }}>
                <p style={{ fontSize: '20px', lineHeight: '30px', color: 'var(--ink)' }}>
                  Typing lets you pause and hit backspace. Live interviews do not. Fluency Mirror combines Amazon Transcribe word timings with 16 kHz mic silence tracking without penalizing Indian accents.
                </p>

                <div className="fm-guard-list">
                  <div className="fm-guard-row">
                    <div className="fm-guard-title">
                      <span className="fm-guard-num">01 ·</span>
                      <span>No live text while talking</span>
                    </div>
                    <p className="fm-guard-desc">Transcript stays masked for 45s so you build real spoken recall under pressure.</p>
                  </div>
                  <div className="fm-guard-row">
                    <div className="fm-guard-title">
                      <span className="fm-guard-num">02 ·</span>
                      <img
                        src="/assets/icons/aws.svg"
                        alt="AWS"
                        width="32"
                        height="20"
                        loading="lazy"
                        data-fm-lazy="1"
                        decoding="async"
                      />
                      <span className="fm-card-pill fm-card-pill--accent">Transcribe + AudioWorklet</span>
                    </div>
                    <p className="fm-guard-desc">Amazon Transcribe logs exact word timestamps while browser RMS tracks &gt;1.2s freezes.</p>
                  </div>
                  <div className="fm-guard-row">
                    <div className="fm-guard-title">
                      <span className="fm-guard-num">03 ·</span>
                      <span>Bedrock Nova beats + Polly pacing</span>
                    </div>
                    <p className="fm-guard-desc">Shows 3 Anchor Beats from your own words and speaks them back in Indian English via Amazon Polly Kajal.</p>
                  </div>
                </div>
              </div>

              <div className="panel span-6 start-7" data-fx="grain-gradient" data-fx-seed="11" style={{ borderRadius: 'var(--r-lg)' }}>
                <div className="stage">
                  <div className="at-center" style={{ '--w': '480px', width: 'calc(100% - 48px)', maxWidth: '480px' }}>
                    <div className="ui ui-panel fm-blind-panel" role="region" aria-label="Blind Capture live masking state">
                      <div className="ui-head">
                        <span className="fm-head-wispr" aria-hidden="true">
                          <AwsMark size={12} />
                        </span>
                        <span className="ui-title">Blind Capture</span>
                        <span className="ui-chip ui-chip--accent ui-chip--live">Streaming</span>
                        <span className="ui-spacer" />
                        <span className="fm-kpi">
                          <strong>00:24</strong>
                          <span>/ 00:45</span>
                        </span>
                      </div>

                      <div className="fm-blind-body">
                        <div className="fm-blind-mask">
                          <div className="fm-eq" aria-hidden="true">
                            <i /><i /><i /><i /><i />
                          </div>
                          <strong>Transcript masked during capture</strong>
                          <span>Amazon Transcribe Streaming captures words and timings silently until you click Stop &amp; Analyze.</span>
                        </div>

                        <div className="fm-blind-metrics">
                          <div className="fm-blind-stat">
                            <span>Transcribe</span>
                            <strong>47 words</strong>
                          </div>
                          <div className="fm-blind-stat">
                            <span>Freezes &gt;1.2s</span>
                            <strong>1 detected</strong>
                          </div>
                          <div className="fm-blind-stat">
                            <span>Hostel Whisper</span>
                            <strong>3.2x gain</strong>
                          </div>
                        </div>
                      </div>

                      <div className="fm-blind-nudge">
                        <span><strong>15s Nudge:</strong> Lead with the outcome first</span>
                        <span style={{ fontFamily: 'var(--font-mono)', fontSize: '12px' }}>Cognito STS</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 4: AWS CORE SERVICES */}
        <section
          className="section ground-surface"
          id="features"
          data-moment="line-carries-colour"
          data-moment-opts='{"from":"base"}'
          aria-labelledby="features-h"
        >
          <div className="wrap">
            <div className="section-head">
              <h2 id="features-h">
                Engineered end-to-end on AWS Free Tier.{' '}
                <span className="muted">Built for shared Indian hostels, placement drives, and client standups.</span>
              </h2>
            </div>

            <div className="grid fill">
              <article className="card card--row fm-card--featured m-nolift span-6">
                <div>
                  <div className="fm-card-head">
                    <span className="fm-card-badge" aria-hidden="true">
                      <img className="ic ic-20" src="/assets/icons/ui-audio-lines.svg" alt="" width="20" height="20" loading="lazy" data-fm-lazy="1" />
                    </span>
                    <h3>Amazon Transcribe Streaming + Custom Vocabulary</h3>
                  </div>
                  <p>Streams 16 kHz PCM via Cognito STS with resume tech terms preloaded and exact word-level timestamps (<code className="fm-inline-code">en-IN</code> + HI/TA/TE/BN/MR).</p>
                </div>
                <div className="fm-card-meta">
                  <span className="fm-card-pill fm-card-pill--accent">Transcribe Streaming</span>
                  <span className="fm-card-pill">Custom Vocabulary</span>
                </div>
              </article>

              <article className="card card--row m-nolift span-6">
                <div>
                  <div className="fm-card-head">
                    <span className="fm-card-badge" aria-hidden="true">
                      <img className="ic ic-20" src="/assets/icons/ui-cpu.svg" alt="" width="20" height="20" loading="lazy" data-fm-lazy="1" />
                    </span>
                    <h3>Amazon Bedrock Nova 2 Lite &amp; Nova Micro + Textract</h3>
                  </div>
                  <p>Runs evidence-grounded Time-to-Point coaching, 3 Anchor Beats, and follow-up probes in <code className="fm-inline-code">ap-south-1</code>, with Textract OCR for scanned resumes.</p>
                </div>
                <div className="fm-card-meta">
                  <span className="fm-card-pill">Bedrock Converse</span>
                  <span className="fm-card-pill">Textract OCR</span>
                </div>
              </article>

              <article className="card card--wide m-nolift span-6">
                <div>
                  <div className="fm-card-head">
                    <span className="fm-card-badge" aria-hidden="true">
                      <img className="ic ic-20" src="/assets/icons/ui-volume-2.svg" alt="" width="20" height="20" loading="lazy" data-fm-lazy="1" />
                    </span>
                    <h3>Amazon Polly Kajal &amp; Aditi + Hostel Whisper Mode</h3>
                  </div>
                  <p>Synthesizes Indian English pacing audio in <code className="fm-inline-code">ap-south-1</code> while browser 3.2x <code className="fm-inline-code">GainNode</code> enables quiet late-night hostel drills.</p>
                </div>
                <div className="fm-card-meta">
                  <span className="fm-card-pill">Polly Neural Kajal</span>
                  <span className="fm-card-pill">3.2x GainNode</span>
                </div>
              </article>

              <article className="card card--wide m-nolift span-6">
                <div>
                  <div className="fm-card-head">
                    <span className="fm-card-badge" aria-hidden="true">
                      <img className="ic ic-20" src="/assets/icons/aws-lambda.svg" alt="" width="20" height="20" loading="lazy" data-fm-lazy="1" />
                    </span>
                    <h3>Lambda, API Gateway, DynamoDB, S3 &amp; CloudFront</h3>
                  </div>
                  <p>Serverless API + S3 WAV playback + DynamoDB Crutch Memory &amp; Campus Placement Cohort analytics with Cognito guest and student auth.</p>
                </div>
                <div className="fm-card-meta">
                  <span className="fm-card-pill">DynamoDB + S3</span>
                  <span className="fm-card-pill">CloudFront OAC</span>
                </div>
              </article>
            </div>
          </div>
        </section>

        {/* SECTION 5: PRACTICE DRILLS & COHORT */}
        <section className="section" id="drills" aria-labelledby="drills-h">
          <div className="wrap">
            <div className="section-head">
              <h2 id="drills-h">
                45-second drills for Indian campuses.{' '}
                <span className="muted">Upload a resume PDF and JD or track an entire college placement cohort.</span>
              </h2>
            </div>

            <div className="grid fill">
              <div className="fm-drills-card span-6">
                <ul className="rows">
                  <li>
                    <a className="fm-drill-link" href="/app" onClick={handleGoApp}>
                      <span className="rows__name">Campus Placement</span>
                      <span className="rows__value fm-drill-time">45s →</span>
                      <p>Skip the 15s intro and explain your project impact under 5s.</p>
                    </a>
                  </li>
                  <li>
                    <a className="fm-drill-link" href="/app" onClick={handleGoApp}>
                      <span className="rows__name">US Client Standup</span>
                      <span className="rows__value fm-drill-time">45s →</span>
                      <p>Give a clear API blocker update and next step without fillers.</p>
                    </a>
                  </li>
                  <li>
                    <a className="fm-drill-link" href="/app" onClick={handleGoApp}>
                      <span className="rows__name">HR Behavioral (STAR)</span>
                      <span className="rows__value fm-drill-time">45s →</span>
                      <p>Keep your STAR setup under 10s before explaining your fix.</p>
                    </a>
                  </li>
                  <li>
                    <a className="fm-drill-link" href="/cohort" onClick={handleGoCohort}>
                      <span className="rows__name">Campus Cohort Dashboard</span>
                      <span className="rows__value fm-drill-time">DynamoDB →</span>
                      <p>View college placement batch readiness, avg Time-to-Point, and top crutches.</p>
                    </a>
                  </li>
                </ul>
              </div>

              <div className="frame frame--photo frame--fill span-6 start-7">
                <img
                  className="frame__img"
                  src="/assets/img/photo-d183-960.webp"
                  srcSet="/assets/img/photo-d183-960.webp 960w, /assets/img/photo-d183.webp 1280w"
                  sizes="(max-width: 1023px) 100vw, 50vw"
                  width="960"
                  height="640"
                  alt="Open blank notebook and pencil resting on a wooden study desk"
                  loading="lazy"
                  data-fm-lazy="1"
                  decoding="async"
                  data-source="library-057"
                  data-subject="desk"
                />
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* FOOTER.CLOSING */}
      <footer className="footer closing ground-surface" id="close" aria-labelledby="close-h">
        <div className="wrap">
          <div className="closing__cta fm-close-panel">
            <div className="fm-close-copy">
              <div className="fm-close-eyebrow">
                <AwsMark size={13} />
                <span>60-Second Voice Loop · 100% AWS Serverless</span>
              </div>
              <h2 id="close-h">Hear how you sound in 45 seconds</h2>
              <p className="fm-close-sub">
                Built for Techfest Campus to Cloud on Amazon CloudFront, S3, API Gateway, Lambda, Cognito, Transcribe, Bedrock Nova, Polly, Textract, and DynamoDB.
              </p>
              <ul className="fm-close-pills" aria-label="Workspace highlights">
                <li>Transcribe + Bedrock Nova</li>
                <li>Polly Kajal + 3.2x Whisper</li>
                <li>DynamoDB Cohort Ready</li>
              </ul>
            </div>

            <div className="fm-close-actions">
              <a className="btn btn--primary fm-close-btn" href="/app" onClick={handleGoApp}>
                Launch AWS Workspace
                <ArrowGlyph />
              </a>
              <span className="fm-close-note">Zero keys needed · Includes sample diagnostics</span>
            </div>
          </div>

          <div className="closing__links">
            <div className="grid">
              <div className="span-4 stack-4">
                <a className="nav__logo" href="#top">
                  <span className="mark" data-mark="ring" aria-hidden="true" />
                  Fluency Mirror
                </a>
                <p className="footer__lede">Voice-first spoken clarity coach for Indian engineers, built on AWS.</p>
                <div className="fm-footer-partner">
                  <span>Powered by</span>
                  <img
                    src="/assets/icons/aws.svg"
                    alt="Amazon Web Services"
                    width="34"
                    height="20"
                    loading="lazy"
                    data-fm-lazy="1"
                    decoding="async"
                  />
                </div>
              </div>
              <div className="span-2 footer__col">
                <h3>Architecture</h3>
                <ul>
                  <li><a href="#workflow">AWS Pipeline</a></li>
                  <li><a href="#statement">Blind Capture</a></li>
                </ul>
              </div>
              <div className="span-2 footer__col">
                <h3>AWS Core</h3>
                <ul>
                  <li><a href="#features">Transcribe + Bedrock</a></li>
                  <li><a href="#features">Polly + DynamoDB</a></li>
                </ul>
              </div>
              <div className="span-2 footer__col">
                <h3>Drills</h3>
                <ul>
                  <li><a href="/app" onClick={handleGoApp}>Campus Placement</a></li>
                  <li><a href="/cohort" onClick={handleGoCohort}>Cohort Dashboard</a></li>
                </ul>
              </div>
              <div className="span-2 footer__col">
                <h3>Workspace</h3>
                <ul>
                  <li><a href="/app" onClick={handleGoApp}>Try Fluency Mirror</a></li>
                  <li><a href="/credits.html">Photo credits</a></li>
                </ul>
              </div>
            </div>

            <div className="footer__legal">
              <span>© 2026 Fluency Mirror · Techfest IIT Bombay Campus to Cloud (Team Lotux)</span>
              <div className="socials" />
              <a className="credits" href="/credits.html">Photographs via Wikimedia Commons</a>
            </div>
          </div>
        </div>
      </footer>
    </>,
    document.body
  );
}
