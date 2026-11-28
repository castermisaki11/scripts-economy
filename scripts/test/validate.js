// =========================
// validate.js — static analysis สำหรับ scripts-economy
// รันด้วย: node scripts/test/validate.js  (หรือ `bash termux/Tools/mcs/mcs test .`)
// exit 0 = ผ่านทั้งหมด · exit 1 = มีปัญหา
//
// เป็น ES module ตาม "type": "module" ใน package.json — ห้ามใช้ CommonJS
// (คำว่า require ตามด้วยวงเล็บใน comment ก็ทำให้ mcs check เข้าใจผิดได้)
// =========================

import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."); // scripts directory

// ตัด comment ออกก่อนหา import — ตัวอย่าง import ใน comment ทำให้ validator
// คิดว่าเป็น self-import ได้ (เคยเกิดกับ config/index.js, data/index.js,
// core/lastAttackerTracker.js แล้วรายงาน cycle ผิด ๆ 3 รอบ)
function stripComments(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/(^|[^:])\/\/.*$/gm, "$1 ");
}

function walk(dir) {
  let results = [];
  const list = fs.readdirSync(dir);
  list.forEach((file) => {
    const full = path.join(dir, file);
    const stat = fs.statSync(full);
    if (stat.isDirectory()) results = results.concat(walk(full));
    else if (full.endsWith(".js")) results.push(full);
  });
  return results;
}

function readSource(fp) {
  return stripComments(fs.readFileSync(fp, "utf8"));
}

function checkSyntax(files) {
  const fail = [];
  files.forEach((fp) => {
    try {
      execFileSync(process.execPath, ["--check", fp], { stdio: "ignore" });
    } catch (e) {
      fail.push({ file: fp, error: e.message });
    }
  });
  return { pass: files.length - fail.length, fail };
}

// หา import จริง ๆ (ไม่นับ comment) — รองรับทั้ง import ... from และ
// export ... from (re-export ก็เป็น dependency เหมือนกัน)
function findDependencies(source) {
  const deps = [];
  const re = /(?:import|export)\s+[^;]*?from\s+['"]([^'"]+)['"]/g;
  let m;
  while ((m = re.exec(source)) !== null) deps.push(m[1]);
  return deps;
}

function resolveImport(spec, fromDir) {
  // @minecraft/* เป็น external ของ Sandbox, node:* เป็น builtin ของ validator
  if (spec.startsWith("@") || spec.startsWith("minecraft") || spec.startsWith("node:")) {
    return { external: true };
  }
  let rel = spec;
  if (!rel.endsWith(".js")) rel += ".js";
  const candidate = path.resolve(fromDir, rel);
  if (fs.existsSync(candidate)) return { path: candidate, exists: true };
  const idx = path.resolve(fromDir, spec, "index.js");
  if (fs.existsSync(idx)) return { path: idx, exists: true };
  return { path: candidate, exists: false };
}

function checkImports(files) {
  const fail = [];
  files.forEach((fp) => {
    const source = readSource(fp);
    for (const spec of findDependencies(source)) {
      const resolved = resolveImport(spec, path.dirname(fp));
      if (!resolved.external && !resolved.exists) {
        fail.push({ file: fp, spec, resolved: resolved.path });
      }
    }
  });
  return { fail };
}

function checkDuplicateExports(files) {
  const fail = [];
  const exportRegex = /export\s+(?:function|const|let|var|class)\s+(\w+)/g;
  // รวม `export { foo }` / `export { foo as bar }` ด้วย — เคยมีกรณี
  // ประกาศ `export function addLog` ซ้ำกับ `export { addLog }` ที่ท้ายไฟล์
  const exportListRegex = /export\s*\{([^}]*)\}/g;
  files.forEach((fp) => {
    const source = readSource(fp);
    const names = {};
    const add = (name) => {
      if (names[name]) fail.push({ file: fp, name });
      names[name] = true;
    };
    let m;
    while ((m = exportRegex.exec(source)) !== null) add(m[1]);
    while ((m = exportListRegex.exec(source)) !== null) {
      m[1].split(",").forEach((part) => {
        const name = part.trim().split(/\s+as\s+/).pop().trim();
        if (/^\w+$/.test(name)) add(name);
      });
    }
  });
  return { fail };
}

function buildImportGraph(files) {
  const graph = {};
  files.forEach((fp) => {
    graph[fp] = [];
    const source = readSource(fp);
    for (const spec of findDependencies(source)) {
      const resolved = resolveImport(spec, path.dirname(fp));
      if (!resolved.external && resolved.exists) graph[fp].push(resolved.path);
    }
  });
  return graph;
}

function detectCycles(graph) {
  const WHITE = 0;
  const GRAY = 1;
  const BLACK = 2;
  const color = {};
  const cycles = [];
  Object.keys(graph).forEach((k) => (color[k] = WHITE));
  const dfs = (node, stack) => {
    color[node] = GRAY;
    stack.push(node);
    for (const nbr of graph[node]) {
      if (color[nbr] === GRAY) {
        const idx = stack.indexOf(nbr);
        cycles.push(stack.slice(idx).concat(nbr));
      } else if (color[nbr] === WHITE) {
        dfs(nbr, stack);
      }
    }
    stack.pop();
    color[node] = BLACK;
  };
  Object.keys(graph).forEach((n) => {
    if (color[n] === WHITE) dfs(n, []);
  });
  return cycles;
}

function checkSafeAsyncImport(files) {
  const fail = [];
  files.forEach((fp) => {
    if (fp.endsWith("asyncUtils.js")) return;
    const source = readSource(fp);
    if (!/safeAsync\s*\(/.test(source)) return;
    const hasImport = /import\s*\{[^}]*safeAsync[^}]*\}\s+from\s+['"][^'"]+['"]/.test(source);
    if (!hasImport) fail.push({ file: fp, reason: "uses safeAsync but no import" });
  });
  return { fail };
}

function checkGetContainerSize(files) {
  const callSites = [];
  files.forEach((fp) => {
    if (fp.endsWith("validate.js")) return; // ไม่นับโค้ดใน validator เอง
    if (/getContainerSize\s*\(/.test(readSource(fp))) callSites.push(fp);
  });
  const defFiles = files.filter((fp) => /function\s+getContainerSize/.test(readSource(fp)));
  return { defined: defFiles.length > 0, callSites, defFiles };
}

function checkBankBalance(files) {
  const econFile = files.find((fp) => fp.endsWith("economyUtils.js"));
  const econSource = readSource(econFile);
  const exported = /export\s+function\s+getBankBalance/.test(econSource);
  const importers = [];
  files.forEach((fp) => {
    if (/import\s*\{[^}]*getBankBalance[^}]*\}\s+from\s+['"][^'"]+economyUtils['"]/.test(readSource(fp))) {
      importers.push(fp);
    }
  });
  return { exported, econFile, importers };
}

function checkPlayerLookup(files) {
  const file = files.find((fp) => fp.endsWith("playerUtils.js"));
  const source = readSource(file);
  const required = ["findOnlinePlayerById", "findOnlinePlayerByName", "findOnlinePlayerByIdOrName"];
  // ใช้ string concatenation + \\b — ถ้าเขียน \b ใน template literal จะกลายเป็น
  // backspace ทำให้ regex ไม่ match เลย (bug เดิมของ validator)
  const missing = required.filter((name) => !new RegExp("export\\s+function\\s+" + name + "\\b").test(source));
  return { file, missing };
}

function rel(fp) {
  return path.relative(ROOT, fp);
}

function main() {
  const files = walk(ROOT);
  console.log(`Scanning ${files.length} .js files`);

  const results = {};
  results.syntax = checkSyntax(files);
  results.imports = checkImports(files);
  results.duplicates = checkDuplicateExports(files);
  results.cycles = { cycles: detectCycles(buildImportGraph(files)) };
  results.safeAsyncImport = checkSafeAsyncImport(files);
  results.containerSize = checkGetContainerSize(files);
  results.bankBalance = checkBankBalance(files);
  results.playerLookup = checkPlayerLookup(files);

  let totalFails = 0;
  console.log("\n=== Report ===");
  console.log(`[1] Syntax validation: ${results.syntax.fail.length} failures`);
  results.syntax.fail.forEach((f) => console.log(`    ${rel(f.file)}: ${f.error.split("\n")[0]}`));
  totalFails += results.syntax.fail.length;
  console.log(`[2] Import resolution: ${results.imports.fail.length} failures`);
  results.imports.fail.forEach((f) => console.log(`    ${rel(f.file)} -> ${f.spec}`));
  totalFails += results.imports.fail.length;
  console.log(`[3] Duplicate exports: ${results.duplicates.fail.length} failures`);
  results.duplicates.fail.forEach((f) => console.log(`    ${rel(f.file)}: ${f.name}`));
  totalFails += results.duplicates.fail.length;
  console.log(`[4] Circular imports: ${results.cycles.cycles.length} cycles`);
  results.cycles.cycles.forEach((c) => console.log(`    ${c.map(rel).join(" -> ")}`));
  totalFails += results.cycles.cycles.length;
  console.log(`[5] safeAsync missing import: ${results.safeAsyncImport.fail.length} failures`);
  results.safeAsyncImport.fail.forEach((f) => console.log(`    ${rel(f.file)}`));
  totalFails += results.safeAsyncImport.fail.length;
  console.log(`[6] getContainerSize defined: ${results.containerSize.defined ? "YES" : "NO"}`);
  if (!results.containerSize.defined) {
    console.log(`    called by: ${results.containerSize.callSites.map(rel).join(", ")}`);
    totalFails++;
  }
  console.log(`[7] getBankBalance exported: ${results.bankBalance.exported ? "YES" : "NO"}`);
  if (!results.bankBalance.exported) totalFails++;
  console.log(`[8] player lookup exports missing: ${results.playerLookup.missing.length}`);
  if (results.playerLookup.missing.length) {
    console.log(`    ${results.playerLookup.missing.join(", ")}`);
    totalFails++;
  }

  if (totalFails === 0) {
    console.log("\nALL CHECKS PASSED");
    process.exit(0);
  }
  console.log("\nFAILURES DETECTED");
  process.exit(1);
}

main();
