(function () {
  'use strict';
  const I = window.NEXUS_ITEMS, E = window.NEXUS_ENGINE;
  const app = document.getElementById('app'), bg = document.getElementById('scene');
  const $ = id => document.getElementById(id);
  const escape = v => String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const names = ['暗号解析', '立体制御', '記録保管', '信号処理', '動力制御', '中央演算'];
  const missions = [
    { goal: '制御回路に欠けた暗号パターンがある。図形の規則を読み解き、回路を接続しよう。', connect: '暗号回路に接続中', action: '制御回路を復旧する' },
    { goal: '観測レンズの取付方向がずれている。見本と同じ立体部品を選び、レンズを組み直そう。', connect: 'レンズ制御端末に接続中', action: 'レンズを取り付ける' },
    { goal: '保管庫にはアクセスコードの音声だけが残っている。聞こえた順番を入力し、記録を解放しよう。', connect: '記録装置に接続中', action: 'アクセスコードを復元する' },
    { goal: '受信した信号が逆順で記録されている。最後の数字から順に戻して、通信を復旧しよう。', connect: '信号処理端末に接続中', action: '信号を復元する' },
    { goal: '動力回路は識別信号を失っている。記号と番号を照合し、炉に電力を届けよう。', connect: '動力炉の制御回路に接続中', action: '動力回路を接続する' },
    { goal: '中央演算装置を起動するには正しい手順が必要だ。条件を読み解き、最後の起動命令を確定しよう。', connect: '中央演算装置に接続中', action: '起動手順を確定する' }
  ];
  const TRANSITION = { intro: 7000, arrival: 2300, activate: 1600, rest: 4000, ending: 8000 };
  const clockId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const imageNames = ['title', ...I.stages.map(s => s.id), 'ending'];
  const sceneSources = window.NEXUS_SCENES || Object.fromEntries(imageNames.map(name => [name, `assets/scenes/${name}.jpg`]));
  const images = imageNames.map(name => { const image = new Image(); image.src = sceneSources[name]; return image; });
  let session = null, mode = 'title', active = null, quiet = true;
  let automatic = null, timer = null, tick = null, audioEnd = null, answerDigits = [], accepting = false;
  let audioContext = null, audioClips = null, sources = [], ambient = null;
  let practiceFeedback = null, restHeld = false, modal = false, interruption = null;
  let sizeAtTrial = null, layoutEvent = null, deadlineAt = null, audioActionPending = false;

  function stage() { return I.stages[session.stageIndex]; }
  function record() { return session.stages[session.stageIndex]; }
  function mission() { return missions[session.stageIndex]; }
  function environment() {
    const touch = matchMedia('(pointer:coarse)').matches || navigator.maxTouchPoints > 0;
    return { device: touch ? (Math.min(screen.width, screen.height) < 600 ? 'smartphone' : 'tablet') : 'desktop', viewportWidth: innerWidth, viewportHeight: innerHeight,
      screenWidth: screen.width, screenHeight: screen.height, pixelRatio: devicePixelRatio || 1, pointer: touch ? 'touch' : 'mouse', orientation: innerWidth > innerHeight ? 'landscape' : 'portrait' };
  }
  function clearTimers() {
    clearTimeout(automatic); clearTimeout(timer); clearInterval(tick); clearTimeout(audioEnd);
    automatic = timer = tick = audioEnd = null;
  }
  function stopSounds() {
    for (const source of sources) { try { source.stop(); } catch { /* ended */ } }
    sources = [];
  }
  function stopAmbient() {
    if (!ambient) return;
    for (const node of ambient) { try { node.stop(); } catch { /* ended */ } }
    ambient = null;
  }
  function audioReady() {
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) return Promise.reject(new Error('Web Audio unavailable'));
    if (!audioContext) {
      audioContext = new Context();
      audioContext.addEventListener('statechange', () => {
        if (active && I.isSpan(stage().id) && audioContext.state !== 'running') interruptTrial('audio-context-interrupted');
      });
    }
    return audioContext.resume().then(async () => {
      if (!audioClips) audioClips = await Promise.all(window.NEXUS_AUDIO.map(encoded => audioContext.decodeAudioData(Uint8Array.from(atob(encoded), c => c.charCodeAt(0)).buffer)));
      if (audioContext.state !== 'running') throw new Error('audio context unavailable');
    });
  }
  function playSequence(sequence, done) {
    stopAmbient(); stopSounds();
    if (!audioContext || !audioClips || audioContext.state !== 'running') throw new Error('audio not ready');
    const onset = audioContext.currentTime + 0.25;
    sequence.forEach((d, n) => {
      const source = audioContext.createBufferSource();
      source.buffer = audioClips[d];
      source.connect(audioContext.destination);
      source.start(onset + n * 1.0);
      sources.push(source);
    });
    const duration = 250 + (sequence.length - 1) * 1000 + 750;
    audioEnd = setTimeout(() => {
      audioEnd = null;
      if (audioContext.state !== 'running' || document.hidden) { if (active) interruptTrial('audio-context-interrupted'); return; }
      done();
    }, duration);
    return { scheduledAtMs: performance.now() + 250, intervalMs: 1000, voice: 'Japanese fixed recordings / Haruka alpha', durationMs: duration };
  }
  function playAmbient() {
    stopAmbient();
    if (quiet || !audioContext || audioContext.state !== 'running' || ['measure', 'practice', 'activate'].includes(mode) || (session && ['forward', 'backward', 'matching'].includes(stage().id) && mode !== 'ending' && mode !== 'results')) return;
    const gain = audioContext.createGain(); gain.gain.value = .009; gain.connect(audioContext.destination);
    const f = session ? 42 + session.stageIndex * 4 : 38;
    ambient = [f, f * 1.501].map((v, n) => { const osc = audioContext.createOscillator(); osc.type = n ? 'sine' : 'triangle'; osc.frequency.value = v; osc.connect(gain); osc.start(); return osc; });
  }
  function repairSound() {
    if (quiet || !audioContext || audioContext.state !== 'running') return;
    [261.63, 392, 523.25].forEach((f, n) => {
      const t = audioContext.currentTime + n * .13, osc = audioContext.createOscillator(), gain = audioContext.createGain();
      osc.frequency.value = f; gain.gain.setValueAtTime(0, t); gain.gain.linearRampToValueAtTime(.04, t + .03); gain.gain.exponentialRampToValueAtTime(.001, t + .35);
      osc.connect(gain).connect(audioContext.destination); osc.start(t); osc.stop(t + .4); sources.push(osc);
    });
  }
  function doorSound() {
    if (quiet || !audioContext || audioContext.state !== 'running') return;
    const time = audioContext.currentTime;
    const osc = audioContext.createOscillator(), gain = audioContext.createGain();
    osc.type = 'triangle'; osc.frequency.setValueAtTime(62, time); osc.frequency.exponentialRampToValueAtTime(28, time + 1.2);
    gain.gain.setValueAtTime(.002, time); gain.gain.linearRampToValueAtTime(.035, time + .16); gain.gain.exponentialRampToValueAtTime(.001, time + 1.2);
    osc.connect(gain).connect(audioContext.destination); osc.start(time); osc.stop(time + 1.25); sources.push(osc);
  }

  const iconPaths = [
    '<rect x="4" y="4" width="6" height="6"/><rect x="14" y="4" width="6" height="6"/><rect x="4" y="14" width="6" height="6"/><path d="M14 17h6m-3-3v6"/>',
    '<path d="m12 2 9 5v10l-9 5-9-5V7l9-5Zm0 10 9-5m-9 5L3 7m9 5v10"/>',
    '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M7 8h10M7 12h10M7 16h5"/>',
    '<path d="M2 12h5l3-7 4 14 3-7h5"/>',
    '<path d="m13 2-9 12h7l-1 8 10-13h-7l1-7Z"/>',
    '<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2v4m6-4v4m-6 12v4m6-4v4M2 9h4m-4 6h4m12-6h4m-4 6h4M10 10h4v4h-4z"/>'
  ];
  const svg = (inside, view = '0 0 24 24', cls = '') => `<svg ${cls ? `class="${cls}"` : ''} viewBox="${view}" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inside}</svg>`;
  const icon = n => svg(iconPaths[n]);
  const logo = svg('<circle cx="12" cy="12" r="10"/><path d="m5 17 7-10 7 10M7 14h10M12 2v3m0 14v3"/>');
  const speaker = svg('<path d="M3 9h4l5-4v14l-5-4H3V9Zm13 0a4 4 0 0 1 0 6m3-9a8 8 0 0 1 0 12"/>');
  const primary = (text, action, disabled = false) => `<button class="primary" data-action="${action}" ${disabled ? 'disabled' : ''}>${text}<span class="arrow" aria-hidden="true">→</span></button>`;
  const secondary = (text, action, extra = '') => `<button class="secondary ${extra}" data-action="${action}">${text}</button>`;
  const plain = (text, action) => `<button class="plain" data-action="${action}">${text}</button>`;
  function header() {
    const trial = mode === 'measure' || mode === 'practice';
    return `<header class="topbar"><div class="brand">${logo}NEXUS <small>OBSERVATORY</small></div><div class="top-actions">${trial ? `<button class="icon-btn" data-action="interrupt">中断</button>` : `<button class="icon-btn" data-action="sound" aria-label="演出音の切り替え" aria-pressed="${!quiet}">${quiet ? '◌ 無音' : '♪ 演出音'}</button>${session && mode !== 'results' ? '<button class="icon-btn" data-action="leave">終了</button>' : ''}`}</div></header>`;
  }
  function progress() {
    return `<nav class="progress" aria-label="復旧の進行状況">${names.map((name, i) => `${i ? '<span class="node-line" aria-hidden="true"></span>' : ''}<div class="node ${session.stages[i].status !== 'pending' ? 'done' : i === session.stageIndex ? 'current' : ''}" ${i === session.stageIndex ? 'aria-current="step"' : ''}><span class="node-circle">${session.stages[i].status !== 'pending' ? '✓' : String(i + 1).padStart(2, '0')}</span><span class="node-caption">${name}</span></div>`).join('')}</nav>`;
  }
  function roomHeader(practice) {
    return `<div class="room-header"><div><div class="room-info">${String(session.stageIndex + 1).padStart(2, '0')} / 06 ・ ${stage().system}</div><h1>${stage().room}</h1></div>${!practice && stage().id === 'matching' ? '<div class="timer" role="timer"><span>残り</span><strong id="countdown">1:30</strong></div>' : `<span class="badge ${practice ? 'practice' : ''}">${practice ? '操作練習' : '復旧中'}</span>`}</div>`;
  }
  function frame(inner, withProgress = false) { app.innerHTML = header() + (withProgress ? progress() : '') + inner; }
  function scene(name) { bg.style.backgroundImage = `url('${sceneSources[name]}')`; }
  function show(next) {
    clearTimers(); stopSounds(); stopAmbient(); mode = next; modal = false; deadlineAt = null;
    document.body.dataset.mode = mode;
    if (session) session.phase = mode;
    const name = ['title', 'setup', 'intro'].includes(mode) ? 'title' : ['ending', 'results'].includes(mode) ? 'ending' : session ? stage().id : 'title';
    scene(name);
    switch (mode) {
      case 'title': renderTitle(); break;
      case 'setup': renderSetup(); break;
      case 'intro': renderIntro(); break;
      case 'arrival': renderArrival(); break;
      case 'brief': renderBrief(); break;
      case 'practice': runTrial(true); break;
      case 'activate': renderActivate(); break;
      case 'measure': runTrial(false); break;
      case 'interrupted': renderInterrupted(); break;
      case 'rest': renderRest(); break;
      case 'ending': renderEnding(); break;
      case 'results': renderResults(); break;
    }
    playAmbient();
  }
  function renderTitle() {
    frame(`<main class="title-main"><div class="eyebrow">軌道観測施設 ／ 復旧ミッション</div><h1>NEXUS</h1><div class="title-sub">失われた観測所</div><p class="title-copy">長い沈黙の向こうに、まだ光がある。<br>停止した六つのシステムを復旧し、星の観測を再開しよう。</p>${primary('ミッションを開始', 'start')}</main><footer class="title-bottom"><span class="label">復旧対象・6システム</span><div class="system-strip">${names.map((n, i) => `<div class="system-tile"><span class="number">0${i + 1}</span>${icon(i)}${n}</div>`).join('')}</div></footer>`);
  }
  function renderSetup() {
    frame(`<main class="content age-content"><div class="glass age-card"><h1>あなたの年齢を教えてください</h1><label class="field age-field"><span>年齢</span><div class="age-input"><input id="age" type="number" min="10" step="1" inputmode="numeric" placeholder="" aria-describedby="setup-error"><span>歳</span></div></label><div id="setup-error" class="setup-error" role="alert"></div><div class="button-row">${primary('観測所へ向かう', 'confirm-start')}${plain('戻る', 'home')}</div></div></main>`);
    $('age').addEventListener('keydown', event => { if (event.key === 'Enter') confirmStart(); });
  }
  function confirmStart() {
    const age = Number($('age').value);
    if (!Number.isInteger(age) || age < 10 || age > 120) {
      $('setup-error').textContent = '10歳以上の年齢を入力してください。'; return;
    }
    session = E.createSession({ ageYears: age }, environment());
    show('intro');
  }
  function renderIntro() {
    frame(`<main class="cinema"><div class="eyebrow">観測所に到着</div><h1>観測所は、沈黙していた。</h1><p>六つのシステムが停止している。最初に暗号解析室を復旧し、内部へのアクセスを開こう。</p>${primary('入室する', 'intro-next')}</main>`);
    automatic = setTimeout(() => { if (!modal) show('arrival'); }, TRANSITION.intro);
  }
  function doors() {
    return `<div class="airlock" aria-hidden="true"><div class="airlock-panel airlock-left"><i></i><b></b></div><div class="airlock-panel airlock-right"><i></i><b></b></div><div class="airlock-seam"></div></div>`;
  }
  function renderArrival() {
    frame(`${doors()}<main class="cinema arrival-copy"><div class="eyebrow">区画 ${String(session.stageIndex + 1).padStart(2, '0')}　入室許可</div><h1>${stage().room}</h1><p>${mission().goal}</p></main>`, true);
    doorSound();
    automatic = setTimeout(() => { if (!modal) show('brief'); }, TRANSITION.arrival);
  }
  function renderBrief() {
    const s = stage();
    frame(`<main class="content mission-content"><div class="glass mission-card"><div class="mission-emblem">${icon(session.stageIndex)}</div><div class="eyebrow">${s.system}　復旧指令</div><h1>${s.room}</h1><p class="mission-goal">${mission().goal}</p><div class="mission-instruction"><h2>操作方法</h2><p>${s.instruction}</p>${I.isSpan(s.id) ? '<p class="fine">練習中に音量を調整してください。</p>' : ''}</div><p id="stage-audio-status" class="setup-error" role="alert"></p><div class="button-row">${primary('操作を練習する', 'start-practice')}${plain('この部屋をスキップ', 'skip-stage')}</div></div></main>`, true);
  }
  function renderActivate() {
    frame(`<main class="activation"><div class="activation-terminal"><div class="activation-icon">${icon(session.stageIndex)}</div><h1>${mission().connect}</h1><div class="activation-track" aria-hidden="true"><span></span></div><p>復旧操作を開始します</p></div></main>`, true);
    automatic = setTimeout(() => { if (!modal) show('measure'); }, TRANSITION.activate);
  }

  function shape(type, x, y, radius, filled) {
    const fill = filled ? '#17262e' : '#fff';
    const points = n => Array.from({ length: n }, (_, i) => { const a = -Math.PI / 2 + 2 * Math.PI * i / n; return `${x + Math.cos(a) * radius},${y + Math.sin(a) * radius}`; }).join(' ');
    const attrs = `fill="${fill}" stroke="#17262e" stroke-width="2.2" stroke-linejoin="round"`;
    if (type === 0) return `<circle cx="${x}" cy="${y}" r="${radius * .88}" ${attrs}/>`;
    if (type === 1) return `<polygon points="${points(3)}" ${attrs}/>`;
    if (type === 2) return `<rect x="${x - radius * .78}" y="${y - radius * .78}" width="${radius * 1.56}" height="${radius * 1.56}" ${attrs}/>`;
    if (type === 3) return `<polygon points="${points(4)}" ${attrs}/>`;
    return `<polygon points="${points(5)}" ${attrs}/>`;
  }
  function cellFigure([type, count, fill]) {
    const positions = [[[50, 40]], [[28, 40], [72, 40]], [[50, 21], [28, 57], [72, 57]], [[30, 22], [70, 22], [30, 58], [70, 58]]][count - 1];
    return `<svg viewBox="0 0 100 80" aria-hidden="true">${positions.map(([x, y]) => shape(type, x, y, count === 1 ? 24 : 16, fill)).join('')}</svg>`;
  }
  function cubeFigure(points) {
    const occupied = new Set(points.map(p => p.join(',')));
    const project = ([x, y, z]) => [(x - y) * 16, (x + y) * 9 - z * 18];
    const faces = [
      { delta: [1, 0, 0], corners: [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]], fill: '#b9c7cc' },
      { delta: [0, 1, 0], corners: [[0, 1, 0], [1, 1, 0], [1, 1, 1], [0, 1, 1]], fill: '#8c9ca3' },
      { delta: [0, 0, 1], corners: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], fill: '#f0f3f3' }
    ];
    const polygons = [];
    for (const p of points.slice().sort((a, b) => a.reduce((s, x) => s + x, 0) - b.reduce((s, x) => s + x, 0))) {
      for (const face of faces) {
        if (occupied.has(p.map((v, i) => v + face.delta[i]).join(','))) continue;
        polygons.push({ fill: face.fill, points: face.corners.map(c => project(c.map((v, i) => v + p[i]))) });
      }
    }
    const all = polygons.flatMap(p => p.points), xs = all.map(p => p[0]), ys = all.map(p => p[1]);
    const minX = Math.min(...xs) - 5, minY = Math.min(...ys) - 5;
    const w = Math.max(...xs) - minX + 5, h = Math.max(...ys) - minY + 5;
    // Fixed orthographic scale in each viewport; no candidate is scaled differently.
    const boxW = 150, boxH = 145, bx = minX + w / 2 - boxW / 2, by = minY + h / 2 - boxH / 2;
    return `<svg viewBox="${bx} ${by} ${boxW} ${boxH}" aria-hidden="true">${polygons.map(p => `<polygon points="${p.points.map(q => q.join(',')).join(' ')}" fill="${p.fill}" stroke="#20333c" stroke-width="1.15" stroke-linejoin="round"/>`).join('')}</svg>`;
  }
  function symbol(index) {
    const forms = ['<circle cx="12" cy="12" r="8"/>', '<path d="M12 2 22 12 12 22 2 12Z"/>', '<path d="M12 3 21 21H3Z"/>', '<path d="M12 3v18M3 12h18"/>', '<rect x="4" y="4" width="16" height="16"/>', '<path d="M7 4v16M12 4v16M17 4v16"/>', '<path d="M4 20V10a8 8 0 0 1 16 0v10"/>', '<path d="m12 2 2.8 6.5 7.1.7-5.3 4.7 1.6 7-6.2-3.7-6.2 3.7 1.6-7-5.3-4.7 7.1-.7Z"/>', '<path d="m5 4 8 8-8 8m6-16 8 8-8 8"/>'];
    return `<svg viewBox="0 0 24 24" fill="none" stroke="#17262e" stroke-width="2.1" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${forms[index]}</svg>`;
  }
  const opt = (content, n, cls = '') => `<button class="option ${cls}" data-choice="${n}" aria-label="選択肢 ${n + 1}"><span class="option-number" aria-hidden="true">${n + 1}</span>${content}</button>`;
  function questionHeading(text, practice, item) {
    const n = practice ? '練習' : I.isSpan(stage().id) ? `${item.length}桁` : stage().id === 'matching' ? '' : `${record().cursor + 1} / ${stage().items.length}`;
    return `<div class="question-row"><h2>${text}</h2><span class="question-number">${n}</span></div>`;
  }
  function taskBody(item, practice) {
    switch (stage().id) {
      case 'matrix': return `${questionHeading('空欄に入る図形はどれですか？', practice, item)}<div class="matrix" data-size="${item.size}" aria-label="図形の行列">${item.grid.map(c => c ? `<div class="matrix-cell">${cellFigure(c)}</div>` : '<div class="matrix-cell missing">?</div>').join('')}</div><div class="option-grid">${item.candidates.map((c, n) => opt(cellFigure(c), n)).join('')}</div>`;
      case 'rotation': return `${questionHeading('見本と同じ形の立体はどれですか？', practice, item)}<div class="rotation-reference"><span>見本</span>${cubeFigure(item.reference)}</div><div class="option-grid rotation">${item.candidates.map((c, n) => opt(cubeFigure(c), n)).join('')}</div>`;
      case 'forward': case 'backward': return `${questionHeading(stage().id === 'backward' ? '逆の順番で入力します' : '同じ順番で入力します', practice, item)}<div id="span-work"><div class="span-center">${speaker}<strong>数字を聞いてください</strong><p>音声が終わるまで入力できません。</p></div></div>`;
      case 'matching': {
        const map = practice ? I.practiceMapping : I.mapping;
        return `${questionHeading('中央の記号に対応する数字を選んでください', practice, item)}<div class="match-table ${practice ? 'practice' : ''}" aria-label="記号と数字の対応表">${map.map((v, n) => `<div class="match-pair">${symbol(n)}<b>${v}</b></div>`).join('')}</div><div class="match-target" aria-label="対象記号">${symbol(item.symbol)}</div><div class="keypad match-keys">${Array.from({ length: 9 }, (_, n) => `<button class="key" data-match="${n + 1}">${n + 1}</button>`).join('')}</div>`;
      }
      case 'logic': {
        const letter = n => `<b>${String.fromCharCode(65 + n)}</b>`;
        return `${questionHeading(item.mode === 'order' ? 'すべての条件を満たす順番はどれですか？' : `必ず${item.mode === 'first' ? '最初' : '最後'}になるのはどれですか？`, practice, item)}<ul class="logic-conditions">${item.conditions.map(([a, b]) => `<li>${letter(a)} は ${letter(b)} より前に行う。</li>`).join('')}</ul><div class="option-grid logic-options">${item.candidates.map((c, n) => `<button class="option ${item.mode === 'order' ? 'order' : ''}" data-choice="${n}">${Array.isArray(c) ? c.map(letter).join(' → ') : letter(c)}</button>`).join('')}</div>`;
      }
      default: throw new Error('unknown stage');
    }
  }

  function runTrial(practice) {
    practiceFeedback = null; accepting = false; answerDigits = [];
    const s = stage(), r = record();
    if (!practice) {
      if (deadlineAt !== null && performance.now() >= deadlineAt) r.elapsedMs = s.duration;
      const stop = E.shouldStop(s, r);
      if (stop) { completeStage(stop); return; }
      if (!r.practicePassed) { show('brief'); return; }
    }
    const item = practice ? s.practice[r.practiceCursor % s.practice.length] : s.items[r.cursor];
    if (!item) { completeStage('item-limit'); return; }
    frame(`${roomHeader(practice)}<main class="task-main"><div class="task-panel">${taskBody(item, practice)}</div><div id="feedback"></div>${practice ? `<div class="task-footer">${plain('この部屋をスキップ', 'skip-stage')}</div>` : ''}</main>`, true);
    const time = performance.now();
    if (!practice && s.duration && deadlineAt === null) deadlineAt = time + Math.max(0, s.duration - r.elapsedMs);
    active = { item, practice, start: time, responseStart: I.isSpan(s.id) ? null : time };
    sizeAtTrial = environment();
    E.startTrial(session, item, practice, time, sizeAtTrial, clockId);
    if (I.isSpan(s.id)) {
      try {
        session.pending.audio = playSequence(item.sequence, () => {
          if (!active || active.item !== item) return;
          const t = performance.now(); active.responseStart = t; E.markResponseOnset(session, t); renderSpanInput(item); accepting = true;
          if (!practice) timer = setTimeout(() => submit(null, 'response-time-limit'), s.id === 'forward' ? 16000 : 18000);
        });
      } catch { interruptTrial('audio-unavailable'); return; }
    } else {
      accepting = true;
      if (!practice && s.duration) {
        const left = Math.max(0, deadlineAt - time);
        timer = setTimeout(() => submit(null, 'time-limit'), left);
        if (s.id === 'matching') { updateTimer(); tick = setInterval(updateTimer, 200); }
      }
    }
  }
  function renderSpanInput(item) {
    const work = $('span-work'); if (!work) return;
    work.innerHTML = `<div class="span-dots" id="digit-display" aria-label="入力した数字">${Array.from({ length: item.length }, () => '<span class="span-dot"></span>').join('')}</div><div class="keypad">${Array.from({ length: 9 }, (_, n) => `<button class="key" data-digit="${n + 1}">${n + 1}</button>`).join('')}<button class="key control" data-action="backspace">消す</button><button class="key" data-digit="0">0</button><button class="key submit" data-action="submit-digits" disabled id="digit-submit">決定</button></div><p class="quiet">${stage().id === 'backward' ? '最後に聞こえた数字から、逆順で入力してください。' : '聞こえた順番どおりに入力してください。'}</p>`;
  }
  function updateDigits() {
    if (!$('digit-display')) return;
    [...$('digit-display').children].forEach((node, i) => { node.textContent = answerDigits[i] ?? ''; });
    $('digit-submit').disabled = answerDigits.length !== active.item.length;
  }
  function updateTimer() {
    if (!active || !$('countdown')) return;
    const ms = Math.max(0, deadlineAt - performance.now());
    const sec = Math.ceil(ms / 1000); $('countdown').textContent = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
  }
  function submit(response, reason = 'response') {
    if (!active || (!accepting && reason === 'response')) return;
    const a = active, r = record(), s = stage();
    accepting = false; active = null; clearTimers(); stopSounds();
    let end = performance.now(), elapsed = end - a.start;
    if (!a.practice && s.duration) {
      if (end >= deadlineAt || reason === 'time-limit') { end = Math.min(end, deadlineAt); response = null; reason = 'time-limit'; }
      elapsed = Math.max(0, Math.min(s.duration - r.elapsedMs, s.duration - (deadlineAt - end) - r.elapsedMs));
    }
    if (reason === 'time-limit') response = null;
    if (reason === 'response-time-limit') response = answerDigits.length ? answerDigits.slice() : null;
    const result = E.commitTrial(session, a.item, response, end, { reason, elapsedMs: elapsed });
    if (a.practice) {
      if (s.id === 'matching') {
        const recent = r.trials.filter(t => t.practice).slice(-2);
        r.practicePassed = recent.length === 2 && recent.every(t => t.valid && t.isCorrect);
      }
      app.querySelectorAll('.task-panel button').forEach(b => { b.disabled = true; });
      practiceFeedback = { passed: r.practicePassed, correct: result.isCorrect };
      $('feedback').innerHTML = `<div class="practice-feedback"><p>${r.practicePassed ? '端末の操作確認が完了しました。復旧を開始できます。' : result.isCorrect ? '正しく操作できました。もう一問練習しましょう。' : escape(s.practiceHint)}</p>${primary(r.practicePassed ? mission().action : 'もう一度練習', 'practice-next')}</div>`;
      return;
    }
    const stop = E.shouldStop(s, r);
    if (stop) { completeStage(stop); return; }
    runTrial(false);
  }
  function interruptTrial(reason) {
    if (!active || !session) return;
    const a = active, time = performance.now(); accepting = false; active = null; clearTimers(); stopSounds();
    const elapsed = !a.practice && stage().duration && deadlineAt !== null ? Math.max(0, Math.min(stage().duration - record().elapsedMs, stage().duration - (deadlineAt - time) - record().elapsedMs)) : time - a.start;
    E.commitTrial(session, a.item, null, time, { interruption: reason, elapsedMs: elapsed });
    interruption = { practice: a.practice, reason };
    show('interrupted');
  }
  function renderInterrupted() {
    const reasons = { 'screen-hidden': '画面が非表示になりました。', 'orientation-change': '画面の向きが変わりました。', 'viewport-change': '画面の表示条件が変わりました。', 'audio-unavailable': '音声を再生できませんでした。', 'audio-context-interrupted': '音声の再生が中断されました。', 'manual-pause': '復旧操作を中断しました。', 'app-closed': 'プレイが中断されました。' };
    frame(`<main class="content"><div class="glass"><span class="eyebrow">一時停止</span><h1>復旧を一時停止しました</h1><p>${reasons[interruption?.reason] || 'プレイが中断されました。'} 準備ができたら次の問題へ進んでください。</p><div class="button-row">${primary('復旧を再開する', 'continue-interrupted')}${plain('この部屋をスキップ', 'skip-stage')}${plain('ミッションを終了', 'leave')}</div></div></main>`, true);
  }
  async function resumeInterrupted() {
    if (I.isSpan(stage().id)) {
      try { await audioReady(); } catch { openModal('音声が利用できません', '再生環境を確認してください。この部屋をスキップして進むこともできます。', '閉じる', 'modal-close'); return; }
    }
    if (mode !== 'interrupted') return;
    const practice = interruption?.practice ?? !record().practicePassed;
    interruption = null;
    if (!practice && E.shouldStop(stage(), record())) { completeStage(E.shouldStop(stage(), record())); return; }
    show(practice ? 'practice' : 'measure');
  }
  function completeStage(reason) {
    E.finishStage(session, reason); show('rest');
  }
  function skipStage() {
    if (active) { const a = active; active = null; accepting = false; E.commitTrial(session, a.item, null, performance.now(), { interruption: 'stage-skipped' }); }
    completeStage(record().cursor ? 'skipped-partial' : 'skipped-before-test');
  }
  function renderRest() {
    restHeld = false;
    const last = session.stageIndex === 5;
    const nextRoom = last ? '観測装置' : I.stages[session.stageIndex + 1].room;
    frame(`<main class="cinema restore-copy"><div class="repair-icon">${icon(session.stageIndex)}</div><div class="eyebrow">システム復旧 ・ ${session.stageIndex + 1} / 6</div><h1>${last ? '全システム復旧' : `${stage().system}、起動完了。`}</h1><p>${last ? '観測装置の起動準備が整った。いよいよ星空を取り戻そう。' : `${nextRoom}への扉のロックが解除された。`}</p><div class="button-row">${primary(`${nextRoom}へ向かう`, 'next-stage')}${secondary('休憩する', 'hold-rest')}</div><p id="rest-text" class="rest-timer">まもなく次の区画へ移動します。</p></main>`, true);
    repairSound();
    automatic = setTimeout(() => { if (!modal) nextStage(); }, TRANSITION.rest);
  }
  function nextStage() { if (mode !== 'rest') return; E.advanceStage(session); show(session.phase === 'ending' ? 'ending' : 'arrival'); }
  function renderEnding() {
    frame(`${doors()}<main class="cinema arrival-copy"><div class="eyebrow">観測装置オンライン</div><h1>星の光が、戻った。</h1><p>六つのシステムがつながり、巨大な観測窓が開く。遠い銀河の光が、再び観測所に満ちていく。あなたのミッションは完了した。</p>${primary('観測記録を見る', 'show-results')}</main>`);
    repairSound(); automatic = setTimeout(() => { if (!modal) show('results'); }, TRANSITION.ending);
  }
  function renderResults() {
    if (!session.finishedAt) session.finishedAt = new Date().toISOString();
    const results = E.summary(session), profile = E.gameProfile(results);
    const domains = [
      { name: '推理・論理', meaning: '図形の規則や条件を読み取り、答えを導く力。', icon: 0 },
      { name: '視空間', meaning: '形や位置関係を捉え、頭の中で立体を回転させる力。', icon: 1 },
      { name: '記憶', meaning: '聞いた情報を一時的に覚え、順序を操作する力。', icon: 2 },
      { name: '処理速度', meaning: '記号と数字を素早く、正確に照合する力。', icon: 4 }
    ];
    const meanings = [
      '図形の並びから共通する規則を発見する。',
      '異なる向きの立体から同じ形を見つける。',
      '聞いた数字を順番どおりに覚える。',
      '聞いた数字を頭の中で逆順にする。',
      '記号に対応する数字を見つけて素早く入力する。',
      '複数の条件を整理し、正しい答えを導く。'
    ];
    const card = (r, n) => {
      const has = r.valid > 0, span = I.isSpan(r.id), matching = r.id === 'matching';
      const value = has
        ? span ? `${r.maxSpan}<small>桁まで正答</small>`
          : matching ? `${r.correct}<small>正答</small>` : `${r.correct} / ${Math.max(1, I.stages[n].items.length - r.excluded)}<small>正答</small>`
        : '記録なし';
      return `<article class="result-card"><header>${icon(n)}<h3>${I.stages[n].name}</h3></header><div class="result-value">${value}</div><p>${meanings[n]}</p></article>`;
    };
    const domainCard = (domain, n) => {
      const score = profile.domains[n];
      return `<article class="domain-card"><div class="domain-heading">${icon(domain.icon)}<h3>${domain.name}</h3><b>${score === null ? '—' : score}<small>${score === null ? '' : ' / 100'}</small></b></div><div class="domain-meter" aria-hidden="true"><span style="width:${score ?? 0}%"></span></div><p>${domain.meaning}</p></article>`;
    };
    const maxScore = Math.max(...profile.domains.filter(value => value !== null));
    const strongest = domains.filter((domain, n) => profile.domains[n] === maxScore).map(domain => domain.name);
    const observation = strongest.length > 0 && strongest.length < domains.length ? `今回のゲームでは、${strongest.join('・')}の課題で高い成績を記録しました。` : '';
    frame(`<main class="result-shell">
      <section class="result-hero iq-hero"><div class="iq-content"><div class="eyebrow">ミッション完了</div><h1>あなたの観測記録</h1><div class="iq-label">ゲーム内概算IQ</div><div class="iq-score">${profile.estimate === null ? '<span class="iq-unavailable">—</span>' : `<small>約</small>${profile.estimate}`}</div><p class="iq-note">${profile.estimate === null ? '6課題の完了記録が不足しているため、概算値は算出できません。' : '6課題の得点を4領域にまとめた、ゲーム内の参考値です。100は換算式の中央にあたります。'}</p><p class="iq-disclaimer">ゲーム独自の暫定換算です。年齢別の標準化・正式IQとの比較は未検証です。</p></div><div class="completed-ring"><b>6/6</b><small>復旧完了</small></div></section>
      <div class="section-head"><h2>あなたの認知プロフィール</h2><span>ゲーム内得点</span></div>
      ${observation ? `<p class="profile-observation">${observation}</p>` : ''}<div class="domain-row profile-grid">${domains.map(domainCard).join('')}</div>
      <div class="section-head"><h2>6つの課題の成績</h2></div><div class="result-grid">${results.map(card).join('')}</div>
      <div class="button-row result-actions">${primary('もう一度プレイする', 'finish-home')}</div></main>`);
  }
  function openModal(title, text, confirm, action) {
    if (modal) return;
    modal = true;
    clearTimeout(automatic);
    const container = document.createElement('div'); container.className = 'modal-backdrop'; container.id = 'modal';
    container.innerHTML = `<section class="glass" role="dialog" aria-modal="true" aria-labelledby="modal-title"><h2 id="modal-title">${title}</h2><p>${text}</p><div class="button-row">${primary(confirm, action)}${secondary('キャンセル', 'modal-close')}</div></section>`;
    app.appendChild(container); container.querySelector('button').focus();
  }
  function closeModal() {
    $('modal')?.remove(); modal = false;
    if (mode === 'intro') automatic = setTimeout(() => show('arrival'), TRANSITION.intro);
    if (mode === 'arrival') automatic = setTimeout(() => show('brief'), TRANSITION.arrival);
    if (mode === 'activate') automatic = setTimeout(() => show('measure'), TRANSITION.activate);
    if (mode === 'rest' && !restHeld) automatic = setTimeout(nextStage, TRANSITION.rest);
    if (mode === 'ending') automatic = setTimeout(() => show('results'), TRANSITION.ending);
  }
  async function startPractice() {
    if (mode !== 'brief' || audioActionPending) return;
    if (I.isSpan(stage().id)) {
      audioActionPending = true;
      const status = $('stage-audio-status');
      status.textContent = '音声を準備しています。';
      try { await audioReady(); }
      catch { if (status.isConnected) status.textContent = '音声を再生できませんでした。音声環境を確認してもう一度お試しください。'; return; }
      finally { audioActionPending = false; }
    }
    if (mode === 'brief') show('practice');
  }
  async function beginRestoration() {
    if (mode !== 'practice' || !practiceFeedback?.passed || audioActionPending) return;
    if (I.isSpan(stage().id)) {
      audioActionPending = true;
      try { await audioReady(); }
      catch { if (mode === 'practice') show('brief'); return; }
      finally { audioActionPending = false; }
    }
    if (mode === 'practice') show('activate');
  }
  async function action(name) {
    switch (name) {
      case 'start': show('setup'); break;
      case 'home': session = null; show('title'); break;
      case 'confirm-start': confirmStart(); break;
      case 'intro-next': show('arrival'); break;
      case 'sound': quiet = !quiet; if (!quiet) { try { await audioReady(); } catch { quiet = true; } } playAmbient(); { const button = app.querySelector('[data-action="sound"]'); if (button) { button.textContent = quiet ? '◌ 無音' : '♪ 演出音'; button.setAttribute('aria-pressed', String(!quiet)); } } break;
      case 'start-practice': startPractice(); break;
      case 'practice-next': if (practiceFeedback?.passed) beginRestoration(); else show('practice'); break;
      case 'backspace': if (active && accepting) { answerDigits.pop(); updateDigits(); } break;
      case 'submit-digits': if (active && accepting && answerDigits.length === active.item.length) submit(answerDigits.slice()); break;
      case 'interrupt': if (active) interruptTrial('manual-pause'); else if (practiceFeedback) show('brief'); break;
      case 'continue-interrupted': resumeInterrupted(); break;
      case 'skip-stage': if (active) interruptTrial('manual-pause'); openModal('この部屋をスキップ', '次の区画へ進みます。観測記録の概算IQは今回算出できなくなります。', '次の区画へ', 'confirm-skip'); break;
      case 'confirm-skip': closeModal(); skipStage(); break;
      case 'hold-rest': restHeld = !restHeld; clearTimeout(automatic); $('rest-text').textContent = restHeld ? '休憩中です。準備ができたら次の区画へ進んでください。' : 'まもなく次の区画へ移動します。'; app.querySelector('[data-action="hold-rest"]').textContent = restHeld ? '自動移動を再開' : '休憩する'; if (!restHeld) automatic = setTimeout(nextStage, TRANSITION.rest); break;
      case 'next-stage': nextStage(); break;
      case 'show-results': show('results'); break;
      case 'leave': if (active) interruptTrial('manual-pause'); openModal('ミッションを終了', '今回の進行を終了してタイトルへ戻ります。', '終了する', 'finish-home'); break;
      case 'finish-home': session = null; active = null; show('title'); break;
      case 'modal-close': closeModal(); break;
    }
  }
  app.addEventListener('click', event => {
    const btn = event.target.closest('button'); if (!btn || btn.disabled || (modal && !btn.closest('#modal'))) return;
    if (btn.dataset.action) { action(btn.dataset.action); return; }
    if (!active || !accepting) return;
    if (btn.dataset.choice !== undefined) submit(Number(btn.dataset.choice));
    else if (btn.dataset.match !== undefined) submit(Number(btn.dataset.match));
    else if (btn.dataset.digit !== undefined && answerDigits.length < active.item.length) { answerDigits.push(Number(btn.dataset.digit)); updateDigits(); }
  });
  document.addEventListener('keydown', event => {
    if (!active || !accepting || modal || event.ctrlKey || event.altKey || event.metaKey || event.repeat) return;
    if (I.isSpan(stage().id)) {
      if (/^[0-9]$/.test(event.key) && answerDigits.length < active.item.length) { event.preventDefault(); answerDigits.push(Number(event.key)); updateDigits(); }
      else if (event.key === 'Backspace') { event.preventDefault(); answerDigits.pop(); updateDigits(); }
      else if (event.key === 'Enter' && answerDigits.length === active.item.length) { event.preventDefault(); submit(answerDigits.slice()); }
    } else if (stage().id === 'matching' && /^[1-9]$/.test(event.key)) { event.preventDefault(); submit(Number(event.key)); }
    else if (active.item.candidates && /^[1-6]$/.test(event.key) && Number(event.key) <= active.item.candidates.length) { event.preventDefault(); submit(Number(event.key) - 1); }
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden && active) interruptTrial('screen-hidden'); });
  addEventListener('pagehide', () => { if (active && session) { const a = active; active = null; E.commitTrial(session, a.item, null, performance.now(), { interruption: 'app-closed' }); session.phase = 'interrupted'; } });
  addEventListener('orientationchange', () => { if (active) interruptTrial('orientation-change'); });
  addEventListener('resize', () => {
    clearTimeout(layoutEvent); layoutEvent = setTimeout(() => {
      if (!active || !sizeAtTrial) return;
      const current = environment();
      if (current.orientation !== sizeAtTrial.orientation) interruptTrial('orientation-change');
      else if (Math.abs(current.viewportWidth - sizeAtTrial.viewportWidth) > 40 || Math.abs(current.viewportHeight - sizeAtTrial.viewportHeight) > 100) interruptTrial('viewport-change');
    }, 100);
  });
  const checks = I.validate();
  if (checks.errors.length) app.textContent = '問題セットの検証に失敗しました。';
  else show('title');
})();
