// STRIKE 3D — map select screen: one card per registered map (real in-game preview shot,
// city + country, mode, description, Play button). Choosing a card navigates to ?map=<id>.
import { listMaps } from './maps/index.js';

function pick(id) {
  const url = new URL(location.href);
  url.search = '';
  url.searchParams.set('map', id);
  location.href = url.toString();
}

function makeCard(m) {
  const card = document.createElement('article');
  card.className = 'map-card';
  card.dataset.map = m.id;
  card.tabIndex = 0;
  card.innerHTML = `
    <div class="map-thumb" style="--palette:${m.palette || '#33414f'}">
      <img src="${m.preview}" alt="${m.cityEn || m.id} preview" loading="eager" onerror="this.style.display='none'">
      <span class="map-flag">${m.flag || ''}</span>
    </div>
    <div class="map-body">
      <h2>${m.city}<span class="en">${m.cityEn || ''}</span></h2>
      <div class="map-sub">${[m.country, m.countryEn].filter(Boolean).join(' · ')} — ${m.mode || ''}</div>
      <p>${m.description || ''}</p>
      <button class="map-play" type="button">العب · Play</button>
    </div>`;
  card.querySelector('button').addEventListener('click', (e) => {
    e.stopPropagation();
    pick(m.id);
  });
  card.addEventListener('click', () => pick(m.id));
  card.addEventListener('keydown', (e) => { if (e.key === 'Enter') pick(m.id); });
  return card;
}

export function initMapSelect() {
  const root = document.getElementById('map-select');
  const overlay = document.getElementById('overlay');
  if (!root) return;
  if (overlay) overlay.style.display = 'none';
  const grid = root.querySelector('.cards');
  grid.innerHTML = '';
  for (const m of listMaps()) grid.appendChild(makeCard(m));
  root.style.display = 'flex';
}
