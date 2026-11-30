# Data Layout Trade-Offs Between Array of Structures and Structure of Arrays in V8

**Student Research Challenge · Computer Architecture**  
**Author:** Stsiapan Charkas (Student ID: 80584)

## Overview

This project compares two ways of storing numerical records in JavaScript:

- **Array of Structures (AoS):** an array of objects, each containing `x`, `y`, and `z`.
- **Structure of Arrays (SoA):** three `Float64Array` buffers, one for each coordinate.

The benchmark evaluates a reduction workload that computes the sum of squared 3D coordinates (`x*x + y*y + z*z`) at five dataset sizes, using Node.js and V8 on Apple Silicon.

## Research question

How does transitioning from an AoS object layout to a typed-array SoA layout affect execution time and memory footprint for dataset sizes from 1,000 to 5,000,000 elements in V8 on `darwin arm64`?

## Environment

- MacBook Air, Apple M2, 8 GB unified memory
- macOS Tahoe 26.4.1 (`darwin arm64`)
- Node.js v22.14.0

## Method summary

For each dataset size and layout, the benchmark used ten independent Node.js process runs. Execution order was alternated between AoS and SoA across repetitions. Each worker allocated its dataset, performed 10 warmup iterations, requested garbage collection when available, and collected 40 timing samples. Small datasets used batches of repeated kernel executions to reduce timer-resolution effects; batch duration was normalized by the repetition count.

Reported execution-time figures are the median of process-level median timings across the ten process runs. The IQR describes variation across those ten process-level medians. Memory snapshots include `heapUsed`, `external`, `arrayBuffers`, and process RSS. `arrayBuffers` is included within `external`; do not add these values together.

## Results

Median normalized kernel time:

| Dataset size (N) | AoS (ms) | SoA (ms) | Speedup (AoS / SoA) |
| ---------------: | -------: | -------: | ------------------: |
|            1,000 | 0.001684 | 0.001264 |               1.33× |
|           10,000 | 0.015460 | 0.012531 |               1.23× |
|          100,000 | 0.155729 | 0.124615 |               1.25× |
|        1,000,000 | 2.166313 | 1.265021 |               1.71× |
|        5,000,000 | 9.907438 | 6.281417 |               1.58× |

SoA had a lower median kernel time in all five tested configurations. At N = 5,000,000, median `heapUsed` was 3.52 MiB for SoA and 499.43 MiB for AoS; median RSS was 161.27 MiB for SoA and 616.57 MiB for AoS. Typed-array backing storage is reflected in `external`/`arrayBuffers`, not only in `heapUsed`.

## Repository contents

- `bench.js` — benchmark orchestration and independent-process runs
- `worker_bench.js` — worker benchmark and kernel measurement
- `results_isolated/` — raw per-process output and summaries in JSON/CSV

## Running

From the repository root, run:

```bash
node bench.js
```

The benchmark requires Node.js and may take time because it launches multiple independent processes and tests several dataset sizes. Results can vary with hardware, OS, runtime version, background activity, and thermal conditions. This command is documented based on the project runner; it has not been independently executed as part of this README revision.

## Interpretation and limitations

These results apply to the specific reduction kernel, Node.js v22.14.0, and Apple M2 test system. They do not prove SoA is universally faster. Cache locality is a plausible architectural explanation, but this benchmark did not collect hardware cache-miss counters. Other access patterns, workloads, hardware, and runtime versions may produce different results. RSS is a whole-process snapshot, not dataset-only memory or peak RSS.

## Data and code availability

Benchmark code, raw per-process measurements, and summary files are available in the repository:

https://github.com/lostofreference/researchpaper

The paper's reported values are based on the isolated-run summary data. The manuscript does not include raw per-process observations, and it does not claim confidence intervals or statistical significance tests.

## References

- Drepper, Ulrich. 2007. _What Every Programmer Should Know about Memory_. Red Hat, Inc. https://people.freebsd.org/~lstewart/articles/cpumemory.pdf.
- ECMA International. 2024. _ECMAScript 2024 Language Specification_. Standard ECMA-262, 15th ed. https://262.ecma-international.org/15.0/.
- Node.js Foundation. 2025. _Node.js v22.14.0 Documentation_. https://nodejs.org/docs/v22.14.0/api/.
- Pharr, Matt, and William R. Mark. 2012. “ispc: A SPMD Compiler for High-Performance CPU Programming.” In _Proceedings of Innovative Parallel Computing (InPar)_, 1–13. https://doi.org/10.1109/InPar.2012.6339601.
