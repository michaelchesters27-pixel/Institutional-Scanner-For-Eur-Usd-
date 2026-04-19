const { DateTime } = require('luxon');

const PIP = 0.0001;
const SWEEP_BUFFER = 3 * PIP;
const STOP_BUFFER = 2 * PIP;

function toLondon(dtLike) {
  if (!dtLike) return null;
  return DateTime.fromISO(dtLike, { zone: 'UTC' }).setZone('Europe/London');
}

function scheduleState(nowLondon = DateTime.now().setZone('Europe/London')) {
  const weekday = nowLondon.weekday; // 1=Mon ... 7=Sun
  const minutes = nowLondon.hour * 60 + nowLondon.minute;

  const isWeekend = weekday >= 6;
  if (isWeekend) {
    const monday = nowLondon.plus({ days: (8 - weekday) % 7 || 1 }).startOf('day').set({ hour: 7, minute: 0, second: 0, millisecond: 0 });
    return { isClosed: true, reason: 'weekend', nextScan: monday, message: 'Market closed — next scan Monday 07:00' };
  }

  if (minutes < 7 * 60) {
    const next = nowLondon.startOf('day').set({ hour: 7, minute: 0, second: 0, millisecond: 0 });
    return { isClosed: true, reason: 'before_open', nextScan: next, message: `Scanner offline — next scan ${next.toFormat('ccc HH:mm')}` };
  }

  if (minutes >= 22 * 60) {
    const nextDay = nowLondon.plus({ days: 1 }).startOf('day');
    let next = nextDay.set({ hour: 7, minute: 0, second: 0, millisecond: 0 });
    if (weekday === 5) {
      next = nowLondon.plus({ days: 3 }).startOf('day').set({ hour: 7, minute: 0, second: 0, millisecond: 0 });
      return { isClosed: true, reason: 'weekend_pending', nextScan: next, message: 'Market closed — next scan Monday 07:00' };
    }
    return { isClosed: true, reason: 'after_close', nextScan: next, message: `Scanner offline — next scan ${next.toFormat('ccc HH:mm')}` };
  }

  if (minutes <= 17 * 60) {
    const quarter = Math.ceil(nowLondon.minute / 15) * 15;
    let next = nowLondon.set({ second: 0, millisecond: 0, minute: quarter });
    if (quarter === 60) next = nowLondon.plus({ hours: 1 }).set({ minute: 0, second: 0, millisecond: 0 });
    if (+next <= +nowLondon) next = next.plus({ minutes: 15 });
    return { isClosed: false, mode: 'main', nextScan: next };
  }

  const nextHour = nowLondon.plus({ hours: nowLondon.minute === 0 ? 0 : 1 }).set({ minute: 0, second: 0, millisecond: 0 });
  if (+nextHour <= +nowLondon) nextHour.plus({ hours: 1 });
  return { isClosed: false, mode: 'evening', nextScan: nextHour };
}

function mean(values) {
  if (!values.length) return 0;
  return values.reduce((sum, x) => sum + x, 0) / values.length;
}

function bodyPct(candle) {
  const range = candle.high - candle.low;
  if (range <= 0) return 0;
  return Math.abs(candle.close - candle.open) / range;
}

function ranges(candles) {
  return candles.map((c) => c.high - c.low);
}

function formatDisplay(ts) {
  if (!ts) return null;
  return DateTime.fromISO(ts, { zone: 'utc' }).setZone('Europe/London').toFormat('dd/LL/yyyy, HH:mm:ss');
}

function pickPreviousDayLevel(daily) {
  if (daily.length < 2) throw new Error('Need at least 2 daily candles');
  const prev = daily[daily.length - 2];
  return { pdh: prev.high, pdl: prev.low };
}

function getTodayAsiaLevels(m5) {
  const nowLondon = DateTime.now().setZone('Europe/London');
  const today = nowLondon.toISODate();
  const asiaCandles = m5.filter((c) => {
    const ldt = toLondon(c.datetime);
    return ldt && ldt.toISODate() === today && ldt.hour >= 0 && ldt.hour < 7;
  });
  if (!asiaCandles.length) {
    return { asiaHigh: null, asiaLow: null };
  }
  return {
    asiaHigh: Math.max(...asiaCandles.map((c) => c.high)),
    asiaLow: Math.min(...asiaCandles.map((c) => c.low))
  };
}

function findSwingHighs(candles) {
  const swings = [];
  for (let i = 2; i < candles.length - 2; i += 1) {
    const c = candles[i];
    if (c.high > candles[i - 1].high && c.high > candles[i - 2].high && c.high > candles[i + 1].high && c.high > candles[i + 2].high) {
      swings.push({ index: i, value: c.high, datetime: c.datetime });
    }
  }
  return swings;
}

function findSwingLows(candles) {
  const swings = [];
  for (let i = 2; i < candles.length - 2; i += 1) {
    const c = candles[i];
    if (c.low < candles[i - 1].low && c.low < candles[i - 2].low && c.low < candles[i + 1].low && c.low < candles[i + 2].low) {
      swings.push({ index: i, value: c.low, datetime: c.datetime });
    }
  }
  return swings;
}

function getBias(h1) {
  const highs = findSwingHighs(h1);
  const lows = findSwingLows(h1);
  const lastClose = h1[h1.length - 1]?.close;
  if (highs.length < 2 || lows.length < 2 || !lastClose) return 'NEUTRAL';
  const last2Highs = highs.slice(-2);
  const last2Lows = lows.slice(-2);
  const bullish = last2Highs[1].value > last2Highs[0].value && last2Lows[1].value > last2Lows[0].value && lastClose > last2Lows[1].value;
  const bearish = last2Highs[1].value < last2Highs[0].value && last2Lows[1].value < last2Lows[0].value && lastClose < last2Highs[1].value;
  if (bullish) return 'BULLISH';
  if (bearish) return 'BEARISH';
  return 'NEUTRAL';
}

function levelTargets(direction, entry, levels) {
  if (direction === 'SELL') {
    return [levels.asiaLow, levels.pdl, levels.asiaHigh].filter((x) => Number.isFinite(x) && x < entry).sort((a, b) => b - a);
  }
  return [levels.asiaHigh, levels.pdh, levels.asiaLow].filter((x) => Number.isFinite(x) && x > entry).sort((a, b) => a - b);
}

function evaluateCandidate({ levelName, levelValue, direction, bias, sweepCandle, reclaimCandle, priorCandles, levels }) {
  if (!Number.isFinite(levelValue)) return null;
  const avgRange = mean(ranges(priorCandles.slice(-10)));
  const dispRange = reclaimCandle.high - reclaimCandle.low;
  const displacementOk = bodyPct(reclaimCandle) >= 0.6 && dispRange >= 1.5 * avgRange;

  const entry = reclaimCandle.close;
  const stopLoss = direction === 'SELL' ? sweepCandle.high + STOP_BUFFER : sweepCandle.low - STOP_BUFFER;
  const risk = direction === 'SELL' ? stopLoss - entry : entry - stopLoss;
  const targets = levelTargets(direction, entry, levels);
  const takeProfit = targets[0] ?? null;
  const reward = takeProfit ? (direction === 'SELL' ? entry - takeProfit : takeProfit - entry) : null;
  const rr = reward && risk > 0 ? reward / risk : 0;

  let signalState = direction === 'SELL' ? 'SELL_IDEA' : 'BUY_IDEA';
  let status = 'ACTIVE';
  let note = `Sweep of ${levelName} reclaimed on M5`;
  if (!displacementOk || !takeProfit || rr < 1.5) {
    signalState = 'TRADE_PASSED';
    status = 'PASSED';
    note = !displacementOk
      ? `Passed: displacement not strong enough after ${levelName} sweep`
      : !takeProfit
        ? `Passed: no realistic target found after ${levelName} sweep`
        : `Passed: realistic RR below 1.5 after ${levelName} sweep`;
  }

  const signalTime = DateTime.fromISO(reclaimCandle.datetime, { zone: 'utc' });
  const expiryAt = signalTime.plus({ minutes: 25 });
  return {
    signal_time: signalTime.toISO(),
    signal_state: signalState,
    direction,
    level_name: levelName,
    entry,
    stop_loss: stopLoss,
    take_profit: takeProfit,
    rr_ratio: rr ? Number(rr.toFixed(2)) : null,
    status,
    bias,
    notes: note,
    fingerprint: `${levelName}-${direction}-${reclaimCandle.datetime}`,
    confirmation_deadline: signalTime.plus({ minutes: 15 }).toISO(),
    expiry_at: expiryAt.toISO(),
    meta: {
      displacementOk,
      avgRange,
      sweepTime: sweepCandle.datetime,
      reclaimTime: reclaimCandle.datetime
    }
  };
}

function evaluateScanner({ h1, m5, daily }) {
  const levelsPrev = pickPreviousDayLevel(daily);
  const asia = getTodayAsiaLevels(m5);
  const levels = { ...levelsPrev, ...asia };
  const bias = getBias(h1);
  const completed = m5.slice(0, -1);
  const recentWindow = completed.slice(-8);
  const checklistBase = [
    { label: '1H bias is not neutral', ok: bias !== 'NEUTRAL' },
    { label: 'Asia range exists', ok: Number.isFinite(levels.asiaHigh) && Number.isFinite(levels.asiaLow) },
    { label: 'Previous day levels loaded', ok: Number.isFinite(levels.pdh) && Number.isFinite(levels.pdl) }
  ];

  if (bias === 'NEUTRAL') {
    return {
      state: {
        current_state: 'NO_TRADE',
        title: 'No trade',
        message: '1H bias is neutral',
        bias,
        ...levels,
        checklist: checklistBase.concat([{ label: 'Setup qualified', ok: false }])
      },
      candidate: null
    };
  }

  const levelDefs = [
    { name: 'PDH', value: levels.pdh, sellOnSweepAbove: true },
    { name: 'PDL', value: levels.pdl, buyOnSweepBelow: true },
    { name: 'ASIA_HIGH', value: levels.asiaHigh, sellOnSweepAbove: true },
    { name: 'ASIA_LOW', value: levels.asiaLow, buyOnSweepBelow: true }
  ];

  const candidates = [];
  for (const level of levelDefs) {
    for (let i = Math.max(0, recentWindow.length - 6); i < recentWindow.length; i += 1) {
      const sweep = recentWindow[i];
      const nextCandles = recentWindow.slice(i + 1, i + 4);
      if (!nextCandles.length) continue;

      if (level.sellOnSweepAbove && bias === 'BEARISH' && sweep.high >= level.value + SWEEP_BUFFER) {
        const reclaim = nextCandles.find((c) => c.close < level.value);
        if (reclaim) {
          candidates.push(evaluateCandidate({ levelName: level.name, levelValue: level.value, direction: 'SELL', bias, sweepCandle: sweep, reclaimCandle: reclaim, priorCandles: completed.slice(0, completed.findIndex((x) => x.datetime === reclaim.datetime)), levels }));
        } else {
          candidates.push({ signal_state: 'WE_ARE_CLOSE', direction: 'SELL', level_name: level.name, bias, notes: `Sweep above ${level.name} seen, waiting for reclaim`, fingerprint: `${level.name}-SELL-CLOSE-${sweep.datetime}` });
        }
      }

      if (level.buyOnSweepBelow && bias === 'BULLISH' && sweep.low <= level.value - SWEEP_BUFFER) {
        const reclaim = nextCandles.find((c) => c.close > level.value);
        if (reclaim) {
          candidates.push(evaluateCandidate({ levelName: level.name, levelValue: level.value, direction: 'BUY', bias, sweepCandle: sweep, reclaimCandle: reclaim, priorCandles: completed.slice(0, completed.findIndex((x) => x.datetime === reclaim.datetime)), levels }));
        } else {
          candidates.push({ signal_state: 'WE_ARE_CLOSE', direction: 'BUY', level_name: level.name, bias, notes: `Sweep below ${level.name} seen, waiting for reclaim`, fingerprint: `${level.name}-BUY-CLOSE-${sweep.datetime}` });
        }
      }
    }
  }

  const validCandidates = candidates.filter(Boolean);
  const ranked = validCandidates.sort((a, b) => {
    const order = { BUY_IDEA: 4, SELL_IDEA: 4, TRADE_PASSED: 3, WE_ARE_CLOSE: 2 };
    return (order[b.signal_state] || 1) - (order[a.signal_state] || 1) || (b.rr_ratio || 0) - (a.rr_ratio || 0);
  });
  const best = ranked[0] || null;

  let current_state = 'NO_TRADE';
  let title = 'No trade';
  let message = 'No qualified setup right now';
  if (best?.signal_state === 'BUY_IDEA') {
    current_state = 'BUY_IDEA';
    title = 'Buy idea';
    message = best.notes;
  } else if (best?.signal_state === 'SELL_IDEA') {
    current_state = 'SELL_IDEA';
    title = 'Sell idea';
    message = best.notes;
  } else if (best?.signal_state === 'TRADE_PASSED') {
    current_state = 'TRADE_PASSED';
    title = 'Trade passed';
    message = best.notes;
  } else if (best?.signal_state === 'WE_ARE_CLOSE') {
    current_state = 'WE_ARE_CLOSE';
    title = 'We are close';
    message = best.notes;
  }

  const checklist = checklistBase.concat([
    { label: 'Bias aligned', ok: bias !== 'NEUTRAL' },
    { label: 'Recent sweep detected', ok: Boolean(best) },
    { label: 'Setup qualified', ok: best?.signal_state === 'BUY_IDEA' || best?.signal_state === 'SELL_IDEA' }
  ]);

  return {
    state: {
      current_state,
      title,
      message,
      bias,
      ...levels,
      checklist
    },
    candidate: best
  };
}

function candleHitSequence(candle, trade) {
  const hitStop = trade.direction === 'BUY' ? candle.low <= trade.stop_loss : candle.high >= trade.stop_loss;
  const hitTarget = trade.direction === 'BUY' ? candle.high >= trade.take_profit : candle.low <= trade.take_profit;
  if (hitStop && hitTarget) return 'AMBIGUOUS_STOP_FIRST';
  if (hitTarget) return 'TARGET';
  if (hitStop) return 'STOP';
  return 'NONE';
}

function evaluateTradeOutcome(trade, m5) {
  if (!['ACTIVE'].includes(trade.status)) return null;
  const start = DateTime.fromISO(trade.signal_time || trade.created_at, { zone: 'utc' });
  const expiry = trade.expiry_at ? DateTime.fromISO(trade.expiry_at, { zone: 'utc' }) : start.plus({ minutes: 25 });
  const future = m5.filter((c) => DateTime.fromISO(c.datetime, { zone: 'utc' }) > start);
  for (const candle of future) {
    const cdt = DateTime.fromISO(candle.datetime, { zone: 'utc' });
    if (cdt > expiry) break;
    const hit = candleHitSequence(candle, trade);
    if (hit === 'TARGET') return { status: 'WON', settled_at: cdt.toISO(), result_note: 'Target hit before stop' };
    if (hit === 'STOP' || hit === 'AMBIGUOUS_STOP_FIRST') return { status: 'LOST', settled_at: cdt.toISO(), result_note: hit === 'STOP' ? 'Stop hit before target' : 'Both touched in same candle; counted as stop first' };
  }
  if (DateTime.utc() > expiry) return { status: 'EXPIRED', settled_at: DateTime.utc().toISO(), result_note: 'Trade expired before target or stop' };
  return null;
}

module.exports = {
  scheduleState,
  evaluateScanner,
  evaluateTradeOutcome,
  formatDisplay
};
