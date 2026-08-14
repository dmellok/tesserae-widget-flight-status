/* flight_status — a departure-board plate for one flight.

   Built for a large mono e-ink panel first (the Seeed E1001 is 800x480 with no
   colour), so everything is ink-on-paper: solid fills rather than tints, heavy
   type, and no rule thinner than a pixel the panel can actually hold. Sizing is
   in cqmin/cqw off a container query, so the same markup survives a small cell.

   Times arrive as ISO-8601 UTC and are formatted here, because the zone is a
   per-cell option: each airport's own clock (what a traveller wants), the
   device's, or UTC. */

const esc = (s) =>
  String(s == null ? '' : s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);

/* a dart rather than a detailed airliner: at 20px on a 1-bit panel a silhouette
   with wings and a tail dithers into a smudge, a solid dart stays a plane */
const PLANE = 'M23 12 L5 20 L8 12 L5 4 Z';

/* Phosphor Bold, inlined as bare path data on the 256 grid. The icon FONT loads
   nondeterministically inside a shadow root — some renders get it, some don't,
   and a miss is a silent blank box on a panel nobody is watching. Paths always
   paint. ~3.6 kB for the ten used here. */
const ICONS = {
  clock: 'M128,20A108,108,0,1,0,236,128,108.12,108.12,0,0,0,128,20Zm0,192a84,84,0,1,1,84-84A84.09,84.09,0,0,1,128,212Zm68-84a12,12,0,0,1-12,12H128a12,12,0,0,1-12-12V72a12,12,0,0,1,24,0v44h44A12,12,0,0,1,196,128Z',
  takeoff: 'M180,216a12,12,0,0,1-12,12H24a12,12,0,1,1,0-24H168A12,12,0,0,1,180,216ZM251.79,89.88a12,12,0,0,1-5.64,8.1L98.75,186l-.13.07a43.74,43.74,0,0,1-52.2-5.94l-.19-.18-36-35.25A20,20,0,0,1,15.78,112l2.94-1.44a12,12,0,0,1,9.12-.59l26.5,8.94,14.15-8.56L50.42,92.78a20,20,0,0,1,5.7-33.05l.48-.2,7.15-2.7a12,12,0,0,1,8.4,0L124.29,76l49.93-29.8a43.8,43.8,0,0,1,56.43,10,1.84,1.84,0,0,1,.17.22L249.46,80.3A11.94,11.94,0,0,1,251.79,89.88Zm-29.61-5.54L212,71.29a19.89,19.89,0,0,0-25.54-4.48l-54.77,32.7a12,12,0,0,1-10.3,1l-46-16.94,21,20.4a12,12,0,0,1-2.15,18.87L62,142.29a12,12,0,0,1-10,1.1l-13.35-4.5,24.31,23.8a19.89,19.89,0,0,0,23.6,2.65Z',
  landing: 'M256,216a12,12,0,0,1-12,12H104a12,12,0,0,1,0-24H244A12,12,0,0,1,256,216Zm-27.24-24.45L52.14,142.09A44.13,44.13,0,0,1,20,99.72V48A20,20,0,0,1,46.32,29l5.48,1.83a12,12,0,0,1,7.49,7.3L69.2,65.59,92,72.09V48a20,20,0,0,1,26.32-19l5.48,1.83a12,12,0,0,1,7.27,6.74l21.75,51.85,59,16.49A44.12,44.12,0,0,1,244,148.32V180a12,12,0,0,1-15.24,11.55ZM220,148.32a20.05,20.05,0,0,0-14.65-19.27L140.77,111a12,12,0,0,1-7.84-6.91L116,63.71V88a12,12,0,0,1-15.29,11.54L56.71,87a12,12,0,0,1-8-7.46L44,66.48V99.72A20.07,20.07,0,0,0,58.61,119L220,164.18Z',
  inflight: 'M228,216a12,12,0,0,1-12,12H72a12,12,0,0,1,0-24H216A12,12,0,0,1,228,216Zm24-80v24a12,12,0,0,1-12,12H61.07a43.72,43.72,0,0,1-42.14-31.36L4.86,93.75A20,20,0,0,1,24,68h8a12,12,0,0,1,8.48,3.51L61,92H76.27L69,70.32A20,20,0,0,1,88,44h8a12,12,0,0,1,8.48,3.51L149,92h59A44.05,44.05,0,0,1,252,136Zm-24,0a20,20,0,0,0-20-20H144a12,12,0,0,1-8.48-3.51L94.83,71.79l9.47,28.42A12,12,0,0,1,92.91,116H56a12,12,0,0,1-8.49-3.51L30.4,95.36l11.51,38.39A19.89,19.89,0,0,0,61.07,148H228Z',
  ok: 'M176.49,95.51a12,12,0,0,1,0,17l-56,56a12,12,0,0,1-17,0l-24-24a12,12,0,1,1,17-17L112,143l47.51-47.52A12,12,0,0,1,176.49,95.51ZM236,128A108,108,0,1,1,128,20,108.12,108.12,0,0,1,236,128Zm-24,0a84,84,0,1,0-84,84A84.09,84.09,0,0,0,212,128Z',
  cancel: 'M168.49,104.49,145,128l23.52,23.51a12,12,0,0,1-17,17L128,145l-23.51,23.52a12,12,0,0,1-17-17L111,128,87.51,104.49a12,12,0,0,1,17-17L128,111l23.51-23.52a12,12,0,0,1,17,17ZM236,128A108,108,0,1,1,128,20,108.12,108.12,0,0,1,236,128Zm-24,0a84,84,0,1,0-84,84A84.09,84.09,0,0,0,212,128Z',
  warn: 'M240.26,186.1,152.81,34.23h0a28.74,28.74,0,0,0-49.62,0L15.74,186.1a27.45,27.45,0,0,0,0,27.71A28.31,28.31,0,0,0,40.55,228h174.9a28.31,28.31,0,0,0,24.79-14.19A27.45,27.45,0,0,0,240.26,186.1Zm-20.8,15.7a4.46,4.46,0,0,1-4,2.2H40.55a4.46,4.46,0,0,1-4-2.2,3.56,3.56,0,0,1,0-3.73L124,46.2a4.77,4.77,0,0,1,8,0l87.44,151.87A3.56,3.56,0,0,1,219.46,201.8ZM116,136V104a12,12,0,0,1,24,0v32a12,12,0,0,1-24,0Zm28,40a16,16,0,1,1-16-16A16,16,0,0,1,144,176Z',
  door: 'M232,212H212V40a20,20,0,0,0-20-20H64A20,20,0,0,0,44,40V212H24a12,12,0,0,0,0,24H232a12,12,0,0,0,0-24ZM68,44H188V212H68Zm104,88a16,16,0,1,1-16-16A16,16,0,0,1,172,132Z',
  terminal: 'M240,204H228V96a20,20,0,0,0-20-20H172V32a20,20,0,0,0-28.45-18.12l-104,48.54A20.06,20.06,0,0,0,28,80.55V204H16a12,12,0,0,0,0,24H240a12,12,0,0,0,0-24ZM204,100V204H172V100ZM52,83.09,148,38.3V204H52ZM132,112v12a12,12,0,0,1-24,0V112a12,12,0,0,1,24,0Zm-40,0v12a12,12,0,0,1-24,0V112a12,12,0,0,1,24,0Zm0,52v12a12,12,0,0,1-24,0V164a12,12,0,0,1,24,0Zm40,0v12a12,12,0,0,1-24,0V164a12,12,0,0,1,24,0Z',
  bags: 'M216,48H180V40a28,28,0,0,0-28-28H104A28,28,0,0,0,76,40v8H40A20,20,0,0,0,20,68V196a20,20,0,0,0,20,20H216a20,20,0,0,0,20-20V68A20,20,0,0,0,216,48ZM100,40a4,4,0,0,1,4-4h48a4,4,0,0,1,4,4v8H100ZM212,72v64H44V72ZM44,192V160H212v32Z',
};

/* icons are opt-out, so every call site passes the flag rather than reading it */
function ico(name, on, cls) {
  if (!on || !ICONS[name]) return '';
  return `<svg class="ico${cls ? ' ' + cls : ''}" viewBox="0 0 256 256" aria-hidden="true"><path d="${ICONS[name]}"/></svg>`;
}

const STATE_ICON = {
  scheduled: 'clock',
  departed: 'takeoff',
  enroute: 'inflight',
  landed: 'landing',
  arrived: 'ok',
  cancelled: 'cancel',
  diverted: 'warn',
};

const STATE_LABEL = {
  scheduled: 'Scheduled',
  departed: 'Departed',
  enroute: 'En route',
  landed: 'Landed',
  arrived: 'Arrived',
  cancelled: 'Cancelled',
  diverted: 'Diverted',
};

function zoneFor(d, side) {
  if (d.tz_mode === 'utc') return 'UTC';
  if (d.tz_mode === 'device') return undefined; // Intl falls back to the host zone
  return (side === 'origin' ? d.origin && d.origin.tz : d.destination && d.destination.tz) || 'UTC';
}

function hhmm(iso, tz, clock24) {
  if (!iso) return null;
  const t = new Date(iso);
  if (isNaN(t)) return null;
  return new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit', minute: '2-digit', hour12: !clock24, timeZone: tz,
  }).format(t);
}

function dayKey(iso, tz) {
  if (!iso) return null;
  const t = new Date(iso);
  if (isNaN(t)) return null;
  return new Intl.DateTimeFormat('en-CA', {
    year: 'numeric', month: '2-digit', day: '2-digit', timeZone: tz,
  }).format(t);
}

function dateLabel(iso, tz) {
  if (!iso) return '';
  const t = new Date(iso);
  if (isNaN(t)) return '';
  return new Intl.DateTimeFormat('en-GB', {
    weekday: 'short', day: 'numeric', month: 'short', timeZone: tz,
  }).format(t).toUpperCase();
}

function delayText(mins) {
  if (!mins) return { text: 'On time', late: false };
  const abs = Math.abs(mins);
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  const span = h ? `${h}h ${m}m` : `${m}m`;
  return { text: mins > 0 ? `${span} late` : `${span} early`, late: mins > 0 };
}

function hm(mins) {
  const abs = Math.abs(Math.round(mins));
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  return h ? `${h}h ${m}m` : `${m}m`;
}

function minsTo(iso) {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  if (!isFinite(t)) return null;
  return Math.round((t - Date.now()) / 60000);
}

function until(iso) {
  const mins = minsTo(iso);
  if (mins == null) return '';
  return mins >= 0 ? `in ${hm(mins)}` : `${hm(mins)} ago`;
}

/* ---- pieces ---- */

function timeCell(label, iso, tz, clock24, note, strong, iconName, icons) {
  const t = hhmm(iso, tz, clock24);
  return `
    <div class="tc${strong ? ' on' : ''}">
      <div class="tc-k">${ico(iconName, icons)}<span>${esc(label)}</span></div>
      <div class="tc-v">${t ? esc(t) : '<span class="dash">—</span>'}</div>
      ${note ? `<div class="tc-n">${esc(note)}</div>` : '<div class="tc-n"></div>'}
    </div>`;
}

/* The right-hand end of the bar answers the question the bar raises, and it is a
   different question at each stage: how long until it goes, how long until it
   lands, or that it is already down. The status word itself lives in the header
   chip, so repeating it here would waste the only line the bar gets. */
function progressNote(d) {
  const dep = d.dep || {}, arr = d.arr || {};
  if (d.state === 'enroute' || d.state === 'departed') {
    const mins = minsTo(arr.estimated || arr.scheduled);
    return mins != null && mins > 0 ? hm(mins) + ' left' : 'landing';
  }
  if (d.state === 'scheduled') {
    const mins = minsTo(dep.estimated || dep.scheduled);
    return mins != null && mins > 0 ? 'departs in ' + hm(mins) : 'departing';
  }
  if (d.state === 'arrived' || d.state === 'landed') return 'on the ground';
  return STATE_LABEL[d.state] || '';
}

function progressBlock(d) {
  const pct = Math.max(0, Math.min(100, d.progress || 0));
  const flown = d.state === 'scheduled' || d.state === 'departed' ? 0 : pct;
  return `
    <div class="prog">
      <div class="track" style="--flown:${flown}%">
        <div class="fill"></div>
        <div class="dot a"></div>
        <div class="dot b"></div>
        <div class="jet">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="${PLANE}"/></svg>
        </div>
      </div>
      <div class="prog-meta">
        <span>${esc(d.distance_km ? d.distance_km.toLocaleString() + ' km' : hm(d.ete_min || 0))}</span>
        <span class="pct">${flown}%</span>
        <span>${esc(progressNote(d))}</span>
      </div>
    </div>`;
}

function detailBar(d, icons) {
  const o = d.origin || {}, x = d.destination || {};
  const bits = [];
  if (o.terminal || o.gate) {
    bits.push(['takeoff', 'Dep', [o.terminal ? 'T' + o.terminal : '', o.gate ? 'Gate ' + o.gate : ''].filter(Boolean).join(' · ')]);
  }
  if (d.aircraft || d.registration) {
    bits.push(['inflight', 'Aircraft', [d.aircraft, d.registration].filter(Boolean).join(' · ')]);
  }
  if (x.terminal || x.gate) {
    bits.push(['landing', 'Arr', [x.terminal ? 'T' + x.terminal : '', x.gate ? 'Gate ' + x.gate : ''].filter(Boolean).join(' · ')]);
  }
  if (x.baggage) bits.push(['bags', 'Bags', 'Belt ' + x.baggage]);
  if (!bits.length) return '';
  return `<div class="bar">${bits
    .map((b) => `<div class="bit">${ico(b[0], icons)}<span class="bk">${esc(b[1])}</span><span class="bv">${esc(b[2])}</span></div>`)
    .join('')}</div>`;
}

/* ---- states ---- */

function card(title, body, hint) {
  return `
    <div class="msg">
      <div class="msg-t">${esc(title)}</div>
      <div class="msg-b">${esc(body)}</div>
      ${hint ? `<div class="msg-h">${esc(hint)}</div>` : ''}
    </div>`;
}

export default function render(shadow, ctx) {
  const d = (ctx && ctx.data) || {};
  const fragment = (ctx && ctx.cell && ctx.cell.fragment) || 'full';
  const compact = fragment === 'strip';
  const clock24 = d.clock24 !== false;
  const icons = d.show_icons !== false;

  let inner;

  if (d.error) {
    inner = card('Flight status', d.error, d.ident ? 'Flight ' + d.ident : '');
  } else if (!d.origin || !d.destination) {
    inner = card('Flight status', 'Set a flight number in this cell’s settings.', 'For example QF1, BA15 or UAL100.');
  } else {
    const o = d.origin, x = d.destination;
    const otz = zoneFor(d, 'origin'), xtz = zoneFor(d, 'dest');
    const dep = d.dep || {}, arr = d.arr || {};

    const depActual = dep.actual || dep.off || null;
    const arrActual = arr.actual || arr.on || null;
    const depDelay = delayText(d.dep_delay_min);
    const arrDelay = delayText(d.arr_delay_min);

    /* an overnight leg is the normal case on long haul, so the +1 matters */
    const dk1 = dayKey(dep.scheduled || dep.estimated, otz);
    const dk2 = dayKey(arr.actual || arr.estimated || arr.scheduled, xtz);
    let plus = '';
    if (dk1 && dk2 && dk1 !== dk2) {
      const diff = Math.round((new Date(dk2) - new Date(dk1)) / 86400000);
      if (diff) plus = (diff > 0 ? '+' : '') + diff;
    }

    const statusText = d.status || STATE_LABEL[d.state] || '';
    const bad = d.state === 'cancelled' || d.state === 'diverted';

    const head = `
      <div class="head">
        <div class="ident">
          <b>${esc(d.ident || d.ident_icao || '')}</b>
          <span class="sub">${esc([d.operator, d.aircraft, d.registration].filter(Boolean).join(' · '))}</span>
        </div>
        <div class="chip${bad ? ' bad' : ''}">${ico(STATE_ICON[d.state], icons)}<span>${esc(statusText)}</span></div>
      </div>`;

    if (compact) {
      inner = `${head}
        <div class="strip">
          <span class="code">${esc(o.code)}</span>
          <span class="t">${esc(hhmm(depActual || dep.estimated || dep.scheduled, otz, clock24) || '—')}</span>
          <span class="arrowline"><svg viewBox="0 0 24 24"><path d="${PLANE}"/></svg></span>
          <span class="code">${esc(x.code)}</span>
          <span class="t">${esc(hhmm(arrActual || arr.estimated || arr.scheduled, xtz, clock24) || '—')}</span>
        </div>`;
    } else {
      inner = `${head}
        <div class="route">
          <div class="ap">
            <div class="code">${esc(o.code)}</div>
            <div class="apn">${esc(o.city || o.name)}</div>
            <div class="apd">${esc(dateLabel(dep.scheduled || dep.estimated, otz))}</div>
          </div>
          ${progressBlock(d)}
          <div class="ap right">
            <div class="code">${esc(x.code)}${plus ? `<sup>${esc(plus)}</sup>` : ''}</div>
            <div class="apn">${esc(x.city || x.name)}</div>
            <div class="apd">${esc(dateLabel(arr.actual || arr.estimated || arr.scheduled, xtz))}</div>
          </div>
        </div>
        <div class="times">
          ${timeCell('Sched dep', dep.scheduled, otz, clock24, '', false, 'clock', icons)}
          ${timeCell(depActual ? 'Actual dep' : 'Est dep', depActual || dep.estimated, otz, clock24,
            depDelay.text, true, 'takeoff', icons)}
          ${timeCell('Sched arr', arr.scheduled, xtz, clock24, '', false, 'clock', icons)}
          ${timeCell(arrActual ? 'Actual arr' : 'Est arr', arrActual || arr.estimated, xtz, clock24,
            arrActual ? arrDelay.text
              : (d.state === 'enroute' ? until(arr.estimated) || arrDelay.text : arrDelay.text),
            true, 'landing', icons)}
        </div>
        ${d.show_details === false ? '' : detailBar(d, icons)}`;
    }
  }

  shadow.innerHTML = `
    <link rel="stylesheet" href="/static/style/spectra-widgets.css">
    <div class="board${compact ? ' compact' : ''}">${inner}</div>
    <style>
      :host { display: block; height: 100%; }
      .board {
        container-type: size;
        height: 100%; width: 100%;
        display: flex; flex-direction: column;
        background: var(--surface); color: var(--text-primary);
        font-family: var(--font-family, inherit);
        font-variant-numeric: tabular-nums;
        overflow: hidden;
      }

      /* ---- header ---- */
      .head {
        display: flex; align-items: center; justify-content: space-between; gap: 2cqw;
        padding: 2.6cqmin 3cqw 2.2cqmin;
        border-bottom: 0.7cqmin solid var(--text-primary);
      }
      .ident { display: flex; align-items: baseline; gap: 2cqw; min-width: 0; }
      .ident b {
        font-size: 8.4cqmin; font-weight: 800; letter-spacing: 0.02em; line-height: 1;
      }
      .ident .sub {
        font-size: 3.1cqmin; font-weight: 700; letter-spacing: 0.14em;
        text-transform: uppercase; color: var(--text-secondary);
        white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
      }
      /* Sized in em so an icon always matches the type beside it, whatever the
         cqmin size that line resolved to. */
      .ico { width: 1em; height: 1em; fill: currentColor; flex: 0 0 auto; }
      .tc-k .ico { width: 1.2em; height: 1.2em; }

      .chip {
        display: flex; align-items: center; gap: 0.5em;
        flex: 0 0 auto;
        background: var(--text-primary); color: var(--on-accent, white);
        font-size: 3.4cqmin; font-weight: 800; letter-spacing: 0.12em;
        text-transform: uppercase; padding: 1.3cqmin 2cqw 1.1cqmin; line-height: 1;
        white-space: nowrap;
      }
      .chip.bad { outline: 0.6cqmin solid var(--text-primary); outline-offset: 0.5cqmin; }

      /* ---- route + progress ---- */
      .route {
        flex: 1 1 auto; min-height: 0;
        display: grid; grid-template-columns: auto 1fr auto; align-items: center;
        gap: 2.5cqw; padding: 2.4cqmin 3cqw;
      }
      .ap { min-width: 0; }
      .ap.right { text-align: right; }
      .code {
        font-size: 15cqmin; font-weight: 800; line-height: 0.92; letter-spacing: -0.01em;
      }
      .code sup { font-size: 0.36em; font-weight: 800; vertical-align: super; }
      .apn {
        font-size: 3.3cqmin; font-weight: 700; letter-spacing: 0.06em;
        margin-top: 0.8cqmin; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
      }
      .apd {
        font-size: 2.7cqmin; font-weight: 700; letter-spacing: 0.14em;
        color: var(--text-secondary); margin-top: 0.5cqmin; white-space: nowrap;
      }

      .prog { min-width: 0; }
      /* Flown and remaining differ by THICKNESS, not just tone: on a 1-bit panel
         two greys dither into the same texture and the progress stops reading. */
      .track { position: relative; height: 3.6cqmin; margin: 0 1.4cqw; }
      .track::before {
        content: ''; position: absolute; left: 0; right: 0; top: 50%;
        height: 0.8cqmin; margin-top: -0.4cqmin; background: var(--text-muted);
      }
      /* The flown share rides on --flown so the same markup serves a horizontal
         bar in landscape and a vertical one in portrait — only the axis the
         custom property drives changes. */
      .fill {
        position: absolute; left: 0; top: 50%; height: 3.6cqmin; margin-top: -1.8cqmin;
        width: var(--flown); background: var(--text-primary);
      }
      .dot {
        position: absolute; top: 50%; width: 2.4cqmin; height: 2.4cqmin;
        margin-top: -1.2cqmin; border-radius: 50%; background: var(--text-primary);
      }
      .dot.a { left: -1.2cqmin; }
      .dot.b { right: -1.2cqmin; }
      .jet {
        position: absolute; top: 50%; left: var(--flown); width: 7cqmin; height: 7cqmin;
        margin: -3.5cqmin 0 0 -3.5cqmin;
        display: flex; align-items: center; justify-content: center;
        background: var(--surface); border-radius: 50%;
      }
      .jet svg { width: 5.2cqmin; height: 5.2cqmin; fill: var(--text-primary); }
      .prog-meta {
        display: flex; justify-content: space-between; align-items: baseline;
        margin-top: 2.4cqmin; padding: 0 1.4cqw;
        font-size: 2.8cqmin; font-weight: 700; letter-spacing: 0.12em;
        text-transform: uppercase; color: var(--text-secondary);
      }
      .prog-meta .pct {
        font-size: 4.2cqmin; font-weight: 800; letter-spacing: 0; color: var(--text-primary);
      }

      /* ---- times ---- */
      .times {
        display: grid; grid-template-columns: repeat(4, 1fr);
        border-top: 0.7cqmin solid var(--text-primary);
      }
      .tc {
        padding: 2cqmin 2cqw 2.2cqmin;
        border-left: 0.35cqmin solid var(--text-secondary);
        min-width: 0;
      }
      .tc:first-child { border-left: 0; }
      .tc-k {
        display: flex; align-items: center; gap: 0.45em;
        font-size: 2.5cqmin; font-weight: 700; letter-spacing: 0.16em;
        text-transform: uppercase; color: var(--text-secondary); white-space: nowrap;
      }
      .tc-v {
        font-size: 8cqmin; font-weight: 800; line-height: 1.02; margin-top: 0.6cqmin;
      }
      .tc.on .tc-v { font-weight: 800; }
      .tc-v .dash { color: var(--text-secondary); }
      .tc-n {
        font-size: 2.5cqmin; font-weight: 700; letter-spacing: 0.1em;
        text-transform: uppercase; color: var(--text-secondary);
        min-height: 3.2cqmin; margin-top: 0.4cqmin; white-space: nowrap;
      }

      /* ---- detail bar ---- */
      .bar {
        display: flex; gap: 3cqw; align-items: baseline;
        padding: 1.6cqmin 3cqw 1.8cqmin;
        border-top: 0.35cqmin solid var(--text-secondary);
        font-size: 2.7cqmin; overflow: hidden;
      }
      .bit { display: flex; gap: 0.55em; align-items: center; white-space: nowrap; }
      .bk {
        font-weight: 700; letter-spacing: 0.16em; text-transform: uppercase; color: var(--text-secondary);
      }
      .bv { font-weight: 800; letter-spacing: 0.04em; }

      /* ---- compact strip fragment ---- */
      .compact .head { padding: 2cqmin 3cqw; }
      .compact .ident b { font-size: 9cqmin; }
      .strip {
        flex: 1 1 auto; display: flex; align-items: center; justify-content: space-between;
        gap: 2cqw; padding: 2cqmin 3cqw;
      }
      .strip .code { font-size: 9cqmin; }
      .strip .t { font-size: 9cqmin; font-weight: 800; }
      .arrowline { flex: 1 1 auto; display: flex; align-items: center; justify-content: center; }
      .arrowline svg { width: 6cqmin; height: 6cqmin; fill: var(--text-primary); }

      /* ---- message card ---- */
      .msg {
        flex: 1 1 auto; display: flex; flex-direction: column; justify-content: center;
        padding: 4cqmin 5cqw; gap: 1.6cqmin;
      }
      .msg-t {
        font-size: 3.2cqmin; font-weight: 800; letter-spacing: 0.18em; text-transform: uppercase;
        color: var(--text-secondary);
      }
      .msg-b { font-size: 6cqmin; font-weight: 800; line-height: 1.18; }
      .msg-h { font-size: 3.4cqmin; font-weight: 700; color: var(--text-secondary); }

      /* ---- portrait ----
         The landscape board reads left-to-right: origin, bar, destination. Kept
         on a tall panel it squeezes three columns into a narrow width (the
         labels collide) and leaves a dead band above and below. So the whole
         route turns 90°: origin on top, destination at the bottom, and the bar
         runs down the middle, which is the axis that actually has room. */
      @container (max-aspect-ratio: 1 / 1) {
        .route {
          grid-template-columns: 1fr; grid-template-rows: auto 1fr auto;
          /* the base rule centres grid items, which would collapse the bar row
             to its content height and waste the height portrait exists for */
          align-items: stretch;
          gap: 2cqmin; padding: 3cqmin 5cqw;
        }
        .ap, .ap.right { text-align: center; }
        .ident .sub { display: none; }   /* the detail bar already carries it */

        .prog {
          display: flex; align-items: stretch; justify-content: center;
          gap: 5cqw; min-height: 18cqmin;
        }
        /* the dart has to point the way the track runs */
        .jet svg { transform: rotate(90deg); }
        .track { width: 3.6cqmin; height: auto; margin: 3.5cqmin 0; flex: 0 0 auto; }
        .track::before {
          left: 50%; right: auto; top: 0; bottom: 0;
          width: 0.8cqmin; height: auto; margin: 0 0 0 -0.4cqmin;
        }
        .fill {
          left: 50%; top: 0; width: 3.6cqmin; height: var(--flown);
          margin: 0 0 0 -1.8cqmin;
        }
        .jet { left: 50%; top: var(--flown); }
        .dot { margin-top: 0; }
        .dot.a { left: 50%; top: -1.2cqmin; margin-left: -1.2cqmin; }
        .dot.b { left: 50%; right: auto; top: auto; bottom: -1.2cqmin; margin-left: -1.2cqmin; }

        .prog-meta {
          flex: 0 1 auto; flex-direction: column; align-items: flex-start;
          justify-content: center; gap: 1.4cqmin; margin-top: 0; padding: 0;
        }
        .times { grid-template-columns: repeat(2, 1fr); }
        .tc:nth-child(3) { border-left: 0; }
        .bar { flex-wrap: wrap; gap: 1.2cqmin 4cqw; }

        /* cqmin is the SHORT edge, which in portrait is the width — so every
           size tuned against an 800x480 panel comes back 2.5x larger here and
           the bar turns into a slab. These are the same physical sizes, re-set
           against the wider short edge. */
        .ident b { font-size: 7cqmin; }
        .chip { font-size: 2.8cqmin; }
        .code { font-size: 12cqmin; }
        .apn { font-size: 2.6cqmin; }
        .apd { font-size: 2.1cqmin; }

        .prog { min-height: 26cqmin; }
        .track { width: 1.5cqmin; }
        .track::before { width: 0.45cqmin; margin-left: -0.225cqmin; }
        .fill { width: 1.5cqmin; margin-left: -0.75cqmin; }
        .jet { width: 4cqmin; height: 4cqmin; margin: -2cqmin 0 0 -2cqmin; }
        .jet svg { width: 3cqmin; height: 3cqmin; }
        .dot { width: 1.3cqmin; height: 1.3cqmin; }
        .dot.a { top: -0.65cqmin; margin-left: -0.65cqmin; }
        .dot.b { bottom: -0.65cqmin; margin-left: -0.65cqmin; }
        .prog-meta { font-size: 2.4cqmin; }
        .prog-meta .pct { font-size: 4cqmin; }

        .tc-k, .tc-n { font-size: 2cqmin; }
        .tc-v { font-size: 6.5cqmin; }
        .bar { font-size: 2.1cqmin; }
      }

      /* a small cell can't hold four time columns or the detail bar */
      @container (max-width: 420px) {
        .times { grid-template-columns: repeat(2, 1fr); }
        .tc:nth-child(3) { border-left: 0; }
        .tc-v { font-size: 7cqmin; }
        .bar { display: none; }
        .ident .sub { display: none; }
      }
      @container (max-height: 200px) {
        .times, .bar { display: none; }
      }
    </style>`;
}
