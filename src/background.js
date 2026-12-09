/**
 * Background Service Worker
 * Verifica atualizações via GitHub Releases API e notifica o usuário.
 */

const GITHUB_REPO = 'ncsrdgs/codemirror-resizer';
const CHECK_INTERVAL_MINUTES = 1440; // 24 horas

// =========================================================
// Utilitários
// =========================================================

function compareVersions(a, b) {
  const normalize = v => String(v).split('.').map(n => parseInt(n, 10) || 0);
  const pa = normalize(a);
  const pb = normalize(b);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff !== 0) return diff > 0 ? 1 : -1;
  }
  return 0;
}

// =========================================================
// Verificação de atualização
// =========================================================

async function checkForUpdates() {
  try {
    const res = await fetch(
      `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`,
      { headers: { Accept: 'application/vnd.github.v3+json' } }
    );

    if (!res.ok) {
      if (res.status === 404) {
        console.log('[CMR] Nenhuma release publicada no repositório ainda.');
      } else {
        throw new Error(`GitHub API retornou HTTP ${res.status}`);
      }
      return null;
    }

    const release = await res.json();
    const latest  = release.tag_name.replace(/^v/i, '');
    const current = chrome.runtime.getManifest().version;
    const hasUpdate = compareVersions(latest, current) > 0;
    const releaseNotes = (release.body || '').substring(0, 400);

    // Só reexibe o aviso se for uma versão nova; dispensa anterior continua valendo.
    const stored = await chrome.storage.local.get(['latestVersion', 'updateDismissed']);
    const updateDismissed = stored.latestVersion === latest && stored.updateDismissed === true;

    // Persiste resultado para o popup consultar sem nova requisição
    await chrome.storage.local.set({
      updateAvailable:  hasUpdate,
      latestVersion:    latest,
      currentVersion:   current,
      downloadUrl:      release.zipball_url,
      releaseUrl:       release.html_url,
      releaseNotes,
      lastChecked:      Date.now(),
      updateDismissed
    });

    if (hasUpdate && !updateDismissed) {
      chrome.action.setBadgeText({ text: '!' });
      chrome.action.setBadgeBackgroundColor({ color: '#ef4444' });

      chrome.notifications.create('cmr-update', {
        type:     'basic',
        iconUrl:  'icons/icon-48.png',
        title:    '🚀 Atualização disponível!',
        message:  `CodeMirror Resizer v${latest} disponível. Abra a extensão para atualizar.`,
        priority: 1
      });
    } else {
      chrome.action.setBadgeText({ text: '' });
    }

    console.log(`[CMR] Versão atual: ${current} | Última: ${latest} | Atualização: ${hasUpdate}`);
    return { hasUpdate, latest, current, releaseNotes, releaseUrl: release.html_url, downloadUrl: release.zipball_url };

  } catch (e) {
    console.warn('[CMR] Erro ao verificar atualizações:', e.message);
    return null;
  }
}

// =========================================================
// Lifecycle
// =========================================================

chrome.runtime.onInstalled.addListener(() => {
  chrome.alarms.create('cmr-update-check', {
    delayInMinutes:  1,
    periodInMinutes: CHECK_INTERVAL_MINUTES
  });
  checkForUpdates();
});

chrome.runtime.onStartup.addListener(() => {
  checkForUpdates();
});

chrome.alarms.onAlarm.addListener(({ name }) => {
  if (name === 'cmr-update-check') checkForUpdates();
});

chrome.notifications.onClicked.addListener((id) => {
  if (id === 'cmr-update') chrome.notifications.clear(id);
});

// =========================================================
// Message Handler (recebe mensagens do popup)
// =========================================================

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.action === 'checkUpdate') {
    checkForUpdates().then(result => sendResponse(result || {}));
    return true;
  }

  if (msg.action === 'downloadUpdate') {
    chrome.storage.local.get(
      ['downloadUrl', 'latestVersion'],
      ({ downloadUrl, latestVersion }) => {
        if (!downloadUrl) {
          sendResponse({ success: false, message: 'URL de download não encontrada.' });
          return;
        }

        chrome.downloads.download(
          {
            url:      downloadUrl,
            filename: `codemirror-resizer-v${latestVersion || 'latest'}.zip`,
            saveAs:   false
          },
          (downloadId) => {
            if (chrome.runtime.lastError) {
              sendResponse({ success: false, message: chrome.runtime.lastError.message });
            } else {
              chrome.action.setBadgeText({ text: '' });
              sendResponse({ success: true, downloadId });
            }
          }
        );
      }
    );
    return true;
  }

  if (msg.action === 'dismissUpdate') {
    chrome.storage.local.set({ updateDismissed: true });
    chrome.action.setBadgeText({ text: '' });
    sendResponse({ success: true });
    return true;
  }
});
