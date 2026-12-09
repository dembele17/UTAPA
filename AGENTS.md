# Codex 開発指示
このリポジトリにウタパ！を完成させる。REQUIREMENTS.md、DESIGN.md、TASKS.md を最初に読む。既存ファイルがあれば調査し、無関係な変更をしない。空ならNext.js App Router + TypeScript + Tailwind CSS + Motionで構築。LocalStorage、Service Worker、Web App ManifestによるPWA、Vercel互換。依存関係は互換性と安全性を確認する。
計画だけで終わらず実装・テスト・修正・ビルドまで自律的に進める。確認済みゲームルールを勝手に変更しない。暫定事項は記載された初期値を採用し、調整しやすく分離する。未記載の細部はシンプルな案を採用してREADMEに記録し、重大な仕様矛盾のみ質問する。認証、DB、外部採点API、履歴、複数ゲーム同時進行を追加しない。
オフラインは初回オンラインアクセスと必要資産のキャッシュ完了後に利用可能とする。更新・キャッシュ破棄・保存破損を安全に扱う。秘密情報の受渡、復元、ポイント二重加算防止を重視。実装したふりやテスト結果の捏造は禁止。外部公開・課金・アカウント操作は別途許可を得る。完了時に実装内容、テスト結果、起動手順、未検証事項を報告する。

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
