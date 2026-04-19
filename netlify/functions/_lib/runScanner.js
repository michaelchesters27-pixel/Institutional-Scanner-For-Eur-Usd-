const { DateTime } = require('luxon');
const { getSupabase } = require('./supabase');
const { fetchTimeSeries } = require('./twelveData');
const { scheduleState, evaluateScanner, evaluateTradeOutcome } = require('./scanner');

async function updateStateOnly({ current_state, title, message, bias = null, pdh = null, pdl = null, asia_high = null, asia_low = null, nextScanISO = null, checklist = [] }) {
  const supabase = getSupabase();
  const payload = {
    id: 1,
    current_state,
    title,
    message,
    bias,
    pdh,
    pdl,
    asia_high,
    asia_low,
    next_scan_at: nextScanISO,
    checklist,
    last_scan_at: DateTime.utc().toISO(),
    updated_at: DateTime.utc().toISO()
  };
  const { error } = await supabase.from('scanner_state').upsert(payload);
  if (error) throw error;
  return payload;
}

async function syncTradeOutcomes(m5) {
  const supabase = getSupabase();
  const { data: activeTrades, error } = await supabase
    .from('trade_ideas')
    .select('*')
    .eq('status', 'ACTIVE')
    .order('created_at', { ascending: false })
    .limit(50);
  if (error) throw error;

  for (const trade of activeTrades || []) {
    const outcome = evaluateTradeOutcome(trade, m5);
    if (!outcome) continue;
    const { error: updateError } = await supabase
      .from('trade_ideas')
      .update(outcome)
      .eq('id', trade.id);
    if (updateError) throw updateError;
  }
}

async function maybeLogCandidate(candidate) {
  if (!candidate || !candidate.fingerprint) return null;
  if (!['BUY_IDEA', 'SELL_IDEA', 'TRADE_PASSED'].includes(candidate.signal_state)) return null;

  const supabase = getSupabase();
  const { data: existing, error: existingError } = await supabase
    .from('trade_ideas')
    .select('id')
    .eq('fingerprint', candidate.fingerprint)
    .maybeSingle();
  if (existingError && existingError.code !== 'PGRST116') throw existingError;
  if (existing) return existing.id;

  const payload = {
    ...candidate,
    symbol: 'EUR/USD'
  };
  const { data, error } = await supabase
    .from('trade_ideas')
    .insert(payload)
    .select('id')
    .single();
  if (error) throw error;
  return data.id;
}

async function runScanner() {
  const nowLondon = DateTime.now().setZone('Europe/London');
  const schedule = scheduleState(nowLondon);

  if (schedule.isClosed) {
    await updateStateOnly({
      current_state: 'MARKET_CLOSED',
      title: 'Market closed',
      message: schedule.message,
      nextScanISO: schedule.nextScan.toUTC().toISO(),
      checklist: [
        { label: 'Weekday trading window', ok: false },
        { label: 'Scanner allowed to run', ok: false }
      ]
    });
    return { ok: true, mode: 'closed', message: schedule.message };
  }

  const [m5, h1, daily] = await Promise.all([
    fetchTimeSeries({ symbol: 'EUR/USD', interval: '5min', outputsize: 320 }),
    fetchTimeSeries({ symbol: 'EUR/USD', interval: '1h', outputsize: 180 }),
    fetchTimeSeries({ symbol: 'EUR/USD', interval: '1day', outputsize: 5 })
  ]);

  await syncTradeOutcomes(m5);
  const result = evaluateScanner({ h1, m5, daily });
  const loggedTradeId = await maybeLogCandidate(result.candidate);

  const supabase = getSupabase();
  const statePayload = {
    id: 1,
    current_state: result.state.current_state,
    title: result.state.title,
    message: result.state.message,
    bias: result.state.bias,
    pdh: result.state.pdh,
    pdl: result.state.pdl,
    asia_high: result.state.asiaHigh,
    asia_low: result.state.asiaLow,
    next_scan_at: schedule.nextScan.toUTC().toISO(),
    last_scan_at: DateTime.utc().toISO(),
    latest_trade_id: loggedTradeId,
    last_signal_fingerprint: result.candidate?.fingerprint || null,
    checklist: result.state.checklist || [],
    updated_at: DateTime.utc().toISO()
  };
  const { error } = await supabase.from('scanner_state').upsert(statePayload);
  if (error) throw error;

  return {
    ok: true,
    mode: schedule.mode,
    state: result.state.current_state,
    candidate: result.candidate?.signal_state || null
  };
}

module.exports = { runScanner };
