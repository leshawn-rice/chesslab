"""Convert the official Maia-3 5M weights to ONNX for ChessLab.

Maia-3 (code and weights) is AGPL-3.0 licensed by CSSLab: https://github.com/CSSLab/maia3
The weights are maia3-5m.pt from https://huggingface.co/UofTCSSLab/Maia3-5M
Usage:  python scripts/export-maia3.py <folder with a copy of the maia3 repository> <maia3-5m.pt> models/maia3-5m.onnx tests/fixtures/maia3-reference.json
Needs:  torch numpy onnx onnxruntime chess
"""
import hashlib
import json
import sys
import types

repo, src, out, ref = sys.argv[1:5]
sys.path.insert(0, repo)

import chess
import numpy as np
import onnxruntime as ort
import torch
from maia3 import dataset, model_registry, utils
from maia3.models import MAIA3Model

SHA256 = "ba14208b2992d85502f5fb501934abf6aaaeb355e9f3fdf90e326911f562524f"
with open(src, "rb") as f:
    if hashlib.file_digest(f, "sha256").hexdigest() != SHA256:
        sys.exit("This is not the weights file that ChessLab was tested with.")

lists = [v for v in vars(model_registry).values() if isinstance(v, (tuple, list)) and v and isinstance(v[0], model_registry.ModelSpec)]
cfg = types.SimpleNamespace(**next(s for s in lists[0] if s.name == "maia3-5m").config)
state = torch.load(src, map_location="cpu", weights_only=True)
state = state.get("model_state_dict", state)
# The published weights use an older name for one part of the network.
state = {k.replace("module.", "").replace("_orig_mod.", "").replace("smolgen", "gab"): v for k, v in state.items()}
model = MAIA3Model(cfg)
model.load_state_dict(state)
model.eval()


class Norm(torch.nn.Module):
    """The same as torch.nn.RMSNorm, in steps that ONNX has."""

    def __init__(self, n):
        super().__init__()
        self.weight = n.weight
        self.eps = n.eps if n.eps is not None else torch.finfo(torch.float32).eps

    def forward(self, x):
        return x / torch.sqrt((x * x).mean(-1, keepdim=True) + self.eps) * self.weight


class Policy(torch.nn.Module):
    """Drops the third output, which play does not use."""

    def __init__(self, m):
        super().__init__()
        self.m = m

    def forward(self, tokens, elo_self, elo_oppo):
        policy, value, _ = self.m(tokens, elo_self, elo_oppo)
        return policy, value


# Made with the original network, before anything in it is replaced.
LINES = ["", "e2e4", "e2e4 e7e5 g1f3 b8c6 f1c4 g8f6 b1c3 f8c5", "d2d4 g8f6 c2c4 e7e6 b1c3 f8b4 e2e3 e8g8 f1d3 d7d5 g1f3", "e2e4 e7e6 e4e5 d7d5"]
SETUPS = ["8/P4k2/8/8/8/8/5K2/8 w - - 0 1", "8/5k2/8/8/8/8/p4K2/8 b - - 0 1"]
moves = utils.get_all_possible_moves()
cases = []
for fen, line in [(chess.STARTING_FEN, l) for l in LINES] + [(f, "") for f in SETUPS]:
    board = chess.Board(fen)
    seen = [dataset.tokenize_board(board)]
    for m in line.split():
        board.push_uci(m)
        seen.append(dataset.tokenize_board(board))
    seen = [seen[0]] * (cfg.history - len(seen)) + seen[-cfg.history:]
    legal = [(m.uci(), moves.index(m.uci() if board.turn else utils.mirror_move(m.uci()))) for m in board.legal_moves]
    for elo in (1000.0, 1500.0, 2000.0):
        e = torch.tensor([elo])
        with torch.no_grad():
            policy = model(torch.cat(seen, dim=1)[None], e, e)[0][0]
        p = torch.softmax(policy[[i for _, i in legal]], 0).tolist()
        cases.append({"fen": fen, "moves": line.split(), "elo": elo, "top": sorted(((u, x) for (u, _), x in zip(legal, p)), key=lambda t: -t[1])[:4]})
with open(ref, "w", encoding="utf-8", newline="\n") as f:
    json.dump({"moves": len(moves), "cases": cases}, f, indent=1)

for layer in model.transformer.layers:
    layer.norm1, layer.norm2 = Norm(layer.norm1), Norm(layer.norm2)
torch.backends.mha.set_fastpath_enabled(False)
rating = torch.tensor([1500.0])
sample = (torch.zeros(1, 64, 12 * cfg.history), rating, rating)
torch.onnx.export(Policy(model), sample, out, input_names=["tokens", "elo_self", "elo_oppo"], output_names=["policy", "value"], opset_version=17, dynamo=False)

x = dataset.tokenize_board(chess.Board()).repeat(1, cfg.history)[None]
with torch.no_grad():
    want = model(x, rating, rating)[0].numpy()
got = ort.InferenceSession(out).run(["policy"], {"tokens": x.numpy(), "elo_self": rating.numpy(), "elo_oppo": rating.numpy()})[0]
print("largest difference from the original network:", float(np.abs(want - got).max()))
