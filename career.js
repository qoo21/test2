// プレイヤーの成績。レベルは遊んだ量、レートは上位の譜面のできばえ。どちらも、このゲームのために決めた簡単な計算。
export const TOP = 10;
/** 譜面のレベルの文字を数にする。「13+」は13.5。 */
export const levelNum = (v) => { const m = /(\d+(?:\.\d+)?)\s*(\+?)/.exec(String(v ?? '').normalize('NFKC')); return m ? +m[1] + (m[2] ? 0.5 : 0) : 0; };
/** 1譜面の点。レベル × 達成率 × 達成率。 */
export const ratePoint = (level, rate) => levelNum(level) * Math.max(0, Math.min(1, rate || 0)) ** 2;
/** L から次のレベルまでに要る経験値。 */
export const needFor = (L) => 80 + 20 * L;
/** 経験値 → { lv, into, need }。1回遊ぶと 60〜100 入る。 */
export function levelOf(exp) { let lv = 1, r = Math.max(0, exp || 0); while (r >= needFor(lv) && lv < 9999) { r -= needFor(lv); lv++; } return { lv, into: r, need: needFor(lv) }; }
/** 記録ぜんぶから成績を出す。best: 譜面のid → 自己ベスト(plays: 遊んだ回数、rate: 達成率) */
export function career({ songs, best }) {
  let exp = 0, plays = 0, cl = 0, fc = 0, ap = 0, n = 0; const all = [];
  for (const b of Object.values(best)) { if (!b) continue; const k = Math.max(1, b.plays || 1); plays += k; exp += k * (60 + 40 * Math.max(0, Math.min(1, b.rate || 0))); }
  for (const s of songs) for (const c of s.charts) { n++; const b = best[c.id]; if (!b) continue; if (b.cleared) cl++; if (b.fullCombo) fc++; if (b.allTop) ap++; all.push({ song: s, chart: c, rate: b.rate || 0, rank: b.rank, pt: ratePoint(c.level, b.rate) }); }
  all.sort((a, b) => b.pt - a.pt); const top = all.slice(0, TOP).filter((x) => x.pt > 0), rating = Math.floor((top.reduce((a, x) => a + x.pt, 0) / TOP) * 100 + 1e-6) / 100;
  return { ...levelOf(exp), exp, plays, n, cl, fc, ap, top, rating };
}
