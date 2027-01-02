import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { ELEM_KEYS } from '../src/data/elements';
import { LEGEND_IDS, MYTHIC_IDS, ETERNAL_IDS, IMMORTAL_IDS } from '../src/data/specials';
import {
  auditRecipes,
  benchmarkTower,
  simulateBatch,
  type BatchSummary,
  type StrategyId,
} from '../src/sim/simulator';

const args = process.argv.slice(2);
const selfPath = fileURLToPath(import.meta.url);

// Worker mode for multi-core parallel execution
if (args[0] === '--worker') {
  const strat = args[1] as StrategyId;
  const runs = Number(args[2]);
  const seed = Number(args[3]);
  const diff = Number(args[4]);
  const res = simulateBatch(strat, runs, seed, { diff });
  process.stdout.write(JSON.stringify(res));
  process.exit(0);
}

const runsIdx = args.indexOf('--runs');
const runs = runsIdx >= 0 ? Number(args[runsIdx + 1]) : 80;
const masterRunsIdx = args.indexOf('--master-runs');
const masterRuns = masterRunsIdx >= 0 ? Number(args[masterRunsIdx + 1]) : Math.max(30, Math.floor(runs / 2));
const endlessRunsIdx = args.indexOf('--endless-runs');
const endlessRuns = endlessRunsIdx >= 0 ? Number(args[endlessRunsIdx + 1]) : 16;
const seedIdx = args.indexOf('--seed');
const baseSeed = seedIdx >= 0 ? Number(args[seedIdx + 1]) : 20270101;
const outIdx = args.indexOf('--out');
const outFile = outIdx >= 0 ? args[outIdx + 1] : null;
const includeEndless = !args.includes('--no-endless');

const t0 = performance.now();

function spawnWorker(j: { strat: StrategyId; runs: number; seed: number; diff: number }): Promise<BatchSummary> {
  return new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [selfPath, '--worker', j.strat, String(j.runs), String(j.seed), String(j.diff)],
      { stdio: ['ignore', 'pipe', 'pipe'] },
    );
    let out = '';
    let err = '';
    child.stdout.on('data', chunk => {
      out += String(chunk);
    });
    child.stderr.on('data', chunk => {
      err += String(chunk);
    });
    child.on('error', reject);
    child.on('close', code => {
      if (code !== 0) reject(new Error(`Worker failed for ${j.strat}: ${err}`));
      else resolve(JSON.parse(out) as BatchSummary);
    });
  });
}

async function runParallel(jobs: { strat: StrategyId; runs: number; seed: number; diff: number }[]): Promise<BatchSummary[]> {
  const concurrency = Math.max(1, Math.min(os.cpus().length, 4));
  const results: BatchSummary[] = new Array(jobs.length);
  let nextIdx = 0;

  async function workerLoop() {
    while (nextIdx < jobs.length) {
      const idx = nextIdx++;
      results[idx] = await spawnWorker(jobs[idx]);
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => workerLoop()));
  return results;
}

const campaignStrats: StrategyId[] = [
  'casual_novice',
  'balanced_classic',
  'econ_greed',
  'gamble_risk2',
  'burst_crit',
  'ctrl_dot',
  'summon_air',
  'amber_exec',
  'aura_relic',
  'no_fuse_base',
  'no_maze_random',
];

const masterStrats: StrategyId[] = [
  'balanced_classic',
  'econ_greed',
  'gamble_risk2',
  'burst_crit',
  'ctrl_dot',
  'summon_air',
  'amber_exec',
  'aura_relic',
  'no_fuse_base',
];

const totalRuns = campaignStrats.length * runs + masterStrats.length * masterRuns + (includeEndless ? endlessRuns : 0);
console.log(`=== PRISM DOMINION 3D · BALANCE AUDIT (total=${totalRuns} runs across ${os.cpus().length} cores, seed=${baseSeed}) ===\n`);

// 1. Recipe Audit
const recAudit = auditRecipes();
console.log('--- 1. RECIPE AUDIT ---');
console.log('Exact duplicate recipes:', recAudit.exactDuplicates);
console.log('Same-element-set overlaps:', recAudit.sameElementSetOverlaps);
console.log('Element demand across 32 Legendaries:', recAudit.elementDemandInLegendaries);
console.log('Element Q2+ demand across 32 Legendaries:', recAudit.elementHighQDemand);

// 2. Tower Benchmarks (70 towers)
const baseQ0 = ELEM_KEYS.map(e => benchmarkTower(e, 0, baseSeed));
const baseQ3 = ELEM_KEYS.map(e => benchmarkTower(e, 3, baseSeed));
const legBench = LEGEND_IDS.map(id => benchmarkTower(id, 3, baseSeed)).sort((a, b) => b.kills - a.kills || b.bossDmg - a.bossDmg);
const mythBench = MYTHIC_IDS.map(id => benchmarkTower(id, 3, baseSeed)).sort((a, b) => b.kills - a.kills || b.bossDmg - a.bossDmg);
const etBench = [...ETERNAL_IDS, ...IMMORTAL_IDS].map(id => benchmarkTower(id, 3, baseSeed));

console.log('\n--- 2. BASE GEMS BENCHMARK (Q0 & Q3) ---');
console.table(baseQ0.map(r => ({ id: r.id, dps: r.sheetDps, swarm: r.swarmDmg, armor: r.armorDmg, fly: r.flyDmg, regen: r.regenDmg, boss: r.bossDmg, kills: r.kills })));
console.table(baseQ3.map(r => ({ id: r.id, dps: r.sheetDps, swarm: r.swarmDmg, armor: r.armorDmg, fly: r.flyDmg, regen: r.regenDmg, boss: r.bossDmg, kills: r.kills })));

console.log('\n--- 3. TOP & BOTTOM LEGENDARIES (32) ---');
console.table([...legBench.slice(0, 8), ...legBench.slice(-8)].map(r => ({ id: r.id, name: r.name, dps: r.sheetDps, swarm: r.swarmDmg, fly: r.flyDmg, boss: r.bossDmg, kills: r.kills, gold: r.goldEarned })));

console.log('\n--- 4. TOP & BOTTOM MYTHICS (22) ---');
console.table([...mythBench.slice(0, 8), ...mythBench.slice(-8)].map(r => ({ id: r.id, name: r.name, dps: r.sheetDps, swarm: r.swarmDmg, fly: r.flyDmg, boss: r.bossDmg, kills: r.kills, gold: r.goldEarned })));

console.log('\n--- 5. ETERNALS & IMMORTAL (6) ---');
console.table(etBench.map(r => ({ id: r.id, name: r.name, dps: r.sheetDps, swarm: r.swarmDmg, fly: r.flyDmg, boss: r.bossDmg, kills: r.kills })));

// 3. Parallel Monte Carlo Runs
const jobs: { strat: StrategyId; runs: number; seed: number; diff: number }[] = [
  ...campaignStrats.map(strat => ({ strat, runs, seed: baseSeed, diff: 1 })),
  ...masterStrats.map(strat => ({ strat, runs: masterRuns, seed: baseSeed + 99999, diff: 2 })),
  ...(includeEndless ? [{ strat: 'endless_push' as StrategyId, runs: endlessRuns, seed: baseSeed + 55555, diff: 1 }] : []),
];

const allRes = await runParallel(jobs);
const summaries = allRes.slice(0, campaignStrats.length);
const masterSummaries = allRes.slice(campaignStrats.length, campaignStrats.length + masterStrats.length);
const endlessSummary = includeEndless ? allRes[allRes.length - 1] : null;

console.log('\n--- 6. STANDARD DIFFICULTY (W1..W20) ---');
console.table(
  summaries.map(s => ({
    strategy: s.strategy,
    label: s.label,
    runs: s.runs,
    clearW20: `${(s.campaignClearRate * 100).toFixed(1)}%`,
    medW: s.medianFinalWave,
    minW: s.minFinalWave,
    avgDeathW: s.avgDeathWave ?? '-',
    avgLives: s.avgFinalLives,
    avgGold: s.avgEarnedGold,
    avgLeg: s.avgLeg,
    avgMyth: s.avgMyth,
    topTower: s.topDamageShareByKey[0] ? `${s.topDamageShareByKey[0].key}(${s.topDamageShareByKey[0].share}%)` : '-',
  })),
);

console.log('\n--- 7. MASTER DIFFICULTY (宗师, W1..W20) ---');
console.table(
  masterSummaries.map(s => ({
    strategy: s.strategy,
    runs: s.runs,
    clearW20: `${(s.campaignClearRate * 100).toFixed(1)}%`,
    medW: s.medianFinalWave,
    minW: s.minFinalWave,
    avgDeathW: s.avgDeathWave ?? '-',
    avgLives: s.avgFinalLives,
    avgGold: s.avgEarnedGold,
    avgLeg: s.avgLeg,
    avgMyth: s.avgMyth,
    topTower: s.topDamageShareByKey[0] ? `${s.topDamageShareByKey[0].key}(${s.topDamageShareByKey[0].share}%)` : '-',
  })),
);

if (endlessSummary) {
  console.log('\n--- 8. ENDLESS PUSH (W1..W50) ---');
  console.log(
    `Endless (${endlessSummary.runs} runs): W20=${(endlessSummary.campaignClearRate * 100).toFixed(1)}%, W50=${(endlessSummary.targetClearRate * 100).toFixed(1)}%, medW=${endlessSummary.medianFinalWave}, minW=${endlessSummary.minFinalWave}, maxW=${endlessSummary.maxFinalWave}, avgDeathW=${endlessSummary.avgDeathWave ?? '-'}, avgEt=${endlessSummary.avgEternal}, avgImm=${endlessSummary.avgImmortal}`,
  );
  console.table(
    endlessSummary.waveStats
      .filter(w => [1, 3, 5, 6, 10, 12, 15, 20, 25, 30, 35, 40, 45, 50].includes(w.wave))
      .map(w => ({
        W: w.wave,
        reach: w.reached,
        clear: `${((w.cleared / w.reached) * 100).toFixed(0)}%`,
        leakRuns: w.leakedRuns,
        lives: w.avgLives,
        gold: w.avgGold,
        dps: w.avgDps,
        miners: w.avgMiners,
        effLv: w.avgEffLv,
        leg: w.avgLeg,
        myth: w.avgMyth,
        et: w.avgEternal,
      })),
  );
}

console.log('\n--- 9. DEATH WAVE HISTOGRAMS ---');
for (const s of [...summaries, ...masterSummaries]) {
  if (Object.keys(s.deathWaveHistogram).length > 0) {
    console.log(`[diff=${s.diff}] ${s.strategy}:`, s.deathWaveHistogram);
  }
}

const elapsed = ((performance.now() - t0) / 1000).toFixed(2);
console.log(`\nTotal simulation time: ${elapsed}s`);

if (outFile) {
  fs.writeFileSync(
    outFile,
    JSON.stringify(
      {
        meta: { runs, masterRuns, endlessRuns, totalRuns, baseSeed, elapsedSec: Number(elapsed) },
        recAudit,
        baseQ0,
        baseQ3,
        legBench,
        mythBench,
        etBench,
        summaries,
        masterSummaries,
        endlessSummary,
      },
      null,
      2,
    ),
  );
  console.log(`Saved JSON report to ${outFile}`);
}
