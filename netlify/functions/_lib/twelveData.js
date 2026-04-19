async function fetchTimeSeries({ symbol, interval, outputsize = 200 }) {
  const apiKey = process.env.TWELVE_DATA_API_KEY;
  if (!apiKey) throw new Error('Missing TWELVE_DATA_API_KEY');
  const url = new URL('https://api.twelvedata.com/time_series');
  url.searchParams.set('symbol', symbol);
  url.searchParams.set('interval', interval);
  url.searchParams.set('outputsize', String(outputsize));
  url.searchParams.set('timezone', 'UTC');
  url.searchParams.set('apikey', apiKey);

  const res = await fetch(url.toString());
  const json = await res.json();
  if (!res.ok || json.status === 'error' || !Array.isArray(json.values)) {
    throw new Error(json.message || 'Twelve Data request failed');
  }
  return json.values.map((row) => ({
    datetime: row.datetime,
    open: Number(row.open),
    high: Number(row.high),
    low: Number(row.low),
    close: Number(row.close)
  })).reverse();
}

module.exports = { fetchTimeSeries };
