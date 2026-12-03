(function (global) {
  "use strict";
  function dateAt(ms, zone) {
    return new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ms));
  }
  function bars(json, zone, hour, minute, now) {
    const result = json && json.chart && json.chart.result && json.chart.result[0];
    if (!result || (json.chart.error)) throw new Error("日線來源未回傳有效資料");
    const quote = result.indicators && result.indicators.quote && result.indicators.quote[0];
    if (!quote) throw new Error("缺少日收盤價");
    const today = dateAt(now, zone);
    const clock = new Intl.DateTimeFormat("en-GB", { timeZone: zone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(now));
    return (result.timestamp || []).map(function (ts, i) {
      return { date: dateAt(ts * 1000, zone), close: quote.close[i] };
    }).filter(function (bar) {
      return bar.date >= "2023-01-01" && bar.date <= today && Number.isFinite(bar.close) && bar.close > 0 &&
        (bar.date < today || clock >= String(hour).padStart(2, "0") + ":" + String(minute).padStart(2, "0"));
    }).sort(function (a, b) { return a.date.localeCompare(b.date); });
  }
  function fit(rows, xKey, yKey) {
    if (rows.length < 15) return null;
    const n = rows.length;
    const mx = rows.reduce(function (sum, r) { return sum + r[xKey]; }, 0) / n;
    const my = rows.reduce(function (sum, r) { return sum + r[yKey]; }, 0) / n;
    let xx = 0, yy = 0, xy = 0;
    rows.forEach(function (r) { const x = r[xKey] - mx, y = r[yKey] - my; xx += x*x; yy += y*y; xy += x*y; });
    if (!(xx > 0 && yy > 0)) return null;
    const beta = xy / xx, alpha = my - beta * mx;
    const residuals = rows.map(function (r) { return r[yKey] - alpha - beta * r[xKey]; });
    return { n: n, beta: beta, alpha: alpha, r: xy / Math.sqrt(xx*yy), r2: xy*xy/(xx*yy),
      predict: function (x) { return alpha + beta*x; },
      // 近似 95% 單次觀測預測區間，包含新觀測誤差及估計不確定性。
      width: function (x) { return 2.15 * Math.sqrt(residuals.reduce(function (s, v) { return s + v*v; }, 0)/(n-2)) * Math.sqrt(1 + 1/n + (x-mx)*(x-mx)/xx); }
    };
  }
  function latestBefore(rows, day) {
    for (let i = rows.length - 1; i >= 0; i--) if (rows[i].date < day) return rows[i];
    return null;
  }
  function build(sox, tw, today) {
    const base = latestBefore(tw, today), latest = latestBefore(sox, today);
    if (!base || !latest) throw new Error("缺少前一交易日收盤資料");
    const age = (Date.parse(today) - Date.parse(latest.date))/86400000;
    if (age > 4 || (Date.parse(today) - Date.parse(base.date))/86400000 > 7) throw new Error("行情資料過舊，暫停今日預估，請更新後重試");
    const previousSox = latestBefore(sox, base.date);
    if (!previousSox || latest.date <= previousSox.date) throw new Error("歷史資料尚未更新：費半最新收盤 " + latest.date + "，台股基準 " + base.date + "。下方報價為另一資料來源，不能直接視為已收盤日線；請稍後按更新預估。");
    const samples = [];
    for (let i = 1; i < tw.length; i++) {
      const current = tw[i], prev = tw[i-1];
      if (current.date >= today) break;
      const s = latestBefore(sox, current.date), p = latestBefore(sox, prev.date);
      if (!s || !p || s.date <= p.date) continue;
      samples.push({ date: current.date, x: s.close/p.close-1, y: current.close/prev.close-1,
        levelX: s.close, levelY: current.close, base: prev.close });
    }
    if (samples.length < 120) throw new Error("歷史配對不足 120 筆，暫不產生預估");
    const x = latest.close/previousSox.close-1;
    const model = fit(samples.slice(-60), "x", "y");
    if (!model) throw new Error("歷史變動不足，無法估計模型");
    const estimate = base.close*(1+model.predict(x)), width = base.close*model.width(x);
    const errors = [];
    for (let i = Math.max(60, samples.length-120); i < samples.length; i++) {
      const m = fit(samples.slice(i-60, i), "x", "y"), row = samples[i];
      if (m) errors.push({ error: Math.abs(m.predict(row.x)-row.y)*row.base, correct: Math.sign(m.predict(row.x)) === Math.sign(row.y) });
    }
    const models = [0, 240, 120, 60, 20].map(function (n) {
      const rows = n ? samples.slice(-n) : samples;
      const m = fit(rows, "levelX", "levelY");
      return { label: n ? "近 " + n + " 筆" : "2023 年起", model: m, estimate: m ? m.predict(latest.close) : null };
    });
    return { base: base, latest: latest, x: x, model: model, estimate: estimate, width: width,
      samples: samples, models: models, errors: errors, actual: tw.find(function (r) { return r.date === today; }) };
  }
  let running = false, loadedAt = 0;
  async function load(force) {
    const out = document.getElementById("sox-estimate");
    if (!out || running || (!force && Date.now()-loadedAt < 300000)) return;
    running = true;
    out.textContent = "讀取 2023 年起費半與台股日線，計算歷史配對…";
    try {
      const now = Date.now(), today = dateAt(now, "Asia/Taipei");
      const day = new Date(today + "T00:00:00Z").getUTCDay();
      if (day === 0 || day === 6) throw new Error("今日為週末，台股休市，暫不產生今日預估");
      const raw = await global.SJMarket.soxIndexHistory();
      const sox = bars(raw[0], "America/New_York", 16, 15, now);
      const tw = bars(raw[1], "Asia/Taipei", 13, 40, now);
      const r = build(sox, tw, today);
      const fmt = function (n) { return n.toLocaleString("zh-TW", { maximumFractionDigits: 0 }); };
      const pct = function (n) { return (n*100).toFixed(2) + "%"; };
      const error = r.errors.reduce(function (sum, e) { return sum + e.error; }, 0)/r.errors.length;
      const hit = r.errors.filter(function (e) { return e.correct; }).length/r.errors.length;
      out.innerHTML = '<p class="fine">' + today + ' 台股收盤預估 · 費半美東 ' + r.latest.date + ' 已收盤日線</p>' +
        '<p class="sox-estimate-value">' + fmt(r.estimate) + ' 點</p><p>相較台股前收 ' + (r.estimate-r.base.close >= 0 ? '+' : '') + fmt(r.estimate-r.base.close) + ' 點 · ' + pct(r.estimate/r.base.close-1) + '</p>' +
        '<p>近似 95% 預測區間：' + fmt(r.estimate-r.width) + '～' + fmt(r.estimate+r.width) + ' 點</p>' +
        '<p class="fine">費半收盤 ' + fmt(r.latest.close) + '（跨台股休市累計 ' + pct(r.x) + '）；台股基準 ' + r.base.date + ' 收盤 ' + fmt(r.base.close) + '。</p>' +
        (r.actual ? '<p>今日台股已收盤：' + fmt(r.actual.close) + ' 點；預估誤差 ' + fmt(Math.abs(r.estimate-r.actual.close)) + ' 點。此預估未使用今日台股收盤訓練。</p>' : '<p class="fine">今日尚無完整收盤日線；若為台灣假日，此數字僅為情境試算。</p>') +
        '<details><summary>歷史模型與回測</summary><p class="fine">主模型固定採近 60 筆隔日漲跌幅迴歸，r＝' + r.model.r.toFixed(3) + '，R²＝' + r.model.r2.toFixed(3) + '，倍率 β＝' + r.model.beta.toFixed(3) + '。不依事後結果挑選模型。</p>' +
        '<p class="fine">最近 ' + r.errors.length + ' 筆逐日前推回測：平均絕對誤差 ' + fmt(error) + ' 點；漲跌方向命中率 ' + pct(hit) + '。每筆僅用當時之前 60 筆訓練。</p>' +
        '<div class="sox-model-scroll"><table><thead><tr><th>點數對照模型</th><th>樣本數</th><th>對應點數</th><th>r</th><th>R²</th></tr></thead><tbody>' +
        r.models.map(function (m) { return '<tr><td>' + m.label + '</td><td>' + (m.model ? m.model.n : '—') + '</td><td>' + (m.model ? fmt(m.estimate) : '—') + '</td><td>' + (m.model ? m.model.r.toFixed(3) : '—') + '</td><td>' + (m.model ? m.model.r2.toFixed(3) : '—') + '</td></tr>'; }).join('') +
        '</tbody></table></div><p class="fine">配對期間 ' + r.samples[0].date + '～' + r.samples[r.samples.length-1].date + '，共 ' + r.samples.length + ' 筆。點數迴歸僅供長短期位置對照，不混入今日預估；共同趨勢可能造成高相關。</p></details>' +
        '<p class="fine">來源：Yahoo Finance ^SOX／^TWII 日線，台股近期收盤以證交所官方月報補齊。美股交易日對齊其後台股交易日，台灣連假使用累計費半變動。預測區間為線性模型近似值，非保證；未納入匯率、期貨與突發消息。</p>';
      loadedAt = Date.now();
    } catch (err) { out.textContent = "暫無預估：" + err.message; }
    finally { running = false; }
  }
  global.SoxEstimate = { load: load, build: build, fit: fit, bars: bars };
  document.getElementById("sox-estimate-refresh").addEventListener("click", function () { load(true); });
})(window);
