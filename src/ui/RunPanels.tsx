import { useEffect, useRef } from 'react';
import { coordLabel, fmtNum } from '../data/constants';
import { GUARDIANS } from '../sim/guardians';
import { gemStat, type GameState, type GemCell } from '../sim/state';
import {
  blessingIds, blessings, chooseBlessing, damageRows, evolve, isRelicBlessing, paths, pathIds, ruleFor,
  type Blessing,
} from '../sim/progression';
import { GemSvgIcon } from './icons';

type Props = { S: GameState; sync: () => void };
const colors = ['#ffda83', '#73e7ff', '#cdacff'];
const BLESSING_ICONS: Record<Blessing, string> = {
  power: '☀',
  haste: 'ϟ',
  reach: '✧',
  quarry: '⛏',
  hunter: '♛',
  harvest: '✦',
  ascetic: '⚖',
  labyrinth: '⛩',
  elem_wall: '◈',
  catalyst: '⚛',
  salvage: '♻',
  prism_echo: '⟡',
};

export function BlessingDraft({ S, sync }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog ref={ref} className="draft" aria-labelledby="draft-title" onCancel={e => e.preventDefault()}>
      <div className="text-[#ffe599] text-xs tracking-widest">第 {S.phase === 'VICTORY' ? 20 : S.wave - 1} 波已守住</div>
      <h2 id="draft-title" className="text-2xl font-bold mt-2">选择一项圣坛祝福</h2>
      <p className="text-xs text-[#b9c7e2] mt-2 mb-6">持续到本局结束 · 每次必含至少 1 件规则改写圣物</p>
      <div className="grid gap-3 sm:grid-cols-3">
        {S.run.offers.map((id, index) => {
          const relic = isRelicBlessing(id);
          return (
            <button
              key={id}
              style={{
                color: relic ? '#e6c2ff' : colors[index],
                borderColor: relic ? 'rgba(212,158,255,0.65)' : undefined,
              }}
              onClick={() => {
                if (chooseBlessing(S, id)) sync();
              }}
            >
              <span
                className="text-[10px] font-bold px-2 py-0.5 rounded-full"
                style={{
                  background: relic ? 'rgba(176,102,255,0.24)' : 'rgba(240,201,110,0.16)',
                  color: relic ? '#e8c4ff' : '#ffe599',
                }}
              >
                {relic ? '✦ 法则圣物' : '星辉祝福'}
              </span>
              <span aria-hidden="true" className="text-3xl">
                {BLESSING_ICONS[id]}
              </span>
              <strong className="text-lg">{blessings[id][0]}</strong>
              <span className="text-sm text-white leading-snug">{blessings[id][1]}</span>
              <span className="text-xs opacity-80">第 {S.run.ranks[id] + 1} 层</span>
            </button>
          );
        })}
      </div>
    </dialog>
  );
}

export function AutoMine({ S, sync }: Props) {
  const run = S.run;
  return (
    <div className="run-card">
      <div className="flex justify-between items-center mb-2">
        <b>自动采矿投资</b>
        <button type="button" aria-pressed={run.auto} className={'btn-ui ' + (run.auto ? 'btn-active' : '')}
          onClick={() => { run.auto = !run.auto; sync(); }}>
          {run.auto ? '已开启' : '已关闭'}
        </button>
      </div>
      <label className="flex justify-between items-center">保留灵金
        <input type="number" min="0" step="1" className="w-36 bg-[#090f20] text-[#ffdf90] border border-[#405375] rounded p-1 text-right"
          defaultValue={run.reserve} onChange={e => {
            const value = e.target.valueAsNumber;
            if (Number.isSafeInteger(value) && value >= 0) {
              run.reserve = value;
              sync();
            }
          }} onBlur={e => { e.target.value = String(run.reserve); }} />
      </label>
      <p>每波结算后，优先买每金币增产更多的一项，直到剩余预算不足。保留额只限制自动购买。</p>
      {run.lastBuy && <div className="text-[#79f2c8] mt-1">上次投资 · {run.lastBuy}</div>}
    </div>
  );
}

export function Evolution({ S, sync, g }: Props & { g: GemCell }) {
  if (g.cand) return null;
  if (g.path && paths[g.path])
    return (
      <b className="text-xs" style={{ color: paths[g.path][2] }}>
        ◆ {paths[g.path][0]} · {paths[g.path][1]}
      </b>
    );
  if (S.phase === 'COMBAT') return <span className="text-xs text-[#9aa7c4]">波次结束后可选择进化方向</span>;
  return (
    <div className="text-[11px] text-[#b7c5df]">
      晶塔进化 · 免费选一次，合成时继承主塔路线
      <div className="grid grid-cols-3 gap-1 mt-1">
        {pathIds.map(id => (
          <button key={id} className="btn-ui flex-col" style={{ color: paths[id][2] }}
            onClick={() => { if (evolve(S, g, id)) sync(); }}>
            {paths[id][0]}<small>{paths[id][1]}</small>
          </button>
        ))}
      </div>
    </div>
  );
}

export function RunIntel({ S, sync }: Props) {
  const rule = ruleFor(S);
  const active = blessingIds.filter(id => S.run.ranks[id]);
  const rows = damageRows(S);
  const guard = GUARDIANS[S.run.guardian];
  const rc = S.report.reactionCounts;
  return (
    <>
      <div className="run-card">
        <div className="flex items-center justify-between gap-2">
          <b>{S.endless ? '无尽法则 · ' + rule.name : '本局守护与圣物'}</b>
          <span
            className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#1b2744]"
            style={{ color: guard.col }}
            title={`${guard.perk} / ${guard.tradeoff}`}
          >
            {guard.icon} {guard.name}
          </span>
        </div>
        {S.run.guardian !== 'none' && (
          <div className="text-[10px] text-[#b9c7e2] mt-1 leading-snug">
            <span className="text-[#79f2c8]">增益：</span>{guard.perk}
            <br />
            <span className="text-[#ff9aa8]">代价：</span>{guard.tradeoff}
          </div>
        )}
        {S.endless && (
          <p>
            {rule.detail} · W{(Math.floor(S.wave / 25) + 1) * 25} 更替
          </p>
        )}
        <div className="flex flex-wrap gap-1 mt-1.5">
          {active.map((id) => {
            const relic = isRelicBlessing(id);
            return (
              <span
                key={id}
                className="rounded px-2 py-0.5 text-[11px]"
                style={{
                  background: relic ? '#2c1e4a' : '#222f50',
                  color: relic ? '#e6c2ff' : '#ffdf91',
                }}
                title={blessings[id][1]}
              >
                {BLESSING_ICONS[id]} {blessings[id][0]} ×{S.run.ranks[id]}
              </span>
            );
          })}
          {S.run.salvageSouls > 0 && (
            <span className="rounded bg-[#1a3330] px-2 py-0.5 text-[11px] text-[#79f2c8]">
              ♻ 借壳英魂 {S.run.salvageSouls} (+{Math.min(90, Math.floor(S.run.salvageSouls / 10) * 3 * Math.max(1, S.run.ranks.salvage))}%)
            </span>
          )}
          {S.run.contractWins > 0 && (
            <span className="rounded bg-[#2b1f42] px-2 py-0.5 text-[11px] text-[#e0b8ff]">
              📜 契约完成 ×{S.run.contractWins}
              {S.run.contractDmgBonus > 0 ? ` (战勋+${S.run.contractDmgBonus * 2}%伤)` : ''}
            </span>
          )}
          {!active.length && <span className="text-[#9aa7c4]">每守住 5 波，选择一项祝福或法则圣物</span>}
        </div>
      </div>
      <div className="run-card">
        <b>{S.report.wave ? 'W' + S.report.wave : '本波'} · 晶塔输出与元素反应</b>
        {S.report.wave > 0 && (
          <div className="mt-1 text-[#ffce87]">
            漏怪 {S.report.leaked} · 损失 {S.report.lost} 命（回血前）
          </div>
        )}
        <div className="text-[11px] text-[#8bddcc]">
          受援命中 {fmtNum(S.report.assists)} 次 · 神像/晶脉 +{fmtNum(S.report.extraGold)} 金
          <br />
          圣殿拦截 {S.report.blocked} 次 · 结算恢复 {S.report.healed} 命
          <br />
          <span
            className="text-[#e6c2ff]"
            title={`热寂碎裂 ${rc.shatter} · 瘟疫感电 ${rc.conduct} · 碎晶穿刺 ${rc.pierce} · 日食坍缩 ${rc.collapse}`}
          >
            元素反应 {fmtNum(S.report.reactions)} 次 · 反应伤 {fmtNum(S.report.reactionDmg)}
            {S.report.reactions > 0 && (
              <> ({rc.shatter}热/{rc.conduct}电/{rc.pierce}穿/{rc.collapse}塌)</>
            )}
          </span>
        </div>
        {S.report.support.size > 0 && (
          <details className="text-[11px] text-[#b0dce7]">
            <summary className="cursor-pointer">各光环覆盖的友塔命中次数</summary>
            <p>同一命中可由多座塔支援。计入覆盖次数，不计作额外伤害。</p>
            {rows
              .filter(({ g }) => S.report.support.has(g.id))
              .map(({ g }) => (
                <div key={g.id}>
                  {coordLabel(g.c)} {gemStat(S, g).name} · {fmtNum(S.report.support.get(g.id)!)}
                </div>
              ))}
          </details>
        )}
        <p>近 3 秒 DPS · 本波塔伤占比，含护盾，不含主动法术</p>
        {!rows.length && <p>晶塔命中敌人后显示数据</p>}
        <div className="max-h-56 overflow-y-auto mt-1">
          {rows.map(({ g, share, dps, damage }) => {
            const gone = S.cells[g.c] !== g;
            return (
              <button className="damage-row" key={g.id} disabled={gone} title={'本波伤害 ' + fmtNum(damage)}
                onClick={() => { S.selectedCell = g.c; sync(); }}>
                <GemSvgIcon elem={g.elem} specId={g.specId} size={16} />
                <span className="truncate">{coordLabel(g.c)} {gemStat(S, g).name}{gone && ' · 已离场'}</span>
                <strong>{fmtNum(Math.round(dps))}/s</strong>
                <span>{share.toFixed(1)}%</span>
                <i style={{ width: share + '%' }} />
              </button>
            );
          })}
        </div>
      </div>
    </>
  );
}

export function FormationPanel({ S }: { S: GameState }) {
  const { counts, types, lord, global } = S.field;
  const bonds = [
    ['红焰', counts.ruby || 0, 3, '火系伤害 +40%'],
    ['破冰', counts.sapphire || 0, 5, '控制抗性积累减慢 20%'],
    ['蔓延', counts.emerald || 0, 3, '中毒敌人阵亡后传毒'],
    ['紫电', counts.amethyst || 0, 4, '每轮额外弹射一次闪电'],
    ['五色', types, 5, '全塔伤害 +12%'],
    ['彩虹', types, 10, '全塔射程 +1、攻速 +20%'],
  ] as const;
  return (
    <section className="formation-panel">
      <header>
        <b>元素羁绊</b>
        <span>{lord ? '鸿蒙主宰 Lv.' + lord.level + ' · 再融 +10' : '仅计已留普通宝石'}</span>
      </header>
      <div>
        {bonds.map(([name, count, goal, desc]) => (
          <span key={name} title={desc} data-lit={count >= goal}>
            {name} {count}/{goal}
          </span>
        ))}
      </div>
      <details>
        <summary>羁绊与光环规则</summary>
        {bonds.map(([name, , goal, desc]) => (
          <p key={name}>
            {name} · {goal} {desc}
          </p>
        ))}
        <p>仅计已留普通宝石。五色、彩虹按不同种类统计。相同光环取前三座，依次为 100%、40%、15%。</p>
        <p>主塔每次再融升 10 级，依次解锁双目标、神舰强化、帝域、帝令和星冠。</p>
      </details>
      {!!global.soul && <p>灵魂圣殿 · {S.soulCd > 0 ? Math.ceil(S.soulCd) + 's 后充能' : '已就绪'}</p>}
    </section>
  );
}
