// 最初から入っている配置ルールと、見本。
export const DEFAULT_RULES = `// どの譜面にも効く、共通の配置ルールです。
// 「error "出す文" for … when 条件」の形で書くと、条件に合う配置に印が付きます。
// error=エラー(赤) warn=注意(黄) info=お知らせ(青)　行の先頭に // を付けると、その行は休みます。

let 最短の間隔 = 60ms   // 同じ場所を続けて叩くときの、いちばん短い間隔
let 使える指 = 2        // 一度に使ってよい指の数

// 押す・はじく・離すのように、タイミングよく取るノーツか
fn 叩く(n) = n.press or n.flick or n.release

error "同じ場所に重なっています（{a.name}と{b.name}）"
  for a, b within 0ms
  when a.time == b.time and a.line == b.line
  when 叩く(a) and 叩く(b)
  when overlap(a, b) > 0.01

error "同じ場所の連打が速すぎます（間隔 {ms(b.time - a.time)}）"
  for a, b within 最短の間隔
  when b.time > a.time and b.time - a.time < 最短の間隔
  when a.line == b.line and 叩く(a) and 叩く(b)
  when overlap(a, b) > 0.01

error "押し続けるノーツの上に重なっています"
  for a, b within 0ms
  when a.hold and 叩く(b) and a.line == b.line
  when a.time < b.time < a.end and overlap(a, b) > 0.01
  mark b

warn "{a.name}の帯の上に、叩くノーツがあります"
  for a, b within 0ms
  when a.long and a.judged and not a.hold and a.line == b.line
  when 叩く(b) and a.time < b.time < a.end and overlap(a, b) > 0.01
  mark b

error "レーンからはみ出しています"
  for a
  when any(a.points, p => p.left < -0.01 or p.right > a.lanes + 0.01)

error "この仕様に無い種類「{a.type}」です"
  for a
  unless a.known

error "{a.name}が短すぎます（{ms(a.length)}）"
  for a
  when a.long and a.judged and a.length < 最短の間隔

error "幅が0なので、叩けません"
  for a
  when a.hasHead and a.width < 0.01 or a.long and a.hasTail and a.endWidth < 0.01

error "曲が終わった後にあります"
  for a
  when songEnd != none and a.time > songEnd

warn "仕様が変わる所を、またいでいます"
  for a
  when a.long
  for e in events
  when e.type == "spec" and a.time < e.time < a.end
  mark a

info "同時に{fingers(t)}本の指が必要です"
  for t in times
  when first(at(t)).lanes >= 10 and fingers(t) > 使える指
`;
export const SPEC_RULES = `// この仕様を使う譜面だけに効くルールです。共通のルールと一緒に調べます。

`;
/** 見本。[名前, 説明, 本文] */
export const SAMPLES = [
  ['細かすぎる刻み', '32分より細かい位置のノーツを見つける', `warn "{if grid(a.time) == none then "刻みに乗っていません" else str(grid(a.time)) + "分の位置です"}"
  for a
  when grid(a.time) == none or grid(a.time) > 32`],
  ['混みすぎ', '1秒の間に始まるノーツの数で調べる', `warn "1秒に{count(between(t, t + 1秒))}個あります"
  for t in times
  when count(between(t, t + 1秒), n => not n.guide) > 16`],
  ['急に遠くへ動く', '短い間に、離れた場所へ動く並び', `warn "{round(gap(a, b), 1)}レーン離れた所へ、{ms(b.time - a.time)}で動きます"
  for a, b within 1/4拍
  when b.time > a.time and count(at(a.time)) == 1 and count(at(b.time)) == 1
  when gap(a, b) >= 6 and b.time - a.time <= 1/4拍`],
  ['スライドの交差', '同時に流れるスライドの左右が入れ替わる所', `info "{a.name}どうしが交差しています"
  for a, b within 0ms
  when a.long and b.long and not a.guide and not b.guide
  when crosses(a, b)`],
  ['スライドの重なり', '同時に流れるスライドの帯が重なる所', `warn "帯が{round(maxOverlap(a, b), 1)}レーン重なっています"
  for a, b within 0ms
  when a.long and b.long and not a.guide and not b.guide
  when maxOverlap(a, b) > 0.05`],
  ['3つ以上の同時押し', '同じ瞬間に始まるノーツの数で調べる', `error "{count(at(t), n => n.press or n.flick)}個の同時押しです"
  for t in times
  when count(at(t), n => n.press or n.flick) >= 3`],
  ['同時押しの幅がそろっていない', '左右の幅の違いを見つける', `info "同時押しの幅が {a.width} と {b.width} です"
  for a, b within 0ms
  when a.time == b.time and a.tap and b.tap
  when a.width != b.width`],
  ['向きを決めていないフリック', 'はじく向きの付け忘れ', `info "はじく向きが決まっていません"
  for a
  when (a.flick or a.tailFlick) and a.dir == none`],
  ['続けて逆向きのフリック', '左右に振り回す並び', `info "すぐ後のフリックと、向きが反対です"
  for a
  when a.flick and a.dir != none
  let q = next(a, n => n.flick and n.dir != none)
  when q != none and q.time - a.time < 1/2拍 and abs(abs(q.dir - a.dir) - 180) < 30
  mark a, q`],
  ['ある小節だけ調べる', '範囲を決めて調べる', `error "サビは、幅を3以上にする決まりです"
  for a
  when bar(17) <= a.time < bar(33)
  when a.tap and a.width < 3`],
  ['難易度ごとの決まり', 'EASY ではフリックを使わない、など', `error "{difficulty}では、フリックを使いません"
  for a
  when difficulty == "EASY"
  when a.flick or a.tailFlick`],
  ['速すぎるソフラン', 'ノーツの所の流れる速さで調べる', `warn "ここの速さは {round(scroll(a.time, a.layer), 2)}倍です"
  for a
  when scroll(a.time, a.layer) > 3 or scroll(a.time, a.layer) < 0.25`],
  ['最初のノーツが早すぎる', '始まってすぐのノーツ', `warn "始まってから {round(a.time.sec, 1)}秒しかありません"
  for a
  when a.index == 1 and a.time < sec(1)`],
  ['長い休み', 'ノーツが来ない時間が長い所', `info "次のノーツまで {round((q.time - a.end).sec, 1)}秒あります"
  for a
  let q = next(a)
  when q != none and q.time - a.end > 8秒
  when count(holding(a.end)) == 0`],
  ['逆走を見せている間のノーツ', '逆走と重なって見づらい所', `info "逆走を見せている間にあります"
  for e in events
  when e.type == "reverse"
  for a in between(e.time, e.end)`],
  ['ノーツの合計', '譜面全体を1回だけ調べる', `info "全部で{count(notes)}個あります。{level}にしては少なめです"
  when count(notes) < 100`],
];
