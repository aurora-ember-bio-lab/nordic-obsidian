const obsidian = require('obsidian');
const core = require('./core');

const DEFAULT_SETTINGS = {
  apiBase: 'https://www.nordiclab.app',
  token: '',
  vaultFolder: 'nordic',
  orgId: '',
};

class NordicPrompt extends obsidian.Modal {
  constructor(app, title, label, value, onSubmit) {
    super(app);
    this.titleText = title;
    this.labelText = label;
    this.initialValue = value || '';
    this.onSubmit = onSubmit;
  }
  onOpen() {
    const { contentEl } = this;
    contentEl.createEl('h2', { text: this.titleText });
    const input = new obsidian.TextComponent(contentEl)
      .setPlaceholder(this.labelText)
      .setValue(this.initialValue);
    input.inputEl.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        this.close();
        this.onSubmit(input.getValue().trim());
      }
    });
    new obsidian.Setting(contentEl)
      .addButton((button) => button.setButtonText('OK').setCta().onClick(() => {
        this.close();
        this.onSubmit(input.getValue().trim());
      }));
    input.inputEl.focus();
  }
  onClose() { this.contentEl.empty(); }
}

class NordicSettingTab extends obsidian.PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }
  display() {
    const { containerEl } = this;
    containerEl.empty();
    containerEl.createEl('h2', { text: 'Nordic local notebook' });
    new obsidian.Setting(containerEl)
      .setName('API base URL')
      .setDesc('NordicLab backend address.')
      .addText((text) => text.setValue(this.plugin.settings.apiBase)
        .onChange(async (value) => {
          this.plugin.settings.apiBase = value;
          await this.plugin.saveSettings();
        }));
    new obsidian.Setting(containerEl)
      .setName('Personal access token')
      .setDesc('nk_live_* token from nordiclab.app. Stored locally in Obsidian settings.')
      .addText((text) => text.setValue(this.plugin.settings.token)
        .onChange(async (value) => {
          this.plugin.settings.token = value;
          await this.plugin.saveSettings();
        }));
    new obsidian.Setting(containerEl)
      .setName('Vault folder')
      .setDesc('Folder inside the Obsidian vault holding Nordic studies.')
      .addText((text) => text.setValue(this.plugin.settings.vaultFolder)
        .onChange(async (value) => {
          this.plugin.settings.vaultFolder = value;
          await this.plugin.saveSettings();
        }));
    new obsidian.Setting(containerEl)
      .setName('Organisation ID')
      .setDesc('Optional lab ID for the shared literature pool.')
      .addText((text) => text.setValue(this.plugin.settings.orgId)
        .onChange(async (value) => {
          this.plugin.settings.orgId = value;
          await this.plugin.saveSettings();
        }));
  }
}

class NordicPlugin extends obsidian.Plugin {
  async onload() {
    await this.loadSettings();
    this.addSettingTab(new NordicSettingTab(this.app, this));

    this.addCommand({
      id: 'new-study', name: 'New study project',
      callback: () => this.prompt('Study slug', 'my-study', (slug) => {
        if (!slug) return;
        this.prompt('Study title', slug, async (title) => {
          await this.createStudy(slug, title || slug);
        });
      }),
    });

    this.addCommand({
      id: 'search-literature', name: 'Search literature (paid)',
      callback: async () => {
        if (!this.settings.token) return new obsidian.Notice('Set your Nordic token in settings');
        if (!await this.ensureEntitlement('search')) return;
        this.prompt('Search query', '', async (query) => {
          if (!query) return;
          const response = await this.api('/api/parser/search', 'POST', { q: query, limit: 10 });
          if (!response || response.error) {
            return new obsidian.Notice('Nordic search failed: ' + (response && response.error || 'no response'));
          }
          const results = response.results || [];
          for (const item of results) {
            const key = core.cacheKey(item.doi || item.title || item.id || 'source');
            await this.writeFile(core.join(this.settings.vaultFolder, 'projects', this.currentSlug() || 'study', 'sources', key + '.json'), JSON.stringify(item, null, 2));
            await this.appendFile(core.join(this.settings.vaultFolder, 'projects', this.currentSlug() || 'study', 'library.bib'), core.bibtexFor(item));
          }
          new obsidian.Notice(`Nordic: ${results.length} result(s) saved${response.cached ? ' from cache' : ''}`);
        });
      },
    });

    this.addCommand({
      id: 'prepare-publication', name: 'Prepare publication',
      callback: async () => {
        if (!this.settings.token) return new obsidian.Notice('Set your Nordic token in settings');
        const slug = this.currentSlug();
        if (!slug) return new obsidian.Notice('Open a study note first');
        const root = core.join(this.settings.vaultFolder, 'projects', slug);
        const manifest = core.parseManifest(await this.readFile(core.join(root, 'manifest.json')));
        if (core.isConfidential(manifest)) {
          return new obsidian.Notice('This study is confidential; cloud publication is blocked');
        }
        if (!await this.ensureEntitlement('publish')) return;
        const draft = await this.readFile(core.join(root, 'draft', 'manuscript.md'));
        const bib = await this.readFile(core.join(root, 'library.bib'));
        const response = await this.api('/api/jobs', 'POST',
          core.buildJobPayload({ slug, title: manifest.title, draft, bibtex: bib, format: 'tex' }));
        if (!response || !response.job_id) return new obsidian.Notice('Nordic: job submission failed');
        const id = response.job_id;
        new obsidian.Notice('Nordic: job ' + id + ' queued');
        for (let attempt = 0; attempt < 24; attempt++) {
          await new Promise((resolve) => setTimeout(resolve, 5000));
          const status = await this.api('/api/jobs/' + encodeURIComponent(id), 'GET');
          if (status && status.status === 'done') {
            await this.writeFile(core.join(root, 'draft', core.resultFileName(id, status.format)), status.result || '');
            new obsidian.Notice('Nordic: publication ready');
            return;
          }
          if (status && status.status === 'failed') {
            new obsidian.Notice('Nordic: job failed - ' + (status.error || 'unknown'));
            return;
          }
        }
        new obsidian.Notice('Nordic: job is still running; check later');
      },
    });

    this.addCommand({
      id: 'add-review-note', name: 'Add PI review note',
      callback: () => this.prompt('Review note', '', (text) => {
        if (!text) return;
        const editor = this.app.workspace.activeEditor && this.app.workspace.activeEditor.editor;
        if (!editor) return new obsidian.Notice('Open a note first');
        editor.replaceSelection(core.reviewBlock('PI', text));
      }),
    });

    this.addCommand({
      id: 'team-sync', name: 'Team sync (Git)',
      callback: () => {
        const slug = this.currentSlug();
        if (!slug) return new obsidian.Notice('Open a study note first');
        const dir = core.join(this.app.vault.adapter.basePath || '', this.settings.vaultFolder, 'projects', slug);
        try {
          const cp = require('child_process');
          cp.execFile('git', ['-C', dir, 'pull', '--rebase'], {}, (error, stdout) => {
            if (error) return new obsidian.Notice('Nordic: git pull failed - ' + error.message);
            cp.execFile('git', ['-C', dir, 'push'], {}, (pushError) => {
              new obsidian.Notice(pushError ? 'Nordic: git push failed' : 'Nordic: team sync complete');
            });
          });
        } catch (error) {
          new obsidian.Notice('Git sync is desktop-only: ' + error.message);
        }
      },
    });

    this.addCommand({
      id: 'billing', name: 'Buy article pack',
      callback: () => this.prompt('Article pack', 'articles-20', async (pack) => {
        if (!pack) return;
        const response = await this.api('/api/create-topup-session', 'POST', { packId: pack });
        if (response && response.url) window.open(response.url, '_blank');
        else new obsidian.Notice('Could not open billing: ' + (response && response.error || 'no response'));
      }),
    });

    this.addCommand({
      id: 'template-new', name: 'New note from free template',
      callback: () => this.prompt('Free template id', 'ieee-paper', async (id) => {
        if (!id) return;
        const template = core.freeTemplates().find((t) => t.id === id || t.name === id);
        if (!template) return new obsidian.Notice('Unknown free template: ' + id);
        const path = core.join(this.settings.vaultFolder, 'projects', 'notes', core.cacheKey(id) + '.md');
        await this.writeFile(path, template.body);
        new obsidian.Notice('Created ' + path + ' (free, no updates)');
      }),
    });

    this.addCommand({
      id: 'template-buy', name: 'Buy and import premium template',
      callback: () => this.prompt('Premium template id', 'nature-submission', async (id) => {
        if (!id) return;
        if (!token()) return new obsidian.Notice('Set nordic.token in settings');
        const response = await this.api('GET', '/api/template-store/' + encodeURIComponent(id) + '/download');
        if (!response || !response.body) return new obsidian.Notice('Purchase failed');
        const path = core.join(this.settings.vaultFolder, 'projects', 'notes', core.cacheKey(id) + '.md');
        await this.writeFile(path, response.body);
        new obsidian.Notice('Imported ' + path + (response.charged ? ' (1 credit)' : ' (already owned)'));
      }),
    });

    this.addCommand({
      id: 'show-cache', name: 'Show cached sources',
      callback: async () => {
        const slug = this.currentSlug();
        if (!slug) return new obsidian.Notice('Open a study note first');
        const folder = core.sourcesFolder(this.settings.vaultFolder, slug);
        try {
          const listing = await this.app.vault.adapter.list(folder);
          const names = (listing.files || []).map((path) => path.split('/').pop());
          new obsidian.Notice(names.length ? 'Cached: ' + names.join(', ') : 'No cached sources yet');
        } catch (error) {
          new obsidian.Notice('No cache folder yet');
        }
      },
    });
  }

  async ensureEntitlement(module) {
    const response = await this.api('/api/me/entitlements', 'GET');
    if (!response || !core.moduleActive(response, module)) {
      new obsidian.Notice(`Nordic: ${module} module is not active. Use "Open billing page".`);
      return false;
    }
    return true;
  }

  prompt(title, initial, onSubmit) {
    new NordicPrompt(this.app, title, title, initial, onSubmit).open();
  }

  async createStudy(slug, title) {
    const safeSlug = core.slugify(slug);
    for (const [path, content] of Object.entries(core.initialFiles(safeSlug, title))) {
      await this.writeFile(core.join(this.settings.vaultFolder, path), content);
    }
    new obsidian.Notice('Nordic: study ' + safeSlug + ' created');
  }

  currentSlug() {
    const file = this.app.workspace.getActiveFile();
    if (!file) return null;
    const parts = file.path.split('/');
    const index = parts.indexOf('projects');
    return index >= 0 && parts[index + 1] ? parts[index + 1] : null;
  }

  async readFile(path) {
    const file = this.app.vault.getAbstractFileByPath(path);
    if (!file) return '';
    try { return await this.app.vault.adapter.read(path); } catch (e) { return ''; }
  }

  async writeFile(path, content) {
    const dir = path.split('/').slice(0, -1).join('/');
    if (dir) {
      let current = '';
      for (const part of dir.split('/')) {
        current = current ? current + '/' + part : part;
        if (!this.app.vault.getAbstractFileByPath(current)) {
          try { await this.app.vault.createFolder(current); } catch (e) { /* exists */ }
        }
      }
    }
    const existing = this.app.vault.getAbstractFileByPath(path);
    if (existing) await this.app.vault.adapter.write(path, content);
    else await this.app.vault.create(path, content);
  }

  async appendFile(path, content) {
    const previous = await this.readFile(path);
    await this.writeFile(path, previous + content);
  }

  async api(path, method, body) {
    const headers = { 'Content-Type': 'application/json' };
    if (this.settings.token) headers.Authorization = 'Bearer ' + this.settings.token;
    try {
      const response = await fetch(core.apiUrl(this.settings.apiBase, path), {
        method: method, headers: headers,
        body: body ? JSON.stringify(body) : undefined,
      });
      const text = await response.text();
      try { return JSON.parse(text); } catch (e) { return { error: text.slice(0, 200) }; }
    } catch (error) {
      return { error: error.message };
    }
  }

  async loadSettings() {
    this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
  }

  async saveSettings() {
    await this.saveData(this.settings);
  }
}

module.exports = NordicPlugin;
