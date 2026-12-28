# ChessLab

A Windows app for learning chess, from the first move to about 2000. It is free software, needs no account, and keeps your games and progress on your computer. Only the videos, online models, and fetching your games from Chess.com or Lichess use the internet.

- **Lessons** where you move the pieces, with feedback on wrong tries and endings to play out.
- **Video courses** from strong teachers, with puzzles to match.
- **Bots**: nine of our own from about 100 to 2100, Maia (a neural network that plays like people rated 1000 to 2000), and Stockfish.
- **Importing** games from PGN files, pasted text, or your Chess.com or Lichess username, to review them with the coach. It also shows your ratings there.
- **Your own bots**: any UCI chess engine, and any language model, run by ChessLab itself, by a local server, or online with your API key.
- **Puzzles** that follow your rating and bring back the ones you miss.
- **Placement** for new players: a few rules questions and puzzles set a starting level. It can be skipped, and taken again in Settings.
- **Practice** built from your own games, puzzles and lessons: it names your weak spots and has you fix your own mistakes. It also has timed puzzles, and drills for spotting threats, seeing moves ahead, square names and knight routes.
- **A coach** that plays at the level you pick, talks about every move, and is active in reviews and when you play on from one. Pick an opening, a position or a style for it to play. With a language model you can just say what you want to practice, and it explains more and answers questions. It stays silent in games against other bots.
- **Game review** with Stockfish.
- **An analysis board** with variations, live evaluation and the best three lines. Build a position by hand, or paste a FEN or PGN, then study it or play a bot from there.
- **Backup** of everything but API keys to one file, in Settings.

## Run it

You need Node.js 22 or newer.

```powershell
npm install
node scripts/fetch-local-ai.mjs --model
node scripts/fetch-voice.mjs
npm run dev
```

The second line downloads llama.cpp and Google's Gemma 4 12B (7 GB), which needs a graphics card with about 10 GB of memory to be quick. Leave out `--model` to download only llama.cpp and choose your own model later.

If `npm install` skipped Electron's download, run `node node_modules/electron/install.js` once.

`npm run package` makes an installer in `release`. It is not signed, so Windows shows a warning the first time.

## Add your own bots

Open **My bots**.

- **Chess engine**: choose any program that speaks UCI. To use Leela Chess Zero with a Maia-1 network, choose `lc0.exe` and add `--weights=C:\path\to\maia-1500.pb.gz` as an argument.
- **Language model, inside ChessLab**: choose any chat model in GGUF format. ChessLab starts llama.cpp when it is needed and stops it after ten quiet minutes.
- **Language model, on a local server**: start Ollama, LM Studio, vLLM or another server with an OpenAI-style address, then choose **Find models**.
- **Language model, online**: choose a service, paste your API key and choose a model. Windows encrypts the key for your user account, and ChessLab sends it only to that service.

The **Coach** page offers the same three choices. ChessLab refuses a language model's illegal moves and asks again. After three bad answers it picks a move and tells you.

### Models tried on an RTX 3060 (12 GB)

Each model chose a move in 24 positions and wrote three coach comments. This is a rough comparison, not a rating.

| Model | Size | Legal on first try | Lost per move, on average | Time per move | As a coach |
| --- | --- | --- | --- | --- | --- |
| Gemma 4 12B (default) | 7.0 GB | 24 of 24 | 2.2 pawns | 0.3 s | Clearest, with small mistakes |
| Qwen3-8B | 5.0 GB | 24 of 24 | 2.7 pawns | 0.2 s | Mixed up threats and pieces more often |
| chess-commnet-qwen3-8b-ft | 5.0 GB | 22 of 24 | 3.6 pawns | 0.2 s | Short, with wrong claims |

For comparison, Pip loses about 2.7 and Nadia 0.6. Small language models are fun to play but are not strong.

## Tests

| Command | What it checks |
| --- | --- |
| `npm run typecheck` | Types |
| `npm test` | Rules engine, bots, courses, puzzles, ratings and storage |
| `npm run test:e2e` | The real app, clicked through. One test plays a YouTube video, so it needs the internet |

## Where things are

| Folder | Contents |
| --- | --- |
| `content/courses` | Courses, one YAML file each. Tests check that every position and move is legal |
| `content/practice` | Opening lines and positions to practice. `scripts/check-practice.mjs` checks them with Stockfish |
| `content/puzzles.json` | Built by `scripts/fetch-puzzles.mjs` |
| `vendor/llama`, `local-ai` | llama.cpp and model files, from `scripts/fetch-local-ai.mjs`. Not kept in git |
| `models/voice` | The coach voices, from `scripts/fetch-voice.mjs`. Not kept in git |
| `models` | The Maia-2 network, built by `scripts/export-maia.py`. The `.onnx` file is not kept in git |
| `src/main` | Storage, bots and engines |
| `src/renderer` | The window |
| `src/shared` | Our own chess engine and logic used by both |

Your games and progress are in `%APPDATA%\chesslab\chesslab.sqlite`.

Bot ratings are approximate. Those of our own bots come from 1,295 games between them and Stockfish at set strengths (`node scripts/measure-bots.mjs` runs more), not from games against rated players. The lowest ones are the least certain.

## License

GPL-3.0-or-later. See [LICENSE](LICENSE) and [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
