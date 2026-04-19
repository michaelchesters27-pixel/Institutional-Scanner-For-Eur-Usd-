const { DateTime } = require('luxon');
const { getSupabase } = require('./_lib/supabase');
const { formatDisplay } = require('./_lib/scanner');

exports.handler = async function handler() {
  try {
    const supabase = getSupabase();
    const [{ data: state, error: stateError }, { data: ideas, error: ideasError }, { data: counts, error: countsError }] = await Promise.all([
      supabase.from('scanner_state').select('*').eq('id', 1).single(),
      supabase.from('trade_ideas').select('*').order('created_at', { ascending: false }).limit(25),
      supabase.from('trade_ideas').select('status')
    ]);

    if (stateError) throw stateError;
    if (ideasError) throw ideasError;
    if (countsError) throw countsError;

    const stats = { total: 0, won: 0, lost: 0, passed: 0, expired: 0, winRate: 0 };
    for (const row of counts || []) {
      stats.total += 1;
      if (row.status === 'WON') stats.won += 1;
      if (row.status === 'LOST') stats.lost += 1;
      if (row.status === 'PASSED') stats.passed += 1;
      if (row.status === 'EXPIRED') stats.expired += 1;
    }
    const settled = stats.won + stats.lost;
    stats.winRate = settled ? Number(((stats.won / settled) * 100).toFixed(1)) : 0;

    const formattedIdeas = (ideas || []).map((row) => ({
      ...row,
      created_at_display: formatDisplay(row.created_at)
    }));

    return {
      statusCode: 200,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        state: {
          ...state,
          last_scan_display: formatDisplay(state.last_scan_at),
          next_scan_display: formatDisplay(state.next_scan_at),
          asia_high: state.asia_high,
          asia_low: state.asia_low
        },
        latestIdea: formattedIdeas[0] || null,
        ideas: formattedIdeas,
        stats,
        serverTime: DateTime.now().setZone('Europe/London').toISO()
      })
    };
  } catch (error) {
    return {
      statusCode: 500,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ error: error.message })
    };
  }
};
