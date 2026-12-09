(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.NordicCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function join() {
    return Array.from(arguments).filter(Boolean).join('/').replace(/\/+/g, '/');
  }

  function slugify(value) {
    return String(value || '').toLowerCase().trim()
      .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'study';
  }

  function projectPath(vaultRoot, slug) {
    return join(vaultRoot, 'projects', slug);
  }

  function manifestPath(vaultRoot, slug) {
    return join(projectPath(vaultRoot, slug), 'manifest.json');
  }

  function nowIso() {
    return new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
  }

  function initialFiles(slug, title) {
    const manifest = {
      id: slug,
      title: title,
      created_at: nowIso(),
      template: 'imrad',
      confidential: false,
      org_id: '',
      adapter: 'obsidian',
    };
    return {
      [join('projects', slug, 'manifest.json')]: JSON.stringify(manifest, null, 2),
      [join('projects', slug, 'notes', 'index.md')]:
        `# ${title}\n\n## Introduction\n## Methods\n## Results\n## Discussion\n`,
      [join('projects', slug, 'library.bib')]: '',
      [join('projects', slug, 'draft', 'manuscript.md')]:
        `# ${title}\n\n## Abstract\n## Introduction\n`,
      [join('projects', slug, 'reviews', 'notes.md')]: '',
      [join('projects', slug, 'figures', '.gitkeep')]: '',
    };
  }

  function parseManifest(text) {
    try { return JSON.parse(text || '{}'); } catch (e) { return {}; }
  }

  function serializeManifest(manifest) {
    return JSON.stringify(manifest, null, 2);
  }

  function stripReviews(text) {
    return String(text || '').replace(
      /<!--\s*NORDIC_REVIEW[\s\S]*?<!--\s*\/NORDIC_REVIEW\s*-->/gi, ''
    ).replace(/```nordic-review[\s\S]*?```/gi, '');
  }

  function reviewBlock(author, text) {
    const time = nowIso();
    return `\n<!-- NORDIC_REVIEW ${author} ${time} -->\n${text}\n<!-- /NORDIC_REVIEW -->\n`;
  }

  function cacheKey(identifier) {
    return String(identifier || '').toLowerCase().trim()
      .replace(/[^a-z0-9._-]+/g, '_').replace(/^_+|_+$/g, '') || 'source';
  }

  function bibtexFor(result) {
    const doi = String(result && result.doi || '');
    const title = String(result && result.title || 'Untitled');
    return `@article{${cacheKey(doi || title)},\n  title = {${title}},\n  doi = {${doi}}\n}\n`;
  }

  function buildJobPayload(input) {
    const data = input || {};
    return {
      type: 'publish',
      format: data.format || 'tex',
      project_id: data.slug || data.project_id,
      title: data.title || data.slug || 'Untitled study',
      draft: stripReviews(data.draft || ''),
      bibtex: data.bibtex || '',
      figures: Array.isArray(data.figures) ? data.figures : [],
    };
  }

  function apiUrl(base, path) {
    return String(base || 'https://www.nordiclab.app').replace(/\/+$/, '') + path;
  }

  function isConfidential(manifest) {
    return Boolean(manifest && manifest.confidential);
  }

  function moduleActive(entitlements, module) {
    const modules = entitlements && entitlements.modules;
    return Boolean(modules && modules[module] && modules[module].active);
  }

  function resultFileName(jobId, format) {
    const ext = String(format || 'tex') === 'tex' ? 'tex' : String(format || 'tex');
    return `result-${String(jobId).replace(/[^a-zA-Z0-9_-]/g, '')}.${ext}`;
  }

  function sourcesFolder(vaultRoot, slug) {
    return join(projectPath(vaultRoot, slug), 'sources');
  }


  let templateFs = null, templatePath = null;
  try { templateFs = require('fs'); templatePath = require('path'); } catch (e) { /* browser build */ }

  function templateCatalog() {
    if (!templateFs || !templatePath) return { free: [], locked: [] };
    try {
      const file = templatePath.join(__dirname, 'templates', 'core.json');
      return JSON.parse(templateFs.readFileSync(file, 'utf8'));
    } catch (e) { return { free: [], locked: [] }; }
  }

  function freeTemplates() { return templateCatalog().free || []; }
  function premiumTemplates() { return templateCatalog().locked || []; }

  return {
    join, slugify, projectPath, manifestPath, initialFiles, parseManifest,
    serializeManifest, stripReviews, reviewBlock, cacheKey, bibtexFor,
    buildJobPayload, apiUrl, isConfidential, moduleActive, resultFileName,
    sourcesFolder, templateCatalog, freeTemplates, premiumTemplates,
  };
});
