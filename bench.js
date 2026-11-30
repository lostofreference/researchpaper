import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const SIZES = [1000, 10000, 100000, 1000000, 5000000];

const RUNS_PER_CONFIG = 10;

const WARMUP_ITERS = 10;
const MEASURE_ITERS = 40;

const WORKER_SCRIPT = path.resolve("./worker_bench.js");
const OUT_DIR = path.resolve("./results_isolated");

fs.mkdirSync(OUT_DIR, { recursive: true });

function runWorker(layout, n, runIndex, orderTag) {
  const raw = execFileSync(
    process.execPath,
    [
      "--expose-gc",
      WORKER_SCRIPT,
      `--layout=${layout}`,
      `--n=${n}`,
      `--warmup=${WARMUP_ITERS}`,
      `--iters=${MEASURE_ITERS}`,
    ],
    {
      encoding: "utf8",
      maxBuffer: 10 * 1024 * 1024,
      timeout: 180000,
    },
  );

  const parsed = JSON.parse(raw.trim());

  if (
    parsed.layout !== layout ||
    parsed.n !== n ||
    !Number.isFinite(parsed.medianMs) ||
    !Number.isFinite(parsed.memory?.afterAllocation?.rssMiB)
  ) {
    throw new Error(
      `Invalid worker result: ${layout}, N=${n}, run=${runIndex}`,
    );
  }

  return {
    ...parsed,
    runIndex,
    orderTag,
    timestamp: new Date().toISOString(),
  };
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);

  if (sorted.length === 0) return null;

  const middle = Math.floor(sorted.length / 2);

  if (sorted.length % 2 === 0) {
    return (sorted[middle - 1] + sorted[middle]) / 2;
  }

  return sorted[middle];
}

function percentile(values, p) {
  const sorted = [...values].sort((a, b) => a - b);

  if (sorted.length === 0) return null;

  const index = (sorted.length - 1) * p;
  const lower = Math.floor(index);
  const upper = Math.ceil(index);

  if (lower === upper) return sorted[lower];

  return sorted[lower] + (sorted[upper] - sorted[lower]) * (index - lower);
}

function summarize(records) {
  const summary = [];

  for (const n of SIZES) {
    const aos = records.filter((r) => r.n === n && r.layout === "aos");

    const soa = records.filter((r) => r.n === n && r.layout === "soa");

    const aosMedian = median(aos.map((r) => r.medianMs));
    const soaMedian = median(soa.map((r) => r.medianMs));

    const aosRss = median(aos.map((r) => r.memory.afterAllocation.rssMiB));

    const soaRss = median(soa.map((r) => r.memory.afterAllocation.rssMiB));

    const aosHeap = median(
      aos.map((r) => r.memory.afterAllocation.heapUsedMiB),
    );

    const soaHeap = median(
      soa.map((r) => r.memory.afterAllocation.heapUsedMiB),
    );

    const aosExternal = median(
      aos.map((r) => r.memory.afterAllocation.externalMiB),
    );

    const soaExternal = median(
      soa.map((r) => r.memory.afterAllocation.externalMiB),
    );

    const aosArrayBuffers = median(
      aos.map((r) => r.memory.afterAllocation.arrayBuffersMiB),
    );

    const soaArrayBuffers = median(
      soa.map((r) => r.memory.afterAllocation.arrayBuffersMiB),
    );

    summary.push({
      n,
      independentRuns: RUNS_PER_CONFIG,

      aosMedianMs: aosMedian,
      soaMedianMs: soaMedian,

      speedup: aosMedian / soaMedian,

      aosMedianRssMiB: aosRss,
      soaMedianRssMiB: soaRss,

      aosMedianHeapMiB: aosHeap,
      soaMedianHeapMiB: soaHeap,

      aosMedianExternalMiB: aosExternal,
      soaMedianExternalMiB: soaExternal,

      aosMedianArrayBuffersMiB: aosArrayBuffers,
      soaMedianArrayBuffersMiB: soaArrayBuffers,

      aosTimingIqrAcrossProcesses:
        percentile(
          aos.map((r) => r.medianMs),
          0.75,
        ) -
        percentile(
          aos.map((r) => r.medianMs),
          0.25,
        ),

      soaTimingIqrAcrossProcesses:
        percentile(
          soa.map((r) => r.medianMs),
          0.75,
        ) -
        percentile(
          soa.map((r) => r.medianMs),
          0.25,
        ),
    });
  }

  return summary;
}

function csvEscape(value) {
  const text = String(value ?? "");

  return `"${text.replaceAll('"', '""')}"`;
}

function writeCsv(filePath, rows, columns) {
  const header = columns.join(",");

  const body = rows.map((row) =>
    columns.map((column) => csvEscape(row[column])).join(","),
  );

  fs.writeFileSync(filePath, [header, ...body].join("\n") + "\n");
}

const allRecords = [];

for (const n of SIZES) {
  console.log(`\n========== DATASET N=${n} ==========`);

  for (let r = 1; r <= RUNS_PER_CONFIG; r++) {
    // Чередуем порядок, чтобы снизить систематический эффект.
    const pair = r % 2 === 1 ? ["aos", "soa"] : ["soa", "aos"];

    const orderTag = `${pair[0]}_then_${pair[1]}_run${r}`;

    for (const layout of pair) {
      const result = runWorker(layout, n, r, orderTag);

      allRecords.push(result);

      console.log(
        `N=${n} | run=${r} | layout=${layout}` +
          ` | median=${result.medianMs.toFixed(5)} ms` +
          ` | P95=${result.p95Ms.toFixed(5)} ms` +
          ` | Heap=${result.memory.afterAllocation.heapUsedMiB.toFixed(2)} MiB` +
          ` | External=${result.memory.afterAllocation.externalMiB.toFixed(2)} MiB` +
          ` | RSS=${result.memory.afterAllocation.rssMiB.toFixed(2)} MiB` +
          ` | MaxRSS=${result.memory.maxRssMiB.toFixed(2)} MiB`,
      );
    }
  }
}

// Сохраняем полные результаты каждого процесса.
fs.writeFileSync(
  path.join(OUT_DIR, "isolated_runs.json"),
  JSON.stringify(allRecords, null, 2),
);

// Сохраняем плоский CSV с исходными измерениями.
const rawRows = allRecords.map((r) => ({
  n: r.n,
  runIndex: r.runIndex,
  orderTag: r.orderTag,
  layout: r.layout,
  pid: r.pid,
  nodeVersion: r.nodeVersion,
  platform: r.platform,

  medianMs: r.medianMs,
  p95Ms: r.p95Ms,
  iqrMs: r.iqrMs,
  batchRepeats: r.batchRepeats,

  baselineHeapMiB: r.memory.baseline.heapUsedMiB,
  baselineExternalMiB: r.memory.baseline.externalMiB,
  baselineArrayBuffersMiB: r.memory.baseline.arrayBuffersMiB,
  baselineRssMiB: r.memory.baseline.rssMiB,

  heapUsedMiB: r.memory.afterAllocation.heapUsedMiB,
  externalMiB: r.memory.afterAllocation.externalMiB,
  arrayBuffersMiB: r.memory.afterAllocation.arrayBuffersMiB,
  rssMiB: r.memory.afterAllocation.rssMiB,

  heapDeltaMiB: r.memory.allocationDelta.heapUsedMiB,
  externalDeltaMiB: r.memory.allocationDelta.externalMiB,
  arrayBuffersDeltaMiB: r.memory.allocationDelta.arrayBuffersMiB,
  rssDeltaMiB: r.memory.allocationDelta.rssMiB,

  maxRssMiB: r.memory.maxRssMiB,
}));

writeCsv(
  path.join(OUT_DIR, "isolated_runs.csv"),
  rawRows,
  Object.keys(rawRows[0]),
);

// Агрегированная таблица.
const summary = summarize(allRecords);

fs.writeFileSync(
  path.join(OUT_DIR, "summary.json"),
  JSON.stringify(summary, null, 2),
);

writeCsv(path.join(OUT_DIR, "summary.csv"), summary, Object.keys(summary[0]));

console.log("\n========== FINAL SUMMARY ==========\n");

for (const row of summary) {
  console.log(
    `N=${row.n}` +
      ` | Speedup=${row.speedup.toFixed(2)}x` +
      ` | AoS RSS=${row.aosMedianRssMiB.toFixed(2)} MiB` +
      ` | SoA RSS=${row.soaMedianRssMiB.toFixed(2)} MiB` +
      ` | AoS Heap=${row.aosMedianHeapMiB.toFixed(2)} MiB` +
      ` | SoA Heap=${row.soaMedianHeapMiB.toFixed(2)} MiB`,
  );
}

console.log("\nResults saved in:");
console.log(OUT_DIR);
