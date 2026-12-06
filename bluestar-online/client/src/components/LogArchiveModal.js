/**
 * LOGOS ARCHIVE — BSV BlueStar-01 Bridge 40 Observation Logs Terminal
 */
export default class LogArchiveModal {
  constructor(serverUrl) {
    this.serverUrl = serverUrl;
    this.isOpen = false;
    this.logs = [];
    this.filteredLogs = [];
    this.activeLogId = null;
    this.modalEl = null;
    this.onKeyDown = this.handleKeyDown.bind(this);
  }

  escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  renderMarkdown(md) {
    if (!md) return '';

    const cleanedMd = md
      .replace(/[\u200B\uFEFF]/g, '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<(?:b|strong)\b[^>]*>([\s\S]*?)<\/(?:b|strong)>/gi, '**$1**')
      .replace(/<(?:i|em)\b[^>]*>([\s\S]*?)<\/(?:i|em)>/gi, '*$1*')
      .replace(/<\/?(?:small|b|i|strong|em|u|span|div|p|font)\b[^>]*>/gi, '');

    const lines = cleanedMd.split('\n');
    const htmlParts = [];
    let inList = false;

    for (const rawLine of lines) {
      const line = rawLine.trimEnd();

      if (!line.trim() || /^\s*\*+\s*$/.test(line)) {
        if (inList) {
          htmlParts.push('</ul>');
          inList = false;
        }
        continue;
      }

      const formatInline = (text) => {
        const links = [];
        const withPlaceholders = text.replace(
          /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g,
          (_, label, url) => {
            const idx = links.length;
            links.push({ label, url });
            return `__LINK_TOKEN_${idx}__`;
          }
        );

        let html = this.escapeHtml(withPlaceholders)
          .replace(/\*\*\*((?:(?!\*\*\*).)+?)\*\*\*/g, '<strong style="color:#dcf0f9;"><em>$1</em></strong>')
          .replace(/\*\*((?:(?!\*\*).)+?)\*\*/g, '<strong style="color:#dcf0f9;">$1</strong>')
          .replace(/(?<![\w_])\*([^*\n]+?)\*(?![\w])/g, '<em style="color:#b8d8e8;">$1</em>')
          .replace(
            /`([^`]+)`/g,
            '<code style="background:rgba(184,216,232,0.1);padding:1px 5px;border:1px solid rgba(184,216,232,0.2);color:#dcf0f9;">$1</code>'
          )
          .replace(/\*{2,}/g, '');

        links.forEach(({ label, url }, idx) => {
          const safeLabel = this.escapeHtml(label);
          const safeUrl = this.escapeHtml(url);
          html = html.replace(
            `__LINK_TOKEN_${idx}__`,
            `<a href="${safeUrl}" target="_blank" rel="noopener noreferrer" style="color:#b8d8e8;text-decoration:underline;text-underline-offset:3px;">${safeLabel}</a>`
          );
        });

        return html;
      };

      if (/^#{1,3}\s+/.test(line)) {
        if (inList) {
          htmlParts.push('</ul>');
          inList = false;
        }
        const level = line.match(/^(#{1,3})/)[1].length;
        const text = line.replace(/^#{1,3}\s+/, '');
        const size = level === 1 ? '16px' : level === 2 ? '14px' : '12.5px';
        htmlParts.push(
          `<h${level} style="color:#dcf0f9;font-size:${size};letter-spacing:0.8px;margin:16px 0 8px;border-bottom:1px solid rgba(168,206,226,0.16);padding-bottom:5px;">${formatInline(text)}</h${level}>`
        );
      } else if (/^>\s?/.test(line)) {
        if (inList) {
          htmlParts.push('</ul>');
          inList = false;
        }
        const text = line.replace(/^>\s?/, '');
        htmlParts.push(
          `<blockquote style="border-left:2px solid #d4af37;margin:10px 0;padding:6px 14px;color:#cbd5e1;background:rgba(212,175,55,0.05);">${formatInline(text)}</blockquote>`
        );
      } else if (/^[-*]\s+/.test(line)) {
        if (!inList) {
          htmlParts.push('<ul style="margin:6px 0 6px 18px;padding:0;color:#c3d4e0;">');
          inList = true;
        }
        const text = line.replace(/^[-*]\s+/, '');
        htmlParts.push(`<li style="margin:5px 0;line-height:1.6;">${formatInline(text)}</li>`);
      } else {
        if (inList) {
          htmlParts.push('</ul>');
          inList = false;
        }
        htmlParts.push(`<p style="margin:9px 0;line-height:1.72;color:#c3d4e0;">${formatInline(line)}</p>`);
      }
    }

    if (inList) {
      htmlParts.push('</ul>');
    }

    return htmlParts.join('\n');
  }

  async open(initialLogId = null) {
    if (this.isOpen) return;
    this.isOpen = true;

    this.mountShell();
    window.addEventListener('keydown', this.onKeyDown);

    await this.fetchLogIndex();
    if (this.logs.length > 0) {
      const targetId = initialLogId || this.activeLogId || this.logs[0].id;
      await this.selectLog(targetId);
    }
  }

  close() {
    if (!this.isOpen) return;
    this.isOpen = false;
    window.removeEventListener('keydown', this.onKeyDown);
    if (this.modalEl) {
      this.modalEl.remove();
      this.modalEl = null;
    }
  }

  handleKeyDown(e) {
    if (e.key === 'Escape') {
      this.close();
    }
  }

  mountShell() {
    const existing = document.getElementById('logos-archive-modal');
    if (existing) existing.remove();

    const overlay = document.createElement('div');
    overlay.id = 'logos-archive-modal';
    overlay.className = 'interactive';
    overlay.style.cssText = `
      position: fixed;
      inset: 0;
      z-index: 3000;
      background: rgba(3, 6, 11, 0.84);
      backdrop-filter: blur(10px);
      -webkit-backdrop-filter: blur(10px);
      display: flex;
      align-items: center;
      justify-content: center;
      font-family: var(--font-tech);
      pointer-events: auto;
    `;

    overlay.innerHTML = `
      <div class="prom-panel" style="
        width: min(1000px, 93vw);
        height: min(700px, 87vh);
        background: rgba(6, 10, 17, 0.96);
        display: flex;
        flex-direction: column;
        overflow: hidden;
        color: #c3d4e0;
      ">
        <!-- Header -->
        <div style="
          display: flex;
          justify-content: space-between;
          align-items: center;
          padding: 12px 18px;
          border-bottom: 1px solid var(--hairline);
          background: rgba(14, 22, 34, 0.55);
        ">
          <div style="display:flex;align-items:center;gap:12px;">
            <span style="color:#dcf0f9;font-weight:600;letter-spacing:2.2px;font-size:12px;">
              BSV BLUESTAR-01 // LOGOS ARCHIVE
            </span>
            <span id="logos-count-badge" style="
              font-size:10px;
              letter-spacing:1.2px;
              color:#b8d8e8;
              border:1px solid var(--hairline-strong);
              padding:2px 7px;
            ">INDEXING...</span>
          </div>
          <button id="logos-close-btn" class="prom-btn prom-btn--amber" style="padding:4px 10px;font-size:10px;">
            [ESC] CLOSE
          </button>
        </div>

        <!-- Body -->
        <div style="display:flex;flex:1;min-height:0;">
          <!-- Left Sidebar -->
          <div style="
            width: 315px;
            min-width: 240px;
            border-right: 1px solid var(--hairline);
            display: flex;
            flex-direction: column;
            background: rgba(4, 7, 12, 0.78);
          ">
            <div style="padding:10px;border-bottom:1px solid var(--hairline-subtle);">
              <input id="logos-search-input" class="prom-input" type="text" placeholder="QUERY 40 LOG ENTRIES..." style="
                padding: 7px 10px;
                font-size: 11px;
              " />
            </div>
            <div id="logos-list" style="flex:1;overflow-y:auto;padding:6px;"></div>
          </div>

          <!-- Right Reader -->
          <div style="flex:1;display:flex;flex-direction:column;min-width:0;">
            <div id="logos-reader-header" style="
              padding: 13px 22px;
              border-bottom: 1px solid var(--hairline-subtle);
              background: rgba(10, 16, 26, 0.52);
            ">
              <div style="font-size:10px;letter-spacing:1.5px;color:#526b7c;">SELECT AN OBSERVATION LOG</div>
            </div>
            <div id="logos-reader-body" style="
              flex: 1;
              overflow-y: auto;
              padding: 18px 24px;
              font-size: 12.5px;
            "></div>
            <div style="
              display: flex;
              justify-content: space-between;
              align-items: center;
              padding: 10px 18px;
              border-top: 1px solid var(--hairline-subtle);
              background: rgba(4, 7, 12, 0.86);
            ">
              <button id="logos-prev-btn" class="prom-btn" style="padding:5px 12px;font-size:10px;">
                &lt; PREV ENTRY
              </button>
              <span id="logos-filename-footer" style="font-size:10px;color:#526b7c;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:58%;"></span>
              <button id="logos-next-btn" class="prom-btn" style="padding:5px 12px;font-size:10px;">
                NEXT ENTRY &gt;
              </button>
            </div>
          </div>
        </div>
      </div>
    `;

    document.body.appendChild(overlay);
    this.modalEl = overlay;

    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) this.close();
    });
    document.getElementById('logos-close-btn').addEventListener('click', () => this.close());

    const searchInput = document.getElementById('logos-search-input');
    searchInput.addEventListener('input', (e) => {
      this.filterLogs(e.target.value);
    });
    searchInput.addEventListener('keydown', (e) => e.stopPropagation());
  }

  async fetchLogIndex() {
    const badge = document.getElementById('logos-count-badge');
    const listEl = document.getElementById('logos-list');
    try {
      const res = await fetch(`${this.serverUrl}/api/logs`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      this.logs = data.logs || [];
      this.filteredLogs = [...this.logs];
      if (badge) badge.textContent = `${this.logs.length} ENTRIES`;
      this.renderLogList();
    } catch (err) {
      if (badge) badge.textContent = 'LINK OFFLINE';
      if (listEl) {
        listEl.innerHTML = `<div style="padding:12px;color:#c88a4b;font-size:11px;">Telemetry unreachable at ${this.escapeHtml(this.serverUrl)}/api/logs<br/>${this.escapeHtml(err.message)}</div>`;
      }
    }
  }

  filterLogs(keyword) {
    const q = keyword.trim().toLowerCase();
    if (!q) {
      this.filteredLogs = [...this.logs];
    } else {
      this.filteredLogs = this.logs.filter(
        (l) =>
          l.title.toLowerCase().includes(q) ||
          l.entryCode.toLowerCase().includes(q) ||
          l.category.toLowerCase().includes(q) ||
          l.summary.toLowerCase().includes(q)
      );
    }
    this.renderLogList();
  }

  renderLogList() {
    const listEl = document.getElementById('logos-list');
    if (!listEl) return;

    if (this.filteredLogs.length === 0) {
      listEl.innerHTML = `<div style="padding:12px;color:#526b7c;font-size:11px;">No matching entries in archive.</div>`;
      return;
    }

    listEl.innerHTML = this.filteredLogs
      .map((log) => {
        const isActive = log.id === this.activeLogId;
        return `
          <div data-log-id="${log.id}" style="
            padding: 8px 10px;
            margin-bottom: 4px;
            cursor: pointer;
            border: 1px solid ${isActive ? 'rgba(220, 240, 249, 0.55)' : 'rgba(140, 178, 198, 0.08)'};
            border-left: 2px solid ${isActive ? '#dcf0f9' : 'transparent'};
            background: ${isActive ? 'rgba(184, 216, 232, 0.11)' : 'rgba(9, 15, 24, 0.45)'};
          ">
            <div style="display:flex;justify-content:space-between;font-size:9.5px;letter-spacing:0.8px;color:${isActive ? '#dcf0f9' : '#82a6ba'};margin-bottom:3px;">
              <span>${this.escapeHtml(log.entryCode)}</span>
              <span style="color:#526b7c;">${this.escapeHtml(log.category)}</span>
            </div>
            <div style="font-size:11px;color:${isActive ? '#ffffff' : '#b8cbd8'};line-height:1.35;">
              ${this.escapeHtml(log.title)}
            </div>
          </div>
        `;
      })
      .join('');

    listEl.querySelectorAll('[data-log-id]').forEach((item) => {
      item.addEventListener('click', () => {
        this.selectLog(item.getAttribute('data-log-id'));
      });
    });
  }

  async selectLog(id) {
    this.activeLogId = id;
    this.renderLogList();

    const headerEl = document.getElementById('logos-reader-header');
    const bodyEl = document.getElementById('logos-reader-body');
    const footerEl = document.getElementById('logos-filename-footer');
    const prevBtn = document.getElementById('logos-prev-btn');
    const nextBtn = document.getElementById('logos-next-btn');

    if (bodyEl) bodyEl.innerHTML = `<div style="color:#82a6ba;font-size:11.5px;letter-spacing:1px;">DECRYPTING ARCHIVE RECORD...</div>`;

    try {
      const res = await fetch(`${this.serverUrl}/api/logs/${encodeURIComponent(id)}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const log = await res.json();

      if (headerEl) {
        headerEl.innerHTML = `
          <div style="font-size:10px;color:#82a6ba;letter-spacing:1.4px;margin-bottom:4px;">
            ${this.escapeHtml(log.entryCode)} // ${this.escapeHtml(log.category)} // RECORD ${log.index + 1} OF ${this.logs.length}
          </div>
          <div style="font-size:15px;font-weight:600;color:#dcf0f9;letter-spacing:0.5px;">
            ${this.escapeHtml(log.title)}
          </div>
        `;
      }

      if (bodyEl) {
        bodyEl.innerHTML = this.renderMarkdown(log.content);
        bodyEl.scrollTop = 0;
      }

      if (footerEl) {
        footerEl.textContent = log.filename;
      }

      if (prevBtn) {
        prevBtn.disabled = !log.prevId;
        prevBtn.onclick = () => log.prevId && this.selectLog(log.prevId);
      }

      if (nextBtn) {
        nextBtn.disabled = !log.nextId;
        nextBtn.onclick = () => log.nextId && this.selectLog(log.nextId);
      }
    } catch (err) {
      if (bodyEl) {
        bodyEl.innerHTML = `<div style="color:#c88a4b;">Error reading archive entry: ${this.escapeHtml(err.message)}</div>`;
      }
    }
  }
}
