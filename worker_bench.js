import { performance } from "node:perf_hooks";

const MiB = 1024 * 1024;

function parseArgs(argv) {
  const result = {};

  for (const arg of argv.slice(2)) {
    const separator = arg.indexOf("=");

    if (separator === -1) continue;

    const key = arg.slice(0, separator).replace(/^--/, "");
    const value = arg.slice(separator + 1);

    result[key] = value;
  }

  return result;
}

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;

  const index = (sorted.length - 1) * p;
  const lower = Math.floor(index);
  const upper = Math.ceil(index);

  if (lower === upper) return sorted[lower];

  return sorted[lower] + (sorted[upper] - sorted[lower]) * (index - lower);
}

function toMiB(bytes) {
  return bytes / MiB;
}

function getMemorySnapshot() {
  const memory = process.memoryUsage();

  return {
    heapUsedMiB: toMiB(memory.heapUsed),
    heapTotalMiB: toMiB(memory.heapTotal),
    externalMiB: toMiB(memory.external),
    arrayBuffersMiB: toMiB(memory.arrayBuffers),
    rssMiB: toMiB(memory.rss),
  };
}

function createAos(n) {
  const arr = new Array(n);

  for (let i = 0; i < n; i++) {
    arr[i] = {
      x: i * 0.5,
      y: i * 1.25,
      z: i * 2.5,
    };
  }

  return arr;
}

function createSoa(n) {
  const x = new Float64Array(n);
  const y = new Float64Array(n);
  const z = new Float64Array(n);

  for (let i = 0; i < n; i++) {
    x[i] = i * 0.5;
    y[i] = i * 1.25;
    z[i] = i * 2.5;
  }

  return { x, y, z };
}

function runAosKernel(arr) {
  let acc = 0;

  for (let i = 0; i < arr.length; i++) {
    const item = arr[i];

    acc += item.x * item.x + item.y * item.y + item.z * item.z;
  }

  return acc;
}

function runSoaKernel(soa, n) {
  let acc = 0;

  const { x, y, z } = soa;

  for (let i = 0; i < n; i++) {
    acc += x[i] * x[i] + y[i] * y[i] + z[i] * z[i];
  }

  return acc;
}

// Больше повторений для коротких циклов.
// Это позволяет уменьшить относительное влияние таймера.
function getBatchRepeats(n) {
  if (n <= 1000) return 100;
  if (n <= 10000) return 10;

  return 1;
}

function main() {
  const args = parseArgs(process.argv);

  const layout = args.layout;
  const n = Number(args.n);
  const warmup = Number(args.warmup ?? 10);
  const iters = Number(args.iters ?? 40);

  if (!["aos", "soa"].includes(layout)) {
    throw new Error("Layout must be aos or soa");
  }

  if (!Number.isSafeInteger(n) || n <= 0) {
    throw new Error("Invalid dataset size");
  }

  if (!Number.isInteger(warmup) || warmup < 1) {
    throw new Error("Invalid warmup count");
  }

  if (!Number.isInteger(iters) || iters < 10) {
    throw new Error("At least 10 measurement iterations required");
  }

  if (typeof global.gc !== "function") {
    throw new Error("Run Node.js with --expose-gc");
  }

  // Очищаем возможный мусор до базового измерения.
  global.gc();

  const memoryBefore = getMemorySnapshot();

  // Создаём только одну исследуемую структуру.
  const data = layout === "aos" ? createAos(n) : createSoa(n);

  const kernel =
    layout === "aos" ? () => runAosKernel(data) : () => runSoaKernel(data, n);

  const batchRepeats = getBatchRepeats(n);

  let sink = 0;

  // JIT warmup.
  for (let w = 0; w < warmup; w++) {
    for (let j = 0; j < batchRepeats; j++) {
      sink += kernel();
    }
  }

  // Убираем временный мусор перед измерением памяти.
  global.gc();

  const memoryAfterAllocation = getMemorySnapshot();

  // Измеряем время выполнения одного kernel,
  // нормализуя время на количество повторений.
  const durations = [];

  for (let i = 0; i < iters; i++) {
    const start = performance.now();

    for (let j = 0; j < batchRepeats; j++) {
      sink += kernel();
    }

    const end = performance.now();

    durations.push((end - start) / batchRepeats);
  }

  const sorted = [...durations].sort((a, b) => a - b);

  const memoryAfterBenchmark = getMemorySnapshot();

  // Node.js сообщает maxRSS в килобайтах.
  const resourceUsage = process.resourceUsage();

  const result = {
    layout,
    n,
    pid: process.pid,

    nodeVersion: process.version,
    platform: `${process.platform} ${process.arch}`,

    warmupIterations: warmup,
    measuredIterations: iters,
    batchRepeats,

    medianMs: percentile(sorted, 0.5),
    p95Ms: percentile(sorted, 0.95),
    iqrMs: percentile(sorted, 0.75) - percentile(sorted, 0.25),

    memory: {
      baseline: memoryBefore,
      afterAllocation: memoryAfterAllocation,
      afterBenchmark: memoryAfterBenchmark,

      maxRssMiB: toMiB(resourceUsage.maxRSS * 1024),

      allocationDelta: {
        heapUsedMiB:
          memoryAfterAllocation.heapUsedMiB - memoryBefore.heapUsedMiB,

        externalMiB:
          memoryAfterAllocation.externalMiB - memoryBefore.externalMiB,

        arrayBuffersMiB:
          memoryAfterAllocation.arrayBuffersMiB - memoryBefore.arrayBuffersMiB,

        rssMiB: memoryAfterAllocation.rssMiB - memoryBefore.rssMiB,
      },
    },

    sink,
  };

  // Только JSON в stdout — родительский процесс
  // использует его для автоматического разбора.
  console.log(JSON.stringify(result));
}

main();
