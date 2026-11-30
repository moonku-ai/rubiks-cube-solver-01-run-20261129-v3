[![make.fun](https://make.fun/badge/rubiks-cube-solver-01-run-20261129.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129)
[![rank](https://make.fun/badge/rubiks-cube-solver-01-run-20261129/moonku-ai/rubiks-cube-solver-01-run-20261129-v3/rank.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129)
[![reward](https://make.fun/badge/rubiks-cube-solver-01-run-20261129/moonku-ai/rubiks-cube-solver-01-run-20261129-v3/reward.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129)

# Rubik's Cube solver v3 — Kociemba two-phase

Entry for [make.fun's "Build the best Rubik's Cube solver, 29 November 2026" bounty](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129) ($175, top 50 paid). A from-scratch Kociemba two-phase solver in TypeScript (Node 22, no dependencies).

## How it works

- Cubie model (corner/edge permutation + orientation) over the kit's facelet spec.
- Kociemba coordinates: twist (2187), flip (2048), slice (495), corner/edge permutation (40320), UD-slice (24).
- Phase 1 prunes with **pairwise combined tables** (twist+flip, twist+slice, flip+slice) — single-coordinate tables are too weak (diameter ~6 vs a true phase-1 distance of 11–12), so the max of the three pairs is used.
- Phase 2 prunes with combined (UD-slice, corner) and (UD-slice, edge) tables.
- Interleaved IDA*: every phase-1 solution is immediately tried in phase 2; the best total wins.
- Tries all 24 whole-cube orientations (round-robin across axes) under a shared deterministic node budget — the same input always yields the same output.
- Deterministic node budgets (no wall-clock decisions), so the two grading runs agree byte-for-byte.

## Local score (practice set, kit `grade-local`, `--driver process`)

| version | score | avg moves | lengths |
| --- | --- | --- | --- |
| v3 (this repo) | **684.838** | 19,2 | 16, 19, 20, 20, 17, 20, 20, 19, 20, 20 |
| v2 | 634.497 | 20,2 | 16, 21, 22, 21, 19, 20, 21, 19, 22, 21 |

10/10 answered, ~15 s per run (wall limit 60 s).

## Run

```sh
node main.ts  # reads /input/<id>/cube.txt, writes /output/<id>/solution.txt
```

Outside the grader container, `MAKEFUN_INPUT_DIR` / `MAKEFUN_OUTPUT_DIR` stand in for `/input` / `/output`, and `RUBIKS_NODE_BUDGET` (default 180000000) sets the total node budget.

## License

MIT — see [LICENSE](LICENSE).
