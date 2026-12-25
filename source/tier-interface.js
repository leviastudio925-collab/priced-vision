const referenceWindows = /* REFERENCE_WINDOWS */ [];

export function createTierInterface(changeTier) {
  const controls = document.querySelector('#city-modes');
  const layer = document.querySelector('#street-ads');
  const hudObstacles = [...document.querySelectorAll('#identity,#walk-controls,#now-playing')];
  const buttons = [...controls.querySelectorAll('button')];
  const windows = new Map();
  const slots = [[.02,.05],[.5,.04],[.98,.05],[.05,.37],[.36,.33],[.65,.33],[.96,.37],
    [.02,.67],[.31,.66],[.69,.62],[.98,.67],[.05,.98],[.36,.96],[.65,.96],[.97,.98]];
  const random = (min, max) => min + Math.random() * (max - min);
  let tier, active = false, sequence = 0;
  let lastFrame = null, movingTime = 0, idleTime = 0, clock = 0;
  let wave = -1, due = 0, queued = [];

  function updateVisibility() {
    const visible = active && tier === 'free';
    layer.hidden = !visible;
  }

  const previousScales = new Map();
  function nextScale(sample) {
    const previous = previousScales.get(sample);
    // Sample uniformly outside a small band around the last size of this artwork.
    const low = .46;
    const start = previous === undefined ? 1 : Math.max(low, previous - .15);
    const end = previous === undefined ? 1 : Math.min(1, previous + .15);
    const draw = random(low, start + (1 - end));
    const scale = draw < start ? draw : end + draw - start;
    previousScales.set(sample, scale);
    return scale;
  }

  function layout(obstacles) {
    const {left, top, width, height} = layer.getBoundingClientRect();
    obstacles = obstacles.concat(hudObstacles.filter(el => el.offsetWidth).map(el => el.getBoundingClientRect()));
    const mobile = window.innerWidth <= 620;
    const maxWidth = width * (mobile ? .57 : .37);
    const maxHeight = height * (mobile ? .49 : .56);
    function originalWidth(sample) {
      return Math.min(sample.width, maxWidth, maxHeight * sample.width / sample.height);
    }
    const meanArea = referenceWindows.reduce((sum, sample) =>
      sum + originalWidth(sample) ** 2 * sample.height / sample.width, 0) / referenceWindows.length;
    const occupied = new Set();
    for (const popup of windows.values()) {
      const {card, sample} = popup;
      const ratio = sample.width / sample.height;
      const w = Math.min(originalWidth(sample), Math.sqrt(meanArea * ratio)) * popup.scale;
      if (popup.width !== w) {
        card.style.setProperty('--ad-width', w + 'px');
        popup.width = w;
      }
      const h = w / ratio;
      const ordered = slots.map((_, i) => i).sort((a, b) => {
        if (a === popup.slot) return -1;
        if (b === popup.slot) return 1;
        return popup.farFrom ? gap(slots[b], popup.farFrom) - gap(slots[a], popup.farFrom)
          : gap(slots[a], popup.preferred) - gap(slots[b], popup.preferred);
      });
      const spot = ordered.find(i => {
        if (occupied.has(i)) return false;
        const [x, y] = slots[i];
        const l = left + 6 + x * (width - w - 12);
        const t = top + 6 + y * Math.max(0, height - h - 12);
        return obstacles.every(box => l + w + 18 < box.left || l - 18 > box.right ||
          t + h + 18 < box.top || t - 18 > box.bottom);
      });
      card.hidden = spot === undefined;
      if (popup.slot === spot) {
        if (spot !== undefined) occupied.add(spot);
        continue;
      }
      popup.slot = spot;
      if (spot === undefined) continue;
      const [x, y] = slots[spot];
      card.style.setProperty('--x', x);
      card.style.setProperty('--y', y);
      occupied.add(spot);
    }
  }

  function gap([ax, ay], [bx, by]) {
    return (ax-bx)**2 + (ay-by)**2;
  }

  function spawn(pair) {
    if (windows.size >= (window.innerWidth <= 620 ? 10 : 12)) {
      dismiss(windows.keys().next().value);
    }
    const id = sequence++;
    const sample = referenceWindows[id % referenceWindows.length];
    const card = document.createElement('article');
    card.className = 'street-ad';
    if (id % 3 === 0) card.classList.add('blue-print');
    card.hidden = true;
    card.dataset.reference = String(id);
    const preferred = slots[Math.floor(Math.random() * slots.length)];
    card.style.setProperty('--drift', `${(id % 3 - 1) * 3}px`);
    card.style.setProperty('--phase', `-${(id % 7) / 4}s`);
    card.style.setProperty('--ratio', sample.width / sample.height);
    const image = document.createElement('img');
    image.src = sample.src;
    image.alt = '';
    image.draggable = false;
    const close = document.createElement('button');
    close.type = 'button';
    close.setAttribute('aria-label', 'Close ad');
    close.style.left = `${sample.x * 100}%`;
    close.style.top = `${sample.y * 100}%`;
    close.addEventListener('click', () => dismiss(id));
    card.append(image, close);
    windows.set(id, {card, sample, scale: nextScale(sample), preferred, farFrom: pair && slots[pair.slot]});
    layer.append(card);
    return windows.get(id);
  }

  function dismiss(id) {
    const popup = windows.get(id);
    if (!popup) return;
    const hadFocus = popup.card.contains(document.activeElement);
    popup.card.remove();
    windows.delete(id);
    if (hadFocus) document.querySelector('#world').focus({preventScroll:true});
  }

  function advanceWave(projectSigns) {
    switch (wave) {
      case 0:
        spawn();
        due = clock + 1000;
        break;
      case 1:
        for (let i = 0; i < 3; i++) spawn();
        due = clock + random(2000, 3000);
        break;
      case 2: {
        const first = spawn();
        layout(projectSigns());
        spawn(first);
        due = clock + random(1000, 2000);
        break;
      }
      case 3: {
        let at = clock;
        const size = Math.random() < .5 ? 3 : 4;
        for (let i = 0; i < size; i++) {
          queued.push(at);
          at += random(170, 430);
        }
        due = at + random(3300, 5000);
        break;
      }
    }
    wave = (wave + 1) % 4;
  }

  for (const button of buttons) {
    button.addEventListener('click', event => {
      changeTier(button.dataset.cityTier);
      if (event.detail) button.blur();
    });
  }

  window.addEventListener('keydown', event => {
    if (event.code !== 'KeyX' || event.repeat || event.ctrlKey || event.metaKey || event.altKey || layer.hidden) return;
    const latest = [...windows].reverse().find(([, popup]) => !popup.card.hidden);
    if (latest) {
      event.preventDefault();
      dismiss(latest[0]);
    }
  });

  return {
    pending(next) {
      if(next===tier)delete document.documentElement.dataset.cityPending;
      else document.documentElement.dataset.cityPending=next;
    },
    setTier(next) {
      delete document.documentElement.dataset.cityPending;
      if (tier === next) return;
      tier = next;
      document.documentElement.dataset.cityTier = tier;
      for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset.cityTier === tier));
      layer.replaceChildren();
      windows.clear();
      movingTime = idleTime = clock = due = 0;
      wave = -1;
      queued = [];
      updateVisibility();
    },
    update(ms, firstPerson, moved, projectSigns) {
      const elapsed = lastFrame === null ? 0 : Math.min(ms - lastFrame, 250);
      lastFrame = ms;
      if (active !== firstPerson) {
        active = firstPerson;
        updateVisibility();
      }
      if (layer.hidden || document.hidden) return;

      clock += elapsed;
      if (wave === -1) {
        if (moved > .005) movingTime += elapsed;
        else idleTime += elapsed;
        if (Math.max(movingTime, idleTime) < 3000) return;
        wave = 0;
      }
      if (clock >= due) advanceWave(projectSigns);
      while (queued.length && clock >= queued[0]) {
        queued.shift();
        spawn();
      }
      if (windows.size) layout(projectSigns());
    }
  };
}
