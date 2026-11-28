export const OBSERVATION_MESSAGE_PREFIX = '__ORIGINATE_OBSERVATION__'

export interface ObservationPoint {
  x: number
  y: number
}

export type ObservationMessage =
  | {
      type: 'complete'
      points: ObservationPoint[]
      page: string
      title: string
      viewport: { width: number; height: number }
    }
  | { type: 'cancelled' }

export function parseObservationMessage(consoleText: string): ObservationMessage | null {
  if (!consoleText.startsWith(OBSERVATION_MESSAGE_PREFIX)) return null
  try {
    return JSON.parse(consoleText.slice(OBSERVATION_MESSAGE_PREFIX.length)) as ObservationMessage
  } catch {
    return null
  }
}

// The observation is drawn inside the guest page so screenshots and visual
// browser inspection see the same mark as the user. Completing a stroke leaves
// the SVG in place but makes it click-through so the page remains usable.
export const START_OBSERVATION_SCRIPT = `
(() => {
  const PREFIX = '${OBSERVATION_MESSAGE_PREFIX}';
  const ROOT_ID = '__originate-observation-layer';
  const send = (payload) => console.log(PREFIX + JSON.stringify(payload));
  const existing = document.getElementById(ROOT_ID);
  if (existing) existing.remove();

  const root = document.createElement('div');
  root.id = ROOT_ID;
  root.setAttribute('data-originate-observation', 'drawing');
  root.style.cssText = 'all:initial;position:fixed;inset:0;z-index:2147483647;display:block;cursor:crosshair;pointer-events:auto;touch-action:none;user-select:none;';

  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('width', '100%');
  svg.setAttribute('height', '100%');
  svg.setAttribute('viewBox', '0 0 ' + window.innerWidth + ' ' + window.innerHeight);
  svg.style.cssText = 'all:initial;position:absolute;inset:0;width:100%;height:100%;display:block;overflow:visible;pointer-events:none;';

  const outline = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  const mark = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  for (const path of [outline, mark]) {
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('stroke-linejoin', 'round');
  }
  outline.setAttribute('stroke', 'rgba(9,11,10,.92)');
  outline.setAttribute('stroke-width', '10');
  mark.setAttribute('stroke', '#c6eb52');
  mark.setAttribute('stroke-width', '6');
  svg.append(outline, mark);

  const hint = document.createElement('div');
  hint.textContent = 'Draw around what you want me to see · Esc cancels';
  hint.style.cssText = 'all:initial;position:absolute;left:50%;top:14px;transform:translateX(-50%);box-sizing:border-box;padding:8px 12px;border:1px solid rgba(255,255,255,.18);border-radius:7px;background:rgba(9,11,10,.92);box-shadow:0 12px 30px rgba(0,0,0,.3);color:#fff;font:600 12px/1.2 ui-sans-serif,system-ui,-apple-system,sans-serif;white-space:nowrap;pointer-events:none;';
  root.append(svg, hint);
  document.documentElement.appendChild(root);

  const points = [];
  let pointerId = null;

  const updatePath = () => {
    const d = points.map((point, index) => (index === 0 ? 'M ' : 'L ') + point.x + ' ' + point.y).join(' ');
    outline.setAttribute('d', d);
    mark.setAttribute('d', d);
  };

  const cancel = () => {
    root.remove();
    document.removeEventListener('keydown', onKeyDown, true);
    send({ type: 'cancelled' });
  };

  const onKeyDown = (event) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopImmediatePropagation();
    cancel();
  };

  root.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || pointerId !== null) return;
    pointerId = event.pointerId;
    root.setPointerCapture(pointerId);
    points.push({ x: event.clientX, y: event.clientY });
    updatePath();
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);

  root.addEventListener('pointermove', (event) => {
    if (event.pointerId !== pointerId) return;
    const previous = points[points.length - 1];
    if (!previous || Math.hypot(event.clientX - previous.x, event.clientY - previous.y) >= 2) {
      points.push({ x: event.clientX, y: event.clientY });
      updatePath();
    }
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);

  const complete = (event) => {
    if (event.pointerId !== pointerId) return;
    pointerId = null;
    if (points.length < 2) return cancel();
    root.setAttribute('data-originate-observation', 'complete');
    root.style.pointerEvents = 'none';
    root.style.cursor = 'default';
    hint.remove();
    document.removeEventListener('keydown', onKeyDown, true);
    send({
      type: 'complete',
      points,
      page: location.href,
      title: document.title,
      viewport: { width: window.innerWidth, height: window.innerHeight }
    });
    event.preventDefault();
    event.stopImmediatePropagation();
  };

  root.addEventListener('pointerup', complete, true);
  root.addEventListener('pointercancel', complete, true);
  document.addEventListener('keydown', onKeyDown, true);
})();
`

export const CANCEL_OBSERVATION_SCRIPT = `
(() => {
  const root = document.getElementById('__originate-observation-layer');
  if (root && root.getAttribute('data-originate-observation') === 'drawing') root.remove();
})();
`
