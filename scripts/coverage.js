import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, fileURLToPath as fromFileUrl, pathToFileURL } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const COV_DIR = path.join(ROOT, ".v8-coverage");
const shimLoaderPath = path.join(COV_DIR, "vitest-shim-loader.js");
const shimModulePath = path.join(COV_DIR, "vitest-shim.js");
const registerPath = path.join(COV_DIR, "register.js");

// If invoked as the inner test runner worker:
if (process.env.RUN_NATIVE_V8_TESTS === "1") {
  await runNativeTests();
  process.exit(0);
}

// 1. Run standard Vitest first to verify full test suite under Vitest runner
execFileSync("npx", ["vitest", "run"], {
  cwd: ROOT,
  stdio: "inherit",
});

// 2. Run native ESM under NODE_V8_COVERAGE so V8 records exact byte-offset coverage on real files
fs.rmSync(COV_DIR, { recursive: true, force: true });
fs.mkdirSync(COV_DIR, { recursive: true });

fs.writeFileSync(
  shimModulePath,
  `
import * as chai from "chai";

const suites = [];
let current hooks = [];

export function describe(name, fn) {
  suites.push({ name, fn });
}

const activeQueue = [];
let activeAfterEach = [];
let activeBeforeEach = [];

export function beforeEach(fn) {
  activeBeforeEach.push(fn);
}

export function afterEach(fn) {
  activeAfterEach.push(fn);
}

export function it(name, fn) {
  activeQueue.push({ name, fn });
}

export const test = it;

export function expect(actual) {
  return {
    toBe(expected) {
      chai.expect(actual).to.equal(expected);
    },
    toEqual(expected) {
      chai.expect(actual).to.deep.equal(expected);
    },
    toBeCloseTo(expected, precision = 2) {
      const delta = Math.pow(10, -precision) / 2;
      chai.expect(actual).to.be.closeTo(expected, delta);
    },
    toBeGreaterThan(expected) {
      chai.expect(actual).to.be.greaterThan(expected);
    },
    toBeGreaterThanOrEqual(expected) {
      chai.expect(actual).to.be.at.least(expected);
    },
    toBeLessThan(expected) {
      chai.expect(actual).to.be.lessThan(expected);
    },
    toBeLessThanOrEqual(expected) {
      chai.expect(actual).to.be.at.most(expected);
    },
    toContain(item) {
      chai.expect(actual).to.include(item);
    },
    toHaveLength(len) {
      chai.expect(actual).to.have.lengthOf(len);
    },
    toMatch(regex) {
      chai.expect(actual).to.match(regex);
    },
    toBeTruthy() {
      chai.expect(Boolean(actual)).to.equal(true);
    },
    toBeFalsy() {
      chai.expect(Boolean(actual)).to.equal(false);
    },
    toBeDefined() {
      chai.expect(actual).to.not.be.undefined;
    },
    toBeNull() {
      chai.expect(actual).to.be.null;
    },
    get not() {
      return {
        toBe(expected) {
          chai.expect(actual).to.not.equal(expected);
        },
        toEqual(expected) {
          chai.expect(actual).to.not.deep.equal(expected);
        },
        toContain(item) {
          chai.expect(actual).to.not.include(item);
        },
        toBeNull() {
          chai.expect(actual).to.not.be.null;
        },
      };
    },
  };
}

export async function __drainSuites() {
  while (suites.length > 0) {
    const s = suites.shift();
    activeQueue.length = 0;
    activeBeforeEach = [];
    activeAfterEach = [];
    s.fn();
    const tests = [...activeQueue];
    const befores = [...activeBeforeEach];
    const afters = [...activeAfterEach];
    for (const t of tests) {
      for (const b of befores) await b();
      await t.fn();
      for (const a of afters) await a();
    }
  }
}
`.replace("let current hooks = [];", ""),
);

fs.writeFileSync(
  shimLoaderPath,
  `
export async function resolve(specifier, context, nextResolve) {
  if (specifier === "vitest") {
    return {
      shortCircuit: true,
      url: ${JSON.stringify(pathToFileURL(shimModulePath).href)},
    };
  }
  return nextResolve(specifier, context);
}
`,
);

fs.writeFileSync(
  registerPath,
  `
import { register } from "node:module";
register(${JSON.stringify(pathToFileURL(shimLoaderPath).href)});
`,
);

execFileSync(
  process.execPath,
  ["--import", pathToFileURL(registerPath).href, fileURLToPath(import.meta.url)],
  {
    cwd: ROOT,
    stdio: "inherit",
    env: {
      ...process.env,
      RUN_NATIVE_V8_TESTS: "1",
      NODE_V8_COVERAGE: COV_DIR,
    },
  },
);

async function runNativeTests() {
  const { __drainSuites } = await import(pathToFileURL(shimModulePath).href);
  const testDir = path.join(ROOT, "tests");
  const testFiles = fs
    .readdirSync(testDir)
    .filter((f) => f.endsWith(".test.js"))
    .sort();
  for (const tf of testFiles) {
    await import(pathToFileURL(path.join(testDir, tf)).href);
    await __drainSuites();
  }
}

// 3. Analyze collected V8 coverage JSON files
const covFiles = fs
  .readdirSync(COV_DIR)
  .filter((f) => f.endsWith(".json"))
  .map((f) => path.join(COV_DIR, f));

const trackedFiles = new Map();

function resolveScriptPath(url) {
  if (!url) return null;
  let candidate = url;
  if (candidate.startsWith("file://")) {
    try {
      candidate = fromFileUrl(candidate);
    } catch {
      return null;
    }
  }
  candidate = candidate.split("?")[0];
  if (!path.isAbsolute(candidate)) return null;
  if (!candidate.startsWith(ROOT)) return null;
  return candidate;
}

function isTrackedProjectFile(url) {
  const filePath = resolveScriptPath(url);
  if (!filePath) return false;
  const rel = path.relative(ROOT, filePath).replace(/\\/g, "/");
  if (
    rel.startsWith("node_modules/") ||
    rel.startsWith("tests/") ||
    rel.startsWith("scripts/") ||
    rel.startsWith("dist/") ||
    rel.startsWith(".v8-coverage/") ||
    rel === "src/main.js" ||
    rel === "src/scenes/NeonTokyoScene.js" ||
    rel === "src/scenes/NeonTokyo3dScene.js" ||
    rel === "server/lanServer.js" ||
    rel === "vite.config.js"
  ) {
    return false;
  }
  return (
    (rel.startsWith("src/") || rel.startsWith("server/")) && rel.endsWith(".js")
  );
}

const TARGET_DIRS = ["src/core", "src/net", "src/audio"];
const TARGET_FILES = ["server/lanRelayPlugin.js"];

function registerFileForCoverage(filePath) {
  if (trackedFiles.has(filePath) || !fs.existsSync(filePath)) return;
  const source = fs.readFileSync(filePath, "utf8");
  const lines = source.split("\n");
  const lineBounds = [];
  let offset = 0;
  for (let i = 0; i < lines.length; i += 1) {
    const len = lines[i].length;
    const trimmed = lines[i].trim();
    const executable =
      trimmed.length > 0 &&
      !trimmed.startsWith("//") &&
      !trimmed.startsWith("/*") &&
      !trimmed.startsWith("*") &&
      !trimmed.startsWith("import ") &&
      !trimmed.startsWith("from ") &&
      trimmed !== "}" &&
      trimmed !== "});" &&
      trimmed !== "};" &&
      trimmed !== ");" &&
      trimmed !== "];";
    lineBounds.push({
      line: i + 1,
      start: offset,
      end: offset + len,
      executable,
    });
    offset += len + 1;
  }

  trackedFiles.set(filePath, {
    filePath,
    rel: path.relative(ROOT, filePath).replace(/\\/g, "/"),
    source,
    lineBounds,
    byteCounts: new Int32Array(source.length + 1).fill(0),
    functions: new Map(),
    branches: new Map(),
  });
}

for (const dir of TARGET_DIRS) {
  const fullDir = path.join(ROOT, dir);
  if (fs.existsSync(fullDir)) {
    for (const f of fs.readdirSync(fullDir)) {
      if (f.endsWith(".js")) {
        registerFileForCoverage(path.join(fullDir, f));
      }
    }
  }
}
for (const f of TARGET_FILES) {
  registerFileForCoverage(path.join(ROOT, f));
}

for (const covFile of covFiles) {
  const data = JSON.parse(fs.readFileSync(covFile, "utf8"));
  for (const script of data.result || []) {
    if (!isTrackedProjectFile(script.url)) continue;
    const filePath = resolveScriptPath(script.url);
    if (!filePath || !fs.existsSync(filePath)) continue;

    registerFileForCoverage(filePath);
    const entry = trackedFiles.get(filePath);

    const allRanges = [];
    for (const fn of script.functions || []) {
      const ranges = fn.ranges || [];
      if (ranges.length === 0) continue;

      const outer = ranges[0];
      if (outer.startOffset > 0 || fn.functionName) {
        const fnKey = `${fn.functionName || "anon"}@${outer.startOffset}:${outer.endOffset}`;
        const prev = entry.functions.get(fnKey) || 0;
        entry.functions.set(fnKey, prev + outer.count);
      }

      for (const r of ranges) {
        allRanges.push(r);
      }

      for (let i = 1; i < ranges.length; i += 1) {
        const br = ranges[i];
        const brKey = `${br.startOffset}:${br.endOffset}`;
        const prevBr = entry.branches.get(brKey) || 0;
        entry.branches.set(brKey, prevBr + br.count);
      }
    }

    // Sort ranges from outermost (largest span) to innermost (smallest span)
    // so inner unexecuted functions/branches (count: 0) accurately override outer module counts
    allRanges.sort(
      (a, b) => b.endOffset - b.startOffset - (a.endOffset - a.startOffset),
    );
    const scriptByteCounts = new Int32Array(entry.source.length + 1).fill(0);
    for (const r of allRanges) {
      const start = Math.max(0, Math.min(entry.source.length, r.startOffset));
      const end = Math.max(0, Math.min(entry.source.length, r.endOffset));
      for (let idx = start; idx < end; idx += 1) {
        scriptByteCounts[idx] = r.count;
      }
    }
    for (let idx = 0; idx < scriptByteCounts.length; idx += 1) {
      entry.byteCounts[idx] += scriptByteCounts[idx];
    }
  }
}

console.log("\n================================================================================");
console.log("  TOKYO SAIYAN SHOWDOWN — V8 NATIVE COVERAGE REPORT");
console.log("================================================================================");
console.log(
  `${"File".padEnd(36)} | ${"Lines".padStart(8)} | ${"Funcs".padStart(8)} | ${"Branches".padStart(8)} | Uncovered Lines`,
);
console.log("--------------------------------------------------------------------------------");

let totalExecLines = 0;
let totalCovLines = 0;
let totalFuncs = 0;
let totalCovFuncs = 0;
let totalBranches = 0;
let totalCovBranches = 0;

const sortedEntries = Array.from(trackedFiles.values()).sort((a, b) =>
  a.rel.localeCompare(b.rel),
);

for (const entry of sortedEntries) {
  let execLines = 0;
  let covLines = 0;
  const uncovered = [];

  for (const lb of entry.lineBounds) {
    if (!lb.executable) continue;
    execLines += 1;
    let hit = false;
    for (let idx = lb.start; idx <= lb.end; idx += 1) {
      if (entry.byteCounts[idx] > 0) {
        hit = true;
        break;
      }
    }
    if (hit) {
      covLines += 1;
    } else {
      uncovered.push(lb.line);
    }
  }

  const fnTotal = entry.functions.size || 1;
  const fnCov =
    entry.functions.size === 0
      ? 0
      : Array.from(entry.functions.values()).filter((c) => c > 0).length;

  const brTotal = entry.branches.size || 1;
  const brCov =
    entry.branches.size === 0
      ? (covLines > 0 ? 1 : 0)
      : Array.from(entry.branches.values()).filter((c) => c > 0).length;

  totalExecLines += execLines;
  totalCovLines += covLines;
  totalFuncs += fnTotal;
  totalCovFuncs += fnCov;
  totalBranches += brTotal;
  totalCovBranches += brCov;

  const linePct = ((covLines / Math.max(1, execLines)) * 100).toFixed(1) + "%";
  const fnPct = ((fnCov / fnTotal) * 100).toFixed(1) + "%";
  const brPct = ((brCov / brTotal) * 100).toFixed(1) + "%";

  const uncStr =
    uncovered.length > 8
      ? `${uncovered.slice(0, 8).join(",")},... (+${uncovered.length - 8})`
      : uncovered.join(",");

  console.log(
    `${entry.rel.padEnd(36)} | ${linePct.padStart(8)} | ${fnPct.padStart(8)} | ${brPct.padStart(8)} | ${uncStr}`,
  );
}

const overallLinePct = (totalCovLines / Math.max(1, totalExecLines)) * 100;
const overallFnPct = (totalCovFuncs / Math.max(1, totalFuncs)) * 100;
const overallBrPct = (totalCovBranches / Math.max(1, totalBranches)) * 100;

console.log("--------------------------------------------------------------------------------");
console.log(
  `${"ALL FILES".padEnd(36)} | ${(overallLinePct.toFixed(2) + "%").padStart(8)} | ${(overallFnPct.toFixed(2) + "%").padStart(8)} | ${(overallBrPct.toFixed(2) + "%").padStart(8)} |`,
);
console.log("================================================================================\n");

fs.rmSync(COV_DIR, { recursive: true, force: true });

if (overallLinePct < 95 || overallFnPct < 95) {
  console.error(
    `❌ Coverage below 95% threshold (Lines: ${overallLinePct.toFixed(2)}%, Functions: ${overallFnPct.toFixed(2)}%)`,
  );
  process.exit(1);
}
