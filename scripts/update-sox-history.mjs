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
      // 長期與近期查詢可能有不同快取；以近期日線覆蓋尾端，不能只信任長期檔最後日期。
      const recentResponse = await fetch(`https://${host}.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=1mo&fresh=${Math.floor(Date.now()/1000)}`, {
        signal: AbortSignal.timeout(30000), headers: { 'User-Agent': 'Mozilla/5.0' }
      });
      if (!recentResponse.ok) throw new Error(`Recent history HTTP ${recentResponse.status}`);
      const recent = (await recentResponse.json()).chart?.result?.[0];
      if (!recent?.timestamp?.length || !recent.indicators?.quote?.[0]?.close) throw new Error('Missing recent history');
      const merged = new Map();
      for (const series of [r, recent]) series.timestamp.forEach((stamp, i) => {
        const close = series.indicators.quote[0].close[i];
        if (Number.isFinite(close) && close > 0) merged.set(stamp, close);
      });
      if (symbol === '^TWII') {
        // Yahoo 偶爾回傳前一交易日 close=null；以證交所已公布的月報收盤補齊。
        for (const offset of [-1, 0]) {
          const month = new Date(Date.now());
          month.setUTCDate(1);
          month.setUTCMonth(month.getUTCMonth() + offset);
          const day = month.toISOString().slice(0, 10).replaceAll('-', '');
          const officialResponse = await fetch(`https://www.twse.com.tw/indicesReport/MI_5MINS_HIST?response=json&date=${day}`, { signal: AbortSignal.timeout(30000) });
          if (!officialResponse.ok) throw new Error(`TWSE HTTP ${officialResponse.status}`);
          const official = await officialResponse.json();
          if (official.stat !== 'OK' && !String(official.stat).includes('沒有符合')) throw new Error('TWSE monthly data unavailable');
          for (const row of official.data || []) {
            const [roc, m, d] = row[0].split('/');
            const stamp = Date.parse(`${Number(roc)+1911}-${m}-${d}T01:00:00Z`)/1000;
            const close = Number(String(row[4]).replaceAll(',', ''));
            if (Number.isFinite(stamp) && close > 0) merged.set(stamp, close);
          }
        }
      }
      const zone = symbol === '^SOX' ? 'America/New_York' : 'Asia/Taipei';
      const dateAt = stamp => new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(stamp));
      const now = Date.now(), today = dateAt(now);
      const clock = new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(now));
      const cutoff = symbol === '^SOX' ? '16:15' : '13:40';
      const completed = Array.from(merged, ([stamp, close]) => ({ stamp, close })).sort((a, b) => a.stamp-b.stamp)
        .filter(bar => Number.isFinite(bar.close) && bar.close > 0 &&
          (dateAt(bar.stamp*1000) < today || (dateAt(bar.stamp*1000) === today && clock >= cutoff)));
      if (completed.length < 200) throw new Error('Insufficient completed sessions');
      result = { chart: { result: [{ timestamp: completed.map(bar => bar.stamp), indicators: { quote: [{ close: completed.map(bar => bar.close) }] } }], error: null } };
      break;
    } catch (error) {
      if (attempt === 3) throw error;
      await new Promise(resolve => setTimeout(resolve, 2000*(attempt+1)));
    }
  }
  results.push(result);
}
await mkdir(new URL('../data/', import.meta.url), { recursive: true });
// 不把抓取時間寫入檔案，只有完成日線變更時才提交，避免每兩小時產生空更新。
await writeFile(new URL('../data/sox-history.json', import.meta.url), JSON.stringify({ source: 'Yahoo Finance ^SOX / ^TWII; TWSE official TAIEX monthly closes (completed sessions)', results }) + '\n');
console.log('Updated SOX / TAIEX historical snapshot');
