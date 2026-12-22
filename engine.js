(function (root) {
  'use strict';
  const I = typeof module !== 'undefined' && module.exports ? require('./items.js') : root.NEXUS_ITEMS;
  const VERSION = 1;
  const GAME_SCORE_VERSION = 'nexus-game-score-1.0.0';
  const STORAGE_KEY = 'nexus.alpha.session.v1';
  const uuid = () => globalThis.crypto?.randomUUID?.() || `nexus-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  const round = n => Math.round(n * 10) / 10;
  function createSession(consent, environment, now = Date.now()) {
    return {
      schemaVersion: VERSION, sessionId: uuid(), testVersion: I.VERSION, scoringVersion: I.RULES,
      normVersion: null, scoringModelVersion: null, startedAt: new Date(now).toISOString(), finishedAt: null,
      language: 'ja-JP', consent, environment, stageIndex: 0,
      phase: 'brief', pending: null, flags: [], stages: I.stages.map(s => ({
        id: s.id, itemSet: `${I.VERSION}/${s.id}`, status: 'pending', cursor: 0,
        practiceCursor: 0, practicePassed: false, elapsedMs: 0, trials: [], stopReason: null
      }))
    };
  }
  function startTrial(session, item, practice, time, environment, clockId) {
    if (session.pending) throw new Error('trial already pending');
    session.pending = {
      stage: I.stages[session.stageIndex].id, itemId: item.id, difficulty: item.difficulty,
      practice, length: item.length ?? null, clockId, onsetMs: round(time), responseOnsetMs: I.isSpan(I.stages[session.stageIndex].id) ? null : round(time),
      environment, presentation: I.isSpan(I.stages[session.stageIndex].id) ? 'recorded-ja-1' : 'visual-fixed-1'
    };
    return session.pending;
  }
  function markResponseOnset(session, time) {
    if (session.pending) session.pending.responseOnsetMs = round(time);
  }
  function commitTrial(session, item, response, end, options = {}) {
    const pending = session.pending;
    if (!pending || pending.itemId !== item.id) throw new Error('trial mismatch');
    const stage = I.stages[session.stageIndex];
    const record = session.stages[session.stageIndex];
    const valid = !options.interruption;
    const applicableEnd = Math.max(pending.onsetMs, end ?? pending.onsetMs);
    const timedOut = options.reason === 'response-time-limit' || options.reason === 'time-limit';
    const rt = response !== null && pending.responseOnsetMs !== null && valid && !timedOut ? round(Math.max(0, applicableEnd - pending.responseOnsetMs)) : null;
    const entry = { ...pending, endMs: round(applicableEnd), durationMs: round(applicableEnd - pending.onsetMs), response, rtMs: rt,
      isCorrect: valid && response !== null && !timedOut ? I.correct(stage, item, response) : null, noResponse: valid && (response === null || timedOut),
      valid, technicalInterruption: options.interruption || null, termination: options.reason || 'response' };
    if (valid && I.isSpan(stage.id) && response !== null) {
      const expected = I.expected(stage, item);
      entry.partialCorrect = response.filter((d, n) => d === expected[n]).length;
      entry.errorType = timedOut ? 'timeout' : entry.isCorrect ? null : response.length !== expected.length ? 'length' : JSON.stringify(response.slice().sort()) === JSON.stringify(expected.slice().sort()) ? 'order' : 'digit';
    }
    if (valid && stage.id === 'rotation' && response !== null && !entry.isCorrect) entry.errorType = I.canon(item.candidates[response]) === I.canon(item.reference.map(([x, y, z]) => [-x, y, z])) ? 'mirror' : 'different-solid';
    record.trials.push(entry);
    session.pending = null;
    if (pending.practice) {
      record.practiceCursor += 1;
      if (entry.isCorrect) record.practicePassed = true;
    } else {
      record.cursor += 1;
      record.elapsedMs = Math.max(0, record.elapsedMs + (options.elapsedMs ?? entry.durationMs));
    }
    if (!valid) session.flags.push({ stage: stage.id, itemId: item.id, flag: options.interruption, clockId: pending.clockId, atMs: entry.endMs });
    return entry;
  }
  function shouldStop(stage, record) {
    if (stage.duration && record.elapsedMs >= stage.duration) return 'time-limit';
    if (record.cursor >= stage.items.length) return 'item-limit';
    if (I.isSpan(stage.id) && record.cursor % 2 === 0 && record.cursor > 0) {
      const previous = stage.items[record.cursor - 1].length;
      const recent = record.trials.filter(t => !t.practice && t.length === previous).slice(-2);
      if (recent.length === 2 && recent.every(t => t.valid && (t.isCorrect === false || t.noResponse))) return 'two-failed-same-length';
    }
    return null;
  }
  function finishStage(session, reason) {
    const stage = session.stages[session.stageIndex];
    stage.status = reason.startsWith('skipped') ? 'skipped' : 'completed';
    stage.stopReason = reason;
    session.phase = 'rest';
    session.pending = null;
  }
  function advanceStage(session) {
    if (session.stageIndex >= I.stages.length - 1) {
      session.phase = 'ending';
      session.finishedAt = new Date().toISOString();
    } else {
      session.stageIndex += 1;
      session.phase = 'brief';
    }
  }
  function median(values) {
    if (!values.length) return null;
    const sorted = values.slice().sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return round(sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2);
  }
  function summarize(stage, record) {
    const trials = record.trials.filter(t => !t.practice);
    const valid = trials.filter(t => t.valid);
    const correct = valid.filter(t => t.isCorrect === true);
    const answered = valid.filter(t => !t.noResponse);
    return {
      id: stage.id, status: record.status, stopReason: record.stopReason, elapsedMs: round(record.elapsedMs),
      presented: trials.length, valid: valid.length, correct: correct.length, incorrect: answered.length - correct.length,
      unanswered: valid.filter(t => t.noResponse).length, excluded: trials.length - valid.length,
      unpresented: stage.id === 'matching' ? null : stage.items.length - trials.length,
      rtMedianMs: median(answered.map(t => t.rtMs).filter(Number.isFinite)),
      maxSpan: I.isSpan(stage.id) ? Math.max(0, ...correct.map(t => t.length)) : null,
      partialCorrect: I.isSpan(stage.id) ? valid.reduce((total, t) => total + (t.partialCorrect || 0), 0) : null,
      validForNorms: false
    };
  }
  function summary(session) {
    return I.stages.map((stage, n) => summarize(stage, session.stages[n]));
  }
  function gameProfile(results) {
    const clamp01 = value => Math.max(0, Math.min(1, value));
    const stageScores = results.map((result, index) => {
      if (result.status !== 'completed' || !result.valid) return null;
      const stage = I.stages[index];
      const available = Math.max(1, stage.items.length - result.excluded);
      if (I.isSpan(stage.id)) {
        const maxLength = stage.items.at(-1).length;
        return clamp01(0.75 * result.maxSpan / maxLength + 0.25 * result.correct / available);
      }
      if (stage.id === 'matching') {
        const answered = result.correct + result.incorrect;
        const accuracy = answered > 0 ? result.correct / answered : 0;
        return clamp01(result.correct / 60) * accuracy;
      }
      return clamp01(result.correct / available);
    });
    const average = indices => indices.every(i => stageScores[i] !== null)
      ? indices.reduce((total, i) => total + stageScores[i], 0) / indices.length : null;
    const domains = [average([0, 5]), average([1]), average([2, 3]), average([4])];
    const composite = domains.every(score => score !== null)
      ? domains.reduce((total, score) => total + score, 0) / domains.length : null;
    // A game convention: 0–100% game achievement maps to 70–130, rounded to 5.
    // There is no population distribution or age-based calibration behind this number.
    return {
      version: GAME_SCORE_VERSION,
      domains: domains.map(score => score === null ? null : Math.round(score * 100)),
      estimate: composite === null ? null : Math.round((70 + 60 * composite) / 5) * 5
    };
  }
  function canExport(session) {
    return !!session?.consent?.research && !!session.consent.ageYears && (session.consent.ageYears >= 18 || session.consent.guardian);
  }
  function snapshot(session) {
    return { ...session, summary: summary(session) };
  }
  function persist(session, storage) {
    if (!session?.consent?.localSave) return false;
    try { (storage ?? root.localStorage).setItem(STORAGE_KEY, JSON.stringify(session)); return true; } catch { return false; }
  }
  function load(storage) {
    try {
      const value = JSON.parse((storage ?? root.localStorage).getItem(STORAGE_KEY));
      if (value?.schemaVersion === VERSION && value.testVersion === I.VERSION && value.scoringVersion === I.RULES && value.stages?.length === 6) return value;
    } catch { /* unavailable or invalid local data */ }
    return null;
  }
  function erase(storage) {
    try { const store = storage ?? root.localStorage; store.removeItem(STORAGE_KEY); return !store.getItem(STORAGE_KEY); } catch { return false; }
  }
  function recover(session) {
    if (session.pending) {
      const stage = I.stages[session.stageIndex];
      const item = session.pending.practice ? stage.practice[(session.stages[session.stageIndex].practiceCursor) % stage.practice.length] : stage.items[session.stages[session.stageIndex].cursor];
      if (item) commitTrial(session, item, null, session.pending.onsetMs, { interruption: 'app-closed', elapsedMs: 0 });
      session.phase = 'interrupted';
    } else if (session.phase === 'measure') {
      session.phase = 'interrupted';
      session.flags.push({ stage: I.stages[session.stageIndex].id, flag: 'app-closed-between-trials' });
    }
    return session;
  }
  const api = { createSession, startTrial, markResponseOnset, commitTrial, shouldStop, finishStage, advanceStage, summarize, summary, gameProfile, snapshot, canExport, persist, load, erase, recover, STORAGE_KEY };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.NEXUS_ENGINE = api;
})(typeof window !== 'undefined' ? window : globalThis);
