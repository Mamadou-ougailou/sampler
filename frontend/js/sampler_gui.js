import { SamplerEngine } from './sampler_engine.js';
import WaveformDrawer from './waveformdrawer.js';
import TrimbarsDrawer from './trimbarsdrawer.js';
export class SamplerGUI {
	constructor(samplesInput = [], opts = {}){
		this.SAMPLES_INPUT = samplesInput;
		this.engine = null;
		this.slotEls = [];
		this.ORDER = [12,13,14,15, 8,9,10,11, 4,5,6,7, 0,1,2,3];
		this.BASE_NOTE = 36; // C2
		this.opts = opts || {};

		// DOM ids / selectors (can be overridden via opts)
		this.ids = Object.assign({
			grid: 'grid',
			btnAll: 'btnAll',
			waveformCanvas: 'waveformCanvas',
			globalStatus: 'globalStatus',
			midiEnableBtn: 'midiEnableBtn',
			midiInput: 'midiInput',
			midiStatus: 'midiStatus',
			btnHeadless: 'btnHeadless',
			headlessStatus: 'headlessStatus',
			headlessLog: 'headlessLog',
			midiEnableBtnHL: 'midiEnableBtnHL',
			midiInputHL: 'midiInputHL',
			btnHeadlessMIDI: 'btnHeadlessMIDI',
			headlessMIDIStatus: 'headlessMIDIStatus',
			headlessMIDILog: 'headlessMIDILog'
		}, this.opts.ids || {});
	}

	init(){
		if (typeof window === 'undefined' || !document) throw new Error('SamplerGUI requires a DOM');
		// resolve DOM nodes
		this.grid = document.getElementById(this.ids.grid);
		this.btnAll = document.getElementById(this.ids.btnAll);
		this.globalStatus = document.getElementById(this.ids.globalStatus);

		// midi / headless elements
		this.midiEnableBtn = document.getElementById(this.ids.midiEnableBtn);
		this.midiInputSel  = document.getElementById(this.ids.midiInput);
		this.midiStatus    = document.getElementById(this.ids.midiStatus);
		this.btnHeadless = document.getElementById(this.ids.btnHeadless);
		this.headlessStatus = document.getElementById(this.ids.headlessStatus);
		this.headlessLog = document.getElementById(this.ids.headlessLog);

		this.midiEnableBtnHL   = document.getElementById(this.ids.midiEnableBtnHL);
		this.midiInputSelHL    = document.getElementById(this.ids.midiInputHL);
		this.btnHeadlessMIDI   = document.getElementById(this.ids.btnHeadlessMIDI);
		this.headlessMIDIStatus= document.getElementById(this.ids.headlessMIDIStatus);
		this.headlessMIDILog   = document.getElementById(this.ids.headlessMIDILog);

		// create engine
		const EngineCtor = (typeof SamplerEngine !== 'undefined') ? SamplerEngine : (window && window.SamplerEngine);
		if (!EngineCtor) throw new Error('SamplerEngine not found (expected global SamplerEngine)');

		this.engine = new EngineCtor(this.SAMPLES_INPUT, {
			audioContext: this.opts.audioContext || null,
			onStatus: (i, s) => this._onStatus(i, s),
			onProgress: (i, r, t) => this._onProgress(i, r, t),
			onReady: (i, dur) => this._onReady(i, dur),
			onPlay: (i) => this._onPlay(i),
			onError: (i, e) => this._onError(i, e)
		});

		// build pads
		this._buildPads();

		// wire controls
		if (this.btnAll) this.btnAll.addEventListener('click', () => this._onLoadAllClick());
		if (this.midiEnableBtn) this.midiEnableBtn.addEventListener('click', () => this._onMidiEnableClick());
		if (this.midiInputSel) this.midiInputSel.addEventListener('change', () => this._bindSelectedInputGUI());

		if (this.btnHeadless) this.btnHeadless.addEventListener('click', () => this._onHeadlessClick());

		if (this.midiEnableBtnHL) this.midiEnableBtnHL.addEventListener('click', () => this._onMidiEnableHLClick());
		if (this.btnHeadlessMIDI) this.btnHeadlessMIDI.addEventListener('click', () => this._onHeadlessMIDIStart());

		// midi state holders
		this.midiAccessGUI = null; this.currentInputGUI = null;
		this.midiAccessHL = null; this.currentInputHL = null;

		// waveform drawer
		this.waveformCanvas = document.getElementById(this.ids.waveformCanvas);
		this.waveformDrawer = null;
		this.trimbarsDrawer = null;
		this._bound_onCanvasMouseMove = (ev) => this._onCanvasMouseMove(ev);
		this._bound_onCanvasMouseDown = (ev) => this._onCanvasMouseDown(ev);
		this._bound_onCanvasMouseUp = (ev) => this._onCanvasMouseUp(ev);

		if (this.waveformCanvas) {
			this.waveformCanvas.addEventListener('mousemove', this._bound_onCanvasMouseMove);
			this.waveformCanvas.addEventListener('mousedown', this._bound_onCanvasMouseDown);
			window.addEventListener('mouseup', this._bound_onCanvasMouseUp);
		}
	}

	// ======= pad building & callbacks
	_buildPads(){
		const slots = this.engine.getSlots();
		this.slotEls = Array.from({length: slots.length});
		slots.forEach((sample, i) => {
			const pad = document.createElement('button');
			pad.type = 'button';
			pad.className = 'pad' + (sample ? '' : ' empty');
			pad.disabled = !sample;

			const label = document.createElement('div'); label.className = 'label'; label.textContent = sample ? (sample.name || 'Samp') : '—'; pad.appendChild(label);
			const sub = document.createElement('div'); sub.className = 'sub'; sub.textContent = sample ? 'En attente' : ''; pad.appendChild(sub);

			if (sample){
				const prog = document.createElement('div'); prog.className = 'prog';
				const bar  = document.createElement('div'); bar.className = 'bar';
				prog.appendChild(bar); pad.appendChild(prog);

				pad.addEventListener('click', async () => { 
					// play honoring trims
					try { this._playWithTrim(i); } catch(e){ console.error('Play error', e); }
					// draw waveform for this pad (load+decode if necessary)
					try { await this._drawWaveForIndex(i); } catch(e){ console.error('Error drawing waveform on click', e); }
				});
				this.slotEls[i] = { pad, sub, bar };
			}

			if (this.grid) this.grid.appendChild(pad);
		});
	}

	_onStatus(i, {phase, message}){
		const els = this.slotEls[i]; if (!els) return;
		if (phase === 'connect') { els.sub.textContent = 'Connexion…'; els.bar.style.width = '0%'; }
		else if (phase === 'ready') { els.sub.textContent = message || 'Prêt'; els.pad.classList.add('ready'); els.pad.disabled = false; }
		else if (phase === 'error') { els.sub.textContent = 'Erreur: ' + (message || ''); }
	}
	_onProgress(i, recvd, total){
		const els = this.slotEls[i]; if (!els) return;
		if (total && total > 0){
			const pct = Math.max(0, Math.min(100, Math.floor(recvd/total*100)));
			els.bar.style.width = pct + '%';
			els.sub.textContent = `${this._niceBytes(recvd)} / ${this._niceBytes(total)} (${pct}%)`;
		} else {
			const pct = Math.min(95, Math.floor(Math.log10((recvd||0)+10)*25));
			els.bar.style.width = pct + '%';
			els.sub.textContent = `${this._niceBytes(recvd)} reçus…`;
		}
	}
	_onReady(i, dur){ /* currently unused additional hook */ }
	_onReady(i, dur){
		// draw waveform for this slot if canvas present and buffer available
		try{
			if (!this.waveformCanvas) return;
			const st = this.engine.getState(i);
			if (!st || !st.buffer) return;
			// ensure canvas pixel size matches display for crispness
			const ratio = window.devicePixelRatio || 1;
			const cssW = this.waveformCanvas.clientWidth;
			const cssH = this.waveformCanvas.clientHeight || 120;
			this.waveformCanvas.width = Math.floor(cssW * ratio);
			this.waveformCanvas.height = Math.floor(cssH * ratio);
			this.waveformCanvas.style.width = cssW + 'px';
			this.waveformCanvas.style.height = cssH + 'px';
			// create drawer and draw
			this.waveformDrawer = new WaveformDrawer();
			this.waveformDrawer.init(st.buffer, this.waveformCanvas, '#66f', /*sampleStep*/ undefined);
			// draw full height
			this.waveformDrawer.drawWave(0, this.waveformCanvas.height);
		} catch (e) { console.error('Waveform draw failed', e); }
	}

	async _drawWaveForIndex(i){
		if (!this.waveformCanvas) return;
		const st = this.engine.getState(i);
		if (!st) return;
		if (!st.buffer){
			// trigger loading/decoding for this slot if not already done
			await this.engine.loadAndDecode(i);
		}
		const buf = this.engine.getState(i)?.buffer;
		if (!buf) return;
		try{
			const ratio = window.devicePixelRatio || 1;
			const cssW = this.waveformCanvas.clientWidth;
			const cssH = this.waveformCanvas.clientHeight || 120;
			this.waveformCanvas.width = Math.floor(cssW * ratio);
			this.waveformCanvas.height = Math.floor(cssH * ratio);
			this.waveformCanvas.style.width = cssW + 'px';
			this.waveformCanvas.style.height = cssH + 'px';
			this.waveformDrawer = new WaveformDrawer();
			this.waveformDrawer.init(buf, this.waveformCanvas, '#66f', undefined);
			this.waveformDrawer.drawWave(0, this.waveformCanvas.height);
			// create trimbars overlay for this buffer (in pixel coords)
			const existingTrim = (this.engine.getState(i) && this.engine.getState(i).trim) || { start:0, end:1 };
			const leftX = Math.round(existingTrim.start * this.waveformCanvas.width);
			const rightX = Math.round(existingTrim.end * this.waveformCanvas.width);
			this.trimbarsDrawer = new TrimbarsDrawer(this.waveformCanvas, leftX, rightX);
			this.currentWavePadIndex = i;
			this.trimbarsDrawer.draw();
		} catch(e){ console.error('Waveform draw failed', e); }
	}

	_onCanvasMouseMove(ev){
		if (!this.trimbarsDrawer || !this.waveformCanvas) return;
		const rect = this.waveformCanvas.getBoundingClientRect();
		const x = (ev.clientX - rect.left) * (this.waveformCanvas.width / rect.width);
		const y = (ev.clientY - rect.top) * (this.waveformCanvas.height / rect.height);
		this.trimbarsDrawer.highLightTrimBarsWhenClose({x, y});
		if (this.trimbarsDrawer.leftTrimBar.dragged || this.trimbarsDrawer.rightTrimBar.dragged) {
			this.trimbarsDrawer.moveTrimBars({x, y});
		}
		// redraw waveform then trimbars
		if (this.waveformDrawer) {
			// clear canvas and redraw waveform (we rely on waveformDrawer.peaks)
			const ctx = this.waveformCanvas.getContext('2d');
			ctx.clearRect(0,0,this.waveformCanvas.width,this.waveformCanvas.height);
			this.waveformDrawer.drawWave(0, this.waveformCanvas.height);
		}
		this.trimbarsDrawer.draw();
	}

	_onCanvasMouseDown(ev){
		if (!this.trimbarsDrawer || !this.waveformCanvas) return;
		const rect = this.waveformCanvas.getBoundingClientRect();
		const x = (ev.clientX - rect.left) * (this.waveformCanvas.width / rect.width);
		const y = (ev.clientY - rect.top) * (this.waveformCanvas.height / rect.height);
		this.trimbarsDrawer.highLightTrimBarsWhenClose({x, y});
		this.trimbarsDrawer.startDrag();
	}

	// Play a slot taking into account stored trim values.
	// Accept an optional engine instance (defaults to this.engine) so
	// headless/MIDI callers can reuse the same logic with their engine.
	_playWithTrim(i, engineInstance = this.engine){
		const eng = engineInstance || this.engine;
		if (!eng) return;
		const st = eng.getState(i);
		if (!st || !st.buffer) {
			// If not loaded yet, just trigger a normal play attempt
			eng.play(i);
			return;
		}
		const dur = st.buffer.duration || 0;
		const trim = st.trim || { start: 0, end: 1 };
		const startSec = Math.max(0, Math.min(dur, trim.start * dur));
		const durationSec = Math.max(0, Math.min(dur - startSec, (trim.end - trim.start) * dur));
		eng.play(i, { start: startSec, duration: durationSec });
	}

	_onCanvasMouseUp(ev){
		if (!this.trimbarsDrawer) return;
		this.trimbarsDrawer.stopDrag();
		// persist trim values per-pad (normalized 0..1)
		try{
			if (typeof this.currentWavePadIndex === 'number' && this.engine && this.engine.state && this.trimbarsDrawer) {
				const left = Math.max(0, Math.min(this.waveformCanvas.width, this.trimbarsDrawer.leftTrimBar.x));
				const right = Math.max(0, Math.min(this.waveformCanvas.width, this.trimbarsDrawer.rightTrimBar.x));
				const start = Math.min(left, right) / this.waveformCanvas.width;
				const end = Math.max(left, right) / this.waveformCanvas.width;
				this.engine.state[this.currentWavePadIndex].trim = { start, end };
				console.log(`Saved trim for pad ${this.currentWavePadIndex}:`, this.engine.state[this.currentWavePadIndex].trim);
			}
		}catch(e){ console.error('Failed to persist trim', e); }
	}
	_onPlay(i){ const els = this.slotEls[i]; if (!els) return; els.pad.classList.add('playing'); setTimeout(()=>els.pad.classList.remove('playing'), 150); }
	_onError(i, err){ console.error('SamplerGUI engine error', i, err); }

	async _onLoadAllClick(){
		if (!this.btnAll) return;
		this.btnAll.disabled = true;
		if (this.globalStatus) this.globalStatus.textContent = 'Chargement…';
		await this.engine.loadAllParallel();
		if (this.globalStatus) { this.globalStatus.textContent = 'OK'; setTimeout(()=>this.globalStatus.textContent='', 1200); }
		this.btnAll.disabled = false;
	}

	_niceBytes(n){ if(!Number.isFinite(n))return ''; const u=['B','KB','MB','GB'];let i=0,v=n;while(v>=1024&&i<u.length-1){v/=1024;i++;}return v.toFixed(v>=10||i===0?0:1)+' '+u[i]; }

	// ======= MIDI (GUI)
	async _onMidiEnableClick(){
		if (!navigator.requestMIDIAccess) { 
			console.debug('MIDI: navigator.requestMIDIAccess not available');
			if (this.midiStatus) this.midiStatus.textContent = 'Web MIDI non supporté.'; 
			return; 
		}
		try{
			this.midiAccessGUI = await navigator.requestMIDIAccess();
			console.debug('MIDI: requestMIDIAccess resolved', this.midiAccessGUI);
			if (this.midiStatus) this.midiStatus.textContent = 'MIDI activé.';
			this._populateInputsGUI();
			if (this.midiInputSel) this.midiInputSel.disabled = false;
			this.midiAccessGUI.onstatechange = () => this._populateInputsGUI();
		}catch(e){ if (this.midiStatus) this.midiStatus.textContent = 'Accès MIDI refusé.'; }
	}

	_populateInputsGUI(){
		if (!this.midiAccessGUI || !this.midiInputSel) return;
		console.debug('MIDI: populating inputs GUI from midiAccess', this.midiAccessGUI.inputs);
		const selectedId = this.midiInputSel.value;
		this.midiInputSel.innerHTML = '';
		// midiAccess.inputs is an iterable of MIDIInput objects
		this.midiAccessGUI.inputs.forEach((input, key) => {
			const opt = document.createElement('option'); opt.value = input.id; opt.textContent = input.name || input.id; this.midiInputSel.appendChild(opt);
		});
		if (!this.midiInputSel.options.length){ this.midiInputSel.innerHTML = '<option>(aucune entrée)</option>'; this.midiInputSel.disabled = true; return; }
		const toSelect = Array.from(this.midiInputSel.options).find(o => o.value === selectedId) || this.midiInputSel.options[0];
		toSelect.selected = true; this._bindSelectedInputGUI();
	}

	_bindSelectedInputGUI(){
		if (!this.midiAccessGUI || !this.midiInputSel) return;
		if (this.currentInputGUI) this.currentInputGUI.onmidimessage = null;
		const id = this.midiInputSel.value;
		const input = Array.from(this.midiAccessGUI.inputs.values()).find(i => i.id === id);
		if (!input) { if (this.midiStatus) this.midiStatus.textContent = 'Entrée MIDI introuvable.'; return; }
		console.debug('MIDI GUI selected input object', input);
		input.onmidimessage = (ev) => {
			const [status, note, velocity] = ev.data, cmd = status & 0xf0;
			console.debug('MIDI GUI message', {status, note, velocity, cmd});
			if (cmd === 0x90 && velocity > 0){ const off = note - this.BASE_NOTE; console.debug('MIDI GUI note -> pad offset', off); if (off < 0 || off > 15) return; this._playWithTrim(this.ORDER[off]); }
		};
		this.currentInputGUI = input;
		if (this.midiStatus) this.midiStatus.textContent = `Entrée: ${input.name || input.id} — mapping C2→pads (GUI)`;
	}

	// ======= HEADLESS (sans GUI)
	async _onHeadlessClick(){
		if (!this.btnHeadless) return;
		this.btnHeadless.disabled = true;
		if (this.headlessStatus) this.headlessStatus.textContent = 'Chargement headless…';
		if (this.headlessLog) this.headlessLog.textContent = '';

		const headless = new (typeof SamplerEngine !== 'undefined' ? SamplerEngine : window.SamplerEngine)(this.SAMPLES_INPUT, {
			audioContext: this.engine.audioCtx || null,
			onStatus: (i, s) => this._appendHeadlessLog(`[Pad ${i}] ${s.phase}: ${s.message||''}`),
			onProgress: (i, r, t) => this._appendHeadlessLog(`[Pad ${i}] ${r}${t?'/'+t:''} octets`),
			onReady: (i, dur) => { this._appendHeadlessLog(`[Pad ${i}] READY, duration=${dur.toFixed(3)}s`); if (!headless._playedOnce) { headless._playedOnce = true; try { this._playWithTrim(i, headless); this._appendHeadlessLog(`[Pad ${i}] PLAY (headless, with trim)`); } catch(e) { this._appendHeadlessLog(`[Pad ${i}] PLAY ERROR: ${e.message||e}`); } } },
			onError: (i, err) => this._appendHeadlessLog(`[Pad ${i}] ERROR: ${err.message||err}`)
		});

		await headless.loadAllParallel();
		if (this.headlessStatus) this.headlessStatus.textContent = 'Terminé (headless)';
		setTimeout(()=> this.headlessStatus && (this.headlessStatus.textContent=''), 1500);
		this.btnHeadless.disabled = false;
	}
	_appendHeadlessLog(s){ if (!this.headlessLog) return; this.headlessLog.textContent += s + '\n'; this.headlessLog.scrollTop = this.headlessLog.scrollHeight; }

	// ======= HEADLESS + MIDI (sans pads)
	async _onMidiEnableHLClick(){
		if (!navigator.requestMIDIAccess) { if (this.headlessMIDIStatus) this.headlessMIDIStatus.textContent = 'Web MIDI non supporté.'; return; }
		try{
			this.midiAccessHL = await navigator.requestMIDIAccess();
			if (this.headlessMIDIStatus) this.headlessMIDIStatus.textContent = 'MIDI activé.';
			this._populateInputsHL();
			if (this.midiInputSelHL) this.midiInputSelHL.disabled = false;
			if (this.btnHeadlessMIDI) this.btnHeadlessMIDI.disabled = false;
			this.midiAccessHL.onstatechange = () => this._populateInputsHL();
		}catch(e){ if (this.headlessMIDIStatus) this.headlessMIDIStatus.textContent = 'Accès MIDI refusé.'; }
	}
	_populateInputsHL(){
		if (!this.midiAccessHL || !this.midiInputSelHL) return;
		const selectedId = this.midiInputSelHL.value;
		this.midiInputSelHL.innerHTML = '';
		this.midiAccessHL.inputs.forEach(input => { const opt = document.createElement('option'); opt.value = input.id; opt.textContent = input.name || input.id; this.midiInputSelHL.appendChild(opt); });
		if (!this.midiInputSelHL.options.length){ this.midiInputSelHL.innerHTML = '<option>(aucune entrée)</option>'; this.midiInputSelHL.disabled = true; this.btnHeadlessMIDI && (this.btnHeadlessMIDI.disabled = true); return; }
		const toSelect = Array.from(this.midiInputSelHL.options).find(o => o.value === selectedId) || this.midiInputSelHL.options[0]; toSelect.selected = true;
	}

	async _onHeadlessMIDIStart(){
		if (!this.btnHeadlessMIDI) return;
		this.btnHeadlessMIDI.disabled = true;
		if (this.headlessMIDIStatus) this.headlessMIDIStatus.textContent = 'Chargement headless + MIDI…';
		if (this.headlessMIDILog) this.headlessMIDILog.textContent = '';

		const EngineCtor = (typeof SamplerEngine !== 'undefined') ? SamplerEngine : (window && window.SamplerEngine);
		const engineHL = new EngineCtor(this.SAMPLES_INPUT, {
			audioContext: this.engine.audioCtx || null,
			onStatus: (i, s) => this._appendHeadlessMIDILog(`[Pad ${i}] ${s.phase}: ${s.message||''}`),
			onProgress: (i, r, t) => this._appendHeadlessMIDILog(`[Pad ${i}] ${r}${t?'/'+t:''} octets`),
			onReady: (i, dur) => this._appendHeadlessMIDILog(`[Pad ${i}] READY, duration=${dur.toFixed(3)}s`),
			onError: (i, err) => this._appendHeadlessMIDILog(`[Pad ${i}] ERROR: ${err.message||err}`)
		});

		await engineHL.loadAllParallel();
		if (this.headlessMIDIStatus) this.headlessMIDIStatus.textContent = 'Prêt — jouez via votre clavier MIDI (C2→pads)';

		const id = this.midiInputSelHL && this.midiInputSelHL.value;
		const input = this.midiAccessHL && Array.from(this.midiAccessHL.inputs.values()).find(i => i.id === id);
		if (!input){ if (this.headlessMIDIStatus) this.headlessMIDIStatus.textContent = 'Entrée MIDI introuvable.'; this.btnHeadlessMIDI.disabled = false; return; }
		if (this.currentInputHL) this.currentInputHL.onmidimessage = null;
	input.onmidimessage = (ev) => { const [status, note, velocity] = ev.data, cmd = status & 0xf0; console.debug('MIDI HL message', {status, note, velocity, cmd}); if (cmd === 0x90 && velocity > 0){ const off = note - this.BASE_NOTE; console.debug('MIDI HL note -> pad offset', off); if (off < 0 || off > 15) return; this._playWithTrim(this.ORDER[off], engineHL); } };
		this.currentInputHL = input;
		if (this.headlessMIDIStatus) this.headlessMIDIStatus.textContent = `Prêt — MIDI: ${input.name || input.id} (C2→pads)`;
		this.btnHeadlessMIDI.disabled = false;
	}
	_appendHeadlessMIDILog(s){ if (!this.headlessMIDILog) return; this.headlessMIDILog.textContent += s + '\n'; this.headlessMIDILog.scrollTop = this.headlessMIDILog.scrollHeight; }
}