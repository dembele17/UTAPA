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
    rules: ['端末を回し、役職と陣営ミッションを確認します。全員が知る1曲をリレー歌唱してください。', '採点を入力し、議論のあと秘密投票。最多得票者を処刑し、同票は1回だけ決選投票します。', 'ミッション達成で陣営各人+3 pt。人狼を1人でも処刑すれば市民、処刑できなければ人狼にさらに各人+3 pt。'],
  },
};

export const categories = {
  年代: ['1980年代', '1990年代', '2000年代', '2010年代', '2020年代'],
  ジャンル: ['J-POP', 'ロック', 'アニメソング', 'バラード', 'ダンス曲'],
  タイトル: ['色が入る曲', '数字が入る曲', '英語だけのタイトル', 'ひらがなが入る曲', '季節を含む曲'],
  アーティスト: ['ソロ', 'バンド', 'アイドル', 'ユニット', '海外アーティスト'],
  テーマ: ['恋', '友情', '旅', '夜', '応援'],
  思い出: ['学生時代', '初めて買った曲', '懐かしいドラマ', '家族と聴いた曲', 'ライブで聴いた曲'],
  チャレンジ: ['低音が魅力の曲', '早口の曲', '大サビがある曲', 'デュエット曲', 'リズムが難しい曲'],
  カスタム: [],
} as const;
export const categoryNames = Object.keys(categories) as [keyof typeof categories, ...(keyof typeof categories)[]];
export const metrics = ['score', 'scoop', 'kobushi', 'vibrato'] as const;
export type Metric = typeof metrics[number];
export const metricLabels = {score:'総合得点',scoop:'しゃくり回数',kobushi:'こぶし回数',vibrato:'ビブラート回数'};
export const thresholds = {
  EASY: {score:75_000,scoop:5,kobushi:2,vibrato:2},
  NORMAL: {score:85_000,scoop:10,kobushi:5,vibrato:5},
  HARD: {score:90_000,scoop:20,kobushi:10,vibrato:10},
};
export const difficulties = ['EASY','NORMAL','HARD','RANDOM'] as const;
export const teamColors = ['#a78bfa','#38bdf8','#fb7185','#fbbf24','#34d399','#f472b6'];
