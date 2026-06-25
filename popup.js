// popup.js
// Logic for LeetGit Sync Dashboard popup.

document.addEventListener('DOMContentLoaded', () => {
  // DOM Elements
  const patInput = document.getElementById('pat-input');
  const togglePatBtn = document.getElementById('toggle-pat');
  const repoInput = document.getElementById('repo-input');
  const branchInput = document.getElementById('branch-input');
  const prefixInput = document.getElementById('prefix-input');
  
  const btnConnect = document.getElementById('btn-connect');
  const btnDisconnect = document.getElementById('btn-disconnect');
  const btnClearLogs = document.getElementById('btn-clear-logs');
  
  const configCard = document.getElementById('config-card');
  const statusCard = document.getElementById('status-card');
  const manualSyncCard = document.getElementById('manual-sync-card');
  
  const connectionIndicator = document.getElementById('connection-indicator');
  const userAvatar = document.getElementById('user-avatar');
  const userName = document.getElementById('user-name');
  const linkedRepo = document.getElementById('linked-repo');
  
  const configError = document.getElementById('config-error');
  const logsContainer = document.getElementById('logs-container');
  
  const manualSlugInput = document.getElementById('manual-slug');
  const btnManualSync = document.getElementById('btn-manual-sync');
  const manualSyncStatus = document.getElementById('manual-sync-status');

  // Load Saved Configuration
  chrome.storage.local.get([
    'github_pat',
    'github_repo',
    'github_branch',
    'github_prefix',
    'github_username',
    'github_avatar'
  ], (data) => {
    if (data.github_pat) patInput.value = data.github_pat;
    if (data.github_repo) repoInput.value = data.github_repo;
    if (data.github_branch) branchInput.value = data.github_branch;
    if (data.github_prefix) prefixInput.value = data.github_prefix;

    if (data.github_pat && data.github_repo && data.github_username) {
      showConnectedState(data.github_username, data.github_repo, data.github_avatar);
    } else {
      showDisconnectedState();
    }
  });

  // Render recent sync logs
  renderLogs();

  // Listen for changes in chrome storage to update logs dynamically
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.sync_logs) {
      renderLogs();
    }
  });

  // Password Visibility Toggle
  togglePatBtn.addEventListener('click', () => {
    if (patInput.type === 'password') {
      patInput.type = 'text';
      togglePatBtn.textContent = '🔒';
    } else {
      patInput.type = 'password';
      togglePatBtn.textContent = '👁️';
    }
  });

  // Connect Button Action
  btnConnect.addEventListener('click', () => {
    const pat = patInput.value.trim();
    const repo = repoInput.value.trim();
    const branch = branchInput.value.trim() || 'main';
    const prefix = prefixInput.value.trim() !== '' ? prefixInput.value.trim() : 'LeetCode';

    if (!pat || !repo) {
      showConfigError('Please fill in both the Access Token and Repository fields.');
      return;
    }

    // Enter Loading State
    configError.classList.add('hidden');
    btnConnect.disabled = true;
    btnConnect.querySelector('.btn-text').classList.add('hidden');
    btnConnect.querySelector('.spinner').classList.remove('hidden');

    // Send connection check to background script
    chrome.runtime.sendMessage({
      action: 'test_connection',
      payload: { pat, repo, branch }
    }, (response) => {
      // Exit Loading State
      btnConnect.disabled = false;
      btnConnect.querySelector('.btn-text').classList.remove('hidden');
      btnConnect.querySelector('.spinner').classList.add('hidden');

      if (response && response.success) {
        // Save successfully verified config
        chrome.storage.local.set({
          github_pat: pat,
          github_repo: repo,
          github_branch: branch,
          github_prefix: prefix,
          github_username: response.login,
          github_avatar: response.avatarUrl || ''
        }, () => {
          showConnectedState(response.login, repo, response.avatarUrl);
        });
      } else {
        showConfigError(response ? response.message : 'Failed to connect. Please verify your token and repo path.');
      }
    });
  });

  // Disconnect Button Action
  btnDisconnect.addEventListener('click', () => {
    chrome.storage.local.remove([
      'github_pat',
      'github_repo',
      'github_branch',
      'github_prefix',
      'github_username',
      'github_avatar'
    ], () => {
      showDisconnectedState();
    });
  });

  // Clear Logs Button Action
  btnClearLogs.addEventListener('click', () => {
    chrome.storage.local.set({ sync_logs: [] }, () => {
      renderLogs();
    });
  });

  // Manual Sync Action
  btnManualSync.addEventListener('click', () => {
    const slug = manualSlugInput.value.trim();
    if (!slug) {
      showManualSyncStatus('Please enter a valid problem slug.', 'error');
      return;
    }

    // Disable button and show syncing indicator
    btnManualSync.disabled = true;
    showManualSyncStatus('Syncing problem details...', '');

    chrome.runtime.sendMessage({
      action: 'manual_sync',
      payload: { slug }
    }, (response) => {
      btnManualSync.disabled = false;
      if (response && response.success) {
        showManualSyncStatus(`Successfully synced "${slug}"!`, 'success');
        manualSlugInput.value = '';
        renderLogs();
      } else {
        showManualSyncStatus(response ? response.message : 'Manual sync failed. Make sure the slug is correct and you are logged into LeetCode.', 'error');
      }
    });
  });

  // UI State Modifiers
  function showConnectedState(username, repo, avatar) {
    configCard.classList.add('hidden');
    statusCard.classList.remove('hidden');
    manualSyncCard.classList.remove('hidden');

    connectionIndicator.textContent = 'Connected';
    connectionIndicator.className = 'badge connected';

    userName.textContent = username;
    linkedRepo.textContent = repo;
    
    if (avatar) {
      userAvatar.src = avatar;
      userAvatar.classList.remove('hidden');
    } else {
      userAvatar.classList.add('hidden');
    }
  }

  function showDisconnectedState() {
    configCard.classList.remove('hidden');
    statusCard.classList.add('hidden');
    manualSyncCard.classList.add('hidden');

    connectionIndicator.textContent = 'Disconnected';
    connectionIndicator.className = 'badge disconnected';
    
    // Clear inputs except saved values
    configError.classList.add('hidden');
  }

  function showConfigError(message) {
    configError.textContent = message;
    configError.classList.remove('hidden');
  }

  function showManualSyncStatus(message, type) {
    manualSyncStatus.textContent = message;
    manualSyncStatus.className = 'status-msg';
    if (type === 'success') {
      manualSyncStatus.classList.add('success');
    } else if (type === 'error') {
      manualSyncStatus.classList.add('error');
    }
    manualSyncStatus.classList.remove('hidden');
  }

  // Load and Render Sync Logs
  function renderLogs() {
    chrome.storage.local.get(['sync_logs', 'github_repo', 'github_branch', 'github_prefix'], (data) => {
      const logs = data.sync_logs || [];
      const repo = data.github_repo || '';
      const branch = data.github_branch || 'main';
      const prefix = data.github_prefix || 'LeetCode';

      logsContainer.innerHTML = '';

      if (logs.length === 0) {
        logsContainer.innerHTML = '<div class="empty-state">No submissions synced yet. Try solving a problem on LeetCode!</div>';
        return;
      }

      logs.forEach(log => {
        const item = document.createElement('div');
        item.className = 'log-item';

        const difficultyClass = log.difficulty ? log.difficulty.toLowerCase() : 'easy';
        const dateStr = formatDateTime(log.timestamp);
        
        // Structure directory path to create GitHub links
        const paddedId = log.id ? log.id.toString().padStart(4, '0') : '0000';
        const folderName = `${paddedId}-${log.slug}`;
        const relativePath = prefix.trim() ? `${prefix.trim()}/problems/${folderName}` : `problems/${folderName}`;
        const githubUrl = `https://github.com/${repo}/tree/${branch}/${relativePath}`;

        item.innerHTML = `
          <div class="log-info">
            <span class="log-title">${log.id}. ${log.title}</span>
            <div class="log-meta">
              <span class="log-difficulty ${difficultyClass}">${log.difficulty || 'Easy'}</span>
              <span class="dot">•</span>
              <span>${log.lang || 'python'}</span>
              <span class="dot">•</span>
              <span>${dateStr}</span>
            </div>
          </div>
          <button class="btn-link view-code-btn" data-url="${githubUrl}">View Git</button>
        `;

        // Handle opening the Github file path in a new tab when clicked
        item.querySelector('.view-code-btn').addEventListener('click', (e) => {
          const url = e.target.getAttribute('data-url');
          if (url && repo) {
            chrome.tabs.create({ url });
          }
        });

        logsContainer.appendChild(item);
      });
    });
  }

  // Helper: Format ISO date string into readable text
  function formatDateTime(isoString) {
    try {
      const date = new Date(isoString);
      return date.toLocaleDateString(undefined, { 
        month: 'short', 
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit'
      });
    } catch (e) {
      return 'Recent';
    }
  }
});
