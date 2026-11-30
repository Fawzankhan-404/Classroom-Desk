import { isPromotionOpen, PROMOTION_END_ISO, PROMOTION_END_MS, PROMOTION_END_UTC } from "../saas/campaign.js";
import { isPromotionFeatureEnabled, type SaaSFeatureFlags } from "../saas/flags.js";

export function isExamSeasonCampaignActive(flags: SaaSFeatureFlags, now = new Date()): boolean {
  return isPromotionFeatureEnabled(flags) && isPromotionOpen(now);
}

export function applyPromotionExpiry(document: Document): void {
  document.body.classList.remove("campaign-active");
  document.body.dataset.campaignEnded = "true";
  const banner = document.querySelector<HTMLElement>("[data-exam-marquee]");
  if (banner) banner.hidden = true;
  document.querySelectorAll<HTMLElement>("[data-promotion-copy]").forEach(node => { node.hidden = true; });
  document.querySelectorAll<HTMLElement>("[data-standard-copy]").forEach(node => { node.hidden = false; });
  document.querySelectorAll<HTMLElement>("[data-promo-price]").forEach(node => { node.hidden = true; });
  document.querySelectorAll<HTMLElement>("[data-standard-price]").forEach(node => { node.hidden = false; });
  document.querySelectorAll<HTMLElement>(".exam-countdown-grid").forEach(node => { node.hidden = true; });
  const timer = document.querySelector<HTMLElement>("[data-exam-countdown]");
  const endedMessage = timer?.querySelector<HTMLElement>("[data-countdown-ended]");
  if (timer) timer.setAttribute("aria-label", "Promotion ended");
  const countdownLabel = timer?.querySelector<HTMLElement>("[data-countdown-label]");
  if (countdownLabel) countdownLabel.textContent = "Promotion ended";
  if (endedMessage) endedMessage.hidden = false;
  const homePricingTeaser = document.querySelector(".home-page .pricing-teaser .price-list");
  homePricingTeaser?.querySelectorAll("strong").forEach(label => {
    if (label.textContent?.trim() === "Trial") label.closest("div")?.remove();
  });
  document.querySelectorAll<HTMLElement>("[data-promo-cta]").forEach(node => {
    if (node.dataset.endedLabel) node.textContent = node.dataset.endedLabel;
    if (node.dataset.endedHref && node instanceof HTMLAnchorElement) node.href = node.dataset.endedHref;
  });
}

const pad = (value: number) => String(value).padStart(2, "0");

export function renderExamSeasonMarquee(now = new Date()): string {
  const copy = "Full Classroom Desk access free through January 1, 2027, 00:00 IST · No payment required.";
  return `<aside class="exam-marquee" data-exam-marquee aria-label="Student offer: ${copy}" data-cutoff-ms="${PROMOTION_END_MS}">
    <div class="exam-marquee-label">Student offer</div>
    <div class="exam-marquee-window"><div class="exam-marquee-track">
      <span>${copy}</span><span aria-hidden="true">${copy}</span>
    </div></div>
    <button class="exam-marquee-toggle" type="button" data-marquee-toggle aria-label="Pause student offer announcement" aria-pressed="false">Pause</button>
  </aside>`;
}

export function renderExamSeasonCountdown(now = new Date()): string {
  const remaining = Math.max(0, PROMOTION_END_MS - now.getTime());
  const days = Math.floor(remaining / 86_400_000);
  const hours = Math.floor((remaining % 86_400_000) / 3_600_000);
  const minutes = Math.floor((remaining % 3_600_000) / 60_000);
  const seconds = Math.floor((remaining % 60_000) / 1_000);
  const confetti = Array.from({ length: 26 }, (_, i) => `<i style="--left:${(i * 37) % 94 + 3}%;--x:${((i * 17) % 90) - 45}px;--y:${150 + (i % 6) * 25}px;--delay:${i * 28}ms;--rotation:${i * 19}deg"></i>`).join("");
  return `<section class="exam-countdown offer-celebration" data-exam-countdown data-cutoff-ms="${PROMOTION_END_MS}" data-server-now="${now.toISOString()}" aria-label="Time remaining in the free promotion">
    <span class="offer-confetti" aria-hidden="true">${confetti}</span>
    <div class="exam-countdown-heading"><span class="eyebrow" data-countdown-label>Free access ends</span><time datetime="${PROMOTION_END_ISO}">January 1, 2027, 00:00 IST</time></div>
    <div class="exam-countdown-grid" role="timer" aria-live="off">
      <div><strong data-countdown-unit="days">${days}</strong><span>Days</span></div>
      <div><strong data-countdown-unit="hours">${pad(hours)}</strong><span>Hours</span></div>
      <div><strong data-countdown-unit="minutes">${pad(minutes)}</strong><span>Minutes</span></div>
      <div><strong data-countdown-unit="seconds">${pad(seconds)}</strong><span>Seconds</span></div>
    </div>
    <p class="exam-countdown-note" data-promotion-copy>No payment is required. No automatic subscription or charge starts when the promotion ends. Existing subscriptions and payment authorizations stay unchanged.</p>
    <p class="exam-countdown-ended" data-countdown-ended role="status" hidden>The promotion has ended. No payment or subscription was started automatically.</p>
  </section>`;
}

export function examSeasonStyles(): string {
  return `
.exam-marquee{position:relative;z-index:5;display:flex;align-items:center;gap:clamp(.65rem,2vw,1.3rem);min-height:38px;padding:.2rem clamp(1rem,4vw,3rem);background:#17231e;color:#f7f8f5;border-bottom:1px solid #34483d;overflow:hidden}
.exam-marquee-label{flex:none;color:#f4d99d;font-size:.74rem;font-weight:750;letter-spacing:0}
.exam-marquee-window{min-width:0;flex:1;overflow:hidden;mask-image:linear-gradient(90deg,transparent,#000 3%,#000 97%,transparent)}
.exam-marquee-track{display:flex;width:max-content;animation:exam-season-drift 38s linear infinite;will-change:transform;transform:translate3d(0,0,0)}
.exam-marquee-track span{flex:none;padding:0 2.5rem;font-size:.82rem;font-weight:650;letter-spacing:0;white-space:nowrap}
.exam-marquee:hover .exam-marquee-track,.exam-marquee:focus-within .exam-marquee-track,.exam-marquee[data-paused="true"] .exam-marquee-track{animation-play-state:paused}
.exam-marquee-toggle{flex:none;min-width:64px;min-height:34px;padding:.25rem .65rem;border:1px solid #83968a;border-radius:4px;background:transparent;color:#f7f8f5;font:inherit;font-size:.75rem;font-weight:650;cursor:pointer}
.exam-marquee-toggle:hover{background:#34483d}
@keyframes exam-season-drift{to{transform:translateX(-50%)}}
.campaign-active .home-copy .home-eyebrow{color:#bff7d9}
.campaign-active .home-copy h1{max-width:11ch}
.campaign-active .home-copy h1 span{color:#77e4be}
.exam-countdown{display:grid;grid-template-columns:1fr auto;align-items:center;gap:.8rem 1.4rem;max-width:590px;margin:1.4rem 0 1.15rem;padding:1.05rem 1.15rem;border:1px solid rgb(212 255 231 / .34);border-radius:18px;background:linear-gradient(135deg,rgb(5 51 40 / .9),rgb(8 69 77 / .88));color:#f2fff8;box-shadow:0 18px 42px rgb(0 25 20 / .2);backdrop-filter:blur(14px)}
.exam-countdown-heading{display:grid;gap:.15rem}.exam-countdown-heading .eyebrow{margin:0;color:#b9f4d4;font-size:.7rem;letter-spacing:.11em;text-transform:uppercase}.exam-countdown-heading time{font-weight:750;font-size:.91rem;letter-spacing:.01em}
.exam-countdown-grid{display:flex;gap:.4rem}.exam-countdown-grid>div{display:grid;justify-items:center;gap:.05rem;min-width:48px;padding:.36rem .36rem .3rem;border:1px solid rgb(219 255 236 / .2);border-radius:10px;background:rgb(255 255 255 / .07);font-variant-numeric:tabular-nums}.exam-countdown-grid strong{font-size:1.13rem;line-height:1.1}.exam-countdown-grid span{color:#c5eadd;font-size:.58rem;letter-spacing:.055em;text-transform:uppercase}.exam-countdown-note,.exam-countdown-ended{grid-column:1/-1;margin:0;color:#cbe9dc;font-size:.74rem;line-height:1.45}.exam-countdown-ended{color:#e4f8ed;font-weight:700}
.promotion-disclosure{display:grid;grid-template-columns:1fr 1fr;gap:.6rem 1.5rem;margin:1.25rem 0 1.5rem;padding:1.1rem 1.25rem;border:1px solid #a7ddc4;border-radius:16px;background:linear-gradient(120deg,#edfff4,#f2fbff);color:#184638}.promotion-disclosure p{margin:0;font-size:.9rem;line-height:1.5}.promotion-disclosure strong{color:#07533d}.promotion-price{display:flex;align-items:baseline;gap:.6rem;flex-wrap:wrap;margin:.35rem 0 .7rem}.promotion-price del{color:#788980;font-size:1rem}.promotion-price strong{color:#08724e;font-size:1.9rem;letter-spacing:-.04em}.promotion-price span{color:#176b4b;font-size:.78rem;font-weight:750;text-transform:uppercase;letter-spacing:.08em}.promotion-cta{display:inline-flex;align-items:center;justify-content:center;min-height:46px;padding:.7rem 1rem;border:1px solid #0d6248;border-radius:999px;background:#0d6248;color:white;font-weight:800;text-decoration:none}.promotion-cta:hover{background:#084c39}.exam-promo-pricing{border-color:#61bb91!important;box-shadow:inset 0 4px 0 #20a16c,0 16px 36px rgb(11 92 65 / .1)!important}
@media(max-width:700px){.exam-marquee{gap:.55rem;padding:.3rem .75rem}.exam-marquee-label{max-width:78px;font-size:.56rem;line-height:1.2}.exam-marquee-track span{padding:0 1.25rem;font-size:.77rem}.exam-marquee-toggle{min-width:55px;min-height:34px;padding:.25rem .45rem;font-size:.68rem}.exam-countdown{grid-template-columns:1fr;gap:.65rem;margin:1.15rem 0 .9rem;padding:.9rem}.exam-countdown-grid{justify-content:space-between}.exam-countdown-grid>div{min-width:0;flex:1;padding:.35rem .2rem}.exam-countdown-grid strong{font-size:1.05rem}.exam-countdown-grid span{font-size:.52rem}.promotion-disclosure{grid-template-columns:1fr;gap:.55rem;padding:1rem}.promotion-price strong{font-size:1.65rem}}
.offer-celebration{position:relative;overflow:visible}.offer-celebration:after{content:"";position:absolute;inset:-8px;border:2px solid rgb(119 228 190 / .5);border-radius:22px;pointer-events:none;opacity:0;animation:offer-celebration-ring 2.8s ease-out forwards}.offer-confetti{position:fixed;inset:0;pointer-events:none;overflow:hidden;z-index:1}.offer-confetti i{position:absolute;top:0;left:var(--left,50%);width:8px;height:18px;border-radius:2px;background:var(--confetti,#f4d99d);opacity:0;animation:offer-confetti-fall 2.8s cubic-bezier(.2,.75,.25,1) forwards;animation-delay:var(--delay,0ms);transform:rotate(var(--rotation,0deg))}.offer-confetti i:nth-child(3n){--confetti:#77e4be}.offer-confetti i:nth-child(3n+1){--confetti:#f4d99d}.offer-confetti i:nth-child(3n+2){--confetti:#fff4d6}@keyframes offer-confetti-fall{0%{opacity:0;transform:translate3d(0,-8vh,0) rotate(0deg)}10%{opacity:1}100%{opacity:0;transform:translate3d(var(--x,0px),var(--y,72vh),0) rotate(520deg)}}@keyframes offer-celebration-ring{0%{opacity:.8;transform:scale(.96)}100%{opacity:0;transform:scale(1.04)}}
@media(prefers-reduced-motion:reduce){.exam-marquee-track{animation:none;will-change:auto;transform:none}.offer-confetti{display:none}}
.promotion-cta{min-height:44px;padding:0 16px;border-radius:10px;background:#0e7c5a;border-color:#0e7c5a;font-size:15px;font-weight:650;transition:background-color 150ms ease,color 150ms ease,transform 150ms ease}.promotion-cta:hover{background:#0b6247;transform:translateY(-1px)}
`;
}

export function examSeasonScript(): string {
  return `(() => {
  const banner = document.querySelector("[data-exam-marquee]");
  const pause = document.querySelector("[data-marquee-toggle]");
  if (banner && pause) pause.addEventListener("click", () => {
    const isPaused = banner.dataset.paused !== "true";
    banner.dataset.paused = String(isPaused);
    pause.setAttribute("aria-pressed", String(isPaused));
    pause.textContent = isPaused ? "Resume" : "Pause";
  });
  const cutoffFromBanner = Number(banner?.dataset.cutoffMs);
  if (banner && (!Number.isFinite(cutoffFromBanner) || Date.now() >= cutoffFromBanner)) banner.hidden = true;
  const timers = [...document.querySelectorAll("[data-exam-countdown]")];
  const timer = timers[0];
  if (!timer) return;
  const cutoff = Number(timer.dataset.cutoffMs);
  if (!Number.isFinite(cutoff) || Date.now() >= cutoff) {
    applyPromotionExpiry(document);
    return;
  }
  let remainingAtSync = Math.max(0, cutoff - Date.parse(timer.dataset.serverNow || ""));
  let syncAt = performance.now();
  let ended = false;
  const render = () => {
    if (ended) return;
    const remaining = Math.max(0, remainingAtSync - (performance.now() - syncAt));
    const seconds = Math.ceil(remaining / 1000);
    const units = { days: Math.floor(seconds / 86400), hours: Math.floor(seconds % 86400 / 3600), minutes: Math.floor(seconds % 3600 / 60), seconds: seconds % 60 };
    for (const [unit, value] of Object.entries(units)) {
      timers.forEach(current => {
        const node = current.querySelector('[data-countdown-unit="' + unit + '"]');
        if (node) node.textContent = unit === "days" ? String(value) : String(value).padStart(2, "0");
      });
    }
    if (remaining <= 0) finish();
  };
  const finish = () => {
    if (ended) return;
    ended = true;
    applyPromotionExpiry(document);
    window.setTimeout(() => window.location.reload(), 1200);
  };
  const sync = async () => {
    try {
      const response = await fetch("/campaign-time", { cache: "no-store", headers: { Accept: "application/json" } });
      if (!response.ok) return;
      const state = await response.json();
      if (state.active !== true || state.cutoff !== "${PROMOTION_END_UTC}") { finish(); return; }
      const serverMs = Date.parse(state.serverNow);
      if (!Number.isFinite(serverMs)) return;
      if (serverMs >= cutoff) { finish(); return; }
      remainingAtSync = Math.max(0, cutoff - serverMs);
      syncAt = performance.now();
      render();
    } catch { /* Keep the server-rendered countdown running if a refresh is unavailable. */ }
  };
  render();
  void sync();
  window.setInterval(render, 1000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) void sync(); });
})();`;
}
