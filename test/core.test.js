const assert = require('node:assert/strict');
const core = require('../core');

assert.equal(core.slugify('My Great Study!'), 'my-great-study');
assert.equal(core.projectPath('/vault/nordic', 'qa'), '/vault/nordic/projects/qa');
assert.equal(core.manifestPath('/vault/nordic', 'qa'), '/vault/nordic/projects/qa/manifest.json');

const files = core.initialFiles('qa-study', 'QA Study');
assert.ok(files['projects/qa-study/manifest.json']);
assert.ok(files['projects/qa-study/notes/index.md']);
assert.ok(Object.prototype.hasOwnProperty.call(files, 'projects/qa-study/library.bib'));
const manifest = core.parseManifest(files['projects/qa-study/manifest.json']);
assert.equal(manifest.id, 'qa-study');
assert.equal(manifest.title, 'QA Study');
assert.equal(manifest.confidential, false);

const marked = 'Visible.\n<!-- NORDIC_REVIEW PI 2026-12-08 -->\nSecret note\n<!-- /NORDIC_REVIEW -->\n';
assert.ok(core.stripReviews(marked).includes('Visible.'));
assert.ok(!core.stripReviews(marked).includes('Secret note'));
assert.ok(core.reviewBlock('PI', 'Hello').includes('NORDIC_REVIEW PI'));

assert.equal(core.cacheKey('10.1000/QA'), '10.1000_qa');
assert.ok(core.bibtexFor({ doi: '10.1/x', title: 'X' }).includes('doi = {10.1/x}'));

const payload = core.buildJobPayload({
  slug: 'qa-study', title: 'QA', draft: marked, bibtex: '@article{qa}', format: 'tex',
});
assert.equal(payload.type, 'publish');
assert.equal(payload.format, 'tex');
assert.ok(payload.draft.includes('Visible.'));
assert.ok(!payload.draft.includes('Secret note'));

assert.equal(core.apiUrl('https://example.org/', '/api/jobs'), 'https://example.org/api/jobs');

assert.equal(core.isConfidential({ confidential: true }), true);
assert.equal(core.isConfidential(manifest), false);
assert.equal(core.moduleActive({ modules: { search: { active: true } } }, 'search'), true);
assert.equal(core.moduleActive({ modules: { search: { active: false } } }, 'search'), false);
assert.equal(core.resultFileName('job-42', 'tex'), 'result-job-42.tex');
assert.equal(core.sourcesFolder('/vault/nordic', 'qa'), '/vault/nordic/projects/qa/sources');

console.log('Nordic Obsidian core tests: 15 assertions OK');
