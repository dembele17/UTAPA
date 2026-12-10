export const games = ['blackjack', 'prediction', 'wolf'] as const;
export type Game = typeof games[number];
export const gameInfo = {
  blackjack: {
    name: '採点ブラックジャック', english: 'BLACKJACK', color: '#a78bfa', min: 1,
    description: '21を狙え。攻めるか、止まるか。',
    rules: ['クラシックは得点の整数部分の一の位を足し、21を狙います。ターゲットは実得点を足します。', 'ラウンドの最後に秘密でHIT / STANDを選択。目標を超えるとBUST、ぴったりなら自動STANDです。', '目標以下で最も近い人・チームが勝利。同点も勝利、全員BUSTなら勝者なし。勝者は各人+10 pt。'],
  },
  prediction: {
    name: '採点予想', english: 'SCORE PREDICTION', color: '#38bdf8', min: 1,
    description: '歌う前に、スコアを読み切れ。',
    rules: ['選曲後、歌う前にスコアを小数第1位まで予想します。歌唱者・歌唱チームは参加を選べます。', '実得点との誤差が最小の人・チームが全員勝利し、各人+3 pt。予想に参加して負けた歌唱者・歌唱チームは各人−3 pt。', '1曲ごとに勝負し、次の歌唱者へ回します。'],
  },
  wolf: {
    name: 'カラオケ人狼', english: 'KARAOKE WEREWOLF', color: '#fb7185', min: 3,
    description: '歌に隠れた人狼を見破れ。',
    rules: ['端末を回し、役職と自分の陣営ミッションを確認します。全員が知る1曲をリレー歌唱してください。', '採点を入力し、議論のあと秘密投票。最多得票者を処刑し、同票は1回だけ決選投票します。', 'ミッションの達成結果は投票後に公開します。ミッション達成で陣営各人+3 pt。人狼を1人でも処刑すれば市民、処刑できなければ人狼にさらに各人+3 pt。'],
  },
};

// Each entry defines one drawn initial and its allowed voiced variants.
const titleInitials = {
  あ:'',い:'',う:'',え:'',お:'',
  か:'が',き:'ぎ',く:'ぐ',け:'げ',こ:'ご',
  さ:'ざ',し:'じ',す:'ず',せ:'ぜ',そ:'ぞ',
  た:'だ',ち:'ぢ',つ:'づ',て:'で',と:'ど',
  な:'',に:'',ぬ:'',ね:'',の:'',
  は:'ばぱ',ひ:'びぴ',ふ:'ぶぷ',へ:'べぺ',ほ:'ぼぽ',
  ま:'',み:'',む:'',め:'',も:'',
  や:'',ゆ:'',よ:'',
  ら:'',り:'',る:'',れ:'',ろ:'',わ:'',
} as const;
const initialPrompts = new Map(Object.entries(titleInitials).map(([initial,variants])=>[
  `「${initial}」から始まる曲`,variants,
]));

export function titleInitialHint(prompt:string) {
  const variants = initialPrompts.get(prompt);
  return variants ? `※${Array.from(variants,initial=>`「${initial}」`).join('')}から始まる曲もOK！` : undefined;
}

export const rouletteTitleRule = '頭文字は曲名の読み方で判定します。英語の曲名は一般的な日本語の読み方を使います。対応する濁点・半濁点も使えます。同じ行の別の文字は使えません。選曲の判定はプレイヤー同士で行います。';

export const categories = {
  年代: ['1980年代', '1990年代', '2000年代', '2010年代', '2020年代'],
  ジャンル: ['J-POP', 'K-POP', 'ロック', 'バラード', 'アニメソング', 'ボーカロイド', '洋楽', '演歌'],
  タイトル: [...initialPrompts.keys(), '英語だけのタイトル', '漢字だけのタイトル', 'ひらがなだけのタイトル', 'カタカナだけのタイトル', '数字が入るタイトル'],
  アーティスト: ['男性ソロ', '女性ソロ', '男性グループ', '女性グループ', '男女混合グループ', 'バンド', 'アイドル', '海外アーティスト'],
  テーマ: ['恋愛', '失恋', '友情', '青春', '卒業', '応援', '春', '夏', '秋', '冬', '盛り上がる曲', '切ない曲'],
  カスタム: [],
} as const;
export type Category = keyof typeof categories;
export const categoryNames = Object.keys(categories) as Category[];

export function rouletteDeckKey(category:Category, candidates:readonly string[]) {
  return JSON.stringify([category,[...candidates].sort()]);
}

export const metrics = ['score', 'scoop', 'kobushi', 'vibrato'] as const;
export type Metric = typeof metrics[number];
export const metricLabels = {score:'総合得点',scoop:'しゃくり回数',kobushi:'こぶし回数',vibrato:'ビブラート回数'};
export const opposedThresholds = {
  score:[75_000,80_000,85_000,90_000],
  scoop:[5,10,15,20],
  kobushi:[2,4,6,8],
  vibrato:[2,4,6,8],
} as const satisfies Record<Metric,readonly number[]>;

export const missionDifficulties = ['EASY','NORMAL','HARD'] as const;
export const difficulties = [...missionDifficulties,'RANDOM'] as const;
export const independentThresholds = {
  EASY:{
    gte:{score:75_000,scoop:5,kobushi:2,vibrato:2},
    lte:{score:90_000,scoop:20,kobushi:10,vibrato:10},
    range:{score:[70_000,90_000],scoop:[0,20],kobushi:[0,10],vibrato:[0,10]},
  },
  NORMAL:{
    gte:{score:80_000,scoop:10,kobushi:4,vibrato:5},
    lte:{score:85_000,scoop:10,kobushi:5,vibrato:5},
    range:{score:[75_000,85_000],scoop:[5,15],kobushi:[2,8],vibrato:[2,8]},
  },
  HARD:{
    gte:{score:85_000,scoop:15,kobushi:6,vibrato:8},
    lte:{score:80_000,scoop:5,kobushi:2,vibrato:2},
    range:{score:[80_000,85_000],scoop:[8,12],kobushi:[3,5],vibrato:[3,5]},
  },
} as const satisfies Record<typeof missionDifficulties[number],{
  gte:Record<Metric,number>;
  lte:Record<Metric,number>;
  range:Record<Metric,readonly [number,number]>;
}>;
export const teamColors = ['#a78bfa','#38bdf8','#fb7185','#fbbf24','#34d399','#f472b6'];
