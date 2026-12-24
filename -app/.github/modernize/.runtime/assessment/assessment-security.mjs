import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { SECURITY_CWE_SKILL_IDS, SECURITY_SKILL_IDS } from "./assessment-catalog.mjs";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));

export function expectedCweRuleIds() {
  const snapshot = path.join(SCRIPT_DIR, "cwe-rule-ids.json");
  if (fs.existsSync(snapshot)) {
    const rules = JSON.parse(fs.readFileSync(snapshot, "utf8"));
    for (const skillId of SECURITY_CWE_SKILL_IDS) {
      if (!Array.isArray(rules[skillId]) || rules[skillId].length === 0
          || new Set(rules[skillId]).size !== rules[skillId].length) {
        throw new Error(`CWE rule inventory is invalid for ${skillId}`);
      }
    }
    return rules;
  }

  const rules = {};
  for (const skillId of SECURITY_CWE_SKILL_IDS) {
    const skillPath = path.resolve(SCRIPT_DIR, "..", "..", skillId, "SKILL.md");
    const content = fs.readFileSync(skillPath, "utf8");
    const ids = [...content.matchAll(/^### (CWE-\d+):/gm)].map((match) => match[1]);
    if (ids.length === 0 || new Set(ids).size !== ids.length) {
      throw new Error(`CWE rule inventory is invalid for ${skillId}`);
    }
    rules[skillId] = ids;
  }
  return rules;
}

export function validateSecurityResult(document, skillId) {
  if (!SECURITY_SKILL_IDS.includes(skillId)) {
    throw new Error(`Unknown security task: ${skillId}`);
  }
  const isCve = skillId === "cve-known-vulnerabilities";
  if (isCve && Array.isArray(document)) {
    for (const [index, value] of document.entries()) {
      if (value?.status !== "FOUND" || typeof value.id !== "string" || !value.id.trim()
          || !Array.isArray(value.evidence?.files) || !value.evidence.files.length
          || !value.evidence.files.every((file) => typeof file === "string" && !!file.trim())
          || typeof value.evidence.explanation !== "string" || !value.evidence.explanation.trim()) {
        throw new Error(`security artifact ${skillId} entry ${index} is not a valid FOUND finding`);
      }
    }
    if (new Set(document.map((value) => value.id)).size !== document.length) {
      throw new Error(`security artifact ${skillId} has duplicate findings`);
    }
    return document;
  }

  const status = document?.status;
  if (status === "not_applicable") {
    const reason = document?.result?.finding;
    if (typeof reason !== "string" || !reason.trim()
        || (document.result.values !== undefined
          && (!Array.isArray(document.result.values) || document.result.values.length > 0))) {
      throw new Error(`security artifact ${skillId} has no not_applicable explanation`);
    }
    return [];
  }
  if (status !== "success") {
    throw new Error(`security artifact ${skillId} has no successful terminal status: ${status ?? "missing"}`);
  }
  const values = document?.result?.values;
  if (!Array.isArray(values)) {
    throw new Error(`security artifact ${skillId} has no terminal rule evidence`);
  }
  if (isCve) {
    return validateSecurityResult(values, skillId);
  }

  const expected = new Set(expectedCweRuleIds()[skillId]);
  const seen = new Set();
  for (const [index, value] of values.entries()) {
    if (!expected.has(value?.id) || seen.has(value.id)) {
      throw new Error(`security artifact ${skillId} has an unexpected or duplicate CWE at entry ${index}`);
    }
    seen.add(value.id);
    if (value.status !== "FOUND" && value.status !== "NOT_FOUND") {
      throw new Error(`security artifact ${skillId} entry ${index} is not FOUND or NOT_FOUND`);
    }
    if (!Array.isArray(value.evidence?.files)
        || !value.evidence.files.every((file) => typeof file === "string" && !!file.trim())
        || typeof value.evidence.explanation !== "string"
        || (value.status === "FOUND" && (!value.evidence.files.length || !value.evidence.explanation.trim()))
        || (value.status === "NOT_FOUND" && (value.evidence.files.length || value.evidence.explanation))) {
      throw new Error(`security artifact ${skillId} entry ${index} has invalid evidence`);
    }
  }
  if (seen.size !== expected.size) {
    throw new Error(`security artifact ${skillId} is missing ${expected.size - seen.size} CWE rules`);
  }
  return values;
}

export function validateRecordedSecurityRun(memoryDir, runId, domains) {
  const results = new Map();
  if (!domains.includes("security")) return results;
  for (const skillId of SECURITY_SKILL_IDS) {
    const resultPath = path.join(memoryDir, "runs", runId, `${skillId}.json`);
    if (!fs.statSync(resultPath, { throwIfNoEntry: false })?.isFile()) {
      throw new Error(`security artifact ${skillId} is missing from run ${runId}`);
    }
    let result;
    try {
      result = JSON.parse(fs.readFileSync(resultPath, "utf8"));
    } catch (error) {
      throw new Error(`security artifact ${skillId} is not valid JSON: ${error.message}`);
    }
    results.set(skillId, validateSecurityResult(result, skillId));
  }
  return results;
}
