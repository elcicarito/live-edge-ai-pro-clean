(() => {
  const DATA_URL = "https://raw.githubusercontent.com/elcicarito/live-edge-ai-pro-clean/live-data-v2/data/basketball-flashscore-current.json";
  const ARCHIVE_URL = "https://raw.githubusercontent.com/elcicarito/live-edge-ai-pro-clean/live-data-v2/data/basketball-flashscore-archive.json";
  const root = document.getElementById("basketball-view");
  const list = document.getElementById("basketball-matches");
  const meta = document.getElementById("basketball-meta");
  const archiveList = document.getElementById("basketball-archive");
  const archiveMeta = document.getElementById("basketball-archive-meta");
  const predictorMeta = document.getElementById("basketball-predictor-meta");
  const predictorList = document.getElementById("basketball-predictor-list");
  const livePredictorMeta = document.getElementById("basketball-live-predictor-meta");
  const livePredictorList = document.getElementById("basketball-live-predictor-list");
  let predictionRows = [];
  let liveMatches = [];
  let latestLiveData = null;
  function syncLivePredictions() {
    if (!livePredictorMeta || !livePredictorList) return;
    const matched = liveMatches.filter(match => predictionsForMatch(match).length);
    livePredictorMeta.textContent = "Uzamknuté predzápasové predikcie pri LIVE: " + matched.length + " z " + liveMatches.length + " zápasov · vytvorené pred začiatkom, počas LIVE sa nemenia.";
    livePredictorList.replaceChildren();
    if (!liveMatches.length) {
      livePredictorList.textContent = "Momentálne nie sú dostupné LIVE zápasy.";
      return;
    }
    if (!matched.length) {
      livePredictorList.textContent = "Pre aktuálne LIVE zápasy zatiaľ nie je uložená predzápasová predikcia s dostatočnou historickou vzorkou. Všetky dostupné predikcie nájdeš v sekcii PREMATCH.";
      return;
    }
    matched.forEach(match => {
      const card = document.createElement("section");
      card.style.cssText = "background:#101b2b;border:1px solid #34745f;border-radius:10px;padding:10px;margin:9px 0";
      const title = document.createElement("div");
      title.textContent = flagOf(leagueOf(match)) + " " + teamName(match,"home") + " – " + teamName(match,"away") + " · LIVE " + scoreOf(match,"home") + ":" + scoreOf(match,"away");
      title.style.cssText = "font-size:12px;font-weight:900;color:#e7f0fb;line-height:1.45;margin-bottom:6px";
      card.appendChild(title);
      addPrematchPrediction(card, match);
      livePredictorList.appendChild(card);
    });
  }
  const performanceContent = document.getElementById("basketball-model-performance-content");
  const basketballPanels = {
    live: document.getElementById("basketball-live-panel"),
    prematch: document.getElementById("basketball-prematch-panel"),
    performance: document.getElementById("basketball-performance-panel"),
    archive: document.getElementById("basketball-archive-panel")
  };
  const basketballTabs = {
    live: document.getElementById("basketball-live-tab"),
    prematch: document.getElementById("basketball-prematch-tab"),
    performance: document.getElementById("basketball-performance-tab"),
    archive: document.getElementById("basketball-archive-tab")
  };
  function selectBasketballView(view) {
    Object.entries(basketballPanels).forEach(([key, panel]) => {
      if (panel) panel.style.display = key === view ? "block" : "none";
    });
    Object.entries(basketballTabs).forEach(([key, tab]) => {
      if (!tab) return;
      const active = key === view;
      tab.classList.toggle("active", active);
      tab.setAttribute("aria-selected", String(active));
      tab.setAttribute("aria-pressed", String(active));
    });
  }
  Object.entries(basketballTabs).forEach(([view, tab]) => {
    tab?.addEventListener("click", () => selectBasketballView(view));
  });
  selectBasketballView("live");
  if (!root || !list || !meta) return;

  const textOf = (...values) => {
    for (const value of values) {
      if (value === undefined || value === null || value === "") continue;
      if (typeof value === "object") {
        const nested = value.name || value.title || value.short_name;
        if (nested) return String(nested);
        continue;
      }
      return String(value);
    }
    return "";
  };
  const statusOf = match => {
    const status = match?.status;
    if (typeof status === "string") return status;
    if (status && typeof status === "object") return status.type || status.name || status.short || status.description || "";
    return match?.status_text || match?.statusText || "";
  };
  const isLive = match => {
    const s = String(statusOf(match)).toLowerCase().replace(/[\s_-]+/g, "");
    return ["live","inplay","inprogress","playing","q1","q2","q3","q4","ot","overtime","halftime","break","period1","period2","period3","period4"].includes(s) || s.includes("inprogress") || s.includes("live");
  };
  const teamName = (match, side) => {
    const team = match?.teams?.[side] || match?.[side + "_team"] || match?.[side + "Team"];
    return textOf(team?.name, team?.short_name, typeof team === "string" ? team : null, match?.[side], match?.[side + "_name"]) || (side === "home" ? "Domáci" : "Hostia");
  };
  const scoreOf = (match, side) => {
    const score = match?.score || match?.scores || {};
    const teamScore = score?.[side];
    return textOf(typeof teamScore === "object" ? teamScore.current ?? teamScore.total ?? teamScore.points : teamScore, match?.[side + "_score"], match?.[side + "Score"], match?.[side + "_points"]) || "–";
  };
  const leagueOf = m => textOf(m?.competition?.name, m?.league?.name, m?.tournament?.name, m?.competition, m?.league);
  const isExcludedLeague = value => /ncaa|national collegiate athletic association/i.test(String(value || ""));
  const isExcludedMatch = match => isExcludedLeague(leagueOf(match));
  const formatOf = m => {
    const league = leagueOf(m).toLowerCase();
    const teams = [teamName(m, "home"), teamName(m, "away")].join(" ").toLowerCase();
    const ncaa = /ncaa|national collegiate athletic association/.test(league);
    const women = /women|woman|ladies|lady|female|wbb/.test(league) || /women|lady|ladies/.test(teams);
    return ncaa && !women ? "halves" : "quarters";
  };
  const periodCount = m => formatOf(m) === "halves" ? 2 : 4;
  const periodLabel = (m, i) => formatOf(m) === "halves"
    ? (i < 2 ? "H" + (i + 1) : "OT" + (i - 1))
    : (i < 4 ? "Q" + (i + 1) : "OT" + (i - 3));
  const periodStatusLabel = match => {
    const raw = textOf(match?.status_text, match?.period?.name, match?.period, match?.quarter, match?.period_name, match?.clock, match?.time_remaining);
    if (formatOf(match) !== "halves") return raw;
    if (/half.?time|halftime|break/i.test(raw)) return "Prestávka · polčas";
    const m = raw.match(/([1-2])(?:st|nd)?\s*(?:quarter|period|q)/i);
    return m ? (Number(m[1]) === 1 ? "1. polčas" : "2. polčas") : raw;
  };
  const flagOf = league => {
    const s = String(league || "").toLowerCase();
    if (/ncaa|national collegiate|usa|united states|nba|wnba/.test(s)) return "🇺🇸";
    if (/iceland|island/.test(s)) return "🇮🇸";
    if (/poland|poľ|polska/.test(s)) return "🇵🇱";
    if (/lithuania|lietuv/.test(s)) return "🇱🇹";
    if (/lebanon|liban/.test(s)) return "🇱🇧";
    if (/spain|acb|liga endesa/.test(s)) return "🇪🇸";
    if (/germany|bundesliga|bbl/.test(s)) return "🇩🇪";
    if (/france|lnb|pro a/.test(s)) return "🇫🇷";
    if (/italy|lega basket|serie a/.test(s)) return "🇮🇹";
    if (/turkey|türkiye|bsl/.test(s)) return "🇹🇷";
    if (/greece|greek/.test(s)) return "🇬🇷";
    if (/israel|israeli/.test(s)) return "🇮🇱";
    if (/euroleague|eurocup|fiba|champions league/.test(s)) return "🌍";
    return "🌐";
  };
  const periodValues = (match, side) => {
    const score = match?.score || match?.scores || {};
    const sideScore = score?.[side] && typeof score[side] === "object" ? score[side] : {};
    const periods = match?.periods?.[side] || match?.period_scores?.[side] || match?.[side + "_period_scores"] || match?.[side + "_quarters"];
    if (Array.isArray(match?.periods) && match.periods.some(p => p && (p.home !== undefined || p.away !== undefined))) {
      return match.periods.slice(0, periodCount(match)).map(p => p?.[side] ?? "–");
    }
    if (Array.isArray(periods)) return periods.slice(0, periodCount(match)).map(v => v === null || v === undefined ? "–" : (typeof v === "object" ? (v.score ?? v.points ?? v.value ?? "–") : v));
    const keys = ["period1","period2","period3","period4","overtime1","overtime2","q1","q2","q3","q4","quarter1","quarter2","quarter3","quarter4"];
    const vals = keys.map(k => sideScore[k] ?? score?.[side + "_" + k] ?? match?.[side + "_" + k]);
    const firstFour = vals.slice(0,4);
    if (firstFour.some(v => v !== undefined && v !== null)) {
      const out = firstFour.map(v => v ?? "–");
      vals.slice(4).forEach(v => { if (v !== undefined && v !== null) out.push(v); });
      return out.slice(0, periodCount(match));
    }
    return [];
  };
  const dateOf = m => {
    const raw = m?.time || m?.date || m?.start_time || m?.kickoff;
    const d = raw ? new Date(raw) : null;
    return d && !Number.isNaN(d.getTime()) ? d.toLocaleString("sk-SK") : "Dátum neznámy";
  };
  function addQuarterTable(card, match) {
    const home = periodValues(match, "home");
    const away = periodValues(match, "away");
    const wrap = document.createElement("div");
    wrap.style.cssText = "overflow-x:auto;margin-top:12px";
    if (!home.length && !away.length) {
      wrap.textContent = formatOf(match) === "halves" ? "Skóre po polčasoch: zdroj zatiaľ neposkytol rozpis bodov po polčasoch." : "Štvrtinové skóre: zdroj zatiaľ neposkytol rozpis bodov po štvrtinách.";
      wrap.style.cssText += ";font-size:12px;color:#9baabe";
      card.appendChild(wrap);
      return;
    }
    const count = Math.max(home.length, away.length, periodCount(match));
    const table = document.createElement("table");
    table.style.cssText = "width:100%;border-collapse:collapse;text-align:center;font-size:12px";
    const head = document.createElement("tr");
    ["Tím", ...Array.from({length:count},(_,i)=>periodLabel(match,i)), "Spolu"].forEach(label => {
      const th = document.createElement("th"); th.textContent = label; th.style.cssText = "padding:6px;border-bottom:1px solid #35465e;color:#9fb2c9"; head.appendChild(th);
    });
    table.appendChild(head);
    [[teamName(match,"home"),home,scoreOf(match,"home")],[teamName(match,"away"),away,scoreOf(match,"away")]].forEach(([name,vals,total]) => {
      const tr = document.createElement("tr");
      [name,...Array.from({length:count},(_,i)=>vals[i] ?? "–"),total].forEach((v,i) => {
        const td=document.createElement("td"); td.textContent=String(v); td.style.cssText="padding:6px;border-bottom:1px solid #263b55;white-space:nowrap"; if(i===0) td.style.textAlign="left"; tr.appendChild(td);
      });
      table.appendChild(tr);
    });
    wrap.appendChild(table); card.appendChild(wrap);
  }
  const normalizeTeam = value => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const eventIdFromUrl = value => {
    const match = String(value || "").match(/\/match\/([a-z0-9]+)/i);
    return match ? match[1] : "";
  };
  function predictionsForMatch(match) {
    // Match by the canonical Flashscore event ID first. Support payload variants
    // where the same ID is stored in a URL, nested event, or prediction_id.
    const rawIds = [
      match?.id, match?.match_id, match?.event_id, match?.fixture_id,
      match?.event?.id, match?.fixture?.id, eventIdFromUrl(match?.link || match?.url)
    ];
    const ids = new Set(rawIds.filter(value => value !== undefined && value !== null && value !== "").map(String));
    const rows = predictionRows.filter(p => {
      if (p.settled_at) return false;
      const predictionIds = [
        p.match_id, p.event_id, p.fixture_id, p.match_key,
        String(p.prediction_id || "").split(":")[0],
        eventIdFromUrl(p.link || p.url)
      ].filter(value => value !== undefined && value !== null && value !== "").map(String);
      return predictionIds.some(id => ids.has(id));
    });
    if (rows.length) return rows;

    // Safe fallback for historical Flashscore variants without a shared event ID:
    // exact home/away order, compatible league, and a close scheduled start time.
    const home = normalizeTeam(teamName(match, "home"));
    const away = normalizeTeam(teamName(match, "away"));
    const league = normalizeTeam(leagueOf(match));
    const start = Date.parse(match?.start_time || match?.time || match?.date || "");
    if (!home || !away || !Number.isFinite(start)) return [];
    return predictionRows.filter(p => {
      if (p.settled_at || p.locked === false) return false;
      if (normalizeTeam(p.home) !== home || normalizeTeam(p.away) !== away) return false;
      const predictionLeague = normalizeTeam(p.league);
      if (league && predictionLeague && !league.includes(predictionLeague) && !predictionLeague.includes(league)) return false;
      const predictedStart = Date.parse(p.start_time || "");
      if (!Number.isFinite(predictedStart) || Math.abs(start - predictedStart) > 6 * 60 * 60 * 1000) return false;
      const lockedAt = Date.parse(p.locked_at || p.created_at || "");
      return !Number.isFinite(lockedAt) || lockedAt <= start;
    });
  }
  function formatOddsTarget(probability, fairOdds) {
    const p = Number(probability);
    const fair = Number(fairOdds);
    if (!Number.isFinite(p) || p <= 0 || p > 1) return "pravdep. nedostupná";
    const fairText = Number.isFinite(fair) && fair > 1 ? fair.toFixed(2) : (1 / p).toFixed(2);
    const minText = (1.05 / p).toFixed(2);
    return Math.round(p * 100) + "% · FAIR " + fairText + " · MIN +5% " + minText;
  }
  const EVALUATION_FAIR_ODDS_MIN = 1.40;
  const EVALUATION_FAIR_ODDS_MAX = 2.10;
  function isEvaluationOddsInRange(probability) {
    const p = Number(probability);
    if (!Number.isFinite(p) || p <= 0 || p > 1) return false;
    const fairOdds = 1 / p;
    return fairOdds >= EVALUATION_FAIR_ODDS_MIN && fairOdds <= EVALUATION_FAIR_ODDS_MAX;
  }
  function leagueLineHistory(league, market, lineValue, side) {
    const targetLeague = normalizeTeam(league);
    const targetLine = Number(lineValue);
    const stats = { win: 0, loss: 0, push: 0, pnl: 0 };
    if (!targetLeague || !Number.isFinite(targetLine)) return stats;
    predictionRows.forEach(p => {
      if (!p.settled_at || normalizeTeam(p.league) !== targetLeague || p.market !== market) return;
      (Array.isArray(p.lines) ? p.lines : []).forEach(entry => {
        const historicalLine = Number(entry.line);
        if (!Number.isFinite(historicalLine) || Math.abs(historicalLine - targetLine) > 0.001) return;
        const result = String(entry[side + "_result"] || "").toLowerCase();
        if (!["win", "loss", "push"].includes(result) || !isEvaluationOddsInRange(entry[side + "_probability"])) return;
        if (result === "win") stats.win++;
        else if (result === "loss") stats.loss++;
        else stats.push++;
        const probability = Number(entry[side + "_probability"]);
        if (Number.isFinite(probability) && probability > 0 && probability <= 1) {
          if (result === "win") stats.pnl += 1.05 / probability - 1;
          if (result === "loss") stats.pnl -= 1;
        }
      });
    });
    stats.n = stats.win + stats.loss;
    stats.rate = stats.n ? stats.win / stats.n * 100 : null;
    stats.roi = stats.n ? stats.pnl / stats.n * 100 : null;
    return stats;
  }
  function leagueHistoryLabel(stats) {
    if (!stats.n) return "Liga: bez vyhodnotenej vzorky";
    const tier = stats.n < 10 ? "MALÁ VZORKA" : stats.roi > 0 ? "PLUS" : stats.roi < 0 ? "MÍNUS" : "NEUTRÁL";
    return stats.rate.toFixed(1) + "% úspešnosť · n=" + stats.n + " · ROI " + (stats.roi > 0 ? "+" : "") + stats.roi.toFixed(1) + "% · " + tier;
  }
  function addPrematchPrediction(card, match) {
    const items = predictionsForMatch(match);
    if (!items.length) return;
    items.sort((a,b) => a.market === "FULL_GAME" ? -1 : b.market === "FULL_GAME" ? 1 : a.market.localeCompare(b.market));
    const wrap = document.createElement("section");
    wrap.style.cssText = "display:block!important;visibility:visible!important;opacity:1!important;margin-top:12px;padding:12px;border:1px solid #39e6a5;border-left:4px solid #39e6a5;border-radius:10px;background:#102b23;color:#e8fff5";
    const heading = document.createElement("div");
    heading.textContent = "🔒 PREMATCH PREDIKCIA · UZAMKNUTÁ PRED ZAČIATKOM";
    heading.style.cssText = "font-size:12px;font-weight:900;color:#6ce8b6;margin-bottom:7px;line-height:1.4";
    const stamp = document.createElement("div");
    stamp.textContent = "Vytvorená pred začiatkom · počas LIVE sa nemení";
    stamp.style.cssText = "font-size:9px;color:#9bb9ad;margin-bottom:7px";
    wrap.append(heading, stamp);
    items.forEach(p => {
      const details = document.createElement("details");
      details.open = p.market === "FULL_GAME";
      details.style.cssText = "border-top:1px solid #285344;padding:7px 0 2px";
      const summary = document.createElement("summary");
      const marketName = p.market === "FULL_GAME" ? "CELÝ ZÁPAS" : p.market === "Q1" ? "1. ŠTVRTINA" : p.market === "Q2" ? "2. ŠTVRTINA" : p.market === "Q3" ? "3. ŠTVRTINA" : p.market === "Q4" ? "4. ŠTVRTINA" : p.market;
      summary.textContent = marketName + " · odhad " + Number(p.projected_total).toFixed(1) + " b. · vzorka " + Number(p.training_sample || 0);
      summary.style.cssText = "font-size:10px;font-weight:900;color:#8ee9d0;cursor:pointer";
      details.appendChild(summary);
      const grid = document.createElement("div");
      grid.style.cssText = "display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px;margin-top:7px";
      (p.lines || []).forEach(line => {
        const cell = document.createElement("div");
        cell.style.cssText = "background:#173329;border-radius:6px;padding:6px 4px;text-align:center;min-width:0";
        const threshold = document.createElement("div");
        threshold.textContent = "Hranica " + line.line;
        threshold.style.cssText = "font-size:9px;color:#c5ded5;font-weight:800";
        const over = document.createElement("div");
        over.textContent = "OVER · " + formatOddsTarget(line.over_probability, line.over_fair_odds);
        over.style.cssText = "font-size:9px;color:#65e5aa;margin-top:4px;font-weight:800";
        const under = document.createElement("div");
        under.textContent = "UNDER · " + formatOddsTarget(line.under_probability, line.under_fair_odds);
        under.style.cssText = "font-size:9px;color:#f2c66d;margin-top:3px;font-weight:800";
        const history = document.createElement("div");
        const overHistory = leagueLineHistory(p.league || leagueOf(match), p.market, line.line, "over");
        const underHistory = leagueLineHistory(p.league || leagueOf(match), p.market, line.line, "under");
        const overPositive = overHistory.n >= 10 && overHistory.roi > 0;
        const overNegative = overHistory.n >= 10 && overHistory.roi < 0;
        const underPositive = underHistory.n >= 10 && underHistory.roi > 0;
        const underNegative = underHistory.n >= 10 && underHistory.roi < 0;
        history.style.cssText = "border-top:1px solid #315747;margin-top:6px;padding-top:5px;text-align:left;line-height:1.45";
        const overTrend = document.createElement("div");
        overTrend.textContent = "Liga OVER: " + leagueHistoryLabel(overHistory);
        overTrend.style.cssText = "font-size:8px;color:" + (overPositive ? "#65e5aa" : overNegative ? "#ff9292" : "#c5ded5") + ";font-weight:800";
        const underTrend = document.createElement("div");
        underTrend.textContent = "Liga UNDER: " + leagueHistoryLabel(underHistory);
        underTrend.style.cssText = "font-size:8px;color:" + (underPositive ? "#65e5aa" : underNegative ? "#ff9292" : "#c5ded5") + ";font-weight:800;margin-top:3px";
        history.append(overTrend, underTrend);
        cell.append(threshold, over, under, history);
        grid.appendChild(cell);
      });
      details.appendChild(grid);
      wrap.appendChild(details);
    });
    const note = document.createElement("div");
    note.textContent = "FAIR = férový modelový kurz · MIN +5% = minimálny kurz pre očakávanú hodnotu +5%. Bookmaker kurz nie je vo feede dostupný, preto sa aktuálne EV nedá potvrdiť.";
    note.style.cssText = "font-size:9px;color:#9bb9ad;margin-top:7px";
    wrap.appendChild(note);
    card.appendChild(wrap);
  }
  function makeCard(match, archived=false) {
    const card=document.createElement("div");
    card.style.cssText="background:#101b2b;border:1px solid #2d435c;border-radius:12px;padding:14px;margin:10px 0";
    const league=leagueOf(match);
    const header=document.createElement("div");
    header.style.cssText="color:#39e6a5;font-size:12px;font-weight:bold;margin-bottom:10px";
    header.textContent=flagOf(league)+" "+(league||"Liga neznáma")+" · "+(archived?"UKONČENÝ ZÁPAS":textOf(statusOf(match),"LIVE"))+" · "+(archived?dateOf(match):periodStatusLabel(match));
    const row=document.createElement("div");
    row.style.cssText="display:grid;grid-template-columns:1fr auto;gap:10px;align-items:center;margin:6px 0";
    const names=document.createElement("div"); names.style.cssText="font-weight:700;line-height:1.5;white-space:pre-line"; names.textContent=teamName(match,"home")+"\n"+teamName(match,"away");
    const scores=document.createElement("div"); scores.style.cssText="font-size:20px;font-weight:800;text-align:right;line-height:1.5;font-variant-numeric:tabular-nums;white-space:pre-line"; scores.textContent=scoreOf(match,"home")+"\n"+scoreOf(match,"away");
    row.append(names,scores); card.append(header,row); addQuarterTable(card,match); if (!archived) addPrematchPrediction(card,match); return card;
  }
  function renderArchiveQuality(matches, target, leagueName) {
    const total=matches.length;
    const halves=matches.length>0&&matches.every(match=>formatOf(match)==="halves");
    let complete=0,partial=0,missing=0,waiting=0;
    matches.forEach(match=>{
      const home=periodValues(match,"home"),away=periodValues(match,"away");
      const valid=Array.from({length:periodCount(match)},(_,i)=>i).filter(q=>{
        const h=Number(home[q]),a=Number(away[q]);
        return home[q]!==undefined&&home[q]!==null&&home[q]!=="–"&&away[q]!==undefined&&away[q]!==null&&away[q]!=="–"&&Number.isFinite(h)&&Number.isFinite(a)&&h+a>0;
      }).length;
      if(valid===periodCount(match))complete++;else if(valid>0)partial++;else{
        missing++;const checked=Date.parse(match.quarter_scores_checked_at||"");
        if(Number.isFinite(checked)&&Date.now()-checked<6*60*60*1000)waiting++;
      }
    });
    const panel=document.createElement("section");panel.style.cssText="background:#132238;border:1px solid #354d69;border-radius:12px;padding:14px;margin:8px 0 12px";
    const title=document.createElement("div");title.textContent="🔎 KVALITA DÁT – "+leagueName;title.style.cssText="font-weight:800;font-size:13px;margin-bottom:10px;color:#e7f0fb";panel.appendChild(title);
    const grid=document.createElement("div");grid.style.cssText="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px";
    const periodText=halves?"H1–H2":"Q1–Q4";
    [["Kompletné "+periodText,complete,"#39e6a5"],["Čiastočné údaje",partial,"#f2c66d"],["Bez platných údajov",missing,"#ff9b83"],["Čakajú na opätovnú kontrolu",waiting,"#9fb2c9"]].forEach(([label,value,color])=>{
      const cell=document.createElement("div");cell.style.cssText="background:#0d1929;border-radius:8px;padding:10px;min-width:0";
      const name=document.createElement("div");name.textContent=label;name.style.cssText="font-size:11px;color:#a9bdd4;line-height:1.35";
      const number=document.createElement("div");number.textContent=String(value);number.style.cssText="font-size:20px;font-weight:800;margin-top:5px;color:"+color;
      cell.append(name,number);grid.appendChild(cell);
    });
    panel.appendChild(grid);
    const pct=total?(complete/total*100).toFixed(1):"0.0";
    const note=document.createElement("div");note.textContent="Zápasov v lige: "+total+" · Kompletné "+periodText+": "+pct+"%. Mužské NCAA sa vyhodnocuje ako dva polčasy; neexistujúce Q3/Q4 sa nepovažujú za chýbajúce údaje.";
    note.style.cssText="font-size:11px;color:#9baabe;margin-top:9px;line-height:1.45";panel.appendChild(note);(target||archiveList).appendChild(panel);
  }
  function renderArchiveStats(matches,target=archiveList,titleText="📊 ŠTATISTIKY OBDOBÍ V ARCHÍVE",panelId="basketball-quarter-stats"){
    const existing=panelId?document.getElementById(panelId):null;if(existing)existing.remove();
    const halves=matches.length>0&&matches.every(match=>formatOf(match)==="halves"),nPeriods=halves?2:4;
    const stats=Array.from({length:nPeriods},(_,q)=>{
      const totals=matches.map(match=>{
        if(q>=periodCount(match))return null;
        const home=periodValues(match,"home")[q],away=periodValues(match,"away")[q];
        if(home===undefined||away===undefined||home===null||away===null||home==="–"||away==="–")return null;
        const h=Number(home),a=Number(away),total=h+a;
        return Number.isFinite(h)&&Number.isFinite(a)&&total>0?total:null;
      }).filter(v=>v!==null);
      return {label:halves?"H"+(q+1):"Q"+(q+1),count:totals.length,average:totals.length?totals.reduce((sum,v)=>sum+v,0)/totals.length:null};
    });
    const available=stats.filter(x=>x.count>0);if(!available.length)return;
    const best=available.reduce((top,item)=>item.average>top.average?item:top);
    const panel=document.createElement("section");if(panelId)panel.id=panelId;
    panel.style.cssText="background:#132238;border:1px solid #354d69;border-radius:12px;padding:14px;margin:12px 0 16px";
    const title=document.createElement("div");title.textContent=titleText;title.style.cssText="font-weight:800;font-size:13px;margin-bottom:10px;color:#e7f0fb";panel.appendChild(title);
    const grid=document.createElement("div");grid.style.cssText="display:grid;grid-template-columns:repeat("+nPeriods+",minmax(0,1fr));gap:7px";
    stats.forEach(item=>{
      const cell=document.createElement("div");cell.style.cssText="background:#0d1929;border-radius:8px;padding:9px 5px;text-align:center;min-width:0";
      const q=document.createElement("div");q.textContent=item.label;q.style.cssText="font-size:12px;color:#a9bdd4;font-weight:700";
      const avg=document.createElement("div");avg.textContent=item.average===null?"–":item.average.toFixed(1);avg.style.cssText="font-size:18px;font-weight:800;margin:4px 0;color:#fff";
      const n=document.createElement("div");n.textContent="n="+item.count;n.style.cssText="font-size:10px;color:#9baabe";
      cell.append(q,avg,n);grid.appendChild(cell);
    });
    panel.appendChild(grid);
    const note=document.createElement("div");note.textContent="Priemer celkového počtu bodov oboch tímov v jednom "+(halves?"polčase":"štvrtine")+"; n = počet zápasov s platným skóre. Mužské NCAA používa H1/H2, ženské NCAA zostáva v Q1–Q4.";
    note.style.cssText="font-size:11px;color:#9baabe;margin-top:9px;line-height:1.4";panel.appendChild(note);
    const leader=document.createElement("div");leader.textContent="Najviac bodov v priemere: "+best.label+" ("+best.average.toFixed(1)+" bodu; n="+best.count+").";
    leader.style.cssText="font-size:12px;color:#39e6a5;font-weight:700;margin-top:7px";panel.appendChild(leader);target.appendChild(panel);
  }
  function render(data) {
    if (!data || data.sport !== "basketball") { meta.textContent="Basketbalové dáta zatiaľ nie sú dostupné."; list.textContent="Zatiaľ sa nepodarilo načítať prvý zber."; return; }
    latestLiveData = data;
    const collected=Date.parse(data.collected_at||"");
    const age=Number.isFinite(collected)?Math.max(0,Math.round((Date.now()-collected)/1000)):null;
    const all=(Array.isArray(data.matches)?data.matches:[]).filter(match=>!isExcludedMatch(match));
    const live=(Array.isArray(data.live_matches)?data.live_matches:all.filter(isLive)).filter(match=>!isExcludedMatch(match));
    liveMatches = live;
    const ageText=age===null?"neznámy":age<60?age+" s":Math.floor(age/60)+" min";
    meta.textContent="Zdroj: Flashscore · Posledný zber: "+(data.collected_at?new Date(data.collected_at).toLocaleString("sk-SK"):"neznámy")+" · Vek dát: "+ageText+" · LIVE: "+live.length+" · Záznamy API: "+Number(data.fixture_count??all.length);
    list.replaceChildren();
    if (!live.length) { const p=document.createElement("p"); p.textContent="Momentálne nie je dostupný žiadny LIVE basketbalový zápas."; list.appendChild(p); syncLivePredictions(); return; }
    live.forEach(m=>list.appendChild(makeCard(m,false)));
    syncLivePredictions();
  }
  async function loadArchive() {
    if (!archiveList || !archiveMeta) return;
    try {
      const r=await fetch(ARCHIVE_URL+"?t="+Date.now(),{cache:"no-store"});
      if (!r.ok) throw new Error("HTTP "+r.status);
      const data=await r.json(); const matches=(Array.isArray(data.matches)?data.matches:[]).filter(match=>!isExcludedMatch(match));
      archiveMeta.textContent="Uložené ukončené zápasy: "+matches.length+" · Aktualizácia: "+(data.updated_at?new Date(data.updated_at).toLocaleString("sk-SK"):"čaká sa");
      archiveList.replaceChildren();
      if (!matches.length) { archiveList.textContent="Archív sa naplní po načítaní prvých ukončených zápasov."; return; }
      const groups = new Map();
      matches.forEach(match => {
        const league = leagueOf(match).trim() || "Liga neznáma";
        if (!groups.has(league)) groups.set(league, []);
        groups.get(league).push(match);
      });
      const sortedGroups = [...groups.entries()].sort((a,b) => {
        if (a[0] === "Liga neznáma") return 1;
        if (b[0] === "Liga neznáma") return -1;
        return a[0].localeCompare(b[0], "sk");
      });
      sortedGroups.forEach(([league, leagueMatches], index) => {
        const section = document.createElement("details");
        section.open = index === 0;
        section.style.cssText = "background:#132238;border:1px solid #354d69;border-radius:12px;padding:0 12px;margin:12px 0";
        const summary = document.createElement("summary");
        summary.style.cssText = "cursor:pointer;list-style:none;padding:14px 2px;font-weight:800;color:#e7f0fb;display:flex;align-items:center;justify-content:space-between;gap:10px";
        const label = document.createElement("span");
        label.textContent = flagOf(league) + " " + league;
        const count = document.createElement("span");
        count.textContent = leagueMatches.length + (leagueMatches.length === 1 ? " zápas" : leagueMatches.length < 5 ? " zápasy" : " zápasov");
        count.style.cssText = "font-size:11px;font-weight:600;color:#9fb2c9;white-space:nowrap";
        summary.append(label, count);
        section.appendChild(summary);
        const body = document.createElement("div");
        body.style.cssText = "padding:0 0 8px";
        renderArchiveQuality(leagueMatches, body, league);
        const periodTitle = leagueMatches.length && leagueMatches.every(match => formatOf(match) === "halves") ? "POLČASOV" : "ŠTVRTÍ";
        renderArchiveStats(leagueMatches, body, "📊 ŠTATISTIKY " + periodTitle + " – " + league, null);
        leagueMatches.forEach(match => body.appendChild(makeCard(match,true)));
        section.appendChild(body);
        archiveList.appendChild(section);
      });
    } catch(e) { archiveMeta.textContent="Archív zatiaľ čaká na prvý úspešný zber."; archiveList.textContent="Archív sa nepodarilo načítať: "+e.message; }
  }
  function renderModelPerformance(archiveData, rows, settled) {
    if (!performanceContent) return;
    performanceContent.replaceChildren();
    const matches = (Array.isArray(archiveData?.matches) ? archiveData.matches : []).filter(match=>!isExcludedMatch(match));
    const completeMatches = matches.filter(m => Array.from({length:periodCount(m)},(_,i)=>i).every(q => {
      const h=m?.period_scores?.home?.[q],a=m?.period_scores?.away?.[q];
      return h!==null&&h!==undefined&&a!==null&&a!==undefined&&Number.isFinite(Number(h))&&Number.isFinite(Number(a))&&Number(h)+Number(a)>0;
    }));
    const leagueCounts = new Map();
    completeMatches.forEach(m => {
      const league = leagueOf(m).trim() || "Liga neznáma";
      leagueCounts.set(league, (leagueCounts.get(league) || 0) + 1);
    });
    const eligibleLeagues = [...leagueCounts.values()].filter(n => n >= 10).length;
    const baselineSettled = settled.filter(p => p.model_version === 3);
    const challengerSettled = settled.filter(p => p.model_version === 5);
    const fullGameSettled = settled.filter(p => p.model_version === 6);
    const fullGameMae = fullGameSettled.length ? fullGameSettled.reduce((sum,p) => sum + Number(p.absolute_error),0) / fullGameSettled.length : null;
    const mae = baselineSettled.length ? baselineSettled.reduce((sum,p) => sum + Number(p.absolute_error),0) / baselineSettled.length : null;
    const covered = baselineSettled.filter(p => Number.isFinite(Number(p.actual_total)) &&
      Number.isFinite(Number(p.range_low)) && Number.isFinite(Number(p.range_high)) &&
      Number(p.actual_total) >= Number(p.range_low) && Number(p.actual_total) <= Number(p.range_high)).length;
    const coverage = baselineSettled.length ? covered / baselineSettled.length * 100 : null;
    const metrics = [
      ["Kompletné zápasy podľa formátu", completeMatches.length],
      ["Ligy s min. 10 zápasmi", eligibleLeagues],
      ["Vyhodnotené predikcie v3", baselineSettled.length],
      ["V6 · vyhodnotené full-game", fullGameSettled.length],
      ["V6 · priemerná chyba", fullGameMae === null ? "—" : fullGameMae.toFixed(1) + " b."],
      ["Priemerná absolútna chyba V3", mae === null ? "—" : mae.toFixed(1) + " b."]
    ];
    const grid = document.createElement("div");
    grid.style.cssText = "display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:12px 0";
    metrics.forEach(([label,value]) => {
      const cell=document.createElement("div");
      cell.style.cssText="background:#0d1929;border:1px solid #263b55;border-radius:9px;padding:11px";
      const v=document.createElement("div"); v.textContent=String(value);
      v.style.cssText="font-size:20px;font-weight:900;color:#39e6a5";
      const l=document.createElement("div"); l.textContent=label;
      l.style.cssText="font-size:10px;color:#a9bdd4;margin-top:5px;line-height:1.35";
      cell.append(v,l); grid.appendChild(cell);
    });
    performanceContent.appendChild(grid);
    const coverageNote=document.createElement("p");
    coverageNote.textContent="Pokrytie rozpätia ±5 bodov: "+(coverage===null?"zatiaľ bez vzorky":coverage.toFixed(1)+" % ("+covered+"/"+baselineSettled.length+")")+".";
    coverageNote.style.cssText="font-size:12px;color:#d7e3f1;margin:8px 0";
    performanceContent.appendChild(coverageNote);
    const challengerMae = challengerSettled.length ? challengerSettled.reduce((sum,p)=>sum+Number(p.absolute_error),0)/challengerSettled.length : null;
    const compareTitle=document.createElement("div");
    compareTitle.textContent="POROVNANIE MODELOV · NOVÉ LIVE TESTY";
    compareTitle.style.cssText="font-size:11px;font-weight:900;color:#39e6a5;margin:15px 0 7px";
    performanceContent.appendChild(compareTitle);
    const compareRow=document.createElement("div");
    compareRow.style.cssText="display:flex;justify-content:space-between;gap:10px;padding:8px 2px;border-bottom:1px solid #263b55;font-size:11px";
    const compareLabel=document.createElement("span");compareLabel.textContent="V5 challenger · 80/20";
    const compareValue=document.createElement("strong");compareValue.textContent=challengerMae===null?"Zatiaľ čaká na vyhodnotenie":challengerMae.toFixed(1)+" b. · n="+challengerSettled.length;
    compareValue.style.color=challengerSettled.length>=30?"#39e6a5":"#f2c66d";
    compareRow.append(compareLabel,compareValue);performanceContent.appendChild(compareRow);
    const fullGameRow=document.createElement("div");
    fullGameRow.style.cssText="display:flex;justify-content:space-between;gap:10px;padding:9px 2px;border-bottom:1px solid #263b55;font-size:11px";
    const fullGameLabel=document.createElement("span");fullGameLabel.textContent="V6 · celkový počet bodov do konca";
    const fullGameValue=document.createElement("strong");fullGameValue.textContent=fullGameMae===null?"Zatiaľ čaká na vyhodnotenie":fullGameMae.toFixed(1)+" b. · n="+fullGameSettled.length;
    fullGameValue.style.color=fullGameSettled.length>=30?"#55d9f4":"#f2c66d";
    fullGameRow.append(fullGameLabel,fullGameValue);performanceContent.appendChild(fullGameRow);
    const qTitle=document.createElement("div");
    qTitle.textContent="PRESNOSŤ PODĽA OBDOBIA";
    qTitle.style.cssText="font-size:11px;font-weight:900;color:#39e6a5;margin:15px 0 7px";
    performanceContent.appendChild(qTitle);
    [1,2,3,4].forEach(q => {
      const group=settled.filter(p=>Number(p.target_quarter)===q && p.model_version===3);
      const qMae=group.length?group.reduce((sum,p)=>sum+Number(p.absolute_error),0)/group.length:null;
      const row=document.createElement("div");
      row.style.cssText="display:flex;justify-content:space-between;gap:10px;padding:8px 2px;border-bottom:1px solid #263b55;font-size:11px";
      const left=document.createElement("span"); left.textContent="Q"+q;
      const right=document.createElement("strong"); right.textContent=group.length?(qMae.toFixed(1)+" b. · n="+group.length):"Čaká sa na výsledky";
      right.style.color=group.length>=10?"#39e6a5":"#a9bdd4";
      row.append(left,right); performanceContent.appendChild(row);
    });
    const halfGroup=settled.filter(p=>p.model_version===4&&Number(p.target_half)===2);
    const halfRow=document.createElement("div");halfRow.style.cssText="display:flex;justify-content:space-between;gap:10px;padding:8px 2px;border-bottom:1px solid #263b55;font-size:11px";
    const halfLabel=document.createElement("span");halfLabel.textContent="H2 · mužské NCAA";
    const halfValue=document.createElement("strong");halfValue.textContent=halfGroup.length?(halfGroup.reduce((sum,p)=>sum+Number(p.absolute_error),0)/halfGroup.length).toFixed(1)+" b. · n="+halfGroup.length:"Čaká sa na výsledky";
    halfValue.style.color=halfGroup.length>=10?"#39e6a5":"#a9bdd4";halfRow.append(halfLabel,halfValue);performanceContent.appendChild(halfRow);
    const leagueTitle=document.createElement("div");
    leagueTitle.textContent="HISTORICKÁ VZORKA PODĽA LÍG";
    leagueTitle.style.cssText="font-size:11px;font-weight:900;color:#39e6a5;margin:15px 0 7px";
    performanceContent.appendChild(leagueTitle);
    [...leagueCounts.entries()].sort((a,b)=>b[1]-a[1]).slice(0,8).forEach(([league,count])=>{
      const row=document.createElement("div");
      row.style.cssText="display:flex;justify-content:space-between;gap:10px;padding:7px 2px;border-bottom:1px solid #263b55;font-size:11px";
      const name=document.createElement("span"); name.textContent=league; name.style.cssText="color:#c8d5e5;min-width:0";
      const n=document.createElement("strong"); n.textContent="n="+count+(count>=10?" · vhodná na LIVE tréning":" · malá vzorka");
      n.style.cssText="white-space:nowrap;color:"+(count>=10?"#39e6a5":"#f2c66d");
      row.append(name,n); performanceContent.appendChild(row);
    });
    const note=document.createElement("p");
    note.textContent="V3 zostáva referenčný model. V5 je iba experimentálny challenger a používa prísny časový filter: do tréningu berie len zápasy rovnakej ligy, ktoré sa začali pred aktuálnym zápasom a už boli archivované pred vytvorením predikcie. V5 zatiaľ neprehlasuje V3; rozhodnutie až po dostatočnej novej vzorke.";
    note.style.cssText="font-size:10px;color:#8296ad;line-height:1.5;margin-top:12px";
    performanceContent.appendChild(note);
  }
  async function loadPredictions() {
    if (!predictorMeta || !predictorList) return;
    try {
      const response = await fetch("https://raw.githubusercontent.com/elcicarito/live-edge-ai-pro-clean/live-data-v2/data/basketball-flashscore-prematch-predictions.json?t=" + Date.now(), { cache: "no-store" });
      if (!response.ok) throw new Error("HTTP " + response.status);
      const data = await response.json();
      const rows = (Array.isArray(data.predictions) ? data.predictions : []).filter(p=>!isExcludedLeague(p.league));
      predictionRows = rows;
      // Refresh LIVE cards immediately after the locked predictions arrive.
      // The first scoreboard request can finish before this separate file loads.
      load();
      const open = rows.filter(p => !p.settled_at).sort((a,b)=>String(a.start_time).localeCompare(String(b.start_time)));
      const settled = rows.filter(p => p.settled_at && p.actual_total !== null && p.actual_total !== undefined);
      const mae = settled.length ? settled.reduce((sum,p)=>sum+Math.abs(Number(p.actual_total)-Number(p.projected_total)),0)/settled.length : null;
      const settledMatchCount = new Set(settled.map(p=>String(p.match_id || p.prediction_id || ""))).size;
      const modelVersions = [...new Set(rows.map(p=>String(p.model_version || "NEZNÁMY")))].sort();
      const latestSettlement = settled.map(p=>Date.parse(p.settled_at || "")).filter(Number.isFinite).sort((a,b)=>b-a)[0];
      if (performanceContent) {
        performanceContent.replaceChildren();
        const stats=[
          ["Uzamknuté projekcie",open.length],
          ["Vyhodnotené projekcie",settled.length],
          ["Vyhodnotené zápasy",settledMatchCount],
          ["Priemerná absolútna chyba",mae===null?"—":mae.toFixed(1)+" b."],
          ["Aktívne verzie modelu",modelVersions.join(" / ") || "—"],
          ["Posledné vyhodnotenie",latestSettlement?new Date(latestSettlement).toLocaleString("sk-SK"):"—"]
        ];
        const grid=document.createElement("div");grid.style.cssText="display:grid;grid-template-columns:repeat(auto-fit,minmax(135px,1fr));gap:8px;margin:12px 0";
        stats.forEach(([label,value])=>{const cell=document.createElement("div");cell.style.cssText="background:#0d1929;border:1px solid #263b55;border-radius:9px;padding:11px";const v=document.createElement("div");v.textContent=String(value);v.style.cssText="font-size:19px;font-weight:900;color:#39e6a5";const l=document.createElement("div");l.textContent=label;l.style.cssText="font-size:10px;color:#a9bdd4;margin-top:5px";cell.append(v,l);grid.appendChild(cell);});
        performanceContent.appendChild(grid);
        const byMarket=new Map();
        settled.forEach(p=>{const key=p.market||"NEZNÁMY";if(!byMarket.has(key))byMarket.set(key,[]);byMarket.get(key).push(p);});
        const marketLabels={FULL_GAME:"CELÝ ZÁPAS",Q1:"1. ŠTVRTINA",Q2:"2. ŠTVRTINA",Q3:"3. ŠTVRTINA",Q4:"4. ŠTVRTINA"};
        const marketOrder=["FULL_GAME","Q1","Q2","Q3","Q4"];
        const marketStats=[...byMarket.entries()].map(([market,items])=>{
          const valid=items.filter(p=>Number.isFinite(Number(p.actual_total))&&Number.isFinite(Number(p.projected_total)));
          const absError=valid.reduce((sum,p)=>sum+Math.abs(Number(p.actual_total)-Number(p.projected_total)),0);
          const bias=valid.reduce((sum,p)=>sum+(Number(p.projected_total)-Number(p.actual_total)),0);
          const actual=valid.reduce((sum,p)=>sum+Number(p.actual_total),0);
          const sides={over:{win:0,loss:0,push:0},under:{win:0,loss:0,push:0}};
          items.forEach(p=>(p.lines||[]).forEach(line=>["over","under"].forEach(side=>{
            const result=String(line[side+"_result"]||"").toLowerCase();
            if(isEvaluationOddsInRange(line[side+"_probability"]) && sides[side][result]!==undefined)sides[side][result]++;
          })));
          const rate=x=>x.win+x.loss?x.win/(x.win+x.loss)*100:null;
          return {market,items,n:valid.length,mae:valid.length?absError/valid.length:null,bias:valid.length?bias/valid.length:null,avgActual:valid.length?actual/valid.length:null,over: sides.over,under:sides.under,overRate:rate(sides.over),underRate:rate(sides.under)};
        }).sort((a,b)=>{const ai=marketOrder.indexOf(a.market),bi=marketOrder.indexOf(b.market);return (ai<0?99:ai)-(bi<0?99:bi);});
        const marketTitle=document.createElement("div");
        marketTitle.textContent="🎯 RÝCHLA PRESNOSŤ · CELÝ ZÁPAS A ŠTVRTINY";
        marketTitle.style.cssText="font-size:12px;font-weight:900;color:#75dff2;margin:16px 0 5px";
        performanceContent.appendChild(marketTitle);
        const marketNote=document.createElement("p");
        marketNote.textContent="Nižšia MAE znamená menšiu priemernú chybu odhadu v bodoch. Porovnávaj vždy rovnaký trh; štvrtiny a celý zápas majú odlišné bodové rozpätia.";
        marketNote.style.cssText="font-size:9px;color:#a9bdd4;line-height:1.5;margin:3px 0 8px";
        performanceContent.appendChild(marketNote);
        const marketGrid=document.createElement("div");
        marketGrid.style.cssText="display:grid;grid-template-columns:repeat(auto-fit,minmax(125px,1fr));gap:7px";
        marketStats.forEach(item=>{
          const card=document.createElement("div");
          card.style.cssText="background:#10263a;border:1px solid #28718a;border-radius:9px;padding:9px";
          const name=document.createElement("div");
          name.textContent=marketLabels[item.market]||item.market;
          name.style.cssText="font-size:9px;font-weight:900;color:#c9e9f4";
          const value=document.createElement("div");
          value.textContent=item.mae===null?"—":item.mae.toFixed(2)+" b.";
          value.style.cssText="font-size:19px;font-weight:900;color:#75dff2;margin:5px 0 2px";
          const sample=document.createElement("div");
          sample.textContent="MAE · n="+item.n+" zápasov";
          sample.style.cssText="font-size:8px;color:#a9bdd4";
          const detail=document.createElement("div");
          detail.textContent="Priemer bodov "+(item.avgActual===null?"—":item.avgActual.toFixed(1))+" · bias "+(item.bias===null?"—":(item.bias>0?"+":"")+item.bias.toFixed(1))+" b.\nOVER "+(item.overRate===null?"—":item.overRate.toFixed(1)+"%")+" (n="+(item.over.win+item.over.loss)+") · UNDER "+(item.underRate===null?"—":item.underRate.toFixed(1)+"%")+" (n="+(item.under.win+item.under.loss)+")";
          detail.style.cssText="font-size:8px;color:#c5d5e7;line-height:1.55;white-space:pre-line;margin-top:5px";
          card.append(name,value,sample,detail);
          marketGrid.appendChild(card);
        });
        performanceContent.appendChild(marketGrid);

        // League-level overview: full-game scoring averages plus separate O/U line performance.
        const leagueOverview = new Map();
        const getLeague = name => {
          const key = name || "Liga neznáma";
          if (!leagueOverview.has(key)) leagueOverview.set(key,{league:key,matches:0,actual:0,projected:0,absError:0,over:{win:0,loss:0,push:0,pnl:0,n:0,probability:0,fairSum:0,minSum:0,priced:0},under:{win:0,loss:0,push:0,pnl:0,n:0,probability:0,fairSum:0,minSum:0,priced:0},periods:new Map()});
          return leagueOverview.get(key);
        };
        settled.forEach(p => {
          const g = getLeague(p.league);
          const market = p.market || "NEZNÁME";
          if (!g.periods.has(market)) g.periods.set(market,{market,n:0,actual:0,projected:0,absError:0,over:{win:0,loss:0,push:0,pnl:0,n:0,probability:0,fairSum:0,minSum:0,priced:0},under:{win:0,loss:0,push:0,pnl:0,n:0,probability:0,fairSum:0,minSum:0,priced:0}});
          const period = g.periods.get(market);
          const actual = Number(p.actual_total), projected = Number(p.projected_total);
          if (Number.isFinite(actual) && Number.isFinite(projected)) {
            period.n++; period.actual += actual; period.projected += projected; period.absError += Math.abs(actual-projected);
            if (market === "FULL_GAME") { g.matches++; g.actual += actual; g.projected += projected; g.absError += Math.abs(actual-projected); }
          }
          (p.lines || []).forEach(line => ["over","under"].forEach(side => {
            const result = String(line[side+"_result"] || "").toLowerCase();
            const probability = Number(line[side+"_probability"]);
            const x = g[side], px = period[side];
            if ((result !== "win" && result !== "loss" && result !== "push") || !isEvaluationOddsInRange(probability)) return;
            if (result === "win") { x.win++; px.win++; }
            else if (result === "loss") { x.loss++; px.loss++; }
            else { x.push++; px.push++; }
            x.n++; px.n++;
            if (Number.isFinite(probability) && probability > 0 && probability <= 1) {
              const fairOdds = 1 / probability, minOdds = 1.05 / probability;
              [x,px].forEach(stats => { stats.probability += probability; stats.fairSum += fairOdds; stats.minSum += minOdds; stats.priced++; });
              if (result === "win") { x.pnl += minOdds-1; px.pnl += minOdds-1; }
              if (result === "loss") { x.pnl -= 1; px.pnl -= 1; }
            }
          }));
        });
        const leagueTitle = document.createElement("div");
        leagueTitle.textContent = "🏆 PREHĽAD LÍG · PRIEMERNÉ BODY / PRESNOSŤ / OVER-UNDER";
        leagueTitle.style.cssText = "font-size:12px;font-weight:900;color:#39e6a5;margin:18px 0 7px";
        performanceContent.appendChild(leagueTitle);
        const leagueInfo = document.createElement("p");
        leagueInfo.textContent = "Priemer bodov a chyba modelu sú počítané iba z ukončených zápasov FULL GAME. Úspešnosť OVER/UNDER a ROI sumarizujú všetky vyhodnotené hranice a obdobia v danej lige; nejde o jediný tip na zápas.";
        leagueInfo.style.cssText = "font-size:9px;color:#a9bdd4;line-height:1.5;margin:4px 0 9px";
        performanceContent.appendChild(leagueInfo);
        const leagueGrid = document.createElement("div");
        leagueGrid.style.cssText = "display:grid;grid-template-columns:repeat(auto-fit,minmax(245px,1fr));gap:8px";
        const leaguePct = x => x.win+x.loss ? (x.win/(x.win+x.loss)*100).toFixed(1)+"%" : "—";
        const leagueSignal = g => {
          const n = g.over.n + g.under.n;
          const pnl = g.over.pnl + g.under.pnl;
          const roi = n ? pnl / n * 100 : null;
          const positive = n >= 10 && roi !== null && roi > 0;
          const negative = n >= 10 && roi !== null && roi < 0;
          return {n,roi,positive,negative,rank:positive?0:negative?2:1};
        };
        [...leagueOverview.values()].sort((a,b)=>{
          const x=leagueSignal(a),y=leagueSignal(b);
          return x.rank-y.rank || (x.positive ? y.roi-x.roi : x.negative ? x.roi-y.roi : y.n-x.n) || a.league.localeCompare(b.league,"sk");
        }).forEach(g => {
          const signal = leagueSignal(g);
          const card = document.createElement("details");
          card.style.cssText = "background:"+(signal.positive?"#0b2a25":signal.negative?"#2a1920":"#0d1929")+";border:1px solid "+(signal.positive?"#16845f":signal.negative?"#874052":"#30445c")+";border-left:4px solid "+(signal.positive?"#39e6a5":signal.negative?"#ff8b8b":"#f2c66d")+";border-radius:9px;padding:9px 10px";
          const summary = document.createElement("summary");
          const leagueBadge = signal.n < 10 ? "🟡 MALÁ VZORKA" : signal.positive ? "🟢 PLUSOVÉ ROI" : signal.negative ? "🔴 MÍNUSOVÉ ROI" : "⚪ NEUTRÁLNE";
          summary.textContent = flagOf(g.league)+" "+g.league+" · "+g.matches+" záp. · "+leagueBadge;
          summary.style.cssText = "cursor:pointer;font-size:11px;font-weight:900;color:"+(signal.positive?"#55f0b2":signal.negative?"#ff9b9b":signal.n<10?"#f2c66d":"#e7f0fb");
          card.appendChild(summary);
          const averages = document.createElement("div");
          averages.style.cssText = "display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;margin:10px 0";
          [["PRIEMER SKUTOČ.",g.matches?(g.actual/g.matches).toFixed(1):"—","#173329","#55f0b2"],["PRIEMER MODEL",g.matches?(g.projected/g.matches).toFixed(1):"—","#172b43","#75dff2"],["CHYBA MAE",g.matches?(g.absError/g.matches).toFixed(1):"—","#30291b","#f2c66d"]].forEach(([label,value,bg,fg])=>{
            const cell=document.createElement("div");cell.style.cssText="background:"+bg+";border:1px solid "+fg+"44;border-radius:8px;padding:9px 4px;text-align:center;min-width:0";
            const val=document.createElement("div");val.textContent=value;val.style.cssText="font-size:16px;font-weight:950;color:"+fg;
            const cap=document.createElement("div");cap.textContent=label;cap.style.cssText="font-size:7px;font-weight:900;letter-spacing:.2px;color:#c5d5e7;margin-top:4px";
            cell.append(val,cap);averages.appendChild(cell);
          });
          card.appendChild(averages);
          const signals=document.createElement("div");
          signals.style.cssText="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;border-top:1px solid #263b55;padding-top:8px";
          const sideLine=(label,x,color)=>{
            const roi=x.n?x.pnl/x.n*100:null, positive=roi!==null&&roi>0, negative=roi!==null&&roi<0;
            const box=document.createElement("div");
            box.style.cssText="min-width:0;background:"+(positive?"#10372b":negative?"#3a2028":"#17263a")+";border:1px solid "+(positive?"#16845f":negative?"#874052":"#354d69")+";border-radius:8px;padding:8px";
            const name=document.createElement("div");name.textContent=label;name.style.cssText="font-size:10px;font-weight:950;color:"+color;
            const rate=document.createElement("div");rate.textContent=leaguePct(x)+" úspešnosť";rate.style.cssText="font-size:12px;font-weight:900;color:#f1f6fc;margin-top:5px";
            const roiEl=document.createElement("div");roiEl.textContent="ROI @ MIN "+(roi===null?"—":(roi>=0?"+":"")+roi.toFixed(1)+"%");roiEl.style.cssText="font-size:12px;font-weight:950;color:"+(positive?"#55f0b2":negative?"#ff9b9b":"#c5d5e7")+";margin-top:3px";
            const sample=document.createElement("div");sample.textContent=x.win+" výh. · "+x.loss+" preh. · "+x.push+" vrat. · n="+x.n;sample.style.cssText="font-size:8px;color:#b9c9dc;margin-top:5px;line-height:1.5";
            const modelProb=document.createElement("div");modelProb.textContent="MODEL: "+(x.priced?(x.probability/x.priced*100).toFixed(1)+"% pravdep.":"—");modelProb.style.cssText="font-size:9px;font-weight:900;color:#dcecff;margin-top:6px";
            const modelOdds=document.createElement("div");modelOdds.textContent="FAIR "+(x.priced?(x.fairSum/x.priced).toFixed(2):"—")+" · MIN +5% "+(x.priced?(x.minSum/x.priced).toFixed(2):"—");modelOdds.style.cssText="font-size:9px;font-weight:950;color:#8ee9d0;margin-top:3px";
            box.append(name,rate,roiEl,sample,modelProb,modelOdds);return box;
          };
          signals.append(sideLine("▲ OVER",g.over,"#55f0b2"),sideLine("▼ UNDER",g.under,"#f2c66d"));
          card.appendChild(signals);
          const periodTitle=document.createElement("div");
          periodTitle.textContent="📊 VÝSLEDKY PODĽA OBDOBIA";
          periodTitle.style.cssText="font-size:10px;font-weight:950;color:#75dff2;margin:12px 0 5px;border-top:1px solid #263b55;padding-top:9px";
          card.appendChild(periodTitle);
          const periodOrder=["FULL_GAME","Q1","Q2","Q3","Q4"];
          const periodName=m=>m==="FULL_GAME"?"CELÝ ZÁPAS":m==="Q1"?"1. ŠTVRTINA":m==="Q2"?"2. ŠTVRTINA":m==="Q3"?"3. ŠTVRTINA":m==="Q4"?"4. ŠTVRTINA":m;
          [...g.periods.values()].sort((a,b)=>(periodOrder.indexOf(a.market)<0?99:periodOrder.indexOf(a.market))-(periodOrder.indexOf(b.market)<0?99:periodOrder.indexOf(b.market))).forEach(p=>{
            const row=document.createElement("div");
            row.style.cssText="background:#101f32;border:1px solid #2b4059;border-radius:8px;padding:8px;margin-top:6px";
            const avg=p.n?(p.actual/p.n).toFixed(1):"—",model=p.n?(p.projected/p.n).toFixed(1):"—",err=p.n?(p.absError/p.n).toFixed(1):"—";
            const rate=x=>x.win+x.loss?(x.win/(x.win+x.loss)*100).toFixed(1)+"%":"—";
            const roi=x=>x.n?(x.pnl/x.n*100):null;
            const header=document.createElement("div");
            header.textContent=periodName(p.market)+" · "+p.n+" zápasov";
            header.style.cssText="font-size:9px;font-weight:950;color:#e7f0fb;margin-bottom:6px";
            const metrics=document.createElement("div");
            metrics.textContent="BODY SKUTOČNÉ "+avg+" · MODEL "+model+" · MAE "+err;
            metrics.style.cssText="font-size:8px;font-weight:800;color:#9fc5df;padding:5px 6px;background:#172b43;border-radius:5px";
            const sides=document.createElement("div");
            sides.style.cssText="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:6px";
            [[ "OVER",p.over,"#55f0b2"],["UNDER",p.under,"#f2c66d"]].forEach(([label,x,color])=>{
              const tile=document.createElement("div");
              const value=roi(x),positive=value!==null&&value>0,negative=value!==null&&value<0;
              tile.style.cssText="background:"+(positive?"#10372b":negative?"#3a2028":"#17263a")+";border-radius:6px;padding:6px;min-width:0";
              const name=document.createElement("div");name.textContent=label;name.style.cssText="font-size:8px;font-weight:950;color:"+color;
              const hit=document.createElement("div");hit.textContent=rate(x)+" úspešnosť";hit.style.cssText="font-size:10px;font-weight:900;color:#f1f6fc;margin-top:3px";
              const roiText=document.createElement("div");roiText.textContent="ROI "+(value===null?"—":(value>=0?"+":"")+value.toFixed(1)+"%");roiText.style.cssText="font-size:9px;font-weight:950;color:"+(positive?"#55f0b2":negative?"#ff9b9b":"#c5d5e7")+";margin-top:3px";
              const count=document.createElement("div");count.textContent=x.win+"W / "+x.loss+"L / "+x.push+"P · n="+x.n;count.style.cssText="font-size:7px;color:#a9bdd4;margin-top:3px";
              const modelOdds=document.createElement("div");modelOdds.textContent="MODEL "+(x.priced?(x.probability/x.priced*100).toFixed(1)+"%":"—")+" · FAIR "+(x.priced?(x.fairSum/x.priced).toFixed(2):"—")+" · MIN "+(x.priced?(x.minSum/x.priced).toFixed(2):"—");modelOdds.style.cssText="font-size:7px;font-weight:900;color:#8ee9d0;margin-top:4px;line-height:1.5";
              tile.append(name,hit,roiText,count,modelOdds);sides.appendChild(tile);
            });
            row.append(header,metrics,sides);
            const boundaryTitle=document.createElement("div");
            boundaryTitle.textContent="PRESNOSŤ HRANÍC · FAIR 1,40–2,10";
            boundaryTitle.style.cssText="font-size:8px;font-weight:950;color:#75dff2;margin:9px 0 5px";
            row.appendChild(boundaryTitle);
            const boundaryMap=new Map();
            settled.filter(match=>(match.league||"Liga neznáma")===g.league&&(match.market||"NEZNÁME")===p.market).forEach(match=>(match.lines||[]).forEach(line=>{
              const lineValue=Number(line.line); if(!Number.isFinite(lineValue)) return;
              const key=String(line.line);
              if(!boundaryMap.has(key)) boundaryMap.set(key,{line:lineValue,over:{win:0,loss:0,push:0,pnl:0,n:0,fair:0,min:0},under:{win:0,loss:0,push:0,pnl:0,n:0,fair:0,min:0}});
              const target=boundaryMap.get(key);
              ["over","under"].forEach(side=>{
                const result=String(line[side+"_result"]||"").toLowerCase(), probability=Number(line[side+"_probability"]);
                if(!["win","loss","push"].includes(result)||!isEvaluationOddsInRange(probability)) return;
                const x=target[side], fair=1/probability, min=1.05/probability;
                x[result]++; x.n++; x.fair+=fair; x.min+=min;
                if(result==="win") x.pnl+=min-1; if(result==="loss") x.pnl-=1;
              });
            }));
            const boundarySignal=x=>({roi:x.n?x.pnl/x.n*100:null,rank:x.n<10?1:(x.pnl/x.n*100)>0?0:2});
            const boundaryRows=[...boundaryMap.values()].filter(item=>item.over.n||item.under.n).sort((a,b)=>{
              const ax=[boundarySignal(a.over),boundarySignal(a.under)].sort((x,y)=>x.rank-y.rank||((y.roi??-999)-(x.roi??-999)))[0];
              const bx=[boundarySignal(b.over),boundarySignal(b.under)].sort((x,y)=>x.rank-y.rank||((y.roi??-999)-(x.roi??-999)))[0];
              return ax.rank-bx.rank || (bx.roi??-999)-(ax.roi??-999) || Math.max(b.over.n,b.under.n)-Math.max(a.over.n,a.under.n) || a.line-b.line;
            });
            if(!boundaryRows.length){
              const emptyBoundary=document.createElement("div"); emptyBoundary.textContent="Zatiaľ bez vyhodnotených hraníc v pásme 1,40–2,10."; emptyBoundary.style.cssText="font-size:8px;color:#a9bdd4;padding:5px 0"; row.appendChild(emptyBoundary);
            } else boundaryRows.forEach(item=>{
              const lineRow=document.createElement("div"); lineRow.style.cssText="display:grid;grid-template-columns:42px 1fr 1fr;gap:4px;align-items:stretch;margin-top:4px";
              const lineName=document.createElement("div"); lineName.textContent=item.line.toFixed(1); lineName.style.cssText="display:flex;align-items:center;justify-content:center;background:#1a2c43;border:1px solid #354d69;border-radius:5px;font-size:9px;font-weight:950;color:#fff"; lineRow.appendChild(lineName);
              [["OVER",item.over,"#55f0b2"],["UNDER",item.under,"#f2c66d"]].forEach(([side,x,color])=>{
                const tile=document.createElement("div"), roi=x.n?x.pnl/x.n*100:null, rate=x.win+x.loss?x.win/(x.win+x.loss)*100:null, positive=x.n>=10&&roi!==null&&roi>0, negative=x.n>=10&&roi!==null&&roi<0, small=x.n>0&&x.n<10;
                tile.style.cssText="background:"+(positive?"#10372b":negative?"#3a2028":small?"#30291b":"#17263a")+";border:1px solid "+(positive?"#16845f":negative?"#874052":small?"#80652b":"#354d69")+";border-radius:5px;padding:5px;min-width:0";
                const name=document.createElement("div"); name.textContent=side; name.style.cssText="font-size:8px;font-weight:950;color:"+color;
                const hit=document.createElement("div"); hit.textContent=(rate===null?"—":rate.toFixed(1)+"%")+" · ROI "+(roi===null?"—":(roi>=0?"+":"")+roi.toFixed(1)+"%"); hit.style.cssText="font-size:8px;font-weight:900;color:"+(positive?"#55f0b2":negative?"#ff9b9b":small?"#f2c66d":"#e7f0fb");
                const sample=document.createElement("div"); sample.textContent=(small?"MALÁ VZORKA · ":"")+"W/L/P "+x.win+"/"+x.loss+"/"+x.push+" · n="+x.n+" · FAIR "+(x.n?(x.fair/x.n).toFixed(2):"—")+" · MIN "+(x.n?(x.min/x.n).toFixed(2):"—"); sample.style.cssText="font-size:7px;color:#a9bdd4;margin-top:3px";
                tile.append(name,hit,sample); lineRow.appendChild(tile);
              });
              row.appendChild(lineRow);
            });
            card.appendChild(row);
          });
          const verdict=document.createElement("div");
          verdict.textContent=signal.n<10
            ? "🟡 ZATIAĽ NEDOSTATOK TIPOV · "+signal.n+" vyhodnotených hraníc; liga sa ešte nedá spoľahlivo posúdiť."
            : signal.positive
              ? "🟢 KANDIDÁT NA ĎALŠIE SLEDOVANIE · ROI @ MIN +"+signal.roi.toFixed(1)+"% pri vzorke "+signal.n+" tipov. Nie je to garancia budúceho zisku."
              : signal.negative
                ? "🔴 ZATIAĽ NEVÝHODNÁ · ROI @ MIN "+signal.roi.toFixed(1)+"% pri vzorke "+signal.n+" tipov."
                : "⚪ BEZ JASNEJ VÝHODY · ROI @ MIN "+(signal.roi===null?"—":signal.roi.toFixed(1)+"%")+".";
          verdict.style.cssText="font-size:8px;font-weight:900;line-height:1.5;margin-top:8px;padding:6px 7px;border-radius:6px;background:"+(signal.positive?"#124b39":signal.negative?"#4a2430":"#263448")+";color:"+(signal.positive?"#55f0b2":signal.negative?"#ff9b9b":"#f2c66d");
          card.appendChild(verdict);
          leagueGrid.appendChild(card);
        });
        performanceContent.appendChild(leagueGrid);

        // Rýchly rebríček presnosti líg podľa MAE na ukončených FULL GAME zápasoch.
        const accuracyTitle=document.createElement("div");
        accuracyTitle.textContent="🏅 TOP PRESNOSŤ LÍG · NAJNIŽŠIA ODCHÝLKA MODELU";
        accuracyTitle.style.cssText="font-size:12px;font-weight:900;color:#75dff2;margin:18px 0 5px";
        performanceContent.appendChild(accuracyTitle);
        const accuracyNote=document.createElement("p");
        accuracyNote.textContent="Poradie podľa priemernej absolútnej chyby (MAE) medzi modelovým odhadom a skutočným súčtom bodov v CELÝCH ZÁPASOCH. Nižšie MAE = presnejší odhad. TOP rebríček zahŕňa iba ligy s aspoň 10 vyhodnotenými zápasmi; menšie vzorky sú označené osobitne.";
        accuracyNote.style.cssText="font-size:9px;color:#a9bdd4;line-height:1.5;margin:4px 0 9px";
        performanceContent.appendChild(accuracyNote);
        const accuracyGrid=document.createElement("div");
        accuracyGrid.style.cssText="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:7px";
        const accuracyEligible=[...leagueOverview.values()].filter(g=>g.matches>=10).sort((a,b)=>(a.absError/a.matches)-(b.absError/b.matches)).slice(0,5);
        if(!accuracyEligible.length){
          const empty=document.createElement("div");
          empty.textContent="Zatiaľ nie je liga s aspoň 10 vyhodnotenými celými zápasmi. Rebríček sa zobrazí po nazbieraní väčšej vzorky.";
          empty.style.cssText="font-size:10px;color:#f2c66d;background:#132238;border:1px solid #354d69;border-radius:8px;padding:10px";
          accuracyGrid.appendChild(empty);
        } else {
          accuracyEligible.forEach((g,index)=>{
            const mae=g.absError/g.matches;
            const item=document.createElement("div");
            item.style.cssText="background:#10263a;border:1px solid #28718a;border-left:4px solid #75dff2;border-radius:8px;padding:9px";
            const name=document.createElement("div");
            name.textContent=(index+1)+". "+flagOf(g.league)+" "+g.league;
            name.style.cssText="font-size:10px;font-weight:900;color:#e7f0fb;line-height:1.4";
            const value=document.createElement("div");
            value.textContent="MAE "+mae.toFixed(2)+" bodu";
            value.style.cssText="font-size:16px;font-weight:900;color:#75dff2;margin:5px 0 2px";
            const sample=document.createElement("div");
            sample.textContent="Vyhodnotené celé zápasy: n="+g.matches+" · priemer skóre "+(g.actual/g.matches).toFixed(1)+" b.";
            sample.style.cssText="font-size:8px;color:#a9bdd4;line-height:1.5";
            item.append(name,value,sample);
            accuracyGrid.appendChild(item);
          });
        }
        performanceContent.appendChild(accuracyGrid);
        const preliminary=[...leagueOverview.values()].filter(g=>g.matches>0&&g.matches<10).sort((a,b)=>(a.absError/a.matches)-(b.absError/b.matches)).slice(0,5);
        if(preliminary.length){
          const small=document.createElement("div");
          small.textContent="🟡 PREDbežné výsledky (vzorka pod 10 zápasov): "+preliminary.map(g=>flagOf(g.league)+" "+g.league+" · MAE "+(g.absError/g.matches).toFixed(2)+" · n="+g.matches).join("  |  ");
          small.style.cssText="font-size:8px;color:#f2c66d;line-height:1.6;margin-top:8px";
          performanceContent.appendChild(small);
        }

        const lineGroups = new Map();
        const newSide = () => ({win:0,loss:0,push:0,probability:0,fair:0,min:0,priced:0,pnl:0});
        const addResult = (stats,line,side) => {
          const result = String(line[side+"_result"] || "").toLowerCase();
          const probability = Number(line[side+"_probability"]);
          const fair = Number(line[side+"_fair_odds"]);
          if (!isEvaluationOddsInRange(probability)) return;
          if (result === "win") stats.win++;
          else if (result === "loss") stats.loss++;
          else if (result === "push") stats.push++;
          else return;
          if (Number.isFinite(probability) && probability > 0 && probability <= 1) {
            const minOdds = 1.05 / probability;
            stats.probability += probability;
            stats.fair += Number.isFinite(fair) && fair > 1 ? fair : 1 / probability;
            stats.min += minOdds;
            stats.priced++;
            if (result === "win") stats.pnl += minOdds - 1;
            if (result === "loss") stats.pnl -= 1;
          }
        };
        settled.forEach(p => (p.lines || []).forEach(line => {
          const key = [p.league || "Liga neznáma",p.market,line.line].join("|");
          if (!lineGroups.has(key)) lineGroups.set(key,{league:p.league || "Liga neznáma",market:p.market,line:line.line,over:newSide(),under:newSide()});
          const g = lineGroups.get(key);
          addResult(g.over,line,"over");
          addResult(g.under,line,"under");
        }));
        const lineTitle = document.createElement("div");
        lineTitle.textContent = "🎯 VÝHODNOSŤ KAŽDEJ HRANICE · OVER VS UNDER · KURZY / ROI";
        lineTitle.style.cssText = "font-size:12px;font-weight:900;color:#39e6a5;margin:18px 0 7px";
        performanceContent.appendChild(lineTitle);
        const oddsNote = document.createElement("p");
        oddsNote.textContent = "FILTER VYHODNOTENIA: FAIR modelový kurz 1,40–2,10 vrátane. Do úspešnosti, ROI, ligových O/U štatistík a rebríčka hraníc vstupujú iba tipy v tomto pásme. MAE presnosti bodového odhadu ostáva počítaná zo všetkých vyhodnotených zápasov. FAIR = férový modelový kurz; MIN +5% = 1,05 ÷ pravdepodobnosť. ROI je simulácia pri MIN kurzoch, nie skutočný bookmakerový ROI.";
        oddsNote.style.cssText = "font-size:10px;color:#a9bdd4;line-height:1.55;margin:5px 0 10px";
        performanceContent.appendChild(oddsNote);
        if (lineGroups.size) {
          const quickTitle=document.createElement("div");
          quickTitle.textContent="⭐ RÝCHLY VÝBER · NAJSILNEJŠIE OVER / UNDER HRANICE";
          quickTitle.style.cssText="font-size:11px;font-weight:900;color:#f2c66d;margin:12px 0 7px";
          performanceContent.appendChild(quickTitle);
          const quickNote=document.createElement("p");
          quickNote.textContent="Zobrazuje kladné simulované ROI z tipov s platnou modelovou pravdepodobnosťou (min. 10). Poradie uprednostňuje väčšiu vzorku a až potom ROI: 50+ silnejšia, 20–49 stredná, 10–19 malá. Nejde o záruku budúceho výsledku.";
          quickNote.style.cssText="font-size:9px;color:#a9bdd4;line-height:1.5;margin:3px 0 8px";
          performanceContent.appendChild(quickNote);
          const controls=document.createElement("div");
          controls.style.cssText="display:grid;grid-template-columns:1fr 1fr;gap:7px;margin-bottom:8px";
          const marketSelect=document.createElement("select");
          marketSelect.style.cssText="min-width:0;background:#14243a;color:#e7f0fb;border:1px solid #38536e;border-radius:8px;padding:9px;font-size:10px";
          [["ALL","Všetky obdobia"],["FULL_GAME","Celý zápas"],["Q1","1. štvrtina"],["Q2","2. štvrtina"],["Q3","3. štvrtina"],["Q4","4. štvrtina"]].forEach(([value,label])=>{const option=document.createElement("option");option.value=value;option.textContent=label;marketSelect.appendChild(option);});
          const sideSelect=document.createElement("select");
          sideSelect.style.cssText=marketSelect.style.cssText;
          [["ALL","OVER aj UNDER"],["over","Iba OVER"],["under","Iba UNDER"]].forEach(([value,label])=>{const option=document.createElement("option");option.value=value;option.textContent=label;sideSelect.appendChild(option);});
          controls.append(marketSelect,sideSelect);
          performanceContent.appendChild(controls);
          const quickList=document.createElement("div");
          quickList.style.cssText="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:7px";
          performanceContent.appendChild(quickList);
          const marketNames={FULL_GAME:"CELÝ ZÁPAS",Q1:"1. ŠTVRTINA",Q2:"2. ŠTVRTINA",Q3:"3. ŠTVRTINA",Q4:"4. ŠTVRTINA"};
          const candidates=[];
          [...lineGroups.values()].forEach(g=>["over","under"].forEach(side=>{
            const x=g[side],n=x.priced,roi=n?x.pnl/n*100:null;
            const sampleTier=n>=50?"SILNEJŠIA VZORKA":n>=20?"STREDNÁ VZORKA":"MALÁ VZORKA";
            if(n>=10&&roi!==null&&roi>0)candidates.push({league:g.league,market:g.market,line:g.line,side,x,n,roi,sampleTier,hit:x.win+x.loss?x.win/(x.win+x.loss)*100:0});
          }));
          const renderQuick=()=>{
            quickList.replaceChildren();
            const chosen=candidates.filter(c=>(marketSelect.value==="ALL"||c.market===marketSelect.value)&&(sideSelect.value==="ALL"||c.side===sideSelect.value)).sort((a,b)=>(b.n>=50?2:b.n>=20?1:0)-(a.n>=50?2:a.n>=20?1:0)||b.roi-a.roi||b.n-a.n).slice(0,8);
            if(!chosen.length){const empty=document.createElement("div");empty.textContent="Zatiaľ nie sú kladné hranice s minimálne 10 vyhodnotenými tipmi pre tento filter.";empty.style.cssText="grid-column:1/-1;background:#132238;border:1px solid #354d69;border-radius:8px;padding:10px;color:#f2c66d;font-size:10px";quickList.appendChild(empty);return;}
            chosen.forEach((c,index)=>{
              const card=document.createElement("div");
              card.style.cssText="background:#0b2a25;border:1px solid #16845f;border-left:4px solid #39e6a5;border-radius:9px;padding:9px";
              const name=document.createElement("div");
              name.textContent=(index+1)+". "+flagOf(c.league)+" "+c.league;
              name.style.cssText="font-size:10px;font-weight:900;color:#e7f0fb;line-height:1.4";
              const market=document.createElement("div");
              market.textContent=(marketNames[c.market]||c.market)+" · "+(c.side==="over"?"▲ OVER ":"▼ UNDER ")+c.line;
              market.style.cssText="font-size:10px;font-weight:900;color:#55f0b2;margin:5px 0";
              const roi=document.createElement("div");
              roi.textContent="ROI @ MIN "+(c.roi>=0?"+":"")+c.roi.toFixed(1)+"%";
              roi.style.cssText="font-size:17px;font-weight:950;color:#55f0b2";
              const confidence=document.createElement("div");
              confidence.textContent=c.sampleTier;
              confidence.style.cssText="display:inline-block;margin-top:5px;padding:3px 6px;border-radius:5px;background:"+(c.n>=50?"#145b45":c.n>=20?"#66501c":"#59431d")+";color:"+(c.n>=50?"#a8f5d6":"#ffe1a0")+";font-size:8px;font-weight:900;letter-spacing:.25px";
              const detail=document.createElement("div");
              detail.textContent="Úspešnosť "+c.hit.toFixed(1)+"% · n="+c.n+" · P/L "+(c.x.pnl>=0?"+":"")+c.x.pnl.toFixed(2)+" u";
              detail.style.cssText="font-size:8px;color:#bcebd7;margin-top:5px;line-height:1.5";
              card.append(name,market,roi,confidence,detail);quickList.appendChild(card);
            });
          };
          marketSelect.addEventListener("change",renderQuick);
          sideSelect.addEventListener("change",renderQuick);
          renderQuick();
        }
        if (!lineGroups.size) {
          const empty = document.createElement("p");
          empty.textContent = "Kurzové vyhodnotenie hraníc sa zobrazí po uzavretí prvých predikcií.";
          empty.style.cssText = "font-size:10px;color:#8296ad";
          performanceContent.appendChild(empty);
        } else {
          const leagues = new Map();
          [...lineGroups.values()].forEach(g => {
            if (!leagues.has(g.league)) leagues.set(g.league,[]);
            leagues.get(g.league).push(g);
          });
          const hitRate = x => x.win + x.loss ? (x.win / (x.win + x.loss) * 100).toFixed(1) + "%" : "—";
          const average = (sum,n) => n ? (sum/n).toFixed(2) : "—";
          const makeSideCard = (label,x,color) => {
            const n = x.win + x.loss;
            const total = n + x.push;
            const roi = total ? x.pnl / total * 100 : null;
            const positive = roi !== null && roi > 0;
            const negative = roi !== null && roi < 0;
            const card = document.createElement("div");
            card.style.cssText = "min-width:0;background:"+(positive?"#0b2a25":negative?"#2a1920":"#101d2d")+";border:1px solid "+(positive?"#16845f":negative?"#874052":"#30445c")+";border-left:3px solid "+(positive?"#39e6a5":negative?"#ff8b8b":color)+";border-radius:8px;padding:9px";
            const title = document.createElement("div");
            title.textContent = label;
            title.style.cssText = "font-size:10px;font-weight:900;color:"+color+";margin-bottom:6px";
            const stats = document.createElement("div");
            stats.style.cssText = "font-size:9px;color:#d4e0ee;line-height:1.7;white-space:pre-line";
            stats.textContent = "Úspešnosť "+hitRate(x)+" · "+x.win+" výh. / "+x.loss+" preh. / "+x.push+" vrat. · n="+total+
              "\nP(model) "+(x.priced?(x.probability/x.priced*100).toFixed(1)+"%":"—")+
              "\nFAIR "+average(x.fair,x.priced)+" · MIN +5% "+average(x.min,x.priced);
            const roiLine = document.createElement("div");
            roiLine.textContent = "ROI @ MIN "+(roi === null ? "—" : (roi >= 0 ? "+" : "")+roi.toFixed(1)+"%")+
              " · P/L "+(x.pnl >= 0 ? "+" : "")+x.pnl.toFixed(2)+" u";
            roiLine.style.cssText = "font-size:11px;font-weight:900;margin-top:7px;padding:6px 7px;border-radius:6px;background:"+(positive?"#124b39":negative?"#4a2430":"#1a2a3d")+";color:"+(positive?"#55f0b2":negative?"#ff9b9b":"#b9c9dc");
            card.append(title,stats,roiLine);
            const status = document.createElement("div");
            status.textContent = total < 10 ? "⚠ MALÁ VZORKA · zatiaľ nehodnotiť ako stabilnú výhodu" : positive ? "✓ KLADNÉ ROI · pozitívny výsledok simulácie" : negative ? "ROI ZÁPORNE · zatiaľ nevýhodné" : "ROI NEUTRÁLNE";
            status.style.cssText = "font-size:8px;font-weight:800;margin-top:6px;color:"+(total<10?"#f2c66d":positive?"#55f0b2":negative?"#ff9b9b":"#a9bdd4");
            card.appendChild(status);
            return card;
          };
          [...leagues.entries()].sort((a,b) => a[0].localeCompare(b[0],"sk")).forEach(([league,groups]) => {
            const details = document.createElement("details");
            details.style.cssText = "background:#0d1929;border:1px solid #263b55;border-radius:8px;padding:9px 10px;margin:8px 0";
            details.open = leagues.size === 1;
            const summary = document.createElement("summary");
            summary.textContent = flagOf(league)+" "+league+" · "+groups.length+" hraníc";
            summary.style.cssText = "cursor:pointer;font-size:11px;font-weight:900;color:#e7f0fb";
            details.appendChild(summary);
            groups.sort((a,b) => a.market.localeCompare(b.market) || Number(a.line)-Number(b.line));
            groups.forEach(g => {
              const row = document.createElement("div");
              row.style.cssText = "display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:7px;padding:8px 0;border-top:1px solid #263b55";
              const heading = document.createElement("div");
              heading.style.cssText = "grid-column:1/-1;font-size:10px;font-weight:900;color:#75dff2";
              const marketName = g.market === "FULL_GAME" ? "CELÝ ZÁPAS" : g.market === "Q1" ? "1. ŠTVRTINA" : g.market === "Q2" ? "2. ŠTVRTINA" : g.market === "Q3" ? "3. ŠTVRTINA" : g.market === "Q4" ? "4. ŠTVRTINA" : g.market;
              heading.textContent = marketName+" · HRANICA "+g.line;
              row.append(heading,makeSideCard("▲ OVER",g.over,"#39e6a5"),makeSideCard("▼ UNDER",g.under,"#f2c66d"));
              details.appendChild(row);
            });
            performanceContent.appendChild(details);
          });
        }

        // Detailné vyhodnotenie: priraď uzavreté predikcie ku skutočnému Flashscore výsledku zápasu.
        let flashArchiveMatches = [];
        try {
          const archiveResponse = await fetch(ARCHIVE_URL + "?t=" + Date.now(), { cache: "no-store" });
          if (archiveResponse.ok) {
            const archiveJson = await archiveResponse.json();
            flashArchiveMatches = Array.isArray(archiveJson.matches) ? archiveJson.matches : [];
          }
        } catch (_) {}
        const settledByMatch = new Map();
        settled.forEach(p => {
          const key = String(p.match_id || p.prediction_id || "");
          if (!settledByMatch.has(key)) settledByMatch.set(key, []);
          settledByMatch.get(key).push(p);
        });
        const detailPanel = document.createElement("details");
        detailPanel.style.cssText = "background:#101b2b;border:1px solid #354d69;border-radius:10px;padding:10px;margin:18px 0 8px";
        const detailSummary = document.createElement("summary");
        detailSummary.textContent = "📋 KONKRÉTNE VYHODNOTENÉ ZÁPASY · SKUTOČNÉ SKÓRE · " + settledByMatch.size + " zápasov";
        detailSummary.style.cssText = "cursor:pointer;font-size:11px;font-weight:900;color:#39e6a5;line-height:1.5";
        const detailBody = document.createElement("div");
        detailBody.style.cssText = "padding-top:6px";
        detailPanel.append(detailSummary, detailBody);
        performanceContent.appendChild(detailPanel);
        let detailRendered = false;
        detailPanel.addEventListener("toggle", () => {
          if (!detailPanel.open || detailRendered) return;
          detailRendered = true;
        [...settledByMatch.entries()].sort((a,b) => {
          const ta = Date.parse(a[1][0]?.start_time || "");
          const tb = Date.parse(b[1][0]?.start_time || "");
          return tb - ta;
        }).forEach(([matchId, items]) => {
          const p = items[0];
          const archived = flashArchiveMatches.find(m => String(m.id || m.match_id || "") === matchId);
          const card = document.createElement("details");
          card.style.cssText = "background:#0d1929;border:1px solid #354d69;border-radius:9px;padding:9px 10px;margin:8px 0";
          const summary = document.createElement("summary");
          const score = archived && archived.home_score !== undefined && archived.away_score !== undefined
            ? " · KONEČNÉ " + archived.home_score + ":" + archived.away_score
            : "";
          summary.textContent = flagOf(p.league) + " " + p.home + " – " + p.away + score + " · " + items.length + " modelov";
          summary.style.cssText = "cursor:pointer;font-size:11px;font-weight:900;color:#e7f0fb;line-height:1.5";
          card.appendChild(summary);
          const meta = document.createElement("div");
          meta.textContent = p.league + " · " + (p.start_time ? new Date(p.start_time).toLocaleString("sk-SK") : "Dátum neznámy") +
            (archived ? " · Flashscore: " + (archived.stage || archived.status || "ukončený") : " · detail skóre v archíve zatiaľ chýba");
          meta.style.cssText = "font-size:9px;color:#8fa4bd;margin:6px 0";
          card.appendChild(meta);
          if (archived && Array.isArray(archived.periods) && archived.periods.length) {
            const periodLine = document.createElement("div");
            periodLine.textContent = "ŠTVRTINY: " + archived.periods.map((period, index) =>
              (period.name || ("Q" + (index + 1))) + " " + period.home + ":" + period.away +
              " (" + (Number(period.home) + Number(period.away)) + " b.)"
            ).join("  |  ");
            periodLine.style.cssText = "font-size:9px;color:#75dff2;line-height:1.6;margin:5px 0 8px";
            card.appendChild(periodLine);
          }
          items.sort((a,b) => a.market.localeCompare(b.market));
          items.forEach(item => {
            const marketName = item.market === "FULL_GAME" ? "CELÝ ZÁPAS" : item.market;
            const section = document.createElement("div");
            section.style.cssText = "border-top:1px solid #263b55;padding:7px 0";
            const actual = Number(item.actual_total);
            const projected = Number(item.projected_total);
            const head = document.createElement("div");
            head.textContent = marketName + " · odhad " + (Number.isFinite(projected) ? projected.toFixed(1) : "—") +
              " b. · SKUTOČNOSŤ " + (Number.isFinite(actual) ? actual : "—") + " b. · chyba " +
              (Number.isFinite(projected) && Number.isFinite(actual) ? Math.abs(actual - projected).toFixed(1) + " b." : "—");
            head.style.cssText = "font-size:10px;font-weight:900;color:#e7f0fb;margin-bottom:5px";
            section.appendChild(head);
            (item.lines || []).forEach(line => {
              const row = document.createElement("div");
              row.style.cssText = "display:grid;grid-template-columns:1fr 1fr;gap:5px;padding:6px 0;font-size:9px;border-top:1px solid #1d2c40";
              const resultLabel = value => {
                const v = String(value || "").toUpperCase();
                return v === "WIN" ? "VÝHRA" : v === "LOSS" ? "PREHRA" : v === "PUSH" ? "VRÁTENÉ" : "ČAKÁ";
              };
              const oddsText = side => {
                const probability = Number(line[side+"_probability"]);
                const fair = Number(line[side+"_fair_odds"]);
                if (!Number.isFinite(probability) || probability <= 0 || probability > 1) return "kurz —";
                return "P "+(probability*100).toFixed(1)+"% · FAIR "+(Number.isFinite(fair)&&fair>1?fair.toFixed(2):(1/probability).toFixed(2))+" · MIN "+(1.05/probability).toFixed(2);
              };
              const threshold = document.createElement("div");
              threshold.textContent = "HRANICA "+line.line+" · SKUTOČNOSŤ "+(line.actual_total ?? item.actual_total ?? "—")+" b.";
              threshold.style.cssText = "grid-column:1/-1;color:#c8d5e5;font-weight:900";
              const over = document.createElement("div");
              over.textContent = "▲ OVER · "+resultLabel(line.over_result)+"\n"+oddsText("over");
              over.style.cssText = "white-space:pre-line;line-height:1.6;color:"+(String(line.over_result).toUpperCase()==="WIN"?"#39e6a5":"#ff9b83");
              const under = document.createElement("div");
              under.textContent = "▼ UNDER · "+resultLabel(line.under_result)+"\n"+oddsText("under");
              under.style.cssText = "white-space:pre-line;line-height:1.6;color:"+(String(line.under_result).toUpperCase()==="WIN"?"#39e6a5":"#f2c66d");
              row.append(threshold,over,under);
              section.appendChild(row);
            });
            card.appendChild(section);
          });
          detailBody.appendChild(card);
        });
        });
        const note=document.createElement("p");note.textContent="Dôležité: Flashscore neposkytuje historické bookmakerové kurzy. FAIR a MIN sú modelové kurzy; ROI @ MIN je spätná simulácia pri 1 jednotke na tip, nie dôkaz skutočne dosiahnuteľného zisku. Push sa počíta ako vrátený vklad. Vzorky pod 10 tipov označujeme ako malé.";note.style.cssText="font-size:10px;color:#8296ad;line-height:1.5;margin-top:10px";performanceContent.appendChild(note);
      }
      predictorMeta.textContent = "Zdroj: Flashscore · Uzamknuté predzápasové projekcie: " + open.length +
        " · Vyhodnotené: " + settled.length + (mae===null ? "" : " · Priemerná chyba: " + mae.toFixed(1) + " b.");
      predictorList.replaceChildren();
      if (!rows.length) {
        predictorList.textContent = "Čakám na prvý úspešný beh Flashscore predzápasového modelu. Tipy sa ukladajú pred začiatkom zápasu a po uzamknutí sa nemenia.";
        syncLivePredictions();
        return;
      }
      const info=document.createElement("p");
      info.textContent="Modely používajú iba dokončené zápasy rovnakej ligy. FAIR je férový modelový kurz; MIN +5% je minimálny kurz potrebný na očakávanú hodnotu +5% (1,05 ÷ pravdepodobnosť). Bookmaker kurz nie je vo feede dostupný, preto sa skutočné EV zatiaľ nevypočítava.";
      info.style.cssText="font-size:11px;color:#a9bdd4;line-height:1.5;margin:8px 0 12px";
      predictorList.appendChild(info);
      const future = open.filter(p => {
        const start = Date.parse(p.start_time || "");
        return Number.isFinite(start) && start > Date.now();
      });
      const groups=new Map();
      future.forEach(p=>{if(!groups.has(p.match_id))groups.set(p.match_id,[]);groups.get(p.match_id).push(p);});
      const heading=document.createElement("div");
      heading.textContent="🔒 NAJBLIŽŠIE UZAMKNUTÉ PREMATCH ODHADY · "+groups.size+" zápasov";
      heading.style.cssText="font-size:12px;font-weight:900;color:#39e6a5;margin:12px 0 7px";
      predictorList.appendChild(heading);
      if(!groups.size){const empty=document.createElement("p");empty.textContent="Momentálne nie sú dostupné nové predzápasové projekcie s dostatočnou historickou vzorkou.";predictorList.appendChild(empty);}
      [...groups.values()].slice(0,20).forEach(items=>{
        const p=items[0], card=document.createElement("div");
        card.style.cssText="background:#0d1929;border:1px solid #354d69;border-radius:10px;padding:12px;margin:9px 0";
        const title=document.createElement("div");
        title.textContent=flagOf(p.league)+" "+p.league+" · "+p.home+" – "+p.away;
        title.style.cssText="font-size:12px;font-weight:800;color:#e7f0fb;line-height:1.45";
        const kick=document.createElement("div");
        kick.textContent="Začiatok: "+new Date(p.start_time).toLocaleString("sk-SK")+" · 🔒 uzamknuté "+new Date(p.locked_at).toLocaleString("sk-SK");
        kick.style.cssText="font-size:10px;color:#8fa4bd;margin:5px 0 9px";
        card.append(title,kick);
        items.sort((a,b)=>a.market==="FULL_GAME"?-1:b.market==="FULL_GAME"?1:a.market.localeCompare(b.market));
        items.forEach(m=>{
          const section=document.createElement("details");
          section.open=m.market==="FULL_GAME";
          section.style.cssText="border-top:1px solid #263b55;padding:8px 0 3px";
          const market=document.createElement("summary");
          market.textContent=(m.market==="FULL_GAME"?"CELÝ ZÁPAS":m.market==="Q1"?"1. ŠTVRTINA":m.market==="Q2"?"2. ŠTVRTINA":m.market==="Q3"?"3. ŠTVRTINA":m.market==="Q4"?"4. ŠTVRTINA":m.market)+" · "+m.projected_total.toFixed(1)+" b. · vzorka "+m.training_sample;
          market.style.cssText="font-size:11px;font-weight:900;color:#75dff2;padding:5px 2px;cursor:pointer";
          section.appendChild(market);
          const table=document.createElement("div");
          table.style.cssText="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px";
          (m.lines||[]).forEach(line=>{
            const cell=document.createElement("div");
            cell.style.cssText="background:#132238;border-radius:7px;padding:7px 5px;text-align:center;min-width:0";
            const l=document.createElement("div");l.textContent="Hranica "+line.line;l.style.cssText="font-size:10px;color:#c5d5e7;font-weight:800";
            const o=document.createElement("div");o.textContent="OVER · "+formatOddsTarget(line.over_probability,line.over_fair_odds);o.style.cssText="font-size:10px;color:#39e6a5;margin-top:5px;font-weight:800";
            const u=document.createElement("div");u.textContent="UNDER · "+formatOddsTarget(line.under_probability,line.under_fair_odds);u.style.cssText="font-size:10px;color:#f2c66d;margin-top:3px;font-weight:800";
            cell.append(l,o,u);table.appendChild(cell);
          });
          section.appendChild(table);card.appendChild(section);
        });
        predictorList.appendChild(card);
      });
      if(settled.length){
        const resultTitle=document.createElement("div");
        resultTitle.textContent="📊 VYHODNOTENÉ PREMATCH PROJEKCIE";
        resultTitle.style.cssText="font-size:12px;font-weight:900;color:#39e6a5;margin:16px 0 7px";
        predictorList.appendChild(resultTitle);
        settled.slice(0,20).forEach(p=>{
          const row=document.createElement("div");
          row.style.cssText="display:flex;justify-content:space-between;gap:8px;padding:7px 2px;border-bottom:1px solid #263b55;font-size:10px";
          const label=document.createElement("span");
          label.textContent=p.home+" – "+p.away+" · "+p.market;
          const value=document.createElement("strong");
          value.textContent="odhad "+Number(p.projected_total).toFixed(1)+" / výsledok "+p.actual_total+" · chyba "+Math.abs(Number(p.actual_total)-Number(p.projected_total)).toFixed(1);
          value.style.color=Math.abs(Number(p.actual_total)-Number(p.projected_total))<=5?"#39e6a5":"#f2c66d";
          row.append(label,value);predictorList.appendChild(row);
        });
      }
      // Predikcie sa často načítajú až po prvom LIVE renderi; prekresli karty, aby sa uzamknuté tipy zobrazili aj priamo pri zápase.
      if (latestLiveData) render(latestLiveData);
      else syncLivePredictions();
    } catch (error) {
      predictorMeta.textContent = "Predzápasový model čaká na prvý úspešný výpočet.";
      predictorList.textContent = "Predikcie zatiaľ nie sú dostupné: " + error.message;
      syncLivePredictions();
    }
  }
  async function load() {
    try { const r=await fetch(DATA_URL+"?t="+Date.now(),{cache:"no-store"}); if(!r.ok) throw new Error("HTTP "+r.status); render(await r.json()); }
    catch(e) { meta.textContent="Basketbalové dáta sa nepodarilo načítať."; list.textContent="Chyba načítania: "+e.message; }
  }
  load(); loadArchive(); loadPredictions(); setInterval(load,10000); setInterval(loadArchive,60000); setInterval(loadPredictions,30000);
})();