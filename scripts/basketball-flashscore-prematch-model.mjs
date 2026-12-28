#!/usr/bin/env node
"use strict";

// Locked pre-match basketball projections. Only same-league matches completed
// before kickoff are used. No live score/statistics can change a projection.
import fs from "node:fs";
import path from "node:path";

const DATA = path.join(process.cwd(), "data");
const ARCHIVE = path.join(DATA, "basketball-flashscore-archive.json");
const CURRENT = path.join(DATA, "basketball-flashscore-current.json");
const OUTPUT = path.join(DATA, "basketball-flashscore-prematch-predictions.json");
const MIN_SAMPLE = 10;
const now = new Date();
const iso = d => new Date(d).toISOString();
const read = (file, fallback) => { try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return fallback; } };
const write = (file, value) => { const tmp=file+".tmp"; fs.writeFileSync(tmp,JSON.stringify(value,null,2)+"\n"); fs.renameSync(tmp,file); };
const leagueOf = m => String(m?.competition?.name || "Liga neznáma").trim();
const totalOf = m => {
  const h=Number(m?.home_score), a=Number(m?.away_score);
  return Number.isFinite(h)&&Number.isFinite(a)&&h+a>0?h+a:null;
};
const periodsOf = m => Array.isArray(m?.periods)?m.periods:[];
const periodTotal = (m,q) => {
  const p=periodsOf(m)[q], h=Number(p?.home), a=Number(p?.away);
  return Number.isFinite(h)&&Number.isFinite(a)?h+a:null;
};
function stats(values) {
  const n=values.length, mean=values.reduce((s,x)=>s+x,0)/n;
  const variance=values.reduce((s,x)=>s+(x-mean)**2,0)/Math.max(1,n-1);
  return {mean,sd:Math.max(Math.sqrt(variance),1),n};
}
function cdf(z) {
  const sign=z<0?-1:1, x=Math.abs(z)/Math.sqrt(2);
  const t=1/(1+0.3275911*x);
  const erf=1-(((((1.061405429*t-1.453152027)*t)+1.421413741)*t-0.284496736)*t+0.254829592)*t*Math.exp(-x*x);
  return 0.5*(1+sign*erf);
}
function marketProjection(values) {
  const s=stats(values);
  const anchor=Math.round(s.mean*2)/2;
  const offsets=[-5.5,-2.5,0.5,2.5,5.5];
  const lines=offsets.map(offset=>{
    const line=Math.round((anchor+offset)*2)/2;
    const over=Math.max(0.001,Math.min(0.999,1-cdf((line+0.5-s.mean)/s.sd)));
    const under=1-over;
    return {line,over_probability:Number(over.toFixed(4)),under_probability:Number(under.toFixed(4)),
      over_fair_odds:Number((1/over).toFixed(3)),under_fair_odds:Number((1/under).toFixed(3))};
  });
  return {projected_total:Number(s.mean.toFixed(2)),historical_sd:Number(s.sd.toFixed(2)),training_sample:s.n,lines};
}
function actualFor(match, market) {
  if(market==="FULL_GAME") return totalOf(match);
  const q=Number(market.slice(1))-1;
  return periodTotal(match,q);
}
function settle(existing, finishedById) {
  return existing.map(p=>{
    if(!finishedById.has(String(p.match_id))) return p;
    const match=finishedById.get(String(p.match_id));
    const actual=actualFor(match,p.market);
    if(actual===null) return p;
    const settledAt=p.settled_at || iso(now);
    const next={...p,actual_total:actual,settled_at:settledAt};
    next.absolute_error=Number(Math.abs(actual-Number(p.projected_total)).toFixed(2));
    // Per-line outcomes are model-evaluation results, not bookmaker bets.
    next.lines=(Array.isArray(p.lines)?p.lines:[]).map(line=>{
      const threshold=Number(line.line);
      if(!Number.isFinite(threshold)) return line;
      const outcome=actual===threshold?"PUSH":actual>threshold?"OVER_WON":"UNDER_WON";
      return {...line,actual_total:actual,
        over_result:outcome==="PUSH"?"PUSH":outcome==="OVER_WON"?"WIN":"LOSS",
        under_result:outcome==="PUSH"?"PUSH":outcome==="UNDER_WON"?"WIN":"LOSS",
        settled_at:line.settled_at || settledAt};
    });
    return next;
  });
}
function main() {
  const archive=read(ARCHIVE,{matches:[]}), current=read(CURRENT,{matches:[]});
  const history=Array.isArray(archive.matches)?archive.matches:[];
  const fixtures=Array.isArray(current.matches)?current.matches:[];
  const previous=read(OUTPUT,{sport:"basketball",source:"Flashscore",predictions:[]});
  const predictions=Array.isArray(previous.predictions)?previous.predictions:[];
  const byKey=new Map(predictions.map(p=>[p.prediction_id,p]));
  const finishedById=new Map(history.filter(m=>String(m.status).toLowerCase()==="finished").map(m=>[String(m.id),m]));
  const existingSettled=settle([...byKey.values()],finishedById);
  existingSettled.forEach(p=>byKey.set(p.prediction_id,p));

  let created=0, skippedSample=0, skippedStarted=0;
  const future=fixtures.filter(m=>m?.id&&Number.isFinite(Date.parse(m.start_time))&&Date.parse(m.start_time)>now.getTime())
    .sort((a,b)=>Date.parse(a.start_time)-Date.parse(b.start_time));
  for(const fixture of future) {
    const kickoff=Date.parse(fixture.start_time), league=leagueOf(fixture);
    const past=history.filter(m=>leagueOf(m)===league&&Date.parse(m.start_time)<kickoff&&totalOf(m)!==null);
    if(past.length<MIN_SAMPLE){skippedSample++;continue;}
    const markets=["FULL_GAME","Q1","Q2","Q3","Q4"];
    for(const market of markets) {
      const values=market==="FULL_GAME"?past.map(totalOf):past.filter(m=>periodsOf(m).length===4).map(m=>periodTotal(m,Number(market.slice(1))-1)).filter(v=>v!==null);
      if(values.length<MIN_SAMPLE){if(market!=="FULL_GAME")continue;skippedSample++;continue;}
      const predictionId=String(fixture.id)+":"+market;
      if(byKey.has(predictionId))continue;
      const model=marketProjection(values);
      byKey.set(predictionId,{
        prediction_id:predictionId,match_id:String(fixture.id),source:"Flashscore",model_version:"PREMATCH_2",
        league,home:fixture.home?.name||"Domáci",away:fixture.away?.name||"Hostia",
        start_time:fixture.start_time,created_at:iso(now),locked_at:iso(now),locked:true,
        market, ...model,actual_total:null,absolute_error:null,settled_at:null,
        note:"Predzápasový odhad uzamknutý pred začiatkom. Fair odds sú modelové; Flashscore neposkytol bookmaker odds ani market line."
      });
      created++;
    }
  }
  const all=[...byKey.values()].sort((a,b)=>String(b.start_time).localeCompare(String(a.start_time)));
  write(OUTPUT,{sport:"basketball",source:"Flashscore",model_version:"PREMATCH_2",updated_at:iso(now),
    policy:"locked-before-kickoff; same-league history only; permanent; live data never changes projections",
    min_training_sample:MIN_SAMPLE,prediction_count:all.length,created_this_run:created,
    settled_count:all.filter(p=>p.settled_at).length,predictions:all});
  console.log("BASKETBALL PREMATCH MODEL",JSON.stringify({future_fixtures:future.length,created,locked_total:all.length,
    settled:all.filter(p=>p.settled_at).length,skipped_insufficient_sample:skippedSample,markets:["FULL_GAME","Q1","Q2","Q3","Q4"],line_outcomes:"per-line OVER/UNDER WIN-LOSS-PUSH"}));
}
main();
