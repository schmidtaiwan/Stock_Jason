import { mkdir, writeFile } from 'node:fs/promises';

const results = [];
for (const symbol of ['^SOX', '^TWII']) {
  let result;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const host = attempt % 2 ? 'query2' : 'query1';
      const url = `https://${host}.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&period1=1672444800&period2=${Math.floor(Date.now()/1000)}`;
      const response = await fetch(url, { signal: AbortSignal.timeout(30000), headers: { 'User-Agent': 'Mozilla/5.0' } });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const json = await response.json();
      const r = json.chart?.result?.[0];
      if (!r || json.chart.error || r.timestamp?.length < 200 || !r.indicators?.quote?.[0]?.close) throw new Error('Incomplete historical data');
      result = { chart: { result: [{ timestamp: r.timestamp, indicators: { quote: [{ close: r.indicators.quote[0].close }] } }], error: null } };
      break;
    } catch (error) {
      if (attempt === 3) throw error;
      await new Promise(resolve => setTimeout(resolve, 2000*(attempt+1)));
    }
  }
  results.push(result);
}
await mkdir(new URL('../data/', import.meta.url), { recursive: true });
await writeFile(new URL('../data/sox-history.json', import.meta.url), JSON.stringify({ updatedAt: new Date().toISOString(), source: 'Yahoo Finance ^SOX / ^TWII', results }) + '\n');
console.log('Updated SOX / TAIEX historical snapshot');
