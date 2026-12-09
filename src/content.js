/**
 * CodeMirror Resizer & Mapeador de Respostas Extension
 */

// =========================================================
// 1. CodeMirror Resizer Class
// =========================================================
class CodeMirrorResizer {
    constructor() {
        this.isEnabled = true;
        this.fontSize = 14;
        this.isReady = false;
        this.activeResize = null;
        this.processedEditors = new WeakSet();
        
        this.init();
    }

    async init() {
        this.attachDocumentListeners();
        await this.loadSettings();
        this.isReady = true;
        this.processExistingEditors();
    }

    async loadSettings() {
        try {
            const settings = await chrome.storage.sync.get(['enabled', 'fontSize']);
            this.isEnabled = settings.enabled !== false;
            this.fontSize = settings.fontSize || 14;
            this.applyFontSize();
        } catch (error) {
            console.error('Erro ao carregar configurações do CodeMirror:', error);
        }
    }

    async saveSettings() {
        try {
            await chrome.storage.sync.set({
                enabled: this.isEnabled,
                fontSize: this.fontSize
            });
        } catch (error) {
            console.error('Erro ao salvar configurações do CodeMirror:', error);
        }
    }

    handleMessage(request, sendResponse) {
        switch (request.action) {
            case 'getState':
                sendResponse({
                    enabled: this.isEnabled,
                    fontSize: this.fontSize
                });
                break;
                
            case 'toggleEnabled':
                this.isEnabled = request.enabled;
                this.saveSettings();
                this.toggleAllEditors();
                sendResponse({ success: true });
                break;
                
            case 'updateFontSize':
                this.fontSize = request.fontSize;
                this.saveSettings();
                this.applyFontSize();
                sendResponse({ success: true });
                break;
        }
    }

    processExistingEditors() {
        if (!this.isEnabled || !this.isReady) return;
        
        const codeMirrors = document.querySelectorAll('.CodeMirror');
        codeMirrors.forEach(cm => {
            if (!this.processedEditors.has(cm)) {
                this.addResizeHandle(cm);
                this.processedEditors.add(cm);
            }
        });
    }

    addResizeHandle(cm) {
        const resizeHandle = this.createResizeHandle();
        cm.style.position = 'relative';
        cm.appendChild(resizeHandle);
        this.attachResizeHandlers(cm, resizeHandle);
    }

    createResizeHandle() {
        const handle = document.createElement('div');
        handle.className = 'codemirror-resize-handle';
        
        handle.addEventListener('mouseenter', () => {
            handle.style.opacity = '1';
        });
        
        handle.addEventListener('mouseleave', () => {
            handle.style.opacity = '0.6';
        });
        
        return handle;
    }

    attachResizeHandlers(cm, resizeHandle) {
        resizeHandle.addEventListener('mousedown', (e) => {
            this.activeResize = { cm, startY: e.clientY, startHeight: cm.offsetHeight };
            e.preventDefault();
            e.stopPropagation();
            document.body.style.userSelect = 'none';
            document.body.style.cursor = 'nwse-resize';
        });
    }

    // Um único par de listeners evita vazamento ao remover editores do DOM.
    attachDocumentListeners() {
        document.addEventListener('mousemove', (e) => {
            if (!this.activeResize) return;

            const { cm, startY, startHeight } = this.activeResize;
            const newHeight = Math.max(50, startHeight + (e.clientY - startY));

            cm.style.height = `${newHeight}px`;
            cm.dispatchEvent(new CustomEvent('cmr:resize', { detail: newHeight }));
        });

        document.addEventListener('mouseup', () => {
            if (!this.activeResize) return;
            this.activeResize = null;
            document.body.style.userSelect = '';
            document.body.style.cursor = '';
        });
    }

    toggleAllEditors() {
        const codeMirrors = document.querySelectorAll('.CodeMirror');
        codeMirrors.forEach(cm => {
            const handle = cm.querySelector('.codemirror-resize-handle');
            if (this.isEnabled) {
                if (!handle && !this.processedEditors.has(cm)) {
                    this.addResizeHandle(cm);
                    this.processedEditors.add(cm);
                } else if (handle) {
                    handle.style.display = 'block';
                }
            } else {
                if (handle) {
                    handle.style.display = 'none';
                }
            }
        });
    }

    applyFontSize() {
        let styleElement = document.getElementById('codemirror-resizer-font-style');
        if (styleElement) {
            styleElement.remove();
        }
        
        styleElement = document.createElement('style');
        styleElement.id = 'codemirror-resizer-font-style';
        styleElement.textContent = `
            .CodeMirror {
                font-size: ${this.fontSize}px !important;
            }
            .CodeMirror * {
                font-size: ${this.fontSize}px !important;
            }
        `;
        document.head.appendChild(styleElement);
    }
}

// =========================================================
// 2. Mapeador de Respostas (Pagina)
// =========================================================

function setNativeInputValue(element, value) {
  if (!element) return;
  const valueSetter = Object.getOwnPropertyDescriptor(element, 'value')?.set;
  const prototype = Object.getPrototypeOf(element);
  const prototypeValueSetter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set;

  if (prototypeValueSetter && valueSetter !== prototypeValueSetter) {
    prototypeValueSetter.call(element, value);
  } else if (valueSetter) {
    valueSetter.call(element, value);
  } else {
    element.value = value;
  }

  element.dispatchEvent(new Event('input', { bubbles: true }));
  element.dispatchEvent(new Event('change', { bubbles: true }));
  element.dispatchEvent(new Event('blur', { bubbles: true }));
}

function showToast(message, isSuccess = true) {
  const existing = document.querySelector('.mapping-ext-toast');
  if (existing) existing.remove();

  const toast = document.createElement('div');
  toast.className = 'mapping-ext-toast';
  toast.style.borderColor = isSuccess ? '#10b981' : '#ef4444';
  toast.innerHTML = `
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="${isSuccess ? '#10b981' : '#ef4444'}" stroke-width="2">
      ${isSuccess
        ? '<path d="M20 6L9 17l-5-5"></path>'
        : '<circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line>'
      }
    </svg>
    <span>${message}</span>
  `;
  document.body.appendChild(toast);
  setTimeout(() => toast.remove(), 3500);
}

// Textos da tela em PT / ES / EN (a plataforma muda o idioma conforme a instância)
const ORIGIN_PLACEHOLDERS = ['origem', 'origen', 'origin'];
const SAVE_TO_PLACEHOLDERS = ['salvar', 'guardar', 'save'];
const MAPPED_RESPONSES_TITLES = ['respostas mapeadas', 'respuestas mapeadas', 'mapped responses'];

function getMappingRowInputs() {
  const allInputs = Array.from(document.querySelectorAll('input'));

  const originInputs = allInputs.filter(i => {
    const placeholder = (i.placeholder || '').toLowerCase();
    const name = (i.name || '').toLowerCase();
    return ORIGIN_PLACEHOLDERS.some(t => placeholder.includes(t)) || name.includes('origin');
  });

  const saveToInputs = allInputs.filter(i => {
    const placeholder = (i.placeholder || '').toLowerCase();
    const name = (i.name || '').toLowerCase();
    return SAVE_TO_PLACEHOLDERS.some(t => placeholder.includes(t)) || name.includes('saveto');
  });

  const rowPairs = [];
  const count = Math.min(originInputs.length, saveToInputs.length);

  for (let i = 0; i < count; i++) {
    rowPairs.push({
      originInput: originInputs[i],
      saveToInput: saveToInputs[i]
    });
  }

  return rowPairs;
}

async function handleCopyJSON() {
  const rowPairs = getMappingRowInputs();
  if (rowPairs.length === 0) {
    const msg = 'Nenhum campo de resposta mapeada foi encontrado na tela.';
    showToast(msg, false);
    return { success: false, message: msg };
  }

  const jsonResult = {};
  let count = 0;

  rowPairs.forEach(({ originInput, saveToInput }) => {
    const origin = originInput.value ? originInput.value.trim() : '';
    const saveTo = saveToInput.value ? saveToInput.value.trim() : '';

    if (saveTo || origin) {
      const key = saveTo || `campo_${count + 1}`;
      jsonResult[key] = origin;
      count++;
    }
  });

  if (count === 0) {
    const msg = 'Nenhum dado preenchido nos campos para copiar.';
    showToast(msg, false);
    return { success: false, message: msg };
  }

  const jsonText = JSON.stringify(jsonResult, null, 2);

  try {
    await navigator.clipboard.writeText(jsonText);
    const msg = `${count} mapeamento(s) copiado(s) para a área de transferência!`;
    showToast(msg);
    return { success: true, message: msg, data: jsonResult };
  } catch (err) {
    const textarea = document.createElement('textarea');
    textarea.value = jsonText;
    document.body.appendChild(textarea);
    textarea.select();
    document.execCommand('copy');
    textarea.remove();
    const msg = `${count} mapeamento(s) copiado(s)!`;
    showToast(msg);
    return { success: true, message: msg, data: jsonResult };
  }
}

function sanitizeMappingPath(path) {
  if (typeof path !== 'string') return path;
  let cleaned = path.trim();

  // Se começar com "data.data.", remove o "data." redundante do início (ex: data.data.id -> data.id)
  while (cleaned.startsWith('data.data.')) {
    cleaned = cleaned.substring(5);
  }

  // Se começar com "error.", remove o "error." do início (ex: error.mensagem.erro -> mensagem.erro)
  if (cleaned.startsWith('error.')) {
    cleaned = cleaned.substring(6);
  }

  return cleaned;
}

async function handleImportJSON(rawText) {
  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch (e) {
    const msg = 'JSON inválido. Verifique a sintaxe e tente novamente.';
    showToast(msg, false);
    return { success: false, message: msg };
  }

  const itemsToFill = [];

  if (Array.isArray(parsed)) {
    parsed.forEach(item => {
      if (typeof item === 'object' && item !== null) {
        let origin = item.origin || item.origem || item.value || '';
        let saveTo = item.saveTo || item.salvar_como || item.salvarComo || item.key || '';
        origin = sanitizeMappingPath(origin);
        if (origin || saveTo) {
          itemsToFill.push({ origin, saveTo });
        }
      }
    });
  } else if (typeof parsed === 'object' && parsed !== null) {
    Object.entries(parsed).forEach(([key, val]) => {
      const valStr = String(val ?? '').trim();
      const keyStr = String(key ?? '').trim();

      if (keyStr.includes('.') || keyStr.includes('[')) {
        itemsToFill.push({ origin: sanitizeMappingPath(keyStr), saveTo: valStr });
      } else {
        itemsToFill.push({ origin: sanitizeMappingPath(valStr), saveTo: keyStr });
      }
    });
  }

  if (itemsToFill.length === 0) {
    const msg = 'Nenhum dado válido encontrado no JSON.';
    showToast(msg, false);
    return { success: false, message: msg };
  }

  let filledCount = 0;
  let retries = 0;

  for (let i = 0; i < itemsToFill.length; i++) {
    const rowPairs = getMappingRowInputs();

    if (i < rowPairs.length) {
      retries = 0;
      const { originInput, saveToInput } = rowPairs[i];
      const { origin, saveTo } = itemsToFill[i];

      if (originInput.value !== origin) {
        originInput.focus();
        setNativeInputValue(originInput, origin);
      }

      if (saveToInput.value !== saveTo) {
        saveToInput.focus();
        setNativeInputValue(saveToInput, saveTo);
      }

      saveToInput.blur();
      filledCount++;

      await new Promise(r => setTimeout(r, 60));
    } else {
      if (retries < 5) {
        retries++;
        await new Promise(r => setTimeout(r, 200));
        i--;
      } else {
        console.warn(`[Mapeamento Extension] Limite de linhas atingido no DOM (${rowPairs.length}).`);
        break;
      }
    }
  }

  const msg = `${filledCount} campo(s) preenchido(s) com sucesso!`;
  showToast(msg);
  return { success: true, message: msg };
}

function openImportModal() {
  if (document.querySelector('.mapping-ext-modal-overlay')) return;

  const overlay = document.createElement('div');
  overlay.className = 'mapping-ext-modal-overlay';
  overlay.innerHTML = `
    <div class="mapping-ext-modal">
      <div class="mapping-ext-modal-header">
        <div class="mapping-ext-modal-title">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
            <polyline points="14 2 14 8 20 8"></polyline>
            <line x1="16" y1="13" x2="8" y2="13"></line>
            <line x1="16" y1="17" x2="8" y2="17"></line>
          </svg>
          Importar JSON de Mapeamento
        </div>
        <button class="mapping-ext-modal-close">&times;</button>
      </div>
      <div class="mapping-ext-modal-body">
        <p style="margin: 0; font-size: 13px; color: #4b5563;">
          Cole abaixo o JSON contendo os mapeamentos (Chave = "Salvar como", Valor = "Origem"):
        </p>
        <textarea class="mapping-ext-textarea" placeholder='{\n  "id_end": "data.contratos[0].id",\n  "endereco_end": "data.contratos[0].endereco_completo"\n}'></textarea>
      </div>
      <div class="mapping-ext-modal-footer">
        <button class="mapping-ext-btn modal-cancel-btn">Cancelar</button>
        <button class="mapping-ext-btn mapping-ext-btn-primary modal-confirm-btn">
          Preencher Campos
        </button>
      </div>
    </div>
  `;

  // FIX: Anexar ao documentElement (html) em vez de body para escapar de
  // containers com aria-hidden="true" que bloqueiam o foco na plataforma.
  document.documentElement.appendChild(overlay);

  // FIX: Neutralizar aria-hidden nos ancestrais que bloqueiam o foco.
  // A plataforma usa aria-hidden="true" em containers do ProseMirror/modal,
  // o que impede qualquer elemento filho (inclusive nosso modal) de receber foco.
  const hiddenAncestors = [];
  let _el = document.body;
  while (_el && _el !== document.documentElement) {
    if (_el.getAttribute('aria-hidden') === 'true') {
      hiddenAncestors.push(_el);
      _el.setAttribute('aria-hidden', 'false');
    }
    _el = _el.parentElement;
  }

  const closeBtn = overlay.querySelector('.mapping-ext-modal-close');
  const cancelBtn = overlay.querySelector('.modal-cancel-btn');
  const confirmBtn = overlay.querySelector('.modal-confirm-btn');
  const textarea = overlay.querySelector('.mapping-ext-textarea');

  // Interceptar eventos na captura do window para isolar o modal
  // de focus traps e dismiss handlers da plataforma.
  const isInsideModal = (node) => node instanceof Node && overlay.contains(node);
  const isolateEvent = (e) => {
    if (isInsideModal(e.target) || isInsideModal(e.relatedTarget)) {
      e.stopImmediatePropagation();
    }
  };
  const handleKeydown = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopImmediatePropagation();
      closeModal();
      return;
    }
    isolateEvent(e);
  };
  const isolatedEvents = [
    'focusin', 'focusout', 'pointerdown', 'mousedown', 'touchstart',
    'keyup', 'keypress', 'wheel', 'touchmove', 'paste'
  ];

  isolatedEvents.forEach(type => window.addEventListener(type, isolateEvent, { capture: true }));
  window.addEventListener('keydown', handleKeydown, { capture: true });

  const closeModal = () => {
    // FIX: Restaurar aria-hidden nos ancestrais ao fechar o modal.
    hiddenAncestors.forEach(ancestor => ancestor.setAttribute('aria-hidden', 'true'));
    isolatedEvents.forEach(type => window.removeEventListener(type, isolateEvent, { capture: true }));
    window.removeEventListener('keydown', handleKeydown, { capture: true });
    overlay.remove();
  };

  // FIX: Usar setTimeout para garantir que o DOM está pronto antes de focar,
  // evitando conflito com animações/transições da plataforma.
  setTimeout(() => textarea.focus(), 50);

  closeBtn.addEventListener('click', closeModal);
  cancelBtn.addEventListener('click', closeModal);
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) closeModal();
  });

  confirmBtn.addEventListener('click', async () => {
    const text = textarea.value.trim();
    if (!text) {
      showToast('Por favor, cole um JSON válido antes de preencher.', false);
      return;
    }
    confirmBtn.disabled = true;
    confirmBtn.textContent = 'Processando...';

    const res = await handleImportJSON(text);
    if (res.success) {
      closeModal();
    } else {
      confirmBtn.disabled = false;
      confirmBtn.textContent = 'Preencher Campos';
    }
  });
}

function injectMappingToolbar() {
  if (document.getElementById('mapping-ext-toolbar')) return;

  const rowPairs = getMappingRowInputs();
  if (rowPairs.length === 0) return;

  const firstInput = rowPairs[0].originInput;
  const scrollArea = firstInput.closest('.scroll-area') || firstInput.closest('.p-4') || firstInput.parentElement;
  if (!scrollArea) return;

  let targetContainer = null;
  const allDivs = Array.from(document.querySelectorAll('div, span, header, h3, h2, h4'));
  const headerTitleEl = allDivs.find(el => {
    if (el.children.length !== 0) return false;
    const text = el.textContent.trim().toLowerCase();
    return MAPPED_RESPONSES_TITLES.some(t => text.includes(t));
  });

  if (headerTitleEl) {
    targetContainer = headerTitleEl.parentElement;
  } else {
    targetContainer = scrollArea.parentElement;
  }

  if (!targetContainer || targetContainer.querySelector('#mapping-ext-toolbar')) return;

  const toolbar = document.createElement('div');
  toolbar.id = 'mapping-ext-toolbar';
  toolbar.className = 'mapping-extension-toolbar';
  toolbar.innerHTML = `
    <button type="button" class="mapping-ext-btn btn-copy-json" title="Copiar mapeamentos atuais como JSON">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
        <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
      </svg>
      Copiar JSON
    </button>
    <button type="button" class="mapping-ext-btn mapping-ext-btn-primary btn-paste-json" title="Colar JSON para preencher campos automaticamente">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"></path>
        <rect x="8" y="2" width="8" height="4" rx="1" ry="1"></rect>
      </svg>
      Colar JSON
    </button>
  `;

  toolbar.querySelector('.btn-copy-json').addEventListener('click', handleCopyJSON);
  toolbar.querySelector('.btn-paste-json').addEventListener('click', openImportModal);

  if (headerTitleEl) {
    headerTitleEl.parentElement.insertBefore(toolbar, headerTitleEl.nextSibling);
  } else if (scrollArea.parentElement) {
    scrollArea.parentElement.insertBefore(toolbar, scrollArea);
  }
}

// =========================================================
// 3. Inicialização e Dispatcher de Mensagens
// =========================================================

const resizer = new CodeMirrorResizer();

if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage) {
  chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (['getState', 'toggleEnabled', 'updateFontSize'].includes(request.action)) {
      resizer.handleMessage(request, sendResponse);
      return true;
    }
  });
}

// FIX: Debounce no MutationObserver para evitar loop infinito.
// Sem debounce, injectMappingToolbar() modifica o DOM → dispara o observer
// → chama injectMappingToolbar() novamente → loop que trava a página.
let _domDebounceTimer = null;
const _onDomChange = () => {
  clearTimeout(_domDebounceTimer);
  _domDebounceTimer = setTimeout(() => {
    resizer.processExistingEditors();
    injectMappingToolbar();
  }, 300);
};

const _startDomObserver = () => {
  new MutationObserver(_onDomChange).observe(document.body, { childList: true, subtree: true });
};

if (document.body) {
  _startDomObserver();
} else {
  document.addEventListener('DOMContentLoaded', _startDomObserver);
}

injectMappingToolbar();
console.log('✓ CodeMirror Resizer & Mapeador de Respostas ativados!');