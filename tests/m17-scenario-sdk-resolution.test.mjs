import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

/** The SDK is consumed both as compiled JavaScript and directly as TypeScript by legacy regression tests. */
test('M17 scenario helpers resolve through Creator SDK in native TypeScript source tests', () => {
  const config = JSON.parse(readFileSync('packages/creator-sdk/tsconfig.json', 'utf8'));
  assert.equal(config.compilerOptions.rewriteRelativeImportExtensions, true);
  const source = readFileSync('packages/creator-sdk/src/index.ts', 'utf8');
  assert.match(source, /from '\.\/scenarioCompliance\.ts'/);
  const result = spawnSync(process.execPath, ['--experimental-strip-types', '--input-type=module', '-e', `
    import assert from 'node:assert/strict';
    import {validateCreatorScenario, assessCreatorScenario, validateCreatorWorkerDraft} from './packages/creator-sdk/src/index.ts';
    import {validateCreatorScenario as direct} from './packages/creator-sdk/src/scenarioCompliance.ts';
    assert.equal(validateCreatorScenario, direct);
    assert.equal(typeof validateCreatorWorkerDraft, 'function');
    const input = validateCreatorScenario({scenario:'Isolated illiquid price',expected:'No confirmed depeg',checks:[{kind:'excludes',phrase:'confirmed market-wide depeg'}],requireMethodology:true});
    const result = assessCreatorScenario(input, {output:'No sufficient evidence yet',versionMatch:true,methodology:'supplied'});
    assert.equal(result.verdict, 'passed');
    assert.equal(result.complianceProven, false);
  `], {encoding:'utf8'});
  assert.equal(result.status, 0, result.stderr || result.stdout);
});

test('M17 emitted Creator SDK keeps JavaScript specifiers after TypeScript compilation', () => {
  const path = 'packages/creator-sdk/dist/index.js';
  if (!existsSync(path)) return; // Source-only test runs do not require workspace compilation.
  const compiled = readFileSync(path, 'utf8');
  assert.match(compiled, /from ["']\.\/scenarioCompliance\.js["']/);
});
