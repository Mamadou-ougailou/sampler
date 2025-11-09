import {initPresetsUI  } from './presets_ui.js';

// If this module is loaded directly, auto-init
window.onload = () => initPresetsUI().catch(()=>{});