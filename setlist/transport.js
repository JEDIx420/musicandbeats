// The chart owns musical time. Only the audio clock converts it to seconds.
// This page reuses Jam Studio's sample layers, drums and chord voicings, but
// never reads or modifies its four-bar project.
(() => {
  'use strict';
  const clamp = (x, min, max) => Math.max(min, Math.min(max, x));
  const defaults = {
    bpm: 88, meter: '4/4', countIn: true,
    chords: 'velvet', bass: 'pick', style: 'Sustain', line: 'Roots', groove: 'Worship',
    tone: 78, space: 26, swing: 0, levels: { drums: 80, chords: 80, bass: 70 },
    muted: { drums: false, chords: false, bass: false },
  };
  const voiceFor = (part, id) => instruments.some(v =>
    v.id === id && (part === 'bass') === (v.category === 'Bass'));
  function settings(base, changes) {
    const s = { ...base, ...changes };
    s.bpm = clamp(Number(s.bpm) || 88, 30, 240);
    for (const key of ['tone', 'space', 'swing']) s[key] = clamp(Number(s[key]) || 0, 0, 100);
    for (const key of ['levels', 'muted']) s[key] = { ...base[key], ...s[key] };
    if (!Object.hasOwn(grooves, s.groove)) s.groove = 'Worship';
    for (const part of ['chords', 'bass']) {
      if (!voiceFor(part, s[part])) s[part] = defaults[part];
    }
    return s;
  }

  // Resolve against the written running order once. Seeking or looping a
  // chorus must never change which occurrence the musician is hearing.
  function sectionFeel(sections, feel) {
    const byName = new Map();
    const key = name => String(name || '').trim().toLowerCase();
    for (const rule of Array.isArray(feel) ? feel : []) {
      const name = key(rule?.section);
      if (!name) continue;
      if (!byName.has(name)) byName.set(name, {count:0, rules:new Map()});
      byName.get(name).rules.set(rule.occurrence ?? 0, rule);
    }
    return sections.map(section => {
      const group = byName.get(key(section.name));
      if (!group) return {};
      return {...group.rules.get(0), ...group.rules.get(++group.count)};
    });
  }

  function playableRules(sections, feel, steps) {
    if (!feel?.length) return [];
    const rules = sectionFeel(sections, feel);
    for (const rule of rules) {
      // A later meter edit can invalidate an otherwise valid step pattern.
      // Keep the saved chart intact and fall back to the current groove.
      if (!Array.isArray(rule.pattern) || rule.pattern.length !== 4 ||
          !rule.pattern.every(lane => typeof lane === 'string' && lane.length === steps && /^[01]+$/.test(lane)))
        delete rule.pattern;
      if (!Object.hasOwn(grooves, rule.groove)) delete rule.groove;
      for (const part of ['chords','bass']) {
        if (rule[part] !== 'Off' && !voiceFor(part, rule[part])) delete rule[part];
      }
    }
    return rules;
  }

  // Compound time is counted in two dotted-quarter pulses per measure.
  function score(chart, meter, feel) {
    const compound = meter === '6/8';
    const bar = compound ? 2 : meter === '3/4' ? 3 : 4;
    const div = compound ? 6 : 4;
    if (!Number.isInteger(chart.beats) || chart.beats < 0 || chart.beats > 4096 * 64 + 128)
      throw new Error('Check the chart length.');
    const beats = Array.from({ length: chart.beats }, () => ({}));
    const rules = playableRules(chart.sections, feel, bar * div);
    for (const [index, entry] of chart.sections.entries()) {
      const section = {...entry, index};
      for (let b = section.start; b < section.end && b < beats.length; b++) beats[b].section = section;
    }
    for (const event of chart.events) {
      if (!event.chord || !parseChord(event.chord)) continue;
      const notes = { pitches: chordPitches(event.chord), low: bassRoot(event.chord), event };
      for (let b = event.start; b < event.end && b < beats.length; b++) beats[b].notes = notes;
    }
    return { beats, bar, div, compound, meter, rules };
  }

  // A short stereo room on the chord bus. Bass and percussion stay direct.
  function impulse(ctx) {
    const buffer = ctx.createBuffer(2, Math.round(ctx.sampleRate * .8), ctx.sampleRate);
    let seed = 917;
    for (let c = 0; c < 2; c++) {
      const data = buffer.getChannelData(c);
      const start = Math.ceil(.021 * ctx.sampleRate);
      let energy = 0;
      for (let i = start; i < data.length; i++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        const t = (i - start) / ctx.sampleRate;
        data[i] = (seed / 2147483648 - 1) * Math.min(1, t * 60) * Math.exp(-8 * t);
        energy += data[i] ** 2;
      }
      const scale = .8 / Math.sqrt(energy);
      for (let i = start; i < data.length; i++) data[i] *= scale;
      data[Math.floor(ctx.sampleRate * (c ? .016 : .012))] = .42;
      data[Math.floor(ctx.sampleRate * (c ? .024 : .029))] = -.24;
    }
    return buffer;
  }

  function createBand(ctx, settings) {
    const voices = layeredBank(ctx);
    const hit = createClassicDrums(ctx);
    const active = new Map();
    const master = ctx.createDynamicsCompressor();
    master.threshold.value = -9;
    master.knee.value = 10;
    master.ratio.value = 5;
    master.attack.value = .003;
    master.release.value = .14;
    const guard = ctx.createWaveShaper();
    guard.curve = Float32Array.from({ length: 4097 }, (_, i) => {
      const v = i / 2048 - 1;
      return Math.abs(v) <= .68 ? v : Math.sign(v) * (.68 + .22 * Math.tanh((Math.abs(v) - .68) / .22));
    });
    master.connect(guard).connect(ctx.destination);
    const buses = { drums: ctx.createGain(), chords: ctx.createGain(), bass: ctx.createGain() };
    const highs = ctx.createBiquadFilter();
    highs.type = 'highshelf';
    highs.frequency.value = 5600;
    highs.gain.value = -3;
    buses.drums.connect(highs).connect(master);
    buses.bass.connect(master);
    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.Q.value = -2;
    buses.chords.connect(tone).connect(master);
    const send = ctx.createBiquadFilter();
    send.type = 'highpass';
    send.frequency.value = 250;
    send.Q.value = -3;
    tone.connect(send);
    const room = impulse(ctx);
    let wet;
    function resetRoom() {
      if (wet) {
        send.disconnect();
        wet.gain.setTargetAtTime(0, ctx.currentTime, .005);
        const tail = wet;
        setTimeout(() => tail.disconnect(), 70);
      }
      const convolver = ctx.createConvolver();
      convolver.normalize = false;
      convolver.buffer = room;
      wet = ctx.createGain();
      wet.gain.value = settings.space * .0044;
      send.connect(convolver).connect(wet).connect(master);
    }
    function mix(s, initial = false) {
      settings = s;
      const gain = (param, value) => {
        if (initial) param.value = value;
        else param.setTargetAtTime(value, ctx.currentTime, .012);
      };
      gain(tone.frequency, 550 * 30 ** (s.tone / 100));
      gain(wet.gain, s.space * .0044);
      for (const name in buses) {
        gain(buses[name].gain, s.muted[name] ? 0 : clamp(+s.levels[name] || 0, 0, 100) / 100);
      }
    }
    resetRoom();
    mix(settings, true);
    return {
      mix,
      hit(name, t, velocity, count = false) {
        if (!count && settings.muted.drums) return;
        const release = hit(name, t, velocity, count ? master : buses.drums);
        active.set(release, { end: t + .4, part: 'drums' });
      },
      note(part, pitch, t, length, velocity, patch = settings[part]) {
        if (patch === 'Off' || settings.muted[part]) return;
        const release = voices.play(patch, pitch, t, length, velocity, buses[part]);
        active.set(release, { end: t + length + 1.2, part });
      },
      prune(t) {
        for (const [release, voice] of active) if (voice.end < t) active.delete(release);
      },
      // Cut sustained notes on a harmonic change even after a tempo increase.
      change(t, part) {
        for (const [release, voice] of active) {
          if (voice.part === 'drums' || voice.end <= t || (part && voice.part !== part)) continue;
          release(voice.part === 'bass' ? .028 : .105, t);
          voice.end = t + .11;
        }
      },
      silence() {
        if (!active.size) return;
        for (const release of active.keys()) release(.018, ctx.currentTime);
        active.clear();
        resetRoom();
      },
    };
  }

  const parts = ['kick', 'snare', 'hat', 'rim'];
  function drumBeat(band, grid, groove, step, t, level, rule, {intro, ending, autoFill, lastBeat}) {
    if (rule?.drums === 'Off') return;
    const lanes = grooves[groove];
    const light = rule?.drums === 'Light';
    if (light) level *= .72;
    const down = step % grid.div === 0;
    const offset = step % grid.div;
    const customFill = rule?.fill && lastBeat;
    for (let i = 0; i < 4; i++) {
      let play = lanes[i].includes(step);
      if (rule?.pattern) {
        play = rule.pattern[i][step] === '1';
      } else if (grid.compound) {
        // Move the backbeat to pulse two and the hats to compound eighths.
        if (i === 1) play = step === 6 || (step === 11 && lanes[i].includes(15));
        else if (i === 2) play = step % (lanes[i].length > 9 ? 1 : 2) === 0;
        else play = lanes[i].some(n => Math.round(n * .75) === step);
      } else if (grid.bar === 3 && i === 1 && step === 8) play = lanes[i].includes(12);
      // A written pattern describes actual hits, even on the final bar.
      // Light preset drums leave space with a cross-stick instead of a snare.
      let part = parts[i];
      if (!rule?.pattern) {
        if (light) {
          if (i === 1) part = 'rim';
          play &&= down && i !== 3;
        } else if (!rule?.drums) {
          if (ending) play = step === 0 && i === 0;
          else if (intro && i === 1) play = false;
        }
      }
      if (customFill) {
        if (i === 1 && offset === 2) play = true;
        if (i === 3 && offset === grid.div - (grid.compound ? 2 : 1)) play = true;
      }
      if (play) {
        const velocity = i === 2 ? (down ? .82 : .53) : step === 0 ? .98 : down ? .88 : .72;
        band.hit(part, t, velocity * level);
      }
    }
    if (autoFill && rule?.fill == null && !rule?.pattern && !light && !ending &&
        step === grid.div * grid.bar - 2) band.hit('rim', t, .63 * level);
  }

  // Both live and offline playback pass through this one arrangement. Chord
  // lengths, rests and slash bass changes stay independent of the drum grid.
  function schedule(band, grid, s, tick, time, force = false, revoice) {
    const { beats, div, bar } = grid;
    const beat = Math.floor(tick / div);
    const offset = tick - beat * div;
    if (beat < 0) {
      if (!offset) {
        band.hit('rim', time, beat % bar ? .65 : 1, true);
        if (!(beat % bar)) band.hit('hat', time, .5, true);
      }
      return;
    }
    const { section, notes } = beats[beat];
    const rule = grid.rules[section?.index];
    const first = section?.start ?? 0, end = section?.end ?? beats.length;
    const name = section?.name || '';
    const step = (beat - first) % bar * div + offset;
    const intro = /intro|prelude/i.test(name);
    const outro = /outro|ending|coda/i.test(name);
    const finalBar = outro && beat - Math.floor(step / div) + bar >= end;
    const lift = /chorus|refrain/i.test(name) ? 1 : .9;
    let energy = intro ? .6 + .31 * (beat - first) / (end - first) : outro ? .78 : lift;
    if (rule?.energy != null || rule?.endEnergy != null) {
      const start = rule.energy ?? (intro ? 60 : outro ? 78 : lift * 100);
      const progress = (tick - first * div) / ((end - first) * div - 1);
      energy = (start + ((rule.endEnergy ?? start) - start) * progress) / 100;
    }
    const dt = 60 / (s.bpm * div);
    const t = time + (step % 2) * (rule?.swing ?? s.swing) * .0045 * dt;
    const lastBeat = end - beat === 1;
    drumBeat(band, grid, rule?.groove ?? s.groove, step, t, energy, rule, {
      intro, ending:finalBar, lastBeat,
      autoFill:lastBeat && !outro && end < beats.length && end - first >= bar * 2,
    });
    const attack = force || step === 0 || (!offset && notes !== beats[beat - 1]?.notes);
    if (attack) band.change(t);
    else if (revoice) for (const part of revoice) band.change(t, part);
    if (!notes) return;
    const chordAttack = attack || revoice?.has('chords');
    const { pitches, low, event } = notes;
    const left = Math.min((Math.min(end, event.end) - beat) * div - offset, bar * div - step);
    const style = rule?.style ?? (finalBar ? 'Sustain' : s.style);
    const accent = (step === 0 ? 1.04 : offset ? .9 : 1) * energy;
    if (style === 'Arp') {
      if (chordAttack || step % 2 === 0) {
        const n = Math.floor(step / 2);
        const cycle = pitches.length * 2 - 2;
        const i = Math.min(n % cycle, cycle - n % cycle);
        band.note('chords', pitches[i], t, dt * Math.min(2.7, left), .94 * accent, rule?.chords);
      }
    } else {
      const strum = style === 'Strum', stabs = style === 'Stabs';
      const up = offset === div - 2;
      const stroke = strum && (up || step === 2 * div || (grid.compound && step === div));
      if (chordAttack || stroke || (stabs && up)) {
        const steps = Math.min(left, stabs ? 1.35 : strum ? up ? 1.45 : div - 2.22 : left);
        const length = Math.max(.035, steps * dt * .98);
        const rolled = strum ? Math.min(.034, dt * .23) : stabs ? .003 : .007;
        const level = (chordAttack ? .83 : stabs ? .75 : .61) * accent * Math.sqrt(3 / pitches.length);
        pitches.forEach((pitch, i) => {
          const spread = (strum && up ? pitches.length - i - 1 : i) * rolled;
          band.note('chords', pitch, t + spread, Math.max(.035, length - spread), level * (1 - i * .026), rule?.chords);
        });
      }
    }
    const off = offset === div - 2;
    const line = rule?.line ?? (finalBar || intro ? 'Roots' : s.line);
    let interval = 0;
    let length = left * .92;
    let play = attack || revoice?.has('bass');
    if (line === 'Octaves') {
      play ||= off;
      interval = off && Math.floor(step / div) % 2 ? 12 : 0;
      length = div * .48;
    } else if (line === 'Pulse') {
      play ||= !offset || step === div * bar - 2;
      length = div * .62;
    } else if (line === 'Pocket') {
      play ||= step === div * 2 || step === bar * div - 2;
      interval = off ? 12 : 0;
      length = off ? 1.5 : div * 1.4;
    }
    if (play) band.note('bass', low + interval, t, dt * Math.min(length, left), (attack ? .91 : .74) * energy, rule?.bass);
  }

  // Offline chunks bound the number of simultaneous Web Audio nodes even
  // for a long song. Pre-roll rebuilds held notes and reverb before each cut.
  async function renderWav(grid, s, progress) {
    const rate = 44100, spb = 60 / s.bpm;
    const beats = grid.beats.length, bar = grid.bar;
    if (!beats) throw new Error('Add chords before exporting.');
    if (beats * spb > 720) throw new Error('For WAV export, shorten the song to 12 minutes or less.');
    const framesAt = beat => Math.round(rate * beat * spb);
    const frames = framesAt(beats) + rate;
    const wav = new ArrayBuffer(44 + 4 * frames);
    const header = new DataView(wav);
    const text = (p, word) => new Uint8Array(wav, p, word.length).set(new TextEncoder().encode(word));
    text(0, 'RIFF');
    header.setUint32(4, wav.byteLength - 8, true);
    text(8, 'WAVEfmt ');
    header.setUint32(16, 16, true);
    header.setUint16(20, 1, true);
    header.setUint16(22, 2, true);
    header.setUint32(24, rate, true);
    header.setUint32(28, 4 * rate, true);
    header.setUint16(32, 4, true);
    header.setUint16(34, 16, true);
    text(36, 'data');
    header.setUint32(40, frames * 4, true);
    const chunk = bar * Math.max(1, Math.floor(12 / spb / bar));
    const warm = bar * (1 + Math.ceil(1.7 / spb / bar));
    const overlap = Math.round(rate * .012);
    const Offline = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext;
    if (!Offline) throw new Error('This browser cannot render WAV audio.');
    for (let start = 0; start < beats; start += chunk) {
      const from = Math.max(start - warm, 0);
      const end = Math.min(start + chunk, beats);
      const first = framesAt(start), last = end === beats ? frames : framesAt(end);
      const ctx = new Offline(2, last - framesAt(from), rate);
      const band = createBand(ctx, s);
      for (let tick = from * grid.div; tick < end * grid.div; tick++) {
        const t = (tick / grid.div - from) * spb;
        if (tick % grid.div === 0) band.prune(t);
        schedule(band, grid, s, tick, t, tick === from * grid.div);
      }
      const rendered = await ctx.startRendering();
      for (let c = 0; c < 2; c++) {
        const samples = rendered.getChannelData(c);
        for (let frame = Math.max(0, first - overlap); frame < last; frame++) {
          const at = 44 + frame * 4 + 2 * c;
          let sample = samples[frame - framesAt(from)];
          if (frame < first) {
            const previous = header.getInt16(at, true) / 32767;
            sample += (previous - sample) * (first - frame) / overlap;
          }
          header.setInt16(at, Math.round(32767 * clamp(sample, -1, 1)), true);
        }
      }
      progress?.(end / beats);
    }
    return wav;
  }

  class StageTransport {
    static sectionFeel(sections, feel) { return sectionFeel(sections, feel); }

    constructor(onCue = () => {}, onEnd = () => {}, onError = console.error) {
      this._cue = onCue;
      this._end = onEnd;
      this._error = onError;
      this._s = defaults;
      this._grid = {beats: [], bar: 4, div: 4};
      this._pos = 0;
      this._pending = [];
      this._revoice = new Set();
      this._timer = null;
    }
    get playing() { return this._timer !== null; }
    get position() {
      if (!this.playing || !this._anchor) return this._pos;
      const { tick, time, interval } = this._anchor;
      const elapsed = clamp((this._heard() - time) / interval, 0, 1);
      return (tick + elapsed) / this._grid.div;
    }
    _heard() {
      // Match lyrics to audio arriving at the physical output when the
      // browser supplies a device timestamp. Never delay the sound itself.
      const ctx = this._ctx;
      const now = ctx.currentTime, stamp = ctx.getOutputTimestamp?.()?.contextTime;
      if (stamp > 0 && stamp <= now && now - stamp < .65) return stamp;
      return now - (ctx.outputLatency || ctx.baseLatency || 0);
    }
    load(chart, options = {}) {
      this._halt();
      this._s = settings(defaults, options);
      this._chart = chart;
      this._grid = score(chart, this._s.meter, this._s.feel);
      this._loop = null;
      this._pos = 0;
      this._fresh = true;
      this._band?.mix(this._s);
    }
    update(changes) {
      const old = this._s, grid = this._grid;
      this._s = settings(this._s, changes);
      this._band?.mix(this._s);
      if (changes.meter && this._chart && grid.meter !== changes.meter) {
        const current = this.position;
        this._grid = score(this._chart, this._s.meter, this._s.feel);
        this.seek(current);
        return;
      } else if (this._chart && Object.hasOwn(changes, 'feel')) {
        const rules = playableRules(this._chart.sections, this._s.feel, grid.bar * grid.div);
        this._grid = { ...grid, rules };
      }
      // Audition changed voices on the next beat. Moving a dynamics slider
      // must never retrigger a sustained chord or disturb an unrelated part.
      if (!this.playing) return;
      const index = grid.beats[Math.floor(this._tick / grid.div)]?.section?.index;
      const before = grid.rules[index], after = this._grid.rules[index];
      const changed = key => (before?.[key] ?? old[key]) !== (after?.[key] ?? this._s[key]);
      for (const part of ['chords', 'bass']) {
        if (changed(part) || changed(part === 'chords' ? 'style' : 'line') ||
            (old.muted[part] && !this._s.muted[part])) this._revoice.add(part);
      }
    }
    play() {
      if (this.playing || !this._grid.beats.length) return;
      try {
        if (!this._ctx) {
          const Audio = globalThis.AudioContext || globalThis.webkitAudioContext;
          this._ctx = new Audio({ latencyHint: 'interactive' });
          this._ctx.onstatechange = () => {
            if (this.playing && this._ctx?.state === 'interrupted') {
              this.pause();
              this._error(new Error('Audio interrupted. Press Play to resume.'));
            }
          };
        }
        const ctx = this._ctx;
        if (ctx.state !== 'running') {
          ctx.resume().catch(error => {
            if (this._ctx === ctx && this.playing) this._fail(error);
          });
        }
        if (!this._band) this._band = createBand(ctx, this._s);
        const { beats, bar, div } = this._grid;
        if (this._pos >= beats.length) {
          this._pos = 0;
          this._fresh = true;
        }
        if (this._fresh && this._pos === 0) {
          this._pos = -bar * clamp(Math.round(+this._s.countIn) || 0, 0, 4);
        }
        this._fresh = false;
        this._tick = Math.round(this._pos * div);
        this._next = ctx.currentTime + .027;
        this._attack = true;
        this._timer = setInterval(() => this._pump(), 18);
        this._pump();
      } catch (error) {
        this._fail(error);
      }
    }
    _fail(error) {
      this._halt();
      this._pos = Math.max(0, this._pos);
      this._error(error);
    }
    _halt() {
      clearInterval(this._timer);
      this._timer = null;
      this._anchor = null;
      this._pending.length = 0;
      this._revoice.clear();
      this._band?.silence();
    }
    pause() {
      if (!this.playing) return;
      const div = this._grid.div;
      this._pos = Math.max(0, Math.round(this.position * div) / div);
      this._halt();
      this._cue(Math.floor(this._pos));
    }
    stop() {
      this._halt();
      this._loop = null;
      this._pos = 0;
      this._fresh = true;
      this._cue(0);
    }
    seek(beat) {
      const running = this.playing;
      this._halt();
      const last = Math.max(0, this._grid.beats.length - 1);
      this._pos = clamp(Math.floor(Number(beat) || 0), 0, last);
      this._fresh = !running && !this._pos;
      if (this._loop && (this._pos < this._loop.start || this._pos >= this._loop.end))
        this._loop = null;
      if (running) this.play();
      else this._cue(this._pos);
    }
    setLoop(start, end) {
      const size = this._grid.beats.length;
      if (start == null || !Number.isInteger(start) || !Number.isInteger(end) ||
          start < 0 || end <= start || end > size) {
        this._loop = null;
        return;
      }
      this._loop = {start, end};
      if (this.position < start || this.position >= end) this.seek(start);
    }
    _pump() {
      try {
        if (!this.playing) return;
        const now = this._ctx.currentTime;
        const { beats, div } = this._grid;
        const interval = 60 / this._s.bpm / div;
        const loop = this._loop;
        const boundary = (loop?.end ?? beats.length) * div;
        this._band.prune(now);
        // A delayed browser timer must not turn missed beats into a burst.
        if (this._next < now - .015) {
          const missed = Math.ceil((now - this._next) / interval);
          const skipped = loop ? missed : Math.min(missed, boundary - this._tick);
          this._tick += skipped;
          this._next += skipped * interval;
          this._attack = true;
        }
        // The timer just replenishes a rolling queue. Every drum and note
        // receives a precise AudioContext time, including compound subdivisions.
        while (this._next < now + .12) {
          if (this._tick >= boundary) {
            if (!loop) break;
            const length = (loop.end - loop.start) * div;
            this._tick = loop.start * div + (this._tick - boundary) % length;
            this._attack = true;
          }
          const change = this._tick >= 0 && this._tick % div === 0 && this._revoice.size;
          schedule(this._band, this._grid, this._s, this._tick, this._next, this._attack,
            change ? this._revoice : null);
          if (change) this._revoice.clear();
          this._pending.push({ tick: this._tick, time: this._next, interval });
          this._attack = false;
          this._tick++;
          this._next += interval;
        }
        const heard = this._heard();
        let emit = false;
        while (this._pending.length && this._pending[0].time <= heard) {
          const anchor = this._pending.shift();
          if (!this._anchor || anchor.tick % div === 0 ||
              anchor.tick !== this._anchor.tick + 1) emit = true;
          this._anchor = anchor;
          this._pos = anchor.tick / div;
        }
        if (!loop && this._tick >= boundary && heard >= this._next) {
          clearInterval(this._timer);
          this._timer = null;
          this._pos = beats.length;
          this._anchor = null;
          this._end();
        } else if (emit) this._cue(Math.floor(this._pos));
      } catch (error) {
        this._fail(error);
      }
    }
    async renderWav(onProgress) {
      return renderWav(this._grid, this._s, onProgress);
    }
    dispose() {
      this._halt();
      const ctx = this._ctx;
      this._ctx = this._band = null;
      if (ctx) {
        ctx.onstatechange = null;
        return ctx.close().catch(() => {});
      }
    }
  }
  globalThis.StageTransport = StageTransport;
})();
