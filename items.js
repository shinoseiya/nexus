(function (root) {
  'use strict';

  const VERSION = 'nexus-original-alpha-1.0.0';
  const RULES = 'nexus-scoring-alpha-1.0.0';
  function rng(seed) {
    return () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
  }
  const rand = rng(20261222);
  const int = (n, random = rand) => Math.floor(random() * n);
  function shuffle(array, random = rand) {
    const out = array.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = int(i + 1, random);
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }
  const key = value => JSON.stringify(value);
  function choiceItem(id, difficulty, correct, wrong, extra = {}) {
    const candidates = shuffle([correct, ...wrong]);
    return { id, difficulty, ...extra, candidates, answer: candidates.findIndex(c => key(c) === key(correct)) };
  }

  // Matrix dimensions are independently defined by explicit row and column rules.
  // Only the completed cell satisfying all dimensions is present among the options.
  function makeMatrix(i, practice = false) {
    const difficulty = practice ? 1 : i < 8 ? 1 : i < 19 ? 2 : 3;
    const size = difficulty === 1 ? 2 : 3;
    const base = int(5), count = int(4), fill = int(2);
    const style = int(3), delta = 1 + int(3);
    const cell = (r, c) => {
      if (difficulty === 1) return [(base + (style === 1 ? c : r)) % 5, 1 + (count + (style === 1 ? r : c)) % 4, fill];
      if (difficulty === 2) return [(base + (style === 0 ? r : c) + (style === 2 ? r : 0)) % 5, 1 + (count + (style === 0 ? c : r)) % 4, (fill + (style === 0 ? r : c)) % 2];
      return [(base + r + c * delta) % 5, 1 + (count + r * delta + c) % 4, (fill + r + c) % 2];
    };
    const missing = size * size - 1;
    const complete = Array.from({ length: size * size }, (_, n) => cell(Math.floor(n / size), n % size));
    const correct = complete[missing];
    const wrong = [
      [(correct[0] + 1) % 5, correct[1], correct[2]],
      [correct[0], correct[1] % 4 + 1, correct[2]],
      [correct[0], correct[1], 1 - correct[2]],
      [(correct[0] + 2) % 5, (correct[1] + 1) % 4 + 1, correct[2]],
      [(correct[0] + 3) % 5, correct[1], 1 - correct[2]]
    ];
    return choiceItem(`${practice ? 'P' : ''}M${i + 1}`, difficulty, correct, wrong, {
      size, missing, grid: complete.map((v, n) => n === missing ? null : v), expected: correct,
      rule: { base, count, fill, style, delta }
    });
  }

  // The 24 proper cube rotations have determinant +1. A reflection is kept
  // separate and is used only when it creates a genuinely different solid.
  const permutations = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
  const rotations = [];
  for (const p of permutations) {
    const parity = ((p[0] > p[1]) + (p[0] > p[2]) + (p[1] > p[2])) % 2 ? -1 : 1;
    for (const a of [-1, 1]) for (const b of [-1, 1]) for (const c of [-1, 1]) {
      if (a * b * c * parity === 1) rotations.push({ p, signs: [a, b, c] });
    }
  }
  function normalize(points) {
    const min = [0, 1, 2].map(axis => Math.min(...points.map(v => v[axis])));
    return points.map(v => v.map((x, a) => x - min[a])).sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
  }
  const rotate = (points, r) => normalize(points.map(v => r.p.map((axis, i) => v[axis] * r.signs[i])));
  const solidKey = points => key(normalize(points));
  const canon = points => rotations.map(r => solidKey(rotate(points, r))).sort()[0];
  const reflect = points => normalize(points.map(([x, y, z]) => [-x, y, z]));
  const directions = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  function neighbors(points) {
    const occupied = new Set(points.map(key));
    const found = new Map();
    for (const v of points) for (const d of directions) {
      const p = v.map((x, a) => x + d[a]);
      if (!occupied.has(key(p))) found.set(key(p), p);
    }
    return [...found.values()];
  }
  function randomSolid(n) {
    const cells = [[0, 0, 0]];
    while (cells.length < n) {
      const next = neighbors(cells);
      cells.push(next[int(next.length)]);
    }
    return normalize(cells);
  }
  function visibleSignature(points) {
    // Isometric positions share a projected coordinate only along the viewing ray.
    // The nearest cube at each coordinate determines the silhouette signature.
    const front = new Map();
    for (const [x, y, z] of points) {
      const p = `${x - y},${x + y - 2 * z}`;
      const depth = x + y + z;
      if (!front.has(p) || front.get(p) < depth) front.set(p, depth);
    }
    const projected = [...front.keys()].map(s => s.split(',').map(Number));
    const mins = [0, 1].map(axis => Math.min(...projected.map(v => v[axis])));
    return projected.map(v => v.map((x, a) => x - mins[a]).join(',')).sort().join('|');
  }
  function makeRotation(i, practice = false) {
    const difficulty = practice ? 1 : i < 4 ? 1 : i < 8 ? 2 : 3;
    const size = practice ? 6 + i : difficulty + 5;
    for (let attempt = 0; attempt < 3000; attempt++) {
      const solid = randomSolid(size);
      const identity = canon(solid), mirror = reflect(solid);
      if (canon(mirror) === identity) continue;
      if ([0, 1, 2].some(a => Math.max(...solid.map(v => v[a])) < 1)) continue;
      const reference = rotate(solid, rotations[int(24)]);
      const correct = rotate(solid, rotations[int(24)]);
      if (visibleSignature(reference) === visibleSignature(correct)) continue;
      const candidates = [correct];
      const forms = new Set([identity]);
      const views = new Set([visibleSignature(correct), visibleSignature(reference)]);
      const add = shape => {
        const form = canon(shape);
        if (forms.has(form)) return;
        const candidate = shuffle(rotations).map(r => rotate(shape, r)).find(s => !views.has(visibleSignature(s)));
        if (candidate) { candidates.push(candidate); forms.add(form); views.add(visibleSignature(candidate)); }
      };
      add(mirror);
      for (let n = 0; n < 40 && candidates.length < 4; n++) add(randomSolid(size));
      if (candidates.length === 4 && forms.has(canon(mirror))) {
        return choiceItem(`${practice ? 'P' : ''}R${i + 1}`, difficulty, correct, candidates.slice(1), { reference });
      }
    }
    throw new Error('3D item creation failed');
  }

  const seenDigits = new Set();
  function digits(id, length, difficulty) {
    for (;;) {
      const sequence = [];
      while (sequence.length < length) {
        const d = int(10);
        if (d !== sequence.at(-1) && d !== sequence.at(-2)) sequence.push(d);
      }
      if (seenDigits.has(key(sequence))) continue;
      seenDigits.add(key(sequence));
      return { id, difficulty, length, sequence };
    }
  }
  function spans(prefix, start, end) {
    return Array.from({ length: (end - start + 1) * 2 }, (_, n) => digits(`${prefix}${n + 1}`, start + Math.floor(n / 2), start + Math.floor(n / 2)));
  }

  const symbols = ['circle', 'diamond', 'triangle', 'cross', 'square', 'bars', 'arch', 'star', 'chevron'];
  const mapping = shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  const practiceMapping = [2, 5, 8];
  function matchingItems(n, practice = false) {
    const out = [];
    const limit = practice ? 3 : 9;
    while (out.length < n) {
      const order = shuffle(Array.from({ length: limit }, (_, i) => i));
      for (const symbol of order) {
        if (out.length === n) break;
        if (symbol === out.at(-1)?.symbol) continue;
        out.push({ id: `${practice ? 'PS' : 'S'}${out.length + 1}`, difficulty: 1, symbol, answer: (practice ? practiceMapping : mapping)[symbol] });
      }
    }
    return out;
  }

  function allOrders(n) {
    if (n === 1) return [[0]];
    return allOrders(n - 1).flatMap(order => Array.from({ length: n }, (_, i) => [...order.slice(0, i), n - 1, ...order.slice(i)]));
  }
  function validOrder(order, conditions) {
    return conditions.every(([a, b]) => order.indexOf(a) < order.indexOf(b));
  }
  function makeLogic(i, practice = false) {
    const difficulty = practice ? 1 : i < 4 ? 1 : i < 8 ? 2 : 3;
    const n = difficulty === 1 ? 4 : 5;
    const target = shuffle(Array.from({ length: n }, (_, j) => j));
    const mode = practice ? 'first' : ['first', 'last', 'first', 'last', 'order', 'order'][i % 6];
    let conditions = [];
    if (mode === 'order') {
      for (let j = 0; j < n - 1; j++) conditions.push([target[j], target[j + 1]]);
    } else {
      const chain = target.slice();
      for (let j = 1; j < n; j++) {
        const parent = int(j);
        conditions.push(mode === 'first' ? [chain[parent], chain[j]] : [chain[j - 1], chain[j]]);
      }
    }
    conditions = shuffle(conditions);
    const solutions = allOrders(n).filter(order => validOrder(order, conditions));
    if (mode === 'order') {
      const correct = solutions[0];
      const wrong = shuffle(allOrders(n).filter(o => !validOrder(o, conditions))).slice(0, 3);
      return choiceItem(`${practice ? 'PL' : 'L'}${i + 1}`, difficulty, correct, wrong, { n, mode, conditions });
    }
    const index = mode === 'first' ? 0 : n - 1;
    const correct = solutions[0][index];
    const wrong = shuffle(Array.from({ length: n }, (_, j) => j).filter(j => j !== correct)).slice(0, 3);
    return choiceItem(`${practice ? 'PL' : 'L'}${i + 1}`, difficulty, correct, wrong, { n, mode, conditions });
  }

  const matrixSignature = item => key(item.grid);
  const rotationSignature = item => [canon(item.reference), canon(reflect(item.reference))].sort()[0];
  const logicSignature = item => key([item.mode, item.conditions.map(key).sort()]);
  function uniqueSet(make, signature, count) {
    const used = new Set();
    function add(i, practice) {
      for (let attempt = 0; attempt < 500; attempt++) {
        const item = make(i, practice), token = signature(item);
        if (!used.has(token)) { used.add(token); return item; }
      }
      throw new Error('unique problem creation failed');
    }
    return { items: Array.from({ length: count }, (_, i) => add(i, false)), practice: Array.from({ length: 3 }, (_, i) => add(i, true)) };
  }
  const stages = [
    { id: 'matrix', room: '暗号解析室', name: '行列推理', system: '制御回路', domain: '推理', instruction: '図形の並びに共通するきまりを見つけ、空欄に入る図形を選んでください。色だけで見分ける必要はありません。', practiceHint: '縦と横のきまりを見比べ、形・数・塗り方を確かめましょう。', timeText: '30問・最長7分30秒', duration: 450000, ...uniqueSet(makeMatrix, matrixSignature, 30) },
    { id: 'rotation', room: '立体制御室', name: '立体回転', system: '観測レンズ', domain: '視空間', instruction: '見本の立体を頭の中で回転させ、同じ形の立体を選んでください。向きは違っても、形を変えずに一致するものが答えです。', practiceHint: '立方体のつながり方を見比べてください。裏返した鏡像は回転だけでは一致しません。', timeText: '12問・最長3分', duration: 180000, ...uniqueSet(makeRotation, rotationSignature, 12) },
    { id: 'forward', room: '記録保管庫', name: '数字の順唱', system: '記録装置', domain: '記憶', instruction: '日本語で読み上げられる数字を聞いて、聞いた順番と同じ順番で入力してください。数字は一度だけ流れます。', practiceHint: '聞こえた数字を、最初から最後まで同じ順番で入力してください。', timeText: '各桁2試行・最大8桁', items: spans('F', 3, 8), practice: [digits('PF1', 2, 1), digits('PF2', 2, 1), digits('PF3', 3, 1)] },
    { id: 'backward', room: '信号処理室', name: '数字の逆唱', system: '通信装置', domain: '記憶', instruction: '読み上げられる数字を聞き、最後の数字から最初の数字へ、逆の順番で入力してください。数字は一度だけ流れます。', practiceHint: 'たとえば「2、7」と聞いたら、7、2 の順に入力します。', timeText: '各桁2試行・最大7桁', items: spans('B', 2, 7), practice: [digits('PB1', 2, 1), digits('PB2', 2, 1), digits('PB3', 3, 1)] },
    { id: 'matching', room: '動力制御室', name: '記号照合', system: '動力炉', domain: '処理速度', instruction: '上の対応表を見て、中央に出る記号に対応する数字を選んでください。本試行は90秒間です。できるだけ速く、正確に答えてください。', practiceHint: '対応表から中央の記号を探し、その下の数字を選びます。', timeText: '90秒間', duration: 90000, items: matchingItems(300), practice: matchingItems(3, true) },
    { id: 'logic', room: '中央演算室', name: '条件推理', system: '中央演算装置', domain: '推理', instruction: '手順の前後関係を読んで、すべての条件を満たす答えを選んでください。「前」は、すぐ前とは限りません。', practiceHint: '条件を一つずつ確かめ、どの順番になっても成り立つ答えを考えましょう。', timeText: '12問・最長4分', duration: 240000, ...uniqueSet(makeLogic, logicSignature, 12) }
  ];
  const isSpan = id => id === 'forward' || id === 'backward';
  const expected = (stage, item) => isSpan(stage.id) ? (stage.id === 'backward' ? item.sequence.slice().reverse() : item.sequence.slice()) : item.answer;
  const correct = (stage, item, response) => key(expected(stage, item)) === key(response);

  function validate() {
    const ids = new Set();
    const errors = [];
    for (const [id, signature] of [['matrix', matrixSignature], ['rotation', rotationSignature], ['logic', logicSignature]]) {
      const stage = stages.find(s => s.id === id);
      const bank = [...stage.items, ...stage.practice];
      if (new Set(bank.map(signature)).size !== bank.length) errors.push(`duplicate stimulus ${id}`);
    }
    for (const stage of stages) for (const item of [...stage.items, ...stage.practice]) {
      if (ids.has(item.id)) errors.push(`duplicate ID ${item.id}`);
      ids.add(item.id);
      if (item.candidates && new Set(item.candidates.map(key)).size !== item.candidates.length) errors.push(`duplicate choice ${item.id}`);
      if (stage.id === 'matrix' && item.candidates.filter(c => key(c) === key(item.expected)).length !== 1) errors.push(`matrix key ${item.id}`);
      if (stage.id === 'rotation' && (item.candidates.filter(c => canon(c) === canon(item.reference)).length !== 1 || new Set(item.candidates.map(visibleSignature)).size !== item.candidates.length)) errors.push(`rotation key ${item.id}`);
      if (stage.id === 'logic') {
        const solutions = allOrders(item.n).filter(order => validOrder(order, item.conditions));
        const valid = item.candidates.filter(c => item.mode === 'order' ? validOrder(c, item.conditions) : solutions.every(o => o[item.mode === 'first' ? 0 : item.n - 1] === c));
        if (!solutions.length || valid.length !== 1 || key(valid[0]) !== key(item.candidates[item.answer])) errors.push(`logic key ${item.id}`);
      }
      if (isSpan(stage.id) && (item.sequence.length !== item.length || item.sequence.some(d => d < 0 || d > 9))) errors.push(`span ${item.id}`);
    }
    return { errors, items: ids.size, version: VERSION };
  }

  const api = { VERSION, RULES, stages, isSpan, expected, correct, symbols, mapping, practiceMapping, validate, canon, visibleSignature };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.NEXUS_ITEMS = api;
})(typeof window !== 'undefined' ? window : globalThis);
