(function () {
  const PAGE_BUILD = 334;
  const PAGE_DATE = "2026-12-11";
  const PAGE_UPDATE_NOTES = {
    322: "自選股新增融資維持率（估）與融資餘額。",
    323: "點頁首「連線」即可展開五個連線燈號。",
    324: "「分析」新增台股代號查詢，可依產業、ETF 類型及 AI 概念篩選。",
    325: "台股代號查詢的股票名稱與代號字體同大小。",
    326: "個股頁新增均價換算，即時計算加買後均價與總股數。",
    327: "均價換算自動帶入個股庫存股數與成本均價。",
    328: "動向新增費半對應台股今日點數預估、歷史模型與回測。",
    329: "修復台股點數預估讀取失敗，改用網站歷史資料與每日更新。",
    330: "補齊最新費半收盤，強化歷史資料更新並排除未收盤日線。",
    334: "修復富邦庫存報價逾時與更新中斷，新增報價備援及時間提示。"
  };
  /** 足跡判斷：盤中 08:30–13:30 每 15 分鐘更新一次 */
  const TAPE_JUDGE_INTERVAL_MS = 15 * 60_000;
  const JASON_EMAIL = "jason660803@gmail.com";
  const FUBON_GROUP_ID = "fubon-holdings";
  const FUBON_GROUP_NAME = "富邦庫存";
  const KGI_GROUP_ID = "kgi-holdings";
  const KGI_GROUP_NAME = "凱基庫存";
  const BACKY_EMAIL = "backy2777@gmail.com";
  /** 虛擬群組：下拉一次看全部群組股票（不寫回任何實體群組） */
  const ALL_WATCH_GROUP_ID = "__all__";
  const TWII_SRC_KEY = "sj-twii-source";
  const GUEST_VIEW_SECS = 999;
  const GUEST_DEADLINE_KEY = "sj-guest-deadline";
  let guestTimer = 0;
  let chartDetailsOn = true;
  let stockDetailsOn = true;
  let usBoardOpen = true;
  let usBriefOpen = true;
  let usRowsOpen = true;
  let usBoardTimer = 0;
  let usBoardBusy = false;
  let stockLiveTimer = 0;
  let stockLiveBusy = false;
  let stockLiveTape = [];
  let stockLivePv = null;
  let stockLiveLastKey = "";
  let stockSessionTimer = 0;
  let stockSessionBusy = false;
  let stockSessionGen = 0;
  let chartSessionTimer = 0;
  let chartSessionBusy = false;
  let chartSessionGen = 0;
  let watchLastQuotes = [];
  let watchLastLevels = [];
  let watchLastChips = null;
  const watchQuoteCache = Object.create(null);
  /** 全群組突／支快取（切群組只換顯示） */
  const watchLevelsCache = Object.create(null);
  /** @type {Record<string,{at:number,hint:{text:string,tone:string,title:string}|null,busy?:boolean}>} */
  const watchTapeCache = Object.create(null);
  let watchTapeHintGen = 0;
  let watchTapeJudgeTimer = 0;
  let lastTapeJudgeSlot = "";
  let watchUniverseBusy = false;
  let watchUniverseAt = 0;
  let watchUniverseGen = 0;
  let stockActorsJudgeCache = null;
  let chipCostLines = null;
  let stockChipCostLines = null;
  let toolWatchGroupId = "";
  const $ = function (id) { return document.getElementById(id); };
  const M = window.SJMarket;
  const D = window.SJDrive;
  const C = window.SJChips;

  const TOOL_MENU = [
    { id: "directory", title: "台股代號查詢", desc: "查詢上市股票、上市與上櫃 ETF，依產業與概念篩選" },
    { id: "mops", title: "公開資訊觀測", desc: "重訊／營收／財報／法說／內部人／除權息；FinMind＋MOPS" },
    { id: "chipx", title: "籌碼健檢與分點", desc: "集中度／主力成本／紅綠燈；有 FinMind token 可看分點" },
    { id: "screen", title: "籌碼選股", desc: "外資連買、投信首買、主力急買，可交集站上月線" },
    { id: "chipday", title: "籌碼日報", desc: "盤後法人買超／賣超排行（T86）" },
    { id: "ideas", title: "交易點子產生器", desc: "掃描台股，列出進場、停損、停利與風報比" },
    { id: "tech", title: "自動化技術分析師", desc: "日線與週線的支撐壓力、均線、動能與買賣判斷" },
    { id: "news", title: "新聞轉交易策略", desc: "把消息拆成短長期影響、反映程度與失效條件" },
    { id: "test", title: "交易策略回測分析師", desc: "勝率、獲利因子、最大回撤與改進方向" },
    { id: "risk", title: "投資組合風險管理", desc: "配置、相關性、再平衡，以及大盤跌 20% 的避險" },
    { id: "journal", title: "交易日誌分析師", desc: "最近 20 筆的錯誤、錯過的機會與三條個人規則" },
    { id: "predict", title: "台股漲跌預測", desc: "八大類加權評分、歷史回測準確率、CSV 匯出" },
    { id: "report", title: "盤後排序報表", desc: "證交所收盤＋外資／三大法人，依漲跌％或買賣超排序，可下載 HTML" },
    { id: "advise", title: "個股綜合研判", desc: "基本面＋籌碼面＋是否建議買進，並用 K 線標買賣點" }
  ];
  const TOOL_IDS = TOOL_MENU.map(function (t) { return t.id; });

  const state = {
    range: "1d",
    on: { dji: false, spx: false, ndx: true, tw: true, jp: false, kr: false, sox: true, fx: true, txf: false },
    flowOn: { short: false, buy: false, sell: false },
    focus: null,
    focusFrom: null,
    stock: null,
    stockBack: null,
    view: "chart",
    tool: "",
    picks: {},
    plot: null,
    stockPlot: null,
    stockHoldLines: null,
    chartGen: 0,
    stockChartGen: 0,
    foreignGen: 0,
    custom: false,
    from: "",
    to: "",
    chartStyle: "line",
    chartKPick: false,
    stockKPick: false,
    stockRange: "1d",
    stockCustom: false,
    stockDateFrom: "",
    stockDateTo: "",
    stockStyle: "line",
    kSel: null,
    kDrag: null,
    stockKSel: null,
    stockKDrag: null
  };

  function newWatchGroupId() {
    return "g" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  function emptyBook() {
    const gid = "default";
    return {
      watch: [],
      watchGroups: [{ id: gid, name: "預設", items: [] }],
      watchGroupId: gid,
      watchMode: "full",
      watchShowPnl: false,
      watchPrivacy: false,
      watchPrivacyGray: 100,
      watchPrivacyMode: "depth",
      watchPrivacySameBright: 80,
      holdings: [],
      journal: [],
      capital: 1000000,
      riskPct: 1,
      profile: "穩健",
      toolOrder: TOOL_IDS.slice()
    };
  }

  let book = emptyBook();
  let saveTimer = 0;
  let importRows = [];
  let liveTimer = 0;
  let holdingsQuoteTimer = 0;
  let holdingsQuoteBusy = false;
  let twiiTimer = 0;
  let liveBusy = false;
  const alertSent = {};

  function normalizeToolOrder(raw) {
    const seen = {};
    const out = [];
    (Array.isArray(raw) ? raw : []).forEach(function (id) {
      if (TOOL_IDS.indexOf(id) >= 0 && !seen[id]) {
        seen[id] = true;
        out.push(id);
      }
    });
    TOOL_IDS.forEach(function (id) {
      if (!seen[id]) out.push(id);
    });
    return out;
  }

  function twName(s) {
    return M && M.toTW ? M.toTW(s) : String(s == null ? "" : s);
  }

  const NOTIFY_MODES = {
    pct: { label: "漲跌%", prefix: "±", suffix: "%", def: 3 },
    priceUp: { label: "漲到價", prefix: "≥", suffix: "", def: "" },
    priceDown: { label: "跌到價", prefix: "≤", suffix: "", def: "" },
    pnlUp: { label: "獲利元", prefix: "≥", suffix: "元", def: "" },
    pnlDown: { label: "虧損元", prefix: "≥", suffix: "元", def: "" }
  };

  function notifyModeOf(row) {
    const m = row && row.notifyMode;
    return NOTIFY_MODES[m] ? m : "pct";
  }

  function notifyValOf(row) {
    const mode = notifyModeOf(row);
    const raw = row && row.notifyVal != null ? row.notifyVal : row && row.notifyPct;
    const n = Number(raw);
    if (n > 0 && isFinite(n)) return n;
    return mode === "pct" ? 3 : null;
  }

  function notifyPctOf(row) {
    return notifyModeOf(row) === "pct" ? (notifyValOf(row) || 3) : 3;
  }

  function normalizeNotify(row) {
    const mode = notifyModeOf(row);
    const val = notifyValOf(row);
    row.notify = !!row.notify;
    row.notifyMode = mode;
    row.notifyVal = val;
    row.notifyPct = mode === "pct" ? (val || 3) : notifyPctOf(row);
    return row;
  }

  function normalizeBook(raw) {
    const src = raw && typeof raw === "object" ? raw : {};
    function fixRow(row) {
      if (!row || typeof row !== "object") return row;
      const out = Object.assign({}, row);
      if (out.name != null) out.name = twName(out.name);
      if (out.market != null) out.market = twName(out.market);
      const code = String(out.code || (M && M.twStockId ? M.twStockId(out.secid, "") : "") || "")
        .trim().toUpperCase();
      if (code) out.code = code;
      if (!out.secid && code) out.secid = "178." + code;
      if (!out.market) out.market = "台股";
      return normalizeNotify(out);
    }
    let groups = Array.isArray(src.watchGroups) ? src.watchGroups : null;
    if (!groups || !groups.length) {
      groups = [{
        id: "default",
        name: "預設",
        items: Array.isArray(src.watch) ? src.watch.map(fixRow) : []
      }];
    } else {
      groups = groups.map(function (g, i) {
        const items = Array.isArray(g && g.items) ? g.items.map(fixRow)
          : (i === 0 && Array.isArray(src.watch) ? src.watch.map(fixRow) : []);
        const row = {
          id: String((g && g.id) || ("g" + i)),
          name: String((g && g.name) || ("群組" + (i + 1))).trim().slice(0, 16) || ("群組" + (i + 1)),
          items: items
        };
        if (g && g.locked) row.locked = g.locked;
        return row;
      });
    }
    let gid = String(src.watchGroupId || groups[0].id);
    if (gid !== ALL_WATCH_GROUP_ID && !groups.some(function (g) { return g.id === gid; })) {
      gid = groups[0].id;
    }
    const active = gid === ALL_WATCH_GROUP_ID
      ? null
      : (groups.find(function (g) { return g.id === gid; }) || groups[0]);
    return {
      watch: gid === ALL_WATCH_GROUP_ID
        ? mergeAllWatchItems(groups)
        : (active ? active.items : []),
      watchGroups: groups,
      watchGroupId: gid,
      watchMode: "full",
      watchShowPnl: !!src.watchShowPnl,
      watchPrivacy: !!src.watchPrivacy,
      watchPrivacyGray: (function () {
        const n = Number(src.watchPrivacyGray);
        if (!isFinite(n)) return 100;
        return Math.max(0, Math.min(100, Math.round(n)));
      })(),
      watchPrivacyMode: src.watchPrivacyMode === "same" ? "same" : "depth",
      watchPrivacySameBright: (function () {
        const n = Number(src.watchPrivacySameBright);
        if (!isFinite(n)) return 80;
        return Math.max(0, Math.min(100, Math.round(n)));
      })(),
      holdings: Array.isArray(src.holdings) ? src.holdings.map(fixRow) : [],
      journal: Array.isArray(src.journal) ? src.journal.map(fixRow) : [],
      capital: Number(src.capital) > 0 ? Number(src.capital) : 1000000,
      riskPct: Number(src.riskPct) > 0 ? Number(src.riskPct) : 1,
      profile: src.profile || "穩健",
      toolOrder: normalizeToolOrder(src.toolOrder)
    };
  }

  function isJasonAccount() {
    const a = D.account && D.account();
    return !!(a && String(a.email || "").trim().toLowerCase() === JASON_EMAIL);
  }

  function isBackyAccount() {
    const a = D.account && D.account();
    return !!(a && String(a.email || "").trim().toLowerCase() === BACKY_EMAIL);
  }

  function isFubonHoldingsGroup(g) {
    if (!g) return false;
    return g.id === FUBON_GROUP_ID ||
      g.locked === "fubon" ||
      String(g.name || "").trim() === FUBON_GROUP_NAME;
  }

  function isKgiHoldingsGroup(g) {
    if (!g) return false;
    return g.id === KGI_GROUP_ID ||
      g.locked === "kgi" ||
      String(g.name || "").trim() === KGI_GROUP_NAME;
  }

  function isBrokerHoldingsGroup(g) {
    return isFubonHoldingsGroup(g) || isKgiHoldingsGroup(g);
  }

  function ensureFubonHoldingsGroup() {
    if (!isJasonAccount()) return null;
    if (!Array.isArray(book.watchGroups)) book.watchGroups = [];
    let g = book.watchGroups.find(function (row) { return row.id === FUBON_GROUP_ID; });
    if (!g) {
      g = book.watchGroups.find(function (row) {
        return String(row.name || "").trim() === FUBON_GROUP_NAME;
      });
      if (g) g.id = FUBON_GROUP_ID;
    }
    if (!g) {
      g = { id: FUBON_GROUP_ID, name: FUBON_GROUP_NAME, locked: "fubon", items: [] };
      book.watchGroups.push(g);
    }
    g.name = FUBON_GROUP_NAME;
    g.locked = "fubon";
    if (!Array.isArray(g.items)) g.items = [];
    return g;
  }

  function canUseKgiHoldings() {
    return isBackyAccount() || isJasonAccount();
  }

  function ensureKgiHoldingsGroup() {
    if (!canUseKgiHoldings()) return null;
    if (!Array.isArray(book.watchGroups)) book.watchGroups = [];
    let g = book.watchGroups.find(function (row) { return row.id === KGI_GROUP_ID; });
    if (!g) {
      g = book.watchGroups.find(function (row) {
        return String(row.name || "").trim() === KGI_GROUP_NAME;
      });
      if (g) g.id = KGI_GROUP_ID;
    }
    if (!g) {
      g = { id: KGI_GROUP_ID, name: KGI_GROUP_NAME, locked: "kgi", items: [] };
      book.watchGroups.push(g);
    }
    g.name = KGI_GROUP_NAME;
    g.locked = "kgi";
    if (!Array.isArray(g.items)) g.items = [];
    return g;
  }

  function isWatchAllGroups() {
    return book.watchGroupId === ALL_WATCH_GROUP_ID;
  }

  function watchItemKey(item) {
    const code = String(item && item.code || "").trim().toUpperCase();
    if (code) return "c:" + code;
    const sec = String(item && item.secid || "").trim();
    return sec ? "s:" + sec : "";
  }

  function mergeAllWatchItems(groups) {
    const out = [];
    const seen = Object.create(null);
    (groups || []).forEach(function (g) {
      (g && g.items || []).forEach(function (item) {
        const key = watchItemKey(item);
        if (!key || seen[key]) return;
        seen[key] = true;
        out.push(item);
      });
    });
    return out;
  }

  function countAllWatchItems() {
    return mergeAllWatchItems(book.watchGroups || []).length;
  }

  function activeWatchGroup() {
    if (isWatchAllGroups()) return null;
    const groups = book.watchGroups || [];
    let g = groups.find(function (row) { return row.id === book.watchGroupId; });
    if (!g) g = groups[0];
    return g || null;
  }

  /** 全部檢視時新增：落到第一個非富邦庫存群組 */
  function preferredAddWatchGroup() {
    const groups = book.watchGroups || [];
    const hit = groups.find(function (g) { return g && !isBrokerHoldingsGroup(g); });
    return hit || groups[0] || null;
  }

  function flushWatchToGroup() {
    if (isWatchAllGroups()) return;
    const g = activeWatchGroup();
    if (!g) return;
    g.items = book.watch || [];
  }

  function loadWatchFromGroup() {
    if (isWatchAllGroups()) {
      book.watch = mergeAllWatchItems(book.watchGroups || []);
      return;
    }
    const g = activeWatchGroup();
    book.watch = g && Array.isArray(g.items) ? g.items : [];
  }

  function removeWatchItemEverywhere(item) {
    if (!item) return;
    const key = watchItemKey(item);
    const sec = item.secid;
    (book.watchGroups || []).forEach(function (g) {
      if (!g || isBrokerHoldingsGroup(g) || !Array.isArray(g.items)) return;
      g.items = g.items.filter(function (row) {
        if (key && watchItemKey(row) === key) return false;
        if (sec && row.secid === sec) return false;
        return true;
      });
    });
    book.watch = book.watch.filter(function (row) {
      if (key && watchItemKey(row) === key) return false;
      if (sec && row.secid === sec) return false;
      return true;
    });
  }

  function isWatchMini() {
    return false;
  }

  function isWatchShowPnl() {
    return !!book.watchShowPnl;
  }

  function isWatchPrivacy() {
    return !!book.watchPrivacy;
  }

  function privacyGrayOf() {
    const n = Number(book.watchPrivacyGray);
    if (!isFinite(n)) return 100;
    return Math.max(0, Math.min(100, Math.round(n)));
  }

  function privacyModeOf() {
    return book.watchPrivacyMode === "same" ? "same" : "depth";
  }

  function privacySameBrightOf() {
    const n = Number(book.watchPrivacySameBright);
    if (!isFinite(n)) return 80;
    return Math.max(0, Math.min(100, Math.round(n)));
  }

  function sameInkFromBright(pct) {
    const t = Math.max(0, Math.min(100, Number(pct) || 0)) / 100;
    // 暗：接近底色；亮：仍偏灰、不過亮
    const r0 = 0x34, g0 = 0x3c, b0 = 0x48;
    const r1 = 0x9a, g1 = 0xa3, b1 = 0xb0;
    const hex = function (n) {
      return Math.round(n).toString(16).padStart(2, "0");
    };
    return "#" +
      hex(r0 + (r1 - r0) * t) +
      hex(g0 + (g1 - g0) * t) +
      hex(b0 + (b1 - b0) * t);
  }

  function applyPrivacyGray() {
    document.documentElement.style.setProperty("--sj-privacy-gray", String(privacyGrayOf() / 100));
  }

  function applyPrivacySameBright() {
    const n = privacySameBrightOf();
    const ink = sameInkFromBright(n);
    const root = document.documentElement;
    root.style.setProperty("--sj-same-ink", ink);
    root.style.setProperty("--up", ink);
    root.style.setProperty("--down", ink);
    root.style.setProperty("--accent", ink);
    root.style.setProperty("--muted", ink);
    root.style.setProperty("--ink", ink);
    // 圖案灰階亮度：暗一些對應低文字亮度
    root.style.setProperty("--sj-same-img-bright", String(0.45 + (n / 100) * 0.35));
  }

  function clearPrivacySameBright() {
    const root = document.documentElement;
    [
      "--sj-same-ink",
      "--sj-same-img-bright",
      "--up",
      "--down",
      "--accent",
      "--muted",
      "--ink"
    ].forEach(function (key) {
      root.style.removeProperty(key);
    });
  }

  function syncWatchViewMenuBtn() {
    const btn = $("watch-view-menu-btn");
    if (!btn) return;
    const on = isWatchShowPnl() || isWatchPrivacy() || !!wakeWanted;
    btn.setAttribute("aria-pressed", on ? "true" : "false");
    btn.textContent = "顯示";
  }

  function placeWatchViewMenu() {
    const panel = $("watch-view-menu-panel");
    const btn = $("watch-view-menu-btn");
    if (!panel || !btn || panel.hidden) return;
    const r = btn.getBoundingClientRect();
    const pad = 8;
    const width = Math.max(panel.offsetWidth || 0, 104);
    let left = r.left;
    if (left + width > window.innerWidth - pad) left = window.innerWidth - pad - width;
    if (left < pad) left = pad;
    panel.style.left = left + "px";
    panel.style.top = (r.bottom + 4) + "px";
  }

  function setWatchViewMenuOpen(open) {
    const panel = $("watch-view-menu-panel");
    const btn = $("watch-view-menu-btn");
    if (!panel || !btn) return;
    panel.hidden = !open;
    btn.setAttribute("aria-expanded", open ? "true" : "false");
    if (open) {
      placeWatchViewMenu();
      requestAnimationFrame(placeWatchViewMenu);
    } else {
      panel.style.left = "";
      panel.style.top = "";
    }
  }

  function syncWatchPnlUi() {
    const on = isWatchShowPnl();
    const btn = $("watch-pnl-toggle");
    if (btn) {
      btn.setAttribute("aria-pressed", on ? "true" : "false");
      btn.textContent = "損益";
      btn.title = on ? "隱藏列損益與合計" : "顯示列損益與合計";
    }
    const board = $("watch-board");
    if (board) board.classList.toggle("watch-hide-pnl", !on);
    const total = $("watch-total");
    if (total) total.hidden = !on;
    syncWatchViewMenuBtn();
  }

  function syncWatchPrivacyUi() {
    const on = isWatchPrivacy();
    const mode = privacyModeOf();
    const btn = $("watch-privacy-toggle");
    if (btn) {
      btn.setAttribute("aria-pressed", on ? "true" : "false");
      btn.title = "點一下開關防窺；長按選深淺／同色";
    }
    const view = $("view-watch");
    if (view) view.classList.toggle("watch-privacy", on);
    const app = $("app");
    if (app) {
      app.classList.toggle("sj-privacy", on);
      app.classList.toggle("sj-privacy-same", on && mode === "same");
      app.classList.toggle("sj-privacy-depth", on && mode === "depth");
    }
    document.documentElement.classList.toggle("sj-privacy", on);
    document.documentElement.classList.toggle("sj-privacy-same", on && mode === "same");
    document.documentElement.classList.toggle("sj-privacy-depth", on && mode === "depth");
    if (document.body) {
      document.body.classList.toggle("sj-privacy", on);
      document.body.classList.toggle("sj-privacy-same", on && mode === "same");
      document.body.classList.toggle("sj-privacy-depth", on && mode === "depth");
    }
    syncWatchViewMenuBtn();
    applyPrivacyGray();
    if (on && mode === "same") applyPrivacySameBright();
    else clearPrivacySameBright();
  }

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }

  function fmt(n) {
    if (!isFinite(n)) return "—";
    const a = Math.abs(n);
    const digits = a >= 1000 ? 2 : 2;
    return n.toLocaleString("zh-Hant", { maximumFractionDigits: digits, minimumFractionDigits: a >= 100 ? 2 : 2 });
  }

  function pct(n) {
    if (!isFinite(n)) return "—";
    const sign = n > 0 ? "+" : "";
    return sign + (n * 100).toFixed(1) + "%";
  }

  function pctClass(n) {
    if (!isFinite(n) || n === 0) return "";
    return n > 0 ? "up" : "down";
  }

  function showVer() {
    const text = String(PAGE_BUILD);
    if ($("gate-ver")) $("gate-ver").textContent = text;
    if ($("pageVer")) $("pageVer").textContent = text;
    checkFreshBuild();
    if (!showVer._poll) {
      showBuildReleaseNotice();
      showVer._poll = setInterval(checkFreshBuild, 15000);
      document.addEventListener("visibilitychange", function () {
        if (!document.hidden) checkFreshBuild();
      });
    }
  }

  /** 頂部連線燈號：富邦／凱基／MIS／家裡／谷歌 */
  const connState = {
    fubon: { state: "unknown", title: "富邦", detail: "尚未檢查" },
    kgi: { state: "unknown", title: "凱基", detail: "尚未檢查" },
    mis: { state: "unknown", title: "MIS（證交所）", detail: "尚未檢查" },
    bridge: { state: "unknown", title: "家裡", detail: "尚未檢查" },
    drive: { state: "unknown", title: "谷歌", detail: "尚未檢查" }
  };
  let connLampBound = false;
  let connRefreshBusy = false;
  let _connLampLastAt = 0;

  function setConnItem(key, state, detail) {
    if (!connState[key]) return;
    connState[key].state = state;
    connState[key].detail = detail || "";
  }

  function syncTwiiMisFlash() {
    const twii = $("twii-box");
    if (!twii) return;
    const misBad = !!(connState.mis && connState.mis.state === "bad");
    const useMis = getTwiiSourcePref() !== "fubon";
    twii.classList.toggle("twii-mis-flash", useMis && misBad);
  }

  function paintConnLamps() {
    const box = $("conn-lamps");
    if (!box) return;
    box.querySelectorAll(".conn-lamp").forEach(function (btn) {
      const key = btn.getAttribute("data-conn");
      const item = connState[key];
      const dot = btn.querySelector(".conn-dot");
      if (!item || !dot) return;
      dot.setAttribute("data-state", item.state);
      const label = item.state === "ok" ? "正常" : item.state === "bad" ? "異常" : item.state === "warn" ? "檢查中" : "未知";
      btn.title = item.title + "：" + label + "（點擊看說明）";
      btn.setAttribute("aria-label", item.title + " " + label);
    });
    syncTwiiMisFlash();
  }

  function setConnLampPopStatus(msg, show) {
    const el = $("conn-lamp-pop-status");
    if (!el) return;
    if (!show) {
      el.hidden = true;
      el.textContent = "";
      return;
    }
    el.hidden = false;
    el.textContent = msg || "";
  }

  function paintDriveIssueActions(quotaText) {
    const actions = $("conn-lamp-pop-actions");
    if (!actions) return;
    const logged = !!(D && D.account && D.account() && D.isAllowed && D.isAllowed(D.account().email));
    if (!logged) {
      actions.hidden = false;
      actions.innerHTML =
        '<p class="fine">擷圖上傳需先 Google 登入（寫入 Jason 雲端 StockJason／ISSUE）。</p>' +
        '<button type="button" class="secondary" id="conn-issue-login">用 Google 登入</button>';
      return;
    }
    const quotaLine = quotaText
      ? ('<p class="fine conn-drive-quota">雲端硬碟容量：<strong>' + esc(quotaText) + "</strong></p>")
      : '<p class="fine conn-drive-quota">雲端硬碟容量：讀取中…</p>';
    actions.hidden = false;
    actions.innerHTML =
      quotaLine +
      '<p class="fine">上傳擷圖到雲端 <strong>StockJason／ISSUE</strong>，供 Cursor 下抓判斷。</p>' +
      '<button type="button" class="secondary" id="conn-issue-pick">選擇擷圖上傳</button>';
  }

  async function refreshDriveQuotaInPop() {
    const actions = $("conn-lamp-pop-actions");
    if (!actions || actions.hidden) return;
    if (!(D && D.fetchStorageQuota && D.account && D.account())) return;
    try {
      const q = await D.fetchStorageQuota();
      const el = actions.querySelector(".conn-drive-quota");
      if (el && q && q.summary) {
        el.innerHTML = "雲端硬碟容量：<strong>" + esc(q.summary) + "</strong>";
      }
      if (q && q.summary) {
        connState.drive._quota = q.summary;
        const base = String(connState.drive.detail || "").replace(/\n雲端硬碟容量：.*$/m, "");
        setConnItem("drive", connState.drive.state,
          base + (base ? "\n" : "") + "雲端硬碟容量：" + q.summary);
      }
    } catch (err) {
      const el = actions.querySelector(".conn-drive-quota");
      if (el) el.textContent = "雲端硬碟容量：讀取失敗";
    }
  }

  async function uploadIssueFile(file) {
    if (!file) return;
    if (!(D && D.uploadIssueScreenshot)) {
      setConnLampPopStatus("雲端上傳模組未載入", true);
      return;
    }
    if (!(D.account && D.account())) {
      setConnLampPopStatus("請先登入再上傳", true);
      return;
    }
    setConnLampPopStatus("正在上傳「" + (file.name || "擷圖") + "」…", true);
    try {
      const hit = await D.uploadIssueScreenshot(file, { name: file.name });
      setConnLampPopStatus(
        "已上傳到 " + (hit.folder || "StockJason/ISSUE") + "\n檔名：" + (hit.name || "") +
        (hit.webViewLink ? ("\n" + hit.webViewLink) : ""),
        true
      );
      flashStatus("擷圖已上傳 ISSUE");
      refreshConnLamps({ force: true }).catch(function () { /* ignore */ });
    } catch (err) {
      setConnLampPopStatus((err && err.message) || "上傳失敗", true);
    }
  }

  /** 獨立探測證交所 MIS（不跟加權來源綁死） */
  async function probeMisLamp(meta) {
    meta = meta || {};
    const open = !!meta.open;
    const pref = meta.pref || getTwiiSourcePref();
    const forceMis = M && M.isMisForceWindow && M.isMisForceWindow();
    try {
      let ok = false;
      let price = null;
      if (M && M.twiiQuote) {
        const q = await M.twiiQuote("mis");
        ok = !!(q && q.price != null && isFinite(q.price) && Number(q.price) > 0);
        if (ok) price = Number(q.price);
      }
      if (!ok && M && M.misQuotes) {
        const board = await M.misQuotes(["T00"]);
        const row = board && (board.T00 || board.t00);
        ok = !!(row && row.price > 0);
        if (ok) price = Number(row.price);
      }
      if (ok) {
        connState.mis._lastOk = true;
        connState.mis._lastAt = Date.now();
        connState.mis._lastErr = "";
        setConnItem("mis", "ok",
          "連線正常。\n證交所 MIS 加權／報價讀取成功。" +
          (price != null ? ("\n目前約 " + Math.round(price) + " 點。") : "") +
          (connState.mis._lastAt
            ? ("\n最近成功：" + new Date(connState.mis._lastAt).toLocaleTimeString("zh-TW", { hour12: false }))
            : "") +
          (pref === "fubon" ? "\n（目前加權顯示用富邦；MIS 仍獨立檢查）" : "") +
          (open ? "\n開盤中可持續更新。" : "\n非開盤時段可能僅顯示最近快照。"));
      } else {
        connState.mis._lastOk = false;
        connState.mis._lastErr = "無有效加權報價";
        setConnItem("mis", "bad",
          (forceMis ? "連線異常（MIS 重試中）。\n" : "連線異常。\n") +
          "證交所 MIS 讀取失敗（無有效報價）。" +
          (pref === "fubon" ? "\n目前加權顯示仍可用富邦。" : "") +
          "\n可稍後重試。");
      }
    } catch (err) {
      const msg = (err && err.message) ? err.message : String(err || "MIS 探測失敗");
      connState.mis._lastOk = false;
      connState.mis._lastErr = msg;
      setConnItem("mis", "bad",
        (forceMis ? "連線異常（MIS 重試中）。\n" : "連線異常。\n") +
        "證交所 MIS 讀取失敗。\n原因：" + msg +
        (pref === "fubon" ? "\n目前加權顯示仍可用富邦。" : "") +
        "\n可稍後重試。");
    }
  }

  function openConnLampPop(key) {
    const item = connState[key];
    const pop = $("conn-lamp-pop");
    const title = $("conn-lamp-pop-title");
    const body = $("conn-lamp-pop-body");
    const actions = $("conn-lamp-pop-actions");
    if (!item || !pop || !title || !body) return;
    const stateTxt = item.state === "ok" ? "連線正常"
      : item.state === "bad" ? "連線異常"
      : item.state === "warn" ? "檢查中／不穩定"
      : "狀態未知";
    title.textContent = item.title + " · " + stateTxt;
    body.textContent = item.detail || "尚無說明";
    setConnLampPopStatus("", false);
    if (actions) {
      if (key === "drive") {
        paintDriveIssueActions(connState.drive._quota || "");
        refreshDriveQuotaInPop().catch(function () { /* ignore */ });
      } else if (key === "bridge" || key === "fubon" || key === "kgi") {
        const base = (window.SJLiveBridge && SJLiveBridge.baseUrl && SJLiveBridge.baseUrl()) || "";
        actions.hidden = false;
        actions.innerHTML =
          (base
            ? '<button type="button" class="primary" id="conn-bridge-open">開啟 Bridge 網址</button>'
            : "") +
          '<button type="button" class="ghost" id="conn-bridge-reprobe">強制重探</button>' +
          '<p class="fine">手機若紅燈：Tailscale 關閉「使用 Tailscale DNS」後重開網頁；或先開 Bridge 網址允許區域網路。</p>';
      } else {
        actions.hidden = true;
        actions.innerHTML = "";
      }
    }
    pop.hidden = false;
  }

  function closeConnLampPop() {
    const pop = $("conn-lamp-pop");
    if (pop) pop.hidden = true;
    setConnLampPopStatus("", false);
  }

  function bindConnLamps() {
    if (connLampBound) return;
    const box = $("conn-lamps");
    if (!box) return;
    connLampBound = true;
    box.addEventListener("click", function (ev) {
      const btn = ev.target.closest(".conn-lamp");
      if (!btn) return;
      const key = btn.getAttribute("data-conn");
      openConnLampPop(key);
      // 點燈強制重探（尤其家裡／富邦／凱基），避免紅燈卡住
      setConnLampPopStatus("重新探測連線…", true);
      refreshConnLamps({ force: true }).then(function () {
        openConnLampPop(key);
        setConnLampPopStatus("", false);
      }).catch(function () {
        setConnLampPopStatus("探測失敗，請稍後再試", true);
      });
    });
    const closeBtn = $("conn-lamp-pop-close");
    if (closeBtn) closeBtn.addEventListener("click", closeConnLampPop);
    const pop = $("conn-lamp-pop");
    if (pop) {
      pop.addEventListener("click", function (ev) {
        if (ev.target === pop) {
          closeConnLampPop();
          return;
        }
        if (ev.target && ev.target.id === "conn-issue-login") {
          closeConnLampPop();
          if (typeof doLogin === "function") doLogin();
          else if (D && D.login) D.login().catch(function () { /* ignore */ });
          return;
        }
        if (ev.target && ev.target.id === "conn-issue-pick") {
          const input = $("conn-issue-file");
          if (input) input.click();
        }
        if (ev.target && ev.target.id === "conn-bridge-open") {
          const base = (window.SJLiveBridge && SJLiveBridge.baseUrl && SJLiveBridge.baseUrl()) || "";
          if (base) {
            try { window.open(base + "/api/health", "_blank", "noopener"); } catch (e) { /* ignore */ }
          }
          return;
        }
        if (ev.target && ev.target.id === "conn-bridge-reprobe") {
          try { localStorage.removeItem("sj-bridge-prefer-relay-until"); } catch (e) { /* ignore */ }
          setConnLampPopStatus("強制重探中…", true);
          refreshConnLamps({ force: true }).then(function () {
            const openKey = (document.querySelector(".conn-lamp[aria-pressed], .conn-lamp") || {}).getAttribute
              ? null
              : null;
            setConnLampPopStatus("", false);
            // 維持目前說明內容
            const titleEl = $("conn-lamp-pop-title");
            const which = titleEl && /富邦/.test(titleEl.textContent || "") ? "fubon"
              : titleEl && /凱基/.test(titleEl.textContent || "") ? "kgi"
              : "bridge";
            openConnLampPop(which);
          }).catch(function () {
            setConnLampPopStatus("探測失敗", true);
          });
        }
      });
    }
    const fileInput = $("conn-issue-file");
    if (fileInput) {
      fileInput.addEventListener("change", function () {
        const file = fileInput.files && fileInput.files[0];
        fileInput.value = "";
        if (file) uploadIssueFile(file);
      });
    }
  }

  async function refreshConnLamps(opts) {
    opts = opts || {};
    const now = Date.now();
    if (!opts.force && now - _connLampLastAt < 15000) {
      paintConnLamps();
      return;
    }
    if (connRefreshBusy) {
      paintConnLamps();
      return;
    }
    connRefreshBusy = true;
    _connLampLastAt = now;
    try {
      const B = window.SJLiveBridge;
      const pref = getTwiiSourcePref();
      const open = typeof isTwMarketOpen === "function" && isTwMarketOpen();

      // Bridge / Tailscale：已在線用快取；紅／未知才強制重探（避免拖慢自選）
      if (!B || !B.canReach || !B.canReach()) {
        setConnItem("bridge", "bad",
          "尚未設定 LiveBridge 網址（google_config.js 的 liveBridgeBaseUrl）。\n網頁無法走 Tailscale 即時報價。");
      } else {
        let online = B.isOnline ? B.isOnline() : null;
        const needForce = online !== true;
        if (B.probe && (needForce || online == null)) {
          try { online = !!(await B.probe(0, !!needForce)); } catch (err) { online = false; }
        }
        if (online === true) {
          let build = "LiveBridge";
          let who = "";
          let health = null;
          // 僅在詳情需要時打 health；綠燈本身不阻塞自選
          if (B.health && (connState.bridge.state !== "ok" || !connState.bridge._build || !connState.kgi._probed)) {
            health = await B.health().catch(function () { return null; });
            if (health && health.build != null) {
              build = "LB " + health.build;
              connState.bridge._build = build;
            }
            if (health && health.webWho) who = "\n目前在線：" + health.webWho;
            if (health) {
              connState.kgi._probed = true;
              connState.kgi._health = health;
            }
          } else if (connState.bridge._build) {
            build = connState.bridge._build;
          }
          setConnItem("bridge", "ok",
            "連線正常。\n已連上 Tailscale LiveBridge（" + build + "）。" + who +
            "\n開盤時自選會優先吃 Bridge 即時資料。");
        } else if (online === false) {
          const err = B.lastError ? B.lastError() : "";
          // 雲端備援若仍新鮮 → 黃燈；完全斷 → 紅燈
          let cloudFresh = false;
          let cloudAge = null;
          try {
            if (D.readFubonLive) {
              const live = await Promise.race([
                D.readFubonLive().catch(function () { return null; }),
                new Promise(function (resolve) { setTimeout(function () { resolve(null); }, 3500); })
              ]);
              const at = live && Number(live.at || 0);
              if (at > 0) {
                cloudAge = Math.round((Date.now() - at) / 1000);
                cloudFresh = cloudAge <= 180;
                connState.bridge._cloudLive = live;
                connState.bridge._cloudAge = cloudAge;
              }
            }
          } catch (eCloud) { /* ignore */ }
          if (cloudFresh) {
            setConnItem("bridge", "warn",
              "家裡 Bridge 直連失敗，但雲端備援約 " + cloudAge + " 秒前仍有更新。\n" +
              (err ? ("直連原因：" + err + "\n") : "") +
              "請確認手機 Tailscale 已連、Win11 LiveBridge 已開；Chrome 若問區域網路請允許。點此燈可重探。");
          } else {
            setConnItem("bridge", "bad",
              "連線異常。\n打不到 Tailscale LiveBridge。\n" +
              (err ? ("原因：" + err + "\n") : "") +
              "請確認手機 Tailscale 已連線、Win11 LiveBridge 已開，且 Chrome 若跳出「允許區域網路」請按允許。\n點此燈可強制重探。");
          }
        } else {
          setConnItem("bridge", "warn",
            "檢查中。\n已設定 Bridge 網址，但尚未確認是否可連。稍後會再探測。");
        }
      }

      // 富邦：優先看 health.fubon（輕量）；live 空／大包 502 時不要誤判紅燈
      const bridgeOk = connState.bridge.state === "ok";
      const bridgeWarn = connState.bridge.state === "warn";
      const twiiFubonOk = connState.fubon && connState.fubon.state === "ok" &&
        /加權已用富邦|富邦來源/.test(String(connState.fubon.detail || ""));
      if (bridgeOk) {
        let health = connState.kgi._health || connState.fubon._health || null;
        if (!health && B.health) {
          health = await B.health().catch(function () { return null; });
          if (health) {
            connState.kgi._health = health;
            connState.fubon._health = health;
          }
        }
        const fubonOn = !!(health && (health.fubon === true || health.fubon === "true"));
        const hq = health && health.fubonQuotes != null ? Number(health.fubonQuotes) : NaN;
        let liveOk = false;
        let liveN = isFinite(hq) ? hq : 0;
        let ageSec = null;
        let liveDetail = "";
        try {
          // health 已有檔數時不必硬抓大包（Funnel 易 502）
          if (!(liveN > 0) && B && B.readFubonLive) {
            const snap = await B.readFubonLive();
            liveN = snap && snap.byCode ? Object.keys(snap.byCode).length : 0;
            const at = snap && Number(snap.at || 0);
            ageSec = at > 0 ? Math.round((Date.now() - at) / 1000) : null;
          }
          liveOk = liveN > 0;
          if (liveOk) {
            liveDetail = "連線正常。\nBridge 富邦快取 " + liveN + " 檔" +
              (ageSec != null ? ("，約 " + ageSec + " 秒前更新。") : "。") +
              (pref === "fubon" ? "\n目前加權來源：富邦。" : "\n目前加權來源：證交所 MIS。");
          } else if (fubonOn) {
            liveDetail = "連線中。\nLiveBridge 已登入富邦（庫存 " +
              (health && health.holdings != null ? health.holdings : "?") +
              " 檔），行情快取尚在刷新或盤後暫無價。\n" +
              (health && health.status ? ("狀態：" + health.status + "\n") : "") +
              "點此燈可重探；若一直無報價請在家裡按「登入富邦並啟動」。";
          } else {
            liveDetail = "連線異常。\nBridge 已通，但尚未登入富邦。\n請在 LiveBridge 按「登入富邦並啟動」。";
          }
        } catch (err) {
          if (fubonOn) {
            liveDetail = "連線中。\n已登入富邦，但讀取報價快取失敗（" +
              ((err && err.message) ? err.message : String(err || "")) +
              "）。\n多半是 Funnel／大包逾時；庫存仍可用。點此燈重探。";
          } else {
            liveDetail = "連線異常。\n讀取 Bridge 富邦報價失敗：" +
              ((err && err.message) ? err.message : String(err || ""));
          }
        }
        // 已登入 → 綠／黃；未登入才紅
        if (liveOk) setConnItem("fubon", "ok", liveDetail);
        else if (fubonOn) setConnItem("fubon", "warn", liveDetail);
        else setConnItem("fubon", "bad", liveDetail);
      } else {
        let driveLive = connState.bridge._cloudLive || null;
        if (!driveLive && D.readFubonLive) {
          try {
            driveLive = await Promise.race([
              D.readFubonLive().catch(function () { return null; }),
              new Promise(function (resolve) { setTimeout(function () { resolve(null); }, 3500); })
            ]);
          } catch (eL) { driveLive = null; }
        }
        const n = driveLive && driveLive.byCode ? Object.keys(driveLive.byCode).length : 0;
        const at = driveLive && Number(driveLive.at || 0);
        const ageSec = at > 0 ? Math.round((Date.now() - at) / 1000) : null;
        if (n > 0 && ageSec != null && ageSec <= 300) {
          setConnItem("fubon", "warn",
            "家裡未直連，改用雲端富邦備援 " + n + " 檔（約 " + ageSec + " 秒前）。\n" +
            "即時／庫存可能延遲。請開 Tailscale＋LiveBridge，或點「家裡」重探。");
        } else if (pref === "fubon" && twiiFubonOk) {
          setConnItem("fubon", "warn",
            "加權已有富邦數字（可能來自雲端備援）。\n但家裡 Bridge 尚未連上，即時庫存／自選可能不完整。\n請確認 Tailscale／LiveBridge，或點「家裡」燈看說明。");
        } else if (pref === "fubon") {
          setConnItem("fubon", "bad",
            "連線異常。\n已選富邦來源，但 LiveBridge 未連線且雲端備援過舊／無資料。\n請先啟動 LiveBridge／Tailscale，或改回證交所 MIS。");
        } else {
          setConnItem("fubon", "warn",
            "未使用富邦即時。\n目前加權來源為證交所 MIS；家裡 Bridge 離線。");
        }
      }

      // 凱基：依 LiveBridge health；離線時改讀雲端 kgi-holdings
      if (bridgeOk) {
        let health = connState.kgi._health;
        if (!health && B.health) {
          health = await B.health().catch(function () { return null; });
          if (health) connState.kgi._health = health;
        }
        const kgiOn = !!(health && (health.kgi === true || health.kgi === "true"));
        const kgiN = health && health.kgiHoldings != null ? Number(health.kgiHoldings) : NaN;
        if (kgiOn && isFinite(kgiN) && kgiN > 0) {
          setConnItem("kgi", "ok",
            "連線正常。\nLiveBridge 已登入凱基，庫存 " + kgiN + " 檔（InventorySum）。\n" +
            "會同步到 Jason／Backy「凱基庫存」群組。");
        } else if (kgiOn) {
          setConnItem("kgi", "warn",
            "凱基已登入，但庫存 0 檔。\n請確認證券帳號有持股，或稍後再刷新。");
        } else {
          setConnItem("kgi", "bad",
            "連線異常。\nBridge 已通，但尚未登入凱基。\n請在 LiveBridge 填凱基帳密並確認本機憑證已匯入。");
        }
      } else {
        let kgiCloud = null;
        try {
          if (D.readKgiHoldings) {
            kgiCloud = await Promise.race([
              D.readKgiHoldings().catch(function () { return null; }),
              new Promise(function (resolve) { setTimeout(function () { resolve(null); }, 3500); })
            ]);
          }
        } catch (eK) { kgiCloud = null; }
        const rows = kgiCloud && (kgiCloud.holdings || kgiCloud.rows || kgiCloud.items);
        const kn = Array.isArray(rows) ? rows.length
          : (kgiCloud && kgiCloud.count != null ? Number(kgiCloud.count) : 0);
        if (kn > 0) {
          setConnItem("kgi", "warn",
            "家裡未直連，改用雲端凱基庫存約 " + kn + " 檔。\n請開 Tailscale＋LiveBridge 以即時同步。");
        } else {
          setConnItem("kgi", "warn",
            "家裡 Bridge 未連線。\n凱基庫存需透過 LiveBridge 抓 InventorySum 後上傳雲端。");
        }
      }

      // MIS：不論目前加權是富邦或證交所，都實際探測是否正常
      await probeMisLamp({ open: open, pref: pref });

      // 雲碟：網頁 Google Drive 登入／備援可讀
      try {
        const acc = D.account && D.account();
        const email = acc && acc.email ? String(acc.email) : "";
        const tok = D.accessToken ? D.accessToken() : "";
        if (!email) {
          setConnItem("drive", "bad",
            "尚未 Google 登入。\n谷歌雲端備援（行情／自選／籌碼）需登入後才可用。");
        } else if (D.isAllowed && !D.isAllowed(email)) {
          setConnItem("drive", "bad",
            "帳號不在白名單。\n目前：" + email + "\n請改用允許的 Gmail。");
        } else if (!tok) {
          setConnItem("drive", "bad",
            "已登入但權杖失效。\n帳號：" + email + "\n請重新登入 Google。");
        } else {
          let live = null;
          if (D.readFubonLive) {
            live = await Promise.race([
              D.readFubonLive().catch(function () { return null; }),
              new Promise(function (resolve) { setTimeout(function () { resolve(null); }, 4000); })
            ]);
          }
          let quotaTxt = "";
          if (D.fetchStorageQuota) {
            try {
              const q = await Promise.race([
                D.fetchStorageQuota().catch(function () { return null; }),
                new Promise(function (resolve) { setTimeout(function () { resolve(null); }, 4000); })
              ]);
              if (q && q.summary) {
                quotaTxt = "\n雲端硬碟容量：" + q.summary;
                connState.drive._quota = q.summary;
              }
            } catch (errQ) { /* ignore */ }
          }
          if (live && live.byCode) {
            const at = Number(live.at || 0);
            const ageSec = at > 0 ? Math.round((Date.now() - at) / 1000) : null;
            const n = Object.keys(live.byCode).length;
            setConnItem("drive", "ok",
              "連線正常。\n已登入 " + email +
              "\n雲端 fubon-live " + n + " 檔" +
              (ageSec != null ? ("，約 " + ageSec + " 秒前。") : "。") +
              quotaTxt +
              "\n家裡離線時可當備援。");
          } else {
            setConnItem("drive", "warn",
              "已登入 " + email +
              "\n權杖有效，但暫讀不到雲端行情檔。" +
              quotaTxt +
              "\n自選／日誌仍可能可用；稍後重試或檢查 LiveBridge 是否有上雲。");
          }
        }
      } catch (driveErr) {
        setConnItem("drive", "bad",
          "谷歌檢查失敗。\n原因：" + ((driveErr && driveErr.message) ? driveErr.message : String(driveErr || "")));
      }

      paintConnLamps();
    } finally {
      connRefreshBusy = false;
    }
  }

  function hardReloadToBuild(remote) {
    const target = String(remote || PAGE_BUILD);
    const go = function () {
      try {
        sessionStorage.removeItem("sj-idx-bust-" + target);
        sessionStorage.removeItem("sj-build-alert");
      } catch (e) { /* ignore */ }
      // 已跑新腳本且 URL 已對齊 → 不必再轉
      if (!(Number(remote) > PAGE_BUILD) && Number(PAGE_BUILD) >= Number(target)) {
        const curV = String((new URL(location.href)).searchParams.get("v") || "");
        if (curV === target && Number(PAGE_BUILD) >= Number(target)) return;
      }
      const url = new URL(location.href);
      url.searchParams.set("v", target);
      url.searchParams.set("i", target);
      url.searchParams.set("_", String(Date.now()));
      url.searchParams.set("r", Math.random().toString(36).slice(2, 8));
      url.searchParams.set("bust", String(Date.now()));
      // assign 打穿部分手機 BFCache；只換 query
      location.href = url.pathname + "?" + url.searchParams.toString();
    };
    const clearCaches = (window.caches && caches.keys)
      ? caches.keys().then(function (keys) {
          return Promise.all(keys.map(function (k) { return caches.delete(k); }));
        })
      : Promise.resolve();
    const unreg = (navigator.serviceWorker && navigator.serviceWorker.getRegistrations)
      ? navigator.serviceWorker.getRegistrations().then(function (regs) {
          return Promise.all(regs.map(function (r) { return r.unregister(); }));
        })
      : Promise.resolve();
    Promise.all([clearCaches, unreg]).then(go, go);
  }

  function showBuildReleaseNotice() {
    const bar = $("build-update-bar");
    const note = PAGE_UPDATE_NOTES[PAGE_BUILD];
    if (!bar || !note) return;
    const key = "sj-build-notice-dismissed-" + PAGE_BUILD;
    try {
      if (localStorage.getItem(key)) return;
    } catch (err) { /* ignore */ }
    bar.innerHTML = '<span role="status"></span><button type="button">知道了</button>';
    bar.querySelector("span").textContent = "已更新至 " + PAGE_BUILD + " 版 · " + note;
    bar.querySelector("button").onclick = function () {
      bar.hidden = true;
      try { localStorage.setItem(key, "1"); } catch (err) { /* ignore */ }
    };
    bar.hidden = false;
  }

  function showUpdateBanner(remote) {
    let bar = $("build-update-bar");
    if (!bar) {
      bar = document.createElement("div");
      bar.id = "build-update-bar";
      bar.className = "build-update-bar";
      document.body.appendChild(bar);
    }
    bar.hidden = false;
    bar.innerHTML =
      '<span role="status">發現新版 ' + remote + "（目前 " + PAGE_BUILD + "）</span>" +
      '<button type="button" id="build-update-btn">立即更新</button>';
    const btn = $("build-update-btn");
    if (btn) {
      btn.onclick = function () { hardReloadToBuild(remote); };
    }
  }

  function paintStaleBuild(remote) {
    const msg = "有更新版本 " + remote + "，請點「立即更新」或重新整理";
    const label = String(PAGE_BUILD) + "→" + String(remote);
    showUpdateBanner(remote);
    const ver = $("pageVer");
    if (ver) {
      ver.textContent = label;
      ver.classList.add("page-ver-stale");
      ver.title = msg + "（點此重整）";
      ver.style.cursor = "pointer";
      ver.onclick = function () { hardReloadToBuild(remote); };
    }
    const gateVer = $("gate-ver");
    if (gateVer) {
      gateVer.textContent = label;
      gateVer.classList.add("page-ver-stale");
      gateVer.title = msg + "（點此重整）";
      gateVer.style.cursor = "pointer";
      gateVer.onclick = function () { hardReloadToBuild(remote); };
    }
    if ($("gate-msg")) $("gate-msg").textContent = msg;
    return msg;
  }

  function fetchBuildJson() {
    const bust = "?_=" + Date.now() + "&r=" + Math.random();
    return fetch("build.json" + bust, { cache: "no-store", credentials: "omit" })
      .then(function (res) { return res.ok ? res.json() : null; })
      .then(function (json) {
        const build = Number(json && json.build);
        return Number.isSafeInteger(build) && build > 0 ? build : 0;
      });
  }

  let notifiedBuild = PAGE_BUILD;

  function checkFreshBuild() {
    fetchBuildJson().then(function (remote) {
      if (!(remote > notifiedBuild)) return;
      notifiedBuild = remote;
      paintStaleBuild(remote);
    }).catch(function () { /* offline */ });
  }

  function guestDeadline() {
    try { return Number(sessionStorage.getItem(GUEST_DEADLINE_KEY) || 0) || 0; }
    catch (err) { return 0; }
  }

  function setGuestDeadline(ms) {
    try { sessionStorage.setItem(GUEST_DEADLINE_KEY, String(ms)); }
    catch (err) { /* 略過 */ }
  }

  function clearGuestDeadline() {
    try { sessionStorage.removeItem(GUEST_DEADLINE_KEY); }
    catch (err) { /* 略過 */ }
  }

  function guestSecsLeft() {
    if (D && D.account && D.account()) return null;
    const deadline = guestDeadline();
    if (!deadline) return GUEST_VIEW_SECS;
    return Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
  }

  function paintGuestLoginBtn() {
    const login = $("login");
    if (!login) return;
    if (D && D.account && D.account()) {
      login.textContent = "登入";
      login.classList.remove("login-countdown");
      login.removeAttribute("aria-label");
      return;
    }
    if (!$("app") || $("app").hidden) {
      login.textContent = "登入";
      login.classList.remove("login-countdown");
      login.removeAttribute("aria-label");
      return;
    }
    const left = guestSecsLeft();
    login.textContent = String(left == null ? GUEST_VIEW_SECS : left);
    login.classList.add("login-countdown");
    login.setAttribute("aria-label", "剩餘 " + login.textContent + " 秒，點擊登入");
  }

  function stopGuestCountdown() {
    if (guestTimer) {
      clearInterval(guestTimer);
      guestTimer = 0;
    }
  }

  function kickGuestToGate() {
    stopGuestCountdown();
    if ($("app")) $("app").hidden = true;
    if ($("gate")) $("gate").hidden = false;
    if ($("gate-msg")) $("gate-msg").textContent = "未登入試看已結束，請用 Google 登入後繼續。";
    const login = $("login");
    if (login) {
      login.textContent = "登入";
      login.classList.remove("login-countdown");
      login.removeAttribute("aria-label");
    }
  }

  function tickGuestCountdown() {
    if (D && D.account && D.account()) {
      stopGuestCountdown();
      clearGuestDeadline();
      paintChrome(true);
      return;
    }
    if (!$("app") || $("app").hidden) return;
    paintGuestLoginBtn();
    if (guestSecsLeft() <= 0) kickGuestToGate();
  }

  function startGuestCountdown() {
    if (D && D.account && D.account()) {
      stopGuestCountdown();
      clearGuestDeadline();
      const login = $("login");
      if (login) {
        login.textContent = "登入";
        login.classList.remove("login-countdown");
      }
      return;
    }
    let deadline = guestDeadline();
    if (!deadline) {
      deadline = Date.now() + GUEST_VIEW_SECS * 1000;
      setGuestDeadline(deadline);
    }
    if (deadline <= Date.now()) {
      kickGuestToGate();
      return;
    }
    paintGuestLoginBtn();
    stopGuestCountdown();
    guestTimer = setInterval(tickGuestCountdown, 1000);
  }

  function showApp() {
    if (!(D && D.account && D.account())) {
      const deadline = guestDeadline();
      // 試看已結束時按「先看走勢」：重新給一段試看，不要卡死在閘道
      if (deadline && deadline <= Date.now()) {
        clearGuestDeadline();
        setGuestDeadline(Date.now() + GUEST_VIEW_SECS * 1000);
        if ($("gate-msg")) $("gate-msg").textContent = "";
      }
    }
    $("gate").hidden = true;
    $("app").hidden = false;
    paintChrome(false);
    startGuestCountdown();
    // 進站／登入後紅框先抓加權，再載圖
    paintTwii(true).then(function () {
      if (state.view === "chart") loadChart();
    });
    loadHeaderBias();
  }

  function paintHeaderBias() {
    /* 頁首預判區塊已移除 */
  }

  async function loadHeaderBias() {
    if (!C || !C.usBoard) return;
    try {
      const pack = await C.usBoard();
      paintHeaderBias(pack && pack.brief);
    } catch (err) { /* 頁首預判失敗就略過 */ }
  }

  function paintChrome(skipTwii) {
    const account = D.account();
    try {
      const B = window.SJLiveBridge;
      if (B && B.setIdentity) {
        if (account && account.email) B.setIdentity(account.email, account.name || "");
        else B.setIdentity("", "");
      }
    } catch (e) { /* ignore */ }
    const login = $("login");
    const acctBtn = $("account-btn");
    if (login) login.hidden = !!account;
    if (account) {
      stopGuestCountdown();
      clearGuestDeadline();
      if (login) {
        login.textContent = "登入";
        login.removeAttribute("aria-label");
      }
    } else if ($("app") && !$("app").hidden) {
      paintGuestLoginBtn();
    } else if (login) {
      login.textContent = "登入";
      login.removeAttribute("aria-label");
    }
    if (acctBtn) {
      acctBtn.hidden = !account;
      acctBtn.title = account && account.email
        ? (account.email + "（點擊登出）")
        : "";
      acctBtn.setAttribute("aria-label", acctBtn.title || "Gmail 帳號");
      const avatar = $("account-avatar");
      const fallback = $("account-avatar-fallback");
      const pic = account && account.picture ? String(account.picture) : "";
      if (avatar) {
        if (pic) {
          avatar.hidden = false;
          if (avatar.getAttribute("src") !== pic) avatar.src = pic;
        } else {
          avatar.hidden = true;
          avatar.removeAttribute("src");
        }
      }
      if (fallback) {
        fallback.hidden = !!pic;
        fallback.textContent = account && account.name
          ? String(account.name).charAt(0).toUpperCase()
          : (account && account.email ? String(account.email).charAt(0).toUpperCase() : "G");
      }
    }
    if ($("who")) {
      $("who").hidden = true;
      $("who").textContent = "";
    }
    $("watch-note").textContent = "";
    if ($("prefer")) {
      $("prefer").textContent = (window.GOOGLE_CONFIG.editors || []).join(" 或 ");
    }
    syncTwiiBoxPickable();
    if (!skipTwii) paintTwii(false);
  }

  function flashStatus(msg) {
    const el = $("who");
    if (!el || !msg) return;
    el.hidden = false;
    el.textContent = msg;
    clearTimeout(flashStatus._t);
    flashStatus._t = setTimeout(function () {
      el.hidden = true;
      el.textContent = "";
    }, 4000);
  }

  let bridgeAlertAt = 0;
  let bridgeAlertKind = "";

  function hideBridgeAlert() {
    const bar = $("bridge-alert-bar");
    if (bar) {
      bar.hidden = true;
      bar.innerHTML = "";
    }
    document.body.classList.remove("has-bridge-alert");
    bridgeAlertKind = "";
  }

  /** 連線異常一律進頂部燈號（點燈再看說明）；不再跳出橘條。版次更新條除外。 */
  function showBridgeAlert(kind, message, opts) {
    opts = opts || {};
    const force = !!opts.force;
    const soft = !!opts.soft;
    const now = Date.now();
    if (!force && kind && kind === bridgeAlertKind && now - bridgeAlertAt < 90_000) return;
    bridgeAlertAt = now;
    bridgeAlertKind = kind || "livebridge";
    hideBridgeAlert();

    const msg = String(message || "").trim();
    if (!msg) return;

    const lampKey = (kind === "fubon") ? "fubon"
      : (kind === "mis") ? "mis"
      : "bridge";
    const title = lampKey === "fubon" ? "富邦"
      : lampKey === "mis" ? "MIS（證交所）"
      : "家裡";
    // 已有雲端備援時用黃燈，勿把「備援可用」畫成全紅
    setConnItem(lampKey, soft ? "warn" : "bad", (soft ? "直連不穩，已用備援。\n" : "連線異常。\n") + msg);
    if (connState[lampKey]) connState[lampKey].title = title;
    paintConnLamps();
  }

  async function probeLiveBridgeOnline(force) {
    const LB = window.SJLiveBridge;
    if (!LB || !LB.canReach || !LB.canReach()) return { configured: false, online: false };
    if (LB.probe) {
      try {
        // 手機交由 liveBridge.probe 自行加長 timeout／重試
        const online = !!(await LB.probe(0, !!force));
        return { configured: true, online: online };
      } catch (err) {
        return { configured: true, online: false };
      }
    }
    if (LB.isOnline) {
      const known = LB.isOnline();
      if (known != null) return { configured: true, online: !!known };
    }
    return { configured: true, online: false };
  }

  /**
   * 登入後用富邦／LiveBridge 時：Tailscale 連不上 → 寫入燈號（不跳橘條）。
   * reason: "fubon" | "livebridge" | "holdings"
   */
  async function warnIfTailscaleDown(reason, opts) {
    opts = opts || {};
    if (!D.account || !D.account()) return false;
    const st = await probeLiveBridgeOnline(!!opts.force);
    if (st.online) {
      if (bridgeAlertKind) hideBridgeAlert();
      // 恢復時交給 refreshConnLamps 更新綠燈
      refreshConnLamps().catch(function () { /* ignore */ });
      return false;
    }
    let driveFresh = false;
    try {
      if (D.readFubonLive) {
        const live = await D.readFubonLive();
        const age = live && live.at ? Date.now() - Number(live.at) : 1e15;
        driveFresh = !!(live && live.byCode && age < 5 * 60_000);
      }
    } catch (err) { driveFresh = false; }
    const base = (window.SJLiveBridge && SJLiveBridge.baseUrl && SJLiveBridge.baseUrl()) || "";
    const detail = (window.SJLiveBridge && SJLiveBridge.lastError && SJLiveBridge.lastError()) || "";
    const tip = detail ? ("（" + detail + "）") : "";
    const dnsTip =
      "重點：Tailscale → 關閉「使用 Tailscale DNS」（VPN 可開著）。" +
      "MagicDNS 會把 *.ts.net 指到 100.x，Chrome 會擋區域網路。" +
      "關 DNS 後 Funnel 走公網 IP 即可連。也可先用瀏覽器開一次 " + base + " 並允許區域網路。";
    let msg = "";
    if (!st.configured || !base) {
      msg = "尚未設定 LiveBridge 網址（Tailscale Serve／Funnel）。富邦即時報價／庫存無法直連本機。";
    } else if (reason === "fubon") {
      msg = "已選富邦，但網頁直連 LiveBridge 失敗。" + dnsTip +
        (driveFresh ? " 目前已用雲端備援報價。" : " 暫改讀雲端備援。") + tip;
    } else if (reason === "livebridge") {
      msg = "網頁直連 LiveBridge 失敗。" + dnsTip +
        (driveFresh ? " 目前已用雲端備援報價。" : " 暫改雲端備援。") + tip;
    } else if (reason === "holdings") {
      msg = "連不到 LiveBridge。" + dnsTip + "「富邦庫存」改讀雲端備援。" + tip;
    } else {
      msg = "連不到 LiveBridge。" + dnsTip + tip;
    }
    showBridgeAlert(reason || "livebridge", msg, { force: !!opts.force, soft: driveFresh });
    return true;
  }

  let twiiBusy = false;
  let twiiSeq = 0;

  function canPickTwiiSource() {
    try {
      const a = D.account && D.account();
      return !!(a && D.isAllowed && D.isAllowed(a.email));
    } catch (err) {
      return false;
    }
  }

  function getTwiiSourcePref() {
    return "mis";
  }

  function setTwiiSourcePref(v) {
    const next = String(v || "").toLowerCase() === "fubon" ? "fubon" : "mis";
    try { localStorage.setItem(TWII_SRC_KEY, next); } catch (err) { /* ignore */ }
    return next;
  }

  function syncTwiiBoxPickable() {
    const box = $("twii-box");
    if (!box) return;
    const ok = canPickTwiiSource();
    box.classList.toggle("twii-pickable", ok);
    box.setAttribute("role", ok ? "button" : "group");
    box.tabIndex = ok ? 0 : -1;
    box.title = "加權指數（證交所 MIS，個股缺價改 Yahoo）";
  }

  function closeTwiiSourceMenu() {
    const menu = $("twii-src-menu");
    if (menu) menu.hidden = true;
  }

  function openTwiiSourceMenu() {
    if (!canPickTwiiSource()) return;
    let menu = $("twii-src-menu");
    if (!menu) {
      menu = document.createElement("div");
      menu.id = "twii-src-menu";
      menu.className = "twii-src-menu";
      menu.hidden = true;
      document.body.appendChild(menu);
      menu.addEventListener("click", function (ev) {
        const btn = ev.target.closest("[data-twii-src]");
        if (!btn) return;
        const next = setTwiiSourcePref(btn.getAttribute("data-twii-src"));
        closeTwiiSourceMenu();
        // 選了就立刻改紅框文字，不等行情回來
        paintTwiiSource({ source: next === "fubon" ? "fubon" : "mis" });
        if (next === "fubon") {
          flashStatus("台股來源：富邦 API（報價＋足跡）");
          warnIfTailscaleDown("fubon", { force: true }).catch(function () { /* ignore */ });
        } else {
          hideBridgeAlert();
          flashStatus("台股來源：證交所 MIS");
        }
        paintTwii(true).catch(function () { /* ignore */ });
        if (state.view === "watch") paintWatchQuotes();
        else if (state.view === "stock" && state.stock) {
          loadStockLive(state.stock, true).catch(function () { /* ignore */ });
        }
      });
    }
    const cur = getTwiiSourcePref();
    menu.innerHTML =
      '<button type="button" class="twii-src-opt" data-twii-src="mis" aria-pressed="true">證交所 MIS</button>';
    const box = $("twii-box");
    if (box) {
      const r = box.getBoundingClientRect();
      menu.style.top = Math.round(r.bottom + 6) + "px";
      menu.style.right = Math.max(8, Math.round(window.innerWidth - r.right)) + "px";
      menu.style.left = "auto";
    }
    menu.hidden = false;
  }

  function paintTwiiSource(q) {
    const srcEl = $("twii-src");
    if (!srcEl) return;
    syncTwiiBoxPickable();
    const pref = getTwiiSourcePref();
    const actual = String((q && q.source) || "").toLowerCase();
    const actualFubon = actual.indexOf("fubon") >= 0;
    // 紅框以「目前選擇」為準：選富邦就顯示富邦
    if (pref === "fubon") {
      srcEl.textContent = "富邦";
      srcEl.title = actualFubon
        ? "目前富邦 API（點擊可改證交所 MIS）"
        : "已選富邦 API（點擊可改證交所 MIS）";
      syncTwiiMisFlash();
      return;
    }
    srcEl.textContent = "證交所";
    srcEl.title = "台灣證交所 MIS（個股缺價改 Yahoo）";
    syncTwiiMisFlash();
  }

  function formatTwiiLag(q) {
    const lagEl = $("twii-lag");
    if (!lagEl) return;
    if (!isTwMarketOpen()) {
      lagEl.hidden = true;
      lagEl.textContent = "";
      lagEl.removeAttribute("title");
      return;
    }
    const isMis = q && String(q.source || "").toLowerCase() === "mis";
    // MIS 加權：內容依證交所快照節奏更新；相對「N秒前」會誤以為輪詢壞了
    if (isMis && q.asOf != null && isFinite(q.asOf)) {
      const stamp = new Date(Number(q.asOf));
      const clock = stamp.toLocaleTimeString("zh-TW", {
        timeZone: "Asia/Taipei",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false
      });
      lagEl.hidden = false;
      lagEl.textContent = "快照 " + clock;
      lagEl.title = "證交所加權快照時間（MIS 約 5 秒快照）；頁面每 10 秒向 MIS 詢問最新快照";
      return;
    }
    let secs = null;
    if (q && q.asOf != null && isFinite(q.asOf)) {
      secs = Math.max(0, Math.floor((Date.now() - Number(q.asOf)) / 1000));
    } else if (q && q.delayMin != null && isFinite(q.delayMin) && q.delayMin > 0) {
      secs = Math.round(Number(q.delayMin) * 60);
    }
    if (secs == null) {
      lagEl.hidden = true;
      lagEl.textContent = "";
      lagEl.removeAttribute("title");
      return;
    }
    // Yahoo 等：滿 1 分鐘才顯示
    const mins = Math.floor(secs / 60);
    if (mins < 1) {
      lagEl.hidden = true;
      lagEl.textContent = "";
      lagEl.removeAttribute("title");
      return;
    }
    lagEl.hidden = false;
    lagEl.removeAttribute("title");
    lagEl.textContent = mins >= 60
      ? (Math.floor(mins / 60) + " 小時前")
      : (mins + " 分鐘前");
  }

  async function paintTwii(force) {
    const priceEl = $("twii-price");
    const chgEl = $("twii-chg");
    if (!priceEl || !chgEl) return;
    if (twiiBusy && !force) return;
    const seq = ++twiiSeq;
    twiiBusy = true;
    const hadPrice = priceEl.textContent && priceEl.textContent !== "—" && priceEl.textContent !== "…";
    if (force && !hadPrice) {
      priceEl.textContent = "…";
      priceEl.className = "";
      chgEl.className = "twii-chg";
      chgEl.textContent = "讀取中";
      if ($("twii-lag")) { $("twii-lag").hidden = true; $("twii-lag").textContent = ""; }
      paintTwiiSource({ source: getTwiiSourcePref() === "fubon" ? "fubon" : "mis" });
    } else if (force && $("twii-src") && !hadPrice) {
      paintTwiiSource({ source: getTwiiSourcePref() === "fubon" ? "fubon" : "mis" });
    }
    try {
      const q = await M.twiiQuote(getTwiiSourcePref());
      if (seq !== twiiSeq) return;
      const cls = pctClass((q.pct || 0) / 100);
      priceEl.textContent = q.price == null || !isFinite(q.price) ? "—" :
        String(Math.round(q.price));
      priceEl.className = cls;
      const pts = q.change == null || !isFinite(q.change) ? "—" :
        ((q.change > 0 ? "+" : "") + String(Math.round(q.change)));
      const pctTxt = q.pct == null || !isFinite(q.pct) ? "" :
        "(" + (q.pct > 0 ? "+" : "") + q.pct.toFixed(2) + "%)";
      chgEl.className = "twii-chg " + cls;
      chgEl.textContent = pts + pctTxt;
      formatTwiiLag(q);
      paintTwiiSource(q);
      const src = String((q && q.source) || getTwiiSourcePref() || "").toLowerCase();
      if (src.indexOf("fubon") >= 0) {
        setConnItem("fubon", "ok",
          "連線正常。\n加權已用富邦來源更新。" +
          (q.price != null ? ("\n目前約 " + Math.round(q.price) + " 點。") : ""));
      } else {
        connState.mis._lastOk = true;
        connState.mis._lastAt = Date.now();
        connState.mis._lastErr = "";
        setConnItem("mis", "ok",
          "連線正常。\n證交所 MIS 加權讀取成功。" +
          (q.price != null ? ("\n目前約 " + Math.round(q.price) + " 點。") : ""));
      }
      paintConnLamps();
      refreshConnLamps().catch(function () { /* ignore */ });
    } catch (err) {
      if (seq !== twiiSeq) return;
      const forceMis = M.isMisForceWindow && M.isMisForceWindow();
      if (!hadPrice) {
        priceEl.textContent = "—";
        priceEl.className = "";
        chgEl.className = "twii-chg";
        chgEl.textContent = forceMis ? "MIS 重試中" : "加權讀取失敗";
      } else {
        chgEl.textContent = (chgEl.textContent || "").replace(/（更新失敗|MIS 重試中）$/, "") +
          (forceMis ? "（MIS 重試中）" : "（更新失敗）");
      }
      // 失敗也不把紅框改回證交所；維持使用者選擇
      paintTwiiSource({ source: getTwiiSourcePref() === "fubon" ? "fubon" : "mis" });
      if ($("twii-lag")) { $("twii-lag").hidden = true; $("twii-lag").textContent = ""; }
      const pref = getTwiiSourcePref();
      const msg = (err && err.message) ? err.message : String(err || "加權讀取失敗");
      if (pref === "fubon") {
        setConnItem("fubon", "bad", "連線異常。\n富邦加權讀取失敗。\n原因：" + msg);
      } else {
        connState.mis._lastOk = false;
        connState.mis._lastErr = msg;
        setConnItem("mis", "bad",
          (forceMis ? "連線異常（MIS 重試中）。\n" : "連線異常。\n") +
          "證交所 MIS 加權讀取失敗。\n原因：" + msg);
      }
      paintConnLamps();
      refreshConnLamps().catch(function () { /* ignore */ });
    } finally {
      if (seq === twiiSeq) twiiBusy = false;
    }
  }

  function setWatchCompose(open) {
    const board = $("watch-board");
    const compose = $("watch-compose");
    const openBtn = $("watch-open-add");
    if (!board || !compose) return;
    board.hidden = !!open;
    compose.hidden = !open;
    if (openBtn) openBtn.hidden = !!open;
    if (open) {
      const q = $("watch-q");
      if (q) setTimeout(function () { q.focus(); }, 0);
    } else {
      renderWatch();
    }
  }

  function setView(name) {
    state.view = name;
    $("view-chart").hidden = name !== "chart";
    if ($("view-stock")) $("view-stock").hidden = name !== "stock";
    if ($("view-pulse")) $("view-pulse").hidden = name !== "pulse";
    $("view-watch").hidden = name !== "watch";
    $("view-tools").hidden = name !== "tools";
    $("view-tool").hidden = name !== "tool";
    // 自選：列表區內捲動，底欄固定不擋最後幾列
    document.documentElement.classList.toggle("sj-watch-scroll", name === "watch");
    const dockView = name === "tool" ? "tools" : name === "stock" ? "watch" : name;
    document.querySelectorAll(".dock button").forEach(function (btn) {
      const on = btn.getAttribute("data-view") === dockView;
      if (on) btn.setAttribute("aria-current", "page");
      else btn.removeAttribute("aria-current");
    });
    if (name === "chart") {
      loadChart();
      loadChartSession();
      loadGlobalSix();
      startChartSessionClock();
    } else {
      stopChartSessionClock();
    }
    if (name === "stock") {
      buildStockToggles();
      paintStockHeader();
      syncStockDetailsUi();
      loadStockChart();
      if (state.stock) {
        loadStockLive(state.stock);
        loadStockSession(state.stock);
        loadStockDetail(state.stock);
      }
      startStockLiveClock();
      startStockSessionClock();
    } else {
      stopStockLiveClock();
      stopStockSessionClock();
    }
    if (name === "pulse") {
      syncUsBoardFoldUi();
      loadPulse();
      loadUsBoard();
      startUsBoardClock();
    } else {
      stopUsBoardClock();
    }
    if (name === "watch") {
      setWatchCompose(false);
      renderWatch();
    }
    if (name === "tools") paintToolMenu();
  }

  function paintToolMenu() {
    const box = $("tool-menu");
    if (!box) return;
    book.toolOrder = normalizeToolOrder(book.toolOrder);
    const byId = {};
    TOOL_MENU.forEach(function (t) { byId[t.id] = t; });
    box.innerHTML = book.toolOrder.map(function (id) {
      const t = byId[id];
      if (!t) return "";
      return '<div class="menu-row" data-tool-row="' + t.id + '">' +
        '<button type="button" class="menu-open" data-tool="' + t.id + '">' +
        esc(t.title) + "<small>" + esc(t.desc) + "</small></button>" +
        '<button type="button" class="ghost menu-drag" data-tool-drag="' + t.id + '"' +
        ' aria-label="拖曳調整順序" title="拖曳調整順序">⋮⋮</button></div>';
    }).join("");
  }

  let toolDrag = null;

  function syncToolOrderFromDom() {
    const box = $("tool-menu");
    if (!box) return;
    const ids = Array.prototype.map.call(box.querySelectorAll("[data-tool-row]"), function (row) {
      return row.getAttribute("data-tool-row");
    });
    book.toolOrder = normalizeToolOrder(ids);
  }

  function bindToolMenuDrag() {
    const box = $("tool-menu");
    if (!box || box.dataset.dragBound) return;
    box.dataset.dragBound = "1";

    function endToolDrag() {
      if (!toolDrag) return;
      const id = toolDrag.id;
      toolDrag = null;
      const row = box.querySelector('[data-tool-row="' + id + '"]');
      if (row) row.classList.remove("is-dragging");
      syncToolOrderFromDom();
      scheduleSave();
    }

    box.addEventListener("pointerdown", function (ev) {
      const handle = ev.target.closest("[data-tool-drag]");
      if (!handle || !box.contains(handle)) return;
      const id = handle.getAttribute("data-tool-drag");
      const row = handle.closest("[data-tool-row]");
      if (!id || !row) return;
      toolDrag = { id: id, pointerId: ev.pointerId };
      row.classList.add("is-dragging");
      try { handle.setPointerCapture(ev.pointerId); } catch (err) { /* ignore */ }
      ev.preventDefault();
    });

    box.addEventListener("pointermove", function (ev) {
      if (!toolDrag) return;
      const dragging = box.querySelector('[data-tool-row="' + toolDrag.id + '"]');
      if (!dragging) return;
      const el = document.elementFromPoint(ev.clientX, ev.clientY);
      const over = el && el.closest ? el.closest("#tool-menu [data-tool-row]") : null;
      if (!over || over === dragging || !box.contains(over)) return;
      const rect = over.getBoundingClientRect();
      const mid = rect.top + rect.height / 2;
      if (ev.clientY < mid) box.insertBefore(dragging, over);
      else box.insertBefore(dragging, over.nextSibling);
    });

    box.addEventListener("pointerup", endToolDrag);
    box.addEventListener("pointercancel", endToolDrag);
  }

  let watchLongPress = null;
  let watchDragMoved = false;

  function closeWatchMoveSheet() {
    const sheet = $("watch-move-sheet");
    if (sheet) sheet.hidden = true;
  }

  function moveWatchAt(from, to) {
    const n = book.watch.length;
    if (!(from >= 0 && from < n && to >= 0 && to < n) || from === to) return from;
    const item = book.watch.splice(from, 1)[0];
    book.watch.splice(to, 0, item);
    flushWatchToGroup();
    scheduleSave();
    renderWatch(true);
    return to;
  }

  function paintWatchMoveSheet(idx) {
    let sheet = $("watch-move-sheet");
    if (!sheet) {
      sheet = document.createElement("div");
      sheet.id = "watch-move-sheet";
      sheet.className = "watch-move-sheet";
      sheet.hidden = true;
      document.body.appendChild(sheet);
      sheet.addEventListener("click", function (ev) {
        if (ev.target === sheet) {
          closeWatchMoveSheet();
          return;
        }
        const btn = ev.target.closest("[data-watch-move]");
        if (!btn || btn.disabled) return;
        const action = btn.getAttribute("data-watch-move");
        if (action === "close") {
          closeWatchMoveSheet();
          return;
        }
        // 欄位說明卡只有「知道了」
        if (!(Number(sheet.dataset.idx) >= 0)) return;
        const cur = Number(sheet.dataset.idx);
        if (!(cur >= 0)) return;
        if (action === "delete") {
          if (!isWatchAllGroups() && isBrokerHoldingsGroup(activeWatchGroup())) {
            flashStatus(
              isKgiHoldingsGroup(activeWatchGroup())
                ? "「凱基庫存」只能由 Live Bridge 同步，不能手動刪除個股"
                : "「富邦庫存」只能由 Live Bridge 同步，不能手動刪除個股"
            );
            return;
          }
          const row = book.watch[cur];
          const label = row ? ((row.name || row.code || "").trim() || "個股") : "個股";
          const tip = isWatchAllGroups()
            ? ("從全部群組移除「" + label + "」？")
            : ("從自選刪除「" + label + "」？");
          if (!window.confirm(tip)) return;
          const removed = row;
          if (isWatchAllGroups()) {
            removeWatchItemEverywhere(removed);
          } else {
            book.watch.splice(cur, 1);
            flushWatchToGroup();
          }
          if (removed) {
            book.holdings = book.holdings.filter(function (item) {
              return item.secid !== removed.secid;
            });
          }
          if (isWatchAllGroups()) loadWatchFromGroup();
          scheduleSave();
          closeWatchMoveSheet();
          paintWatchGroups();
          renderWatch(true);
          return;
        }
        let to = cur;
        if (action === "top") to = 0;
        else if (action === "up") to = cur - 1;
        else if (action === "down") to = cur + 1;
        else if (action === "bottom") to = book.watch.length - 1;
        const next = moveWatchAt(cur, to);
        paintWatchMoveSheet(next);
      });
    }
    // idx < 0：只確保 sheet DOM 存在（給欄位說明用）
    if (!(idx >= 0)) {
      sheet.hidden = true;
      return;
    }
    const item = book.watch[idx];
    if (!item) {
      closeWatchMoveSheet();
      return;
    }
    const name = (item.name || item.code || "").trim() || "個股";
    const last = book.watch.length - 1;
    sheet.dataset.idx = String(idx);
    sheet.innerHTML = '<div class="watch-move-card" role="dialog" aria-modal="true" aria-label="調整個股">' +
      '<p class="watch-move-title">調整「' + esc(name) + '」</p>' +
      '<p class="watch-move-pos">第 ' + (idx + 1) + " / " + book.watch.length + " 檔</p>" +
      '<div class="watch-move-actions">' +
      '<button type="button" class="secondary" data-watch-move="top"' + (idx === 0 ? " disabled" : "") + ">置頂</button>" +
      '<button type="button" class="secondary" data-watch-move="up"' + (idx === 0 ? " disabled" : "") + ">上移</button>" +
      '<button type="button" class="secondary" data-watch-move="down"' + (idx >= last ? " disabled" : "") + ">下移</button>" +
      '<button type="button" class="secondary" data-watch-move="bottom"' + (idx >= last ? " disabled" : "") + ">置底</button>" +
      "</div>" +
      '<button type="button" class="danger watch-move-del" data-watch-move="delete">刪除</button>' +
      '<button type="button" class="primary watch-move-done" data-watch-move="close">完成</button>' +
      "</div>";
    sheet.hidden = false;
  }

  function openWatchMoveSheet(idx) {
    watchDragMoved = true;
    try {
      const sel = window.getSelection && window.getSelection();
      if (sel && sel.removeAllRanges) sel.removeAllRanges();
    } catch (err) { /* ignore */ }
    paintWatchMoveSheet(idx);
    try { if (navigator.vibrate) navigator.vibrate(12); } catch (err) { /* ignore */ }
  }

  const WATCH_COL_HELP = {
    name: {
      title: "商品",
      lines: [
        "顯示股票名稱與代號。",
        "名稱下方色條＝三大法人買賣超相對強弱（綠買／紅賣）。",
        "點整列進入個股；長按名稱可調整順序或刪除。"
      ]
    },
    price: {
      title: "成交",
      lines: [
        "最新成交價（富邦／MIS 即時或最近快照）。",
        "盤後為收盤價。"
      ]
    },
    chg: {
      title: "漲跌",
      lines: [
        "相對前一交易日收盤的價差（元）。",
        "紅＝上漲、綠＝下跌。"
      ]
    },
    tape: {
      title: "足跡（判斷邏輯）",
      lines: [
        "依分時成交「時間、價格、張數、漲跌方向」規則試算，不是券商分點歸戶。",
        "勿追：早盤大單急拉後已離高點，或近端連續大單偏賣 → 不宜追高。",
        "偏空：位於當日均價（VWAP）下方且近端偏弱。",
        "觀望：特徵未一面倒，等更明確價量轉折。",
        "偏多／可買：站上均價、低檔有大單承接，且非早盤沖高出貨型態。",
        "盤中 08:30–13:30 每 15 分鐘更新一次判斷（對齊 :00／:15／:30／:45）。",
        "進入個股可看完整推演、10:00 時點快照與逐筆樣本。僅供參考，非投資建議。"
      ]
    },
    marginRate: {
      title: "融資維持率（估）",
      lines: ["FinMind 依盤後收盤價、估算融資成本與融資成數計算。", "需具 FinMind 贊助會員權限。未取得當日估算時顯示 —。"]
    },
    marginBalance: {
      title: "融資餘額",
      lines: ["最新已公布的個股融資餘額，單位為張。"]
    },
    pct: {
      title: "幅度",
      lines: [
        "漲跌幅％＝漲跌 ÷ 昨收 × 100。",
        "與「漲跌」同向上色。"
      ]
    },
    pnl: {
      title: "損益",
      lines: [
        "依你填的買價、股數估算未實現損益。",
        "富邦庫存群組優先對齊券商未實現損益欄位。"
      ]
    },
    lamp: {
      title: "動向（判斷邏輯）",
      lines: [
        "看「盤後三大法人合計買賣超」相對強度，不是逐筆大單。",
        "計算：法人淨買賣超 ÷ 參考量能門檻 → 比例。",
        "大買：比例 ≥ 8%；小買：≥ 2%。",
        "中立：約 −2%～+2%。",
        "小賣：≤ −2%；大賣：≤ −8%。",
        "商品下方色條也是同一套法人流向示意。"
      ]
    },
    foreign: {
      title: "外資",
      lines: [
        "盤後證交所／公開資料的外資買賣超（張）。",
        "＋＝買超、−＝賣超；非盤中即時逐筆。"
      ]
    },
    trust: {
      title: "投信",
      lines: [
        "盤後投信買賣超（張）。",
        "＋＝買超、−＝賣超。"
      ]
    },
    dealer: {
      title: "自營商",
      lines: [
        "盤後自營商買賣超（張，含自行／避險合計視資料來源）。",
        "＋＝買超、−＝賣超。"
      ]
    },
    brk: {
      title: "突破",
      lines: [
        "日線推估的上方壓力／突破參考價。",
        "多取近高、箱型上緣或均線附近；游標可看計算理由。",
        "規則試算，不是保證會過關。"
      ]
    },
    sup: {
      title: "支撐",
      lines: [
        "日線推估的下方支撐參考價。",
        "多取近低、箱型下緣或均線附近；游標可看計算理由。",
        "破支撐需自行控管風險。"
      ]
    },
    cost: {
      title: "買價",
      lines: [
        "你的成本價（可編輯）。",
        "用來算損益；富邦庫存會由 Live Bridge 同步。"
      ]
    },
    shares: {
      title: "股數",
      lines: [
        "持股股數（可編輯）。",
        "1 張＝1,000 股。"
      ]
    },
    del: {
      title: "移除",
      lines: [
        "從目前自選群組移除該股。",
        "「富邦庫存」群組只能同步、不能手動刪。"
      ]
    },
    notify: {
      title: "通知",
      lines: [
        "開＝啟用條件通知（漲跌％、價格等）。",
        "達門檻時於瀏覽器／系統權限允許下提醒。"
      ]
    }
  };

  function openWatchColHelp(key) {
    const pack = WATCH_COL_HELP[key];
    if (!pack) return;
    let sheet = $("watch-move-sheet");
    if (!sheet) {
      // 先建共用 sheet（與調整個股同一層）
      paintWatchMoveSheet(-1);
      sheet = $("watch-move-sheet");
    }
    if (!sheet) return;
    const lines = (pack.lines || []).map(function (line) {
      return "<li>" + esc(line) + "</li>";
    }).join("");
    sheet.dataset.idx = "";
    sheet.innerHTML = '<div class="watch-move-card watch-col-help-card" role="dialog" aria-modal="true" aria-label="欄位說明">' +
      '<p class="watch-move-title">' + esc(pack.title) + "</p>" +
      '<p class="watch-move-pos">長壓標題列可看說明</p>' +
      '<ul class="watch-col-help-list">' + lines + "</ul>" +
      '<button type="button" class="primary watch-move-done" data-watch-move="close">知道了</button>' +
      "</div>";
    sheet.hidden = false;
    try { if (navigator.vibrate) navigator.vibrate(10); } catch (err) { /* ignore */ }
  }

  function bindWatchReorder() {
    const box = $("watch-list");
    if (!box || box.dataset.reorderBound) return;
    box.dataset.reorderBound = "1";

    let colHelpPress = null;

    function clearLongPress() {
      if (!watchLongPress) return;
      clearTimeout(watchLongPress.timer);
      watchLongPress = null;
      box.classList.remove("is-longpress");
    }

    function clearColHelpPress() {
      if (!colHelpPress) return;
      clearTimeout(colHelpPress.timer);
      colHelpPress = null;
      box.classList.remove("is-longpress");
    }

    function watchLongPressTarget(ev) {
      if (ev.target.closest("thead th[data-col-help]")) return null;
      if (ev.target.closest("input, select, textarea, button.danger, label, .watch-alert")) return null;
      const row = ev.target.closest("[data-watch-row]");
      if (!row || !box.contains(row)) return null;
      const idx = Number(row.getAttribute("data-watch-row"));
      if (!(idx >= 0)) return null;
      return { row: row, idx: idx };
    }

    function colHelpTarget(ev) {
      const th = ev.target.closest("thead th[data-col-help]");
      if (!th || !box.contains(th)) return null;
      const key = th.getAttribute("data-col-help");
      if (!key || !WATCH_COL_HELP[key]) return null;
      return { th: th, key: key };
    }

    box.addEventListener("contextmenu", function (ev) {
      const col = colHelpTarget(ev);
      if (col) {
        ev.preventDefault();
        openWatchColHelp(col.key);
        return;
      }
      if (!watchLongPressTarget(ev) && !box.classList.contains("is-longpress")) return;
      ev.preventDefault();
    });

    box.addEventListener("pointerdown", function (ev) {
      if (ev.button != null && ev.button !== 0) return;
      const col = colHelpTarget(ev);
      if (col) {
        clearLongPress();
        const pointerId = ev.pointerId;
        box.classList.add("is-longpress");
        colHelpPress = {
          key: col.key,
          pointerId: pointerId,
          x: ev.clientX,
          y: ev.clientY,
          timer: setTimeout(function () {
            if (!colHelpPress || colHelpPress.pointerId !== pointerId) return;
            const k = colHelpPress.key;
            colHelpPress = null;
            openWatchColHelp(k);
            box.classList.remove("is-longpress");
          }, 420)
        };
        return;
      }
      const hit = watchLongPressTarget(ev);
      if (!hit) return;
      clearColHelpPress();
      const pointerId = ev.pointerId;
      watchDragMoved = false;
      box.classList.add("is-longpress");
      try {
        if (ev.pointerType === "touch" && hit.row.setPointerCapture) {
          hit.row.setPointerCapture(pointerId);
        }
      } catch (err) { /* ignore */ }
      watchLongPress = {
        idx: hit.idx,
        pointerId: pointerId,
        x: ev.clientX,
        y: ev.clientY,
        opened: false,
        timer: setTimeout(function () {
          if (!watchLongPress || watchLongPress.pointerId !== pointerId) return;
          const i = watchLongPress.idx;
          watchLongPress.opened = true;
          watchLongPress = null;
          openWatchMoveSheet(i);
          box.classList.remove("is-longpress");
        }, 420)
      };
    });

    box.addEventListener("pointermove", function (ev) {
      if (colHelpPress) {
        if (Math.abs(ev.clientX - colHelpPress.x) > 14 ||
            Math.abs(ev.clientY - colHelpPress.y) > 14) {
          clearColHelpPress();
        }
      }
      if (!watchLongPress) return;
      if (Math.abs(ev.clientX - watchLongPress.x) > 14 ||
          Math.abs(ev.clientY - watchLongPress.y) > 14) {
        clearLongPress();
      }
    });

    box.addEventListener("pointerup", function () {
      clearLongPress();
      clearColHelpPress();
    });
    box.addEventListener("pointercancel", function (ev) {
      // Chrome 若仍觸發選取取消，已打開選單就不要清掉操作狀態
      if (watchLongPress && watchLongPress.opened) return;
      if (watchDragMoved) return;
      clearLongPress();
      clearColHelpPress();
    });

    // 非 passive：長按過程擋掉瀏覽器預設選取／callout
    box.addEventListener("touchstart", function (ev) {
      if (colHelpTarget(ev) || watchLongPressTarget(ev)) {
        box.classList.add("is-longpress");
      }
    }, { passive: true });

    box.addEventListener("selectstart", function (ev) {
      if (box.classList.contains("is-longpress") || watchLongPressTarget(ev) || colHelpTarget(ev)) {
        ev.preventDefault();
      }
    });
  }

  const electronicIndustries = new Set([
    "半導體業", "電腦及週邊設備業", "光電業", "通信網路業",
    "電子零組件業", "電子通路業", "資訊服務業", "其他電子業"
  ]);
  const directoryPageSize = 40;
  let stockDirectory = null;
  let directoryPage = 0;
  let directoryLoading = false;

  function directorySearchText(value) {
    return value.normalize("NFKC").toLowerCase().replace(/臺/g, "台").replace(/\s+/g, "");
  }

  function paintStockDirectory() {
    const query = directorySearchText($("directory-query").value);
    const filter = $("directory-filter").value;
    const rows = stockDirectory.filter(function (row) {
      return (!filter || row.tags.includes(filter)) &&
        (!query || row.searchFields.some(function (field) { return field.includes(query); }));
    });
    const start = directoryPage * directoryPageSize;
    const visible = rows.slice(start, start + directoryPageSize);
    $("directory-status").textContent = rows.length
      ? "共 " + rows.length.toLocaleString("zh-TW") + " 筆，顯示第 " + (start + 1) + "–" + (start + visible.length) + " 筆"
      : "找不到符合條件的商品";
    $("directory-table").hidden = !visible.length;
    $("directory-rows").innerHTML = visible.map(function (row) {
      return "<tr><td>" + esc(row.code) + "</td><td>" + esc(row.name) + "</td><td>" +
        esc(row.market) + "</td><td>" + esc(row.tags.filter(function (tag) {
          return tag !== "上市股票" && tag !== "電子" && tag !== "ETF";
        }).join("、")) + "</td></tr>";
    }).join("");
    $("directory-pages").hidden = rows.length <= directoryPageSize;
    $("directory-prev").disabled = directoryPage === 0;
    $("directory-next").disabled = start + directoryPageSize >= rows.length;
  }

  async function loadStockDirectory() {
    if (stockDirectory || directoryLoading) return;
    directoryLoading = true;
    $("directory-status").textContent = "讀取台股清單…";
    $("directory-retry").hidden = true;
    try {
      const response = await fetch("data/stock-directory.json?v=" + PAGE_BUILD);
      if (!response.ok) throw new Error("Directory unavailable");
      const data = await response.json();
      const ai = new Set(data.ai);
      const categories = new Set();
      const rows = data.rows.map(function ([code, name, market, type, category]) {
        const tags = type === "ETF" ? ["ETF", category] : ["上市股票", category];
        if (type !== "ETF") {
          categories.add(category);
          if (electronicIndustries.has(category)) tags.push("電子");
          if (type !== "股票") tags.push(type);
          if (ai.has(code)) tags.push("AI 概念股");
        }
        return { code, name, market, tags, searchFields: [code, name, market].concat(tags).map(directorySearchText) };
      });
      const industryGroup = $("directory-industries");
      Array.from(categories).sort(function (a, b) { return a.localeCompare(b, "zh-TW"); }).forEach(function (category) {
        if (category !== "半導體業") industryGroup.appendChild(new Option(category, category));
      });
      $("directory-source").textContent = "證券清單：上市 " + data.listedDate + "、上櫃 ETF " +
        data.otcDate + "。AI 概念股參考台新 00962 持股（" + data.aiDate + "），僅列其中的上市股票。";
      stockDirectory = rows;
      paintStockDirectory();
    } catch (err) {
      $("directory-status").textContent = "台股清單讀取失敗。";
      $("directory-retry").hidden = false;
    } finally {
      directoryLoading = false;
    }
  }

  function bindStockDirectory() {
    function resetPage() {
      directoryPage = 0;
      if (stockDirectory) paintStockDirectory();
    }
    $("directory-query").addEventListener("input", resetPage);
    $("directory-filter").addEventListener("change", resetPage);
    $("directory-prev").addEventListener("click", function () {
      directoryPage -= 1;
      paintStockDirectory();
    });
    $("directory-next").addEventListener("click", function () {
      directoryPage += 1;
      paintStockDirectory();
    });
    $("directory-retry").addEventListener("click", loadStockDirectory);
  }

  function openTool(id) {
    const titles = {
      directory: "台股代號查詢",
      mops: "公開資訊觀測",
      chipx: "籌碼健檢與分點",
      screen: "籌碼選股",
      chipday: "籌碼日報",
      ideas: "交易點子產生器",
      tech: "自動化技術分析師",
      news: "新聞轉交易策略",
      test: "交易策略回測分析師",
      risk: "投資組合風險管理",
      journal: "交易日誌分析師",
      predict: "台股漲跌預測",
      report: "盤後排序報表",
      advise: "個股綜合研判"
    };
    state.tool = id;
    $("tool-title").textContent = titles[id] || "";
    const note = $("tool-note");
    if (note) {
      if (id === "report" || id === "chipday") {
        note.hidden = false;
        note.textContent = id === "chipday" ? "約17:00後更新" : "每日16:00後更新";
      } else {
        note.hidden = true;
        note.textContent = "";
      }
    }
    TOOL_IDS.forEach(function (key) {
      const panel = $("panel-" + key);
      if (panel) panel.hidden = key !== id;
    });
    setView("tool");
    if (id === "directory") {
      if (!openTool.directoryBound) {
        bindStockDirectory();
        openTool.directoryBound = true;
      }
      loadStockDirectory();
    }
    if (id === "risk") renderHoldings();
    if (id === "journal") renderJournal();
    if (id === "predict") syncPredictStockBox();
    if (id === "report" && $("report-date")) $("report-date").value = taipeiDay();
    paintToolWatchPick(id);
    if (id === "chipx") {
      if ($("chipx-token") && C) $("chipx-token").value = C.getToken() || "";
      syncChipxTokenStatus();
    }
    syncMoney();
  }

  function syncChipxTokenStatus() {
    const el = $("chipx-token-status");
    if (!el || !C) return;
    el.textContent = C.getToken()
      ? "已儲存 token（本機）。分點資料會優先走 FinMind 付費接口。"
      : "尚未設定 token：仍可用法人／融資做健檢與主力成本近似。";
  }

  const TOOL_WATCH_META = {
    mops: { q: "mops-q", pickLabel: "mops-pick", hits: "mops-hits", pickKey: "mops" },
    chipx: { q: "chipx-q", pickLabel: "chipx-pick", hits: "chipx-hits", pickKey: "chipx" },
    tech: { q: "tech-q", pickLabel: "tech-pick", hits: "tech-hits", pickKey: "tech" },
    news: { q: "news-q", pickLabel: "news-pick", hits: "news-hits", pickKey: "news" },
    test: { q: "test-q", pickLabel: "test-pick", hits: "test-hits", pickKey: "test" },
    advise: { q: "advise-q", pickLabel: "advise-pick", hits: "advise-hits", pickKey: "advise", autoRun: true },
    journal: { q: "j-q", pickLabel: "j-pick", hits: "j-hits", pickKey: "journal" },
    predict: { q: "predict-q", pickLabel: "predict-pick", hits: "predict-hits", pickKey: "predict" },
    risk: { mode: "holding" },
    ideas: { redirect: "advise", hint: "點自選個股可轉去綜合研判" },
    screen: { redirect: "advise", hint: "全市場選股；點自選個股可轉去綜合研判" },
    chipday: { redirect: "advise", hint: "全市場日報；點自選個股可轉去綜合研判" },
    report: { redirect: "advise", hint: "全市場報表；點自選個股可轉去綜合研判" }
  };

  function toolWatchActiveGroup() {
    flushWatchToGroup();
    const groups = book.watchGroups || [];
    if (!groups.length) return null;
    const id = toolWatchGroupId || book.watchGroupId;
    return groups.find(function (g) { return g.id === id; }) || groups[0];
  }

  function paintToolWatchPick(toolId) {
    const box = document.querySelector('[data-tool-watch="' + toolId + '"]');
    if (!box) return;
    const meta = TOOL_WATCH_META[toolId] || {};
    const groups = book.watchGroups || [];
    const g = toolWatchActiveGroup();
    if (!g) {
      box.innerHTML = '<p class="fine tool-watch-empty">尚無自選群組，請先到自選建立。</p>';
      return;
    }
    toolWatchGroupId = g.id;
    const groupHtml = groups.map(function (row) {
      const on = row.id === g.id;
      return '<button type="button" class="chip tool-watch-group" data-tool-watch-group="' +
        esc(row.id) + '" data-tool-watch-for="' + esc(toolId) + '" aria-pressed="' +
        (on ? "true" : "false") + '">' + esc(row.name) +
        '<span class="watch-group-count">' + (row.items || []).length + "</span></button>";
    }).join("");
    const items = g.items || [];
    let stockHtml;
    if (!items.length) {
      stockHtml = '<span class="fine">此群組沒有個股。</span>';
    } else {
      stockHtml = items.map(function (item, idx) {
        const label = ((item.name || "") + " " + (item.code || "")).trim();
        return '<button type="button" class="chip" data-tool-watch-item="' + esc(toolId) +
          '" data-tool-watch-idx="' + idx + '">' + esc(label) + "</button>";
      }).join("");
    }
    const hint = meta.hint
      ? '<p class="fine tool-watch-hint">' + esc(meta.hint) + "</p>"
      : '<p class="fine tool-watch-hint">自選群組／個股（點選帶入分析）</p>';
    box.innerHTML = hint +
      '<div class="tool-watch-groups">' + groupHtml + "</div>" +
      '<div class="tool-watch-stocks chips">' + stockHtml + "</div>";
  }

  function applyToolWatchItem(toolId, item) {
    if (!item) return;
    const row = {
      secid: item.secid,
      code: item.code,
      name: item.name || "",
      market: item.market || "台股"
    };
    const meta = TOOL_WATCH_META[toolId] || {};
    if (meta.mode === "holding") {
      if (!book.holdings.some(function (h) { return h.secid === row.secid; })) {
        book.holdings.push(Object.assign({
          shares: item.shares > 0 ? item.shares : 1,
          cost: item.cost == null ? "" : item.cost
        }, row));
        scheduleSave();
      }
      renderHoldings();
      return;
    }
    if (meta.redirect) {
      state.picks.advise = row;
      if ($("advise-q")) $("advise-q").value = (row.code || "") + " " + (row.name || "");
      if ($("advise-pick")) $("advise-pick").textContent = row.name + " " + row.code + " · 自選";
      openTool(meta.redirect);
      if (typeof runAdvise === "function") runAdvise();
      return;
    }
    const key = meta.pickKey || toolId;
    state.picks[key] = row;
    if (meta.pickLabel && $(meta.pickLabel)) {
      $(meta.pickLabel).textContent = row.name + " " + row.code + " · 自選";
    }
    if (meta.hits && $(meta.hits)) $(meta.hits).innerHTML = "";
    if (meta.q && $(meta.q)) $(meta.q).value = (row.code || "") + " " + (row.name || "");
    if (key === "predict" && $("predict-horizon")) {
      $("predict-horizon").value = "stock";
      syncPredictStockBox();
      paintToolWatchPick("predict");
    }
    if (meta.autoRun && typeof runAdvise === "function") runAdvise();
  }

  function syncPredictStockBox() {
    const stock = $("predict-horizon").value === "stock";
    $("predict-stock-box").hidden = !stock;
    if (stock) paintToolWatchPick("predict");
  }

  function syncMoney() {
    $("idea-capital").value = book.capital;
    $("idea-risk").value = book.riskPct;
    $("news-capital").value = book.capital;
    $("news-risk").value = book.riskPct;
    $("risk-profile").value = book.profile;
  }

  function rememberMoney() {
    book.capital = Number($("idea-capital").value) || Number($("news-capital").value) || book.capital;
    book.riskPct = Number($("idea-risk").value) || book.riskPct;
    book.profile = $("risk-profile").value || book.profile;
    scheduleSave();
  }

  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(persist, 300);
  }

  async function persist() {
    try {
      flushWatchToGroup();
      if (D.account()) await D.writeBook(book);
      else sessionStorage.setItem("sj-book", JSON.stringify(book));
    } catch (err) {
      flashStatus("雲端寫入失敗：" + (err.message || err));
    }
  }

  function exportWatchGroupFubonJson() {
    flushWatchToGroup();
    const g = activeWatchGroup();
    const name = isWatchAllGroups() ? "全部" : ((g && g.name) || "自選");
    const holdings = [];
    (book.watch || []).forEach(function (item) {
      const code = String(item.code || "").trim().toUpperCase();
      if (!code) return;
      const shares = Number(item.shares);
      const qty = shares > 0 ? shares : 0;
      const cost = Number(item.cost);
      const costPrice = cost > 0 ? cost : 0;
      const stockName = String(item.name || "").trim();
      holdings.push({
        code: code,
        name: stockName,
        todayQty: qty,
        tradableQty: qty,
        costPrice: costPrice,
        raw: {
          stock_no: code,
          stock_name: stockName,
          today_qty: qty,
          tradable_qty: qty,
          cost_price: costPrice
        }
      });
    });
    if (!holdings.length) {
      flashStatus("目前群組沒有可匯出的股票");
      return;
    }
    const payload = {
      source: "StockJason",
      exportedAt: new Date().toISOString(),
      group: name,
      holdings: holdings
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    const safe = String(name).replace(/[\\/:*?"<>|]+/g, "_");
    a.download = "fubon-" + safe + "-" + PAGE_DATE + ".json";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
    flashStatus("已匯出「" + name + "」" + holdings.length + " 檔富邦 JSON");
  }

  function paintWatchGroups() {
    flushWatchToGroup();
    if (isJasonAccount()) ensureFubonHoldingsGroup();
    if (canUseKgiHoldings()) ensureKgiHoldingsGroup();
    const groups = book.watchGroups || [];
    const allOn = isWatchAllGroups();
    const curGroup = activeWatchGroup();
    const fubonLocked = !allOn && isBrokerHoldingsGroup(curGroup);
    const sel = $("watch-group-select");
    if (sel) {
      const cur = book.watchGroupId;
      const allN = countAllWatchItems();
      sel.innerHTML =
        '<option value="' + ALL_WATCH_GROUP_ID + '"' +
        (cur === ALL_WATCH_GROUP_ID ? " selected" : "") + ">全部（" + allN + "）</option>" +
        groups.map(function (g) {
          return '<option value="' + esc(g.id) + '"' + (g.id === cur ? " selected" : "") + ">" +
            esc(g.name) + "（" + (g.items || []).length + "）</option>";
        }).join("");
      sel.value = cur === ALL_WATCH_GROUP_ID || groups.some(function (g) { return g.id === cur; })
        ? cur
        : (groups[0] && groups[0].id) || ALL_WATCH_GROUP_ID;
    }
    const panel = $("watch-group-edit-panel");
    if (panel) {
      const canMerge = groups.filter(function (g) { return g && !isBrokerHoldingsGroup(g); }).length > 1;
      const wasOpen = !panel.hidden;
      panel.innerHTML =
        '<button type="button" class="ghost" id="watch-group-add-new" role="menuitem">新增群組</button>' +
        (canMerge
          ? '<button type="button" class="ghost" id="watch-group-merge" role="menuitem">合併成新群組</button>'
          : "") +
        (!allOn && !fubonLocked
          ? '<button type="button" class="ghost" id="watch-group-rename" role="menuitem">重新命名</button>'
          : "") +
        (!allOn && !fubonLocked && groups.length > 1
          ? '<button type="button" class="ghost danger" id="watch-group-del" role="menuitem">刪除群組</button>'
          : "");
      panel.hidden = !wasOpen;
      const editBtn = $("watch-group-edit");
      if (editBtn) editBtn.setAttribute("aria-expanded", wasOpen ? "true" : "false");
    }
    syncWatchPnlUi();
    syncWatchPrivacyUi();
  }

  function setWatchGroupEditMenuOpen(open) {
    const panel = $("watch-group-edit-panel");
    const btn = $("watch-group-edit");
    if (!panel || !btn) return;
    panel.hidden = !open;
    btn.setAttribute("aria-expanded", open ? "true" : "false");
  }

  function toggleWatchGroupEditMenu() {
    const panel = $("watch-group-edit-panel");
    setWatchGroupEditMenuOpen(!!(panel && panel.hidden));
  }

  function toggleWatchShowPnl() {
    book.watchShowPnl = !isWatchShowPnl();
    scheduleSave();
    syncWatchPnlUi();
    if (book.watchShowPnl) paintWatchTotal();
  }

  function switchWatchGroup(id) {
    if (!id || id === book.watchGroupId) return;
    flushWatchToGroup();
    if (id !== ALL_WATCH_GROUP_ID &&
        !(book.watchGroups || []).some(function (g) { return g.id === id; })) {
      return;
    }
    book.watchGroupId = id;
    loadWatchFromGroup();
    scheduleSave();
    paintWatchGroups();
    // 切群組只換顯示；全宇宙資料已在背景備好
    renderWatch(true, { displayOnly: true });
  }

  function closeWatchMergeSheet() {
    const sheet = $("watch-merge-sheet");
    if (sheet) sheet.hidden = true;
  }

  function openWatchMergeSheet() {
    flushWatchToGroup();
    const groups = (book.watchGroups || []).filter(function (g) {
      return g && !isBrokerHoldingsGroup(g);
    });
    if (groups.length < 2) {
      flashStatus("至少需要兩個可合併的群組（不含券商庫存群組）");
      return;
    }
    let sheet = $("watch-merge-sheet");
    if (!sheet) {
      sheet = document.createElement("div");
      sheet.id = "watch-merge-sheet";
      sheet.className = "watch-move-sheet";
      sheet.hidden = true;
      document.body.appendChild(sheet);
      sheet.addEventListener("click", function (ev) {
        if (ev.target === sheet) {
          closeWatchMergeSheet();
          return;
        }
        const btn = ev.target.closest("[data-watch-merge]");
        if (!btn) return;
        const action = btn.getAttribute("data-watch-merge");
        if (action === "close") {
          closeWatchMergeSheet();
          return;
        }
        if (action === "ok") {
          commitWatchMerge();
        }
      });
    }
    const curId = isWatchAllGroups() ? "" : book.watchGroupId;
    sheet.innerHTML = '<div class="watch-move-card" role="dialog" aria-modal="true" aria-label="合併群組">' +
      '<p class="watch-move-title">合併成新群組</p>' +
      '<p class="watch-move-pos">勾選來源群組（同代號只留一檔）</p>' +
      '<label class="watch-merge-name">新名稱' +
      '<input id="watch-merge-name" type="text" maxlength="16" value="合併群組" autocomplete="off">' +
      "</label>" +
      '<div class="watch-merge-list">' +
      groups.map(function (g) {
        const checked = !curId || g.id === curId ? " checked" : "";
        return '<label class="watch-merge-item"><input type="checkbox" data-merge-id="' +
          esc(g.id) + '"' + checked + "> " + esc(g.name) +
          "（" + (g.items || []).length + "）</label>";
      }).join("") +
      "</div>" +
      '<button type="button" class="primary" data-watch-merge="ok">建立合併群組</button>' +
      '<button type="button" class="secondary" data-watch-merge="close">取消</button>' +
      "</div>";
    sheet.hidden = false;
  }

  function commitWatchMerge() {
    const sheet = $("watch-merge-sheet");
    if (!sheet) return;
    const nameEl = sheet.querySelector("#watch-merge-name");
    const label = String(nameEl && nameEl.value || "").trim().slice(0, 16) || "合併群組";
    const ids = [];
    sheet.querySelectorAll("[data-merge-id]").forEach(function (el) {
      if (el.checked) ids.push(el.getAttribute("data-merge-id"));
    });
    if (ids.length < 2) {
      flashStatus("請至少勾選兩個群組");
      return;
    }
    flushWatchToGroup();
    const src = (book.watchGroups || []).filter(function (g) {
      return g && ids.indexOf(g.id) >= 0;
    });
    const items = mergeAllWatchItems(src).map(function (row) {
      return Object.assign({}, row);
    });
    const id = newWatchGroupId();
    book.watchGroups.push({ id: id, name: label, items: items });
    book.watchGroupId = id;
    loadWatchFromGroup();
    scheduleSave();
    closeWatchMergeSheet();
    paintWatchGroups();
    renderWatch(true);
    flashStatus("已建立「" + label + "」" + items.length + " 檔");
  }

  function addWatchGroup() {
    flushWatchToGroup();
    const name = window.prompt("新群組名稱", "群組" + ((book.watchGroups || []).length + 1));
    if (name == null) return;
    const label = String(name).trim().slice(0, 16) || ("群組" + ((book.watchGroups || []).length + 1));
    const id = newWatchGroupId();
    book.watchGroups.push({ id: id, name: label, items: [] });
    book.watchGroupId = id;
    loadWatchFromGroup();
    scheduleSave();
    paintWatchGroups();
    renderWatch(true);
  }

  function renameWatchGroup() {
    const g = activeWatchGroup();
    if (!g) return;
    if (isBrokerHoldingsGroup(g)) {
      flashStatus(
        isKgiHoldingsGroup(g)
          ? "「凱基庫存」名稱固定，只能由 Live Bridge 同步更新"
          : "「富邦庫存」名稱固定，只能由 Live Bridge 同步更新"
      );
      return;
    }
    const name = window.prompt("群組名稱", g.name || "");
    if (name == null) return;
    g.name = String(name).trim().slice(0, 16) || g.name;
    scheduleSave();
    paintWatchGroups();
  }

  function deleteWatchGroup() {
    flushWatchToGroup();
    if (!(book.watchGroups || []).length || book.watchGroups.length <= 1) return;
    const g = activeWatchGroup();
    if (!g) return;
    if (isBrokerHoldingsGroup(g)) {
      flashStatus(
        isKgiHoldingsGroup(g)
          ? "「凱基庫存」不能刪除，只能從 Live Bridge／雲端同步"
          : "「富邦庫存」不能刪除，只能從 Live Bridge／雲端同步"
      );
      return;
    }
    if (!window.confirm("刪除群組「" + g.name + "」？群組內標的一併移除。")) return;
    book.watchGroups = book.watchGroups.filter(function (row) { return row.id !== g.id; });
    book.watchGroupId = book.watchGroups[0].id;
    loadWatchFromGroup();
    scheduleSave();
    paintWatchGroups();
    renderWatch(true);
  }

  function toggleWatchMode() {
    book.watchMode = "full";
    scheduleSave();
    renderWatch(true);
  }

  function toggleWatchPrivacy() {
    book.watchPrivacy = !isWatchPrivacy();
    scheduleSave();
    syncWatchPrivacyUi();
  }

  let privacyPress = null;
  let privacySkipClick = false;

  function closePrivacySettings() {
    const sheet = $("privacy-settings-sheet");
    if (sheet) sheet.hidden = true;
  }

  function paintPrivacySettings() {
    const sheet = $("privacy-settings-sheet");
    if (!sheet) return;
    const mode = privacyModeOf();
    const n = privacyGrayOf();
    const bright = privacySameBrightOf();
    const depthOn = mode === "depth";
    sheet.innerHTML = '<div class="watch-move-card" role="dialog" aria-modal="true" aria-label="防窺設定">' +
      '<p class="watch-move-title">防窺設定</p>' +
      '<p class="watch-move-pos">選擇顯示模式</p>' +
      '<div class="privacy-mode-row">' +
      '<button type="button" class="chip" data-privacy-mode="depth" aria-pressed="' +
      (depthOn ? "true" : "false") + '">深淺</button>' +
      '<button type="button" class="chip" data-privacy-mode="same" aria-pressed="' +
      (!depthOn ? "true" : "false") + '">同色</button>' +
      "</div>" +
      (depthOn
        ? ('<p class="watch-move-pos">灰階深淺（左右拖曳）</p>' +
          '<div class="privacy-gray-row">' +
          '<span class="privacy-gray-edge">淺</span>' +
          '<input id="privacy-gray-bar" class="privacy-gray-bar" type="range" min="0" max="100" step="1" value="' +
          n + '" aria-label="灰階深淺">' +
          '<span class="privacy-gray-edge">深</span>' +
          "</div>" +
          '<p class="privacy-gray-val"><span data-privacy-gray-val>' + n + "%</span></p>")
        : ('<p class="watch-move-pos">同色文字亮暗（左右拖曳）</p>' +
          '<div class="privacy-gray-row">' +
          '<span class="privacy-gray-edge">暗</span>' +
          '<input id="privacy-same-bar" class="privacy-gray-bar" type="range" min="0" max="100" step="1" value="' +
          bright + '" aria-label="同色文字亮暗">' +
          '<span class="privacy-gray-edge">亮</span>' +
          "</div>" +
          '<p class="privacy-gray-val"><span data-privacy-same-val>' + bright + "%</span></p>" +
          '<p class="privacy-same-note">文字與圖案皆同色灰階，調暗較防窺、調亮較好辨</p>')) +
      '<button type="button" class="primary watch-move-done" data-privacy-close="1">完成</button>' +
      "</div>";
  }

  function openPrivacySettings() {
    privacySkipClick = true;
    if (!isWatchPrivacy()) {
      book.watchPrivacy = true;
      scheduleSave();
      syncWatchPrivacyUi();
    }
    let sheet = $("privacy-settings-sheet");
    if (!sheet) {
      sheet = document.createElement("div");
      sheet.id = "privacy-settings-sheet";
      sheet.className = "watch-move-sheet privacy-settings-sheet";
      sheet.hidden = true;
      document.body.appendChild(sheet);
      sheet.addEventListener("click", function (ev) {
        if (ev.target === sheet || ev.target.closest("[data-privacy-close]")) {
          closePrivacySettings();
          return;
        }
        const modeBtn = ev.target.closest("[data-privacy-mode]");
        if (modeBtn) {
          const next = modeBtn.getAttribute("data-privacy-mode") === "same" ? "same" : "depth";
          if (privacyModeOf() !== next) {
            book.watchPrivacyMode = next;
            scheduleSave();
            syncWatchPrivacyUi();
            paintPrivacySettings();
          }
        }
      });
      sheet.addEventListener("input", function (ev) {
        const grayBar = ev.target.closest("#privacy-gray-bar");
        if (grayBar) {
          const n = Math.max(0, Math.min(100, Math.round(Number(grayBar.value) || 0)));
          book.watchPrivacyGray = n;
          applyPrivacyGray();
          const label = sheet.querySelector("[data-privacy-gray-val]");
          if (label) label.textContent = n + "%";
          scheduleSave();
          return;
        }
        const sameBar = ev.target.closest("#privacy-same-bar");
        if (sameBar) {
          const n = Math.max(0, Math.min(100, Math.round(Number(sameBar.value) || 0)));
          book.watchPrivacySameBright = n;
          applyPrivacySameBright();
          const label = sheet.querySelector("[data-privacy-same-val]");
          if (label) label.textContent = n + "%";
          scheduleSave();
        }
      });
    }
    paintPrivacySettings();
    sheet.hidden = false;
    try { if (navigator.vibrate) navigator.vibrate(12); } catch (err) { /* ignore */ }
  }

  function bindPrivacyLongPress() {
    const btn = $("watch-privacy-toggle");
    if (!btn || btn.dataset.longBound) return;
    btn.dataset.longBound = "1";

    function clearPress() {
      if (!privacyPress) return;
      clearTimeout(privacyPress.timer);
      privacyPress = null;
    }

    btn.addEventListener("pointerdown", function (ev) {
      if (ev.button != null && ev.button !== 0) return;
      privacySkipClick = false;
      const pointerId = ev.pointerId;
      privacyPress = {
        pointerId: pointerId,
        x: ev.clientX,
        y: ev.clientY,
        timer: setTimeout(function () {
          if (!privacyPress || privacyPress.pointerId !== pointerId) return;
          privacyPress = null;
          openPrivacySettings();
        }, 450)
      };
    });
    btn.addEventListener("pointermove", function (ev) {
      if (!privacyPress) return;
      if (Math.abs(ev.clientX - privacyPress.x) > 12 ||
          Math.abs(ev.clientY - privacyPress.y) > 12) {
        clearPress();
      }
    });
    btn.addEventListener("pointerup", clearPress);
    btn.addEventListener("pointercancel", clearPress);
  }

  const WAKE_KEY = "sj-wake-lock";
  let wakeLockSentinel = null;
  let wakeWanted = false;

  function wakeSupported() {
    return !!(navigator.wakeLock && typeof navigator.wakeLock.request === "function");
  }

  function syncWakeBtn() {
    const btn = $("watch-wake-toggle");
    if (!btn) return;
    const on = !!wakeWanted;
    btn.hidden = false;
    btn.setAttribute("aria-pressed", on ? "true" : "false");
    btn.disabled = !wakeSupported() && !on;
    btn.title = !wakeSupported()
      ? "此瀏覽器不支援螢幕常亮（可改用 Chrome／Safari，或到系統設定關閉自動鎖定）"
      : (on ? "關閉螢幕常亮" : "保持螢幕常亮，避免看盤時鎖屏");
    btn.textContent = "常亮";
    syncWatchViewMenuBtn();
  }

  async function releaseWakeLock() {
    const cur = wakeLockSentinel;
    wakeLockSentinel = null;
    if (!cur) return;
    try { await cur.release(); } catch (err) { /* ignore */ }
  }

  async function requestWakeLock() {
    if (!wakeWanted || !wakeSupported() || document.hidden) {
      await releaseWakeLock();
      syncWakeBtn();
      return;
    }
    try {
      const lock = await navigator.wakeLock.request("screen");
      wakeLockSentinel = lock;
      lock.addEventListener("release", function () {
        if (wakeLockSentinel === lock) wakeLockSentinel = null;
        syncWakeBtn();
      });
    } catch (err) {
      wakeLockSentinel = null;
      flashStatus("無法常亮：" + ((err && err.message) || "請允許螢幕常亮或改系統設定"));
    }
    syncWakeBtn();
  }

  function setWakeWanted(on) {
    wakeWanted = !!on;
    try {
      if (wakeWanted) localStorage.setItem(WAKE_KEY, "1");
      else localStorage.removeItem(WAKE_KEY);
    } catch (err) { /* ignore */ }
    if (wakeWanted) requestWakeLock();
    else releaseWakeLock().then(syncWakeBtn);
    syncWakeBtn();
  }

  function toggleWakeLock() {
    if (!wakeSupported() && !wakeWanted) {
      flashStatus("此瀏覽器不支援網頁常亮。iPhone 可到「設定→螢幕亮度與顯示→自動鎖定→永不」暫關鎖屏。");
      syncWakeBtn();
      return;
    }
    setWakeWanted(!wakeWanted);
  }

  function initWakeLock() {
    try { wakeWanted = localStorage.getItem(WAKE_KEY) === "1"; } catch (err) { wakeWanted = false; }
    syncWakeBtn();
    if (wakeWanted) requestWakeLock();
    document.addEventListener("visibilitychange", function () {
      if (!wakeWanted) return;
      if (document.hidden) releaseWakeLock();
      else requestWakeLock();
    });
  }

  async function loadBook() {
    try {
      if (D.account()) {
        const raw = await D.readBook();
        book = normalizeBook(raw);
        const n = (book.watch || []).length;
        const score = D.bookScore ? D.bookScore(raw) : n;
        if (score > 0) {
          flashStatus("已載入自選 " + Math.max(n, score) + " 檔（含群組／持股）");
        } else {
          flashStatus("雲端自選是空的；若剛不見，請再重新整理一次以嘗試舊版還原");
        }
      } else {
        book = normalizeBook(JSON.parse(sessionStorage.getItem("sj-book") || "null"));
      }
    } catch (err) {
      book = emptyBook();
      flashStatus("讀取雲端失敗：" + (err.message || err));
    }
    if (isJasonAccount()) ensureFubonHoldingsGroup();
    if (canUseKgiHoldings()) ensureKgiHoldingsGroup();
    syncMoney();
    renderWatch();
    paintToolMenu();
    syncHoldingsFromLiveBridge().catch(function () { /* ignore */ });
    syncKgiHoldingsFromCloud().catch(function () { /* ignore */ });
  }

  let liveHoldingsTimer = 0;
  async function syncHoldingsFromLiveBridge() {
    if (!D.account() || !isJasonAccount()) return;
    let data = null;
    let via = "";
    const LB = window.SJLiveBridge;
    const bridgeWanted = !!(LB && LB.canReach && LB.canReach() && LB.isJason && LB.isJason());
    let bridgeOnline = false;
    if (bridgeWanted) {
      try {
        const st = await probeLiveBridgeOnline(false);
        bridgeOnline = !!st.online;
        if (!bridgeOnline) {
          warnIfTailscaleDown("holdings", { force: false }).catch(function () { /* ignore */ });
        }
      } catch (err) { bridgeOnline = false; }
    }
    if (bridgeWanted && bridgeOnline && typeof LB.readFubonHoldings === "function") {
      try {
        data = await LB.readFubonHoldings();
        if (data && Array.isArray(data.holdings) && data.holdings.length) via = "LiveBridge";
        else data = null;
      } catch (err) { data = null; }
    }
    // Tailscale 失敗時改讀雲端 fubon-holdings.json（EXE 上傳）
    if (!data && D && typeof D.readFubonHoldings === "function") {
      try {
        data = await D.readFubonHoldings();
        if (data && Array.isArray(data.holdings) && data.holdings.length) via = "Drive";
        else data = null;
      } catch (err) { data = null; }
    }
    if (!data || !Array.isArray(data.holdings) || !data.holdings.length) return;
    const parsed = M.parseFubonHoldingsJson(data).map(function (row) {
      return Object.assign({}, row, { note: row.cost > 0 ? "富邦庫存" : "" });
    });
    if (!parsed.length) return;
    const rows = await resolveParsed(parsed);
    // 不要把舊的 book.watch 沖回「富邦庫存」群組
    const active = activeWatchGroup();
    if (active && !isFubonHoldingsGroup(active)) flushWatchToGroup();
    const g = ensureFubonHoldingsGroup();
    if (!g) return;
    const items = [];
    rows.forEach(function (row) {
      if (!row.secid) return;
      const costNum = Number(row.cost);
      const fubonPnl = row.pnl != null && isFinite(Number(row.pnl)) ? Number(row.pnl) : null;
      const item = {
        secid: row.secid,
        code: row.code,
        name: twName(row.name || row.code || ""),
        market: "台股",
        shares: row.shares == null ? "" : String(row.shares).trim(),
        cost: costNum > 0 ? String(costNum) : "",
        fubonPnl: fubonPnl,
        pnl: fubonPnl
      };
      items.push(item);
      syncHolding(item);
    });
    g.items = items;
    g.name = FUBON_GROUP_NAME;
    g.locked = "fubon";
    if (isFubonHoldingsGroup(activeWatchGroup())) {
      loadWatchFromGroup();
      renderWatch(true);
    } else {
      paintWatchGroups();
    }
    scheduleSave();
    if (items.length) {
      const sample = items.filter(function (it) {
        return it.code === "00403A" || it.code === "3702";
      }).map(function (it) {
        return it.code + " @" + it.cost;
      }).join(" · ");
      flashStatus("已同步「富邦庫存」" + items.length + " 檔（" + via + "）" +
        (sample ? " · " + sample : ""));
    }
  }

  async function syncKgiHoldingsFromCloud() {
    if (!D.account() || !canUseKgiHoldings()) return;
    let data = null;
    let via = "";
    const LB = window.SJLiveBridge;
    const bridgeWanted = !!(LB && LB.canReach && LB.canReach() &&
      ((LB.isBacky && LB.isBacky()) || (LB.isJason && LB.isJason())));
    let bridgeOnline = false;
    if (bridgeWanted) {
      try {
        const st = await probeLiveBridgeOnline(false);
        bridgeOnline = !!st.online;
      } catch (err) { bridgeOnline = false; }
    }
    if (bridgeWanted && bridgeOnline && typeof LB.readKgiHoldings === "function") {
      try {
        data = await LB.readKgiHoldings();
        if (data && Array.isArray(data.holdings) && data.holdings.length) via = "LiveBridge";
        else data = null;
      } catch (err) { data = null; }
    }
    if (!data && D && typeof D.readKgiHoldings === "function") {
      try {
        data = await D.readKgiHoldings();
        if (data && Array.isArray(data.holdings) && data.holdings.length) via = "Drive";
        else data = null;
      } catch (err) { data = null; }
    }
    if (!data || !Array.isArray(data.holdings) || !data.holdings.length) return;
    const parsed = M.parseFubonHoldingsJson(data).map(function (row) {
      return Object.assign({}, row, { note: row.cost > 0 ? "凱基庫存" : "" });
    });
    if (!parsed.length) return;
    const rows = await resolveParsed(parsed);
    const active = activeWatchGroup();
    if (active && !isKgiHoldingsGroup(active)) flushWatchToGroup();
    const g = ensureKgiHoldingsGroup();
    if (!g) return;
    const items = [];
    rows.forEach(function (row) {
      if (!row.secid) return;
      const costNum = Number(row.cost);
      const item = {
        secid: row.secid,
        code: row.code,
        name: twName(row.name || row.code || ""),
        market: "台股",
        shares: row.shares == null ? "" : String(row.shares).trim(),
        cost: costNum > 0 ? String(costNum) : "",
        fubonPnl: null,
        pnl: null
      };
      items.push(item);
      syncHolding(item);
    });
    g.items = items;
    g.name = KGI_GROUP_NAME;
    g.locked = "kgi";
    if (isKgiHoldingsGroup(activeWatchGroup())) {
      loadWatchFromGroup();
      renderWatch(true);
    } else {
      paintWatchGroups();
    }
    scheduleSave();
    if (items.length) {
      flashStatus("已同步「凱基庫存」" + items.length + " 檔（" + via + "）");
    }
  }

  function ensureLiveHoldingsTimer() {
    if (liveHoldingsTimer) return;
    liveHoldingsTimer = setInterval(function () {
      syncHoldingsFromLiveBridge().catch(function () { /* ignore */ });
      syncKgiHoldingsFromCloud().catch(function () { /* ignore */ });
    }, 30000);
    // 進站立刻再抓一次，覆寫雲端舊買價
    setTimeout(function () {
      syncHoldingsFromLiveBridge().catch(function () { /* ignore */ });
      syncKgiHoldingsFromCloud().catch(function () { /* ignore */ });
    }, 1500);
  }

  function warnEmbeddedLogin() {
    if (!D.isEmbeddedBrowser || !D.isEmbeddedBrowser()) return false;
    const url = (D.liveUrl && D.liveUrl()) || "https://schmidtaiwan.github.io/Stock_Jason/";
    const msg = "Cursor 右側瀏覽器無法顯示 Google 登入（會變白頁）。請用 Chrome／Edge 開啟 " + url + " 再登入；這裡仍可按「先看走勢」看圖。";
    if ($("gate-msg")) $("gate-msg").textContent = msg;
    if ($("app") && !$("app").hidden) flashStatus(msg);
    return true;
  }

  async function afterLoginSuccess(account) {
    if (!account || !D.isAllowed(account.email)) {
      const want = D.allowedEmails().join(" 或 ");
      const email = account && account.email ? account.email : "";
      $("gate-msg").textContent = email
        ? ("現在登入的是 " + email + "。請改用 " + want + "。")
        : ("請用 " + want + " 登入。");
      D.logout();
      paintChrome();
      return false;
    }
    // 先顯示主畫面，避免雲端／行情等待時看起來像登入後白屏卡住
    stopGuestCountdown();
    clearGuestDeadline();
    $("gate-msg").textContent = "";
    $("gate").hidden = true;
    $("app").hidden = false;
    paintChrome(true);
    flashStatus("正在同步自選…");
    paintTwii(true).catch(function () { /* 失敗時 paintTwii 已寫狀態 */ });
    try {
      await loadBook();
    } catch (bookErr) {
      book = emptyBook();
      flashStatus("讀取雲端失敗：" + ((bookErr && bookErr.message) || bookErr));
    }
    ensureLiveHoldingsTimer();
    paintChrome(true);
    if (state.view === "chart") loadChart();
    else if (state.view === "pulse") loadPulse();
    else if (state.view === "watch") renderWatch(true);
    // 登入後立刻打 Bridge，讓 LB 燈號從「訪客」升級成信箱／暱稱
    try {
      const B = window.SJLiveBridge;
      if (B && B.canReach && B.canReach() && B.health) {
        B.health().catch(function () { /* ignore */ });
      }
    } catch (e) { /* ignore */ }
    // 登入後：已選富邦或 Jason 會用 LiveBridge → 立刻探活 Tailscale
    if (getTwiiSourcePref() === "fubon") {
      warnIfTailscaleDown("fubon", { force: true }).catch(function () { /* ignore */ });
    } else if (isJasonAccount()) {
      warnIfTailscaleDown("livebridge", { force: true }).catch(function () { /* ignore */ });
    }
    return true;
  }

  async function doLogin() {
    if (warnEmbeddedLogin()) return;
    if (D.isInAppBrowser && D.isInAppBrowser()) {
      const url = (D.liveUrl && D.liveUrl()) || "https://schmidtaiwan.github.io/Stock_Jason/";
      const msg = "請用 Safari／Chrome 開啟再登入（LINE／FB 內建瀏覽器會失敗）：" + url;
      if ($("gate-msg")) $("gate-msg").textContent = msg;
      const ext = $("gate-open-browser");
      if (ext) ext.hidden = false;
      flashStatus(msg);
      return;
    }
    $("gate-msg").textContent = "正在開啟 Google 登入…";
    $("gate-login").disabled = true;
    const headerLogin = $("login");
    if (headerLogin) headerLogin.disabled = true;
    try {
      // 手機：login() 內會 location.assign，通常不會回到這裡
      const account = await D.login({ prompt: "select_account", hint: "" });
      if (!account) return;
      await afterLoginSuccess(account);
    } catch (err) {
      $("gate-msg").textContent = D.friendly(err);
      if ($("app") && !$("app").hidden) flashStatus(D.friendly(err));
      if (/重新導向 URI/i.test(String((err && err.message) || ""))) {
        const ext = $("gate-open-browser");
        if (ext) ext.hidden = false;
      }
    } finally {
      $("gate-login").disabled = false;
      if (headerLogin) headerLogin.disabled = false;
    }
  }

  function buildToggles() {
    $("ranges").innerHTML = Object.keys(M.RANGES).map(function (id) {
      const spec = M.RANGES[id];
      const on = !state.custom && state.range === id;
      return '<button type="button" class="chip" data-range="' + id + '" aria-pressed="' + on + '">' + spec.label + "</button>";
    }).join("");
    const flow = state.flowOn || {};
    const marketHtml = M.MARKETS.map(function (m) {
      return '<button type="button" class="chip" data-market="' + m.id + '" aria-pressed="' + !!state.on[m.id] + '">' + m.name + "</button>";
    }).join("");
    const flowHtml = (M.FLOW_SERIES || []).map(function (f) {
      const tip = f.id === "short"
        ? "外資台指期空單未平倉歷史曲線（5 日以上線圖）"
        : f.id === "buy"
          ? "外資現貨買超歷史曲線（5 日以上線圖）"
          : "外資現貨賣超歷史曲線（5 日以上線圖）";
      return '<button type="button" class="chip chip-flow" data-flow="' + f.id + '" aria-pressed="' +
        !!flow[f.id] + '" title="' + tip + '">' + f.name + "</button>";
    }).join("");
    $("markets").innerHTML = marketHtml + flowHtml;
    const styles = $("chart-styles");
    if (styles) {
      styles.querySelectorAll("[data-chart-style]").forEach(function (btn) {
        btn.setAttribute("aria-pressed", btn.dataset.chartStyle === state.chartStyle ? "true" : "false");
      });
    }
    syncChartKPickUi();
    syncDateInputs();
  }

  function buildStockToggles() {
    const box = $("stock-ranges");
    if (!box) return;
    box.innerHTML = Object.keys(M.RANGES).map(function (id) {
      const spec = M.RANGES[id];
      const on = !state.stockCustom && state.stockRange === id;
      return '<button type="button" class="chip" data-stock-range="' + id + '" aria-pressed="' + on + '">' + spec.label + "</button>";
    }).join("");
    const styles = $("stock-styles");
    if (styles) {
      styles.querySelectorAll("[data-stock-style]").forEach(function (btn) {
        btn.setAttribute("aria-pressed", btn.dataset.stockStyle === state.stockStyle ? "true" : "false");
      });
    }
    syncStockKPickUi();
    syncStockDateInputs();
  }

  function isChartKPickOn() {
    return state.chartStyle === "candle" && !!state.chartKPick;
  }

  function isStockKPickOn() {
    return state.stockStyle === "candle" && !!state.stockKPick;
  }

  function syncChartKPickUi() {
    const pack = $("chart-k-pack");
    const cb = $("chart-k-pick");
    const canvas = $("chart");
    const candle = state.chartStyle === "candle";
    if (pack) pack.classList.toggle("is-active", candle);
    if (cb) {
      cb.disabled = !candle;
      cb.checked = candle && !!state.chartKPick;
    }
    if (canvas) {
      const on = isChartKPickOn();
      canvas.classList.toggle("chart-pick-on", on);
      canvas.style.touchAction = on ? "none" : "pan-y";
      canvas.style.cursor = on ? "crosshair" : "default";
    }
    if (!candle) {
      state.kDrag = null;
      if ($("hover")) $("hover").hidden = true;
    }
  }

  function syncStockKPickUi() {
    const pack = $("stock-k-pack");
    const cb = $("stock-k-pick");
    const canvas = $("stock-k-chart");
    const candle = state.stockStyle === "candle";
    if (pack) pack.classList.toggle("is-active", candle);
    if (cb) {
      cb.disabled = !candle;
      cb.checked = candle && !!state.stockKPick;
    }
    if (canvas) {
      const on = isStockKPickOn();
      canvas.classList.toggle("chart-pick-on", on);
      canvas.style.touchAction = on ? "none" : "pan-y";
      canvas.style.cursor = on ? "crosshair" : "default";
      canvas.style.pointerEvents = candle ? "auto" : "none";
    }
    if (!candle) {
      state.stockKDrag = null;
      if ($("stock-hover")) $("stock-hover").hidden = true;
    }
  }

  function setChartStyle(style) {
    state.chartStyle = style === "candle" ? "candle" : "line";
    if (state.chartStyle !== "candle") state.chartKPick = false;
    buildToggles();
    syncChartKPickUi();
  }

  function setStockStyle(style) {
    state.stockStyle = style === "candle" ? "candle" : "line";
    if (state.stockStyle !== "candle") state.stockKPick = false;
    buildStockToggles();
    syncStockKPickUi();
  }

  function dateMdText(iso) {
    const s = String(iso || "");
    if (s.length < 10) return "—";
    return s.slice(5, 7) + "/" + s.slice(8, 10);
  }

  function dateYmdText(iso) {
    const s = String(iso || "");
    if (s.length < 10) return "—";
    return s.slice(0, 4) + "/" + s.slice(5, 7) + "/" + s.slice(8, 10);
  }

  function paintDateShow(inputId, iso, focused) {
    const show = document.querySelector('[data-date-show="' + inputId + '"]');
    const input = $(inputId);
    const label = input && input.closest ? input.closest(".span-date") : null;
    if (show) show.textContent = focused ? dateYmdText(iso) : dateMdText(iso);
    if (label) {
      label.classList.toggle("is-focus", !!focused);
      if (input) label.classList.toggle("is-custom", input.classList.contains("custom"));
    }
  }

  function syncDateShowForInput(input) {
    if (!input || !input.id) return;
    const focused = document.activeElement === input;
    paintDateShow(input.id, input.value, focused);
  }

  function bindCompactDateInputs(ids) {
    (ids || []).forEach(function (id) {
      const el = $(id);
      if (!el || el.dataset.compactDateBound) return;
      el.dataset.compactDateBound = "1";
      el.addEventListener("focus", function () { syncDateShowForInput(el); });
      el.addEventListener("blur", function () { syncDateShowForInput(el); });
      el.addEventListener("input", function () { syncDateShowForInput(el); });
      el.addEventListener("change", function () { syncDateShowForInput(el); });
      syncDateShowForInput(el);
    });
  }

  function syncDateInputs() {
    const from = $("range-from");
    const to = $("range-to");
    if (!from || !to) return;
    if (document.activeElement === from || document.activeElement === to) {
      syncDateShowForInput(document.activeElement);
      return;
    }
    if (state.from) from.value = state.from;
    if (state.to) to.value = state.to;
    from.classList.toggle("custom", !!state.custom);
    to.classList.toggle("custom", !!state.custom);
    paintDateShow("range-from", from.value, false);
    paintDateShow("range-to", to.value, false);
  }

  function syncStockDateInputs() {
    const pairs = [
      [$("stock-from"), $("stock-to")],
      [$("stock-k-from"), $("stock-k-to")]
    ];
    pairs.forEach(function (pair) {
      const from = pair[0];
      const to = pair[1];
      if (!from || !to) return;
      if (document.activeElement === from || document.activeElement === to) {
        syncDateShowForInput(document.activeElement);
        return;
      }
      if (state.stockDateFrom) from.value = state.stockDateFrom;
      if (state.stockDateTo) to.value = state.stockDateTo;
      from.classList.toggle("custom", !!state.stockCustom);
      to.classList.toggle("custom", !!state.stockCustom);
      paintDateShow(from.id, from.value, false);
      paintDateShow(to.id, to.value, false);
    });
  }

  function isoToday() {
    const d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" +
      String(d.getDate()).padStart(2, "0");
  }

  function isOneDayRange() {
    if (state.custom && state.from && state.to) return state.from === state.to;
    return !state.custom && state.range === "1d";
  }

  function isStockOneDayRange() {
    if (state.stockCustom && state.stockDateFrom && state.stockDateTo) {
      return state.stockDateFrom === state.stockDateTo;
    }
    return !state.stockCustom && state.stockRange === "1d";
  }

  function plotWindow() {
    // 預設區間不鎖日曆日：今＝最近一交易日（盤中即今日即時）；5／20／180＝最近 N 交易日
    if (state.custom && state.from && state.to) return { from: state.from, to: state.to };
    return null;
  }

  function stockPlotWindow() {
    if (state.stockCustom && state.stockDateFrom && state.stockDateTo) {
      return { from: state.stockDateFrom, to: state.stockDateTo };
    }
    return null;
  }

  function fillDatesFromPlot() {
    const plot = state.plot;
    if (!plot || !plot.axis || !plot.axis.length) return;
    let first = "";
    let last = "";
    for (let i = 0; i < plot.axis.length; i++) {
      const d = String(plot.axis[i] || "").slice(0, 10);
      if (d.length >= 10) { first = d; break; }
    }
    for (let i = plot.axis.length - 1; i >= 0; i--) {
      const d = String(plot.axis[i] || "").slice(0, 10);
      if (d.length >= 10) { last = d; break; }
    }
    if (!first || !last) return;
    state.from = first;
    state.to = last;
    syncDateInputs();
  }

  function fillStockDatesFromPlot() {
    const plot = state.stockPlot;
    if (!plot || !plot.axis || !plot.axis.length) return;
    let first = "";
    let last = "";
    for (let i = 0; i < plot.axis.length; i++) {
      const d = String(plot.axis[i] || "").slice(0, 10);
      if (d.length >= 10) { first = d; break; }
    }
    for (let i = plot.axis.length - 1; i >= 0; i--) {
      const d = String(plot.axis[i] || "").slice(0, 10);
      if (d.length >= 10) { last = d; break; }
    }
    if (!first || !last) return;
    state.stockDateFrom = first;
    state.stockDateTo = last;
    syncStockDateInputs();
  }

  function applyCustomDates() {
    const from = $("range-from").value;
    const to = $("range-to").value;
    if (!from || !to) return;
    if (from > to) {
      $("chart-status").textContent = "起始日不能晚於結束日。";
      return;
    }
    state.custom = true;
    state.from = from;
    state.to = to;
    // 只選一天：當天五分 K
    if (from === to) {
      state.range = "1d";
      state.chartStyle = "candle";
    }
    buildToggles();
    loadChart();
  }

  function paintFocus() {
    // 主畫面走勢不再共用個股 focus；個股改走 view-stock
    if ($("market-box")) $("market-box").hidden = false;
    if ($("focus-bar")) $("focus-bar").hidden = true;
  }

  function fillStockAverageHoldings() {
    const row = state.stock;
    if (!row) return;
    const groups = book.watchGroups || [];
    // 優先使用目前檢視的持股，避免同一股票在不同帳戶的庫存互相覆蓋。
    const candidates = [row].concat(book.watch || [],
      groups.filter(function (group) {
        return group.id === FUBON_GROUP_ID || group.id === KGI_GROUP_ID;
      }).flatMap(function (group) { return group.items || []; }),
      book.holdings || [],
      groups.flatMap(function (group) { return group.items || []; }));
    const holding = candidates.find(function (item) {
      const matches = row.secid && item.secid
        ? row.secid === item.secid
        : row.code && String(row.code).toUpperCase() === String(item.code || "").toUpperCase() &&
          (!row.market || !item.market || row.market === item.market);
      return matches && Number.isSafeInteger(Number(item.shares)) && Number(item.shares) > 0 &&
        Number.isFinite(Number(item.cost)) && Number(item.cost) > 0;
    });
    $("average-held").value = holding ? String(holding.shares) : "";
    $("average-cost").value = holding ? String(holding.cost) : "";
    updateStockAverage();
  }

  function updateStockAverage() {
    const inputs = ["average-held", "average-cost", "average-added", "average-price"].map(function (id) { return $(id); });
    const result = $("stock-average-result");
    if (inputs.some(function (input) { return input.value.trim() === ""; })) {
      result.textContent = "填入四個欄位，即時計算新均價與總股數。";
      return;
    }
    const values = inputs.map(function (input) { return Number(input.value); });
    const [held, cost, added, price] = values;
    const total = held + added;
    const amount = held * cost + added * price;
    if (inputs.some(function (input) { return !input.validity.valid; }) ||
        values.some(function (value) { return !Number.isFinite(value) || value < 0; }) ||
        !Number.isSafeInteger(held) || !Number.isSafeInteger(added) || added <= 0 ||
        !Number.isSafeInteger(total) || !Number.isFinite(amount)) {
      result.textContent = "請輸入有效的股數與價格；股數須為整數，加買股數須大於 0。";
      return;
    }
    result.textContent = "新均價 " + (amount / total).toLocaleString("zh-TW", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) +
      " 元 · 總股數 " + total.toLocaleString("zh-TW") + " 股";
  }

  $("stock-average").addEventListener("input", updateStockAverage);

  function paintStockHeader() {
    const title = $("stock-title");
    const row = state.stock;
    if (!title) return;
    const average = $("stock-average");
    const stockKey = row ? String(row.secid || row.code) : "";
    if (average.dataset.stockKey !== stockKey) {
      average.dataset.stockKey = stockKey;
      average.hidden = true;
      $("stock-average-toggle").setAttribute("aria-expanded", "false");
      average.querySelectorAll("input").forEach(function (input) { input.value = ""; });
      fillStockAverageHoldings();
    }
    title.textContent = row
      ? (row.name + " " + row.code + " · " + (row.market || "台股"))
      : "個股";
  }

  function taipeiClockParts(now) {
    const d = now || new Date();
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Taipei",
      weekday: "short",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false
    }).formatToParts(d);
    const map = {};
    parts.forEach(function (p) { if (p.type !== "literal") map[p.type] = p.value; });
    const hh = Number(map.hour);
    const mm = Number(map.minute);
    return {
      weekday: map.weekday,
      day: map.year + "-" + map.month + "-" + map.day,
      hour: hh,
      minute: mm,
      mins: hh * 60 + mm
    };
  }

  function isTwMarketOpen(now) {
    const c = taipeiClockParts(now);
    if (c.weekday === "Sat" || c.weekday === "Sun") return false;
    return c.mins >= 9 * 60 && c.mins <= 13 * 60 + 30;
  }

  /** 開盤：網頁只抓即時股價／盤中足跡，其餘包延後到盤後 */
  function preferLiveQuotesAndTape(now) {
    return isTwMarketOpen(now);
  }

  /** 足跡判斷時段：平日 08:30–13:30（含開盤前準備） */
  function isTapeJudgeWindow(now) {
    const c = taipeiClockParts(now);
    if (c.weekday === "Sat" || c.weekday === "Sun") return false;
    return c.mins >= 8 * 60 + 30 && c.mins <= 13 * 60 + 30;
  }

  /** 15 分鐘槽位鍵，例如 2026-11-15|570（09:30） */
  function tapeJudgeSlotKey(now) {
    const c = taipeiClockParts(now);
    if (c.weekday === "Sat" || c.weekday === "Sun") return "";
    if (c.mins < 8 * 60 + 30 || c.mins > 13 * 60 + 30) return "";
    const slotMins = Math.floor(c.mins / 15) * 15;
    return c.day + "|" + slotMins;
  }

  function tapeJudgeFresh(at, nowMs) {
    if (!(at > 0)) return false;
    return (nowMs || Date.now()) - at < TAPE_JUDGE_INTERVAL_MS;
  }

  function stopTapeJudgeClock() {
    if (watchTapeJudgeTimer) clearInterval(watchTapeJudgeTimer);
    watchTapeJudgeTimer = 0;
  }

  let watchTapeHintBusy = false;
  let watchTapeHintPending = false;

  function watchTapeHintsMissing() {
    const list = allWatchUniverseItems();
    if (!list.length) return false;
    return list.some(function (item) {
      const code = String(item && item.code || "").toUpperCase();
      if (!code) return false;
      const hit = watchTapeCache[code];
      return !hit || !hit.hint;
    });
  }

  function clearWatchTapeBusyFlags() {
    Object.keys(watchTapeCache).forEach(function (code) {
      const hit = watchTapeCache[code];
      if (hit && hit.busy) {
        hit.busy = false;
        if (!hit.hint) hit.at = 0;
      }
    });
  }

  function runTapeJudgeIfDue(force) {
    const slot = tapeJudgeSlotKey();
    const inWin = isTapeJudgeWindow();
    if (!force) {
      if (inWin) {
        if (slot && slot === lastTapeJudgeSlot) return;
      } else if (!watchTapeHintsMissing()) {
        // 休市／週末：已有判讀就不狂刷；缺足跡仍補抓 last-session
        return;
      }
    }
    if (slot) lastTapeJudgeSlot = slot;

    const box = $("watch-list");
    if (box && !isWatchMini() && book.watch && book.watch.length) {
      // 單飛：避免重入把 busy 卡成「…」且中斷半途佇列
      if (watchTapeHintBusy) {
        watchTapeHintPending = true;
      } else {
        watchTapeHintBusy = true;
        watchTapeHintGen += 1;
        const gen = watchTapeHintGen;
        refreshWatchTapeHints(box, gen).catch(function () { /* ignore */ }).then(function () {
          watchTapeHintBusy = false;
          if (gen !== watchTapeHintGen) clearWatchTapeBusyFlags();
          if (watchTapeHintPending) {
            watchTapeHintPending = false;
            if (watchTapeHintsMissing()) runTapeJudgeIfDue(true);
          }
        });
      }
    }
    // 個股頁：強制下一輪用新槽位重算判讀
    if (state.view === "stock" && state.stock) {
      stockActorsJudgeCache = null;
      loadStockLive(state.stock, true);
    }
  }

  function startTapeJudgeClock() {
    stopTapeJudgeClock();
    // 每 20 秒檢查：盤中跨 15 分槽；休市則補缺足跡
    watchTapeJudgeTimer = setInterval(function () {
      if (document.hidden) return;
      runTapeJudgeIfDue(false);
    }, 20_000);
    // 進頁先跑一次（有快取則 refreshWatchTapeHints 內 TTL 會擋）
    runTapeJudgeIfDue(true);
  }

  function liveSecids() {
    const ids = [];
    if (state.stock && state.stock.secid) ids.push(state.stock.secid);
    M.MARKETS.forEach(function (m) {
      if (state.on[m.id]) ids.push(m.secid);
    });
    (book.watch || []).forEach(function (item) {
      if (item.secid) ids.push(item.secid);
    });
    return ids;
  }

  function hasWatchAlerts() {
    return (book.watch || []).some(function (item) { return item.notify; });
  }

  async function liveTick() {
    const open = isTwMarketOpen();
    const misForce = M.isMisForceWindow && M.isMisForceWindow();
    // 08:00～14:00 仍強制刷 MIS 加權／自選；盤中才刷走勢圖等
    if (liveBusy || (!open && !misForce)) return;
    const alertOn = hasWatchAlerts();
    if (document.hidden && !alertOn) return;
    liveBusy = true;
    try {
      if (M.bustLiveCaches) M.bustLiveCaches(liveSecids());
      if (!document.hidden) paintTwii();
      if (!document.hidden && state.view === "watch") paintWatchQuotes();
      // 燈號改由 20s heartbeat 更新，避免每次自選都卡 probe
      if (!open) return;
      // 開盤：略過走勢圖歷史刷新，專心股價／足跡
      if (!document.hidden && state.view === "chart" && !preferLiveQuotesAndTape()) await loadChart();
      else if (!document.hidden && state.view === "stock" && state.stock) await loadStockLive(state.stock, true);
      else if (alertOn) await pollWatchAlerts();
    } catch (err) {
      /* 下一輪再試 */
    } finally {
      liveBusy = false;
    }
  }

  function stopStockLiveClock() {
    if (stockLiveTimer) clearInterval(stockLiveTimer);
    stockLiveTimer = 0;
  }

  function startStockLiveClock() {
    stopStockLiveClock();
    stockLiveTimer = setInterval(function () {
      if (document.hidden || state.view !== "stock" || !state.stock) return;
      loadStockLive(state.stock, true);
    }, 10000);
  }

  function stopStockSessionClock() {
    if (stockSessionTimer) clearInterval(stockSessionTimer);
    stockSessionTimer = 0;
  }

  function startStockSessionClock() {
    stopStockSessionClock();
    stockSessionTimer = setInterval(function () {
      if (document.hidden || state.view !== "stock" || !state.stock) return;
      loadStockSession(state.stock, true);
    }, 60000);
  }

  function watchCostFor(row) {
    if (!row || !book || !book.watch) return { cost: null, shares: null };
    const hit = book.watch.find(function (w) {
      return w && (
        (row.secid && w.secid === row.secid) ||
        (row.code && String(w.code || "").toUpperCase() === String(row.code).toUpperCase())
      );
    });
    if (!hit) return { cost: null, shares: null };
    const cost = hit.cost != null && hit.cost !== "" ? Number(hit.cost) : null;
    const shares = hit.shares != null && hit.shares !== "" ? Number(hit.shares) : null;
    return {
      cost: cost != null && isFinite(cost) && cost > 0 ? cost : null,
      shares: shares != null && isFinite(shares) && shares > 0 ? shares : null
    };
  }

  function sessionToneClass(tone) {
    return tone === "up" ? "up" : tone === "down" ? "down" : "";
  }

  function sessionOpsSummaryHtml(diag) {
    if (!diag || !diag.ok) return "";
    const buy = diag.buyLevel != null ? fmt(diag.buyLevel) : null;
    const sell = diag.sellLevel != null ? fmt(diag.sellLevel) : null;
    const stop = diag.stopPoint != null
      ? fmt(diag.stopPoint)
      : (diag.defense != null ? fmt(diag.defense) : null);
    const id = diag.stateId || "";
    let parts = [];
    if (id === "weak_break") {
      if (sell) parts.push('<span class="session-op sell">反彈減(' + esc(sell) + ")</span>");
      if (stop) parts.push('<span class="session-op stop">破底停損(' + esc(stop) + ")</span>");
      parts.push('<span class="session-op mute">不低接</span>');
    } else if (id === "fake_break") {
      if (sell) parts.push('<span class="session-op sell">上緣減碼(' + esc(sell) + ")</span>");
      if (stop) parts.push('<span class="session-op stop">破底停損(' + esc(stop) + ")</span>");
      if (buy) parts.push('<span class="session-op buy">回測試買(' + esc(buy) + ")</span>");
    } else if (id === "vol_turn") {
      if (buy) parts.push('<span class="session-op buy">回檔試買(' + esc(buy) + ")</span>");
      if (sell) parts.push('<span class="session-op sell">壓力減碼(' + esc(sell) + ")</span>");
      if (stop) parts.push('<span class="session-op stop">防守停損(' + esc(stop) + ")</span>");
    } else {
      // 區間震盪／量縮打底：下緣試買、上緣減碼、破底停損
      if (buy) parts.push('<span class="session-op buy">下緣試買(' + esc(buy) + ")</span>");
      if (sell) parts.push('<span class="session-op sell">上緣減碼(' + esc(sell) + ")</span>");
      if (stop) parts.push('<span class="session-op stop">破底停損(' + esc(stop) + ")</span>");
    }
    if (!parts.length) {
      parts = [
        '<span class="session-op buy">買' + (buy ? "(" + esc(buy) + ")" : "") + "</span>",
        '<span class="session-op sell">賣' + (sell ? "(" + esc(sell) + ")" : "") + "</span>",
        '<span class="session-op stop">停損' + (stop ? "(" + esc(stop) + ")" : "") + "</span>"
      ];
    }
    return '<span class="session-ops">' + parts.join("") + "</span>";
  }

  function renderSessionDiagnoseCard(diag, opts) {
    opts = opts || {};
    const title = opts.title || "盤中狀態診斷";
    if (!diag || !diag.ok) {
      return '<article class="card stock-session-card"><h3>' + esc(title) + "</h3><p class=\"note\">" +
        esc((diag && diag.reason) || "暫無診斷") + "</p></article>";
    }
    const tone = sessionToneClass(diag.stateTone);
    const sessionTag = diag.sessionOpen ? "盤中" : "非開盤時段";
    const meta = "現價 " + (diag.price != null ? fmt(diag.price) : "—") +
      " · 今高 " + (diag.dayHigh != null ? fmt(diag.dayHigh) : "—") +
      " · 今低 " + (diag.dayLow != null ? fmt(diag.dayLow) : "—") +
      (diag.cost != null ? " · 成本 " + fmt(diag.cost) : "") +
      (diag.volRatio != null ? " · 量能比 " + diag.volRatio.toFixed(2) : "") +
      " · " + sessionTag + " " + esc(diag.asOf || "");
    const why = (diag.why || []).map(function (line) {
      return "<li>" + esc(line) + "</li>";
    }).join("");
    const steps = (diag.actionSteps || []).map(function (line) {
      return "<li>" + esc(line) + "</li>";
    }).join("");
    const buyLis = (diag.buyPoints || []).map(function (line) {
      return "<li>" + esc(line) + "</li>";
    }).join("");
    const sellLis = (diag.sellPoints || []).map(function (line) {
      return "<li>" + esc(line) + "</li>";
    }).join("");
    const levels = '<ul class="stat-list">' +
      "<li><span>買點參考</span><strong class=\"down\">" +
      (diag.buyLevel != null ? fmt(diag.buyLevel) : "—") + "</strong></li>" +
      "<li><span>賣點參考</span><strong class=\"up\">" +
      (diag.sellLevel != null ? fmt(diag.sellLevel) : "—") + "</strong></li>" +
      "<li><span>停損／防守</span><strong>" +
      (diag.stopPoint != null ? fmt(diag.stopPoint) : (diag.defense != null ? fmt(diag.defense) : "—")) +
      "</strong></li>" +
      "<li><span>日 K 支撐</span><strong class=\"down\">" +
      esc((diag.support && (diag.support.focusText || diag.support.text)) || "—") + "</strong></li>" +
      "<li><span>日 K 壓力</span><strong class=\"up\">" +
      esc((diag.breakout && diag.breakout.text) || "—") + "</strong></li></ul>";
    return '<article class="card stock-session-card">' +
      '<details class="session-fold">' +
      "<summary><span class=\"session-fold-title\">" + esc(title) + "</span>" +
      '<span class="tag ' + tone + '">' + esc(diag.stateLabel) + "</span>" +
      sessionOpsSummaryHtml(diag) + "</summary>" +
      '<div class="session-fold-body">' +
      '<p class="stock-session-meta">' + meta + "</p>" +
      "<h4>多空判斷</h4><ul class=\"session-list\">" + why + "</ul>" +
      "<h4>建議操作 · " + esc(diag.action) + "</h4><ul class=\"session-list\">" + steps + "</ul>" +
      (buyLis ? "<h4>買點</h4><ul class=\"session-list\">" + buyLis + "</ul>" : "") +
      (sellLis ? "<h4>賣點／停損</h4><ul class=\"session-list\">" + sellLis + "</ul>" : "") +
      levels +
      '<p class="fine">' + esc(diag.tip || "") + "</p>" +
      "</div></details></article>";
  }

  function renderHorizonCard(diag, opts) {
    opts = opts || {};
    const title = opts.title || "明日／5 日操作建議";
    if (!diag || !diag.ok) {
      return "<h3>" + esc(title) + '</h3><p class="fine">' +
        esc((diag && diag.reason) || "暫無建議") + "</p>";
    }
    const tone = sessionToneClass(diag.stateTone);
    const tm = diag.tomorrow || { label: "—", steps: [] };
    const d5 = diag.days5 || { label: "—", steps: [] };
    const tmLis = (tm.steps || []).map(function (line) {
      return "<li>" + esc(line) + "</li>";
    }).join("");
    const d5Lis = (d5.steps || []).map(function (line) {
      return "<li>" + esc(line) + "</li>";
    }).join("");
    const levels = '<ul class="stat-list">' +
      "<li><span>盤中防守</span><strong>" + (diag.defense != null ? fmt(diag.defense) : "—") + "</strong></li>" +
      "<li><span>日 K 支撐</span><strong class=\"down\">" +
      esc((diag.support && (diag.support.focusText || diag.support.text)) || "—") + "</strong></li>" +
      "<li><span>日 K 壓力</span><strong class=\"up\">" +
      esc((diag.breakout && diag.breakout.text) || "—") + "</strong></li>" +
      (diag.cost != null
        ? "<li><span>自選成本</span><strong>" + fmt(diag.cost) + "</strong></li>"
        : "") +
      "</ul>";
    return '<details class="session-fold horizon-fold">' +
      "<summary><span class=\"session-fold-title\">" + esc(title) + "</span>" +
      '<span class="tag ' + tone + '">' + esc(diag.stateLabel || "") + "</span>" +
      sessionOpsSummaryHtml(diag) + "</summary>" +
      '<div class="session-fold-body">' +
      '<p class="stock-session-meta">現價 ' + (diag.price != null ? fmt(diag.price) : "—") +
      (diag.asOf ? " · " + esc(diag.asOf) : "") + "</p>" +
      '<details class="session-subfold">' +
      "<summary>明日 · " + esc(tm.label || "") + "</summary>" +
      '<ul class="session-list">' + tmLis + "</ul></details>" +
      '<details class="session-subfold">' +
      "<summary>近 5 日 · " + esc(d5.label || "") + "</summary>" +
      '<ul class="session-list">' + d5Lis + "</ul></details>" +
      levels +
      '<p class="fine">' + esc(diag.tip || "規則試算，非投資建議。") + "</p>" +
      "</div></details>";
  }

  function renderStockSession(diag) {
    const box = $("stock-session");
    if (!box) return;
    if (!diag) { box.hidden = true; box.innerHTML = ""; return; }
    box.hidden = false;
    box.innerHTML = renderSessionDiagnoseCard(diag, { title: "盤中狀態診斷" });
  }

  function renderChartSession(diag) {
    const box = $("chart-session");
    if (!box) return;
    if (!diag) { box.hidden = true; box.innerHTML = ""; return; }
    box.hidden = false;
    box.innerHTML = renderSessionDiagnoseCard(diag, { title: "加權盤中診斷" });
  }

  function stopChartSessionClock() {
    if (chartSessionTimer) clearInterval(chartSessionTimer);
    chartSessionTimer = 0;
  }

  function startChartSessionClock() {
    stopChartSessionClock();
    chartSessionTimer = setInterval(function () {
      if (document.hidden || state.view !== "chart") return;
      loadChartSession(true);
    }, 60000);
  }

  async function loadChartSession(quiet) {
    const box = $("chart-session");
    if (!box || !M || !M.intradaySessionDiagnose) return;
    if (chartSessionBusy) return;
    chartSessionBusy = true;
    const gen = ++chartSessionGen;
    if (!quiet) {
      box.hidden = false;
      box.innerHTML = '<article class="card"><p class="status">讀取加權盤中診斷…</p></article>';
    }
    try {
      const diag = await M.intradaySessionDiagnose("100.TWII", "TWII", {});
      if (gen !== chartSessionGen || state.view !== "chart") return;
      if (diag && diag.ok) diag.stateLabel = diag.stateLabel || "區間震盪";
      renderChartSession(diag);
      renderChartHorizon(diag);
    } catch (err) {
      if (gen !== chartSessionGen) return;
      if (!quiet) {
        const fail = { ok: false, reason: (err && err.message) || "加權診斷失敗" };
        renderChartSession(fail);
        renderChartHorizon(fail);
      }
    } finally {
      chartSessionBusy = false;
    }
  }

  async function loadStockSession(row, quiet) {
    const box = $("stock-session");
    if (!box || !row || !M || !M.intradaySessionDiagnose) return;
    if (stockSessionBusy) return;
    stockSessionBusy = true;
    const gen = ++stockSessionGen;
    if (!quiet) {
      box.hidden = false;
      box.innerHTML = '<article class="card"><p class="status">讀取盤中 1 分 K 與支撐壓力…</p></article>';
      const hz = $("stock-k-patterns");
      if (hz) {
        hz.hidden = false;
        hz.innerHTML = '<p class="status">整理明日／5 日操作建議…</p>';
      }
    }
    try {
      const hold = watchCostFor(row);
      const diag = await M.intradaySessionDiagnose(row.secid, row.code, hold);
      if (gen !== stockSessionGen || !state.stock || state.stock.secid !== row.secid) return;
      renderStockSession(diag);
      renderStockHorizon(diag);
    } catch (err) {
      if (gen !== stockSessionGen) return;
      if (!quiet) {
        const fail = { ok: false, reason: (err && err.message) || "盤中診斷失敗" };
        renderStockSession(fail);
        renderStockHorizon(fail);
      }
    } finally {
      stockSessionBusy = false;
    }
  }

  function stopUsBoardClock() {
    if (usBoardTimer) clearInterval(usBoardTimer);
    usBoardTimer = 0;
  }

  function startUsBoardClock() {
    stopUsBoardClock();
    usBoardTimer = setInterval(function () {
      if (document.hidden || state.view !== "pulse") return;
      if (preferLiveQuotesAndTape()) return;
      loadUsBoard({ quiet: true });
    }, 30000);
  }

  function stopTwiiClock() {
    if (twiiTimer) clearInterval(twiiTimer);
    twiiTimer = 0;
  }

  function startTwiiClock() {
    stopTwiiClock();
    // 盤中／MIS 強制時段：加權每 10 秒刷一次
    twiiTimer = setInterval(function () {
      if (document.hidden) return;
      const open = isTwMarketOpen();
      const misForce = M.isMisForceWindow && M.isMisForceWindow();
      if (!open && !misForce) return;
      paintTwii(false);
    }, 10000);
  }

  function startLiveClock() {
    if (liveTimer) clearInterval(liveTimer);
    // 5 秒：開盤自選即時；並讓 LiveBridge 判定「網頁在線」而優先 HTTP、降頻 Drive
    liveTimer = setInterval(liveTick, 5000);
    syncHoldingsQuoteClock();
    startTwiiClock();
    startTapeJudgeClock();
    document.addEventListener("visibilitychange", function () {
      const open = isTwMarketOpen();
      const misForce = M.isMisForceWindow && M.isMisForceWindow();
      if (!document.hidden && (open || misForce)) {
        paintTwii(false);
        liveTick();
      } else if (document.hidden && hasWatchAlerts() && open) liveTick();
      if (!document.hidden && state.view === "pulse" && !preferLiveQuotesAndTape()) {
        loadUsBoard({ quiet: true });
      }
      if (!document.hidden && isTapeJudgeWindow()) runTapeJudgeIfDue(false);
      syncHoldingsQuoteClock();
    });
  }

  function taipeiDay() {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Taipei",
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }).format(new Date());
  }

  async function ensureNotifyPermission() {
    if (!("Notification" in window)) {
      $("watch-status").textContent = "此瀏覽器不支援通知。";
      return false;
    }
    if (Notification.permission === "granted") {
      $("watch-status").textContent = "已開啟瀏覽器通知。";
      return true;
    }
    if (Notification.permission === "denied") {
      $("watch-status").textContent = "瀏覽器通知被拒，請到設定允許本站通知。";
      return false;
    }
    try {
      const perm = await Notification.requestPermission();
      if (perm === "granted") {
        $("watch-status").textContent = "已開啟瀏覽器通知。";
        return true;
      }
    } catch (err) { /* 略過 */ }
    $("watch-status").textContent = "尚未允許瀏覽器通知。";
    return false;
  }

  function fireWatchNotice(title, body, tag) {
    try {
      if ("Notification" in window && Notification.permission === "granted") {
        new Notification(title, {
          body: body,
          tag: tag || "stock-jason",
          renotify: true,
          silent: false
        });
      }
    } catch (err) { /* 略過 */ }
  }

  function watchAlertHit(item, quote) {
    if (!item || !item.notify || !quote) return null;
    const mode = notifyModeOf(item);
    const val = notifyValOf(item);
    if (!(val > 0)) return null;
    const price = Number(quote.price);
    const pctChg = Number(quote.pct);
    const pnl = watchPnl(price, item.cost, item.shares, item.code, item).value;
    if (mode === "pct") {
      if (!isFinite(pctChg) || Math.abs(pctChg) < val) return null;
      const side = pctChg >= 0 ? "up" : "down";
      const sign = pctChg > 0 ? "+" : "";
      return {
        key: side + "|pct|" + val,
        body: "幅度 " + sign + pctChg.toFixed(2) + "%（門檻 ±" + val + "%）· 成交 " + fmtPx(price)
      };
    }
    if (mode === "priceUp") {
      if (!isFinite(price) || price < val) return null;
      return { key: "priceUp|" + val, body: "漲到 " + fmtPx(price) + "（門檻 ≥" + fmtPx(val) + "）" };
    }
    if (mode === "priceDown") {
      if (!isFinite(price) || price > val) return null;
      return { key: "priceDown|" + val, body: "跌到 " + fmtPx(price) + "（門檻 ≤" + fmtPx(val) + "）" };
    }
    if (mode === "pnlUp") {
      if (pnl == null || !isFinite(pnl) || pnl < val) return null;
      return {
        key: "pnlUp|" + val,
        body: "獲利 " + fmt(pnl) + " 元（門檻 ≥" + fmt(val) + "）· 成交 " + fmtPx(price)
      };
    }
    if (mode === "pnlDown") {
      if (pnl == null || !isFinite(pnl) || pnl > -val) return null;
      return {
        key: "pnlDown|" + val,
        body: "虧損 " + fmt(Math.abs(pnl)) + " 元（門檻 ≥" + fmt(val) + "）· 成交 " + fmtPx(price)
      };
    }
    return null;
  }

  function checkWatchAlertsFromRows(items, rows) {
    const canBrowser = ("Notification" in window) && Notification.permission === "granted";
    if (!canBrowser) return;
    const day = taipeiDay();
    (items || []).forEach(function (item, idx) {
      if (!item || !item.notify) return;
      const hit = watchAlertHit(item, rows && rows[idx]);
      if (!hit) return;
      const key = (item.secid || item.code) + "|" + day + "|" + hit.key;
      if (alertSent[key]) return;
      alertSent[key] = true;
      fireWatchNotice(
        twName(item.name || "") + " " + (item.code || ""),
        hit.body,
        "watch-" + (item.code || idx)
      );
    });
  }

  async function pollWatchAlerts() {
    const items = (book.watch || []).filter(function (item) { return item.notify; });
    if (!items.length) return;
    const canBrowser = ("Notification" in window) && Notification.permission === "granted";
    if (!canBrowser) return;
    try {
      const rows = await M.watchBoard(items);
      checkWatchAlertsFromRows(items, rows);
    } catch (err) { /* 下一輪 */ }
  }

  function moneyText(n) {
    if (n == null || !isFinite(n)) return "—";
    return (n > 0 ? "+" : "") + n.toFixed(1);
  }

  async function renderForeign() {
    const box = $("foreign");
    if (!box) return;
    const gen = ++state.foreignGen;
    const order = ["1d", "5d", "20d", "180d", "1y"];
    if (!box.dataset.ready) box.textContent = "正在讀外資買賣超…";
    try {
      const nets = await M.foreignNets();
      if (gen !== state.foreignGen) return;
      box.dataset.ready = "1";
      box.innerHTML = '<p class="fine">外資買賣超（億元）</p><div class="chips">' + order.map(function (id) {
        const v = nets[id];
        const cls = (v > 0 ? "up" : v < 0 ? "down" : "") + (!state.custom && state.range === id ? " on" : "");
        return '<span class="' + cls + '">' + esc(M.RANGES[id].label) + " " + moneyText(v) + "</span>";
      }).join("") + "</div>";
    } catch (err) {
      if (gen === state.foreignGen) box.textContent = "外資買賣超這次沒讀到。";
    }
  }

  async function loadChart() {
    const gen = ++state.chartGen;
    $("chart-status").textContent = "正在讀行情…";
    prefetchCorePacks().catch(function () { /* ignore */ });
    paintFocus();
    renderForeign();
    try {
      let items = [];
      let statusNote = "";
      const win = plotWindow();
      let align = win
        ? ((Date.parse(win.to) - Date.parse(win.from)) / 86400000 <= 5 ? "index" : "date")
        : ((M.RANGES[state.range] || {}).align || "date");
      const picked = M.MARKETS.filter(function (m) { return state.on[m.id]; });
      const flowSpecs = (M.FLOW_SERIES || []).filter(function (f) {
        return state.flowOn && state.flowOn[f.id];
      });
      const candle = state.chartStyle === "candle";
      const oneDay = isOneDayRange();
      if (!picked.length && !flowSpecs.length) {
        $("chart-status").textContent = "至少選擇一個市場或籌碼曲線。";
        renderKPatterns(null);
        return;
      }
      const got = await Promise.all(picked.map(async function (m) {
        try { return { name: m.name, color: m.color, bars: await M.bars(m.secid, state.range, win) }; }
        catch (err) { return { name: m.name, error: err.message || "失敗" }; }
      }));
      if (gen !== state.chartGen) return;
      items = got.filter(function (row) { return row.bars && row.bars.length; });
      const bad = got.filter(function (row) { return !row.bars; }).map(function (row) { return row.name; });
      statusNote = bad.length ? bad.join("、") + " 這次沒讀到。" : "";
      if (flowSpecs.length) {
        if (candle) {
          statusNote = (statusNote ? statusNote + " " : "") + "K線不疊加空單／買賣超。";
        } else if (oneDay) {
          statusNote = (statusNote ? statusNote + " " : "") + "空單／買賣超為日資料，請改 5 日以上。";
        } else if (M.flowBars) {
          const flowGot = await Promise.all(flowSpecs.map(async function (f) {
            try {
              return { name: f.name, color: f.color, bars: await M.flowBars(f.id, state.range, win), flow: true };
            } catch (err) {
              return { name: f.name, error: err.message || "失敗" };
            }
          }));
          if (gen !== state.chartGen) return;
          const flowOk = flowGot.filter(function (row) { return row.bars && row.bars.length; });
          const flowBad = flowGot.filter(function (row) { return !row.bars; }).map(function (row) { return row.name; });
          items = items.concat(flowOk);
          if (flowBad.length) {
            statusNote = (statusNote ? statusNote + " " : "") + flowBad.join("、") + " 這次沒讀到。";
          }
          if (flowOk.length) align = "date";
        }
      }
      if (!items.length) throw new Error("行情暫時讀不到");
      if (gen !== state.chartGen) return;
      if (candle && items.length > 1) {
        const tw = items.find(function (row) { return row.name === "台股"; });
        items = [tw || items[0]];
        statusNote = (statusNote ? statusNote + " " : "") + "K線只顯示 " + items[0].name + "。";
      }
      if (oneDay) {
        statusNote = (statusNote ? statusNote + " " : "") +
          (candle ? "單日五分 K。" : "單日線圖（五分價）。");
      }
      const mode = candle || items.length === 1 ? "price" : "pct";
      state.plot = buildPlot(items, mode, align);
      state.plot.style = candle ? "candle" : "line";
      if (!candle) clearKSelection();
      else {
        state.kSel = null;
        state.kDrag = null;
        renderKPick(null);
      }
      draw();
      renderLegend(items, mode);
      renderKPatterns(candle ? items[0] : null);
      fillDatesFromPlot();
      $("chart-status").textContent = statusNote;
    } catch (err) {
      if (gen === state.chartGen) {
        $("chart-status").textContent = err.message || "讀取失敗";
        renderKPatterns(null);
      }
    }
  }

  async function loadStockChart() {
    const row = state.stock;
    const status = $("stock-chart-status");
    if (!row) {
      if (status) status.textContent = "尚未選擇個股。";
      return;
    }
    const gen = ++state.stockChartGen;
    if (status) status.textContent = "正在讀 " + row.name + "…";
    paintStockHeader();
    try {
      const win = stockPlotWindow();
      const align = win
        ? ((Date.parse(win.to) - Date.parse(win.from)) / 86400000 <= 5 ? "index" : "date")
        : ((M.RANGES[state.stockRange] || {}).align || "date");
      const series = await M.bars(row.secid, state.stockRange, win);
      if (gen !== state.stockChartGen) return;
      if (!series || !series.length) throw new Error("個股行情暫時讀不到");
      const candle = state.stockStyle === "candle";
      let statusNote = "";
      if (candle && isStockOneDayRange()) statusNote = "單日五分 K · 上方有明日／5 日操作。";
      else if (candle) statusNote = "K 線 · 上方有明日／5 日操作。";
      else statusNote = "線圖 · 右側持股占比 · 上方有明日／5 日操作。";
      const items = [{ name: row.name, color: "#e0a100", bars: series }];
      state.stockPlot = buildPlot(items, "price", align);
      state.stockPlot.style = candle ? "candle" : "line";
      state.stockHoldLines = null;
      if (!candle) {
        clearStockKSelection();
        try {
          const startDay = String(series[0].t || "").slice(0, 10);
          const pack = M.stockHoldLines
            ? await M.stockHoldLines(row.secid, row.code, startDay)
            : null;
          if (gen !== state.stockChartGen) return;
          state.stockHoldLines = pack && pack.ok && M.alignHoldLines
            ? M.alignHoldLines(pack, state.stockPlot.axis)
            : null;
          if (!state.stockHoldLines || !state.stockHoldLines.series.length) {
            statusNote = "線圖（持股占比暫無資料）。";
          }
        } catch (holdErr) {
          if (gen !== state.stockChartGen) return;
          state.stockHoldLines = null;
          statusNote = "線圖（持股占比讀取失敗）。";
        }
      } else {
        state.stockKSel = null;
        state.stockKDrag = null;
        renderStockKPick(null);
      }
      drawStock();
      renderStockLegend(items);
      renderStockKPatterns(candle ? items[0] : null);
      fillStockDatesFromPlot();
      if (status) status.textContent = statusNote;
    } catch (err) {
      if (gen === state.stockChartGen && status) {
        status.textContent = err.message || "讀取失敗";
        renderStockKPatterns(null);
      }
    }
  }

  function barOhlc(b) {
    if (!b) return null;
    const c = Number(b.c);
    if (!isFinite(c)) return null;
    const o = isFinite(b.o) ? Number(b.o) : c;
    const h = isFinite(b.h) ? Number(b.h) : Math.max(o, c);
    const l = isFinite(b.l) ? Number(b.l) : Math.min(o, c);
    return { o: o, h: Math.max(h, o, c), l: Math.min(l, o, c), c: c };
  }

  function buildPlot(items, mode, align) {
    const series = items.map(function (item) {
      const first = item.bars[0].c;
      const last = item.bars[item.bars.length - 1].c;
      const priceMap = new Map(item.bars.map(function (b) { return [b.t.slice(0, 10), b.c]; }));
      const ohlcMap = new Map(item.bars.map(function (b) { return [b.t.slice(0, 10), barOhlc(b)]; }));
      return {
        name: item.name,
        color: item.color,
        bars: item.bars,
        change: first ? last / first - 1 : 0,
        last: last,
        isTw: item.name === "台股",
        map: new Map(item.bars.map(function (b) {
          const y = mode === "pct" ? (b.c / first - 1) * 100 : b.c;
          return [b.t.slice(0, 10), y];
        })),
        priceMap: priceMap,
        ohlcMap: ohlcMap
      };
    });
    if (align === "date" && mode === "pct") {
      const days = [];
      const seen = {};
      series.forEach(function (s) {
        s.bars.forEach(function (b) {
          const d = b.t.slice(0, 10);
          if (!seen[d]) { seen[d] = true; days.push(d); }
        });
      });
      days.sort();
      series.forEach(function (s) {
        const end = s.bars[s.bars.length - 1].t.slice(0, 10);
        let carry = null;
        let priceCarry = null;
        s.values = days.map(function (d) {
          if (d > end) return null;
          if (s.map.has(d)) carry = s.map.get(d);
          return carry;
        });
        s.prices = days.map(function (d) {
          if (d > end) return null;
          if (s.priceMap.has(d)) priceCarry = s.priceMap.get(d);
          return priceCarry;
        });
        s.ohlc = days.map(function (d) {
          if (d > end) return null;
          return s.ohlcMap.has(d) ? s.ohlcMap.get(d) : null;
        });
      });
      return { axis: days, series: series, mode: mode };
    }
    const max = Math.max.apply(null, series.map(function (s) { return s.bars.length; }));
    const longest = series.slice().sort(function (a, b) { return b.bars.length - a.bars.length; })[0];
    series.forEach(function (s) {
      const pad = max - s.bars.length;
      const values = new Array(max).fill(null);
      const prices = new Array(max).fill(null);
      const ohlc = new Array(max).fill(null);
      s.bars.forEach(function (b, i) {
        const y = mode === "pct" ? (b.c / s.bars[0].c - 1) * 100 : b.c;
        values[pad + i] = y;
        prices[pad + i] = b.c;
        ohlc[pad + i] = barOhlc(b);
      });
      s.values = values;
      s.prices = prices;
      s.ohlc = ohlc;
    });
    const axis = new Array(max).fill("");
    longest.bars.forEach(function (b, i) {
      axis[(max - longest.bars.length) + i] = b.t.slice(0, 16);
    });
    return { axis: axis, series: series, mode: mode };
  }

  function drawHiLoMarks(ctx, plot, xOf, yOf, left, right, top, width, ih, candle) {
    let hi = -Infinity;
    let lo = Infinity;
    let hiI = -1;
    let loI = -1;
    plot.series.forEach(function (s) {
      if (candle && s.ohlc) {
        s.ohlc.forEach(function (bar, i) {
          if (!bar) return;
          if (bar.h != null && isFinite(bar.h) && bar.h >= hi) {
            hi = bar.h;
            hiI = i;
          }
          if (bar.l != null && isFinite(bar.l) && bar.l <= lo) {
            lo = bar.l;
            loI = i;
          }
        });
        return;
      }
      (s.values || []).forEach(function (v, i) {
        if (v == null || !isFinite(v)) return;
        if (v >= hi) {
          hi = v;
          hiI = i;
        }
        if (v <= lo) {
          lo = v;
          loI = i;
        }
      });
    });
    if (!(hiI >= 0) || !(loI >= 0) || !isFinite(hi) || !isFinite(lo)) return;
    const markFont = '11px "Noto Sans TC", "Microsoft JhengHei", sans-serif';
    function mark(i, val, up) {
      const x = xOf(i);
      const y = yOf(val);
      const txt = fmt(val);
      ctx.font = markFont;
      const tw = ctx.measureText(txt).width;
      let tx = x - tw / 2;
      tx = Math.max(left + 2, Math.min(width - right - tw - 2, tx));
      ctx.fillStyle = up ? "rgba(255, 90, 90, 0.95)" : "rgba(80, 200, 140, 0.95)";
      ctx.beginPath();
      ctx.arc(x, y, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = up ? "#ff8a8a" : "#6eae8e";
      if (up) {
        ctx.textBaseline = "bottom";
        ctx.fillText(txt, tx, Math.max(top + 2, y - 6));
      } else {
        ctx.textBaseline = "top";
        ctx.fillText(txt, tx, Math.min(top + ih - 2, y + 6));
      }
    }
    mark(hiI, hi, true);
    mark(loI, lo, false);
  }

  function drawCandles(ctx, s, xOf, yOf, n) {
    const slot = n <= 1 ? 10 : Math.abs(xOf(Math.min(1, n - 1)) - xOf(0));
    const w = Math.max(3, Math.min(14, slot * 0.72));
    let prevC = null;
    // 台股五分 K 常開＝高＝低＝收，補前收當影線並畫收盤連線，才看得到走勢
    (s.ohlc || []).forEach(function (bar, i) {
      if (!bar) return;
      let o = bar.o;
      let h = bar.h;
      let l = bar.l;
      const c = bar.c;
      if (Math.abs(h - l) < 1e-9 && prevC != null && Math.abs(prevC - c) > 1e-9) {
        o = prevC;
        h = Math.max(prevC, c);
        l = Math.min(prevC, c);
      }
      const up = c >= o;
      const color = up ? "#ff1f1f" : "#3dbe7a";
      const x = xOf(i);
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(1.5, Math.min(2.5, w * 0.22));
      ctx.beginPath();
      ctx.moveTo(x, yOf(h));
      ctx.lineTo(x, yOf(l));
      ctx.stroke();
      const y1 = yOf(Math.max(o, c));
      const y2 = yOf(Math.min(o, c));
      let bh = y2 - y1;
      ctx.fillStyle = color;
      if (bh < 2.5) {
        const mid = (y1 + y2) / 2;
        bh = 2.5;
        ctx.fillRect(x - w / 2, mid - bh / 2, w, bh);
      } else {
        ctx.fillRect(x - w / 2, y1, w, bh);
      }
      prevC = c;
    });
    ctx.beginPath();
    ctx.strokeStyle = "rgba(231, 238, 246, 0.45)";
    ctx.lineWidth = 1.25;
    let open = false;
    (s.ohlc || []).forEach(function (bar, i) {
      if (!bar) { open = false; return; }
      const x = xOf(i);
      const y = yOf(bar.c);
      if (!open) { ctx.moveTo(x, y); open = true; }
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
  }

  function syncChartDetailsUi() {
    const view = $("view-chart");
    const btn = $("chart-detail-toggle");
    const details = $("chart-details");
    if (view) view.classList.toggle("chart-compact", !chartDetailsOn);
    if (btn) {
      btn.setAttribute("aria-pressed", chartDetailsOn ? "true" : "false");
      btn.setAttribute("aria-expanded", chartDetailsOn ? "true" : "false");
      const label = btn.querySelector(".chart-fold-label");
      const chev = btn.querySelector(".chart-fold-chevron");
      if (label) label.textContent = chartDetailsOn ? "走勢資訊" : "展開資訊";
      if (chev) chev.textContent = chartDetailsOn ? "▾" : "▸";
    }
    if (details) details.hidden = !chartDetailsOn;
  }

  function syncStockDetailsUi() {
    const view = $("view-stock");
    const btn = $("stock-detail-toggle");
    const details = $("stock-chart-details");
    const invest = $("stock-invest");
    const extra = $("stock-detail");
    const mops = $("stock-mops");
    if (view) view.classList.toggle("chart-compact", !stockDetailsOn);
    if (btn) {
      btn.setAttribute("aria-pressed", stockDetailsOn ? "true" : "false");
      btn.textContent = stockDetailsOn ? "細部資料" : "顯示細部";
    }
    if (details) details.hidden = !stockDetailsOn;
    [invest, extra, mops].forEach(function (el) {
      if (!el) return;
      if (!stockDetailsOn) el.classList.add("chart-details-collapsed");
      else el.classList.remove("chart-details-collapsed");
    });
  }

  function drawOn(canvas, plot, opts) {
    opts = opts || {};
    if (!canvas || !plot) return;
    const cost = opts.costLines || null;
    const sel = opts.sel || null;
    const hold = opts.holdLines || null;
    const dpr = window.devicePixelRatio || 1;
    const width = canvas.clientWidth || 320;
    const height = canvas.clientHeight || 260;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const left = 52;
    const showHold = !!(hold && hold.series && hold.series.length && plot.style !== "candle");
    const right = showHold ? 44 : 22;
    const top = 16;
    const bottom = 42;
    const iw = width - left - right;
    const ih = height - top - bottom;
    const candle = plot.style === "candle";
    let min = Infinity;
    let max = -Infinity;
    plot.series.forEach(function (s) {
      if (candle && s.ohlc) {
        let prevC = null;
        s.ohlc.forEach(function (bar) {
          if (!bar) return;
          let h = bar.h;
          let l = bar.l;
          if (Math.abs(h - l) < 1e-9 && prevC != null && Math.abs(prevC - bar.c) > 1e-9) {
            h = Math.max(prevC, bar.c);
            l = Math.min(prevC, bar.c);
          }
          min = Math.min(min, l, bar.c);
          max = Math.max(max, h, bar.c);
          prevC = bar.c;
        });
        return;
      }
      s.values.forEach(function (v) {
        if (v == null) return;
        min = Math.min(min, v);
        max = Math.max(max, v);
      });
    });
    if (candle && plot.mode === "price" && cost) {
      if (cost.cost20 != null) {
        min = Math.min(min, cost.cost20);
        max = Math.max(max, cost.cost20);
      }
      if (cost.cost60 != null) {
        min = Math.min(min, cost.cost60);
        max = Math.max(max, cost.cost60);
      }
    }
    if (!isFinite(min) || !isFinite(max)) return;
    if (plot.mode === "pct") { min = Math.min(min, 0); max = Math.max(max, 0); }
    const pad = (max - min) * 0.08 || 1;
    min -= pad;
    max += pad;
    const yOf = function (v) { return top + (max - v) / (max - min) * ih; };
    const xOf = function (i) {
      const n = plot.axis.length;
      return left + (n <= 1 ? iw / 2 : (i / (n - 1)) * iw);
    };
    const axisFont = '12px "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif';
    ctx.strokeStyle = "#2c3846";
    ctx.fillStyle = "#93a0b0";
    ctx.font = axisFont;
    ctx.lineWidth = 1;
    for (let g = 0; g <= 4; g++) {
      const v = min + (max - min) * (g / 4);
      const y = yOf(v);
      ctx.beginPath();
      ctx.moveTo(left, y);
      ctx.lineTo(width - right, y);
      ctx.stroke();
      const label = plot.mode === "pct" ? v.toFixed(1) + "%" : fmt(v);
      ctx.fillText(label, 4, y + 4);
    }
    if (plot.mode === "pct") {
      ctx.strokeStyle = "#8d97a6";
      ctx.beginPath();
      ctx.moveTo(left, yOf(0));
      ctx.lineTo(width - right, yOf(0));
      ctx.stroke();
    }
    if (candle) {
      plot.series.forEach(function (s) {
        drawCandles(ctx, s, xOf, yOf, plot.axis.length);
      });
      if (sel && sel.from != null && sel.to != null && plot.axis.length) {
        const a = Math.max(0, Math.min(sel.from, sel.to));
        const b = Math.min(plot.axis.length - 1, Math.max(sel.from, sel.to));
        const x1 = xOf(a);
        const x2 = xOf(b);
        const slot = plot.axis.length <= 1 ? 10 : iw / (plot.axis.length - 1);
        const padX = Math.max(4, slot * 0.4);
        ctx.fillStyle = "rgba(255, 60, 60, 0.12)";
        ctx.strokeStyle = "#ff4d4d";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.rect(Math.min(x1, x2) - padX, top, Math.abs(x2 - x1) + padX * 2, ih);
        ctx.fill();
        ctx.stroke();
      }
    } else {
      plot.series.forEach(function (s) {
        ctx.beginPath();
        ctx.strokeStyle = s.color;
        ctx.lineWidth = 2;
        let open = false;
        let lastX = null;
        let lastY = null;
        s.values.forEach(function (v, i) {
          if (v == null) { open = false; return; }
          const x = xOf(i);
          const y = yOf(v);
          if (!open) { ctx.moveTo(x, y); open = true; }
          else ctx.lineTo(x, y);
          lastX = x;
          lastY = y;
        });
        ctx.stroke();
        if (lastX != null && s.name) {
          const tag = String(s.name).charAt(0);
          ctx.font = axisFont;
          ctx.fillStyle = s.color;
          ctx.textBaseline = "middle";
          ctx.fillText(tag, lastX + 4, lastY);
          ctx.textBaseline = "alphabetic";
        }
      });
    }
    if (plot.mode === "price" && opts.hiLo !== false) {
      drawHiLoMarks(ctx, plot, xOf, yOf, left, right, top, width, ih, candle);
    }
    if (candle && plot.mode === "price" && cost) {
      function drawCost(val, color, tag) {
        if (val == null || !isFinite(val)) return;
        const y = yOf(val);
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.25;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.moveTo(left, y);
        ctx.lineTo(width - right, y);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = color;
        ctx.font = '11px "Noto Sans TC", "Microsoft JhengHei", sans-serif';
        ctx.fillText(tag + " " + fmt(val), left + 4, y - 3);
      }
      drawCost(cost.cost20, "rgba(224, 161, 0, 0.85)", "主力20");
      drawCost(cost.cost60, "rgba(120, 170, 255, 0.85)", "主力60");
    }
    if (showHold) {
      let hMin = Infinity;
      let hMax = -Infinity;
      hold.series.forEach(function (s) {
        (s.values || []).forEach(function (v) {
          if (v == null || !isFinite(v)) return;
          hMin = Math.min(hMin, v);
          hMax = Math.max(hMax, v);
        });
      });
      if (!isFinite(hMin) || !isFinite(hMax)) {
        hMin = 0;
        hMax = 100;
      }
      hMin = Math.min(0, hMin);
      hMax = Math.max(hMax, hMin + 1);
      const hPad = (hMax - hMin) * 0.08 || 1;
      hMin -= hPad * 0.2;
      hMax += hPad;
      const yHold = function (v) { return top + (hMax - v) / (hMax - hMin) * ih; };
      ctx.strokeStyle = "#2c3846";
      ctx.fillStyle = "#93a0b0";
      ctx.font = '11px "Noto Sans TC", "Microsoft JhengHei", sans-serif';
      ctx.lineWidth = 1;
      for (let g = 0; g <= 4; g++) {
        const v = hMin + (hMax - hMin) * (g / 4);
        const y = yHold(v);
        ctx.fillText(v.toFixed(0) + "%", width - right + 4, y + 4);
      }
      hold.series.forEach(function (s) {
        ctx.beginPath();
        ctx.strokeStyle = s.color || "#94a3b8";
        ctx.lineWidth = s.id === "director" ? 2.4 : 1.35;
        if (s.dash && s.dash.length) ctx.setLineDash(s.dash);
        else ctx.setLineDash([]);
        let open = false;
        (s.values || []).forEach(function (v, i) {
          if (v == null || !isFinite(v)) { open = false; return; }
          const x = xOf(i);
          const y = yHold(v);
          if (!open) { ctx.moveTo(x, y); open = true; }
          else ctx.lineTo(x, y);
        });
        ctx.stroke();
        ctx.setLineDash([]);
        // 董監水平線末端標百分比，避免被其它線蓋住
        if (s.id === "director") {
          let lastV = null;
          let lastI = -1;
          for (let i = s.values.length - 1; i >= 0; i--) {
            if (s.values[i] != null && isFinite(s.values[i])) { lastV = s.values[i]; lastI = i; break; }
          }
          if (lastV != null && lastI >= 0) {
            ctx.fillStyle = s.color || "#ff4fd8";
            ctx.font = '11px "Noto Sans TC", "Microsoft JhengHei", sans-serif';
            ctx.textBaseline = "bottom";
            ctx.fillText("董監 " + lastV.toFixed(1) + "%", xOf(lastI) - 72, yHold(lastV) - 2);
            ctx.textBaseline = "alphabetic";
          }
        }
      });
    }
    ctx.fillStyle = "#93a0b0";
    ctx.font = axisFont;
    ctx.textBaseline = "top";
    const marks = [0, Math.floor((plot.axis.length - 1) / 2), plot.axis.length - 1];
    marks.forEach(function (i) {
      if (!(i >= 0) || i >= plot.axis.length) return;
      let text = String(plot.axis[i] || "");
      if (text.length >= 16) text = text.slice(5, 16);
      else if (text.length >= 10) text = text.slice(5, 10);
      const tw = ctx.measureText(text).width;
      let x = xOf(i) - tw / 2;
      if (x < 2) x = 2;
      if (x + tw > width - 2) x = Math.max(2, width - 2 - tw);
      ctx.fillText(text, x, height - bottom + 10);
    });
    ctx.textBaseline = "alphabetic";
    canvas._layout = {
      left: left,
      top: top,
      width: iw,
      height: ih,
      min: min,
      max: max,
      axis: plot.axis,
      series: plot.series,
      mode: plot.mode,
      style: plot.style || "line",
      holdLines: showHold ? hold : null
    };
  }

  function draw() {
    drawOn($("chart"), state.plot, {
      costLines: null,
      sel: state.kDrag || state.kSel
    });
  }

  function drawStock() {
    const plot = state.stockPlot;
    if (!plot) return;
    const showK = state.stockStyle === "candle";
    const lineCanvas = $("stock-chart");
    const lineCard = lineCanvas && lineCanvas.closest(".chart-card");
    const kCard = $("stock-k-card");
    const kCanvas = $("stock-k-chart");
    if (lineCard) lineCard.hidden = !!showK;
    if (kCard) kCard.hidden = !showK;
    if (lineCanvas) {
      lineCanvas.style.pointerEvents = "none";
      lineCanvas.style.cursor = "default";
    }
    if (kCanvas) {
      const pick = showK && isStockKPickOn();
      kCanvas.style.pointerEvents = showK ? "auto" : "none";
      kCanvas.classList.toggle("chart-pick-on", pick);
      kCanvas.style.touchAction = pick ? "none" : "pan-y";
      kCanvas.style.cursor = pick ? "crosshair" : "default";
    }
    if (!showK && $("stock-hover")) $("stock-hover").hidden = true;
    if (!showK && lineCanvas) {
      drawOn(lineCanvas, Object.assign({}, plot, { style: "line" }), {
        costLines: stockChipCostLines,
        sel: null,
        holdLines: state.stockHoldLines
      });
    }
    if (showK && kCanvas) {
      drawOn(kCanvas, Object.assign({}, plot, { style: "candle" }), {
        costLines: stockChipCostLines,
        sel: state.stockKDrag || state.stockKSel,
        holdLines: null
      });
    }
  }

  function renderKPatterns(item) {
    const hint = $("k-select-hint");
    if (hint) hint.hidden = state.chartStyle !== "candle";
    if (!item) {
      if ($("k-pick")) { $("k-pick").hidden = true; $("k-pick").innerHTML = ""; }
    }
    syncChartKPickUi();
    // 走勢頁酒田已改為加權明日／5 日操作，內容由 loadChartSession 寫入
  }

  function renderStockKPatterns(item) {
    const hint = $("stock-k-select-hint");
    const kCard = $("stock-k-card");
    const showK = !!(item && state.stockStyle === "candle");
    if (hint) hint.hidden = !showK;
    if (kCard && !showK) kCard.hidden = true;
    if (!showK) {
      if ($("stock-k-pick")) { $("stock-k-pick").hidden = true; $("stock-k-pick").innerHTML = ""; }
      if (kCard) kCard.hidden = true;
    }
    // 酒田列表已改為「明日／5 日操作」，內容由盤中診斷寫入
  }

  function renderStockHorizon(diag) {
    const box = $("stock-k-patterns");
    if (!box) return;
    if (!diag) {
      box.hidden = true;
      box.innerHTML = "";
      return;
    }
    box.hidden = false;
    box.innerHTML = renderHorizonCard(diag);
  }

  function renderChartHorizon(diag) {
    const box = $("chart-horizon") || $("k-patterns");
    if (!box) return;
    if (!diag) {
      box.hidden = true;
      box.innerHTML = "";
      return;
    }
    box.hidden = false;
    box.innerHTML = renderHorizonCard(diag, { title: "加權明日／5 日操作" });
  }

  let gxBusy = false;
  let gxGen = 0;

  function gxFmtPx(n, digits) {
    if (n == null || !isFinite(n)) return "—";
    const d = digits != null ? digits : (Math.abs(n) >= 1000 ? 0 : 2);
    return n.toLocaleString("zh-Hant", { maximumFractionDigits: d, minimumFractionDigits: 0 });
  }

  function gxFmtChg(pctVal) {
    if (pctVal == null || !isFinite(pctVal)) return "";
    const sign = pctVal > 0 ? "+" : "";
    return sign + pctVal.toFixed(2) + "%";
  }

  function gxToneClass(tone) {
    if (tone === "up") return "up";
    if (tone === "down") return "down";
    return "flat";
  }

  function drawGxSpark(canvas, closes, color, pairCloses) {
    if (!canvas || !closes || closes.length < 2) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = canvas.clientWidth || 160;
    const h = canvas.clientHeight || 56;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const pad = 4;
    let mn = Infinity, mx = -Infinity;
    closes.forEach(function (v) { if (v < mn) mn = v; if (v > mx) mx = v; });
    if (pairCloses) {
      pairCloses.forEach(function (v) { if (v < mn) mn = v; if (v > mx) mx = v; });
    }
    if (!(mx > mn)) { mx = mn + 1; mn = mn - 1; }
    function stroke(vals, col, width) {
      if (!vals || vals.length < 2) return;
      ctx.beginPath();
      vals.forEach(function (v, i) {
        const x = pad + (i / (vals.length - 1)) * (w - pad * 2);
        const y = pad + (1 - (v - mn) / (mx - mn)) * (h - pad * 2);
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      });
      ctx.strokeStyle = col;
      ctx.lineWidth = width || 1.6;
      ctx.lineJoin = "round";
      ctx.stroke();
    }
    stroke(closes, color || "#5eead4", 1.8);
    if (pairCloses && pairCloses.length >= 2) stroke(pairCloses, "#fbbf24", 1.2);
  }

  function renderGlobalSix(pack) {
    const wrap = $("chart-global-x");
    const out = $("gx-out");
    const status = $("gx-status");
    if (!wrap || !out) return;
    wrap.hidden = false;
    if (!pack || !pack.ok || !pack.txf) {
      if (status) status.textContent = (pack && pack.reason) || "分析暫不可用";
      out.innerHTML = "";
      return;
    }
    if (status) status.textContent = "";
    const tx = pack.txf;
    const phaseHtml = (tx.phases || []).map(function (p) {
      return '<div class="gx-phase gx-phase-' + esc(p.dir) + '">' +
        '<span class="gx-phase-label">' + esc(p.label) + "</span>" +
        '<span class="gx-phase-dates">' + esc(p.fromLabel) + " → " + esc(p.toLabel) + "</span>" +
        '<span class="gx-phase-px">' + gxFmtPx(p.fromPx, 0) + " → " + gxFmtPx(p.toPx, 0) + "</span>" +
        "</div>";
    }).join("");

    const levelsHtml = (tx.levels || []).map(function (lv) {
      return '<div class="gx-level gx-level-' + esc(lv.id) + '">' +
        "<strong>" + esc(lv.title) + "</strong>" +
        '<span class="gx-level-band">' + esc(lv.range) + "</span>" +
        '<span class="gx-level-note">' + esc(lv.note) + "</span></div>";
    }).join("");

    const cardsHtml = (pack.markets || []).map(function (m) {
      const chgCls = m.dayChg > 0 ? "up" : m.dayChg < 0 ? "down" : "flat";
      const pair = m.extra && m.extra.px != null
        ? '<span class="gx-card-pair">' + esc(m.extra.name) + " " + gxFmtPx(m.extra.px, m.digits) + "</span>"
        : "";
      return '<article class="gx-card" data-gx="' + esc(m.id) + '">' +
        '<div class="gx-card-top"><h4>' + esc(m.name) + "</h4>" +
        '<span class="gx-tag ' + gxToneClass(m.tone) + '">' + esc(m.tag) + "</span></div>" +
        '<div class="gx-card-px"><strong>' + gxFmtPx(m.px, m.digits) + "</strong>" +
        '<span class="' + chgCls + '">' + gxFmtChg(m.dayChg) + "</span>" + pair + "</div>" +
        '<canvas class="gx-spark" height="56" aria-hidden="true"></canvas>' +
        (m.rangeChg != null ? '<p class="gx-card-note">近段 ' + gxFmtChg(m.rangeChg) + "</p>" : "") +
        "</article>";
    }).join("");

    out.innerHTML =
      '<section class="gx-hero card">' +
        '<div class="gx-metrics">' +
          '<div class="gx-metric"><span>波段高</span><strong>' + gxFmtPx(tx.waveHi, 0) + "</strong>" +
            '<em class="down">' + gxFmtChg(tx.chgFromHi) + "</em></div>" +
          '<div class="gx-metric"><span>波段低</span><strong>' + gxFmtPx(tx.waveLo, 0) + "</strong>" +
            '<em class="up">' + gxFmtChg(tx.chgFromLo) + "</em></div>" +
          '<div class="gx-metric"><span>近收</span><strong>' + gxFmtPx(tx.lastClose, 0) + "</strong></div>" +
        "</div>" +
        '<canvas id="gx-txf-spark" class="gx-txf-spark" height="120" aria-label="台指期波段"></canvas>' +
        '<div class="gx-phases">' + phaseHtml + "</div>" +
        '<div class="gx-levels">' + levelsHtml + "</div>" +
      "</section>" +
      '<div class="gx-grid">' + cardsHtml + "</div>";

    const txCanvas = $("gx-txf-spark");
    drawGxSpark(txCanvas, tx.closes, "#67e8f9");
    out.querySelectorAll(".gx-card").forEach(function (el) {
      const id = el.getAttribute("data-gx");
      const m = (pack.markets || []).find(function (x) { return x.id === id; });
      if (!m) return;
      const c = el.querySelector(".gx-spark");
      const col = m.tone === "down" ? "#f87171" : m.tone === "up" ? "#4ade80" : "#5eead4";
      drawGxSpark(c, m.closes, col, m.extra && m.extra.closes);
    });
  }

  async function loadGlobalSix(opts) {
    const wrap = $("chart-global-x");
    const status = $("gx-status");
    const out = $("gx-out");
    if (!wrap || !M || !M.globalSixAnalysis) return;
    if (gxBusy && !(opts && opts.force)) return;
    gxBusy = true;
    const gen = ++gxGen;
    wrap.hidden = false;
    if (!(opts && opts.quiet)) {
      if (status) status.textContent = "讀取台指期與全球市場…";
    }
    try {
      const pack = await M.globalSixAnalysis();
      if (gen !== gxGen || state.view !== "chart") return;
      renderGlobalSix(pack);
    } catch (err) {
      if (gen !== gxGen) return;
      if (status) status.textContent = (err && err.message) || "全球分析失敗";
      if (out && !(opts && opts.quiet)) out.innerHTML = "";
    } finally {
      gxBusy = false;
    }
  }

  function renderStockLegend(items) {
    const box = $("stock-legend");
    if (!box) return;
    let html = items.map(function (item) {
      const first = item.bars[0].c;
      const last = item.bars[item.bars.length - 1].c;
      const change = first ? last / first - 1 : 0;
      return '<div><span class="swatch" style="background:' + item.color + '"></span>' + esc(item.name) +
        " " + fmt(last) + ' <span class="' + pctClass(change) + '">' + pct(change) + "</span></div>";
    }).join("");
    if (state.stockStyle === "line" && state.stockHoldLines && state.stockHoldLines.series) {
      html += state.stockHoldLines.series.map(function (s) {
        let last = null;
        for (let i = s.values.length - 1; i >= 0; i--) {
          if (s.values[i] != null && isFinite(s.values[i])) { last = s.values[i]; break; }
        }
        return '<div><span class="swatch" style="background:' + s.color + '"></span>' + esc(s.name) +
          (last != null ? (" " + last.toFixed(1) + "%") : "") + "</div>";
      }).join("");
      if (state.stockHoldLines.note) {
        html += '<p class="fine">' + esc(state.stockHoldLines.note) + "</p>";
      }
    }
    box.innerHTML = html;
  }

  function chartIndexAt(clientX, canvasId) {
    const canvas = $(canvasId || "chart");
    const layout = canvas && canvas._layout;
    if (!layout || !layout.axis || !layout.axis.length) return null;
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    if (x < layout.left || x > layout.left + layout.width) return null;
    const n = layout.axis.length;
    return Math.max(0, Math.min(n - 1, Math.round((x - layout.left) / layout.width * (n - 1))));
  }

  function selectedBarsFrom(plot, from, to) {
    if (!plot || !plot.series || !plot.series[0]) return [];
    const s = plot.series[0];
    const a = Math.max(0, Math.min(from, to));
    const b = Math.min((plot.axis.length || 1) - 1, Math.max(from, to));
    const out = [];
    for (let i = a; i <= b; i++) {
      const bar = s.ohlc && s.ohlc[i];
      if (!bar) continue;
      out.push({
        t: String(plot.axis[i] || ""),
        o: bar.o,
        h: bar.h,
        l: bar.l,
        c: bar.c
      });
    }
    return out;
  }

  function selectedBars(from, to) {
    return selectedBarsFrom(state.plot, from, to);
  }

  function kPickToneClass(tone) {
    const t = String(tone || "");
    if (/弱|賣|空|轉弱|出貨|假反彈|主導/.test(t)) return "down";
    if (/多|買|升|止跌|推升/.test(t)) return "up";
    return "";
  }

  function renderKPickHtml(report, clearId) {
    const cls = kPickToneClass(report.tone);
    const from = String(report.from || "");
    const to = String(report.to || "");
    const pats = (report.patterns || []).map(function (p) {
      const pc = p.bias === "多" ? "up" : p.bias === "空" ? "down" : "";
      const plain = p.plain || p.detail || "";
      return "<li><strong class=\"" + pc + "\">" + esc(p.name) + "</strong> " +
        esc(plain) + "</li>";
    }).join("");
    const acts = (report.actions || []).map(function (line) {
      return "<li>" + esc(line) + "</li>";
    }).join("");
    return "<h3>框選解讀 · " + esc(report.name || "") + "</h3>" +
      "<p><span class=\"k-pick-tone " + cls + "\">" + esc(report.tone) + "</span>" +
      esc(from.length > 10 ? from.slice(5) : from) + "～" +
      esc(to.length > 10 ? to.slice(5) : to) +
      " · " + report.bars + " 根 · 開 " + fmt(report.open) + " → 收 " + fmt(report.close) +
      ' <span class="' + pctClass(report.change) + '">' + pct(report.change) + "</span>" +
      " · 高 " + fmt(report.high) + "／低 " + fmt(report.low) + "</p>" +
      (report.warning ? '<p class="k-pick-warn">' + esc(report.warning) + "</p>" : "") +
      "<h4>狀態（白話）</h4><p>" + esc(report.meaning) + "</p>" +
      (acts ? "<h4>怎麼操作</h4><ul class=\"session-list\">" + acts + "</ul>" : "") +
      (pats ? "<h4>型態白話</h4><ul>" + pats + "</ul>" : "") +
      '<p class="fine"><button type="button" class="ghost" id="' + clearId + '">清除框選</button></p>';
  }

  function renderKPick(report) {
    const box = $("k-pick");
    if (!box) return;
    if (!report) {
      box.hidden = true;
      box.innerHTML = "";
      return;
    }
    box.hidden = false;
    box.innerHTML = renderKPickHtml(report, "k-pick-clear");
  }

  function renderStockKPick(report) {
    const box = $("stock-k-pick");
    if (!box) return;
    if (!report) {
      box.hidden = true;
      box.innerHTML = "";
      return;
    }
    box.hidden = false;
    box.innerHTML = renderKPickHtml(report, "stock-k-pick-clear");
  }

  function applyKSelection(from, to, opts) {
    opts = opts || {};
    const plot = state.plot;
    if (!plot || plot.style !== "candle") return;
    let a = Math.min(from, to);
    let b = Math.max(from, to);
    if (a === b && !opts.exact) {
      a = Math.max(0, a - 2);
      b = Math.min(plot.axis.length - 1, b + 2);
    }
    state.kSel = { from: a, to: b };
    state.kDrag = null;
    draw();
    const bars = selectedBars(a, b);
    const name = plot.series[0] && plot.series[0].name;
    const allBars = plot.series[0] && plot.series[0].bars;
    const report = M.explainKRange ? M.explainKRange(bars, name, { allBars: allBars }) : null;
    renderKPick(report);
    const list = $("k-patterns");
    if (list) {
      list.querySelectorAll("[data-k-focus]").forEach(function (el) {
        const i = Number(el.getAttribute("data-k-focus"));
        const span = Number(el.getAttribute("data-k-span") || 0);
        const hit = i >= a && i <= b || (span && i - span >= a && i <= b);
        el.classList.toggle("on", hit);
      });
    }
  }

  function applyStockKSelection(from, to, opts) {
    opts = opts || {};
    const plot = state.stockPlot;
    if (!plot || plot.style !== "candle") return;
    let a = Math.min(from, to);
    let b = Math.max(from, to);
    if (a === b && !opts.exact) {
      a = Math.max(0, a - 2);
      b = Math.min(plot.axis.length - 1, b + 2);
    }
    state.stockKSel = { from: a, to: b };
    state.stockKDrag = null;
    drawStock();
    const bars = selectedBarsFrom(plot, a, b);
    const name = plot.series[0] && plot.series[0].name;
    const allBars = plot.series[0] && plot.series[0].bars;
    const report = M.explainKRange ? M.explainKRange(bars, name, { allBars: allBars }) : null;
    renderStockKPick(report);
    const list = $("stock-k-patterns");
    if (list) {
      list.querySelectorAll("[data-stock-k-focus]").forEach(function (el) {
        const i = Number(el.getAttribute("data-stock-k-focus"));
        const span = Number(el.getAttribute("data-k-span") || 0);
        const hit = i >= a && i <= b || (span && i - span >= a && i <= b);
        el.classList.toggle("on", hit);
      });
    }
  }

  function clearKSelection() {
    state.kSel = null;
    state.kDrag = null;
    renderKPick(null);
    const list = $("k-patterns");
    if (list) list.querySelectorAll("[data-k-focus].on").forEach(function (el) { el.classList.remove("on"); });
    if (state.plot && state.plot.style === "candle") draw();
  }

  function clearStockKSelection() {
    state.stockKSel = null;
    state.stockKDrag = null;
    renderStockKPick(null);
    const list = $("stock-k-patterns");
    if (list) list.querySelectorAll("[data-stock-k-focus].on").forEach(function (el) { el.classList.remove("on"); });
    if (state.stockPlot && state.stockPlot.style === "candle") drawStock();
  }

  function renderLegend(items, mode) {
    $("legend").innerHTML = items.map(function (item, idx) {
      const first = item.bars[0].c;
      const last = item.bars[item.bars.length - 1].c;
      const change = first ? last / first - 1 : 0;
      const color = item.color;
      return '<div><span class="swatch" style="background:' + color + '"></span>' + esc(item.name) +
        " " + fmt(last) + ' <span class="' + pctClass(change) + '">' + pct(change) + "</span></div>";
    }).join("");
    if (mode === "pct") {
      $("legend").insertAdjacentHTML("beforeend", '<p class="fine">數字是區間漲跌幅，起點對齊各市場自己的第一根。下方提示會顯示台股當日點數。</p>');
    }
  }

  function seriesLabel(s, i, mode, style) {
    if (style === "candle" && s.ohlc && s.ohlc[i]) {
      const bar = s.ohlc[i];
      return s.name + " 開 " + fmt(bar.o) + " 高 " + fmt(bar.h) + " 低 " + fmt(bar.l) + " 收 " + fmt(bar.c);
    }
    const v = s.values[i];
    if (v == null) return "";
    if (s.isTw) {
      const price = s.prices && s.prices[i];
      if (mode === "pct") {
        const pctText = (v >= 0 ? "+" : "") + v.toFixed(2) + "%";
        return price != null ? "台股 " + fmt(price) + " 點（" + pctText + "）" : "台股 " + pctText;
      }
      return "台股 " + fmt(v) + " 點";
    }
    if (mode === "pct") return s.name + " " + (v >= 0 ? "+" : "") + v.toFixed(2) + "%";
    return s.name + " " + fmt(v);
  }

  function onChartPointer(ev) {
    const canvas = $("chart");
    const layout = canvas._layout;
    const tip = $("hover");
    if (!layout || !state.plot) { tip.hidden = true; return; }
    const rect = canvas.getBoundingClientRect();
    const x = ev.clientX - rect.left;
    const n = layout.axis.length;
    if (n < 1 || x < layout.left || x > layout.left + layout.width) { tip.hidden = true; return; }
    const i = Math.round((x - layout.left) / layout.width * (n - 1));
    const parts = layout.series.map(function (s) {
      return seriesLabel(s, i, layout.mode, layout.style);
    }).filter(Boolean);
    if (!parts.length) { tip.hidden = true; return; }
    tip.hidden = false;
    tip.classList.remove("on-line");
    tip.style.left = "";
    tip.style.top = "";
    tip.style.right = "";
    tip.style.bottom = "";
    tip.textContent = (layout.axis[i] || "") + "  " + parts.join(" · ");
  }

  function fmtPx(n) {
    if (n == null || !isFinite(n)) return "—";
    const a = Math.abs(n);
    if (a >= 1000) return Math.round(n).toLocaleString("zh-Hant");
    if (a >= 100) return n.toLocaleString("zh-Hant", { maximumFractionDigits: 1, minimumFractionDigits: 0 });
    return n.toLocaleString("zh-Hant", { maximumFractionDigits: 2, minimumFractionDigits: 2 });
  }

  function signedPx(n) {
    if (n == null || !isFinite(n)) return "—";
    return (n > 0 ? "+" : "") + fmtPx(n);
  }

  // 富邦成本價多半已含買進費；未實現損益優先用券商 unrealizedPnl。
  // 無券商數字時：市值−成本 − 賣出(估)手續費 − 證交稅（不再重扣買進費）。
  // 手續費 1.425‰、單筆最低 20（無條件捨去）；股票證交稅 0.3%、ETF 0.1%
  const BROKER_FEE_RATE = 0.001425;
  const BROKER_FEE_MIN = 20;
  const TAX_STOCK = 0.003;
  const TAX_ETF = 0.001;

  function isEtfLike(code) {
    const c = String(code || "").trim().toUpperCase();
    if (!c) return false;
    if (/^00\d/.test(c)) return true;
    if (/[A-Z]/.test(c)) return true;
    return false;
  }

  function brokerFee(amount) {
    if (!(amount > 0)) return 0;
    return Math.max(BROKER_FEE_MIN, Math.floor(amount * BROKER_FEE_RATE));
  }

  function sellTax(amount, code) {
    if (!(amount > 0)) return 0;
    return Math.round(amount * (isEtfLike(code) ? TAX_ETF : TAX_STOCK));
  }

  function watchPnl(price, cost, shares, code, item) {
    const fubon = item && item.fubonPnl != null ? Number(item.fubonPnl)
      : (item && item.pnl != null ? Number(item.pnl) : NaN);
    if (isFinite(fubon)) {
      return {
        text: (fubon > 0 ? "+" : "") + Math.round(fubon).toLocaleString("zh-Hant"),
        cls: fubon > 0 ? "up" : fubon < 0 ? "down" : "",
        value: fubon,
        tip: "富邦未實現損益 " + Math.round(fubon).toLocaleString("zh-Hant") + " 元（與 App 對齊）"
      };
    }
    const p = Number(price);
    const c = Number(cost);
    const s = Number(shares);
    // 買價必須 > 0；空白／0 不可當成本 0 去算成假大賺
    if (!(p > 0) || !(c > 0) || !(s > 0)) {
      return { text: "—", cls: "", value: null, tip: "" };
    }
    const costAmt = c * s;
    const mv = p * s;
    const sellFee = brokerFee(mv);
    const tax = sellTax(mv, code);
    // 成本價已含買進費 → 只再估賣出費＋證交稅
    const v = mv - costAmt - sellFee - tax;
    const tip = "預估淨損益 " + Math.round(v).toLocaleString("zh-Hant") + " 元\n" +
      "（成本已含買進費，未重扣）\n" +
      "賣出(估)手續費 " + sellFee.toLocaleString("zh-Hant") + "\n" +
      "證交稅 " + tax.toLocaleString("zh-Hant") + "\n" +
      "成本 " + (Math.round(c * 100) / 100) + " · " +
      (s >= 1000 ? (s / 1000) + " 張" : s + " 股");
    return {
      text: (v > 0 ? "+" : "") + Math.round(v).toLocaleString("zh-Hant"),
      cls: v > 0 ? "up" : v < 0 ? "down" : "",
      value: v,
      tip: tip
    };
  }

  function paintWatchPnl(idx) {
    const box = $("watch-list");
    if (!box || isWatchMini()) return;
    const row = box.querySelector('[data-watch-row="' + idx + '"]');
    const item = book.watch[idx];
    if (!row || !item) return;
    const price = Number(row.getAttribute("data-price"));
    const pnl = watchPnl(price, item.cost, item.shares, item.code, item);
    const cell = row.querySelector("[data-watch-pnl]");
    if (!cell) return;
    cell.className = "watch-num watch-col-pnl" + (pnl.cls ? " " + pnl.cls : "");
    cell.textContent = pnl.text;
    if (pnl.tip) cell.title = pnl.tip;
    else cell.removeAttribute("title");
  }

  function paintWatchTotal() {
    const el = $("watch-total-pnl");
    if (!el) return;
    syncWatchPnlUi();
    if (!isWatchShowPnl()) return;
    const box = $("watch-list");
    if (!book.watch.length) {
      el.className = "";
      el.textContent = "—";
      return;
    }
    let sum = 0;
    let n = 0;
    let usedFubon = 0;
    book.watch.forEach(function (item, idx) {
      const row = box && box.querySelector('[data-watch-row="' + idx + '"]');
      const price = row ? Number(row.getAttribute("data-price")) : NaN;
      const pnl = watchPnl(price, item.cost, item.shares, item.code, item);
      if (pnl.value == null || !isFinite(pnl.value)) return;
      sum += pnl.value;
      n += 1;
      if (item && (item.fubonPnl != null || item.pnl != null) && isFinite(Number(item.fubonPnl != null ? item.fubonPnl : item.pnl))) {
        usedFubon += 1;
      }
    });
    const hint = $("watch-total-hint");
    if (hint) {
      hint.textContent = usedFubon > 0 && usedFubon === n
        ? "富邦未實現損益"
        : (usedFubon > 0 ? "富邦＋預估（賣出費・稅）" : "預估已扣賣出費・證交稅");
    }
    if (!n) {
      el.className = "";
      el.textContent = "—";
      return;
    }
    el.className = sum > 0 ? "up" : sum < 0 ? "down" : "";
    el.textContent = (sum > 0 ? "+" : "") + Math.round(sum).toLocaleString("zh-Hant");
  }

  function watchLabel(item) {
    const name = M.preferTwName
      ? M.preferTwName(item.name, "", item.code)
      : twName(item.name || "");
    item.name = name;
    return name + (item.code || "");
  }

  function watchNetBarHtml(idx) {
    return '<span class="watch-net-bar" data-watch-netbar="' + idx +
      '" hidden title="三大法人買賣超"><i class="buy"></i><i class="sell"></i></span>';
  }

  function watchMiniNameHtml(item) {
    const name = M.preferTwName
      ? M.preferTwName(item.name, "", item.code)
      : twName(item.name || "");
    const title = name || String(item.code || "");
    return '<span class="watch-mini-title">' + esc(title) + "</span>" +
      '<span class="watch-mini-state" data-watch-state-slot hidden></span>';
  }

  function paintWatchNetBar(el, row, dateLabel) {
    if (!el) return;
    const buy = row && row.instBuy != null ? Number(row.instBuy) : null;
    const sell = row && row.instSell != null ? Number(row.instSell) : null;
    const net = row && row.instNet != null
      ? Number(row.instNet)
      : (row ? ((row.foreignNet || 0) + (row.trustNet || 0) + (row.dealerNet || 0)) : null);
    let buyPct = 50;
    if (buy != null && sell != null && buy + sell > 0) {
      buyPct = buy / (buy + sell) * 100;
    } else if (net != null && isFinite(net)) {
      // 僅有買賣超時：以淨額推估偏向（±5000 張≈拉滿）
      const lots = net / 1000;
      const skew = Math.max(-0.45, Math.min(0.45, lots / 5000));
      buyPct = 50 + skew * 100;
    } else {
      el.hidden = true;
      el.removeAttribute("title");
      return;
    }
    buyPct = Math.max(4, Math.min(96, buyPct));
    const sellPct = 100 - buyPct;
    const buyEl = el.querySelector("i.buy");
    const sellEl = el.querySelector("i.sell");
    if (buyEl) buyEl.style.width = buyPct.toFixed(1) + "%";
    if (sellEl) sellEl.style.width = sellPct.toFixed(1) + "%";
    el.hidden = false;
    const buyLots = buy != null ? Math.round(buy / 1000) : null;
    const sellLots = sell != null ? Math.round(sell / 1000) : null;
    const netLots = net != null ? Math.round(net / 1000) : null;
    el.title = "三大法人買賣超" + (dateLabel ? " " + dateLabel : "") +
      (buyLots != null && sellLots != null
        ? ("｜買 " + buyLots.toLocaleString("zh-Hant") + "／賣 " + sellLots.toLocaleString("zh-Hant") + " 張")
        : "") +
      (netLots != null ? ("｜淨 " + (netLots > 0 ? "+" : "") + netLots.toLocaleString("zh-Hant") + " 張") : "");
  }

  function paintWatchSessionTags(box, quotes, levels) {
    if (!box || !M.watchSessionDiagnose) return;
    const qRows = quotes || watchLastQuotes || [];
    const lvRows = levels || watchLastLevels || [];
    const mini = isWatchMini();
    book.watch.forEach(function (item, idx) {
      const row = box.querySelector('[data-watch-row="' + idx + '"]');
      if (!row) return;
      let el = row.querySelector("[data-watch-diag]");
      if (!el) {
        const slot = row.querySelector("[data-watch-diag-slot]");
        if (slot) {
          slot.setAttribute("data-watch-diag", String(idx));
          slot.removeAttribute("data-watch-diag-slot");
          el = slot;
        }
      }
      let stateEl = row.querySelector("[data-watch-state]");
      if (!stateEl) {
        const st = row.querySelector("[data-watch-state-slot]");
        if (st) {
          st.setAttribute("data-watch-state", String(idx));
          st.removeAttribute("data-watch-state-slot");
          stateEl = st;
        }
      }
      let opsEl = row.querySelector("[data-watch-ops]");
      const cost = item.cost != null && item.cost !== "" ? Number(item.cost) : null;
      const diag = M.watchSessionDiagnose(qRows[idx], lvRows[idx], {
        cost: cost != null && isFinite(cost) && cost > 0 ? cost : null
      });
      if (!diag || !diag.ok) {
        if (el) {
          el.hidden = true;
          el.textContent = "";
          el.className = "watch-diag";
          el.removeAttribute("title");
        }
        if (stateEl) {
          stateEl.hidden = true;
          stateEl.textContent = "";
        }
        if (opsEl) {
          opsEl.hidden = true;
          opsEl.innerHTML = "";
        }
        return;
      }
      const tone = diag.stateTone === "up" ? "up" : diag.stateTone === "down" ? "down" : "";
      const tip = [
        diag.stateLabel,
        diag.buyLevel != null ? ("試買 " + fmt(diag.buyLevel)) : "",
        diag.sellLevel != null ? ("減碼 " + fmt(diag.sellLevel)) : "",
        diag.stopPoint != null ? ("停損 " + fmt(diag.stopPoint)) : "",
        diag.cost != null ? ("成本 " + fmt(diag.cost)) : ""
      ].filter(Boolean).join(" · ");
      if (el) {
        el.hidden = false;
        el.className = "watch-diag" + (tone ? " " + tone : "");
        el.textContent = diag.stateLabel;
        el.title = tip;
      }
      if (stateEl) {
        stateEl.hidden = false;
        stateEl.textContent = diag.stateLabel;
        stateEl.className = "watch-mini-state" + (tone ? " " + tone : "");
      }
      if (opsEl) {
        opsEl.hidden = false;
        opsEl.innerHTML =
          '<span class="watch-diag' + (tone ? " " + tone : "") + '">' + esc(diag.stateLabel) + "</span>" +
          sessionOpsSummaryHtml(diag);
        opsEl.title = tip;
      } else if (mini && el) {
        // 舊結構後援：把買賣停寫在狀態列後
        el.innerHTML = esc(diag.stateLabel);
      }
    });
  }

  function watchLimitFlashSide(m) {
    if (!m || !(m.price > 0)) return "";
    const px = Number(m.price);
    const up = m.limitUp != null ? Number(m.limitUp) : null;
    const down = m.limitDown != null ? Number(m.limitDown) : null;
    const tolUp = up > 0 ? Math.max(0.01, up * 0.0008) : 0;
    const tolDn = down > 0 ? Math.max(0.01, down * 0.0008) : 0;
    if (up > 0 && px >= up - tolUp) return "up";
    if (down > 0 && px <= down + tolDn) return "down";
    // 無漲跌停價時：台股常見約 ±10% 板（含部分特殊股接近）
    if (m.pct != null && isFinite(m.pct)) {
      if (m.pct >= 9.5) return "up";
      if (m.pct <= -9.5) return "down";
    }
    return "";
  }

  function applyWatchLimitFlash(row, m) {
    if (!row) return;
    row.classList.remove("limit-up-flash", "limit-down-flash");
    const side = watchLimitFlashSide(m);
    if (side === "up") row.classList.add("limit-up-flash");
    else if (side === "down") row.classList.add("limit-down-flash");
    row.setAttribute("data-limit", side || "");
  }

  /** 商品名稱依欄寬自動縮字，避免 … 截斷；過長再換行全顯示 */
  function fitOneWatchName(el) {
    if (!el || el.closest(".watch-mini-name")) return;
    const maxPx = 18;
    const minPx = 11;
    el.style.whiteSpace = "nowrap";
    el.style.wordBreak = "";
    el.style.overflow = "visible";
    el.style.fontSize = maxPx + "px";
    if (!(el.clientWidth > 0)) return;
    if (el.scrollWidth <= el.clientWidth + 1) {
      el.style.fontSize = "";
      return;
    }
    let lo = minPx;
    let hi = maxPx;
    let best = minPx;
    while (hi - lo > 0.35) {
      const mid = (lo + hi) / 2;
      el.style.fontSize = mid + "px";
      if (el.scrollWidth <= el.clientWidth + 1) {
        best = mid;
        lo = mid;
      } else {
        hi = mid;
      }
    }
    el.style.fontSize = best + "px";
    if (el.scrollWidth > el.clientWidth + 1) {
      el.style.whiteSpace = "normal";
      el.style.wordBreak = "break-all";
      el.style.fontSize = minPx + "px";
    }
  }

  function fitWatchNameFonts(box) {
    box = box || $("watch-list");
    if (!box || isWatchMini()) return;
    box.querySelectorAll(".watch-link > [data-watch-name]").forEach(fitOneWatchName);
  }

  function applyWatchQuoteRow(box, m, idx) {
    const item = book.watch[idx];
    const row = box.querySelector('[data-watch-row="' + idx + '"]');
    if (!row || !item) return;
    // 只在缺中文名時才補名稱，绝不让 Yahoo 英文覆写
    const nextName = M.preferTwName
      ? M.preferTwName(item.name, m && m.name, item.code)
      : twName(item.name || (m && m.name) || "");
    if (nextName && nextName !== item.name) {
      item.name = nextName;
      const btn = row.querySelector("[data-open-watch]");
      const nameEl = row.querySelector("[data-watch-name]");
      const label = nextName + (item.code || "");
      if (btn && !nameEl) btn.textContent = label;
      if (nameEl) {
        if (isWatchMini()) nameEl.innerHTML = watchMiniNameHtml(item);
        else {
          nameEl.textContent = nextName || item.code || "";
          fitOneWatchName(nameEl);
        }
      }
    }
    const priceCell = row.querySelector("[data-watch-price]");
    const chgCell = row.querySelector("[data-watch-chg]");
    const pctCell = row.querySelector("[data-watch-pct]");
    if (priceCell) {
      const miniPx = isWatchMini() ? " watch-mini-px" : "";
      priceCell.title = m && Number(m.asOf) > 0 ? "報價時間：" + new Date(Number(m.asOf)).toLocaleString("zh-TW", { timeZone: "Asia/Taipei" }) + " · " + (m.source || "") : "尚未取得報價時間";
      if (m && m.price != null && isFinite(m.price)) {
        let chg = m.change;
        if ((chg == null || !isFinite(chg)) && m.pct != null && isFinite(m.pct) && m.pct !== -100) {
          chg = m.price - m.price / (1 + m.pct / 100);
        }
        const tone = chg != null && isFinite(chg) ? chg : (m.pct || 0);
        const cls = pctClass(tone);
        priceCell.className = "watch-px watch-num" + miniPx + " " + cls;
        if (isWatchMini()) {
          const chgTxt = chg != null && isFinite(chg) ? signedPx(chg) : "";
          priceCell.innerHTML = fmtPx(m.price) +
            (chgTxt ? '<small class="' + cls + '">' + chgTxt + "</small>" : "");
        } else {
          priceCell.textContent = fmtPx(m.price);
        }
        if (chgCell) {
          chgCell.className = "watch-num watch-col-chg " + cls;
          chgCell.textContent = chg != null && isFinite(chg) ? signedPx(chg) : "—";
        }
        if (pctCell) {
          pctCell.className = "watch-num watch-col-pct " + cls;
          pctCell.textContent = m.pct != null && isFinite(m.pct)
            ? Math.abs(m.pct).toFixed(2) + "%"
            : "—";
        }
        row.setAttribute("data-price", String(m.price));
        applyWatchLimitFlash(row, m);
      } else {
        priceCell.className = "watch-px watch-num" + miniPx;
        priceCell.textContent = "—";
        if (chgCell) { chgCell.className = "watch-num watch-col-chg"; chgCell.textContent = "—"; }
        if (pctCell) { pctCell.className = "watch-num watch-col-pct"; pctCell.textContent = "—"; }
        row.setAttribute("data-price", "");
        applyWatchLimitFlash(row, null);
      }
    } else {
      applyWatchLimitFlash(row, m && m.price > 0 ? m : null);
    }
    if (!isWatchMini()) paintWatchPnl(idx);
  }

  function withWatchTimeout(promise, ms, fallback) {
    return new Promise(function (resolve) {
      let done = false;
      const timer = setTimeout(function () {
        if (done) return;
        done = true;
        resolve(fallback);
      }, ms);
      Promise.resolve(promise).then(function (value) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve(value);
      }, function () {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve(fallback);
      });
    });
  }

  function watchCodeOf(item) {
    if (!item) return "";
    const c = String(item.code || "").trim().toUpperCase();
    if (c) return c;
    const sec = String(item.secid || "");
    const m = sec.match(/(?:^|[._])(\d{4,6})(?:\.|$)/i) || sec.match(/(\d{4,6})/);
    return m ? String(m[1]).toUpperCase() : "";
  }

  function allWatchUniverseItems() {
    flushWatchToGroup();
    return mergeAllWatchItems(book.watchGroups || []);
  }

  function rememberWatchQuoteForItem(item, m) {
    const code = watchCodeOf(item);
    const good = m && m.price != null && isFinite(m.price) && Number(m.price) > 0;
    if (good) {
      const previous = code && watchQuoteCache[code];
      if (previous && Number(previous.asOf) > 0 && Number(m.asOf) > 0 && Number(m.asOf) < Number(previous.asOf)) return previous;
      if (code) watchQuoteCache[code] = m;
      return m;
    }
    if (code && watchQuoteCache[code]) return watchQuoteCache[code];
    return m;
  }

  function rememberWatchQuote(idx, m) {
    return rememberWatchQuoteForItem(book.watch[idx], m);
  }

  function rememberWatchLevelsForUniverse(universe, levels) {
    (universe || []).forEach(function (item, i) {
      const code = watchCodeOf(item);
      if (!code || !levels || !levels[i]) return;
      watchLevelsCache[code] = levels[i];
    });
  }

  function levelsForCurrentWatch() {
    return book.watch.map(function (item) {
      const code = watchCodeOf(item);
      return (code && watchLevelsCache[code]) || { breakout: null, support: null };
    });
  }

  function watchQuotesFromCache() {
    return book.watch.map(function (item, idx) {
      const code = watchCodeOf(item);
      return (code && watchQuoteCache[code]) || watchLastQuotes[idx] || null;
    });
  }

  function paintCurrentWatchFromCache(box) {
    if (!box) box = $("watch-list");
    if (!box || !book.watch.length) return false;
    watchLastQuotes = watchQuotesFromCache();
    watchLastLevels = levelsForCurrentWatch();
    return applyCachedWatchQuotes(box);
  }

  function applyCachedWatchQuotes(box) {
    if (!box || !book.watch.length) return false;
    let any = false;
    book.watch.forEach(function (item, idx) {
      const code = watchCodeOf(item);
      const m = (code && watchQuoteCache[code]) || watchLastQuotes[idx] || null;
      if (m && m.price != null && isFinite(m.price) && Number(m.price) > 0) {
        applyWatchQuoteRow(box, m, idx);
        any = true;
      }
    });
    const levels = levelsForCurrentWatch();
    watchLastLevels = levels;
    if (!isWatchMini()) paintWatchLevelRows(box, levels);
    if (watchLastChips) paintWatchChipRows(box, watchLastChips);
    if (any) {
      paintWatchSessionTags(box, watchQuotesFromCache(), levels);
      paintWatchTotal();
    }
    return any;
  }

  const watchMarginLoads = new WeakSet();

  async function refreshWatchMargins(box) {
    const table = box && box.querySelector(".watch-table");
    if (!table || watchMarginLoads.has(table)) return;
    watchMarginLoads.add(table);
    const items = book.watch.slice();
    try {
      for (let start = 0; start < items.length && table.isConnected; start += 4) {
        await Promise.all(items.slice(start, start + 4).map(async function (item, offset) {
          const code = watchCodeOf(item);
          if (!/^\d{4,6}[A-Z]?$/.test(code)) return;
          const data = await C.watchMargin(code);
          if (!table.isConnected) return;
          const row = table.rows[start + offset + 1];
          const rate = row.querySelector("[data-watch-margin-rate]");
          const balance = row.querySelector("[data-watch-margin-balance]");
          rate.textContent = data && data.rate != null ? data.rate.toFixed(1) + "%" : "—";
          rate.title = data && data.rate != null ? data.date + " · FinMind 估算" : "未取得融資維持率估算";
          balance.textContent = data && data.balance != null ? data.balance.toLocaleString("zh-Hant") + "張" : "—";
          balance.title = data && data.balance != null ? data.date + " · 融資餘額" : "未取得融資餘額";
        }));
      }
    } finally {
      watchMarginLoads.delete(table);
    }
  }

  /** 背景一次抓齊所有群組個股；切群組只吃快取。大量新股時分段抓、邊抓邊畫。 */
  async function refreshWatchUniverse(opts) {
    opts = opts || {};
    const universe = allWatchUniverseItems();
    if (!universe.length) return null;
    if (watchUniverseBusy && !opts.force) return null;
    if (opts.paint !== false && state.view === "watch") {
      refreshWatchMargins($("watch-list")).catch(function () { /* ignore */ });
    }
    watchUniverseBusy = true;
    const gen = ++watchUniverseGen;
    const CHUNK = 12;
    try {
      prefetchCorePacks().catch(function () { /* ignore */ });
      const rows = new Array(universe.length);
      for (let i = 0; i < universe.length; i += CHUNK) {
        if (gen !== watchUniverseGen) return null;
        const slice = universe.slice(i, i + CHUNK);
        const part = await withWatchTimeout(M.watchBoard(slice), 14000, null);
        if (gen !== watchUniverseGen) return null;
        if (part && part.length) {
          slice.forEach(function (item, j) {
            rows[i + j] = part[j];
            rememberWatchQuoteForItem(item, part[j]);
          });
          if (opts.paint !== false && state.view === "watch") {
            const box = $("watch-list");
            if (box) paintCurrentWatchFromCache(box);
          }
        }
      }
      if (!preferLiveQuotesAndTape()) {
        withWatchTimeout(M.watchLevels ? M.watchLevels(universe) : Promise.resolve(null), 28000, null)
          .then(function (levels) {
            if (gen !== watchUniverseGen || !levels) return;
            rememberWatchLevelsForUniverse(universe, levels);
            if (opts.paint !== false && state.view === "watch") {
              const box = $("watch-list");
              if (box) paintCurrentWatchFromCache(box);
            }
          });
        withWatchTimeout(M.watchChips ? M.watchChips(universe) : Promise.resolve(null), 20000, null)
          .then(function (chips) {
            if (gen !== watchUniverseGen || !chips) return;
            watchLastChips = chips;
            if (opts.paint !== false && state.view === "watch") {
              const box = $("watch-list");
              if (box) paintWatchChipRows(box, chips);
            }
          });
      }
      // 足跡：對全宇宙缺的補抓（顯示仍依目前群組）
      if (opts.tape !== false) {
        const box = $("watch-list");
        if (box && !isWatchMini()) {
          runTapeJudgeIfDue(true);
        }
      }
      watchUniverseAt = Date.now();
      if (opts.paint !== false && state.view === "watch") {
        const box = $("watch-list");
        if (box) {
          paintCurrentWatchFromCache(box);
          const quotes = watchQuotesFromCache();
          checkWatchAlertsFromRows(book.watch, quotes);
        }
      }
      return { universe: universe, rows: rows };
    } finally {
      if (gen === watchUniverseGen) watchUniverseBusy = false;
    }
  }

  function holdingsQuoteOn() {
    if (document.hidden || state.view !== "watch") return false;
    if (!isFubonHoldingsGroup(activeWatchGroup())) return false;
    if (!book.watch || book.watch.length < 1 || book.watch.length > 16) return false;
    const open = isTwMarketOpen();
    const misForce = M && M.isMisForceWindow && M.isMisForceWindow();
    return !!(open || misForce);
  }

  function syncHoldingsQuoteClock() {
    if (!holdingsQuoteOn()) {
      if (holdingsQuoteTimer) {
        clearInterval(holdingsQuoteTimer);
        holdingsQuoteTimer = 0;
      }
      return;
    }
    if (holdingsQuoteTimer) return;
    holdingsQuoteTimer = setInterval(function () {
      paintHoldingsQuotesFast();
    }, 1000);
    paintHoldingsQuotesFast();
  }

  async function paintHoldingsQuotesFast() {
    if (!holdingsQuoteOn() || holdingsQuoteBusy || !M || !M.holdingsQuotesFast) return;
    const box = $("watch-list");
    if (!box) return;
    const codes = book.watch.map(function (item) {
      return String((item && item.code) || "").trim().toUpperCase();
    }).filter(Boolean);
    if (!codes.length) return;
    holdingsQuoteBusy = true;
    try {
      const board = await M.holdingsQuotesFast(codes);
      if (!board) return;
      book.watch.forEach(function (item) {
        const code = String((item && item.code) || "").trim().toUpperCase();
        const q = code && board[code];
        if (q && q.price > 0) rememberWatchQuoteForItem(item, q);
      });
      paintCurrentWatchFromCache(box);
    } catch (err) { /* 下一秒再試 */ }
    finally {
      holdingsQuoteBusy = false;
    }
  }

  // 先畫快取 → 先補目前群組報價（快）→ 再背景刷新全宇宙
  async function paintWatchQuotes() {
    const box = $("watch-list");
    if (!box || !book.watch.length) return;
    if (!box.querySelector("[data-watch-row]")) {
      renderWatch(true);
      return;
    }
    if (holdingsQuoteOn()) {
      paintCurrentWatchFromCache(box);
      syncHoldingsQuoteClock();
      await paintHoldingsQuotesFast();
      return;
    }
    paintCurrentWatchFromCache(box);
    try {
      const CHUNK = 12;
      for (let i = 0; i < book.watch.length; i += CHUNK) {
        const slice = book.watch.slice(i, i + CHUNK);
        const quick = await withWatchTimeout(M.watchBoard(slice), 12000, null);
        if (quick && quick.length) {
          slice.forEach(function (item, j) {
            rememberWatchQuoteForItem(item, quick[j]);
          });
          paintCurrentWatchFromCache(box);
        }
      }
    } catch (errQuick) { /* ignore */ }
    await refreshWatchUniverse({ paint: true, force: true });
  }

  function renderWatchMini(box) {
    box.innerHTML = '<div class="watch-mini-grid">' + book.watch.map(function (item, idx) {
      if (item.market) item.market = twName(item.market);
      const tip = watchLabel(item);
      return '<button type="button" class="watch-mini-card" data-watch-row="' + idx +
        '" data-open-watch="' + idx + '" data-price="" title="長按可調整／刪除 · ' + esc(tip) + '">' +
        '<span class="watch-mini-main">' +
        '<span class="watch-mini-top">' +
        '<span class="watch-mini-name" data-watch-name="' + idx + '">' + watchMiniNameHtml(item) + "</span>" +
        "</span>" +
        watchNetBarHtml(idx) +
        '<span class="watch-mini-ops" data-watch-ops="' + idx + '" hidden></span>' +
        "</span>" +
        '<span class="watch-px watch-num watch-mini-px" data-watch-price="' + idx + '"><span class="note">…</span></span>' +
        "</button>";
    }).join("") + "</div>";
  }

  function tapeActionShort(action) {
    if (!action || !action.action) return null;
    const a = String(action.action);
    const why = (action.reasons && action.reasons[0]) || "";
    const asOf = action.asOf ? ("截至 " + action.asOf + " ") : "";
    const px = action.price != null ? ("現價約 " + fmtPx(action.price) + " ") : "";
    const title = asOf + px + "→ " + a + (why ? "；" + why : "") +
      "（足跡規則試算，非投資建議）";
    if (/勿追|偏賣/.test(a)) return { text: "勿追", tone: "down", title: title };
    if (/偏空/.test(a)) return { text: "偏空", tone: "down", title: title };
    if (/偏買|可留意/.test(a)) return { text: "可買", tone: "up", title: title };
    if (/偏多/.test(a)) return { text: "偏多", tone: "up", title: title };
    return { text: "觀望", tone: "", title: title };
  }

  function hintFromTapeTicks(ticks, ctx) {
    if (!M || !M.analyzeTapeActors || !ticks || ticks.length < 4) return null;
    const pack = M.analyzeTapeActors(ticks, ctx || {});
    if (!pack || !pack.ok || !pack.brief || !pack.brief.action) return null;
    return tapeActionShort(pack.brief.action.current || pack.brief.action.at1000);
  }

  function paintWatchTapeCell(el, hint) {
    if (!el) return;
    if (!hint) {
      el.className = "watch-tape-chip";
      el.textContent = "—";
      el.title = "尚無足夠分時足跡";
      return;
    }
    el.className = "watch-tape-chip" + (hint.tone ? " " + hint.tone : "");
    el.textContent = hint.text || "—";
    el.title = hint.title || "";
  }

  function applyWatchTapeCacheToBox(box) {
    if (!box) return;
    book.watch.forEach(function (item, idx) {
      const el = box.querySelector('[data-watch-tape="' + idx + '"]');
      if (!el) return;
      const code = String(item && item.code || "").toUpperCase();
      const hit = code && watchTapeCache[code];
      if (hit && hit.hint) paintWatchTapeCell(el, hit.hint);
      else if (hit && hit.busy) {
        el.className = "watch-tape-chip note";
        el.textContent = "…";
        el.title = "讀取足跡中";
      } else if (!hit) {
        el.className = "watch-tape-chip note";
        el.textContent = "…";
        el.title = "讀取足跡中";
      } else {
        paintWatchTapeCell(el, null);
      }
    });
  }

  async function refreshWatchTapeHints(box, gen) {
    if (!box || !M || !book.watch.length) return;
    const myGen = gen != null ? gen : ++watchTapeHintGen;
    const focusCode = state.stock && state.stock.code
      ? String(state.stock.code).toUpperCase() : "";
    const now = Date.now();
    const TTL = TAPE_JUDGE_INTERVAL_MS;
    const slot = tapeJudgeSlotKey() || ("off|" + taipeiDay());

    // 當前個股盤中足跡優先
    if (focusCode && stockLiveTape && stockLiveTape.length >= 4) {
      const hint = hintFromTapeTicks(stockLiveTape, {
        price: state.stock && state.stock.price,
        pct: state.stock && state.stock.pct
      });
      watchTapeCache[focusCode] = { at: now, hint: hint, slot: slot };
    }

    // 一次撈 live 內嵌 tapes（若有）
    try {
      const LB = window.SJLiveBridge;
      let live = null;
      if (LB && LB.readFubonLive && ((LB.isOnline && LB.isOnline() === true) ||
          (LB.canReach && LB.canReach()))) {
        live = await LB.readFubonLive();
      }
      if (!live && window.SJDrive && SJDrive.readFubonLive && SJDrive.account && SJDrive.account()) {
        live = await SJDrive.readFubonLive();
      }
      if (live) {
        const embed = function (id, tape) {
          if (!id || !tape || !Array.isArray(tape.ticks) || tape.ticks.length < 4) return;
          if (watchTapeCache[id] && tapeJudgeFresh(watchTapeCache[id].at, now) && watchTapeCache[id].hint) return;
          const hint = hintFromTapeTicks(tape.ticks, {});
          watchTapeCache[id] = { at: now, hint: hint, slot: slot };
        };
        if (live.focusTape) {
          embed(String(live.focus || live.focusTape.code || "").toUpperCase(), live.focusTape);
        }
        if (live.tapes && typeof live.tapes === "object") {
          Object.keys(live.tapes).forEach(function (k) {
            embed(String(k).toUpperCase(), live.tapes[k]);
          });
        }
      }
    } catch (err) { /* ignore */ }

    if (myGen !== watchTapeHintGen) return;
    applyWatchTapeCacheToBox(box);

    const FAIL_TTL = isTapeJudgeWindow() ? 60_000 : 12_000;
    const need = [];
    // 背景補全「所有群組」足跡；畫面上只顯示目前群組
    const universe = allWatchUniverseItems();
    const currentCodes = Object.create(null);
    book.watch.forEach(function (item) {
      const code = String(item && item.code || "").toUpperCase();
      if (code) currentCodes[code] = true;
    });
    universe.forEach(function (item) {
      const code = String(item && item.code || "").toUpperCase();
      if (!code) return;
      const hit = watchTapeCache[code];
      // 有判讀且未過期才跳過；空結果只短鎖，休市可再試 Bridge／Drive
      if (hit && hit.hint && tapeJudgeFresh(hit.at, now)) return;
      if (hit && !hit.hint && hit.at && (now - hit.at) < FAIL_TTL) return;
      if (need.indexOf(code) < 0) need.push(code);
    });
    // 目前群組／焦點先抓
    need.sort(function (a, b) {
      if (a === focusCode) return -1;
      if (b === focusCode) return 1;
      const ac = currentCodes[a] ? 0 : 1;
      const bc = currentCodes[b] ? 0 : 1;
      return ac - bc;
    });
    const queue = need.slice(0, isTapeJudgeWindow() ? 12 : Math.max(60, universe.length));
    queue.forEach(function (code) {
      const prev = watchTapeCache[code] || { at: 0, hint: null };
      watchTapeCache[code] = { at: prev.at, hint: prev.hint, slot: prev.slot, busy: true };
    });
    applyWatchTapeCacheToBox(box);

    let cursor = 0;
    const workers = [];
    const CONC = isTapeJudgeWindow() ? 3 : 5;
    async function worker() {
      while (cursor < queue.length) {
        if (myGen !== watchTapeHintGen) {
          clearWatchTapeBusyFlags();
          return;
        }
        const i = cursor++;
        const code = queue[i];
        let tape = null;
        try {
          if (M.fetchFubonTapeFromDrive) tape = await M.fetchFubonTapeFromDrive(code);
        } catch (err) { tape = null; }
        if (myGen !== watchTapeHintGen) {
          clearWatchTapeBusyFlags();
          return;
        }
        const hint = tape && tape.ticks ? hintFromTapeTicks(tape.ticks, {}) : null;
        watchTapeCache[code] = { at: Date.now(), hint: hint, slot: slot, busy: false };
        if (box.isConnected) {
          book.watch.forEach(function (item, idx) {
            if (String(item && item.code || "").toUpperCase() !== code) return;
            paintWatchTapeCell(box.querySelector('[data-watch-tape="' + idx + '"]'), hint);
          });
        }
      }
    }
    for (let w = 0; w < CONC; w++) workers.push(worker());
    await Promise.all(workers);
  }

  function renderWatchFull(box) {
    function th(cls, key, label, aria) {
      return '<th class="' + (cls || "") + ' watch-th-help" data-col-help="' + key +
        '" title="長壓看說明"' + (aria ? ' aria-label="' + esc(aria) + '"' : "") + ">" +
        esc(label) + "</th>";
    }
    box.innerHTML = '<div class="watch-table-wrap"><table class="watch-table"><thead><tr>' +
      th("watch-pin", "name", "商品") +
      th("watch-col-price", "price", "成交") +
      th("watch-col-chg", "chg", "漲跌") +
      th("watch-col-tape", "tape", "足跡") +
      th("watch-col-pct", "pct", "幅度") +
      th("watch-col-margin", "marginRate", "融資維持率（估）") +
      th("watch-col-margin", "marginBalance", "融資餘額") +
      th("watch-col-pnl", "pnl", "損益") +
      th("watch-col-lamp", "lamp", "動向") +
      th("", "foreign", "外資") +
      th("", "trust", "投信") +
      th("", "dealer", "自營商") +
      th("", "brk", "突破") +
      th("", "sup", "支撐") +
      th("watch-col-cost", "cost", "買價") +
      th("watch-col-shares", "shares", "股數") +
      th("watch-col-del", "del", "", "移除") +
      th("", "notify", "通知") +
      "</tr></thead><tbody>" + book.watch.map(function (item, idx) {
        const shares = item.shares == null ? "" : item.shares;
        const cost = item.cost == null ? "" : item.cost;
        normalizeNotify(item);
        const mode = notifyModeOf(item);
        const meta = NOTIFY_MODES[mode];
        const val = notifyValOf(item);
        const valText = val == null ? "" : String(val);
        if (item.market) item.market = twName(item.market);
        const label = watchLabel(item);
        const nameOnly = (item.name || item.code || "").trim() || label;
        const modeOpts = Object.keys(NOTIFY_MODES).map(function (key) {
          return '<option value="' + key + '"' + (key === mode ? " selected" : "") + ">" +
            NOTIFY_MODES[key].label + "</option>";
        }).join("");
        return '<tr data-watch-row="' + idx + '" data-open-watch="' + idx +
          '" data-price="" title="點整列進個股 · 長按名稱可調整／刪除">' +
          '<td class="watch-name watch-pin">' +
          '<button type="button" class="watch-link" data-open-watch="' + idx +
          '" title="長按可調整／刪除 · ' + esc(label) + '">' +
          '<span data-watch-name="' + idx + '">' + esc(nameOnly) + "</span>" +
          '<span class="watch-diag" data-watch-diag="' + idx + '" hidden></span></button>' +
          watchNetBarHtml(idx) +
          (item.code
            ? '<span class="watch-code" data-watch-code="' + idx + '">' + esc(String(item.code)) + "</span>"
            : "") +
          "</td>" +
          '<td class="watch-col-price">' +
          '<div class="watch-px watch-num" data-watch-price="' + idx + '"><span class="note">…</span></div></td>' +
          '<td class="watch-num watch-col-chg" data-watch-chg="' + idx + '">—</td>' +
          '<td class="watch-num watch-col-tape"><span class="watch-tape-chip" data-watch-tape="' +
          idx + '" title="分時足跡判讀">…</span></td>' +
          '<td class="watch-num watch-col-pct" data-watch-pct="' + idx + '">—</td>' +
          '<td class="watch-num watch-col-margin" data-watch-margin-rate>—</td>' +
          '<td class="watch-num watch-col-margin" data-watch-margin-balance>—</td>' +
          '<td class="watch-num watch-col-pnl" data-watch-pnl="' + idx + '">—</td>' +
          '<td class="watch-num watch-col-lamp"><span class="watch-lamp-chip" data-watch-lamp="' +
          idx + '">—</span></td>' +
          '<td class="watch-num watch-col-chip" data-watch-foreign="' + idx + '">—</td>' +
          '<td class="watch-num watch-col-chip" data-watch-trust="' + idx + '">—</td>' +
          '<td class="watch-num watch-col-chip" data-watch-dealer="' + idx + '">—</td>' +
          '<td class="watch-num watch-col-lv"><span class="watch-lv watch-lv-brk" data-watch-brk="' + idx +
          '"></span></td>' +
          '<td class="watch-num watch-col-lv"><span class="watch-lv watch-lv-sup" data-watch-sup="' + idx +
          '"></span></td>' +
          '<td class="watch-col-cost"><input class="watch-input" data-watch-cost="' + idx +
          '" inputmode="decimal" value="' + esc(cost) + '" placeholder="—" aria-label="買價"></td>' +
          '<td class="watch-col-shares"><input class="watch-input" data-watch-shares="' + idx +
          '" inputmode="numeric" value="' + esc(shares) + '" placeholder="—" aria-label="股數"></td>' +
          '<td class="watch-col-del">' +
          (isBrokerHoldingsGroup(activeWatchGroup())
            ? '<span class="fine" title="' +
              (isKgiHoldingsGroup(activeWatchGroup()) ? "凱基庫存" : "富邦庫存") +
              '僅能由 Live Bridge 同步">同步</span>'
            : '<button type="button" class="danger" data-del-watch="' + idx + '">移除</button>') +
          "</td>" +
          '<td class="watch-alert-cell"><div class="watch-alert">' +
          '<label class="watch-alert-toggle"><input type="checkbox" data-watch-notify="' + idx + '"' +
          (item.notify ? " checked" : "") + "> 開</label>" +
          '<select class="watch-alert-mode" data-watch-notify-mode="' + idx + '" aria-label="通知條件">' +
          modeOpts + "</select>" +
          '<label class="watch-alert-val"><span data-alert-prefix="1">' + esc(meta.prefix) + "</span>" +
          '<input data-watch-notify-val="' + idx + '" inputmode="decimal" value="' + esc(valText) +
          '" placeholder="' + (mode === "pct" ? "3" : "數值") + '" aria-label="通知門檻">' +
          '<span data-alert-suffix="1">' + esc(meta.suffix || "") + "</span>" +
          "</label></div></td></tr>";
      }).join("") + "</tbody></table></div>";
  }

  function renderWatch(force, opts) {
    opts = opts || {};
    const displayOnly = !!opts.displayOnly;
    const box = $("watch-list");
    paintWatchGroups();
    if (!book.watch.length) {
      box.innerHTML = '<p class="note">這個群組還是空的。按上方「加入」用代號新增股票。</p>';
      paintWatchTotal();
      if (!displayOnly) refreshWatchUniverse({ paint: false }).catch(function () { /* ignore */ });
      return;
    }
    const mini = isWatchMini();
    // 表格／極簡卡已在且非強制重建：只刷新（全宇宙）
    if (!force && box.querySelector("[data-watch-row]") &&
        !!box.querySelector(".watch-mini-grid") === mini) {
      paintCurrentWatchFromCache(box);
      if (!mini) applyWatchTapeCacheToBox(box);
      if (!displayOnly) paintWatchQuotes();
      return;
    }
    renderWatch.gen = (renderWatch.gen || 0) + 1;
    if (mini) renderWatchMini(box);
    else {
      renderWatchFull(box);
      fitWatchNameFonts(box);
      refreshWatchMargins(box).catch(function () { /* ignore */ });
    }
    // 先套用全宇宙快取，切群組可瞬間顯示
    paintCurrentWatchFromCache(box);
    if (!mini) applyWatchTapeCacheToBox(box);
    if (displayOnly) {
      // 背景仍確保宇宙有資料（首次進頁尚未抓完時）
      if (!watchUniverseAt) {
        refreshWatchUniverse({ paint: true }).catch(function () { /* ignore */ });
      }
      return;
    }
    if (!mini && (isTapeJudgeWindow() || watchTapeHintsMissing())) {
      runTapeJudgeIfDue(true);
    }
    if (holdingsQuoteOn()) {
      syncHoldingsQuoteClock();
      paintHoldingsQuotesFast();
      return;
    }
    refreshWatchUniverse({ paint: true }).catch(function () { /* ignore */ });
  }

  function chipLotsCell(n) {
    if (n == null || !isFinite(n)) return { html: "—", cls: "" };
    const lots = Math.round(n / 1000);
    const cls = lots > 0 ? "up" : lots < 0 ? "down" : "";
    const sign = lots > 0 ? "+" : lots < 0 ? "-" : "";
    return {
      html: sign + Math.abs(lots).toLocaleString("zh-Hant") + "張",
      cls: cls
    };
  }

  function paintWatchChipRows(box, pack) {
    if (!box) return;
    const byCode = (pack && pack.byCode) || {};
    const date = pack && pack.date ? String(pack.date) : "";
    const dateLabel = date.length === 8 ? date.slice(4, 6) + "/" + date.slice(6, 8) : "";
    const titleBase = dateLabel ? "盤後法人 " + dateLabel : "盤後法人燈號（非逐筆大單）";
    book.watch.forEach(function (item, idx) {
      const lampEl = box.querySelector('[data-watch-lamp="' + idx + '"]');
      const foreignEl = box.querySelector('[data-watch-foreign="' + idx + '"]');
      const trustEl = box.querySelector('[data-watch-trust="' + idx + '"]');
      const dealerEl = box.querySelector('[data-watch-dealer="' + idx + '"]');
      const netBarEl = box.querySelector('[data-watch-netbar="' + idx + '"]');
      if (!lampEl && !foreignEl && !trustEl && !dealerEl && !netBarEl) return;
      const code = String(item && item.code || "").toUpperCase();
      const row = code && byCode[code];
      const empty = function (el) {
        if (!el) return;
        el.className = el.className.replace(/\b(up|down)\b/g, "").trim();
        el.textContent = "—";
        el.removeAttribute("title");
      };
      if (!row) {
        if (lampEl) {
          lampEl.className = "watch-lamp-chip";
          lampEl.textContent = dateLabel ? "無" : "—";
          lampEl.title = titleBase;
        }
        empty(foreignEl);
        empty(trustEl);
        empty(dealerEl);
        if (netBarEl) {
          netBarEl.hidden = true;
          netBarEl.removeAttribute("title");
        }
        return;
      }
      const net = row.instNet != null ? row.instNet : ((row.foreignNet || 0) + (row.trustNet || 0) + (row.dealerNet || 0));
      const lamp = C && C.chipTone ? C.chipTone(net, Math.max(Math.abs(net) * 8, 1)) : null;
      if (lampEl) {
        lampEl.className = "watch-lamp-chip" + (lamp && lamp.cls ? " " + lamp.cls : "");
        lampEl.textContent = lamp && lamp.label ? lamp.label : "—";
        lampEl.title = titleBase;
      }
      paintWatchNetBar(netBarEl, row, dateLabel);
      [
        [foreignEl, row.foreignNet, "外資買賣超"],
        [trustEl, row.trustNet, "投信買賣超"],
        [dealerEl, row.dealerNet, "自營買賣超"]
      ].forEach(function (pair) {
        const el = pair[0];
        if (!el) return;
        const cell = chipLotsCell(pair[1]);
        el.className = ("watch-num watch-col-chip " + cell.cls).trim();
        el.textContent = cell.html;
        el.title = pair[2] + (dateLabel ? " " + dateLabel : "");
      });
    });
  }

  function paintWatchLevelRows(box, rows) {
    if (!box) return;
    const list = rows || [];
    book.watch.forEach(function (_item, idx) {
      const lv = list[idx] || {};
      const brk = box.querySelector('[data-watch-brk="' + idx + '"]');
      const sup = box.querySelector('[data-watch-sup="' + idx + '"]');
      if (brk) {
        if (lv.breakout && lv.breakout.text) {
          brk.className = "watch-lv watch-lv-brk up";
          brk.textContent = lv.breakout.text;
          brk.title = (lv.breakout.why || "上漲突破點") + " " + lv.breakout.text;
        } else {
          brk.className = "watch-lv watch-lv-brk";
          brk.textContent = "";
          brk.removeAttribute("title");
        }
      }
      if (sup) {
        const s = lv.support;
        const label = s && (s.focusText || s.text);
        if (label) {
          sup.className = "watch-lv watch-lv-sup down";
          // 列表用單點 focusText；區間留給 title
          const short = s.focusText || String(s.text).split("–")[0];
          sup.textContent = short;
          sup.title = (s.why || "下跌支撐點") + " " + (s.text || short);
        } else {
          sup.className = "watch-lv watch-lv-sup";
          sup.textContent = "";
          sup.removeAttribute("title");
        }
      }
    });
  }

  function splitWatchQuery(raw) {
    return String(raw || "").split(/[,，、]+/).map(function (s) { return s.trim(); }).filter(Boolean);
  }

  async function resolveWatchToken(token) {
    const q = String(token || "").trim();
    if (!q) return null;
    let rows = [];
    try { rows = await M.search(q); } catch (err) { rows = []; }
    // 自選只接受台股，绝不回退到日股／美股
    const list = rows.filter(function (row) { return row.market === "台股"; });
    const key = q.toUpperCase();
    const exact = list.find(function (row) { return String(row.code || "").toUpperCase() === key; });
    return exact || list[0] || null;
  }

  function bindSearch(inputId, hitId, key, prefer) {
    let timer = 0;
    $(inputId).addEventListener("input", function () {
      clearTimeout(timer);
      const q = $(inputId).value.trim();
      timer = setTimeout(async function () {
        if (q.length < 1) { $(hitId).innerHTML = ""; return; }
        if (key === "watch") {
          const parts = splitWatchQuery(q);
          if (parts.length > 1) {
            $(hitId).innerHTML = '<p class="note">將一次加入 ' + parts.length +
              " 檔：" + esc(parts.join("、")) + "。可填共用買價／股數後按加入。</p>";
            return;
          }
        }
        try {
          let rows = await M.search(q);
          if (prefer) {
            // 有指定市場時一律硬過濾，沒有台股就顯示找不到（不要改秀日股）
            rows = rows.filter(function (row) { return row.market === prefer; });
          }
          $(hitId).innerHTML = rows.map(function (row) {
            return '<button type="button" class="hit" data-pick="' + key + '" data-secid="' + esc(row.secid) +
              '" data-code="' + esc(row.code) + '" data-name="' + esc(row.name) + '" data-market="' + esc(row.market) +
              '"><strong>' + esc(row.name) + "</strong> " + esc(row.code) + "<small>" + esc(row.market) + "</small></button>";
          }).join("") || '<p class="note">' + (prefer ? "找不到這個台股。" : "找不到美股、台股、日股或韓股。") + "</p>";
        } catch (err) {
          $(hitId).innerHTML = '<p class="note">' + esc(err.message || "搜尋失敗") + "</p>";
        }
      }, 250);
    });
  }

  function syncHolding(item) {
    if (item.shares === "" || item.shares == null) return;
    const hold = book.holdings.find(function (row) { return row.secid === item.secid; });
    if (hold) {
      hold.shares = item.shares;
      hold.cost = item.cost;
      hold.name = item.name;
      hold.code = item.code;
      hold.market = item.market;
      return;
    }
    book.holdings.push({
      secid: item.secid,
      code: item.code,
      name: item.name,
      market: item.market,
      shares: item.shares,
      cost: item.cost
    });
  }

  function savePosition(row, opts) {
    opts = opts || {};
    const silent = !!opts.silent;
    const nextCost = row.cost == null ? "" : String(row.cost).trim();
    const costOk = Number(nextCost) > 0;
    const item = {
      secid: row.secid,
      code: row.code,
      name: twName(row.name),
      market: twName(row.market || ""),
      shares: row.shares == null ? "" : String(row.shares).trim(),
      cost: costOk ? nextCost : ""
    };
    if (isWatchAllGroups()) {
      const g = preferredAddWatchGroup();
      if (!g) {
        if (!silent) flashStatus("沒有可加入的群組");
        return false;
      }
      if (!Array.isArray(g.items)) g.items = [];
      const found = g.items.find(function (entry) {
        return entry.secid === item.secid ||
          (item.code && String(entry.code || "").toUpperCase() === String(item.code).toUpperCase());
      });
      if (found) {
        found.shares = item.shares;
        if (costOk) found.cost = item.cost;
        if (item.name) found.name = item.name;
        found.code = item.code || found.code;
        found.market = item.market || found.market;
        syncHolding(found);
      } else {
        g.items.push(item);
        syncHolding(item);
      }
      loadWatchFromGroup();
      scheduleSave();
      if (!silent) {
        renderWatch(true);
        flashStatus("已加入「" + (g.name || "群組") + "」");
      }
      return true;
    }
    const found = book.watch.find(function (entry) {
      return entry.secid === item.secid ||
        (item.code && String(entry.code || "").toUpperCase() === String(item.code).toUpperCase());
    });
    if (found) {
      found.shares = item.shares;
      // JSON 沒買價時保留原本買價，不要清成空白
      if (costOk) found.cost = item.cost;
      if (item.name) found.name = item.name;
      found.code = item.code || found.code;
      found.market = item.market || found.market;
    } else book.watch.push(item);
    syncHolding(found || item);
    flushWatchToGroup();
    scheduleSave();
    if (!silent) renderWatch(true);
    return true;
  }

  function lotsText(n) {
    if (n == null || !isFinite(n)) return "—";
    const lots = n / 1000;
    const sign = lots > 0 ? "+" : "";
    return sign + lots.toFixed(0) + " 張";
  }

  function pctText(n) {
    if (n == null || !isFinite(n)) return "—";
    return n.toFixed(1) + "%";
  }

  /** 籌碼健檢 detail：數字正紅負綠（台股慣例） */
  function formatHealthDetail(detail) {
    return esc(String(detail == null ? "" : detail)).replace(/([+-]?\d[\d,]*(?:\.\d+)?)/g, function (m) {
      const n = Number(String(m).replace(/,/g, ""));
      if (!isFinite(n) || n === 0) return m;
      return '<span class="' + (n > 0 ? "up" : "down") + '">' + m + "</span>";
    });
  }

  /** 三率：本季%＋升降符號 · 上季 · 上上季 */
  function formatRateTriple(hist, trend) {
    const h = hist || [];
    const sym = trend && trend.text
      ? '<span class="' + (trend.cls || "") + '">' + esc(trend.text) + "</span>"
      : "";
    return pctText(h[0]) + sym + " · " + pctText(h[1]) + " · " + pctText(h[2]);
  }

  function healthLightsHtml(lights) {
    return (lights || []).map(function (L) {
      const cls = L.ok === true ? "mark-green" : L.ok === false ? "mark-red" : "mark-gray";
      return '<li><span class="health-dot ' + cls + '" aria-hidden="true"></span><span>' +
        esc(L.name) + "</span><strong>" + formatHealthDetail(L.detail) + "</strong></li>";
    }).join("");
  }

  function mergePriceVolume(base, tape) {
    const map = Object.create(null);
    (base && base.rows || []).forEach(function (r) {
      if (!(r.price > 0) || !(r.lots > 0)) return;
      const key = String(Math.round(r.price * 100) / 100);
      map[key] = (map[key] || 0) + r.lots;
    });
    (tape || []).forEach(function (t) {
      if (!(t.price > 0) || !(t.lots > 0)) return;
      const key = String(Math.round(t.price * 100) / 100);
      map[key] = (map[key] || 0) + t.lots;
    });
    return Object.keys(map).map(function (k) {
      return { price: Number(k), lots: Math.round(map[k] * 10) / 10 };
    }).sort(function (a, b) { return b.price - a.price; });
  }

  function copyTextToClipboard(text) {
    const s = String(text || "");
    if (!s) return Promise.reject(new Error("無內容"));
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(s);
    }
    return new Promise(function (resolve, reject) {
      try {
        const ta = document.createElement("textarea");
        ta.value = s;
        ta.setAttribute("readonly", "");
        ta.style.cssText = "position:fixed;left:-9999px;top:0";
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand("copy");
        document.body.removeChild(ta);
        if (ok) resolve();
        else reject(new Error("copy failed"));
      } catch (err) {
        reject(err);
      }
    });
  }

  /** 目前群組完整資料 → 可貼到 Google／Gemini 詢問 */
  function buildWatchGroupCopyText() {
    const g = activeWatchGroup();
    const groupName = isWatchAllGroups()
      ? "全部群組"
      : ((g && g.name) || "預設");
    const items = book.watch || [];
    const nowTw = new Intl.DateTimeFormat("zh-Hant", {
      timeZone: "Asia/Taipei",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false
    }).format(new Date());
    const twiiEl = $("twii-price");
    const twiiChg = $("twii-chg");
    const twiiLine = [
      twiiEl && twiiEl.textContent ? twiiEl.textContent.trim() : "",
      twiiChg && twiiChg.textContent ? twiiChg.textContent.trim() : ""
    ].filter(Boolean).join(" ");
    const chipBy = (watchLastChips && watchLastChips.byCode) || {};
    const chipDate = watchLastChips && watchLastChips.date
      ? String(watchLastChips.date)
      : "";
    const lines = [];
    lines.push("請依下列台股自選群組資料，幫我整理盤勢重點、相對強弱與可留意風險（僅供討論，非投資建議）：");
    lines.push("");
    lines.push("群組：" + groupName + "（共 " + items.length + " 檔）");
    lines.push("時間：" + nowTw + "（台北）");
    if (twiiLine) lines.push("加權：" + twiiLine);
    if (chipDate) {
      const d = chipDate.length === 8
        ? chipDate.slice(0, 4) + "/" + chipDate.slice(4, 6) + "/" + chipDate.slice(6, 8)
        : chipDate;
      lines.push("法人資料日：" + d);
    }
    lines.push("");
    if (!items.length) {
      lines.push("（此群組目前沒有股票）");
      return lines.join("\n");
    }
    items.forEach(function (item, idx) {
      const code = watchCodeOf(item) || String(item.code || "").toUpperCase();
      const name = (item.name || "").trim() || code || ("#" + (idx + 1));
      const q = (code && watchQuoteCache[code]) || watchLastQuotes[idx] || null;
      const lv = (code && watchLevelsCache[code]) || { breakout: null, support: null };
      const tape = code && watchTapeCache[code] && watchTapeCache[code].hint
        ? watchTapeCache[code].hint
        : null;
      const chip = code && chipBy[code] ? chipBy[code] : null;
      const px = q && q.price != null && isFinite(q.price) ? fmtPx(q.price) : "—";
      let chg = "—";
      if (q && q.change != null && isFinite(q.change)) chg = signedPx(q.change);
      else if (q && q.pct != null && isFinite(q.pct) && q.pct !== -100 && q.price > 0) {
        chg = signedPx(q.price - q.price / (1 + q.pct / 100));
      }
      const pct = q && q.pct != null && isFinite(q.pct)
        ? ((q.pct > 0 ? "+" : "") + Number(q.pct).toFixed(2) + "%")
        : "—";
      const tapeText = tape
        ? ((tape.text || "—") + (tape.title ? "（" + tape.title + "）" : ""))
        : "—";
      function netTxt(n) {
        if (n == null || !isFinite(Number(n))) return "—";
        const v = Math.round(Number(n) / 1000);
        return (v > 0 ? "+" : "") + v + "張";
      }
      let lamp = "—";
      if (chip) {
        const net = chip.instNet != null
          ? chip.instNet
          : ((chip.foreignNet || 0) + (chip.trustNet || 0) + (chip.dealerNet || 0));
        if (C && C.chipTone) {
          const t = C.chipTone(net, Math.max(Math.abs(net) * 8, 1));
          if (t && t.label) lamp = t.label;
        }
      }
      const brk = lv && lv.breakout != null && isFinite(lv.breakout) ? fmtPx(lv.breakout) : "—";
      const sup = lv && lv.support != null && isFinite(lv.support) ? fmtPx(lv.support) : "—";
      lines.push((idx + 1) + ". " + name + (code ? " " + code : ""));
      lines.push("   成交 " + px + "｜漲跌 " + chg + "｜幅度 " + pct);
      lines.push("   足跡：" + tapeText);
      lines.push("   法人動向：" + lamp +
        "｜外資 " + netTxt(chip && chip.foreignNet) +
        "｜投信 " + netTxt(chip && chip.trustNet) +
        "｜自營 " + netTxt(chip && chip.dealerNet));
      lines.push("   突破 " + brk + "／支撐 " + sup);
      if (item.cost != null && item.cost !== "" && isFinite(Number(item.cost))) {
        lines.push("   成本 " + fmtPx(Number(item.cost)) +
          (item.shares != null && item.shares !== "" ? ("｜股數 " + item.shares) : ""));
      }
      lines.push("");
    });
    lines.push("請用條列回答：1) 群組整體偏多／偏空／震盪 2) 相對強弱前幾名與理由 3) 需留意的風險或關鍵價位。");
    return lines.join("\n").trim() + "\n";
  }

  function copyWatchGroupForAsk() {
    const btn = $("watch-copy-group");
    const text = buildWatchGroupCopyText();
    return copyTextToClipboard(text).then(function () {
      flashStatus("已複製群組資料，可貼到 Google 詢問");
      if (btn) {
        btn.classList.add("is-copied");
        btn.textContent = "已複製";
        setTimeout(function () {
          btn.classList.remove("is-copied");
          btn.textContent = "複製";
        }, 1600);
      }
    }).catch(function () {
      flashStatus("複製失敗，請再試一次");
    });
  }

  function tapeSampleTsv(ticks, meta) {
    meta = meta || {};
    const list = Array.isArray(ticks) ? ticks : [];
    const head = ["#", "時間", "成交", "張", "向", "漲跌值"].join("\t");
    const lines = list.map(function (t, i) {
      const chg = Number(t.change);
      let dir = "";
      let chgVal = "";
      if (isFinite(chg) && chg !== 0) {
        dir = chg > 0 ? "漲" : "跌";
        chgVal = String(chg);
      }
      return [
        i + 1,
        t.time || "",
        t.price != null && isFinite(Number(t.price)) ? String(t.price) : "",
        t.lots != null && isFinite(Number(t.lots)) ? String(t.lots) : "",
        dir,
        chgVal
      ].join("\t");
    });
    const title = [
      "代號\t" + (state.stock && state.stock.code ? state.stock.code : ""),
      "名稱\t" + (state.stock && state.stock.name ? state.stock.name : ""),
      "日期\t" + (meta.tapeDate || ""),
      "筆數\t" + list.length,
      ""
    ].join("\n");
    return title + head + "\n" + lines.join("\n");
  }

  function renderStockActors(bookQ, meta) {
    const box = $("stock-actors");
    if (!box || !M || !M.analyzeTapeActors) return;
    meta = meta || {};
    const slot = tapeJudgeSlotKey() || ("off|" + taipeiDay());
    const code = state.stock && state.stock.code
      ? String(state.stock.code).toUpperCase() : "";
    let pack = null;
    // 判讀每 15 分重算；同槽位重用快取（逐筆樣本仍用最新 tape 渲染）
    if (stockActorsJudgeCache &&
        stockActorsJudgeCache.code === code &&
        stockActorsJudgeCache.slot === slot &&
        stockActorsJudgeCache.pack &&
        stockActorsJudgeCache.pack.ok) {
      pack = stockActorsJudgeCache.pack;
    } else {
      pack = M.analyzeTapeActors(stockLiveTape, {
        pct: bookQ && bookQ.pct,
        limitUp: bookQ && bookQ.limitUp,
        price: bookQ && bookQ.price,
        ref: bookQ && bookQ.ref
      });
      if (pack && pack.ok) {
        stockActorsJudgeCache = { code: code, slot: slot, pack: pack, at: Date.now() };
      }
    }
    if (!pack) {
      box.hidden = true;
      box.innerHTML = "";
      return;
    }
    box.hidden = false;
    if (!pack.ok) {
      const wantFubon = !!(meta.wantFubon || (M.preferFubonQuotes && M.preferFubonQuotes()));
      const tapeN = Array.isArray(stockLiveTape) ? stockLiveTape.length : 0;
      let reason = pack.reason || "尚無足夠成交明細";
      let note = pack.note || "";
      if (wantFubon) {
        if (meta.bridgeOk === false) {
          reason = "Live Bridge 未連線，改試 Drive 足跡亦不足";
          note = meta.driveReady
            ? "請確認 EXE 已上傳 fubon-live／fubon-tape，且目前看的是 focus 代號（狀態列 focus）。休市為最近交易日 1 分Ｋ。"
            : "手機請先 Google 登入讀雲端足跡；或開 Tailscale 連 LiveBridge。未登入且連不到橋時會是 0 筆。";
        } else if (meta.tapeTried && tapeN < 4) {
          reason = "富邦分時足跡不足（目前 " + tapeN + " 筆）";
          note = meta.tapeDate
            ? ("已請求 " + meta.tapeDate + "；若為休市請確認 LiveBridge 狀態列有 last-session／已上傳 tape。")
            : "已請求成交明細與最近交易日 1 分Ｋ；請確認 LiveBridge focus 為該代號（目前只保證 focus 檔有足跡）。";
        }
      }
      box.innerHTML = '<article class="card stock-actors-card">' +
        '<details class="session-fold" open>' +
        '<summary><span class="session-fold-title">盤中足跡判讀</span>' +
        '<span class="tag">樣本不足</span>' +
        (wantFubon ? '<span class="fine">富邦</span>' : "") +
        "</summary>" +
        '<div class="session-fold-body">' +
        '<p class="fine">' + esc(reason) + "</p>" +
        '<p class="fine">' + esc(note) + "</p>" +
        "</div></details></article>";
      return;
    }
    const open = !!(box.querySelector(".session-fold") && box.querySelector(".session-fold").open);
    const rows = (pack.actors || []).map(function (a) {
      return "<li><span>" + esc(a.name) +
        ' <span class="tag ' + esc(a.tone || "") + '">' + esc(a.level) + "</span></span>" +
        "<strong>" + esc(a.detail) + "</strong></li>";
    }).join("");
    const sig = (pack.signals || []).map(function (line) {
      return "<li>" + esc(line) + "</li>";
    }).join("");
    const lotHint = (pack.topLots || []).slice(0, 3).map(function (r) {
      return r.lots + "張×" + r.count;
    }).join(" · ");
    const wantFubon = !!(meta.wantFubon || (M.preferFubonQuotes && M.preferFubonQuotes()));
    const dayTag = meta.tapeDate ? (" · " + meta.tapeDate) : "";
    const sampleOpen = !!(box.querySelector("[data-tape-sample-fold]") &&
      box.querySelector("[data-tape-sample-fold]").open);
    const ticks = Array.isArray(stockLiveTape) ? stockLiveTape : [];
    const sampleN = pack.sample || ticks.length;
    // 由舊到新編號；表內由新到舊較好對盤
    const tickRows = ticks.slice().reverse().map(function (t, i) {
      const n = ticks.length - i;
      const chg = Number(t.change);
      const cls = chg > 0 ? "up" : (chg < 0 ? "down" : "");
      let chgLabel = "—";
      if (isFinite(chg) && chg !== 0) {
        // 分時常為 +1／-1 方向；其餘當價差
        chgLabel = Math.abs(chg) === 1
          ? (chg > 0 ? "漲" : "跌")
          : ((chg > 0 ? "+" : "") + fmtPx(chg));
      }
      const lots = t.lots != null && isFinite(Number(t.lots)) ? String(t.lots) : "—";
      return "<tr><td class=\"tape-i\">" + n + "</td><td>" + esc(t.time || "—") +
        "</td><td class=\"" + cls + "\">" + (t.price != null ? fmtPx(t.price) : "—") +
        "</td><td>" + esc(lots) + "</td><td class=\"" + cls + "\">" + esc(chgLabel) + "</td></tr>";
    }).join("");
    const sampleFold = ticks.length
      ? '<details class="session-subfold" data-tape-sample-fold' + (sampleOpen ? " open" : "") + ">" +
        "<summary>逐筆樣本（" + sampleN + " 筆）· 點開展開／再點收合</summary>" +
        '<div class="tape-sample-toolbar">' +
        '<button type="button" class="secondary tape-copy-btn" data-copy-tape="tsv">複製表格（Excel）</button>' +
        '<button type="button" class="ghost tape-copy-btn" data-copy-tape="csv">複製 CSV</button>' +
        '<button type="button" class="ghost tape-copy-btn" data-copy-tape="brief">複製全文分析</button>' +
        '<span class="fine" data-copy-tape-status></span></div>' +
        '<div class="tape-sample-wrap"><table class="tape-sample-table">' +
        "<thead><tr><th>#</th><th>時間</th><th>成交</th><th>張</th><th>向</th></tr></thead>" +
        "<tbody>" + tickRows + "</tbody></table></div>" +
        '<p class="fine">也可長按／拖曳選取上表文字後複製。</p></details>'
      : "";
    const brief = pack.brief || null;
    const briefOpen = !!(box.querySelector("[data-tape-brief-fold]") &&
      box.querySelector("[data-tape-brief-fold]").open);
    let briefHtml = "";
    if (brief) {
      const narr = (brief.narratives || []).map(function (n) {
        return "<li><strong>" + esc(n.title) + "</strong><br><span class=\"fine\">" +
          esc(n.body) + "</span></li>";
      }).join("");
      const tl = (brief.timeline || []).map(function (r) {
        return "<tr><td>" + esc(r.time) + "</td><td>" + esc(r.price) +
          "</td><td>" + esc(r.volume) + "</td><td><strong>" + esc(r.force) +
          "</strong><br><span class=\"fine\">" + esc(r.intent) + "</span></td></tr>";
      }).join("");
      const ver = (brief.verify || []).map(function (line) {
        return "<li>" + esc(line) + "</li>";
      }).join("");
      const act = brief.action || null;
      let actionHtml = "";
      if (act && (act.current || act.at1000 || (act.snapshots && act.snapshots.length))) {
        function actionCard(h, title) {
          if (!h) return "";
          const tone = h.tone === "up" ? "up" : (h.tone === "down" ? "down" : "");
          const why = (h.reasons || []).map(function (line) {
            return "<li>" + esc(line) + "</li>";
          }).join("");
          return '<div class="tape-action-card">' +
            '<div class="tape-action-head">' +
            "<span>" + esc(title || ("截至 " + h.asOf)) + "</span>" +
            '<strong class="tag ' + tone + '">' + esc(h.action) + "</strong>" +
            '<span class="fine">現價約 ' + (h.price != null ? fmtPx(h.price) : "—") +
            (h.vwap != null ? " · VWAP≈" + fmtPx(h.vwap) : "") + "</span></div>" +
            (why ? '<ul class="session-list tape-action-why">' + why + "</ul>" : "") +
            "</div>";
        }
        const snapRows = (act.snapshots || []).map(function (s) {
          const tone = s.tone === "up" ? "up" : (s.tone === "down" ? "down" : "");
          return "<tr><td>" + esc(s.label) + '</td><td class="' + tone + '"><strong>' +
            esc(s.action) + "</strong></td><td>" +
            (s.price != null ? fmtPx(s.price) : "—") + "</td><td class=\"fine\">" +
            esc((s.reasons && s.reasons[0]) || "") + "</td></tr>";
        }).join("");
        actionHtml =
          "<h4>盤中操作傾向（試算）</h4>" +
          actionCard(act.current, "目前（截至 " + ((act.current && act.current.asOf) || "—") + "）") +
          (act.at1000 ? actionCard(act.at1000, "若在 10:00 當下") : "") +
          (snapRows
            ? '<div class="tape-sample-wrap"><table class="tape-sample-table tape-brief-table tape-action-table">' +
              "<thead><tr><th>時點</th><th>傾向</th><th>價</th><th>主因</th></tr></thead><tbody>" +
              snapRows + "</tbody></table></div>"
            : "") +
          '<p class="fine">' + esc(act.disclaimer || "") + "</p>";
      }
      briefHtml =
        '<details class="session-subfold" data-tape-brief-fold' +
        (briefOpen || !box.querySelector("[data-tape-brief-fold]") ? " open" : "") + ">" +
        "<summary>盤中行為推演與時段對照</summary>" +
        '<p class="tape-brief-preamble">' + esc(brief.preamble || "") + "</p>" +
        actionHtml +
        (narr ? "<h4>各類參與者推演</h4><ul class=\"session-list tape-brief-list\">" + narr + "</ul>" : "") +
        (tl
          ? "<h4>關鍵時段對照</h4><div class=\"tape-sample-wrap\"><table class=\"tape-sample-table tape-brief-table\">" +
            "<thead><tr><th>時間</th><th>價格</th><th>量能</th><th>推測主導</th></tr></thead><tbody>" +
            tl + "</tbody></table></div>"
          : "") +
        (ver ? "<h4>如何驗證</h4><ul class=\"session-list\">" + ver + "</ul>" : "") +
        "</details>";
    }
    box.innerHTML = '<article class="card stock-actors-card">' +
      '<details class="session-fold"' + (open || !box.querySelector(".session-fold") ? " open" : "") + ">" +
      '<summary><span class="session-fold-title">盤中足跡判讀</span>' +
      '<span class="tag ' + ((pack.actors[0] && pack.actors[0].tone) || "") + '">' + esc(pack.bias || "") + "</span>" +
      '<span class="fine">樣本 ' + sampleN + " 筆" + (wantFubon ? " · 富邦" : "") + dayTag + "</span></summary>" +
      '<div class="session-fold-body">' +
      briefHtml +
      sampleFold +
      "<h4>可能活躍者</h4><ul class=\"stat-list actor-list\">" + rows + "</ul>" +
      (sig ? "<h4>即時訊號</h4><ul class=\"session-list\">" + sig + "</ul>" : "") +
      (lotHint ? '<p class="fine">高頻張數：' + esc(lotHint) + "</p>" : "") +
      '<p class="fine">' + esc(pack.note || "") + "</p>" +
      "</div></details></article>";

    if (!box._tapeCopyBound) {
      box._tapeCopyBound = true;
      box.addEventListener("click", function (ev) {
        const btn = ev.target && ev.target.closest && ev.target.closest("[data-copy-tape]");
        if (!btn) return;
        ev.preventDefault();
        ev.stopPropagation();
        const mode = btn.getAttribute("data-copy-tape") || "tsv";
        const ticksNow = Array.isArray(stockLiveTape) ? stockLiveTape.slice() : [];
        let text = "";
        if (mode === "brief") {
          const b = pack.brief;
          if (!b) {
            flashStatus("尚無推演文案可複製");
            return;
          }
          const parts = [];
          parts.push("【盤中足跡行為推演】");
          if (state.stock) {
            parts.push((state.stock.name || "") + " " + (state.stock.code || "") +
              (meta.tapeDate ? (" · " + meta.tapeDate) : ""));
          }
          parts.push("");
          parts.push(b.preamble || "");
          parts.push("");
          if (b.action) {
            parts.push("■ 盤中操作傾向（試算，非投資建議）");
            if (b.action.current) {
              parts.push("目前 " + (b.action.current.asOf || "") + " → " + b.action.current.action);
              (b.action.current.reasons || []).forEach(function (line) {
                parts.push("  - " + line);
              });
            }
            if (b.action.at1000) {
              parts.push("10:00 當下 → " + b.action.at1000.action);
              (b.action.at1000.reasons || []).forEach(function (line) {
                parts.push("  - " + line);
              });
            }
            if (b.action.snapshots && b.action.snapshots.length) {
              parts.push(["時點", "傾向", "價", "主因"].join("\t"));
              b.action.snapshots.forEach(function (s) {
                parts.push([
                  s.label,
                  s.action,
                  s.price != null ? s.price : "",
                  (s.reasons && s.reasons[0]) || ""
                ].join("\t"));
              });
            }
            if (b.action.disclaimer) parts.push(b.action.disclaimer);
            parts.push("");
          }
          parts.push("■ 各類參與者推演");
          (b.narratives || []).forEach(function (n) {
            parts.push("・" + n.title);
            parts.push(n.body);
            parts.push("");
          });
          parts.push("■ 關鍵時段對照");
          parts.push(["時間", "價格", "量能", "推測主導", "意圖"].join("\t"));
          (b.timeline || []).forEach(function (r) {
            parts.push([r.time, r.price, r.volume, r.force, r.intent].join("\t"));
          });
          parts.push("");
          parts.push("■ 如何驗證");
          (b.verify || []).forEach(function (line, i) {
            parts.push((i + 1) + ". " + line);
          });
          parts.push("");
          parts.push(pack.note || "");
          text = parts.join("\n");
        } else {
          text = tapeSampleTsv(ticksNow, meta);
          if (mode === "csv") {
            text = text.split("\n").map(function (line) {
              return line.split("\t").map(function (cell) {
                const c = String(cell == null ? "" : cell);
                return /["\n,]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c;
              }).join(",");
            }).join("\r\n");
          }
        }
        const status = box.querySelector("[data-copy-tape-status]");
        copyTextToClipboard(text).then(function () {
          if (status) {
            status.textContent = mode === "brief"
              ? "已複製分析全文"
              : ("已複製 " + ticksNow.length + " 筆");
          }
          flashStatus(mode === "brief" ? "行為推演已複製" : "足跡樣本已複製（可貼到 Excel／記事本）");
          setTimeout(function () {
            if (status && status.textContent.indexOf("已複製") === 0) status.textContent = "";
          }, 2500);
        }).catch(function () {
          if (status) status.textContent = "複製失敗，請改手動選取";
          flashStatus("複製失敗，請長按表格手動選取複製");
        });
      });
    }
  }

  function renderStockLive(bookQ, pvRows) {
    const box = $("stock-live");
    if (!box) return;
    if (!bookQ && !(pvRows && pvRows.length)) {
      box.hidden = true;
      box.innerHTML = "";
      const actors = $("stock-actors");
      if (actors) { actors.hidden = true; actors.innerHTML = ""; }
      return;
    }
    const liveOpen = !!(box.querySelector("[data-live-fold]") && box.querySelector("[data-live-fold]").open);
    const pvOpen = !!(box.querySelector("[data-pv-fold]") && box.querySelector("[data-pv-fold]").open);
    box.hidden = false;
    const q = bookQ || {};
    const cls = pctClass(q.change != null ? q.change : (q.pct || 0));
    const chgTxt = q.change != null && isFinite(q.change)
      ? ((q.change > 0 ? "+" : "") + fmtPx(q.change) +
        (q.pct != null ? " (" + Math.abs(q.pct).toFixed(2) + "%)" : ""))
      : "—";
    const head = '<div class="stock-live-head">' +
      "<span>時: " + esc(q.tradeTime || "—") + "</span>" +
      '<span><strong class="' + cls + '">' + (q.price != null ? fmtPx(q.price) : "—") + "</strong></span>" +
      '<span class="' + cls + '">' + chgTxt + "</span></div>";

    const tape = (stockLiveTape || []).slice(-8).reverse();
    const tapeHtml = tape.length
      ? '<div class="stock-tape"><table><thead><tr><th>時間</th><th>成交</th><th>量</th><th>漲跌</th></tr></thead><tbody>' +
        tape.map(function (t) {
          const tCls = pctClass(t.change != null ? t.change : 0);
          return "<tr><td>" + esc(t.time || "—") + '</td><td class="' + tCls + '">' + fmtPx(t.price) +
            '</td><td class="up">' + (t.lots != null ? t.lots : "—") +
            '</td><td class="' + tCls + '">' +
            (t.change != null ? Math.abs(t.change).toFixed(2) : "—") + "</td></tr>";
        }).join("") + "</tbody></table></div>"
      : '<p class="fine">成交明細會在盤中刷新時累積顯示。</p>';

    const bids = q.bids || [];
    const asks = q.asks || [];
    const bidSum = bids.reduce(function (s, r) { return s + (r.size || 0); }, 0);
    const askSum = asks.reduce(function (s, r) { return s + (r.size || 0); }, 0);
    const tot = bidSum + askSum;
    const bidPct = tot > 0 ? (bidSum / tot * 100) : 50;
    const bookHtml = '<div class="stock-book">' +
      '<div class="stock-book-col buy"><div class="stock-book-h">委買</div>' +
      bids.map(function (r, i) {
        return '<div class="stock-book-row"><span class="sz">' + (r.size != null ? r.size : "—") +
          '</span><span class="px down">' + fmtPx(r.price) + "</span>" +
          (i === 0 ? '<span class="mark">L</span>' : "") + "</div>";
      }).join("") + "</div>" +
      '<div class="stock-book-col sell"><div class="stock-book-h">委賣</div>' +
      asks.map(function (r, i) {
        const near = q.price != null && Math.abs(r.price - q.price) < 0.0001;
        return '<div class="stock-book-row' + (near ? " near" : "") + '"><span class="px up">' +
          fmtPx(r.price) + '</span><span class="sz">' + (r.size != null ? r.size : "—") +
          "</span></div>";
      }).join("") + "</div></div>" +
      '<div class="stock-book-bar"><i style="width:' + bidPct.toFixed(1) + '%"></i></div>' +
      '<div class="stock-book-sum"><span>(' + Math.round(bidSum) + ")</span><span>(" +
      Math.round(askSum) + ")</span></div>";

    const rows = pvRows || [];
    const maxLots = rows.reduce(function (m, r) { return Math.max(m, r.lots || 0); }, 0) || 1;
    const openPx = q.open != null ? q.open : (stockLivePv && stockLivePv.open);
    const highPx = q.high != null ? q.high : (stockLivePv && stockLivePv.high);
    const pvBody = rows.length ? rows.slice(0, 40).map(function (r) {
      const tags = [];
      if (highPx != null && Math.abs(r.price - highPx) < 0.0001) tags.push('<em class="up">高</em>');
      if (openPx != null && Math.abs(r.price - openPx) < 0.0001) tags.push("<em>開</em>");
      const w = Math.max(4, Math.round((r.lots / maxLots) * 100));
      return '<div class="stock-pv-row"><span class="px down">' + fmtPx(r.price) +
        "</span>" + tags.join("") +
        '<span class="bar"><i style="width:' + w + '%"></i></span>' +
        '<span class="lots">' + (Math.round(r.lots) || r.lots) + "</span></div>";
    }).join("") : '<p class="fine">尚無分價資料。</p>';

    box.innerHTML =
      '<article class="card stock-live-card">' +
      '<details class="session-fold stock-live-fold" data-live-fold' + (liveOpen ? " open" : "") + ">" +
      "<summary>" + head + "</summary>" +
      '<div class="session-fold-body">' + tapeHtml + bookHtml + "</div></details></article>" +
      '<article class="card stock-live-card">' +
      '<details class="session-fold stock-live-fold" data-pv-fold' + (pvOpen ? " open" : "") + ">" +
      '<summary><span class="session-fold-title">分價量表</span>' +
      '<span class="fine">分鐘量價近似＋盤中成交累積</span></summary>' +
      '<div class="session-fold-body"><div class="stock-pv">' + pvBody + "</div></div></details></article>";
  }

  async function loadStockLive(row, quiet) {
    const box = $("stock-live");
    if (!box || !row || !M) return;
    if (stockLiveBusy) return;
    stockLiveBusy = true;
    const code = String(row.code || (M.twStockId && M.twStockId(row.secid, "")) || "").toUpperCase();
    if (!quiet) {
      box.hidden = false;
      box.innerHTML = '<article class="card"><p class="status">讀取五檔／分價…</p></article>';
    }
    try {
      if (!stockLivePv || stockLivePv.code !== code) {
        stockLivePv = { code: code, rows: [], open: null, high: null, low: null };
        stockLiveTape = [];
        stockLiveLastKey = "";
        if (M.stockPriceVolume) {
          try {
            const pv = await M.stockPriceVolume(code);
            if (state.stock && String(state.stock.code || "").toUpperCase() === code) {
              stockLivePv = {
                code: code,
                rows: (pv && pv.rows) || [],
                open: pv && pv.open,
                high: pv && pv.high,
                low: pv && pv.low
              };
            }
          } catch (err) { /* ignore */ }
        }
      }
      const wantFubon = getTwiiSourcePref() === "fubon";
      const LB = window.SJLiveBridge;
      const bridgeConfigured = !!(LB && ((LB.canReach && LB.canReach()) || (LB.canUse && LB.canUse())));
      // 手機常設了 URL 但連不到 Tailscale：先 probe，失敗就改走 Drive（勿卡死）
      let bridgeOnline = false;
      if (bridgeConfigured && LB) {
        if (LB.isOnline && LB.isOnline() === true) bridgeOnline = true;
        else if (LB.isOnline && LB.isOnline() === false) bridgeOnline = false;
        else if (LB.probe) {
          try { bridgeOnline = !!(await LB.probe(2500)); } catch (err) { bridgeOnline = false; }
        } else {
          bridgeOnline = true;
        }
      }
      const bridgeOk = bridgeOnline;
      const driveReady = !!(window.SJDrive && SJDrive.account && SJDrive.account() &&
        SJDrive.readFubonLive && (!SJDrive.isAllowed || SJDrive.isAllowed((SJDrive.account().email) || "")));
      if (wantFubon && D.account && D.account() && !bridgeOk) {
        warnIfTailscaleDown("fubon", { force: false }).catch(function () { /* ignore */ });
      }
      let bookQ = null;
      let fubonTape = null;
      let tapeTried = false;

      function tapeOpenOk(tape) {
        if (!(tape && Array.isArray(tape.ticks) && tape.ticks.length >= 4)) return false;
        if (!preferLiveQuotesAndTape()) return true;
        if (tape.session === "last-session" ||
            String(tape.source || "").indexOf("last-session") >= 0) {
          return false;
        }
        const day = String(tape.date || "").trim();
        if (day && day !== taipeiDay()) return false;
        return true;
      }

      function tapeFromLiveSnap(live, idCode) {
        if (!live || !idCode) return null;
        const id = String(idCode).toUpperCase();
        const ft = live.focusTape;
        if (ft && Array.isArray(ft.ticks) && ft.ticks.length >= 4) {
          const fc = String(live.focus || ft.code || "").toUpperCase();
          if ((!fc || fc === id) && tapeOpenOk(ft)) return ft;
        }
        if (live.tapes && live.tapes[id] && Array.isArray(live.tapes[id].ticks) && live.tapes[id].ticks.length >= 4) {
          return tapeOpenOk(live.tapes[id]) ? live.tapes[id] : null;
        }
        return null;
      }

      function bookFromFubonRow(row, srcTag, asOf) {
        if (!row || !(row.price > 0)) return null;
        return {
          price: row.price,
          change: row.change,
          pct: row.pct,
          open: row.open,
          high: row.high,
          low: row.low,
          bid: row.bid,
          ask: row.ask,
          volumeLots: row.volumeLots,
          tradeTime: row.asOf || asOf || "",
          source: srcTag || "fubon",
          bids: [],
          asks: []
        };
      }

      function applyLiveSnap(live, srcTag) {
        if (!live) return;
        const row = live.byCode && live.byCode[code];
        const hit = bookFromFubonRow(row, srcTag, live.asOf);
        if (hit && (!bookQ || !(bookQ.price > 0) || srcTag === "fubon-tailscale")) bookQ = hit;
        if (!fubonTape) {
          const embedded = tapeFromLiveSnap(live, code);
          if (embedded) fubonTape = embedded;
        }
      }

      // 網頁報價不再讀富邦 Live Bridge／Drive
      if (false && (wantFubon || bridgeConfigured || driveReady)) {
        if (M.hydrateFubonFromDrive) {
          try {
            await M.hydrateFubonFromDrive([code], {
              maxAgeMs: 5 * 60_000,
              force: true,
              forceOverwrite: wantFubon
            });
          } catch (err) { /* ignore */ }
        }

        const liveTasks = [];
        if (LB && LB.readFubonLive && bridgeOnline) {
          liveTasks.push(LB.readFubonLive().then(function (live) {
            applyLiveSnap(live, "fubon-tailscale");
          }).catch(function () { /* ignore */ }));
        }
        if (driveReady) {
          liveTasks.push(SJDrive.readFubonLive().then(function (live) {
            if (!live) return;
            const row = live.byCode && live.byCode[code];
            // Drive 報價：5 分鐘內才當即時
            if (row && row.price > 0 && live.at && Date.now() - Number(live.at) < 300_000) {
              if (!bookQ || !(bookQ.price > 0)) {
                bookQ = bookFromFubonRow(row, "fubon-drive", live.asOf);
              }
            }
            // 足跡不限新鮮度（休市 last-session 也要）
            if (!fubonTape) {
              const embedded = tapeFromLiveSnap(live, code);
              if (embedded) fubonTape = embedded;
            }
          }).catch(function () { /* ignore */ }));
        }
        if (liveTasks.length) {
          try { await Promise.all(liveTasks); } catch (err) { /* ignore */ }
        }

        // 開盤：即使 live 內嵌有舊日足跡也要強制打 Bridge／Drive 重抓今日
        const needFreshTape = preferLiveQuotesAndTape()
          ? !tapeOpenOk(fubonTape)
          : (!fubonTape || !fubonTape.ticks || !fubonTape.ticks.length);
        if (needFreshTape) {
          tapeTried = true;
          if (preferLiveQuotesAndTape()) fubonTape = null;
          if (M.fetchFubonTapeFromDrive) {
            try { fubonTape = await M.fetchFubonTapeFromDrive(code); } catch (err) { fubonTape = null; }
          } else if (LB && LB.readFubonTape && bridgeOnline) {
            try { fubonTape = await LB.readFubonTape(code); } catch (err) { fubonTape = null; }
          }
          if (fubonTape && !tapeOpenOk(fubonTape) && preferLiveQuotesAndTape()) fubonTape = null;
        }
        if (fubonTape && fubonTape.ticks && fubonTape.ticks.length) tapeTried = true;
      }

      // 非富邦模式，或富邦缺五檔：再補 MIS
      if (!wantFubon || !(bookQ && bookQ.price > 0)) {
        if (M.misBook) {
          try {
            const misQ = await M.misBook(code);
            if (misQ && misQ.price > 0) {
              if (!bookQ || !(bookQ.price > 0)) bookQ = misQ;
            }
          } catch (err) { /* ignore */ }
        }
      }
      if ((!fubonTape || (preferLiveQuotesAndTape() && !tapeOpenOk(fubonTape))) &&
          M.fetchFubonTapeFromDrive) {
        tapeTried = true;
        try {
          const t = await M.fetchFubonTapeFromDrive(code);
          fubonTape = (t && (!preferLiveQuotesAndTape() || tapeOpenOk(t))) ? t : null;
        } catch (err) { fubonTape = null; }
      }

      if (fubonTape && Array.isArray(fubonTape.ticks) && fubonTape.ticks.length) {
        stockLiveTape = fubonTape.ticks.map(function (t) {
          return {
            time: t.time || "",
            price: t.price,
            lots: t.lots,
            change: t.change,
            cum: null
          };
        }).filter(function (t) { return t.price > 0 && Number(t.lots) > 0; });
        if (stockLiveTape.length > 320) stockLiveTape = stockLiveTape.slice(-280);
        stockLiveLastKey = "fubon-bridge|" + code + "|" + (fubonTape.at || stockLiveTape.length);
        if (fubonTape.session === "last-session" || String(fubonTape.source || "").indexOf("last-session") >= 0) {
          flashStatus("盤中足跡：最近交易日 " + (fubonTape.date || "") + "（休市備援）");
        }
      }
      if (fubonTape && Array.isArray(fubonTape.volumes) && fubonTape.volumes.length) {
        stockLivePv = stockLivePv || { code: code, rows: [], open: null, high: null, low: null };
        stockLivePv.rows = fubonTape.volumes.map(function (v) {
          return { price: v.price, lots: v.lots };
        }).filter(function (v) { return v.price > 0 && v.lots > 0; })
          .sort(function (a, b) { return b.price - a.price; });
      }
      if (!state.stock || String(state.stock.code || "").toUpperCase() !== code) return;
      // 無完整富邦分時時，才用逐筆報價湊樣本（選富邦且已有分時則不混 MIS）
      const hasFubonTicks = !!(fubonTape && fubonTape.ticks && fubonTape.ticks.length);
      if (bookQ && bookQ.price > 0 && !hasFubonTicks && !wantFubon) {
        const key = String(bookQ.tradeTime || "") + "|" + bookQ.price + "|" + (bookQ.lastLot || "") + "|" +
          (bookQ.volumeLots || "");
        if (key !== stockLiveLastKey) {
          const prev = stockLiveTape.length ? stockLiveTape[stockLiveTape.length - 1] : null;
          const lot = bookQ.lastLot != null && bookQ.lastLot > 0
            ? bookQ.lastLot
            : (prev && bookQ.volumeLots != null && prev.cum != null
              ? Math.max(0, bookQ.volumeLots - prev.cum) : null);
          stockLiveTape.push({
            time: bookQ.tradeTime || "",
            price: bookQ.price,
            lots: lot,
            change: bookQ.change,
            cum: bookQ.volumeLots
          });
          if (stockLiveTape.length > 320) stockLiveTape = stockLiveTape.slice(-280);
          stockLiveLastKey = key;
        }
      }
      if (bookQ) {
        if (bookQ.open != null) stockLivePv.open = bookQ.open;
        if (bookQ.high != null) stockLivePv.high = bookQ.high;
        if (bookQ.low != null) stockLivePv.low = bookQ.low;
      }
      const rows = mergePriceVolume(stockLivePv, stockLiveTape);
      if (bookQ && String(bookQ.source || "").indexOf("fubon") >= 0) {
        const tag = bookQ.source === "fubon-drive" ? "富邦雲端" : "富邦橋";
        bookQ.tradeTime = (bookQ.tradeTime || "") + (bookQ.tradeTime ? " · " : "") + tag;
      } else if (fubonTape && fubonTape.asOf) {
        if (!bookQ) bookQ = { price: null, change: null, pct: null, bids: [], asks: [] };
        bookQ.tradeTime = (bookQ.tradeTime || "—") + " · 富邦分時 " + fubonTape.asOf;
      }
      renderStockLive(bookQ, rows);
      renderStockActors(bookQ, {
        wantFubon: wantFubon,
        bridgeOk: bridgeOk,
        driveReady: driveReady,
        tapeTried: tapeTried,
        tapeDate: fubonTape && fubonTape.date ? String(fubonTape.date) : ""
      });
      if (code && stockLiveTape && stockLiveTape.length >= 4) {
        const slotNow = tapeJudgeSlotKey() || ("off|" + taipeiDay());
        const prev = watchTapeCache[code];
        // 自選足跡欄：僅在新 15 分槽或尚無快取時覆寫判斷
        if (!prev || !tapeJudgeFresh(prev.at) || prev.slot !== slotNow) {
          const hint = hintFromTapeTicks(stockLiveTape, {
            price: bookQ && bookQ.price,
            pct: bookQ && bookQ.pct
          });
          watchTapeCache[code] = { at: Date.now(), hint: hint, slot: slotNow };
        }
      }
    } catch (err) {
      if (!quiet) {
        box.hidden = false;
        box.innerHTML = '<article class="card"><p class="note">' +
          esc((err && err.message) || "五檔／分價讀取失敗") + "</p></article>";
      }
    } finally {
      stockLiveBusy = false;
    }
  }

  const RESEARCH_CHECK_ITEMS = [
    { id: "f1", group: "基本面", w: 25, label: "三率穩定或改善" },
    { id: "f2", group: "基本面", w: 25, label: "營收持續成長" },
    { id: "f3", group: "基本面", w: 25, label: "EPS 經常性獲利成長" },
    { id: "f4", group: "基本面", w: 25, label: "產業競爭優勢" },
    { id: "v1", group: "估值", w: 25, label: "Forward PE 合理" },
    { id: "v2", group: "估值", w: 25, label: "低於歷史合理估值區間" },
    { id: "v3", group: "估值", w: 25, label: "同業比較具有吸引力" },
    { id: "v4", group: "估值", w: 25, label: "有足夠安全邊際" },
    { id: "h1", group: "財務健檢", w: 15, label: "ROE 品質良好" },
    { id: "h2", group: "財務健檢", w: 15, label: "營業現金流健康" },
    { id: "h3", group: "財務健檢", w: 15, label: "負債及償債能力合理" },
    { id: "c1", group: "籌碼", w: 15, label: "外資與投信趨勢" },
    { id: "c2", group: "籌碼", w: 15, label: "大股東持股變化" },
    { id: "c3", group: "籌碼", w: 15, label: "融資籌碼風險" },
    { id: "t1", group: "技術與量能", w: 10, label: "中期趨勢" },
    { id: "t2", group: "技術與量能", w: 10, label: "支撐與壓力" },
    { id: "t3", group: "技術與量能", w: 10, label: "量價配合" },
    { id: "p1", group: "公開資訊", w: 10, label: "法說會展望" },
    { id: "p2", group: "公開資訊", w: 10, label: "重大訊息" },
    { id: "p3", group: "公開資訊", w: 10, label: "潛在風險與股本變動" }
  ];
  const RESEARCH_HORIZON_KEY = "sj-research-horizon";
  const RESEARCH_DEPTH_KEY = "sj-research-depth";
  const RESEARCH_CHECK_KEY = "sj-research-check|";

  function researchCheckStore(code) {
    const key = RESEARCH_CHECK_KEY + String(code || "").toUpperCase();
    return {
      load: function () {
        try {
          return JSON.parse(localStorage.getItem(key) || "{}") || {};
        } catch (err) { return {}; }
      },
      save: function (map) {
        try { localStorage.setItem(key, JSON.stringify(map || {})); } catch (err) { /* ignore */ }
      },
      clear: function () {
        try { localStorage.removeItem(key); } catch (err) { /* ignore */ }
      }
    };
  }

  function researchMetaLoad() {
    let horizon = "swing";
    let depth = "full";
    try {
      horizon = localStorage.getItem(RESEARCH_HORIZON_KEY) || "swing";
      depth = localStorage.getItem(RESEARCH_DEPTH_KEY) || "full";
    } catch (err) { /* ignore */ }
    return { horizon: horizon, depth: depth };
  }

  function researchMetaSave(horizon, depth) {
    try {
      if (horizon) localStorage.setItem(RESEARCH_HORIZON_KEY, horizon);
      if (depth) localStorage.setItem(RESEARCH_DEPTH_KEY, depth);
    } catch (err) { /* ignore */ }
  }

  function researchCheckScore(map) {
    const groups = {};
    RESEARCH_CHECK_ITEMS.forEach(function (item) {
      if (!groups[item.group]) groups[item.group] = { w: item.w, n: 0, on: 0 };
      groups[item.group].n += 1;
      if (map[item.id]) groups[item.group].on += 1;
    });
    let done = 0;
    let score = 0;
    Object.keys(groups).forEach(function (g) {
      const row = groups[g];
      done += row.on;
      if (row.n > 0) score += row.w * (row.on / row.n);
    });
    return { done: done, total: RESEARCH_CHECK_ITEMS.length, score: Math.round(score * 10) / 10 };
  }

  /** 依研究報告欄位自動判斷檢查表勾選（通過／已覆蓋才勾） */
  function inferResearchChecks(pack) {
    const out = {};
    if (!pack || !pack.ok) return out;
    const b = pack.body || {};
    const mg = b.margins || {};
    const rp = b.report || {};
    const fair = b.fair || {};
    const rev = b.revenue || {};
    const links = (b.publicInfo && b.publicInfo.links) || {};
    const txt = function (v) { return String(v || ""); };
    const hasNum = function (v) { return v != null && isFinite(Number(v)); };
    const posTone = function (v) {
      const s = txt(v);
      return /偏多|改善|偏強|優良|正常|上漲|放量|健康|便宜|合理|黃金|站上/.test(s) &&
        !/惡化|偏弱|偏空|有風險|需注意|下跌/.test(s);
    };
    const notBad = function (v) {
      const s = txt(v);
      return s && s !== "—" && !/惡化|偏弱|偏空|有風險|需注意/.test(s);
    };

    // 基本面
    if (hasNum(mg.gross) || hasNum(mg.op) || hasNum(mg.net)) {
      if (posTone(mg.bias || mg.trend || rp.margins) ||
        /持平|普通|偏強/.test(txt(mg.bias || mg.trend || rp.margins)) ||
        (mg.grossTrend && mg.grossTrend.cls === "up") ||
        (mg.opTrend && mg.opTrend.cls === "up")) {
        out.f1 = 1;
      }
    }
    if (rev.tone === "up" || posTone(rev.note) || (rev.streak > 0) ||
      (rev.rows && rev.rows[0] && Number(rev.rows[0].yoy) > 0)) {
      out.f2 = 1;
    }
    if ((b.eps && b.eps.tone === "up") || posTone(b.eps && b.eps.note) || posTone(rp.eps)) {
      out.f3 = 1;
    }
    if (txt(rp.body) === "優良" || (pack.fund && Number(pack.fund.score) >= 2)) {
      out.f4 = 1;
    }

    // 估值
    if (hasNum(b.pe && b.pe.value) || hasNum(fair.eps)) {
      if (fair.tone !== "down" && !/過高|偏貴/.test(txt(fair.valuation))) out.v1 = 1;
    }
    if (fair.tone === "up" || /便宜|合理|折價/.test(txt(fair.valuation))) out.v2 = 1;
    if (hasNum(b.pe && b.pe.histMed) && hasNum(b.pe && b.pe.value) &&
      Number(b.pe.value) <= Number(b.pe.histMed) * 1.05) {
      out.v3 = 1;
    }
    if (hasNum(fair.safetyBuy) && hasNum(pack.close) &&
      Number(pack.close) <= Number(fair.safetyBuy) * 1.08) {
      out.v4 = 1;
    } else if (fair.tone === "up" && /便宜|安全/.test(txt(fair.valuation) + txt(fair.note))) {
      out.v4 = 1;
    }

    // 財務健檢
    if ((b.roe && Number(b.roe.value) >= 10) ||
      (b.roe && b.roe.grade && /優|良|佳/.test(txt(b.roe.grade.label))) ||
      posTone(rp.health)) {
      out.h1 = 1;
    }
    if (b.health && b.health.cashNote &&
      !/請至 MOPS|暫無|不足/.test(txt(b.health.cashNote)) &&
      !/惡化|疑慮/.test(txt(b.health.cashNote))) {
      out.h2 = 1;
    } else if (posTone(rp.health) && txt(rp.health) === "正常") {
      out.h2 = 1;
    }
    if ((b.health && b.health.debtRatio != null && Number(b.health.debtRatio) < 60) ||
      (b.debt && b.debt.ratio != null && Number(b.debt.ratio) < 60) ||
      (txt(rp.health) === "正常")) {
      out.h3 = 1;
    }

    // 籌碼
    if (posTone((b.chips && b.chips.bias) || rp.chip) || txt(rp.chip) === "偏多") out.c1 = 1;
    const chipNotes = ((b.chips && b.chips.notes) || []).join(" ");
    if (/大股東|董監|內部人/.test(chipNotes) && !/減持|賣超/.test(chipNotes)) out.c2 = 1;
    if ((b.chips && b.chips.bias && txt(b.chips.bias) !== "偏空") ||
      (/融資/.test(chipNotes) && !/暴增|過熱/.test(chipNotes)) ||
      notBad(rp.chip)) {
      out.c3 = 1;
    }

    // 技術與量能（截圖重點）
    if (posTone((b.ma && b.ma.bias) || "") || txt(b.ma && b.ma.bias) === "偏多") out.t1 = 1;
    if ((b.levels && (hasNum(b.levels.support) || hasNum(b.levels.resist))) ||
      ((b.ma && b.ma.mas && b.ma.mas.length) > 0)) {
      out.t2 = 1;
    }
    if (posTone((b.volume && (b.volume.tone || b.volume.bias || b.volume.note)) || rp.volume) ||
      (b.volume && hasNum(b.volume.ratio20))) {
      out.t3 = 1;
    }

    // 公開資訊：報告已給 MOPS 連結／結論即視為已覆蓋
    if (links.ir || /法說|MOPS|展望/.test(txt((b.publicInfo && b.publicInfo.bias) || rp.publicInfo))) {
      out.p1 = 1;
    }
    if (links.material || /重訊|重大|MOPS|新聞/.test(txt((b.publicInfo && b.publicInfo.bias) || rp.publicInfo))) {
      out.p2 = 1;
    }
    if (links.dividend || rp.stopNote || (b.publicInfo && b.publicInfo.tip) ||
      /風險|股本|MOPS|核對/.test(txt(rp.publicInfo) + txt(b.publicInfo && b.publicInfo.tip))) {
      out.p3 = 1;
    }

    return out;
  }

  function bindStockResearchUi(code, pack) {
    const box = $("stock-invest");
    if (!box || !code) return;
    const store = researchCheckStore(code);
    const meta = researchMetaLoad();
    const horizonEl = box.querySelector("[data-research-horizon]");
    const depthEl = box.querySelector("[data-research-depth]");
    if (horizonEl) horizonEl.value = meta.horizon;
    if (depthEl) depthEl.value = meta.depth;
    function paintScore() {
      const map = store.load();
      const sc = researchCheckScore(map);
      const doneEl = box.querySelector("[data-research-done]");
      const scoreEl = box.querySelector("[data-research-score]");
      if (doneEl) doneEl.textContent = sc.done + "/" + sc.total;
      if (scoreEl) scoreEl.textContent = sc.score.toFixed(1) + " / 100";
    }
    function applyMap(map) {
      box.querySelectorAll("[data-research-check]").forEach(function (el) {
        const id = el.getAttribute("data-research-check");
        el.checked = !!map[id];
      });
      paintScore();
    }
    // 每次依報告自動勾選；使用者手動改的會蓋在 auto 上（存 _manual）
    const auto = inferResearchChecks(pack);
    const prev = store.load();
    const manual = prev._manual && typeof prev._manual === "object" ? prev._manual : {};
    const merged = Object.assign({}, auto);
    Object.keys(manual).forEach(function (id) {
      if (manual[id] === 0) delete merged[id];
      else if (manual[id] === 1) merged[id] = 1;
    });
    store.save(Object.assign({ _manual: manual, _autoAt: Date.now() }, merged));
    applyMap(merged);

    box.querySelectorAll("[data-research-check]").forEach(function (el) {
      el.addEventListener("change", function () {
        const id = el.getAttribute("data-research-check");
        const next = store.load();
        const man = next._manual && typeof next._manual === "object" ? next._manual : {};
        if (el.checked) {
          next[id] = 1;
          man[id] = 1;
        } else {
          delete next[id];
          man[id] = 0;
        }
        next._manual = man;
        store.save(next);
        paintScore();
      });
    });
    if (horizonEl) {
      horizonEl.addEventListener("change", function () {
        researchMetaSave(horizonEl.value, depthEl && depthEl.value);
      });
    }
    if (depthEl) {
      depthEl.addEventListener("change", function () {
        researchMetaSave(horizonEl && horizonEl.value, depthEl.value);
      });
    }
    const resetBtn = box.querySelector("[data-research-reset]");
    if (resetBtn) {
      resetBtn.addEventListener("click", function () {
        store.clear();
        const again = inferResearchChecks(pack);
        store.save(Object.assign({ _manual: {}, _autoAt: Date.now() }, again));
        applyMap(again);
      });
    }
  }

  function renderStockInvest(pack) {
    const box = $("stock-invest");
    if (!box) return;
    if (!pack) {
      box.hidden = true;
      box.innerHTML = "";
      return;
    }
    box.hidden = false;
    if (!pack.ok) {
      box.innerHTML = '<article class="card stock-invest-card"><p class="note">' +
        esc(pack.reason || "投資分析暫不可用") + "</p></article>";
      return;
    }
    const b = pack.body || {};
    const q = b.quote || {};
    const mg = b.margins || {};
    const rp = b.report || {};
    const fair = b.fair || {};
    const sc = fair.scenarios || {};
    const adviceCls = String(pack.advice || "").indexOf("買") >= 0
      ? "up"
      : (String(pack.advice || "").indexOf("賣") >= 0 || String(pack.advice || "").indexOf("減") >= 0 ? "down" : "");
    const epsYears = (b.eps && b.eps.years) || [];
    const epsTable = epsYears.length
      ? '<table class="eps-table invest-eps"><thead><tr><th>年</th><th>EPS</th><th>別</th></tr></thead><tbody>' +
        epsYears.map(function (row) {
          return "<tr><td>" + row.year + "</td><td>" +
            (row.eps == null ? "—" : Number(row.eps).toFixed(2)) +
            "</td><td>" + esc(row.kind) + "</td></tr>";
        }).join("") + "</tbody></table>"
      : "";
    const batches = (b.batches || []).map(function (row) {
      return "<tr><td>" + esc(row.part) + "</td><td>" + fmt(row.price) +
        "</td><td>" + esc(row.note) + "</td></tr>";
    }).join("");
    const maLis = ((b.ma && b.ma.notes) || []).map(function (n) {
      return "<li>" + esc(n) + "</li>";
    }).join("");
    const maRows = ((b.ma && b.ma.mas) || []).map(function (m) {
      return "<tr><td>" + esc(m.name) + "</td><td>" +
        (m.value != null ? fmt(m.value) : "—") +
        '</td><td class="' + (m.above ? "up" : "down") + '">' +
        (m.above ? "之上" : "之下") + "</td></tr>";
    }).join("");
    const chipLis = ((b.chips && b.chips.notes) || []).map(function (n) {
      return "<li>" + esc(n) + "</li>";
    }).join("");
    const links = (b.publicInfo && b.publicInfo.links) || {};
    const linkRow = [
      links.material ? '<a href="' + esc(links.material) + '" target="_blank" rel="noopener">重大訊息</a>' : "",
      links.financial ? '<a href="' + esc(links.financial) + '" target="_blank" rel="noopener">財務報表</a>' : "",
      links.ir ? '<a href="' + esc(links.ir) + '" target="_blank" rel="noopener">法說</a>' : "",
      links.dividend ? '<a href="' + esc(links.dividend) + '" target="_blank" rel="noopener">股利</a>' : ""
    ].filter(Boolean).join(" · ");

    let checkHtml = "";
    let lastGroup = "";
    RESEARCH_CHECK_ITEMS.forEach(function (item) {
      if (item.group !== lastGroup) {
        if (lastGroup) checkHtml += "</div>";
        checkHtml += '<div class="research-check-group"><h5>' + esc(item.group) +
          "（權重 " + item.w + "%）</h5>";
        lastGroup = item.group;
      }
      checkHtml += '<label class="research-check-item"><input type="checkbox" data-research-check="' +
        esc(item.id) + '"> ' + esc(item.label) + "</label>";
    });
    if (lastGroup) checkHtml += "</div>";

    box.innerHTML =
      '<article class="card stock-invest-card" data-research-code="' + esc(pack.code || "") + '">' +
      '<details class="session-fold stock-invest-fold">' +
      "<summary><span class=\"session-fold-title\">個股研究報告 · " + esc(pack.name || "") + " " +
      esc(pack.code || "") + '</span> <span class="tag ' + adviceCls + '">' +
      esc(pack.advice || "觀望") + "</span>" +
      '<span class="fine">現價 ' + fmt(pack.close) +
      (pack.atr != null ? " · ATR " + fmt(pack.atr) : "") +
      " · 分 " + esc(String(pack.score)) + "</span></summary>" +
      '<div class="stock-invest-body">' +
      '<div class="research-meta">' +
      '<label>投資時間 <select data-research-horizon>' +
      '<option value="short">短線（1～10 日）</option>' +
      '<option value="swing">波段（1～6 月）</option>' +
      '<option value="mid">中長期（6～24 月）</option>' +
      '<option value="long">長期（2～5 年）</option>' +
      "</select></label>" +
      '<label>分析深度 <select data-research-depth>' +
      '<option value="full">完整：七大模組＋估值＋買賣</option>' +
      '<option value="value">深入估值</option>' +
      '<option value="entry">進場判斷</option>' +
      "</select></label></div>" +
      '<p class="fine">固定流程：行情 → 三率 → EPS → 籌碼 → 量能 → 健檢 → 公開資訊 → 合理估值 → 買賣決策。' +
      "基本面決定值不值得投資，估值決定付多少錢，籌碼／技術協助何時進場。規則試算，非投資建議。" +
      (pack.fundNote ? " " + esc(pack.fundNote) : "") +
      (pack.dataSource && pack.dataSource.length
        ? " 資料：" + esc(pack.dataSource.join("、")) + "。"
        : "") +
      "</p>" +

      "<h4>01 行情分析</h4>" +
      '<ul class="stat-list">' +
      "<li><span>現價</span><strong>" + fmt(q.close != null ? q.close : pack.close) + "</strong></li>" +
      "<li><span>52 週高低</span><strong>" +
      (q.lo52 != null && q.hi52 != null ? (fmt(q.lo52) + "～" + fmt(q.hi52)) : "—") +
      (q.pct52 != null ? ("（約在區間 " + q.pct52 + "%）") : "") + "</strong></li>" +
      "<li><span>趨勢判斷</span><strong>" + esc((b.ma && b.ma.bias) || "—") + "</strong></li>" +
      "<li><span>支撐／壓力</span><strong>" +
      (b.levels && b.levels.support != null ? fmt(b.levels.support) : "—") + " / " +
      (b.levels && b.levels.resist != null ? fmt(b.levels.resist) : "—") + "</strong></li>" +
      "<li><span>KD</span><strong>" + esc((b.kd && b.kd.note) || "—") + "</strong></li>" +
      "</ul>" +
      (maRows
        ? '<div class="watch-table-wrap"><table class="watch-table invest-batch"><thead><tr><th>均線</th><th>數值</th><th>相對</th></tr></thead><tbody>' +
          maRows + "</tbody></table></div>"
        : "<ul>" + maLis + "</ul>") +

      "<h4>02 三率分析</h4>" +
      '<ul class="stat-list">' +
      "<li><span>毛利率</span><strong>" + formatRateTriple(mg.grossHist || [mg.gross], mg.grossTrend) + "</strong></li>" +
      "<li><span>營益率</span><strong>" + formatRateTriple(mg.opHist || [mg.op], mg.opTrend) + "</strong></li>" +
      "<li><span>稅後淨利率</span><strong>" + formatRateTriple(mg.netHist || [mg.net], mg.netTrend) + "</strong></li>" +
      "<li><span>三率趨勢</span><strong>" + esc(mg.bias || mg.trend || "—") + "</strong></li>" +
      "</ul><p class=\"fine\">資料日 " + esc(mg.date || "—") + "；請與同產業比較，勿跨產業硬比高低。</p>" +

      "<h4>03 EPS 明細</h4>" +
      '<ul class="stat-list">' +
      '<li><span>研判</span><strong class="' + esc((b.eps && b.eps.tone) || "") + '">' +
      esc((b.eps && b.eps.note) || "—") + "</strong></li>" +
      "<li><span>使用 EPS（TTM／年化／前瞻）</span><strong>" +
      (b.eps && b.eps.ttm != null ? Number(b.eps.ttm).toFixed(2) : "—") + "</strong></li>" +
      "</ul>" + epsTable +
      '<p class="fine">後兩年若為粗估，需以法說／訂單驗證；一次性業外不可當常態 EPS。</p>' +

      "<h4>04 籌碼分析</h4>" +
      '<ul class="stat-list"><li><span>籌碼偏向</span><strong>' +
      esc((b.chips && b.chips.bias) || "—") + "</strong><small>" +
      esc((b.chips && b.chips.date) || "") + "</small></li></ul>" +
      (chipLis ? "<ul class=\"stat-list\">" + chipLis + "</ul>" : "") +
      '<p class="fine">籌碼是輔助，不能取代基本面。融資／大股東細節請對照下方公開資訊與健檢。</p>' +

      "<h4>05 量能分析</h4>" +
      '<ul class="stat-list">' +
      '<li><span>量價判斷</span><strong class="' + esc((b.volume && b.volume.tone) || "") + '">' +
      esc((b.volume && b.volume.note) || "—") + "</strong></li>" +
      "<li><span>5／20／60 日均量</span><strong>" +
      (b.volume && b.volume.avg5 != null ? b.volume.avg5.toLocaleString("zh-Hant") : "—") + " / " +
      (b.volume && b.volume.avg20 != null ? b.volume.avg20.toLocaleString("zh-Hant") : "—") + " / " +
      (b.volume && b.volume.avg60 != null ? b.volume.avg60.toLocaleString("zh-Hant") : "—") +
      " 張</strong></li>" +
      "<li><span>相對 20 日倍數</span><strong>" +
      (b.volume && b.volume.ratio20 != null ? (b.volume.ratio20 + "×") : "—") + "</strong></li>" +
      "</ul>" +

      "<h4>06 公司健檢</h4>" +
      '<ul class="stat-list">' +
      "<li><span>健檢結論</span><strong>" + esc((b.health && b.health.bias) || "—") + "</strong></li>" +
      '<li><span>ROE</span><strong class="' + esc((b.roe && b.roe.grade && b.roe.grade.tone) || "") + '">' +
      (b.roe && b.roe.value != null ? b.roe.value.toFixed(1) + "% · " : "") +
      esc((b.roe && b.roe.grade && b.roe.grade.label) || "—") + "</strong></li>" +
      "<li><span>負債比</span><strong>" +
      (b.health && b.health.debtRatio != null ? b.health.debtRatio.toFixed(1) + "%" : "—") +
      "</strong></li>" +
      "<li><span>現金流</span><strong>" + esc((b.health && b.health.cashNote) || "—") + "</strong></li>" +
      "</ul>" +

      "<h4>07 公開資訊</h4>" +
      "<p>" + esc((b.publicInfo && b.publicInfo.bias) || "—") + "</p>" +
      (linkRow ? '<p class="fine mops-links">' + linkRow + "</p>" : "") +
      '<p class="fine">' + esc((b.publicInfo && b.publicInfo.tip) || "") +
      " 詳細營收／財報／股利見下方區塊。</p>" +

      "<h4>08 合理估值（三層情境）</h4>" +
      '<ul class="stat-list">' +
      "<li><span>合理 EPS</span><strong>" +
      (fair.eps != null ? Number(fair.eps).toFixed(2) : "—") + "</strong></li>" +
      "<li><span>歷史 PE 低／中／高</span><strong>" +
      (b.pe && b.pe.histLow != null ? Number(b.pe.histLow).toFixed(1) : "—") + " / " +
      (b.pe && b.pe.histMed != null ? Number(b.pe.histMed).toFixed(1) : "—") + " / " +
      (b.pe && b.pe.histHigh != null ? Number(b.pe.histHigh).toFixed(1) : "—") +
      "</strong></li>" +
      "<li><span>悲觀估值</span><strong>" +
      (sc.bear && sc.bear.price != null ? fmt(sc.bear.price) : "—") +
      (sc.bear && sc.bear.pe != null ? ("（PE " + sc.bear.pe + "）") : "") + "</strong></li>" +
      '<li><span>基準估值</span><strong class="up">' +
      (sc.base && sc.base.price != null ? fmt(sc.base.price) : "—") +
      (sc.base && sc.base.pe != null ? ("（PE " + sc.base.pe + "）") : "") + "</strong></li>" +
      "<li><span>樂觀估值</span><strong>" +
      (sc.bull && sc.bull.price != null ? fmt(sc.bull.price) : "—") +
      (sc.bull && sc.bull.pe != null ? ("（PE " + sc.bull.pe + "）") : "") + "</strong></li>" +
      '<li><span>安全邊際買進參考（−20%）</span><strong class="up">' +
      (fair.safetyBuy != null ? fmt(fair.safetyBuy) : "—") + "</strong></li>" +
      '<li><span>相對現價</span><strong class="' + esc(fair.tone || "") + '">' +
      esc(fair.valuation || "—") + "</strong></li>" +
      "</ul><p class=\"fine\">" + esc(fair.note || "") + "</p>" +

      "<h4>09 買賣決策</h4>" +
      (batches
        ? '<div class="watch-table-wrap"><table class="watch-table invest-batch"><thead><tr><th>批次</th><th>參考價</th><th>說明</th></tr></thead><tbody>' +
          batches + "</tbody></table></div>"
        : '<p class="note">尚無分批計畫</p>') +
      '<ul class="stat-list">' +
      '<li><span>停損</span><strong class="down">' +
      (b.exit && b.exit.stop != null ? fmt(b.exit.stop) : "—") + "</strong></li>" +
      '<li><span>目標一／二</span><strong class="up">' +
      (b.exit && b.exit.target1 != null ? fmt(b.exit.target1) : "—") + " / " +
      (b.exit && b.exit.target2 != null ? fmt(b.exit.target2) : "—") + "</strong></li>" +
      "<li><span>風報比</span><strong>" +
      (b.exit && b.exit.rr != null ? ("1 : " + b.exit.rr) : "—") + "</strong></li>" +
      "</ul>" +

      "<h4>研究報告摘要</h4>" +
      '<div class="watch-table-wrap"><table class="watch-table invest-batch research-summary">' +
      "<thead><tr><th>分析項目</th><th>最終結論</th></tr></thead><tbody>" +
      "<tr><td>公司體質</td><td>" + esc(rp.body || "—") + "</td></tr>" +
      "<tr><td>三率趨勢</td><td>" + esc(rp.margins || "—") + "</td></tr>" +
      "<tr><td>EPS</td><td>" + esc(rp.eps || "—") + "</td></tr>" +
      "<tr><td>籌碼</td><td>" + esc(rp.chip || "—") + "</td></tr>" +
      "<tr><td>量能</td><td>" + esc(rp.volume || "—") + "</td></tr>" +
      "<tr><td>財務健檢</td><td>" + esc(rp.health || "—") + "</td></tr>" +
      "<tr><td>公開資訊</td><td>" + esc(rp.publicInfo || "—") + "</td></tr>" +
      "<tr><td>合理 EPS</td><td>" + (rp.fairEps != null ? Number(rp.fairEps).toFixed(2) : "—") + "</td></tr>" +
      "<tr><td>合理 PE</td><td>" + (rp.fairPe != null ? Number(rp.fairPe).toFixed(1) + " 倍" : "—") + "</td></tr>" +
      "<tr><td>合理價值</td><td>" + (rp.fairValue != null ? fmt(rp.fairValue) : "—") + "</td></tr>" +
      "<tr><td>便宜價（安全邊際）</td><td>" + (rp.cheap != null ? fmt(rp.cheap) : "—") + "</td></tr>" +
      "<tr><td>觀察買進價</td><td>" + (rp.watchBuy != null ? fmt(rp.watchBuy) : "—") + "</td></tr>" +
      "<tr><td>估值過高區</td><td>" + (rp.rich != null ? fmt(rp.rich) : "—") + "</td></tr>" +
      "<tr><td>停損條件</td><td>" + esc(rp.stopNote || "—") + "</td></tr>" +
      "</tbody></table></div>" +

      "<h4>研究檢查表</h4>" +
      '<p>已完成 <strong data-research-done>0/20</strong> · 加權完成度 <strong data-research-score>0.0 / 100</strong></p>' +
      '<div class="research-check-grid">' + checkHtml + "</div>" +
      '<p class="fine">預設依上方研究報告自動勾選並計分；可手動改。分數代表研究覆蓋／通過項，不代表股票品質或預期報酬。' +
      "財報重大疑慮、現金流長期背離、一次性收益、治理問題等，不可用其他高分抵銷。</p>" +
      '<button type="button" class="ghost" data-research-reset>重設為報告自動勾選</button>' +
      "</div></details></article>";

    bindStockResearchUi(pack.code, pack);
  }

  function renderStockDetail(detail, chipx) {
    const box = $("stock-detail");
    if (!box) return;
    if (!detail) { box.hidden = true; box.innerHTML = ""; return; }
    box.hidden = false;
    if (!detail.ok) {
      box.innerHTML = '<article class="card"><p class="note">' + esc(detail.reason || "沒有明細") + "</p></article>";
      return;
    }
    const q = detail.quote;
    const own = detail.ownership || {};
    const m = detail.margins || {};
    const per = detail.per;
    // 順序：行情 → 三率 → EPS／估值摘要 → 籌碼 → 量能（與上方投資分析表互補）
    const quoteHtml = q
      ? '<article class="card"><h3>0. 今日行情 ' + esc(q.date.slice(5)) + "</h3><p>收 " + fmt(q.close) +
        ' <span class="' + pctClass((q.spread || 0) / (q.close - (q.spread || 0) || 1)) + '">' +
        (q.spread > 0 ? "+" : "") + fmt(q.spread) + "</span></p><p>最高 " + fmt(q.high) + " · 最低 " + fmt(q.low) +
        " · 成交 " + (q.volume != null ? Math.round(q.volume / 1000).toLocaleString("zh-Hant") + " 張" : "—") +
        "</p></article>"
      : "";
    const finHtml = '<article class="card"><h3>1. 財務三率（毛利／營益／淨利）</h3><ul class="stat-list">' +
      "<li><span>毛利率</span><strong>" + formatRateTriple(m.grossHist || [m.gross], m.grossTrend) + "</strong></li>" +
      "<li><span>營益率</span><strong>" + formatRateTriple(m.opHist || [m.op], m.opTrend) + "</strong></li>" +
      "<li><span>淨利率</span><strong>" + formatRateTriple(m.netHist || [m.net], m.netTrend) + "</strong></li>" +
      '</ul><p class="fine">依序本季／上季／上上季；符號為本季對上季。資料截至 ' + esc(m.date || "—") + "。</p></article>";
    const epsHtml = '<article class="card"><h3>2. EPS／本益比明細</h3><table class="eps-table"><thead><tr><th>年</th><th>EPS</th><th>別</th></tr></thead><tbody>' +
      (detail.epsYears || []).map(function (row) {
        return "<tr><td>" + row.year + "</td><td>" + (row.eps == null ? "—" : row.eps.toFixed(2)) + "</td><td>" + esc(row.kind) + "</td></tr>";
      }).join("") + "</tbody></table><p>本益比 " + (per && per.per != null ? per.per.toFixed(2) + " 倍" : "—") +
      " · 股價淨值比 " + (per && per.pbr != null ? per.pbr.toFixed(2) : "—") +
      " · 殖利率 " + (per && per.yield != null ? per.yield.toFixed(2) + "%" : "—") +
      '</p><p class="fine">前兩年為財報季 EPS 加總；今年未滿四季會年化。後兩年依近兩年成長粗估，不是券商正式預估。合理價見上方投資分析表。</p></article>';
    const chipsHtml = '<article class="card"><h3>3. 今日籌碼日報 ' + esc((detail.chipDate || "").slice(5)) +
      '</h3><div class="chip-grid">' + (detail.chipCards || []).map(function (c) {
        return '<div class="chip-cell"><span class="tag ' + c.tone.cls + '">' + esc(c.tone.label) +
          "</span><div>" + esc(c.name) + '</div><strong class="' + (c.net > 0 ? "up" : c.net < 0 ? "down" : "") + '">' +
          lotsText(c.net) + "</strong></div>";
      }).join("") + '</div><p class="fine">依當日買賣超佔成交比重粗分大買／中買／中立／中賣／大賣。</p></article>';
    const ownHtml = '<article class="card"><h3>4. 籌碼分佈（近 5 日）</h3><ul class="stat-list">' +
      "<li><span>外資持股占比</span><strong>" + pctText(own.foreignPct) + "</strong></li>" +
      "<li><span>外資剩餘可投資占比</span><strong>" + pctText(own.foreignRemain) + "</strong></li>" +
      '<li><span>近 5 日外資買賣超</span><strong class="' + ((own.flow5 && own.flow5.foreign) > 0 ? "up" : "down") + '">' + lotsText(own.flow5 && own.flow5.foreign) + "</strong></li>" +
      '<li><span>近 5 日投信買賣超</span><strong class="' + ((own.flow5 && own.flow5.trust) > 0 ? "up" : "down") + '">' + lotsText(own.flow5 && own.flow5.trust) + "</strong></li>" +
      '<li><span>近 5 日自營買賣超</span><strong class="' + ((own.flow5 && own.flow5.dealer) > 0 ? "up" : "down") + '">' + lotsText(own.flow5 && own.flow5.dealer) + "</strong></li>" +
      '<li><span>近 5 日法人合計</span><strong class="' + ((own.flow5 && own.flow5.total) > 0 ? "up" : "down") + '">' + lotsText(own.flow5 && own.flow5.total) + "</strong></li>" +
      '</ul><p class="fine">持股占比目前公開資料主要是外資；投信／自營以近 5 日買賣超代表法人籌碼流向。</p></article>';
    const volHtml = '<article class="card"><h3>5. 近 60 日成交張數</h3><ul class="vol-list">' +
      (detail.volumes || []).map(function (row) {
        return "<li><span>" + esc(row.date.slice(5)) + '</span><strong class="' + (row.spread > 0 ? "up" : row.spread < 0 ? "down" : "") + '">' +
          row.lots.toLocaleString("zh-Hant") + "</strong></li>";
      }).join("") + "</ul></article>";
    let healthHtml = "";
    if (chipx && chipx.ok) {
      const lights = healthLightsHtml(chipx.lights);
      const broker = chipx.broker && chipx.broker.ok && chipx.broker.latest ? chipx.broker.latest : null;
      const brokerHtml = broker
        ? '<p class="fine">家數差 ' + broker.brokerDiff +
          " · 前15買超 " + Math.round(broker.buySum / 1000) + " 張 · 前15賣超 " +
          Math.round(broker.sellSum / 1000) + " 張</p>" +
          "<h4>買超前 8</h4><ul class=\"stat-list\">" +
          broker.topBuy.slice(0, 8).map(function (r) {
            return "<li><span>" + esc(r.name) + '</span><strong class="up">+' +
              Math.round(r.net / 1000).toLocaleString("zh-Hant") + " 張</strong></li>";
          }).join("") + "</ul>" +
          (broker.dayTrade && broker.dayTrade.length
            ? "<h4>隔日沖／當沖活躍</h4><ul class=\"stat-list\">" + broker.dayTrade.slice(0, 5).map(function (r) {
              return "<li><span>" + esc(r.name) + "</span><strong>買 " + Math.round(r.buy / 1000) +
                "／賣 " + Math.round(r.sell / 1000) + "</strong></li>";
            }).join("") + "</ul>"
            : "")
        : '<p class="fine">' + esc(chipx.note || "") + "</p>";
      healthHtml = '<article class="card"><h3>6. 籌碼健檢 · ' + esc(chipx.bias) +
        ' <span class="tag ' + (chipx.tone && chipx.tone.cls || "") + '">' + esc(chipx.tone && chipx.tone.label || "") +
        "</span></h3><ul class=\"stat-list health-list\">" + lights +
        "</ul><ul class=\"stat-list\">" +
        "<li><span>主力成本 20 日</span><strong>" + (chipx.cost20 != null ? fmt(chipx.cost20) : "—") + "</strong></li>" +
        "<li><span>主力成本 60 日</span><strong>" + (chipx.cost60 != null ? fmt(chipx.cost60) : "—") + "</strong></li>" +
        "<li><span>集中度近似 5 日</span><strong>" + (chipx.conc && chipx.conc.d5 != null ? (chipx.conc.d5 * 100).toFixed(1) + "%" : "—") + "</strong></li>" +
        "</ul>" + brokerHtml + "</article>";
    }
    const srcNote = (detail.dataSource && detail.dataSource.length)
      ? '<p class="fine">資料來源：' + esc(detail.dataSource.join("、")) +
        (detail.fundNote ? "。" + esc(detail.fundNote) : "") + "</p>"
      : (detail.fundNote ? '<p class="fine">' + esc(detail.fundNote) + "</p>" : "");
    box.innerHTML = quoteHtml + finHtml + epsHtml + chipsHtml + ownHtml + healthHtml + volHtml + srcNote;
  }

  async function loadStockDetail(row) {
    const box = $("stock-detail");
    const mopsBox = $("stock-mops");
    const investBox = $("stock-invest");
    if (!box) return;
    if (!row) {
      stockChipCostLines = null;
      renderStockInvest(null);
      renderStockDetail(null);
      if (mopsBox) { mopsBox.hidden = true; mopsBox.innerHTML = ""; }
      return;
    }
    box.hidden = false;
    box.innerHTML = '<article class="card"><p class="status">正在讀籌碼與財務…</p></article>';
    if (investBox) {
      investBox.hidden = false;
      investBox.innerHTML = '<article class="card"><p class="status">正在建立投資分析表…</p></article>';
    }
    if (mopsBox) {
      mopsBox.hidden = false;
      mopsBox.innerHTML = '<article class="card"><p class="status">正在讀公開資訊（營收／財報／股利）…</p></article>';
    }
    try {
      const tasks = [
        M.stockInvestPlan
          ? M.stockInvestPlan(row.secid, row.code)
          : M.stockDetail(row.secid, row.code).then(function (d) {
            return { ok: false, detail: d, reason: "投資分析模組未載入" };
          }),
        (C && C.analyzeChip)
          ? C.analyzeChip(row.code || M.twStockId(row.secid, row.code)).catch(function () { return null; })
          : Promise.resolve(null)
      ];
      const got = await Promise.all(tasks);
      if (!state.stock || state.stock.secid !== row.secid) return;
      const invest = got[0];
      const chipx = got[1];
      const disclose = invest && invest.disclose ? invest.disclose : null;
      if (chipx && chipx.ok) {
        stockChipCostLines = { cost20: chipx.cost20, cost60: chipx.cost60 };
        if (state.stockPlot) drawStock();
      } else {
        stockChipCostLines = null;
      }
      renderStockInvest(invest && invest.ok ? invest : null);
      const detail = invest && invest.detail && invest.detail.ok ? invest.detail : null;
      if (detail) renderStockDetail(detail, chipx);
      else {
        box.innerHTML = '<article class="card"><p class="note">' +
          esc((invest && invest.reason) || "明細讀取失敗") + "</p></article>";
      }
      if (mopsBox) {
        if (disclose && disclose.ok) renderMops(disclose, mopsBox);
        else {
          mopsBox.innerHTML = '<article class="card"><p class="note">' +
            esc((disclose && disclose.reason) || "公開資訊讀取失敗") + "</p></article>";
        }
      }
      syncStockDetailsUi();
    } catch (err) {
      if (!state.stock || state.stock.secid !== row.secid) return;
      stockChipCostLines = null;
      box.innerHTML = '<article class="card"><p class="note">' + esc(err.message || "明細讀取失敗") + "</p></article>";
      if (investBox) {
        investBox.innerHTML = '<article class="card"><p class="note">' +
          esc(err.message || "投資分析讀取失敗") + "</p></article>";
      }
      if (mopsBox) {
        mopsBox.innerHTML = '<article class="card"><p class="note">' +
          esc(err.message || "公開資訊讀取失敗") + "</p></article>";
      }
    }
  }

  function openSymbol(row) {
    if (!row) return;
    state.stock = row;
    state.stockBack = "watch";
    state.focus = null;
    state.focusFrom = null;
    state.stockRange = "1d";
    state.stockCustom = false;
    state.stockStyle = "line";
    state.stockPlot = null;
    state.stockHoldLines = null;
    stockChipCostLines = null;
    stockLivePv = null;
    stockLiveTape = [];
    stockLiveLastKey = "";
    stockSessionGen += 1;
    const actorsBox = $("stock-actors");
    if (actorsBox) { actorsBox.hidden = true; actorsBox.innerHTML = ""; }
    setView("stock");
  }

  async function addFromForm() {
    const raw = ($("watch-q") && $("watch-q").value) || "";
    const parts = splitWatchQuery(raw);
    const shares = $("watch-shares").value;
    const cost = $("watch-cost").value;
    const btn = $("watch-add");
    if (btn) btn.disabled = true;
    $("watch-status").textContent = parts.length > 1 ? ("正在加入 " + parts.length + " 檔…") : "正在加入…";
    try {
      if (parts.length > 1) {
        const ok = [];
        const miss = [];
        for (let i = 0; i < parts.length; i++) {
          const hit = await resolveWatchToken(parts[i]);
          if (!hit) {
            miss.push(parts[i]);
            continue;
          }
          // 批次加入：先不重繪，避免 20 次 refresh 互搶／只刷到半套
          savePosition({
            secid: hit.secid,
            code: hit.code,
            name: hit.name,
            market: hit.market || "台股",
            shares: shares,
            cost: cost
          }, { silent: true });
          ok.push(hit.code || parts[i]);
        }
        state.picks.watch = null;
        $("watch-pick").textContent = "";
        $("watch-pick").hidden = true;
        $("watch-q").value = "";
        $("watch-shares").value = "";
        $("watch-cost").value = "";
        $("watch-hits").innerHTML = "";
        if (!ok.length) {
          $("watch-status").textContent = "找不到：" + miss.join("、");
          return;
        }
        $("watch-status").textContent = "已加入 " + ok.length + " 檔" +
          (miss.length ? ("；找不到 " + miss.join("、")) : "") + "，正在抓股價…";
        setWatchCompose(false);
        renderWatch(true);
        paintWatchQuotes().then(function () {
          if ($("watch-status")) {
            $("watch-status").textContent = "已加入 " + ok.length + " 檔" +
              (miss.length ? ("；找不到 " + miss.join("、")) : "");
          }
        }).catch(function () { /* ignore */ });
        return;
      }

      let row = state.picks.watch;
      if (!row && parts[0]) row = await resolveWatchToken(parts[0]);
      if (!row) {
        $("watch-status").textContent = "先輸入代號（可用逗號多檔）或點一個搜尋結果。";
        return;
      }
      savePosition({
        secid: row.secid,
        code: row.code,
        name: row.name,
        market: row.market,
        shares: shares,
        cost: cost
      });
      state.picks.watch = null;
      $("watch-pick").textContent = "";
      $("watch-pick").hidden = true;
      $("watch-q").value = "";
      $("watch-shares").value = "";
      $("watch-cost").value = "";
      $("watch-hits").innerHTML = "";
      $("watch-status").textContent = "已加入 " + (row.code || row.name);
      setWatchCompose(false);
    } catch (err) {
      $("watch-status").textContent = err.message || "加入失敗";
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  function renderImport() {
    const box = $("import-box");
    if (!importRows.length) {
      box.innerHTML = "";
      return;
    }
    box.innerHTML = importRows.map(function (row, idx) {
      const note = row.note ? "<small>" + esc(row.note) + "</small>" : "";
      const miss = row.secid ? "" : "<small>找不到這個代號，這列會略過。</small>";
      return '<div class="item"><div><strong>' + esc(row.name || row.code) + "</strong> " + esc(row.code) +
        miss + note +
        '<div class="grid2"><input data-import-shares="' + idx + '" inputmode="numeric" value="' + esc(row.shares) + '" aria-label="股數">' +
        '<input data-import-cost="' + idx + '" inputmode="decimal" value="' + esc(row.cost) + '" aria-label="買價"></div></div></div>';
    }).join("") + '<button id="import-ok" class="primary" type="button">匯入這些持股</button>';
  }

  function commitImport() {
    let n = 0;
    importRows.forEach(function (row) {
      if (!row.secid) return;
      savePosition(row);
      n += 1;
    });
    importRows = [];
    renderImport();
    $("watch-status").textContent = n ? "已匯入 " + n + " 檔。" : "沒有可匯入的代號。";
    if (n) setWatchCompose(false);
  }

  function usefulWatchName(name) {
    let n = String(name || "").replace(/現股/g, "").replace(/[時人之]+$/g, "").trim();
    n = n.replace(/^(主動)/, "$1");
    if (/野村台灣/.test(n)) n = "主動野村台灣50";
    if (/統一台股增長/.test(n)) n = "主動統一台股增長";
    if (/統一升級/.test(n)) n = "主動統一升級50";
    if (/統一\s*FANG|FANG\+|FANG＋/i.test(n)) n = "統一FANG+";
    if (/國泰永續|永續高股息/.test(n)) n = "國泰永續高股息";
    if (/復華台灣科技|科技優息/.test(n)) n = "復華台灣科技優息";
    if (/^台達電/.test(n)) n = "台達電";
    if (/^台積電/.test(n)) n = "台積電";
    if (/^金寶/.test(n)) n = "金寶";
    if (/^吉茂/.test(n)) n = "吉茂";
    if (/^永豐金/.test(n)) n = "永豐金";
    if (/^廣達/.test(n)) n = "廣達";
    if (/^欣興/.test(n)) n = "欣興";
    if (/^智邦/.test(n)) n = "智邦";
    return n.length >= 2 && /[\u4e00-\u9fff]/.test(n) ? n : "";
  }

  async function resolveParsed(parsed) {
    const tasks = (parsed || []).map(async function (row) {
      let hit = null;
      const want = String(row.code || "").toUpperCase();
      const byName = usefulWatchName(row.name);
      try {
        const found = await M.search(row.code || byName || "");
        hit = found.find(function (item) {
          return String(item.code).toUpperCase() === want && item.market === "台股";
        }) || found.find(function (item) {
          return String(item.code).toUpperCase() === want;
        }) || null;
        if (!hit && byName) {
          hit = found.find(function (item) {
            return item.market === "台股" && (
              String(item.name || "").indexOf(byName.slice(0, 2)) >= 0 ||
              byName.indexOf(String(item.name || "").slice(0, 2)) >= 0
            );
          }) || found.find(function (item) { return item.market === "台股"; }) || null;
        }
      } catch (err) { /* 單一代號失敗就留白，讓使用者改 */ }
      if (!hit && byName && want) {
        try {
          const named = await M.search(byName);
          hit = named.find(function (item) {
            return item.market === "台股" && (
              String(item.name || "").indexOf(byName.slice(0, 2)) >= 0 ||
              byName.indexOf(String(item.name || "").slice(0, 2)) >= 0
            );
          }) || named.find(function (item) { return item.market === "台股"; }) || null;
        } catch (err) { /* 名稱備援失敗就用代號結果 */ }
      }
      const known = ({
        "00403A": "主動統一升級50",
        "00985A": "主動野村台灣50",
        "3702": "大聯大",
        "2308": "台達電",
        "2345": "智邦",
        "2382": "廣達",
        "3037": "欣興",
        "3189": "景碩",
        "6274": "台燿"
      })[want] || "";
      const item = {
        code: hit ? hit.code : row.code,
        name: hit ? hit.name : (known || byName || row.code),
        secid: hit ? hit.secid : (want ? "178." + want : ""),
        market: hit ? hit.market : "台股",
        shares: row.shares,
        cost: "",
        note: ""
      };
      if (!item.secid && item.code) item.secid = "178." + String(item.code).toUpperCase();
      const existed = (book.watch || []).find(function (entry) {
        return (item.secid && entry.secid === item.secid) ||
          (want && String(entry.code || "").toUpperCase() === want);
      });
      if (existed && Number(existed.cost) > 0) {
        item.cost = String(existed.cost);
        item.note = "沿用自選買價";
      }
      const costOk = row.cost > 0 && row.cost !== row.shares && row.cost < 100000;
      if (costOk) {
        item.cost = (Math.round(row.cost * 100) / 100).toFixed(2);
        item.note = row.note || "匯入成本";
      } else if (!(Number(item.cost) > 0) && item.secid && (row.pct != null || row.pnl != null)) {
        try {
          const map = await M.quoteMap([item.secid]);
          const quote = map[item.secid];
          if (quote && quote.price > 0 && row.shares > 0) {
            let cost = null;
            let note = "";
            if (row.pct != null && isFinite(row.pct) && Math.abs(row.pct) < 80 && row.pct !== -100) {
              cost = quote.price / (1 + row.pct / 100);
              note = "現價 " + fmt(quote.price) + "，獲利 " + row.pct + "%，回推買價";
            } else if (row.pnl != null) {
              cost = quote.price - row.pnl / row.shares;
              note = "現價 " + fmt(quote.price) + "，損益 " + row.pnl + "，回推買價";
            }
            if (cost > 0) {
              item.cost = (Math.round(cost * 100) / 100).toFixed(2);
              item.note = note;
            }
          }
        } catch (err) { /* 沒報價就讓使用者自己填買價 */ }
      }
      if (!(Number(item.cost) > 0)) {
        item.cost = "";
        item.note = "JSON 無成本，請補買價（不會清掉原買價）";
      }
      return item;
    });
    return Promise.all(tasks);
  }

  async function readFubonHoldingsJson(file) {
    // 匯入富邦 JSON 入口已取消；保留函式供匯出對稱／除錯
    if (!file) return;
    const status = $("watch-status");
    if (status) status.textContent = "已取消匯入富邦 JSON，請改用上方「加入」手動新增。";
  }


  function moneyFrom(which) {
    if (which === "news") {
      book.capital = Number($("news-capital").value) || book.capital;
      book.riskPct = Number($("news-risk").value) || book.riskPct;
    } else {
      book.capital = Number($("idea-capital").value) || book.capital;
      book.riskPct = Number($("idea-risk").value) || book.riskPct;
    }
    scheduleSave();
    return { capital: book.capital, riskPct: book.riskPct };
  }

  function ideaLimit() {
    const n = Math.floor(Number($("idea-count").value));
    const limit = Math.max(1, Math.min(20, isFinite(n) && n > 0 ? n : 5));
    $("idea-count").value = String(limit);
    return limit;
  }

  async function runIdeas() {
    const money = moneyFrom("idea");
    const limit = ideaLimit();
    $("idea-run").disabled = true;
    $("idea-status").textContent = "開始掃描…";
    $("idea-out").innerHTML = "";
    try {
      const report = await M.scan({
        market: "台股",
        limit: limit,
        capital: money.capital,
        riskPct: money.riskPct,
        onProgress: function (done, total, name) {
          $("idea-status").textContent = "正在讀 " + name + "（" + done + "/" + total + "）";
        }
      });
      $("idea-status").textContent = "掃了 " + report.scanned + " 檔，可進場 " + report.tradable + " 檔。以下是分數最高的 " + report.ideas.length + " 檔。";
      $("idea-out").innerHTML = report.ideas.map(function (item) {
        return '<article class="card"><p><span class="badge ' + (item.badge === "可進場" ? "go" : "") + '">' + esc(item.badge) +
          "</span> " + item.rank + ". " + esc(item.name) + " " + esc(item.code) + " · " + esc(item.market) + " · " + esc(item.setup) +
          "</p><p>進場 " + fmt(item.entry) + " · 停損 " + fmt(item.stop) + " · 停利 " + fmt(item.target) +
          " · 風報比 " + (item.rr || "—") + "</p><p>單筆風險約 " + fmt(item.riskCash) + "，建議股數 " + item.shares + "。</p><p>" +
          item.reasons.map(esc).join("</p><p>") + "</p><p>" + esc(item.fundamental) + "</p></article>";
      }).join("") + '<p class="fine">規則試算，不是下單建議。</p>';
    } catch (err) {
      $("idea-status").textContent = err.message || "掃描失敗";
    } finally {
      $("idea-run").disabled = false;
    }
  }

  async function runTech() {
    const pick = state.picks.tech;
    if (!pick) { $("tech-status").textContent = "先選一個標的。"; return; }
    $("tech-run").disabled = true;
    $("tech-status").textContent = "正在拆日線與週線…";
    try {
      const r = await M.technical(pick.secid);
      $("tech-status").textContent = "";
      $("tech-out").innerHTML = '<article class="card"><h3>' + esc(r.name) + " · " + esc(r.verdict) + "</h3><p>收盤 " + fmt(r.close) +
        "</p><ol>" + r.steps.map(function (step) {
          return '<li class="' + (step.pass ? "pass" : "fail") + '">' + esc(step.name) + "：" + esc(step.detail) + "</li>";
        }).join("") + "</ol><p>支撐 " + (r.supports.map(fmt).join("、") || "附近沒有擺動低點") +
        "</p><p>壓力 " + (r.resistances.map(fmt).join("、") || "附近沒有擺動高點") +
        "</p><p>" + esc(r.trend) + "</p><p>" + r.mas.map(function (m) {
          return m.name + " " + fmt(m.value) + (m.above ? "（價在之上）" : "（價在之下）");
        }).join(" · ") + "</p><p>" + esc(r.momentum) + "</p><p>" + esc(r.weekly) +
        "</p><p class=\"fine\">買進要四項都過；賣出要均線、MACD、RSI 與週線同時偏空；其餘觀望。</p></article>";
    } catch (err) {
      $("tech-status").textContent = err.message || "分析失敗";
    } finally {
      $("tech-run").disabled = false;
    }
  }

  async function runAdvise() {
    const pick = state.picks.advise;
    if (!pick) { $("advise-status").textContent = "先選一個標的（可點自選）。"; return; }
    $("advise-run").disabled = true;
    $("advise-status").textContent = "正在讀基本面、籌碼與 K 線…";
    try {
      const r = await M.stockAdvice(pick.secid, pick.code);
      if (!r.ok) {
        $("advise-status").textContent = r.reason || "無法研判";
        $("advise-out").innerHTML = "";
        return;
      }
      $("advise-status").textContent = "";
      const adviceCls = r.advice.indexOf("買") >= 0 ? "up" : r.advice.indexOf("賣") >= 0 || r.advice.indexOf("減") >= 0 ? "down" : "";
      const fundLis = (r.fund.notes || []).map(function (n) { return "<li>" + esc(n) + "</li>"; }).join("");
      const chipLis = (r.chip.notes || []).map(function (n) { return "<li>" + esc(n) + "</li>"; }).join("");
      const buyLis = (r.buyPoints || []).map(function (n) { return "<li>" + esc(n) + "</li>"; }).join("");
      const sellLis = (r.sellPoints || []).map(function (n) { return "<li>" + esc(n) + "</li>"; }).join("");
      const patLis = (r.patterns || []).slice(0, 6).map(function (p) {
        const cls = p.bias === "多" ? "up" : p.bias === "空" ? "down" : "";
        return "<li><span class=\"k-date\">" + esc((p.date || "").slice(5)) + "</span> " +
          '<strong class="' + cls + '">' + esc(p.name) + "</strong> " + esc(p.detail) + "</li>";
      }).join("");
      const techLine = r.tech
        ? "<p>技術結論 " + esc(r.tech.verdict) + " · " + esc(r.tech.momentum || "") + " · " + esc(r.tech.weekly || "") + "</p>"
        : "<p class=\"fine\">技術條件這次沒算完，改以籌碼與 K 線為主。</p>";
      $("advise-out").innerHTML = '<article class="card"><h3>' + esc(r.name) + " " + esc(r.code) +
        ' · <span class="' + adviceCls + '">' + esc(r.advice) + "</span></h3>" +
        "<p>現價 " + fmt(r.close) + (r.atr != null ? " · ATR(14) " + fmt(r.atr) : "") +
        " · 綜合分 " + esc(String(r.score)) + "</p>" + techLine +
        "<h4>基本面</h4><ul class=\"stat-list\">" + fundLis + "</ul>" +
        "<h4>籌碼面" + (r.chip.date ? "（" + esc(String(r.chip.date).slice(5)) + "）" : "") + "</h4><ul class=\"stat-list\">" + chipLis + "</ul>" +
        "<h4>K線買點</h4><ul>" + buyLis + "</ul>" +
        "<h4>K線賣點／停損</h4><ul>" + sellLis + "</ul>" +
        (patLis ? "<h4>近期型態</h4><ul>" + patLis + "</ul>" : "") +
        '<p class="fine">規則試算，不是投資建議。盤中法人買賣超可能尚未公告。</p></article>';
    } catch (err) {
      $("advise-status").textContent = err.message || "研判失敗";
    } finally {
      $("advise-run").disabled = false;
    }
  }

  async function runNews() {
    const pick = state.picks.news;
    if (!pick) { $("news-status").textContent = "先選一個標的。"; return; }
    const text = $("news-text").value.trim();
    if (!text) { $("news-status").textContent = "先貼上新聞。"; return; }
    const money = moneyFrom("news");
    $("news-run").disabled = true;
    $("news-status").textContent = "正在對照價格…";
    try {
      const r = await M.newsPlan({ secid: pick.secid, text: text, capital: money.capital, riskPct: money.riskPct });
      $("news-status").textContent = "";
      const seen = r.noTime
        ? "<p>內文沒有明確的已發生或未來時點，不把句子硬分成已反映。</p>"
        : "<p>較像已經公開：" + (r.seen.map(esc).join("；") || "沒有") + "</p><p>較像尚未完全反映：" + (r.unseen.map(esc).join("；") || "沒有") + "</p>";
      $("news-out").innerHTML = '<article class="card"><h3>' + esc(r.name) + " · 方向 " + esc(r.bias) + "</h3><p>現價 " + fmt(r.close) +
        "。短線波動區間 " + fmt(r.shortRange[0]) + "～" + fmt(r.shortRange[1]) + "（約 1.2 倍 ATR）。</p><p>較長區間 " +
        fmt(r.longRange[0]) + "～" + fmt(r.longRange[1]) + "。" + esc(r.weeklyNote) + "</p><p>" + esc(r.pricedText) + "</p>" +
        seen + "<p>" + esc(r.fundamental) + "</p><p>部位：單筆風險 " + fmt(r.riskCash) + "，停損 " + fmt(r.stop) +
        "，約 " + r.shares + " 股。失效條件：收盤跌破停損，或新聞裡的未來事項被公司否認。</p><p class=\"fine\">詞彙與波動只是估計，不是事件研究。</p></article>";
    } catch (err) {
      $("news-status").textContent = err.message || "轉換失敗";
    } finally {
      $("news-run").disabled = false;
    }
  }

  async function runTest() {
    const pick = state.picks.test;
    if (!pick) { $("test-status").textContent = "先選一個標的。"; return; }
    $("test-run").disabled = true;
    $("test-status").textContent = "正在回測…";
    try {
      const r = await M.backtest({ secid: pick.secid, strategy: $("test-strategy").value, range: $("test-range").value });
      const m = r.metrics;
      const pf = m.profitFactor == null ? "無虧損單" : m.profitFactor.toFixed(2);
      $("test-status").textContent = "";
      $("test-out").innerHTML = '<article class="card"><h3>' + esc(r.name) + "</h3><p>" + esc(r.strategy) + " · " + esc(r.rangeLabel) +
        " · " + r.bars + " 根日線。收盤價成交，未扣成本。" + (m.open ? " 最後一筆尚未平倉，不計入勝率。" : "") +
        "</p><p>交易 " + m.trades + " 筆 · 勝率 " + (m.winRate == null ? "—" : (m.winRate * 100).toFixed(1) + "%") +
        " · 獲利因子 " + pf + " · 最大回撤 " + (m.maxDD * 100).toFixed(1) + "% · 平均報酬 " + (m.avg * 100).toFixed(2) +
        "%</p><h3>改進</h3><ul>" + r.tips.map(function (tip) { return "<li>" + esc(tip) + "</li>"; }).join("") + "</ul></article>";
    } catch (err) {
      $("test-status").textContent = err.message || "回測失敗";
    } finally {
      $("test-run").disabled = false;
    }
  }

  function renderHoldings() {
    const box = $("risk-list");
    if (!book.holdings.length) {
      box.innerHTML = '<p class="note">還沒有持股。搜尋後輸入股數與成本。</p>';
      return;
    }
    box.innerHTML = book.holdings.map(function (item, idx) {
      if (item.name) item.name = twName(item.name);
      if (item.market) item.market = twName(item.market);
      return '<div class="item"><div><strong>' + esc(item.name) + "</strong> " + esc(item.code) +
        '<div class="grid2"><input data-shares="' + idx + '" inputmode="decimal" value="' + esc(item.shares) + '" aria-label="股數">' +
        '<input data-cost="' + idx + '" inputmode="decimal" value="' + esc(item.cost) + '" aria-label="成本"></div></div>' +
        '<button type="button" class="danger" data-del-hold="' + idx + '">移除</button></div>';
    }).join("");
  }

  async function runRisk() {
    $("risk-run").disabled = true;
    $("risk-status").textContent = "正在算權重與相關…";
    book.profile = $("risk-profile").value;
    scheduleSave();
    try {
      const r = await M.riskReport({ holdings: book.holdings, profile: book.profile });
      $("risk-status").textContent = "";
      const cash = r.cashFrac == null ? "beta 偏低，不必為了把跌幅壓半而大幅減碼。" :
        "若要把大盤跌 20% 時的估計跌幅壓到約 10%，可把約 " + Math.round(r.cashFrac * 100) + "% 的持股換成現金，優先減 beta 較高的部位。";
      $("risk-out").innerHTML = '<article class="card"><p>市值合計 ' + fmt(r.total) + " · 組合 beta " + r.beta.toFixed(2) +
        "（對標普500）· 大盤跌 20% 時估計約跌 " + (r.drop * 100).toFixed(1) + "%</p><table><tr><th>標的</th><th>權重</th><th>beta</th><th>未實現</th></tr>" +
        r.rows.map(function (row) {
          const label = (row.name && String(row.name).trim()) || row.code || "—";
          return "<tr><td>" + esc(label) + "</td><td>" + (row.weight * 100).toFixed(1) + "%</td><td>" +
            (row.beta == null ? "—" : row.beta.toFixed(2)) + "</td><td>" + (row.pnl == null ? "—" : fmt(row.pnl)) + "</td></tr>";
        }).join("") + "</table><h3>弱點</h3><ul>" + r.weak.map(function (line) { return "<li>" + esc(line) + "</li>"; }).join("") +
        "</ul><h3>再平衡</h3><ul>" + r.plan.map(function (row, i) {
          const src = (r.rows && r.rows[i]) || row;
          const label = (src.name && String(src.name).trim()) || row.code || "—";
          return "<li>" + esc(label) + " " + (row.from * 100).toFixed(1) + "% → " + (row.to * 100).toFixed(1) + "%</li>";
        }).join("") + "</ul>" + (r.cashLeft > 0.01 ? "<p>超過上限的部分約 " + (r.cashLeft * 100).toFixed(1) + "% 先留現金。</p>" : "") +
        "<p>" + cash + "</p><p class=\"fine\">beta 用近 180 個交易日，相關高於 0.75 才標成隱藏連動。</p></article>";
    } catch (err) {
      $("risk-status").textContent = err.message || "計算失敗";
    } finally {
      $("risk-run").disabled = false;
    }
  }

  function renderJournal() {
    const rows = book.journal.slice().sort(function (a, b) { return String(b.date || "").localeCompare(String(a.date || "")); });
    $("j-list").innerHTML = rows.length ? rows.slice(0, 20).map(function (item) {
      return '<div class="item"><div><strong>' + esc(item.date) + " " + esc(item.name || item.code) + "</strong><small>" +
        esc(item.side) + (item.missed ? " · 錯過" : "") + " " + esc(item.emotion || "") + "</small></div>" +
        '<button type="button" class="danger" data-del-j="' + esc(item.id) + '">刪</button></div>';
    }).join("") : '<p class="note">還沒有交易紀錄。</p>';
  }

  function addJournal() {
    const pick = state.picks.journal;
    if (!pick) { $("j-status").textContent = "先選標的。"; return; }
    if (!$("j-date").value) { $("j-status").textContent = "先填日期。"; return; }
    book.journal.push({
      id: Date.now().toString(36),
      date: $("j-date").value,
      secid: pick.secid,
      code: pick.code,
      name: pick.name,
      side: $("j-side").value,
      entry: $("j-entry").value,
      exit: $("j-exit").value,
      qty: $("j-qty").value,
      stop: $("j-stop").value,
      emotion: $("j-emotion").value,
      missed: $("j-missed").checked,
      note: $("j-note").value.trim()
    });
    if (book.journal.length > 100) book.journal = book.journal.slice(-100);
    scheduleSave();
    $("j-note").value = "";
    $("j-missed").checked = false;
    $("j-status").textContent = "已寫入。";
    renderJournal();
  }

  function runJournal() {
    const r = M.reviewJournal(book.journal);
    $("j-status").textContent = "";
    $("j-out").innerHTML = '<article class="card"><p>最近 ' + r.sample + " 筆，其中完成進出 " + r.filled + " 筆、錯過 " + r.missed +
      " 筆。勝率 " + (r.winRate == null ? "—" : (r.winRate * 100).toFixed(0) + "%") +
      "。平均獲利 " + (r.avgWin * 100).toFixed(1) + "%，平均虧損 " + (r.avgLoss * 100).toFixed(1) +
      "%。沒寫停損 " + r.noStop + " 筆。</p><h3>行為</h3><ul>" + r.biases.map(function (line) {
        return "<li>" + esc(line) + "</li>";
      }).join("") + "</ul><h3>立刻可執行的三條</h3><ol>" + r.rules.map(function (line) {
        return "<li>" + esc(line) + "</li>";
      }).join("") + "</ol>" + (r.small ? "<p class=\"fine\">樣本不到 5 筆，規則先當起步約束。</p>" : "") + "</article>";
  }

  let lastPredict = null;

  function predictCsvText(r) {
    const lines = [
      "項目,數值",
      "標的," + r.target,
      "預測區間," + r.horizon,
      "歷史期間," + r.history,
      "資料日," + r.asOf,
      "總分," + r.score,
      "方向," + r.grade,
      "回測筆數," + r.backtest.trials,
      "方向命中率," + (r.backtest.accuracy == null ? "" : (r.backtest.accuracy * 100).toFixed(1) + "%"),
      "",
      "因子,類別,權重,分數,報酬或淨額"
    ];
    r.parts.forEach(function (p) {
      lines.push([p.label, p.group, p.weight, p.score, p.ret].join(","));
    });
    lines.push("");
    lines.push("回測日期,分數,預測,實際,後續報酬");
    (r.backtest.samples || []).forEach(function (s) {
      lines.push([s.date, s.score, s.pred, s.actual, (s.futurePct * 100).toFixed(2) + "%"].join(","));
    });
    return lines.join("\n");
  }

  async function runPredict() {
    const horizon = $("predict-horizon").value;
    const history = $("predict-history").value;
    if (horizon === "stock" && !state.picks.predict) {
      $("predict-status").textContent = "個股模式請先選標的。";
      return;
    }
    $("predict-run").disabled = true;
    $("predict-csv").hidden = true;
    $("predict-status").textContent = "正在讀國際與法人資料…";
    $("predict-out").innerHTML = "";
    try {
      const pick = state.picks.predict;
      const r = await M.twPredict({
        horizon: horizon,
        history: history,
        secid: pick && pick.secid,
        code: pick && pick.code,
        name: pick && pick.name
      });
      lastPredict = r;
      const bt = r.backtest;
      const acc = bt.accuracy == null ? "—" : (bt.accuracy * 100).toFixed(1) + "%";
      $("predict-status").textContent = "";
      $("predict-out").innerHTML = '<article class="card">' +
        "<h3>" + esc(r.target) + " · " + esc(r.grade) + "（" + esc(r.band) + "）</h3>" +
        "<p>總分 <strong>" + r.score + "</strong>／資料日 " + esc(r.asOf) +
        " · 預測 " + esc(horizon) + " · 回測 " + esc(history) + "</p>" +
        "<p>歷史方向命中 " + acc + "（僅評 |分|≥30 的交易日，共 " + bt.trials + " 筆；偏多 " +
        bt.longN + "／偏空 " + bt.shortN + "）。這是方向強弱，不是漲跌機率保證。</p>" +
        "<h3>類別分數</h3><ul>" + r.groups.map(function (g) {
          return "<li>" + esc(g.label) + "：" + g.score + "</li>";
        }).join("") + "</ul>" +
        "<h3>主要因子</h3><table><tr><th>指標</th><th>分數</th></tr>" +
        r.parts.slice(0, 12).map(function (p) {
          return "<tr><td>" + esc(p.label) + "</td><td>" + p.score + "</td></tr>";
        }).join("") + "</table>" +
        "<h3>組合條件</h3><ul>" + r.combos.map(function (line) {
          return "<li>" + esc(line) + "</li>";
        }).join("") + "</ul>" +
        "<h3>已納入（原期貨／廣度／融資）</h3><ul>" + (r.included || []).map(function (line) {
          return "<li>" + esc(line) + "</li>";
        }).join("") + "</ul>" +
        "<h3>中期參考（產業／總經）</h3><ul>" + (r.midTerm || []).map(function (line) {
          return "<li>" + esc(line) + "</li>";
        }).join("") + "</ul>" +
        "<p class=\"fine\">" + esc(r.weightsNote) +
        " CSV 可匯入 Excel；若要做 Logistic／XGBoost，請用同一份歷史因子另開 Python 訓練。</p></article>";
      $("predict-csv").hidden = false;
    } catch (err) {
      $("predict-status").textContent = err.message || "預測失敗";
    } finally {
      $("predict-run").disabled = false;
    }
  }

  function downloadPredictCsv() {
    if (!lastPredict) return;
    const blob = new Blob(["\ufeff" + predictCsvText(lastPredict)], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "tw-predict-" + (lastPredict.asOf || "out") + ".csv";
    a.click();
    URL.revokeObjectURL(a.href);
  }

  let lastReport = null;

  function reportSortLabel(mode) {
    return ({
      pctDown: "漲跌％由高到低",
      pctUp: "漲跌％由低到高",
      foreignBuy: "外資買賣超（買超多）",
      foreignSell: "外資買賣超（賣超多）",
      instBuy: "三大法人買賣超（買超多）",
      instSell: "三大法人買賣超（賣超多）",
      amount: "成交金額由高到低"
    })[mode] || mode;
  }

  function fmtShareNet(n) {
    if (n == null || !isFinite(n)) return "—";
    const lots = n / 1000;
    const sign = lots > 0 ? "+" : "";
    return sign + lots.toLocaleString("zh-TW", { maximumFractionDigits: 0 }) + " 張";
  }

  function fmtAmt(n) {
    if (n == null || !isFinite(n)) return "—";
    if (Math.abs(n) >= 1e8) return (n / 1e8).toFixed(2) + " 億";
    if (Math.abs(n) >= 1e4) return (n / 1e4).toFixed(0) + " 萬";
    return n.toLocaleString("zh-TW");
  }

  function filterReportRows(rows, only) {
    return (rows || []).filter(function (row) {
      const code = String(row.code || "");
      // 4 碼且非 00xx（ETF 常見）視為一般上市股票
      const isStock = /^\d{4}$/.test(code) && !/^00/.test(code);
      if (only === "stock") return isStock;
      if (only === "etf") return !isStock;
      return true;
    });
  }

  function reportTableHtml(rows, limit, days) {
    const slice = rows.slice(0, limit);
    const multi = days > 1;
    return '<table class="report-table"><thead><tr>' +
      "<th>#</th><th>代號</th><th>名稱</th><th>收盤</th><th>" + (multi ? "區間漲跌" : "漲跌") + "</th><th>" +
      (multi ? "區間％" : "漲跌％") + "</th>" +
      "<th>" + (multi ? "外資合計" : "外資") + "</th><th>" + (multi ? "法人合計" : "三大法人") +
      "</th><th>" + (multi ? "成交合計" : "成交金額") + "</th></tr></thead><tbody>" +
      slice.map(function (row, i) {
        const cls = pctClass((row.pct || 0) / 100);
        const chg = row.change == null ? "—" :
          ((row.change > 0 ? "+" : "") + Number(row.change).toFixed(2));
        const p = row.pct == null ? "—" :
          ((row.pct > 0 ? "+" : "") + Number(row.pct).toFixed(2) + "%");
        return "<tr><td>" + (i + 1) + "</td><td>" + esc(row.code) + "</td><td>" + esc(row.name) +
          "</td><td class=\"num\">" + (row.close == null ? "—" : fmt(row.close)) +
          "</td><td class=\"num " + cls + "\">" + chg +
          "</td><td class=\"num " + cls + "\">" + p +
          "</td><td class=\"num " + pctClass(row.foreignNet || 0) + "\">" + fmtShareNet(row.foreignNet) +
          "</td><td class=\"num " + pctClass(row.instNet || 0) + "\">" + fmtShareNet(row.instNet) +
          "</td><td class=\"num\">" + fmtAmt(row.amount) + "</td></tr>";
      }).join("") + "</tbody></table>";
  }

  function buildReportView(pack, mode, only, limit) {
    const filtered = filterReportRows(pack.rows, only);
    const sorted = M.sortDailyReportRows(filtered, mode);
    const twii = pack.twii;
    const days = pack.days || 1;
    const rangeLabel = days > 1
      ? (pack.startDate + "～" + pack.date + "（" + days + " 日）")
      : pack.date;
    const fundLabel = pack.fundDateFrom && pack.fundDateFrom !== pack.fundDate
      ? (pack.fundDateFrom + "～" + pack.fundDate)
      : (pack.fundDate || "尚未公告");
    const summary = '<div class="report-summary">' +
      "<div><span>行情區間</span><strong>" + esc(rangeLabel) + "</strong></div>" +
      "<div><span>法人區間</span><strong>" + esc(fundLabel) + "</strong></div>" +
      "<div><span>加權收盤</span><strong class=\"" + (twii ? pctClass((twii.pct || 0) / 100) : "") + "\">" +
      (twii && twii.close != null ? fmt(twii.close) : "—") + "</strong></div>" +
      "<div><span>" + (days > 1 ? "加權區間漲跌" : "加權漲跌") + "</span><strong class=\"" +
      (twii ? pctClass((twii.pct || 0) / 100) : "") + "\">" +
      (twii && twii.change != null
        ? ((twii.change > 0 ? "+" : "") + Number(twii.change).toFixed(2) +
          "（" + (twii.pct > 0 ? "+" : "") + Number(twii.pct).toFixed(2) + "%）")
        : "—") + "</strong></div></div>";
    return {
      sorted: sorted,
      html: '<article class="card"><h3>' + esc(reportSortLabel(mode)) +
        " · " + days + " 日 · 前 " + Math.min(limit, sorted.length) + "／" + sorted.length + " 檔</h3>" +
        summary + reportTableHtml(sorted, limit, days) +
        '<p class="fine">來源：證交所 MI_INDEX、T86。區間漲跌＝迄日收盤相對區間首日收盤；買賣超／成交為區間加總（張＝千股）。</p></article>'
    };
  }

  function reportStandaloneHtml(pack, mode, only, limit) {
    const view = buildReportView(pack, mode, only, limit);
    return "<!DOCTYPE html><html lang=\"zh-Hant\"><head><meta charset=\"utf-8\">" +
      "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">" +
      "<title>盤後報表 " + esc(pack.date) + " " + (pack.days || 1) + "日</title>" +
      "<style>body{font-family:\"Noto Sans TC\",\"Microsoft JhengHei\",sans-serif;background:#10151b;color:#e7eef6;margin:16px}" +
      "table{width:100%;border-collapse:collapse;font-size:13px}th,td{border-bottom:1px solid #2c3846;padding:6px 4px;text-align:left}" +
      "td.num{text-align:right}.up{color:#ff6b6b}.down{color:#3dbe7a}h1{font-size:20px}" +
      ".fine{color:#93a0b0;font-size:12px}.summary{display:flex;flex-wrap:wrap;gap:12px;margin:12px 0}" +
      ".summary div{background:#1a222c;border-radius:8px;padding:8px 10px}</style></head><body>" +
      "<h1>三生有杏 · 盤後排序報表</h1>" +
      "<p class=\"fine\">" + esc(reportSortLabel(mode)) + " · " + (pack.days || 1) + " 日 · 行情 " +
      esc(pack.startDate || pack.date) + "～" + esc(pack.date) +
      " · 法人 " + esc(pack.fundDate || "尚未公告") + "</p>" + view.html +
      "</body></html>";
  }

  async function runReport() {
    const dateVal = ($("report-date").value || "").replace(/-/g, "");
    const days = Number($("report-range").value) || 1;
    const mode = $("report-sort").value || "pctDown";
    const only = $("report-only").value || "stock";
    const limit = Math.max(20, Math.min(500, Number($("report-limit").value) || 50));
    $("report-run").disabled = true;
    $("report-html").hidden = true;
    $("report-status").textContent = days > 1
      ? "正在讀最近 " + days + " 個交易日（較久，請稍候）…"
      : "正在讀證交所收盤與法人買賣超…";
    $("report-out").innerHTML = "";
    try {
      const pack = await M.twseDailyReport({
        date: dateVal,
        days: days,
        onProgress: function (p) {
          if (!p) return;
          if (p.phase === "mi") {
            $("report-status").textContent = "讀收盤行情 " + (p.done || 0) + "／" + (p.need || days) +
              (p.date ? "（" + p.date + "）" : "");
          } else if (p.phase === "fund") {
            $("report-status").textContent = "讀法人買賣超 " + (p.done || 0) + "／" + (p.need || days);
          }
        }
      });
      lastReport = pack;
      const view = buildReportView(pack, mode, only, limit);
      $("report-out").innerHTML = view.html;
      $("report-status").textContent = "已產生 " + (pack.startDate || pack.date) + "～" + pack.date +
        "（" + pack.days + " 日）報表。";
      $("report-html").hidden = false;
    } catch (err) {
      $("report-status").textContent = err.message || "報表產生失敗";
    } finally {
      $("report-run").disabled = false;
    }
  }

  function downloadReportHtml() {
    if (!lastReport) return;
    const mode = $("report-sort").value || "pctDown";
    const only = $("report-only").value || "stock";
    const limit = Math.max(20, Math.min(500, Number($("report-limit").value) || 50));
    const blob = new Blob([reportStandaloneHtml(lastReport, mode, only, limit)], { type: "text/html;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "twse-report-" + lastReport.date + "-" + (lastReport.days || 1) + "d.html";
    a.click();
    URL.revokeObjectURL(a.href);
  }

  function onPick(btn) {
    const row = {
      secid: btn.getAttribute("data-secid"),
      code: btn.getAttribute("data-code"),
      name: twName(btn.getAttribute("data-name")),
      market: twName(btn.getAttribute("data-market"))
    };
    const key = btn.getAttribute("data-pick");
    if (key === "watch") {
      state.picks.watch = row;
      $("watch-pick").textContent = row.name + " " + row.code;
      $("watch-pick").hidden = false;
      $("watch-hits").innerHTML = "";
      $("watch-q").value = row.code + " " + row.name;
      $("watch-cost").focus();
      return;
    }
    if (key === "risk") {
      if (!book.holdings.some(function (item) { return item.secid === row.secid; })) {
        book.holdings.push(Object.assign({ shares: 1, cost: "" }, row));
        scheduleSave();
      }
      renderHoldings();
      $("risk-hits").innerHTML = "";
      return;
    }
    state.picks[key] = row;
    const label = $({
      tech: "tech-pick",
      news: "news-pick",
      test: "test-pick",
      journal: "j-pick",
      predict: "predict-pick",
      advise: "advise-pick",
      chipx: "chipx-pick",
      mops: "mops-pick"
    }[key]);
    if (label) label.textContent = row.name + " " + row.code + " · " + row.market;
    const hits = {
      tech: "tech-hits",
      news: "news-hits",
      test: "test-hits",
      journal: "j-hits",
      predict: "predict-hits",
      advise: "advise-hits",
      chipx: "chipx-hits",
      mops: "mops-hits"
    }[key];
    if (hits) $(hits).innerHTML = "";
    if (key === "chipx" && $("chipx-q")) $("chipx-q").value = row.code + " " + row.name;
    if (key === "mops" && $("mops-q")) $("mops-q").value = row.code + " " + row.name;
  }

  document.addEventListener("keydown", function (ev) {
    if (ev.key === "Escape") closeTwiiSourceMenu();
    if ((ev.key === "Enter" || ev.key === " ") &&
        ev.target && ev.target.id === "twii-box" && canPickTwiiSource()) {
      ev.preventDefault();
      const menu = $("twii-src-menu");
      if (menu && !menu.hidden) closeTwiiSourceMenu();
      else openTwiiSourceMenu();
    }
  });

  document.addEventListener("click", function (ev) {
    const twiiMenu = $("twii-src-menu");
    const onTwiiBox = !!ev.target.closest("#twii-box");
    const onTwiiMenu = !!ev.target.closest("#twii-src-menu");
    if (twiiMenu && !twiiMenu.hidden && !onTwiiBox && !onTwiiMenu) {
      closeTwiiSourceMenu();
    }
    if (onTwiiBox && canPickTwiiSource()) {
      if (twiiMenu && !twiiMenu.hidden) closeTwiiSourceMenu();
      else openTwiiSourceMenu();
      return;
    }
    const focusLi = ev.target.closest("[data-k-focus]");
    if (focusLi && $("k-patterns") && $("k-patterns").contains(focusLi)) {
      const i = Number(focusLi.getAttribute("data-k-focus"));
      const span = Number(focusLi.getAttribute("data-k-span") || 0);
      if (isFinite(i)) applyKSelection(Math.max(0, i - span), i, { exact: true });
      return;
    }
    const stockFocusLi = ev.target.closest("[data-stock-k-focus]");
    if (stockFocusLi && $("stock-k-patterns") && $("stock-k-patterns").contains(stockFocusLi)) {
      const i = Number(stockFocusLi.getAttribute("data-stock-k-focus"));
      const span = Number(stockFocusLi.getAttribute("data-k-span") || 0);
      if (isFinite(i)) applyStockKSelection(Math.max(0, i - span), i, { exact: true });
      return;
    }
    // 自選整列點進個股（股數／買價／通知／移除除外）
    const watchHit = ev.target.closest("#watch-list [data-watch-row]");
    if (watchHit) {
      if (!ev.target.closest("input, select, textarea, label, .watch-alert, button.danger, a")) {
        if (watchDragMoved) {
          watchDragMoved = false;
          return;
        }
        const idx = Number(watchHit.getAttribute("data-watch-row"));
        if (idx >= 0 && book.watch[idx]) openSymbol(book.watch[idx]);
        return;
      }
    }
    const t = ev.target.closest("button");
    if (!t) return;
    if (t.dataset.pick) onPick(t);
    else if (t.id === "k-pick-clear") clearKSelection();
    else if (t.id === "stock-k-pick-clear") clearStockKSelection();
    else if (t.dataset.toolWatchGroup) {
      toolWatchGroupId = t.dataset.toolWatchGroup;
      paintToolWatchPick(t.dataset.toolWatchFor || state.tool || "");
    } else if (t.dataset.toolWatchItem) {
      const g = toolWatchActiveGroup();
      const idx = Number(t.dataset.toolWatchIdx);
      const item = g && g.items ? g.items[idx] : null;
      applyToolWatchItem(t.dataset.toolWatchItem, item);
    } else if (t.dataset.range) {
      state.range = t.dataset.range;
      state.custom = false;
      state.from = "";
      state.to = "";
      if (state.range === "1d") state.chartStyle = "candle";
      syncDateInputs();
      buildToggles();
      loadChart();
    } else if (t.dataset.stockRange) {
      state.stockRange = t.dataset.stockRange;
      state.stockCustom = false;
      state.stockDateFrom = "";
      state.stockDateTo = "";
      syncStockDateInputs();
      buildStockToggles();
      loadStockChart();
    } else if (t.dataset.market) {
      state.on[t.dataset.market] = t.getAttribute("aria-pressed") !== "true";
      buildToggles();
      loadChart();
    } else if (t.dataset.flow) {
      if (!state.flowOn) state.flowOn = { short: false, buy: false, sell: false };
      state.flowOn[t.dataset.flow] = t.getAttribute("aria-pressed") !== "true";
      if (state.flowOn[t.dataset.flow] && state.chartStyle === "candle") {
        state.chartStyle = "line";
      }
      buildToggles();
      loadChart();
    } else if (t.dataset.chartStyle) {
      setChartStyle(t.dataset.chartStyle);
      loadChart();
    } else if (t.dataset.stockStyle) {
      setStockStyle(t.dataset.stockStyle);
      loadStockChart();
    } else if (t.id === "chart-detail-toggle") {
      chartDetailsOn = !chartDetailsOn;
      syncChartDetailsUi();
    } else if (t.id === "stock-average-toggle") {
      const panel = $("stock-average");
      panel.hidden = !panel.hidden;
      t.setAttribute("aria-expanded", String(!panel.hidden));
      if (!panel.hidden) {
        fillStockAverageHoldings();
        $( $("average-held").value ? "average-added" : "average-held" ).focus();
      }
    } else if (t.id === "stock-detail-toggle") {
      stockDetailsOn = !stockDetailsOn;
      syncStockDetailsUi();
    } else if (t.dataset.view) setView(t.dataset.view);
    else if (t.dataset.tool) openTool(t.dataset.tool);
    else if (t.dataset.openWatch != null) {
      if (watchDragMoved) {
        watchDragMoved = false;
        return;
      }
      openSymbol(book.watch[Number(t.dataset.openWatch)]);
    }
    else if (t.id === "watch-open-add") setWatchCompose(true);
    else if (t.id === "watch-compose-back") setWatchCompose(false);
    else if (t.id === "watch-add") addFromForm();
    else if (t.id === "watch-copy-group") {
      copyWatchGroupForAsk();
    }
    else if (t.id === "watch-view-menu-btn") {
      const panel = $("watch-view-menu-panel");
      setWatchViewMenuOpen(!!(panel && panel.hidden));
    }
    else if (t.id === "watch-privacy-toggle") {
      if (privacySkipClick) {
        privacySkipClick = false;
        return;
      }
      toggleWatchPrivacy();
    }
    else if (t.id === "watch-wake-toggle") toggleWakeLock();
    else if (t.id === "watch-group-edit") toggleWatchGroupEditMenu();
    else if (t.id === "watch-group-add-new") {
      setWatchGroupEditMenuOpen(false);
      addWatchGroup();
    }
    else if (t.id === "watch-group-merge") {
      setWatchGroupEditMenuOpen(false);
      openWatchMergeSheet();
    }
    else if (t.id === "watch-group-rename") {
      setWatchGroupEditMenuOpen(false);
      renameWatchGroup();
    }
    else if (t.id === "watch-group-del") {
      setWatchGroupEditMenuOpen(false);
      deleteWatchGroup();
    }
    else if (t.dataset.watchGroup) switchWatchGroup(t.dataset.watchGroup);
    else if (t.id === "import-ok") commitImport();
    else if (t.dataset.delWatch != null) {
      if (!isWatchAllGroups() && isBrokerHoldingsGroup(activeWatchGroup())) {
        flashStatus(
          isKgiHoldingsGroup(activeWatchGroup())
            ? "「凱基庫存」只能由 Live Bridge 同步，不能手動移除"
            : "「富邦庫存」只能由 Live Bridge 同步，不能手動移除"
        );
        return;
      }
      const removed = book.watch[Number(t.dataset.delWatch)];
      if (isWatchAllGroups()) {
        removeWatchItemEverywhere(removed);
        loadWatchFromGroup();
      } else {
        book.watch.splice(Number(t.dataset.delWatch), 1);
        flushWatchToGroup();
      }
      if (removed) book.holdings = book.holdings.filter(function (item) { return item.secid !== removed.secid; });
      scheduleSave();
      paintWatchGroups();
      renderWatch(true);
    } else if (t.dataset.delHold != null) {
      book.holdings.splice(Number(t.dataset.delHold), 1);
      scheduleSave();
      renderHoldings();
    } else if (t.dataset.delJ) {
      book.journal = book.journal.filter(function (item) { return item.id !== t.dataset.delJ; });
      scheduleSave();
      renderJournal();
    }
  });

  // 閘道先綁、先顯示版次，後面若掛掉仍可進站
  showVer();
  $("enter").addEventListener("click", function () { showApp(); });
  $("gate-login").addEventListener("click", doLogin);
  document.addEventListener("click", function (ev) {
    if (ev.target && ev.target.closest && ev.target.closest("[data-bridge-alert-dismiss]")) {
      hideBridgeAlert();
    }
  });
  if (D.isEmbeddedBrowser && D.isEmbeddedBrowser()) {
    const ext = $("gate-open-browser");
    if (ext) ext.hidden = false;
    // Cursor 右側預覽：直接進站方便調版面（登入仍請用系統瀏覽器）
    if ($("gate") && !$("gate").hidden) showApp();
    if (!D.account()) flashStatus("右側預覽可調版面（登入請用 Chrome）");
  } else if (D.isInAppBrowser && D.isInAppBrowser()) {
    const ext = $("gate-open-browser");
    if (ext) ext.hidden = false;
    if ($("gate-msg")) {
      $("gate-msg").textContent = "偵測到 App 內建瀏覽器：請用右上方連結以 Safari／Chrome 開啟後再登入。";
    }
  } else {
    const ext = $("gate-open-browser");
    if (ext) ext.hidden = true;
  }

  bindCompactDateInputs(["range-from", "range-to", "stock-from", "stock-to", "stock-k-from", "stock-k-to"]);
  $("range-from").addEventListener("change", applyCustomDates);
  $("range-to").addEventListener("change", applyCustomDates);
  $("login").addEventListener("click", doLogin);
  if ($("account-btn")) $("account-btn").addEventListener("click", function () {
    D.logout();
    book = normalizeBook(JSON.parse(sessionStorage.getItem("sj-book") || "null"));
    setGuestDeadline(Date.now() + GUEST_VIEW_SECS * 1000);
    paintChrome();
    startGuestCountdown();
    renderWatch(true);
  });
  if ($("focus-clear")) {
    $("focus-clear").addEventListener("click", function () {
      state.focus = null;
      state.focusFrom = null;
      paintFocus();
      loadChart();
    });
  }
  if ($("stock-back")) {
    $("stock-back").addEventListener("click", function () {
      state.stock = null;
      state.stockBack = null;
      state.stockPlot = null;
      stockChipCostLines = null;
      renderStockDetail(null);
      if ($("stock-mops")) { $("stock-mops").hidden = true; $("stock-mops").innerHTML = ""; }
      setView("watch");
    });
  }
  function applyStockCustomDates(ev) {
    const src = ev && ev.target;
    let fromEl = $("stock-from");
    let toEl = $("stock-to");
    if (src && (src.id === "stock-k-from" || src.id === "stock-k-to")) {
      fromEl = $("stock-k-from");
      toEl = $("stock-k-to");
    }
    if (!fromEl || !toEl) return;
    const from = fromEl.value;
    const to = toEl.value;
    if (!from || !to) return;
    if (from > to) {
      if ($("stock-chart-status")) $("stock-chart-status").textContent = "起始日不能晚於結束日。";
      return;
    }
    state.stockCustom = true;
    state.stockDateFrom = from;
    state.stockDateTo = to;
    if (from === to) state.stockRange = "1d";
    syncStockDateInputs();
    buildStockToggles();
    loadStockChart();
  }
  if ($("stock-from")) $("stock-from").addEventListener("change", applyStockCustomDates);
  if ($("stock-to")) $("stock-to").addEventListener("change", applyStockCustomDates);
  if ($("stock-k-from")) $("stock-k-from").addEventListener("change", applyStockCustomDates);
  if ($("stock-k-to")) $("stock-k-to").addEventListener("change", applyStockCustomDates);
  $("idea-run").addEventListener("click", runIdeas);
  $("tech-run").addEventListener("click", runTech);
  $("advise-run").addEventListener("click", runAdvise);
  $("news-run").addEventListener("click", runNews);
  $("test-run").addEventListener("click", runTest);
  $("risk-run").addEventListener("click", runRisk);
  $("j-add").addEventListener("click", addJournal);
  $("j-run").addEventListener("click", runJournal);
  $("predict-run").addEventListener("click", runPredict);
  $("report-run").addEventListener("click", runReport);
  $("report-html").addEventListener("click", downloadReportHtml);
  $("report-sort").addEventListener("change", function () {
    if (!lastReport) return;
    const mode = $("report-sort").value || "pctDown";
    const only = $("report-only").value || "stock";
    const limit = Math.max(20, Math.min(500, Number($("report-limit").value) || 50));
    $("report-out").innerHTML = buildReportView(lastReport, mode, only, limit).html;
  });
  $("report-only").addEventListener("change", function () {
    if (!lastReport) return;
    $("report-sort").dispatchEvent(new Event("change"));
  });
  $("report-limit").addEventListener("change", function () {
    if (!lastReport) return;
    $("report-sort").dispatchEvent(new Event("change"));
  });
  $("predict-csv").addEventListener("click", downloadPredictCsv);
  $("predict-horizon").addEventListener("change", syncPredictStockBox);
  $("tool-back").addEventListener("click", function () { setView("tools"); });
  $("chart").addEventListener("pointermove", function (ev) {
    if (state.kDrag && state.plot && state.plot.style === "candle" && isChartKPickOn()) {
      const i = chartIndexAt(ev.clientX);
      if (i != null) {
        state.kDrag.to = i;
        draw();
      }
      return;
    }
    if (isChartKPickOn()) onChartPointer(ev);
  });
  $("chart").addEventListener("pointerleave", function () { $("hover").hidden = true; });
  $("chart").addEventListener("pointerdown", function (ev) {
    if (!isChartKPickOn()) return;
    if (!state.plot || state.plot.style !== "candle") return;
    const i = chartIndexAt(ev.clientX);
    if (i == null) return;
    state.kDrag = { from: i, to: i };
    try { $("chart").setPointerCapture(ev.pointerId); } catch (err) { /* ignore */ }
    $("hover").hidden = true;
    draw();
    ev.preventDefault();
  });
  $("chart").addEventListener("pointerup", function (ev) {
    if (!state.kDrag) return;
    const from = state.kDrag.from;
    const to = state.kDrag.to != null ? state.kDrag.to : from;
    state.kDrag = null;
    applyKSelection(from, to);
  });
  $("chart").addEventListener("pointercancel", function () {
    state.kDrag = null;
    if (state.kSel) draw();
  });
  if ($("chart-k-pick")) {
    $("chart-k-pick").addEventListener("change", function () {
      state.chartKPick = !!$("chart-k-pick").checked && state.chartStyle === "candle";
      if (!state.chartKPick) {
        state.kDrag = null;
        if ($("hover")) $("hover").hidden = true;
      }
      syncChartKPickUi();
      if (state.plot) draw();
    });
  }

  function onStockChartPointer(ev) {
    const canvas = (ev && ev.currentTarget) || $("stock-chart");
    const tip = $("stock-hover");
    if (!canvas || !tip) return;
    // 線圖只看、不可點選／懸停解讀
    if (state.stockStyle !== "candle" || (canvas.id === "stock-chart")) {
      tip.hidden = true;
      return;
    }
    const layout = canvas._layout;
    if (!layout || !state.stockPlot) { tip.hidden = true; return; }
    const rect = canvas.getBoundingClientRect();
    const x = ev.clientX - rect.left;
    const n = layout.axis.length;
    if (n < 1 || x < layout.left || x > layout.left + layout.width) { tip.hidden = true; return; }
    const i = Math.round((x - layout.left) / layout.width * (n - 1));
    const parts = layout.series.map(function (s) {
      return seriesLabel(s, i, layout.mode, layout.style);
    }).filter(Boolean);
    if (!parts.length) { tip.hidden = true; return; }
    tip.hidden = false;
    tip.textContent = (layout.axis[i] || "") + "  " + parts.join(" · ");
  }

  if ($("stock-chart")) {
    $("stock-chart").style.pointerEvents = "none";
    $("stock-chart").style.cursor = "default";
    $("stock-chart").addEventListener("pointermove", onStockChartPointer);
    $("stock-chart").addEventListener("pointerleave", function () {
      if ($("stock-hover")) $("stock-hover").hidden = true;
    });
  }

  if ($("stock-k-chart")) {
    $("stock-k-chart").addEventListener("pointermove", function (ev) {
      if (state.stockKDrag && state.stockPlot && isStockKPickOn()) {
        const i = chartIndexAt(ev.clientX, "stock-k-chart");
        if (i != null) {
          state.stockKDrag.to = i;
          drawStock();
        }
        return;
      }
      if (isStockKPickOn()) onStockChartPointer(ev);
    });
    $("stock-k-chart").addEventListener("pointerleave", function () {
      if ($("stock-hover")) $("stock-hover").hidden = true;
    });
    $("stock-k-chart").addEventListener("pointerdown", function (ev) {
      if (!isStockKPickOn()) return;
      if (!state.stockPlot || state.stockStyle !== "candle") return;
      const i = chartIndexAt(ev.clientX, "stock-k-chart");
      if (i == null) return;
      state.stockKDrag = { from: i, to: i };
      try { $("stock-k-chart").setPointerCapture(ev.pointerId); } catch (err) { /* ignore */ }
      if ($("stock-hover")) $("stock-hover").hidden = true;
      drawStock();
      ev.preventDefault();
    });
    $("stock-k-chart").addEventListener("pointerup", function () {
      if (!state.stockKDrag) return;
      const from = state.stockKDrag.from;
      const to = state.stockKDrag.to != null ? state.stockKDrag.to : from;
      state.stockKDrag = null;
      applyStockKSelection(from, to);
    });
    $("stock-k-chart").addEventListener("pointercancel", function () {
      state.stockKDrag = null;
      if (state.stockKSel) drawStock();
    });
  }
  if ($("stock-k-pick")) {
    $("stock-k-pick").addEventListener("change", function () {
      state.stockKPick = !!$("stock-k-pick").checked && state.stockStyle === "candle";
      if (!state.stockKPick) {
        state.stockKDrag = null;
        if ($("stock-hover")) $("stock-hover").hidden = true;
      }
      syncStockKPickUi();
      if (state.stockPlot) drawStock();
    });
  }

  function paintNotifyValChrome(idx) {
    const box = $("watch-list");
    if (!box || !book.watch[idx]) return;
    const mode = notifyModeOf(book.watch[idx]);
    const meta = NOTIFY_MODES[mode];
    const input = box.querySelector('label.watch-alert-val input[data-watch-notify-val="' + idx + '"]');
    if (!input) return;
    const wrap = input.parentElement;
    let prefix = wrap.querySelector("[data-alert-prefix]");
    let suffix = wrap.querySelector("[data-alert-suffix]");
    if (!prefix) {
      prefix = document.createElement("span");
      prefix.setAttribute("data-alert-prefix", "1");
      wrap.insertBefore(prefix, input);
    }
    if (!suffix) {
      suffix = document.createElement("span");
      suffix.setAttribute("data-alert-suffix", "1");
      wrap.appendChild(suffix);
    }
    prefix.textContent = meta.prefix;
    suffix.textContent = meta.suffix || "";
    input.placeholder = mode === "pct" ? "3" : "數值";
  }

  $("watch-list").addEventListener("input", function (ev) {
    const shares = ev.target.getAttribute("data-watch-shares");
    const cost = ev.target.getAttribute("data-watch-cost");
    const nval = ev.target.getAttribute("data-watch-notify-val");
    const idx = shares != null ? Number(shares)
      : cost != null ? Number(cost)
        : nval != null ? Number(nval) : -1;
    if (idx < 0 || !book.watch[idx]) return;
    if (shares != null) book.watch[idx].shares = ev.target.value;
    if (cost != null) book.watch[idx].cost = ev.target.value;
    if (nval != null) {
      const n = Number(ev.target.value);
      book.watch[idx].notifyVal = n > 0 && isFinite(n) ? n : null;
      if (notifyModeOf(book.watch[idx]) === "pct") {
        book.watch[idx].notifyPct = book.watch[idx].notifyVal || 3;
      }
      normalizeNotify(book.watch[idx]);
    }
    syncHolding(book.watch[idx]);
    if (shares != null || cost != null) {
      paintWatchPnl(idx);
      paintWatchTotal();
    }
    scheduleSave();
  });
  if ($("watch-pnl-toggle")) {
    $("watch-pnl-toggle").addEventListener("click", toggleWatchShowPnl);
  }
  document.addEventListener("pointerdown", function (ev) {
    const panel = $("watch-view-menu-panel");
    if (panel && !panel.hidden) {
      if (!(ev.target.closest && ev.target.closest(".watch-view-menu"))) {
        setWatchViewMenuOpen(false);
      }
    }
    const editPanel = $("watch-group-edit-panel");
    if (editPanel && !editPanel.hidden) {
      if (!(ev.target.closest && ev.target.closest(".watch-group-edit-menu"))) {
        setWatchGroupEditMenuOpen(false);
      }
    }
  });
  document.addEventListener("keydown", function (ev) {
    if (ev.key === "Escape") {
      setWatchViewMenuOpen(false);
      setWatchGroupEditMenuOpen(false);
    }
  });
  if ($("watch-group-select")) {
    $("watch-group-select").addEventListener("change", function () {
      switchWatchGroup($("watch-group-select").value);
    });
  }
  $("watch-list").addEventListener("change", async function (ev) {
    const modeEl = ev.target.getAttribute("data-watch-notify-mode");
    if (modeEl != null) {
      const idx = Number(modeEl);
      if (idx < 0 || !book.watch[idx]) return;
      const next = ev.target.value;
      book.watch[idx].notifyMode = NOTIFY_MODES[next] ? next : "pct";
      if (book.watch[idx].notifyMode === "pct" && !(Number(book.watch[idx].notifyVal) > 0)) {
        book.watch[idx].notifyVal = 3;
      }
      normalizeNotify(book.watch[idx]);
      paintNotifyValChrome(idx);
      const input = $("watch-list").querySelector('[data-watch-notify-val="' + idx + '"]');
      if (input && book.watch[idx].notifyVal != null) input.value = String(book.watch[idx].notifyVal);
      scheduleSave();
      if (book.watch[idx].notify) pollWatchAlerts();
      return;
    }
    const notify = ev.target.getAttribute("data-watch-notify");
    if (notify == null) return;
    const idx = Number(notify);
    if (idx < 0 || !book.watch[idx]) return;
    if (ev.target.checked) {
      const ok = await ensureNotifyPermission();
      if (!ok) {
        ev.target.checked = false;
        book.watch[idx].notify = false;
        scheduleSave();
        return;
      }
      book.watch[idx].notify = true;
      normalizeNotify(book.watch[idx]);
      scheduleSave();
      pollWatchAlerts();
      return;
    }
    book.watch[idx].notify = false;
    scheduleSave();
  });
  $("import-box").addEventListener("input", function (ev) {
    const shares = ev.target.getAttribute("data-import-shares");
    const cost = ev.target.getAttribute("data-import-cost");
    const idx = shares != null ? Number(shares) : cost != null ? Number(cost) : -1;
    if (idx < 0 || !importRows[idx]) return;
    if (shares != null) importRows[idx].shares = ev.target.value;
    if (cost != null) importRows[idx].cost = ev.target.value;
  });
  $("risk-list").addEventListener("change", function (ev) {
    const shares = ev.target.getAttribute("data-shares");
    const cost = ev.target.getAttribute("data-cost");
    if (shares != null) book.holdings[Number(shares)].shares = ev.target.value;
    if (cost != null) book.holdings[Number(cost)].cost = ev.target.value;
    scheduleSave();
  });
  window.addEventListener("resize", function () {
    draw();
    if (state.view === "stock") drawStock();
  });

  bindSearch("watch-q", "watch-hits", "watch", "台股");
  bindSearch("tech-q", "tech-hits", "tech", "台股");
  bindSearch("news-q", "news-hits", "news", "台股");
  bindSearch("test-q", "test-hits", "test", "台股");
  bindSearch("risk-q", "risk-hits", "risk", "台股");
  bindSearch("j-q", "j-hits", "journal", "台股");
  bindSearch("predict-q", "predict-hits", "predict", "台股");
  bindSearch("advise-q", "advise-hits", "advise", "台股");
  bindSearch("chipx-q", "chipx-hits", "chipx", "台股");
  bindSearch("mops-q", "mops-hits", "mops", "台股");

  function pulsePct(n) {
    if (n == null || !isFinite(n)) return "—";
    return (n > 0 ? "+" : "") + Number(n).toFixed(2) + "%";
  }

  function pulseCls(n) {
    if (n == null || !isFinite(n) || n === 0) return "";
    return n > 0 ? "up" : "down";
  }

  function renderPulse(pack) {
    const box = $("pulse-out");
    if (!box) return;
    if (!pack || !pack.ok) {
      box.innerHTML = '<p class="note">動向資料讀不到。</p>';
      return;
    }
    const pre = pack.pre || {};
    const sess = pack.session || {};
    const chips = pack.chips || {};
    const usHtml = (pre.us || []).map(function (row) {
      return '<div class="pulse-cell"><span>' + esc(row.name) + '</span>' +
        '<strong class="' + pulseCls(row.pct) + '">' + (row.price != null ? fmt(row.price) : "—") + "</strong>" +
        '<small class="' + pulseCls(row.pct) + '">' + pulsePct(row.pct) + "</small></div>";
    }).join("");
    const night = pre.night;
    const nightHtml = night
      ? '<div class="pulse-cell wide"><span>台指期' + (night.isNight ? "夜盤" : "（全）") +
        " · " + esc(String(night.date || "").slice(5)) + "</span>" +
        '<strong class="' + pulseCls(night.pct) + '">' + fmt(night.close) + "</strong>" +
        '<small class="' + pulseCls(night.pct) + '">' + pulsePct(night.pct) +
        (night.change != null ? "（" + (night.change > 0 ? "+" : "") + night.change.toFixed(0) + "）" : "") +
        "</small></div>"
      : '<div class="pulse-cell wide"><span>台指期（全）</span><strong>—</strong></div>';

    const tw = sess.twii;
    const otc = sess.otc;
    const fx = sess.fx;
    const br = sess.breadth || {};
    const sessionHtml =
      '<div class="pulse-cell"><span>加權</span><strong class="' + pulseCls(tw && tw.pct) + '">' +
      (tw && tw.price != null ? fmt(tw.price) : "—") + '</strong><small class="' + pulseCls(tw && tw.pct) + '">' +
      pulsePct(tw && tw.pct) + "</small></div>" +
      '<div class="pulse-cell"><span>櫃買</span><strong class="' + pulseCls(otc && otc.pct) + '">' +
      (otc && otc.price != null ? fmt(otc.price) : "—") + '</strong><small class="' + pulseCls(otc && otc.pct) + '">' +
      pulsePct(otc && otc.pct) + "</small></div>" +
      '<div class="pulse-cell"><span>成交金額</span><strong>' +
      (sess.amountYi != null ? sess.amountYi.toFixed(0) + " 億" : "—") +
      "</strong><small>" + esc(sess.miDate ? String(sess.miDate).replace(/(\d{4})(\d{2})(\d{2})/, "$1-$2-$3") : "") +
      "</small></div>" +
      '<div class="pulse-cell"><span>漲跌家數</span><strong class="' +
      ((br.adl > 0) ? "up" : (br.adl < 0) ? "down" : "") + '">' +
      (br.up != null ? br.up : "—") + "／" + (br.down != null ? br.down : "—") +
      "</strong><small>ADL " + (br.adl != null ? ((br.adl > 0 ? "+" : "") + br.adl) : "—") + "</small></div>" +
      '<div class="pulse-cell"><span>匯率 TWD</span><strong class="' + pulseCls(fx && fx.pct) + '">' +
      (fx && fx.price != null ? Number(fx.price).toFixed(2) : "—") +
      '</strong><small class="' + pulseCls(fx && fx.pct) + '">' + pulsePct(fx && fx.pct) + "</small></div>" +
      '<div class="pulse-cell wide"><span>結構</span><strong>' + esc((sess.structure && sess.structure.note) || "—") +
      "</strong></div>";

    const chipsHtml =
      '<div class="pulse-cell"><span>外資現貨</span><strong class="' +
      pulseCls(chips.foreignSpot) + '">' +
      (chips.foreignSpotYi != null ? ((chips.foreignSpotYi > 0 ? "+" : "") + chips.foreignSpotYi.toFixed(1) + " 億") : "—") +
      "</strong></div>" +
      '<div class="pulse-cell"><span>外資期貨淨口數</span><strong class="' +
      pulseCls(chips.foreignFutNet) + '">' +
      (chips.foreignFutNet != null ? chips.foreignFutNet.toLocaleString("zh-Hant") : "—") +
      "</strong><small>" +
      (chips.foreignFutDelta != null ? ("變化 " + (chips.foreignFutDelta > 0 ? "+" : "") + chips.foreignFutDelta.toLocaleString("zh-Hant")) : "") +
      "</small></div>" +
      '<div class="pulse-cell"><span>籌碼格局</span><strong>' + esc(chips.bias || "—") +
      "</strong><small>" + esc(chips.note || "") + "</small></div>" +
      '<div class="pulse-cell"><span>融資</span><strong class="' +
      pulseCls(chips.marginDeltaYi) + '">' +
      (chips.marginYi != null
        ? Number(chips.marginYi).toLocaleString("zh-Hant", { maximumFractionDigits: 2 }) + " 億"
        : (chips.marginBalance != null
          ? Number(chips.marginBalance / 1e8).toLocaleString("zh-Hant", { maximumFractionDigits: 2 }) + " 億"
          : "—")) +
      "</strong><small class=\"" + pulseCls(chips.marginDeltaYi) + '">' +
      (chips.marginDeltaYi != null
        ? ((chips.marginDeltaYi > 0 ? "+" : "") + Number(chips.marginDeltaYi).toFixed(2) + " 億")
        : "") +
      (chips.marginBias ? (" · " + esc(chips.marginBias)) : "") + "</small></div>" +
      '<div class="pulse-cell"><span>融券</span><strong class="' +
      pulseCls(chips.shortDelta) + '">' +
      (chips.shortLots != null ? Math.round(chips.shortLots).toLocaleString("zh-Hant") + " 張" : "—") +
      "</strong><small class=\"" + pulseCls(chips.shortDelta) + '">' +
      (chips.shortDelta != null
        ? ((chips.shortDelta > 0 ? "+" : "") + Math.round(chips.shortDelta).toLocaleString("zh-Hant") + " 張")
        : "") +
      (chips.ratioPct != null ? (" · 券資比 " + Number(chips.ratioPct).toFixed(2) + "%") : "") +
      "</small></div>" +
      '<div class="pulse-cell wide"><span>融資解讀</span><strong class="pulse-note">' +
      esc(chips.marginNote || "") + "</strong></div>";

    function foldCard(key, titleHtml, bodyHtml) {
      return '<article class="card pulse-card" data-pulse-card="' + key + '">' +
        '<button type="button" class="pulse-card-fold" data-pulse-fold="' + key +
        '" aria-expanded="true"><span class="pulse-card-title">' + titleHtml +
        '</span><span class="chart-fold-chevron" aria-hidden="true">▾</span></button>' +
        '<div class="pulse-card-body" data-pulse-body="' + key + '">' + bodyHtml + "</div></article>";
    }

    box.innerHTML =
      foldCard("pre",
        "一、盤前定調 <span class=\"tag " + ((pre.bias && pre.bias.cls) || "") + '">' +
        esc((pre.bias && pre.bias.label) || "—") + "</span>",
        '<p class="fine">' + esc(pre.tip || "") + '</p><div class="pulse-grid">' + usHtml + nightHtml + "</div>") +
      foldCard("sess", "二、盤中強弱",
        '<p class="fine">' + esc(sess.tip || "") + '</p><div class="pulse-grid">' + sessionHtml + "</div>") +
      foldCard("chips",
        "三、盤後籌碼 <span class=\"fine\">" + esc(chips.date || "") + "</span>",
        '<p class="fine">' + esc(chips.tip || "") + '</p><div class="pulse-grid">' + chipsHtml + "</div>" +
        '<p class="fine">' + esc(pack.note || "") + "</p>") +
      foldCard("marginTable", "四、融資／融券（市場）",
        renderMarginShortTable(chips.marginShortTable || []));
  }

  function renderMarginShortTable(rows) {
    const list = Array.isArray(rows) ? rows : [];
    if (!list.length) {
      return '<p class="fine">尚無融資／融券市場資料（FinMind TaiwanStockTotalMarginPurchaseShortSale）。</p>';
    }
    const head =
      '<div class="margin-short-wrap"><table class="margin-short-table">' +
      "<thead><tr>" +
      "<th rowspan=\"2\">日期</th>" +
      "<th colspan=\"2\">融資</th>" +
      "<th colspan=\"2\">融券</th>" +
      "<th rowspan=\"2\">券資比</th>" +
      "</tr><tr>" +
      "<th>增減(億)</th><th>餘額(億)</th>" +
      "<th>增減(張)</th><th>餘額(張)</th>" +
      "</tr></thead><tbody>";
    const body = list.map(function (r) {
      const d = String(r.date || "").replace(/-/g, "/");
      const md = r.marginDeltaYi;
      const my = r.marginYi;
      const sd = r.shortDelta;
      const sl = r.shortLots;
      const ratio = r.ratioPct;
      return "<tr>" +
        "<td>" + esc(d) + "</td>" +
        '<td class="' + pulseCls(md) + '">' +
        (md == null ? "—" : ((md > 0 ? "+" : "") + Number(md).toFixed(2))) + "</td>" +
        "<td>" + (my == null ? "—" : Number(my).toLocaleString("zh-Hant", { maximumFractionDigits: 2 })) + "</td>" +
        '<td class="' + pulseCls(sd) + '">' +
        (sd == null ? "—" : ((sd > 0 ? "+" : "") + Math.round(sd).toLocaleString("zh-Hant"))) + "</td>" +
        "<td>" + (sl == null ? "—" : Math.round(sl).toLocaleString("zh-Hant")) + "</td>" +
        "<td>" + (ratio == null ? "—" : (Number(ratio).toFixed(2) + "%")) + "</td>" +
        "</tr>";
    }).join("");
    return head + body + "</tbody></table>" +
      '<p class="fine">來源：FinMind 整體市場融資融券（MarginPurchaseMoney／ShortSale）。當沖欄位暫無免費對應資料。</p></div>';
  }

  /** 核心頁：先暖機 Bridge／Drive packs；開盤只暖 live，其餘盤後再抓。 */
  async function prefetchCorePacks() {
    const tasks = [];
    function add(fn) {
      if (typeof fn === "function") tasks.push(Promise.resolve().then(fn).catch(function () { return null; }));
    }
    const liveOnly = preferLiveQuotesAndTape();
    const B = window.SJLiveBridge;
    if (B && B.canReach && B.canReach()) {
      add(function () { return B.readFubonLive && B.readFubonLive(); });
      if (!liveOnly) {
        add(function () { return B.readChipsDaily && B.readChipsDaily(); });
        add(function () { return B.readLevelsDaily && B.readLevelsDaily(); });
        add(function () { return B.readPulseBoard && B.readPulseBoard(); });
        add(function () { return B.readFlowSeries && B.readFlowSeries(); });
        add(function () { return B.readHistMis && B.readHistMis(); });
        add(function () { return B.readHistDaily && B.readHistDaily(); });
        add(function () { return B.readWatchUniverse && B.readWatchUniverse(); });
      }
    }
    if (D && D.account && D.account()) {
      add(function () { return D.readFubonLive && D.readFubonLive(); });
      if (!liveOnly) {
        add(function () { return D.readChipsDaily && D.readChipsDaily(); });
        add(function () { return D.readLevelsDaily && D.readLevelsDaily(); });
        add(function () { return D.readPulseBoard && D.readPulseBoard(); });
        add(function () { return D.readFlowSeries && D.readFlowSeries(); });
        add(function () { return D.readHistMis && D.readHistMis(); });
        add(function () { return D.readWatchUniverse && D.readWatchUniverse(); });
      }
    }
    if (!tasks.length) return null;
    await Promise.all(tasks);
    return true;
  }

  async function loadPulse() {
    if (window.SoxEstimate) window.SoxEstimate.load();
    const status = $("pulse-status");
    const box = $("pulse-out");
    if (!M || !M.twPulse) {
      if (status) status.textContent = "動向模組未載入。";
      return;
    }
    if (preferLiveQuotesAndTape()) {
      if (status) status.textContent = "開盤優先即時股價／足跡，動向改盤後更新。";
      prefetchCorePacks().catch(function () { /* ignore */ });
      return;
    }
    if (status) status.textContent = "先載雲端動向包…";
    // 美股觀察先吃 pulse-board；完整動向再打外部
    try { loadUsBoard(); } catch (e) { /* ignore */ }
    prefetchCorePacks().catch(function () { /* ignore */ });
    if (status) status.textContent = "正在讀美股、夜盤、大盤與籌碼…";
    try {
      const pack = await M.twPulse();
      renderPulse(pack);
      if (status) status.textContent = "更新完成。";
    } catch (err) {
      if (box) box.innerHTML = "";      if (status) status.textContent = err.message || "動向讀取失敗";
    }
  }

  function syncFoldBtn(btn, open, openLabel, closedLabel) {
    if (!btn) return;
    btn.setAttribute("aria-pressed", open ? "true" : "false");
    btn.setAttribute("aria-expanded", open ? "true" : "false");
    const label = btn.querySelector(".chart-fold-label");
    const chev = btn.querySelector(".chart-fold-chevron");
    if (label) label.textContent = open ? openLabel : (closedLabel || ("展開" + openLabel));
    if (chev) chev.textContent = open ? "▾" : "▸";
  }

  function syncUsBoardFoldUi() {
    const body = $("us-board-body");
    const brief = $("us-brief");
    const rows = $("us-board-rows");
    if (body) body.hidden = !usBoardOpen;
    if (brief) brief.hidden = !usBriefOpen;
    if (rows) rows.hidden = !usRowsOpen;
    syncFoldBtn($("us-board-fold"), usBoardOpen, "美股觀察指標", "展開美股觀察");
    syncFoldBtn($("us-brief-fold"), usBriefOpen, "節奏解讀", "展開節奏解讀");
    syncFoldBtn($("us-rows-fold"), usRowsOpen, "報價一覽", "展開報價一覽");
    const briefFold = $("us-brief-fold");
    const rowsFold = $("us-rows-fold");
    if (briefFold) briefFold.hidden = !usBoardOpen;
    if (rowsFold) rowsFold.hidden = !usBoardOpen;
  }

  function renderUsBrief(brief) {
    const box = $("us-brief");
    if (!box) return;
    if (!brief) {
      box.innerHTML = "";
      return;
    }
    const biasCls = /多|開高|短多/.test(brief.bias || "") ? "up"
      : /空|開低/.test(brief.bias || "") ? "down" : "";
    const checks = (brief.checks || []).map(function (c) {
      return '<div class="us-check"><span class="us-check-q">' + esc(c.q) +
        '</span><strong class="' + esc(c.cls || "") + '">' + esc(c.a) +
        "</strong><small>" + esc(c.detail || "") + "</small></div>";
    }).join("");
    const lines = (brief.lines || []).length
      ? "<ul class=\"us-brief-lines\">" + brief.lines.map(function (line) {
        return "<li>" + esc(line) + "</li>";
      }).join("") + "</ul>"
      : "";
    const acts = (brief.actions || []).length
      ? "<h4 class=\"us-brief-h\">怎麼操作</h4><ul class=\"us-brief-lines\">" +
        brief.actions.map(function (line) { return "<li>" + esc(line) + "</li>"; }).join("") +
        "</ul>"
      : "";
    box.innerHTML = '<div class="us-bias">今日台股節奏預判 <strong class="' + biasCls + '">' +
      esc(brief.bias || "—") + "</strong></div>" +
      (brief.summary ? '<p class="us-brief-summary">' + esc(brief.summary) + "</p>" : "") +
      '<div class="us-checks">' + checks + "</div>" + lines + acts +
      '<p class="fine">' + esc(brief.tip || "") + "</p>";
  }

  function paintUsBoardRows(pack) {
    const box = $("us-board-rows");
    if (!box) return;
    const core = (pack.rows || []).filter(function (row) { return row.core; });
    const rest = (pack.rows || []).filter(function (row) { return !row.core; });
    box.innerHTML = core.concat(rest).map(function (row) {
      const coreCls = row.core ? " us-cell-core" : "";
      if (!row.ok) {
        return '<div class="us-cell' + coreCls + '" data-us-key="' + esc(row.key || "") +
          '"><span>' + esc(row.name) + '</span><strong>—</strong></div>';
      }
      if (row.flow) {
        let priceTxt = "—";
        let unitTxt = row.flowUnit || "";
        let cls = "";
        if (row.flow === "short") {
          priceTxt = Math.round(row.price).toLocaleString("zh-Hant");
          unitTxt = "口" + (row.pct == null ? "" : (" · " + (row.pct > 0 ? "+" : "") + row.pct.toFixed(2) + "%"));
          cls = row.pct > 0 ? "up" : row.pct < 0 ? "down" : "";
        } else if (row.flow === "margin") {
          // price＝餘額（億）；pct 欄位暫存當日增減（億）
          priceTxt = Number(row.price).toLocaleString("zh-Hant", { maximumFractionDigits: 2 });
          unitTxt = "億" + (row.pct == null
            ? ""
            : (" · " + (row.pct > 0 ? "+" : "") + Number(row.pct).toFixed(2) + " 億"));
          cls = row.pct > 0 ? "up" : row.pct < 0 ? "down" : "";
        } else if (row.flow === "shortsale") {
          priceTxt = Math.round(row.price).toLocaleString("zh-Hant");
          unitTxt = "張" + (row.pct == null
            ? ""
            : (" · " + (row.pct > 0 ? "+" : "") + Math.round(row.pct).toLocaleString("zh-Hant")));
          cls = row.pct > 0 ? "up" : row.pct < 0 ? "down" : "";
        } else if (row.flow === "buy") {
          priceTxt = (row.price > 0 ? "+" : "") + Number(row.price).toFixed(1);
          unitTxt = "億";
          cls = "up";
        } else if (row.flow === "sell") {
          priceTxt = (row.price > 0 ? "+" : "") + Number(row.price).toFixed(1);
          unitTxt = "億";
          cls = "down";
        }
        return '<div class="us-cell us-cell-flow' + coreCls + '" data-us-key="' + esc(row.key || "") +
          '"><span>' + esc(row.name) + '</span><strong class="' + cls + '">' +
          priceTxt + '</strong><small class="' + cls + '">' + esc(unitTxt) + "</small></div>";
      }
      const cls = row.pct > 0 ? "up" : row.pct < 0 ? "down" : "";
      let priceTxt = fmt(row.price);
      if (row.key === "tnx" && row.price != null) priceTxt = row.price.toFixed(2) + "%";
      const pctTxt = row.pct == null ? "—" : ((row.pct > 0 ? "+" : "") + row.pct.toFixed(2) + "%");
      return '<div class="us-cell' + coreCls + '" data-us-key="' + esc(row.key || "") +
        '"><span>' + esc(row.name) + '</span><strong class="' + cls + '">' +
        priceTxt + '</strong><small class="' + cls + '">' + pctTxt + "</small></div>";
    }).join("");
  }

  async function loadUsBoard(opts) {
    const quiet = !!(opts && opts.quiet);
    const box = $("us-board-rows");
    if (!box || !C || !C.usBoard) return;
    if (usBoardBusy) return;
    usBoardBusy = true;
    if (!quiet) {
      box.innerHTML = '<span class="note">更新美股…</span>';
      if ($("us-brief")) $("us-brief").innerHTML = '<span class="note">解讀中…</span>';
    }
    try {
      const pack = await C.usBoard();
      paintHeaderBias(pack && pack.brief);
      if (state.view !== "pulse") return;
      renderUsBrief(pack.brief);
      paintUsBoardRows(pack);
    } catch (err) {
      if (!quiet) {
        box.innerHTML = '<span class="note">' + esc(err.message || "美股讀取失敗") + "</span>";
        if ($("us-brief")) $("us-brief").innerHTML = "";
      }
    } finally {
      usBoardBusy = false;
    }
  }

  function lotsShort(n) {
    if (n == null || !isFinite(n)) return "—";
    const lots = Math.round(n / 1000);
    return (lots > 0 ? "+" : "") + lots.toLocaleString("zh-Hant") + " 張";
  }

  function mopsFold(key, title, bodyHtml, open) {
    return '<article class="card pulse-card mops-card">' +
      '<button type="button" class="pulse-card-fold" data-mops-fold="' + key +
      '" aria-expanded="' + (open ? "true" : "false") + '"><span class="pulse-card-title">' + title +
      '</span><span class="chart-fold-chevron" aria-hidden="true">' + (open ? "▾" : "▸") +
      "</span></button>" +
      '<div class="pulse-card-body" data-mops-body="' + key + '"' + (open ? "" : " hidden") + ">" +
      bodyHtml + "</div></article>";
  }

  function mopsLinkRow(links) {
    if (!links) return "";
    const items = [
      ["material", "重大訊息"],
      ["revenue", "月營收"],
      ["financial", "財務報表"],
      ["ir", "法說會"],
      ["insider", "內部人／持股"],
      ["dividend", "股利／除權息"]
    ];
    return '<p class="fine mops-links">' + items.map(function (pair) {
      const href = links[pair[0]];
      if (!href) return "";
      return '<a href="' + esc(href) + '" target="_blank" rel="noopener">' + pair[1] + "</a>";
    }).filter(Boolean).join(" · ") + "</p>";
  }

  function renderMops(pack, target) {
    const box = target || $("mops-out");
    if (!box) return;
    box.hidden = false;
    if (!pack || !pack.ok) {
      box.innerHTML = '<p class="note">' + esc((pack && pack.reason) || "查詢失敗") + "</p>";
      return;
    }
    const rev = pack.revenue || {};
    const fin = pack.financial || {};
    const div = pack.dividend || {};
    const own = pack.insider || {};
    const news = pack.news || {};
    const newsItems = news.items || [];
    const newsHtml = (newsItems.length
      ? '<ul class="news-list">' + newsItems.slice(0, 12).map(function (row) {
        const href = row.url || "#";
        return "<li><a href=\"" + esc(href) + "\" target=\"_blank\" rel=\"noopener\">" +
          esc(row.title || "（無標題）") + "</a>" +
          "<small>" + esc((row.source || "") + (row.date ? " · " + row.date : "")) +
          "</small></li>";
      }).join("") + "</ul>"
      : '<p class="note">目前沒抓到新聞標題。</p>') +
      '<p class="fine">' + esc(news.note || "") + "</p>" +
      '<p class="fine mops-links">' +
      (news.links && news.links.forum
        ? '<a href="' + esc(news.links.forum) + '" target="_blank" rel="noopener">CMoney 個股討論</a> · '
        : "") +
      (news.links && news.links.stock
        ? '<a href="' + esc(news.links.stock) + '" target="_blank" rel="noopener">CMoney 個股頁</a> · '
        : "") +
      '<a href="' + esc((news.links && news.links.noteRef) ||
        "https://www.cmoney.tw/notes/note-detail.aspx?nid=499697") +
      '" target="_blank" rel="noopener">技術分析選股筆記</a></p>';
    const revTable = (rev.rows || []).length
      ? '<div class="watch-table-wrap mops-table-wrap"><table class="watch-table mops-table"><thead><tr><th>年月</th><th>營收</th><th>MoM</th><th>YoY</th></tr></thead><tbody>' +
        rev.rows.slice(0, 12).map(function (row) {
          const mom = row.mom == null ? "—" : ((row.mom > 0 ? "+" : "") + row.mom.toFixed(1) + "%");
          const yoy = row.yoy == null ? "—" : ((row.yoy > 0 ? "+" : "") + row.yoy.toFixed(1) + "%");
          const yi = row.revenue != null ? (row.revenue / 1e8) : null;
          return "<tr><td>" + esc(String(row.year) + "/" + String(row.month).padStart(2, "0")) +
            "</td><td>" + (yi != null ? yi.toFixed(2) + " 億" : "—") +
            '</td><td class="' + pulseCls(row.mom) + '">' + mom +
            '</td><td class="' + pulseCls(row.yoy) + '">' + yoy + "</td></tr>";
        }).join("") + "</tbody></table></div>"
      : '<p class="note">' + esc(rev.note || "無營收") + "</p>";

    const finHtml = fin.ready
      ? '<ul class="stat-list">' +
        "<li><span>資料日</span><strong>" + esc(fin.date || "—") + "</strong></li>" +
        "<li><span>毛利率</span><strong>" + formatRateTriple(fin.grossHist || [fin.gross], fin.grossTrend) + "</strong></li>" +
        "<li><span>營益率</span><strong>" + formatRateTriple(fin.opHist || [fin.op], fin.opTrend) + "</strong></li>" +
        "<li><span>淨利率</span><strong>" + formatRateTriple(fin.netHist || [fin.net], fin.netTrend) + "</strong></li>" +
        "<li><span>EPS</span><strong>" + (fin.eps != null ? Number(fin.eps).toFixed(2) : "—") + "</strong></li>" +
        "<li><span>負債比近似</span><strong>" + (fin.debtRatio != null ? fin.debtRatio.toFixed(1) + "%" : "—") + "</strong></li>" +
        '</ul><p class="fine">三率依序本季／上季／上上季；符號為本季對上季。' + esc(fin.note || "") + "</p>"
      : '<p class="note">' + esc(fin.note || "無財報摘要") + "</p>";

    const divHtml = (div.rows || []).length
      ? '<ul class="stat-list">' + div.rows.slice(0, 6).map(function (row) {
        return "<li><span>" + esc(String(row.year || row.date || "")) +
          "</span><strong>現金 " + (row.cash != null ? row.cash.toFixed(2) : "—") +
          " · 股票 " + (row.stock != null ? row.stock.toFixed(2) : "—") +
          "</strong><small>除息 " + esc(row.exCash || "—") + "／發放 " + esc(row.payCash || "—") + "</small></li>";
      }).join("") + "</ul><p class=\"fine\">" + esc(div.note || "") + "</p>"
      : '<p class="note">' + esc(div.note || "無股利") + "</p>";

    const ownHtml = '<ul class="stat-list">' +
      "<li><span>外資持股占比</span><strong>" +
      (own.foreignPct != null ? Number(own.foreignPct).toFixed(2) + "%" : "—") +
      "</strong><small>" + esc(own.date || "") + "</small></li>" +
      "<li><span>轉讓／質押／庫藏股</span><strong>請開 MOPS</strong></li>" +
      "</ul><p class=\"fine\">" + esc(own.note || "") + "</p>";

    box.innerHTML =
      '<h3 class="mops-stock-head">公開資訊觀測 · ' + esc(pack.stockId) + "</h3>" +
      '<p class="fine">' + esc(pack.tip || "") + "</p>" +
      mopsLinkRow(pack.links) +
      mopsFold("news", "0. 相關新聞 · CMoney／媒體", newsHtml, true) +
      mopsFold("mat", "1. 重大訊息 · 董事會／資產／訂單／異動／警示",
        '<p class="fine">查證市場傳言唯一官源。' + esc((pack.material && pack.material.note) || "") + "</p>" +
        '<p><a class="secondary" href="' + esc(pack.links.material) + '" target="_blank" rel="noopener">開啟 MOPS 重訊</a></p>',
        true) +
      mopsFold("rev", "2. 營收與自結 · 月合併營收／YoY／MoM",
        revTable + '<p class="fine">' + esc(rev.note || "") + " 自結 EPS 以重訊／MOPS 為準。</p>", true) +
      mopsFold("fin", "3. 財務報表 · 毛利／營益／EPS／負債比", finHtml, true) +
      mopsFold("ir", "4. 法說會 · 日期／直播／簡報",
        '<p class="fine">展望、新品與 CapEx 多在簡報。' + esc((pack.ir && pack.ir.note) || "") + "</p>" +
        '<p><a class="secondary" href="' + esc(pack.links.ir) + '" target="_blank" rel="noopener">開啟 MOPS 法說</a></p>',
        true) +
      mopsFold("ins", "5. 內部人籌碼 · 轉讓／質押／庫藏股",
        ownHtml + '<p><a class="secondary" href="' + esc(pack.links.insider) +
        '" target="_blank" rel="noopener">開啟 MOPS 持股／轉讓</a></p>', true) +
      mopsFold("div", "6. 除權息／股東會 · 除息日／發放日／開會通知",
        divHtml + '<p><a class="secondary" href="' + esc(pack.links.dividend) +
        '" target="_blank" rel="noopener">開啟 MOPS 股利／股東會</a></p>', true);
  }

  async function runMops() {
    if (!M || !M.stockDisclose) {
      $("mops-status").textContent = "公開資訊模組未載入。";
      return;
    }
    const pick = state.picks.mops;
    const q = ($("mops-q") && $("mops-q").value.trim()) || "";
    const code = (pick && pick.code) || (q.match(/\d{4}/) || [])[0] || q;
    if (!code) {
      $("mops-status").textContent = "先選標的或輸入代號。";
      return;
    }
    const secid = (pick && pick.secid) || ("tw." + code);
    $("mops-status").textContent = "正在讀營收／財報／股利…";
    $("mops-out").innerHTML = "";
    try {
      const pack = await M.stockDisclose(secid, code);
      renderMops(pack);
      $("mops-status").textContent = pack.ok ? "完成。" : (pack.reason || "失敗");
    } catch (err) {
      $("mops-status").textContent = err.message || "查詢失敗";
    }
  }

  async function runChipx() {
    if (!C) return;
    const pick = state.picks.chipx;
    const q = ($("chipx-q") && $("chipx-q").value.trim()) || "";
    const code = (pick && pick.code) || q;
    if (!code) {
      $("chipx-status").textContent = "先選標的或輸入代號。";
      return;
    }
    $("chipx-status").textContent = "正在健檢籌碼…";
    $("chipx-out").innerHTML = "";
    try {
      const r = await C.analyzeChip(code);
      const lights = healthLightsHtml(r.lights);
      let brokerBlock = "";
      const b = r.broker && r.broker.ok && r.broker.latest;
      if (b) {
        brokerBlock = "<h4>分點 · 家數差 " + b.brokerDiff + "</h4>" +
          "<p class=\"fine\">買超前15合計 " + lotsShort(b.buySum) + " · 賣超前15合計 " + lotsShort(b.sellSum) + "</p>" +
          "<div class=\"grid2\"><div><h4>買超前 10</h4><ul class=\"stat-list\">" +
          b.topBuy.slice(0, 10).map(function (row) {
            return "<li><span>" + esc(row.name) + '</span><strong class="up">' + lotsShort(row.net) + "</strong></li>";
          }).join("") + "</ul></div><div><h4>賣超前 10</h4><ul class=\"stat-list\">" +
          b.topSell.slice(0, 10).map(function (row) {
            return "<li><span>" + esc(row.name) + '</span><strong class="down">' + lotsShort(row.net) + "</strong></li>";
          }).join("") + "</ul></div></div>" +
          (b.hoard && b.hoard.length ? "<h4>囤貨券商</h4><ul class=\"stat-list\">" + b.hoard.slice(0, 6).map(function (row) {
            return "<li><span>" + esc(row.name) + "</span><strong>" + lotsShort(row.net) + "</strong></li>";
          }).join("") + "</ul>" : "") +
          (b.dayTrade && b.dayTrade.length ? "<h4>隔日沖主力分點</h4><ul class=\"stat-list\">" + b.dayTrade.slice(0, 6).map(function (row) {
            return "<li><span>" + esc(row.name) + "</span><strong>買 " + Math.round(row.buy / 1000) +
              "／賣 " + Math.round(row.sell / 1000) + "</strong></li>";
          }).join("") + "</ul>" : "");
      }
      $("chipx-out").innerHTML = '<article class="card"><h3>' + esc(r.stockId) + " · " + esc(r.bias) +
        ' <span class="tag ' + (r.tone.cls || "") + '">' + esc(r.tone.label) + "</span></h3>" +
        '<p class="fine">資料日 ' + esc(r.date || "—") + "</p>" +
        '<ul class="stat-list health-list">' + lights + "</ul>" +
        '<ul class="stat-list">' +
        "<li><span>近1日法人</span><strong class=\"" + (r.flows[1].total > 0 ? "up" : "down") + "\">" + lotsShort(r.flows[1].total) + "</strong></li>" +
        "<li><span>近5日法人</span><strong class=\"" + (r.flows[5].total > 0 ? "up" : "down") + "\">" + lotsShort(r.flows[5].total) + "</strong></li>" +
        "<li><span>近10日法人</span><strong class=\"" + (r.flows[10].total > 0 ? "up" : "down") + "\">" + lotsShort(r.flows[10].total) + "</strong></li>" +
        "<li><span>近20日法人</span><strong class=\"" + (r.flows[20].total > 0 ? "up" : "down") + "\">" + lotsShort(r.flows[20].total) + "</strong></li>" +
        "<li><span>主力成本20</span><strong>" + (r.cost20 != null ? fmt(r.cost20) : "—") + "</strong></li>" +
        "<li><span>主力成本60</span><strong>" + (r.cost60 != null ? fmt(r.cost60) : "—") + "</strong></li>" +
        "</ul>" + brokerBlock +
        '<p class="fine">' + esc(r.note || "") + "</p></article>";
      $("chipx-status").textContent = "完成。";
      chipCostLines = { cost20: r.cost20, cost60: r.cost60 };
    } catch (err) {
      $("chipx-status").textContent = err.message || "健檢失敗";
    }
  }

  async function runScreen() {
    if (!C) return;
    const strategy = $("screen-strategy").value;
    const days = Number($("screen-days").value) || 5;
    const wantMa = $("screen-ma20") && $("screen-ma20").checked;
    $("screen-status").textContent = "正在篩選法人條件…";
    $("screen-out").innerHTML = "";
    try {
      const pack = await C.screenChips(strategy, days);
      let rows = pack.rows || [];
      if (wantMa && rows.length) {
        $("screen-status").textContent = "再檢查月線（最多前 25 檔）…";
        const keep = [];
        const sample = rows.slice(0, 25);
        for (let i = 0; i < sample.length; i++) {
          const row = sample[i];
          try {
            const bars = await M.historyBars("tw." + row.code, row.code, 40);
            if (!bars || bars.length < 20) continue;
            let sum = 0;
            for (let j = bars.length - 20; j < bars.length; j++) sum += bars[j].c;
            const ma = sum / 20;
            const last = bars[bars.length - 1].c;
            if (last >= ma) keep.push(row);
          } catch (err) { /* skip */ }
        }
        rows = keep;
      }
      $("screen-out").innerHTML = '<article class="card"><h3>選股結果 · ' + rows.length + " 檔</h3>" +
        '<p class="fine">' + esc(pack.dateFrom) + "～" + esc(pack.dateTo) + " · " + esc(pack.note) + "</p>" +
        (rows.length
          ? '<ul class="stat-list">' + rows.map(function (row) {
            return "<li><button type=\"button\" class=\"linkish\" data-open-code=\"" + esc(row.code) +
              "\" data-open-name=\"" + esc(row.name) + "\">" + esc(row.name) + " " + esc(row.code) +
              "</button><strong class=\"up\">" + lotsShort(row.mainForce || row.totalSum) + "</strong></li>";
          }).join("") + "</ul>"
          : '<p class="note">沒有符合的標的。</p>') +
        "</article>";
      $("screen-status").textContent = "完成。";
    } catch (err) {
      $("screen-status").textContent = err.message || "選股失敗";
    }
  }

  async function runChipday() {
    if (!C) return;
    $("chipday-status").textContent = "正在讀 T86…";
    $("chipday-out").innerHTML = "";
    try {
      const pack = await C.chipDaily();
      function listBlock(title, rows, key) {
        return "<h4>" + title + "</h4><ul class=\"stat-list\">" + rows.map(function (row, i) {
          const v = row[key];
          const cls = v > 0 ? "up" : v < 0 ? "down" : "";
          return "<li><span>" + (i + 1) + ". " + esc(row.name) + " " + esc(row.code) +
            '</span><strong class="' + cls + '">' + lotsShort(v) + "</strong></li>";
        }).join("") + "</ul>";
      }
      $("chipday-out").innerHTML = '<article class="card"><h3>籌碼日報 ' + esc(pack.date) + "</h3>" +
        '<p class="fine">' + esc(pack.note) + "</p>" +
        '<div class="grid2"><div>' + listBlock("法人合計買超 Top", pack.buy.slice(0, 15), "total") +
        "</div><div>" + listBlock("法人合計賣超 Top", pack.sell.slice(0, 15), "total") +
        "</div></div>" +
        '<div class="grid2"><div>' + listBlock("外資買超", pack.foreignBuy.slice(0, 10), "foreign") +
        "</div><div>" + listBlock("投信買超", pack.trustBuy.slice(0, 10), "trust") +
        "</div></div></article>";
      $("chipday-status").textContent = "完成。";
    } catch (err) {
      $("chipday-status").textContent = err.message || "日報失敗";
    }
  }

  if ($("us-board-refresh")) $("us-board-refresh").addEventListener("click", loadUsBoard);
  if ($("gx-refresh")) $("gx-refresh").addEventListener("click", function () {
    loadGlobalSix({ force: true });
  });
  if ($("header-bias")) $("header-bias").addEventListener("click", function () {
    setView("pulse");
  });
  if ($("pulse-refresh")) $("pulse-refresh").addEventListener("click", function () {
    loadPulse();
    loadUsBoard();
  });
  if ($("us-board-fold")) $("us-board-fold").addEventListener("click", function () {
    usBoardOpen = !usBoardOpen;
    syncUsBoardFoldUi();
  });
  if ($("us-brief-fold")) $("us-brief-fold").addEventListener("click", function () {
    usBriefOpen = !usBriefOpen;
    syncUsBoardFoldUi();
  });
  if ($("us-rows-fold")) $("us-rows-fold").addEventListener("click", function () {
    usRowsOpen = !usRowsOpen;
    syncUsBoardFoldUi();
  });
  if ($("pulse-out")) $("pulse-out").addEventListener("click", function (ev) {
    const btn = ev.target.closest("[data-pulse-fold]");
    if (!btn || !$("pulse-out").contains(btn)) return;
    const key = btn.getAttribute("data-pulse-fold");
    const body = $("pulse-out").querySelector('[data-pulse-body="' + key + '"]');
    if (!body) return;
    const open = body.hidden;
    body.hidden = !open;
    btn.setAttribute("aria-expanded", open ? "true" : "false");
    const chev = btn.querySelector(".chart-fold-chevron");
    if (chev) chev.textContent = open ? "▾" : "▸";
  });
  if ($("chipx-token-save")) $("chipx-token-save").addEventListener("click", function () {
    if (!C) return;
    C.setToken($("chipx-token").value || "");
    syncChipxTokenStatus();
  });
  if ($("chipx-run")) $("chipx-run").addEventListener("click", runChipx);
  if ($("screen-run")) $("screen-run").addEventListener("click", runScreen);
  if ($("chipday-run")) $("chipday-run").addEventListener("click", runChipday);
  if ($("mops-run")) $("mops-run").addEventListener("click", runMops);
  if ($("mops-spec-fold")) $("mops-spec-fold").addEventListener("click", function () {
    const box = $("mops-spec");
    const btn = $("mops-spec-fold");
    if (!box || !btn) return;
    const open = box.hidden;
    box.hidden = !open;
    btn.setAttribute("aria-pressed", open ? "true" : "false");
    btn.setAttribute("aria-expanded", open ? "true" : "false");
    const chev = btn.querySelector(".chart-fold-chevron");
    if (chev) chev.textContent = open ? "▾" : "▸";
  });
  function onMopsFoldClick(ev) {
    const btn = ev.target.closest("[data-mops-fold]");
    if (!btn) return;
    const root = btn.closest("#mops-out, #stock-mops");
    if (!root) return;
    const key = btn.getAttribute("data-mops-fold");
    const body = root.querySelector('[data-mops-body="' + key + '"]');
    if (!body) return;
    const open = body.hidden;
    body.hidden = !open;
    btn.setAttribute("aria-expanded", open ? "true" : "false");
    const chev = btn.querySelector(".chart-fold-chevron");
    if (chev) chev.textContent = open ? "▾" : "▸";
  }
  if ($("mops-out")) $("mops-out").addEventListener("click", onMopsFoldClick);
  if ($("stock-mops")) $("stock-mops").addEventListener("click", onMopsFoldClick);

  document.addEventListener("click", function (ev) {
    const btn = ev.target.closest("[data-open-code]");
    if (!btn) return;
    const code = btn.getAttribute("data-open-code");
    const name = btn.getAttribute("data-open-name") || code;
    if (!code) return;
    openSymbol({ secid: "tw." + code, code: code, name: name, market: "台股" });
  });

  const today = new Date();
  $("j-date").value = today.getFullYear() + "-" + String(today.getMonth() + 1).padStart(2, "0") + "-" + String(today.getDate()).padStart(2, "0");
  buildToggles();
  syncChartDetailsUi();
  bindToolMenuDrag();
  bindWatchReorder();
  bindPrivacyLongPress();
  D.ready().catch(function () { /* 登入時再提示 */ });

  function finishBoot() {
    if (D.account()) {
      $("gate").hidden = true;
      $("app").hidden = false;
    }
    loadBook();
    paintChrome(true);
    if (D.account() && !D.account().picture && D.fetchAccount) {
      D.fetchAccount().then(function () { paintChrome(true); }).catch(function () { /* 頭像可略過 */ });
    }
    bindConnLamps();
    paintConnLamps();
    refreshConnLamps().catch(function () { /* ignore */ });
    prefetchCorePacks().catch(function () { /* ignore */ });
    // 固定心跳：讓家裡電腦 LB 燈號能顯示「網頁在線／誰」
    if (!window.__sjBridgeHeartbeat) {
      window.__sjBridgeHeartbeat = setInterval(function () {
        const B = window.SJLiveBridge;
        if (!B || !B.canReach || !B.canReach()) return;
        try {
          const acc = D.account && D.account();
          if (B.setIdentity) {
            if (acc && acc.email) B.setIdentity(acc.email, acc.name || "");
          }
        } catch (e) { /* ignore */ }
        if (B.probe) {
          B.probe(0, true).catch(function () { /* ignore */ });
        } else if (B.health) {
          B.health().catch(function () { /* ignore */ });
        }
        refreshConnLamps({ force: true }).catch(function () { /* ignore */ });
      }, 20000);
    }
    paintTwii(true);
    startLiveClock();
    syncUsBoardFoldUi();
    initWakeLock();
    if (D.account()) {
      if (getTwiiSourcePref() === "fubon") {
        warnIfTailscaleDown("fubon", { force: true }).catch(function () { /* ignore */ });
      } else if (isJasonAccount()) {
        warnIfTailscaleDown("livebridge", { force: false }).catch(function () { /* ignore */ });
      }
    }
  }

  // Google 整頁 redirect 回來（?code=）：先換 token 再進站
  if (D.completeRedirectLogin) {
    if ($("gate-msg") && /[?&]code=/.test(location.search || "")) {
      $("gate-msg").textContent = "正在完成 Google 登入…";
    }
    D.completeRedirectLogin().then(function (account) {
      if (account) {
        return afterLoginSuccess(account).then(function () { finishBoot(); });
      }
      finishBoot();
    }).catch(function (err) {
      if ($("gate-msg")) $("gate-msg").textContent = D.friendly(err);
      finishBoot();
    });
  } else {
    finishBoot();
  }
})();
