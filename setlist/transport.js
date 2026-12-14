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
    if (!validGroove(s.groove)) s.groove = 'Worship';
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
      if (!validGroove(rule.groove)) delete rule.groove;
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
      notes.voicing = register(notes.pitches, 55);
      notes.upper = register(notes.pitches, 64);
      notes.high = register(notes.pitches, 67);
      notes.bassTones = register(notes.pitches, notes.low + 1);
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

  // Decode the small setlist bank once per context. No requests or async
  // decoding in the scheduling loop. The four original lanes stay intact.
  function sessionPlayers(ctx) {
    const data = globalThis.sessionSamples;
    if (!data) return null;
    const cache = new Map();
    const bass = createVoiceBank(ctx);
    function sample(name, rate) {
      if (!cache.has(name)) {
        const pcm = atob(data[name]);
        const audio = ctx.createBuffer(1, pcm.length / 2, 24000);
        const floats = audio.getChannelData(0);
        for (let i = 0; i < floats.length; i++) {
          const word = pcm.charCodeAt(2 * i) | pcm.charCodeAt(2 * i + 1) << 8;
          floats[i] = ((word << 16) >> 16) / 32768;
        }
        cache.set(name, audio);
      }
      const source = ctx.createBufferSource();
      source.buffer = cache.get(name);
      source.playbackRate.value = rate;
      return source;
    }
    // Pitch of each recorded open string, including fine tuning.
    const strings = [['E',41.72],['A',47.72],['D',51.67],['G',56.71]];
    const trim = {kick:.49, snare:.52, ghost:.37, hat:.29, soft:.3, rim:.38};
    return {
      pick(pitch, t, length, velocity, bus) {
        const [name, root] = strings[pitch < 31 ? 0 : pitch < 36 ? 1 : pitch < 41 ? 2 : 3];
        const source = sample(name, 2 ** ((pitch - root) / 12));
        return bass.play('pick', pitch, t, length, velocity, bus, {
          source, gain:.25, blend:.74, cutoff:1150, attack:.011, tail:.16
        });
      },
      hit(part, t, velocity, bus, soft) {
        const name = soft && part === 'snare' ? 'ghost' : soft && part === 'hat' ? 'soft' : part;
        const source = sample(name, .96 + .06 * velocity);
        const envelope = ctx.createGain();
        const level = trim[name] * Math.min(1, velocity);
        envelope.gain.value = level;
        source.connect(envelope).connect(bus);
        source.start(t);
        return (fade, when) => {
          const end = when <= t ? when : when + fade;
          envelope.gain.setValueAtTime(level, when);
          envelope.gain.linearRampToValueAtTime(0, end);
          source.stop(end);
        };
      }
    };
  }

  function createBand(ctx, settings) {
    const voices = layeredBank(ctx);
    const hit = createClassicDrums(ctx);
    const session = sessionPlayers(ctx);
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
      hit(name, t, velocity, count = false, kit = null) {
        if (!count && settings.muted.drums) return;
        const release = session && kit ? session.hit(name, t, velocity, buses.drums, kit === 'soft')
          : hit(name, t, velocity, count ? master : buses.drums);
        active.set(release, { end: t + (kit ? .85 : .4), part: 'drums' });
      },
      note(part, pitch, t, length, velocity, patch = settings[part], held = false, picked = false) {
        if (patch === 'Off' || settings.muted[part]) return;
        const release = session && picked && patch === 'pick'
          ? session.pick(pitch, t, length, velocity, buses[part])
          : voices.play(patch, pitch, t, length, velocity, buses[part], held);
        active.set(release, { end: t + length + 1.2, part });
      },
      prune(t) {
        for (const [release, voice] of active) if (voice.end < t) active.delete(release);
      },
      // Damp the previous voicing on the actual audio-clock boundary.
      // A slow-attack pad needs more overlap than an incoming piano strike.
      change(t, part, fade = .105) {
        for (const [release, voice] of active) {
          if (voice.part === 'drums' || voice.released || voice.end <= t || (part && voice.part !== part)) continue;
          const duration = voice.part === 'bass' ? .028 : fade;
          release(duration, t);
          voice.released = true;
          voice.end = t + duration;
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
  const crossfade = {pad:.26, choir:.29, swell:.29, bow:.16, brass:.14, Off:.035};
  // Four bars of kick accents in 4/4, 3/4 and 6/8 respectively. Bass and drums
  // read the same map, including after a seek or a loop back to the downbeat.
  const worshipKicks = {
    Gather: [
      [[0, 10], [0, 6], [0, 10], [0, 6, 12]],
      [[0], [0, 8], [0], [0, 10]],
      [[0], [0, 8], [0, 4], [0, 10]],
    ],
    Anthem: [
      [[0, 6, 8], [0, 6, 10, 14], [0, 3, 8, 10], [0, 6, 8]],
      [[0, 6], [0, 8], [0, 6], [0, 6, 10]],
      [[0, 4, 8], [0, 8, 10], [0, 4, 8], [0, 4]],
    ],
    Praise: [
      [[0, 4, 8, 12], [0, 4, 8, 10, 12], [0, 4, 8, 12], [0, 4, 6, 8, 12]],
      [[0, 4, 8], [0, 4, 8, 10], [0, 4, 8], [0, 6, 8]],
      [[0, 4, 6, 10], [0, 6, 8], [0, 4, 6, 10], [0, 4, 6]],
    ],
  };
  function worshipKick(grid, groove, step, barIndex) {
    const meter = grid.compound ? 2 : grid.bar === 3 ? 1 : 0;
    return worshipKicks[groove][meter][barIndex % 4].includes(step);
  }

  function worshipDrums(band, grid, groove, step, t, level, rule,
      {intro, ending, autoFill, lastBeat, barIndex}) {
    if (rule?.drums === 'Off') return;
    const warm = groove === 'Gather', drive = groove === 'Praise';
    const light = rule?.drums === 'Light' || (intro && !rule?.drums);
    const {bar, div, compound} = grid;
    const offset = step % div, down = offset === 0;
    const hit = (part, velocity) => band.hit(part, t, velocity * level * (light ? .78 : 1),
      false, light || velocity < .55 ? 'soft' : 'full');
    if (ending) {
      if (step === 0) hit('kick', .82);
      return;
    }
    if (worshipKick(grid, groove, step, barIndex))
      hit('kick', !step ? (warm ? .8 : .95) : down ? .78 : warm ? .55 : .68);

    // A cross-stick for quiet passages. Let the second dotted quarter carry
    // 6/8, beat two lead a waltz, and beat three anchor the half-time feel.
    const backbeat = compound ? step === 6 : bar === 3 ? step === 4 :
      warm ? step === 8 : step === 4 || step === 12;
    if (backbeat) hit(light || warm ? 'rim' : 'snare', warm ? .65 : drive ? .83 : .9);
    else if (bar === 3 && step === 8 && !light && !warm) hit('rim', drive ? .55 : .38);

    // Understate the fourth bar, then open up on the eighth or a section cue.
    const turn = step >= (bar - 1) * div && barIndex % 4 === 3;
    const cue = lastBeat && (rule?.fill ?? autoFill);
    const fill = cue || (turn && rule?.fill !== false && !light);
    if (fill && !down) {
      const strong = !light && !warm && (cue || barIndex % 8 === 7);
      if (offset === div - 2) hit(light || warm ? 'rim' : 'snare', strong ? .5 : .34);
      else if (strong && offset === div - 1) hit('snare', .68);
      else if (strong && offset === (compound ? 2 : 1)) hit('snare', .24);
      return;
    }
    if (!light && !warm && barIndex % 2 && step === (compound ? 5 : 7))
      hit('snare', .19);
    if (down || (!light && step % 2 === 0 && (!warm || compound || barIndex % 2))) {
      const accent = drive ? (down ? .52 : .67) : down ? .67 : .39;
      hit('hat', (warm ? .72 : 1) * (step === 0 ? .76 : accent));
    }
  }

  // Draw the actual first bar, so previews follow meter and voicing changes.
  function worshipSteps(groove, meter) {
    const compound = meter === '6/8';
    const grid = {bar: compound ? 2 : meter === '3/4' ? 3 : 4, div: compound ? 6 : 4, compound};
    const lanes = [[], [], [], []];
    const band = {hit: (part, step) => lanes[parts.indexOf(part)].push(step)};
    for (let step = 0; step < grid.bar * grid.div; step++)
      worshipDrums(band, grid, groove, step, step, 1, null, {barIndex: 0});
    return lanes;
  }

  // Pick a close inversion from the sounding pitches. This keeps every figure
  // in the player's register through slash chords, capo and live transposition.
  function register(pitches, floor) {
    return pitches.map(n => floor + (n - floor + 36) % 12).sort((a,b) => a - b);
  }

  // Eighth-note slots, with space between phrases. The response only enters
  // on even-numbered bars, leaving the first half of a phrase to the singer.
  const riffs = {
    Answer: [[], [[4,0,2], [5,2,1], [6,1,2], [7,0,1]]],
    Climb: [[[0,0,2], [2,1,1], [3,2,2], [5,3,3]], [[0,2,3], [3,1,1], [4,0,3], [7,1,1]]],
    Cascade: [[[0,3,3], [3,2,1], [4,1,2], [6,0,2]], [[0,1,2], [2,2,2], [5,1,1], [6,0,2]]],
  };
  function pianoFigure(band, notes, step, barIndex, barSteps, t, dt, left, level, riff, flow, attack, patch) {
    if (step % 2 || patch === 'Off') return;
    const slot = step / 2, short = barSteps === 12;
    const phrase = riffs[riff]?.[barIndex % 2];
    if (phrase?.length) {
      const hit = phrase.find(([pos]) => (short ? Math.floor(pos * .75) : pos) === slot);
      if (!hit) return;
      const [,i,duration] = hit;
      const tones = notes.high;
      const pitch = tones[i % tones.length] + (i >= tones.length ? 12 : 0);
      band.note('chords', pitch, t + .011, dt * Math.min(left, duration * 2 + .48),
        (slot % 2 ? .57 : .74) * level, 'grand');
    } else if (flow && !attack) {
      // A pianist's right hand picks out two inner notes above a held shape.
      const up = barIndex % 2 === 0;
      const first = slot === (up ? 2 : 1);
      if (!first && slot !== (short ? 4 : up ? 5 : 6)) return;
      const pitch = notes.upper[first === up ? 0 : 1];
      band.note('chords', pitch, t + .014, dt * Math.min(left, 4.6), (first ? .46 : .38) * level, patch);
    }
  }

  // One bass player, never stacked roots. Hit the written slash bass first,
  // then move through chord tones toward the next change on a short pickup.
  function movingBass(band, grid, notes, rule, line, groove, beat, barIndex, step, left, attack, t, dt, level) {
    const {bar, div, compound} = grid;
    const {low, event} = notes;
    const drive = line === 'Drive';
    const end = step === bar * div - 2;
    const next = grid.beats[beat + 1]?.notes;
    const pickup = (end || (beat + 1 === event.end && step % div === div - 2)) &&
      next && next.low !== low && event.end - event.start >= 2;
    let pitch = low;
    if (!attack) {
      const kick = rule?.pattern ? rule.pattern[0][step] === '1' :
        Object.hasOwn(worshipKicks,groove) ? worshipKick(grid,groove,step,barIndex) : grooves[groove][0].includes(step);
      const upper = notes.bassTones;
      const fifthTone = upper.find(n => Math.abs(n - low - 7) <= 1) ?? upper[0];
      const fifth = fifthTone > 46 ? fifthTone - 12 : fifthTone;
      if (pickup) {
        // Prefer a chord tone a step away from the destination, e.g. the
        // B in G -> C. Resolve in the register of the incoming bass note.
        const direction = Math.sign((next.low - low + 18) % 12 - 6);
        const approach = [1, 2].map(n => next.low - direction * n)
          .find(p => upper.some(n => (n - p) % 12 === 0));
        pitch = Math.abs(next.low - low) <= 2 ? fifth : approach ?? next.low - direction * 2;
      } else {
        const halfway = step === (compound ? 6 : bar === 3 ? 4 : 8);
        const upbeat = step === (compound ? 4 : 6) && barIndex % 2 === 1;
        if (drive ? !(kick || halfway || upbeat || end) : !(halfway || upbeat)) return;
        if (upbeat || end) pitch = upbeat && barIndex % 4 === 3 ? low + 12 : fifth;
        else if (halfway && (!drive || barIndex % 2)) pitch = barIndex % 4 === 2 ? upper[0] : fifth;
        else if (step % div) pitch = fifth;
      }
      band.change(t, 'bass');
    }
    const span = pickup ? 1.75 : drive ? div * .92 : div * 2.07;
    band.note('bass', pitch, t, Math.min(left, span) * dt,
      level * (attack ? .93 : pickup ? .62 : step % div ? .7 : .82), rule?.bass, false, true);
  }

  const validGroove = name => Object.hasOwn(grooves, name) || Object.hasOwn(worshipKicks, name);
  function drumBeat(band, grid, groove, step, t, level, rule, flags) {
    if (!rule?.pattern && Object.hasOwn(worshipKicks, groove))
      return worshipDrums(band, grid, groove, step, t, level, rule, flags);
    const {intro, ending, autoFill, lastBeat} = flags;
    if (rule?.drums === 'Off') return;
    const lanes = grooves[groove];
    const light = rule?.drums === 'Light';
    if (light) level *= .72;
    const down = step % grid.div === 0;
    const offset = step % grid.div;
    const customFill = rule?.fill && lastBeat;
    for (let i = 0; i < 4; i++) {
      let play = rule?.pattern ? rule.pattern[i][step] === '1' : lanes[i].includes(step);
      if (!rule?.pattern && grid.compound) {
        // Move the backbeat to pulse two and the hats to compound eighths.
        if (i === 1) play = step === 6 || (step === 11 && lanes[i].includes(15));
        else if (i === 2) play = step % (lanes[i].length > 9 ? 1 : 2) === 0;
        else play = lanes[i].some(n => Math.round(n * .75) === step);
      } else if (!rule?.pattern && grid.bar === 3 && i === 1 && step === 8) play = lanes[i].includes(12);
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
        const kit = Object.hasOwn(worshipKicks, groove) ? (light ? 'soft' : 'full') : null;
        band.hit(part, t, velocity * level, false, kit);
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
    const groove = rule?.groove ?? s.groove;
    const barIndex = Math.floor((beat - first) / bar);
    drumBeat(band, grid, groove, step, t, energy, rule, {
      barIndex,
      intro, ending:finalBar, lastBeat,
      autoFill:lastBeat && !outro && end < beats.length && end - first >= bar * 2,
    });
    const attack = force || step === 0 || (!offset && notes !== beats[beat - 1]?.notes);
    const patch = rule?.chords ?? s.chords;
    const fade = notes ? crossfade[patch] : .035;
    if (attack) band.change(t, null, fade);
    else if (revoice) for (const part of revoice) band.change(t, part, fade);
    if (!notes) return;
    const chordAttack = attack || revoice?.has('chords');
    const { low, event } = notes;
    const left = Math.min((Math.min(end, event.end) - beat) * div - offset, bar * div - step);
    // Sustain and root notes are released by change(), not a timer based
    // on the attack BPM. Bound their lifetime at the slowest possible
    // tempo (30 BPM) plus the release, even if the scheduler is suspended.
    const hold = left / div * 2 + .4;
    const style = rule?.style ?? (finalBar ? 'Sustain' : s.style);
    const flow = style === 'Flow';
    const pitches = flow ? notes.voicing : notes.pitches;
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
        const held = !stabs && !strum;
        const length = held ? hold : Math.max(.035, steps * dt * .98);
        const rolled = strum ? Math.min(.034, dt * .23) : stabs ? .003 : flow ? .016 : .007;
        const level = (flow ? .71 : chordAttack ? .83 : stabs ? .75 : .61) * accent * Math.sqrt(3 / pitches.length);
        pitches.forEach((pitch, i) => {
          const spread = (strum && up ? pitches.length - i - 1 : i) * rolled;
          band.note('chords', pitch, t + spread, Math.max(.035, length - spread), level * (1 - i * .026), patch, held);
        });
      }
    }
    if ((flow || rule?.riff) && !finalBar)
      pianoFigure(band, notes, step, barIndex, bar * div, t, dt, left, energy, rule?.riff, flow, chordAttack, patch);
    const off = offset === div - 2;
    let line = rule?.line ?? (finalBar || (intro && !['Walk','Drive'].includes(s.line)) ? 'Roots' : s.line);
    if (finalBar && event.end >= end && ['Walk','Drive'].includes(line)) line = 'Roots';
    if (line === 'Walk' || line === 'Drive')
      return movingBass(band, grid, notes, rule, line, groove, beat, barIndex, step, left,
        attack || revoice?.has('bass'), t, dt, energy);
    let interval = 0;
    let length = left;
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
    if (play) band.note('bass', low + interval, t, line === 'Roots' ? hold : dt * Math.min(length, left), (attack ? .91 : .74) * energy, rule?.bass);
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
      if (end === beats) band.change((end - from) * spb, null, .38);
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
    static grooveSteps(name, meter) {
      return Object.hasOwn(worshipKicks, name) ? worshipSteps(name, meter) : grooves[name];
    }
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
            if (!loop) {
              this._band.change(this._next, null, .38);
              break;
            }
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
