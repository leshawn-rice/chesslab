# ChessLab

> [!NOTE]
> **Artificial Intelligence Disclosure:** ChessLab uses AI-assisted development. In addition, the Coach includes an optional LLM integration (both local and hosted models are supported).
>
> ChessLab is and always will be free, open-source software.

An app for learning chess, from the first move to a rating of about 2000. It needs no account, and your games and progress stay on your computer unless you choose to send something. It is free software under the AGPL.

## What is in it

In the lessons you move the pieces yourself, get feedback on wrong tries, and play some endings out. There are also video courses, with puzzles to match.

You can play thirteen bots with habits of their own, rated from about 100 to 2150. There is also Stockfish, and Maia, a neural network that learned from people's games and plays at about 1200 to 1600. Any UCI engine or language model can be added. A "double" learns your openings from your games, or another player's from theirs. After the opening it plays at that player's strength, not in their style.

The gauntlet has eight more opponents who play like people, rated from about 550 to 1950. Each has its own openings and one kind of mistake that keeps coming back, and you beat one with both colors to get to the next. [How strong they are, and how often they make that mistake](docs/gauntlet.md), was measured in games between bots. Games in the gauntlet are never shared.

The coach plays at the level you pick, talks about each move, and helps in reviews. It works out the facts with Stockfish. With a language model it also answers questions and understands what you ask to practice, and ChessLab checks what the model says against those facts. It can speak, using voices that run on your computer. In games against other bots it stays silent.

After a game, Stockfish looks for your mistakes, the coach explains them, and you can try them again. Settings has a fast, a normal and a deep look. Verdicts that a deeper look could change are marked as close calls.

For practice, ChessLab works out your weak spots from your games, puzzles and lessons, and has you fix your own mistakes. There are about 24,500 puzzles from Lichess, endgame and middlegame positions, an opening trainer that takes your own lines and shows the weak spots in them, and drills for calculation and board vision. A weekly plan picks one thing to work on and says why, and the Statistics page shows whether those mistakes come up less often.

The analysis board has variations and the best three lines. Playbooks hold your own lines with moves, variations, notes and arrows, and read and write PGN. You can practice a line's moves against the coach, who reads out your notes, or turn a position into an exercise. 13 ready-made playbooks cover common openings and defenses, opening traps, checkmates and endgames.

You can type moves such as `Nf3`, or move around the board with the arrow keys. Right-click a square to mark it, or drag to draw an arrow.

## Install it

Get ChessLab from the [releases](https://github.com/leshawn-rice/chesslab/releases).

- **Windows 10 or 11, 64-bit:** download `ChessLab-Setup-<version>.exe` and run it. The installer is not signed, so Windows shows a warning the first time. Choose **More info**, then **Run anyway**.
- **Ubuntu 24.04, 64-bit:** download `ChessLab-<version>-linux-x64.deb` and install it with `sudo apt install ./ChessLab-<version>-linux-x64.deb`. It is tested on Ubuntu 24.04 only. Nobody has tried local models on a graphics card there yet.
- **Other Linux systems, 64-bit:** download `ChessLab-<version>-linux-x64.AppImage`, make it executable with `chmod +x` and start it. Nothing is installed. It is tested on GitHub's computers only, not on other Linux systems. It needs `fusermount3`, from the package `fuse3`. ChessLab shows web pages only in a sandbox, so it does not start where the system forbids that. On Ubuntu, use the `.deb`.

To update, save a backup under **Progress and backup** in Settings and install a newer version over the old one. Your games and settings stay. **Check for updates** in Settings tells you when there is one. ChessLab never looks by itself.

Stockfish, Maia, llama.cpp and the coach's voices are included. Language models are not, because they are large.

## Set up the coach

The coach works without a language model, but its comments are plainer and it understands fewer questions.

To give it one, press **Set up the coach** on Home, on the Coach page or in Settings. ChessLab picks a free model that suits your computer, downloads it, tries it out and turns it on. That is Gemma 4 12B (7.0 GB) with a graphics card of 10 GB or more, and otherwise Gemma 4 E4B (5.2 GB). E4B needs a graphics card with 4 GB, or 12 GB of main memory and some patience. You can pause the download and go on later. Nothing is downloaded before you press the button. The file is kept in the folder `models`, next to `chesslab.sqlite` (see below). Uninstalling ChessLab leaves it there, so choose **Delete the model** in Settings first if you want the space back.

You can also choose something else under **Use another model, a server or an API key**:

- a model file on your computer, in GGUF format
- a local server such as Ollama or LM Studio
- an online service, with your own API key

The voice, its speed and the sounds are under **Sound and voice** in Settings.

## Import your games

Open **My games** and choose **Import**. Type your Chess.com or Lichess username, choose PGN files, or paste a game. ChessLab sends the site only the username, and only when you ask for games. Imported games count toward your practice, and you can undo an import.

To copy another player, open **Play** and choose **Copy a player**. ChessLab sends that player's username, reads their public games, and keeps the first moves of each, apart from your own games.

## Your data

Games, progress and settings are in the file `chesslab.sqlite`. On Windows it is in `%APPDATA%\chesslab`, and on Linux in `~/.config/chesslab`. API keys are encrypted for your account. On Linux that takes a password store such as GNOME Keyring or KWallet, and without one ChessLab does not save keys. Nothing else is encrypted, so turn on disk encryption if your computer could be lost.

ChessLab uses the internet for videos, online models, importing games and downloading endgame tables. **Privacy** in Settings lists what is sent and when, and has a switch to turn the internet off for ChessLab. An engine you add is a separate program with full access to your files, so only add engines you trust.

You can share your finished games against the built-in bots with ChessLab's developers, who use them to check how strong the bots are. This is off, and ChessLab never asks for it. To read what is sent, where it goes and how long it is kept, open **What ChessLab sends, and when** under **Privacy** in Settings. The page behind the link there shows the exact text of each game, and turns sharing on only after you type a word.

**Progress and backup** in Settings saves everything but API keys to one file, with a password if you want one. You can restore it on any computer. To start over, use **Clear progress** or **Clear everything** there. You can undo that until you close ChessLab, except that API keys have to be entered again. Before restoring, clearing or undoing, ChessLab saves a copy of your data in the `backups` folder next to that file.

## Run it from the source

You need Node.js 22.12 or newer.

```powershell
npm install
node scripts/fetch-local-ai.mjs --model
node scripts/fetch-voice.mjs
npm run dev
```

The second line downloads llama.cpp and Google's Gemma 4 12B. Leave out `--model` to download only llama.cpp. The third downloads the voices. The Maia-3 network is made by `scripts/export-maia3.py`, with the package versions in `scripts/maia3-requirements.txt`. Without it, ChessLab uses Maia-2, made by `scripts/export-maia.py`.

Started this way, ChessLab keeps its data in a folder of its own, `ChessLab Dev` next to the one of the installed app. Set `CHESSLAB_USER_DATA` to use another folder.

If `npm install` skipped Electron's download, run `node node_modules/electron/install.js` once.

`npm run package` makes an installer in `release`: a setup program on Windows, a `.deb` and an AppImage on Linux.

## Add your own bots

Open **My bots**.

- Chess engine: choose any program that speaks UCI. To use Leela Chess Zero with a Maia-1 network, choose `lc0.exe` and add `--weights=C:\path\to\maia-1500.pb.gz` as an argument.
- Language model, inside ChessLab: choose any chat model in GGUF format. ChessLab starts llama.cpp when it is needed and stops it after ten quiet minutes.
- Language model, on a local server: start Ollama, LM Studio, vLLM or another server with an OpenAI-style address, then choose **Find models**.
- Language model, online: choose a service, paste your API key and choose a model. Your system encrypts the key for your account, and ChessLab sends it only to that service.

The coach can use the same three kinds of model. ChessLab refuses a language model's illegal moves and asks again. After three bad answers it picks a move and tells you.

### Models tried on an RTX 3060 (12 GB)

Each model chose a move in 24 positions and wrote three coach comments. This is a rough comparison, not a rating.

| Model | Size | Legal on first try | Lost per move, on average | Time per move | As a coach |
| --- | --- | --- | --- | --- | --- |
| Gemma 4 12B (default) | 7.0 GB | 24 of 24 | 2.2 pawns | 0.3 s | Clearest, with small mistakes |
| Qwen3-8B | 5.0 GB | 24 of 24 | 2.7 pawns | 0.2 s | Mixed up threats and pieces more often |
| chess-commnet-qwen3-8b-ft | 5.0 GB | 22 of 24 | 3.6 pawns | 0.2 s | Short, with wrong claims |

For comparison, Pip lost about 2.7 and Nadia 0.6 when this was measured, before version 0.10.0 changed the bots. Small language models are weak players.

## Tests

| Command | What it checks |
| --- | --- |
| `npm run typecheck` | Types |
| `npm test` | Rules engine, bots, courses, puzzles, ratings and storage |
| `npm run test:e2e` | The real app, clicked through. One test plays a YouTube video, so it needs the internet |
| `npx vite-node -c vitest.config.ts scripts/check-chess-sites.ts` | Imports from the real Chess.com and Lichess, with public accounts and about eight requests. Run it by hand, and not often. It lists what changed on a site |
| `node scripts/check-videos.mjs` | Asks YouTube whether every linked video still exists and has the title and channel the lesson gives. `--update` writes the date into the courses |

GitHub runs four workflows from `.github/workflows`. None of them uses secrets. Only the last two steps of a release may write, and only a version tag starts it, so a pull request never can.

| Workflow | When | What it does |
| --- | --- | --- |
| Tests | Every push and pull request | Type check, unit tests, a build, the package for the website, and a check that every file has a license |
| Dependencies | When packages change, and every Monday | Looks for known security problems and checks package signatures |
| Installer | When the version changes | Builds the Windows installer and the Linux package, installs each on a clean computer and runs the main app tests there, apart from videos. It also builds and tries the AppImage |
| Release | When a tag such as `v0.8.0` is pushed | Checks that the tag is on `main` and matches `package.json`, does everything the Installer workflow does, and publishes the installer, both Linux files and the package for the website with their checksums, a signed record of where they were built, and the notes from `CHANGELOG.md` |

Dependabot opens pull requests with package updates into `development` every week. Stockfish, llama.cpp and the models are updated by hand.

## Where things are

| Folder | Contents |
| --- | --- |
| `content/courses` | Courses, one YAML file each. Tests check that every position and move is legal, and that the positions show what each lesson claims. `scripts/check-lessons.mjs` asks Stockfish whether the answers are right |
| `content/practice` | Opening lines and positions to practice. `scripts/check-practice.mjs` checks them with Stockfish, and with `--changed` only what differs from `development` |
| `content/knowledge.yaml` | The coach's checked answers to general questions about chess |
| `content/tablebases` | Endgame tables for up to 4 pieces |
| `content/puzzles.csv` | Built by `scripts/fetch-puzzles.mjs` |
| `vendor/llama`, `local-ai` | llama.cpp and model files, from `scripts/fetch-local-ai.mjs`. Not kept in git |
| `models/voice` | The coach voices, from `scripts/fetch-voice.mjs`. Not kept in git |
| `models` | The Maia networks, built by `scripts/export-maia3.py` and `scripts/export-maia.py`. The `.onnx` files are not kept in git, and the installer contains only Maia-3 |
| `src/main` | Storage, bots and engines |
| `src/renderer` | The window |
| `src/shared` | Our own chess engine and logic used by both |
| `src/package` | What ChessLab's website uses from here. `npm run shared` makes a package of it, `@chesslab/shared`, and tries it |

### How the ratings are estimated

"Played like" in a review is a rough estimate from that game's moves, on Lichess's scale. It compares how much each move gave up with what people of each rating do in similar positions, counted in 62,272 rapid games. On 2,335 other reviewed games it was typically off by about 280 points from the moves alone, too high for weak players and too low for strong ones. With a rating to start from it was off by about 100, and a single game rarely moves it far from that rating.

Bot ratings are approximate. Those of our own bots come from about 73,000 games between them, Maia and Stockfish at set strengths (`node scripts/measure-bots.mjs` runs more), not from games against rated players. [The bot benchmark](docs/bot-benchmark.md) has the latest measurements and their limits. The lowest ones are the least certain.

## License

ChessLab's own code, lessons and artwork are under the GNU Affero General Public License, version 3 or later. See [LICENSE](LICENSE). You may use, change and share ChessLab under its terms.

The work of others keeps its own licenses. [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md) lists it and says where to get the source, including Stockfish's and eSpeak NG's. `REUSE.toml` names the author and license of every file here, and the texts are in `LICENSES`.

ChessLab's source is at https://github.com/leshawn-rice/chesslab. For contributions, see [CONTRIBUTING.md](CONTRIBUTING.md).
