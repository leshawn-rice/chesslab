# Third-party notices

ChessLab is free software under the GNU Affero General Public License, version 3 or later (see LICENSE). Its source is at https://github.com/leshawn-rice/chesslab.

It includes or builds on the work below, which keeps its own licenses. The Source column says where to get the source, including that of Stockfish and eSpeak NG, which are under the GNU GPL. The installed app has the license texts in THIRD-PARTY-LICENSES.txt, in its `resources` folder.

| Part | License | Source |
| --- | --- | --- |
| Stockfish, as WebAssembly (Stockfish.js 19.0.2, lite, single-threaded) | GPL-3.0 | https://github.com/nmrugg/stockfish.js/tree/v19.0.2 and https://github.com/official-stockfish/Stockfish |
| Maia-3 5M network, converted to ONNX. Copyright CSSLab, University of Toronto | AGPL-3.0, the same text as ChessLab's own license | https://github.com/CSSLab/maia3 and https://huggingface.co/UofTCSSLab/Maia3-5M |
| Maia-2: its board encoding and move list. Its network can take the place of Maia-3 | MIT, text in models/MAIA2-LICENSE.txt | https://github.com/CSSLab/maia2 |
| llama.cpp b13735, Vulkan build, with LLVM's OpenMP library | MIT, and Apache-2.0 with LLVM exceptions (texts beside the program) | https://github.com/ggml-org/llama.cpp |
| Kokoro-82M voice model and voices, as ONNX | Apache-2.0 | https://huggingface.co/hexgrad/Kokoro-82M and https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX |
| Misaki: how its symbols follow from eSpeak's, rewritten for ChessLab | Apache-2.0 | https://github.com/hexgrad/misaki |
| phonemizer.js, with eSpeak NG | Apache-2.0, and GPL-3.0-or-later for eSpeak NG | https://github.com/xenova/phonemizer.js and https://github.com/espeak-ng/espeak-ng |
| Endgame tablebases for up to 4 pieces, and those for 5 pieces that ChessLab can download. Made with Ronald de Man's generator, whose author says the files may be freely redistributed and are free of copyright | Free to redistribute, statement in LICENSES/LicenseRef-Syzygy-Tables.txt | https://tablebase.lichess.ovh and https://github.com/syzygy1/tb |
| Fathom: how to read the tablebases, rewritten for ChessLab. Copyright (c) 2013-2018 Ronald de Man, 2015 basil00, 2016-2025 Jon Dart | MIT | https://github.com/jdart1/Fathom |
| FSRS-6: the review schedule and its default weights, rewritten for ChessLab. Copyright (c) 2022 Open Spaced Repetition | MIT | https://github.com/open-spaced-repetition/py-fsrs |
| Recorded piece sounds, trimmed: "chess_move_on_alabaster" by mh2o and "Chess Pieces Drop" by IENBA | CC0 1.0 | https://freesound.org/s/351518 and https://freesound.org/s/755250 |
| ONNX Runtime. Copyright (c) Microsoft Corporation | MIT | https://github.com/microsoft/onnxruntime |
| dxcompiler.dll, which comes with Electron | University of Illinois/NCSA | https://github.com/microsoft/DirectXShaderCompiler |
| Puzzles | CC0 1.0 | https://database.lichess.org/#puzzles |
| Opening book, counted from the games of the Lichess database | CC0 1.0 | https://database.lichess.org |
| Names of openings and variations | CC0 1.0 | https://github.com/lichess-org/chess-openings |
| react-chessboard, dnd-kit, React, React Router, zod | MIT | https://www.npmjs.com |
| Chess pieces by Colin M.L. Burnett (Cburnett). They come with react-chessboard, and ChessLab does not show them | BSD-3-Clause, one of the licenses the artist offers | https://commons.wikimedia.org/wiki/Category:SVG_chess_pieces |
| adm-zip, cookie, define-data-property, define-properties, es-define-property, es-errors, escape-string-regexp, globalthis, gopd, has-property-descriptors, matcher, object-keys, scheduler, serialize-error, set-cookie-parser, type-fest | MIT | https://www.npmjs.com |
| global-agent | BSD-3-Clause | https://www.npmjs.com |
| semver | ISC | https://www.npmjs.com |
| tslib | 0BSD | https://www.npmjs.com |
| chess.js | BSD-2-Clause | https://github.com/jhlywa/chess.js |
| Lucide icons, yaml | ISC | https://www.npmjs.com |
| Figtree | SIL Open Font License 1.1, text in src/renderer/src/styles/fonts | https://github.com/erikdkennedy/figtree |
| Electron | MIT, with Chromium's notices beside the program. Its d3dcompiler_47.dll is Microsoft's, under Microsoft's own terms | https://www.electronjs.org |

The chess pieces and the app icon are original and are drawn by `scripts/draw-pieces.mjs`.

Language models are not included in the installer. Gemma 4, which ChessLab can download for the coach when asked, and which the download script can fetch, is by Google and licensed under Apache-2.0 (https://ai.google.dev/gemma/docs/gemma_4_license).

Video lessons are not included. They are links to videos on YouTube that belong to their creators, shown in YouTube's own player.
