import { SamplerGUI } from './sampler_gui.js';

const API_ENDPOINT = 'http://localhost:3000/api/presets';
const BASE_PRESET_URI = 'http://localhost:3000/presets';

let presets = [];
let presetMenusContainer = null;
let currentGUI = null;

async function fetchPresets() {
  try {
    const res = await fetch(API_ENDPOINT);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    presets = await res.json();
    return presets;
  } catch (err) {
    console.error('Failed to fetch presets:', err);
    presets = [];
    return [];
  }
}

function buildMenusByCategory() {
  if (!presetMenusContainer) return;
  presetMenusContainer.innerHTML = '';

  const categories = {};
  presets.forEach((p, idx) => {
    const cat = p.type || 'Uncategorized';
    if (!categories[cat]) categories[cat] = [];
    categories[cat].push({ preset: p, index: idx });
  });

  for (const [cat, items] of Object.entries(categories)) {
    const wrapper = document.createElement('div');
    wrapper.className = 'preset-category';

    const label = document.createElement('label');
    label.textContent = cat;
    label.style.fontWeight = '600';
    label.style.marginRight = '8px';
    wrapper.appendChild(label);

    const select = document.createElement('select');
    select.className = 'preset-select';

    const defaultOpt = document.createElement('option');
    defaultOpt.value = '';
    defaultOpt.text = `Sélectionner un preset`;
    defaultOpt.disabled = true;
    defaultOpt.selected = true;
    select.appendChild(defaultOpt);

    items.forEach(({ preset, index }) => {
      const opt = document.createElement('option');
      opt.value = index;
      opt.text = preset.name || `Preset ${index}`;
      select.appendChild(opt);
    });

    select.addEventListener('change', () => onPresetSelected(select.value));

    wrapper.appendChild(select);
    presetMenusContainer.appendChild(wrapper);
  }
}

function onPresetSelected(index) {
  const i = Number(index);
  const preset = presets[i];
  if (!preset) return console.warn('Preset not found for index', i);

  // Build sample list compatible with SamplerGUI: [{name, url}, ...]
  const samples = (preset.samples || []).map(s => ({ name: s.name || s.url.split('/').pop(), url: encodeURI(`${BASE_PRESET_URI}/${s.url}`) }));

  // If a GUI exists, clear the grid to avoid duplicate pads
  const grid = document.getElementById('grid');
  if (grid) grid.innerHTML = '';

  // create new GUI instance
  currentGUI = new SamplerGUI(samples);
  currentGUI.init();
}

export async function initPresetsUI() {
  presetMenusContainer = document.getElementById('presetMenus');
  if (!presetMenusContainer) {
    console.warn('No #presetMenus container found');
    return;
  }

  // Create an empty GUI first so the 4x4 pad grid is present immediately
  // (pads will be empty/disabled). This makes the UI stable and allows the
  // user to see the pad layout before choosing a preset.
  try {
    if (!currentGUI) {
      currentGUI = new SamplerGUI([]);
      currentGUI.init();
      if (currentGUI.globalStatus) currentGUI.globalStatus.textContent = 'Aucun preset sélectionné';
    }
  } catch (e) {
    console.warn('Failed to create empty SamplerGUI', e);
  }
  await fetchPresets();


  // Now build the preset menus so the user can choose another preset.
  buildMenusByCategory();
}
