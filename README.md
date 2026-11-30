# Data Layout Trade-Offs Between Array of Structures and Structure of Arrays in V8

**Student Research Challenge — Computer Architecture**  
**Author:** Stsiapan Charkas  
**Student ID:** 80584

## Overview

This repository accompanies the research project _Data Layout Trade-Offs Between Array of Structures and Structure of Arrays in V8_.

The project compares two ways of storing records with three numeric coordinates (`x`, `y`, `z`) in Node.js:

- **Array of Structures (AoS):** a JavaScript array containing one object per record.
- **Structure of Arrays (SoA):** three `Float64Array` buffers, one for each coordinate.

Both representations are evaluated using the same numerical reduction:

```js
sum += x * x + y * y + z * z;
```

The goal is to measure how the data representation affects execution time and memory-accounting metrics for different dataset sizes. The results apply to this workload and tested environment; they should not be interpreted as a universal ranking of AoS and SoA.

## Research question

How does changing from an AoS object layout to a typed-array SoA layout affect execution time and memory footprint for datasets containing 1,000 to 5,000,000 records in Node.js/V8 on an Apple Silicon system?

## Experimental environment

The benchmark reported in the paper was run with:

- **Runtime:** Node.js v22.14.0
- **Platform:** macOS, `darwin arm64`
- **Hardware:** Apple M2 MacBook Air
- **Memory:** 8 GB unified memory
- **Operating system version reported in the paper:** macOS Tahoe 26.4.1

The benchmark compares five dataset sizes:

`1,000`, `10,000`, `100,000`, `1,000,000`, and `5,000,000` records.

## Method summary

The revised experiment uses separate Node.js processes for AoS and SoA runs to reduce memory allocator and garbage-collection state carryover between layouts.

For each dataset size and layout:

1. A fresh worker process creates the data structure.
2. The worker performs 10 warmup iterations.
3. The worker collects 40 measured timing samples.
4. Small workloads are timed in batches to reduce timer-resolution effects; the measured batch duration is normalized by the number of kernel repetitions.
5. Ten independent process runs are summarized for each layout and dataset size.
6. The reported layout speedup is calculated as:

   `speedup = AoS median time / SoA median time`

The summary reports the median of process-level median timings. The IQR values in the summary describe variation across the ten process-level medians, not across all individual kernel samples.

## Results

The following values are the medians in the experiment summary supplied with the paper.

| Records (N) | AoS median (ms) | SoA median (ms) | SoA speedup |
| ----------: | --------------: | --------------: | ----------: |
|       1,000 |        0.001684 |        0.001264 |       1.33× |
|      10,000 |        0.015460 |        0.012531 |       1.23× |
|     100,000 |        0.155729 |        0.124615 |       1.25× |
|   1,000,000 |        2.166313 |        1.265021 |       1.71× |
|   5,000,000 |        9.907438 |        6.281417 |       1.58× |

SoA had a lower median kernel time at all five tested dataset sizes. The largest observed speedup was 1.71× at one million records.

### Memory metrics

The benchmark records several complementary process-memory metrics:

- `heapUsed`: memory used by JavaScript objects in the V8 heap.
- `external`: memory associated with native/external allocations.
- `arrayBuffers`: memory used by ArrayBuffer and SharedArrayBuffer backing stores; this is included within `external`.
- `rss`: resident memory for the whole Node.js process.

**Important:** `arrayBuffers` is a subset of `external`. Do not add these two values together. Also, `heapUsed` alone does not represent the full memory occupied by typed-array data. RSS includes Node.js runtime overhead and is not a dataset-only measurement.

At five million records, the summary reports:

| Metric (MiB)   |    AoS |    SoA |
| -------------- | -----: | -----: |
| `heapUsed`     | 499.43 |   3.52 |
| `external`     |   1.42 | 115.86 |
| `arrayBuffers` |   0.01 | 114.45 |
| `rss`          | 616.57 | 161.27 |

## Repository contents and reproducibility status

The public GitHub repository was checked on 30 November 2026. At the time of that check, GitHub's repository listing displayed `bench.mjs` as the only committed project file. The paper's revised experiment and the summary files used to produce its tables and figures therefore still need to be fully represented in the public repository.

Before treating this repository as a complete reproducibility package, add and verify the actual files used for the final experiment:

- the exact benchmark entry point and any worker script(s);
- the raw JSON output from every independent process run;
- the processed `summary.csv` and `summary.json`;
- the scripts used to generate the paper's tables and figures, if applicable;
- a short record of the exact command(s) used to run the experiment.

Do not add placeholder or reconstructed raw measurements. Publish the original files produced by the actual benchmark run.

## Running the benchmark

The repository currently lists `bench.mjs` as its benchmark entry point. From the repository root, use the command documented by that script. If the script is designed to run without command-line arguments, the expected invocation is:

```bash
node bench.mjs
```

Check the script's argument handling and output paths before relying on this command. The exact final command, Node.js version, and generated output filenames should be recorded here after verifying them against the committed script.

## Limitations

- Only one hardware platform and one Node.js/V8 version were tested.
- Only one numerical reduction workload was evaluated.
- Ten independent processes per layout and dataset size provide a limited sample for estimating run-to-run variability.
- The experiment does not report hardware cache-miss or memory-bandwidth counters; cache locality is a plausible interpretation, not a directly measured cause.
- Very small normalized kernel times are sensitive to timer resolution and runtime effects, even when batching is used.
- RSS is a whole-process measurement and includes runtime overhead.
- The findings should not be generalized to all access patterns, applications, processors, or JavaScript runtimes.

## References

- Drepper, Ulrich. 2007. _What Every Programmer Should Know About Memory_. Red Hat, Inc. https://people.freebsd.org/~lstewart/articles/cpumemory.pdf.
- ECMA International. 2024. _ECMAScript 2024 Language Specification_. ECMA-262, 15th edition. https://262.ecma-international.org/15.0/.
- Jones, Richard, Antony Hosking, and Eliot Moss. 2023. _The Garbage Collection Handbook: The Art of Automatic Memory Management_. 2nd ed. CRC Press. https://doi.org/10.1201/9781003276142.
- Node.js. 2025. _Node.js v22.14.0 Documentation_. https://nodejs.org/docs/v22.14.0/api/.
- Pharr, Matt, and William R. Mark. 2012. “ispc: A SPMD Compiler for High-Performance CPU Programming.” _Proceedings of Innovative Parallel Computing (InPar)_. Official paper page: https://llvm.org/pubs/2012-05-13-InPar-ispc.html.
- Weinzierl, Tobias, and Pawel K. Radtke. 2025. “Annotation-Guided AoS-to-SoA Conversions and GPU Offloading with Data Views in C++.” _Concurrency and Computation: Practice and Experience_ 37 (21–22): e70199. https://doi.org/10.1002/cpe.70199.

## Contact

For questions about this student research project, contact the author through the university channels associated with Student ID 80584.
