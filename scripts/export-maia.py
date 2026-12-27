"""Convert the official Maia-2 rapid weights to ONNX for ChessLab.

Maia-2 (code and weights) is MIT licensed by CSSLab: https://github.com/CSSLab/maia2
Usage:  python scripts/export-maia.py <rapid_model.pt> models/maia2-rapid.onnx tests/fixtures/maia-reference.json
Needs:  torch onnx onnxruntime einops chess pandas pyzstd pyyaml gdown requests tqdm maia2
"""
import hashlib
import json
import sys
from importlib.resources import files

import numpy as np
import onnxruntime as ort
import torch
from maia2.inference import inference_each, prepare
from maia2.main import MAIA2Model
from maia2.train import load_model_state_dict
from maia2.utils import create_elo_dict, get_all_possible_moves, parse_args

SHA256 = "65aae8465eed5e65df66a24ea7370715579f9e5435098d06fe18bdb1e267e997"
src, out, ref = sys.argv[1:4]

with open(src, "rb") as f:
    if hashlib.file_digest(f, "sha256").hexdigest() != SHA256:
        sys.exit("The weights file does not match the checksum published by the Maia-2 authors.")

cfg = parse_args(files("maia2.configs").joinpath("maia2-training.yaml"))
moves = get_all_possible_moves()
model = MAIA2Model(len(moves), create_elo_dict(), cfg)
load_model_state_dict(model, torch.load(src, map_location="cpu", weights_only=True)["model_state_dict"])
model.eval()


class PolicyValue(torch.nn.Module):
    """Drops the side-information head, which play does not use."""

    def __init__(self, m):
        super().__init__()
        self.m = m

    def forward(self, board, elo_self, elo_oppo):
        policy, _, value = self.m(board, elo_self, elo_oppo)
        return policy, value


sample = (torch.zeros(1, 18, 8, 8), torch.tensor([0]), torch.tensor([0]))
torch.onnx.export(PolicyValue(model), sample, out, input_names=["board", "elo_self", "elo_oppo"],
                  output_names=["policy", "value"], opset_version=17, dynamo=False)

FENS = [
    "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
    "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1",
    "r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/2N2N2/PPPP1PPP/R1BQK2R b KQkq - 6 5",
    "rnbqkbnr/ppp2ppp/4p3/3pP3/8/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 3",
    "8/P4k2/8/8/8/8/5K2/8 w - - 0 1",
    "8/5k2/8/8/8/8/p4K2/8 b - - 0 1",
]
prepared = prepare()
cases = [{"fen": f, "elo": e, "top": list(p.items())[:4], "win": w}
         for f in FENS for e in (1000, 1500, 2000)
         for p, w in [inference_each(model, prepared, f, e, e)]]
with open(ref, "w", encoding="utf-8") as f:
    json.dump({"moves": len(moves), "firstMoves": moves[:40], "lastMoves": moves[-12:], "cases": cases}, f, indent=1)

sess = ort.InferenceSession(out)
x = torch.rand(1, 18, 8, 8)
e = torch.tensor([4])
with torch.no_grad():
    want = PolicyValue(model)(x, e, e)[0].numpy()
got = sess.run(["policy"], {"board": x.numpy(), "elo_self": e.numpy(), "elo_oppo": e.numpy()})[0]
print("largest difference from the original network:", float(np.abs(want - got).max()))
