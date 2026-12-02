const fs = require("node:fs");
const vm = require("node:vm");
const assert = require("node:assert/strict");
const path = require("node:path");
const context = { window: {}, document: { getElementById: () => ({ addEventListener() {} }) }, Intl, Date };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../sox-estimate.js"), "utf8"), context);
const { build, bars } = context.window.SoxEstimate;
const sox = [], tw = [], dates = [];
let s = 3000, t = 15000;
for (let i = 0; i < 400; i++) {
  const d = new Date(Date.UTC(2024, 0, 1 + i));
  if (d.getUTCDay() % 6 !== 0) dates.push(d.toISOString().slice(0, 10));
}
for (let i = 0; i < dates.length; i++) {
  s *= 1 + Math.sin(i * 1.9) * 0.02;
  if (i > 0) t *= 1 + 0.6 * Math.sin((i - 1) * 1.9) * 0.02;
  sox.push({ date: dates[i], close: s });
  tw.push({ date: dates[i], close: t });
}
const today = dates.at(-1), result = build(sox, tw, today);
assert(result.samples.every(row => row.date < today));
assert(result.latest.date < today && result.base.date < today);
assert(Math.abs(result.model.beta - 0.6) < 1e-9);
assert.equal(result.errors.length, 120);
assert(result.errors.every(row => row.error < 1e-7));
tw.at(-1).close = 999999;
assert.equal(build(sox, tw, today).estimate, result.estimate, "Target close must not leak into training");
assert.throws(() => build(sox, tw, "2030-01-01"), /過舊/);
const holidayTw = tw.filter((row, i) => i !== tw.length - 2);
const holidayResult = build(sox, holidayTw, today);
const baselineSox = sox.find(row => row.date === dates.at(-4));
assert(Math.abs(holidayResult.x - (sox.at(-2).close / baselineSox.close - 1)) < 1e-12, "Holiday move must accumulate");
const raw = { chart: { result: [{ timestamp: [Date.parse("2026-12-01T14:30:00Z") / 1000], indicators: { quote: [{ close: [9000] }] } }] } };
assert.equal(bars(raw, "America/New_York", 16, 15, Date.parse("2026-12-01T18:00:00Z")).length, 0);
assert.equal(bars(raw, "America/New_York", 16, 15, Date.parse("2026-12-01T22:00:00Z")).length, 1);
console.log("PASS: lag alignment, target leakage, walk-forward, holidays, stale data, incomplete sessions");
