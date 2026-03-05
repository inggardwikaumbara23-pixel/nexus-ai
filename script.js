/* =============================================
   NEXUS AI — script.js
   Core Application Logic
   ============================================= */

'use strict';

// ─── CONFIG ───────────────────────────────────────────────────────────────────
const CONFIG = {
  API_KEY:      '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',
  API_URL:      'https://api.groq.com/openai/v1/chat/completions',
  DEFAULT_MODEL:'llama-3.3-70b-versatile',
  SYSTEM_PROMPT:`You are NEXUS AI — a brilliant, witty, and highly capable AI assistant. 
You communicate clearly and helpfully. You support markdown in your responses.
When writing code, always use proper fenced code blocks with the language specified.
Be concise but thorough. Be friendly and professional.`,
  MAX_TOKENS:   2048,
  STORAGE_KEY:  'nexus_ai_sessions',
  ARCHIVE_KEY:  'nexus_ai_archive',
};

// ─── STATE ────────────────────────────────────────────────────────────────────
let state = {
  currentModel:   CONFIG.DEFAULT_MODEL,
  sessions:       [],          // all chat sessions
  activeSession:  null,        // { id, title, messages: [{role, content, ts, imageB64?}] }
  isStreaming:    false,
  pendingImageB64: null,
  pendingImageType: null,
};

// ─── DOM REFS ─────────────────────────────────────────────────────────────────
const $ = id => document.getElementById(id);
const DOM = {
  messagesContainer:    $('messagesContainer'),
  welcomeScreen:        $('welcomeScreen'),
  messageInput:         $('messageInput'),
  sendBtn:              $('sendBtn'),
  uploadBtn:            $('uploadBtn'),
  imageInput:           $('imageInput'),
  imagePreviewContainer:$('imagePreviewContainer'),
  imagePreview:         $('imagePreview'),
  removeImageBtn:       $('removeImageBtn'),
  typingIndicator:      $('typingIndicator'),
  chatHistoryList:      $('chatHistoryList'),
  btnNewChat:           $('btnNewChat'),
  btnClearChat:         $('btnClearChat'),
  btnArchiveToggle:     $('btnArchiveToggle'),
  sidebarLeft:          $('sidebarLeft'),
  sidebarRight:         $('sidebarRight'),
  sidebarToggle:        $('sidebarToggle'),
  mobileMenuBtn:        $('mobileMenuBtn'),
  closeArchiveBtn:      $('closeArchiveBtn'),
  overlay:              $('overlay'),
  archiveList:          $('archiveList'),
  archiveSearch:        $('archiveSearch'),
  currentModelEl:       $('currentModel'),
  modelDropdown:        $('modelDropdown'),
  toast:                $('toast'),
};

// ─── MARKED CONFIG ────────────────────────────────────────────────────────────
marked.setOptions({
  breaks: true,
  gfm:    true,
  highlight: (code, lang) => {
    if (lang && hljs.getLanguage(lang)) {
      try { return hljs.highlight(code, { language: lang }).value; } catch {}
    }
    return hljs.highlightAuto(code).value;
  },
});

// Custom renderer for code blocks
const renderer = new marked.Renderer();
renderer.code = (code, lang) => {
  const language = lang || 'plaintext';
  let highlighted;
  try {
    highlighted = hljs.getLanguage(language)
      ? hljs.highlight(code, { language }).value
      : hljs.highlightAuto(code).value;
  } catch { highlighted = code; }
  return `<div class="code-block-wrapper">
    <div class="code-block-header">
      <span class="code-lang">${language}</span>
      <button class="code-copy-btn" onclick="copyCode(this)">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/>
        </svg>Copy
      </button>
    </div>
    <pre><code class="hljs language-${language}">${highlighted}</code></pre>
  </div>`;
};
marked.use({ renderer });

// ─── INIT ─────────────────────────────────────────────────────────────────────
function init() {
  loadSessions();
  renderHistory();
  renderArchive();
  bindEvents();
  autoResizeTextarea();
}

// ─── SESSION MANAGEMENT ──────────────────────────────────────────────────────
function loadSessions() {
  try {
    const saved = localStorage.getItem(CONFIG.STORAGE_KEY);
    state.sessions = saved ? JSON.parse(saved) : [];
  } catch { state.sessions = []; }
}

function saveSessions() {
  try { localStorage.setItem(CONFIG.STORAGE_KEY, JSON.stringify(state.sessions)); } catch {}
}

function createNewSession(firstMsg = '') {
  const session = {
    id:       Date.now().toString(),
    title:    firstMsg ? truncateTitle(firstMsg) : 'New Chat',
    messages: [],
    createdAt: new Date().toISOString(),
  };
  state.sessions.unshift(session);
  state.activeSession = session;
  saveSessions();
  renderHistory();
  showChat();
  return session;
}

function loadSession(id) {
  const session = state.sessions.find(s => s.id === id);
  if (!session) return;
  state.activeSession = session;
  renderHistory();
  renderAllMessages();
  closeMobileSidebars();
}

function deleteSession(id, ev) {
  ev.stopPropagation();
  state.sessions = state.sessions.filter(s => s.id !== id);
  if (state.activeSession?.id === id) {
    state.activeSession = null;
    showWelcome();
  }
  saveSessions();
  renderHistory();
  showToast('Chat deleted', 'success');
}

function truncateTitle(text) {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length > 36 ? clean.slice(0, 36) + '…' : clean;
}

// ─── RENDERING ────────────────────────────────────────────────────────────────
function showWelcome() {
  DOM.messagesContainer.innerHTML = '';
  const ws = document.createElement('div');
  ws.className = 'welcome-screen';
  ws.id = 'welcomeScreen';
  ws.innerHTML = `
    <div class="welcome-logo">
      <svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" width="72" height="72">
        <polygon points="32,4 60,20 60,44 32,60 4,44 4,20" fill="none" stroke="url(#wHG)" stroke-width="2"/>
        <circle cx="32" cy="32" r="10" fill="url(#wCG)"/>
        <line x1="32" y1="14" x2="32" y2="22" stroke="url(#wHG)" stroke-width="2"/>
        <line x1="32" y1="42" x2="32" y2="50" stroke="url(#wHG)" stroke-width="2"/>
        <line x1="14" y1="23" x2="22" y2="27" stroke="url(#wHG)" stroke-width="2"/>
        <line x1="42" y1="37" x2="50" y2="41" stroke="url(#wHG)" stroke-width="2"/>
        <line x1="50" y1="23" x2="42" y2="27" stroke="url(#wHG)" stroke-width="2"/>
        <line x1="22" y1="37" x2="14" y2="41" stroke="url(#wHG)" stroke-width="2"/>
        <defs>
          <linearGradient id="wHG" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="#6e40f7"/><stop offset="100%" stop-color="#00d4ff"/>
          </linearGradient>
          <radialGradient id="wCG">
            <stop offset="0%" stop-color="#00d4ff" stop-opacity="0.9"/>
            <stop offset="100%" stop-color="#6e40f7" stop-opacity="0.6"/>
          </radialGradient>
        </defs>
      </svg>
    </div>
    <h1 class="welcome-title">NEXUS <em>AI</em></h1>
    <p class="welcome-subtitle">Your intelligent assistant. Ask me anything.</p>
    <div class="welcome-suggestions">
      <div class="suggestion-chip" data-text="Explain quantum computing in simple terms">⚛️ Explain quantum computing</div>
      <div class="suggestion-chip" data-text="Write a Python function to sort a list of dictionaries by a key">🐍 Python sorting function</div>
      <div class="suggestion-chip" data-text="What are the latest trends in AI?">🤖 Latest AI trends</div>
      <div class="suggestion-chip" data-text="Help me write a professional email to decline a meeting politely">✉️ Decline a meeting politely</div>
    </div>`;
  DOM.messagesContainer.appendChild(ws);
  // rebind chips
  ws.querySelectorAll('.suggestion-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      DOM.messageInput.value = chip.dataset.text;
      autoResizeTextarea();
      updateSendBtn();
      DOM.messageInput.focus();
    });
  });
}

function showChat() {
  DOM.messagesContainer.innerHTML = '';
}

function renderAllMessages() {
  DOM.messagesContainer.innerHTML = '';
  if (!state.activeSession || !state.activeSession.messages.length) {
    showWelcome();
    return;
  }
  state.activeSession.messages.forEach(msg => {
    appendMessageBubble(msg, false);
  });
  scrollToBottom();
}

function renderHistory() {
  DOM.chatHistoryList.innerHTML = '';
  if (!state.sessions.length) {
    DOM.chatHistoryList.innerHTML = '<p style="font-size:0.8rem;color:var(--text-muted);padding:10px 8px;">No chats yet</p>';
    return;
  }
  state.sessions.forEach(session => {
    const item = document.createElement('div');
    item.className = 'history-item' + (state.activeSession?.id === session.id ? ' active' : '');
    item.innerHTML = `
      <span class="history-item-icon">💬</span>
      <span class="history-item-text">${escHtml(session.title)}</span>
      <button class="history-item-del" title="Delete">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6"/>
          <path d="M10 11v6M14 11v6"/><path d="M9 6V4a1 1 0 011-1h4a1 1 0 011 1v2"/>
        </svg>
      </button>`;
    item.querySelector('.history-item-del').addEventListener('click', e => deleteSession(session.id, e));
    item.addEventListener('click', () => loadSession(session.id));
    DOM.chatHistoryList.appendChild(item);
  });
}

function renderArchive() {
  const sessions = state.sessions;
  const query    = DOM.archiveSearch.value.toLowerCase();
  const filtered = query ? sessions.filter(s => s.title.toLowerCase().includes(query)) : sessions;

  DOM.archiveList.innerHTML = '';
  if (!filtered.length) {
    DOM.archiveList.innerHTML = `<div class="archive-empty">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" width="40"><polyline points="21 8 21 21 3 21 3 8"/><rect x="1" y="3" width="22" height="5"/><line x1="10" y1="12" x2="14" y2="12"/></svg>
      <p>${query ? 'No results found' : 'No archived chats yet'}</p></div>`;
    return;
  }
  filtered.forEach(session => {
    const el = document.createElement('div');
    el.className = 'archive-item';
    el.innerHTML = `
      <div class="archive-item-title">${escHtml(session.title)}</div>
      <div class="archive-item-meta">
        <span>${formatDate(session.createdAt)}</span>
        <span class="archive-msg-count">${session.messages.length} msg</span>
      </div>`;
    el.addEventListener('click', () => {
      loadSession(session.id);
      DOM.sidebarRight.classList.remove('open');
      DOM.overlay.classList.remove('show');
    });
    DOM.archiveList.appendChild(el);
  });
}

// ─── MESSAGE BUBBLES ──────────────────────────────────────────────────────────
function appendMessageBubble(msg, animate = true) {
  const isUser = msg.role === 'user';
  const group  = document.createElement('div');
  group.className = 'message-group';

  const row = document.createElement('div');
  row.className = `message-row ${isUser ? 'user' : 'ai'}`;

  const avatar = document.createElement('div');
  avatar.className = `avatar ${isUser ? 'avatar-user' : 'avatar-ai'}`;
  avatar.textContent = isUser ? 'U' : 'N';

  const bubbleWrap = document.createElement('div');
  bubbleWrap.className = 'bubble-wrap';

  const bubble = document.createElement('div');
  bubble.className = `bubble ${isUser ? 'bubble-user' : 'bubble-ai'}`;
  bubble.id = msg.id || '';

  // Render content
  if (isUser) {
    if (msg.imageB64) {
      bubble.classList.add('bubble-image');
      const img = document.createElement('img');
      img.src = `data:${msg.imageType || 'image/jpeg'};base64,${msg.imageB64}`;
      img.alt = 'Uploaded image';
      bubble.appendChild(img);
    }
    const textNode = document.createElement('span');
    textNode.textContent = msg.content;
    bubble.appendChild(textNode);
  } else {
    bubble.innerHTML = parseMarkdown(msg.content);
  }

  // Meta row
  const meta = document.createElement('div');
  meta.className = 'msg-meta';
  const ts = document.createElement('span');
  ts.className = 'timestamp';
  ts.textContent = formatTime(msg.ts);
  meta.appendChild(ts);

  // Copy button
  const copyBtn = document.createElement('button');
  copyBtn.className = 'msg-action-btn';
  copyBtn.title = 'Copy';
  copyBtn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
    <rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/></svg>`;
  copyBtn.addEventListener('click', () => {
    navigator.clipboard.writeText(msg.content).then(() => showToast('Copied!', 'success'));
  });
  meta.appendChild(copyBtn);

  // Regenerate button (AI only)
  if (!isUser) {
    const regenBtn = document.createElement('button');
    regenBtn.className = 'msg-action-btn';
    regenBtn.title = 'Regenerate';
    regenBtn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
      <polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>`;
    regenBtn.addEventListener('click', () => regenerateLastResponse());
    meta.appendChild(regenBtn);
  }

  bubbleWrap.appendChild(bubble);
  bubbleWrap.appendChild(meta);
  row.appendChild(avatar);
  row.appendChild(bubbleWrap);
  group.appendChild(row);

  if (!animate) group.style.animation = 'none';
  DOM.messagesContainer.appendChild(group);
  scrollToBottom();

  return { group, bubble };
}

function parseMarkdown(text) {
  try { return marked.parse(text); } catch { return escHtml(text); }
}

// ─── SEND MESSAGE ─────────────────────────────────────────────────────────────
async function sendMessage() {
  const text    = DOM.messageInput.value.trim();
  const imageB64  = state.pendingImageB64;
  const imageType = state.pendingImageType;

  if (!text && !imageB64) return;
  if (state.isStreaming)   return;

  // Create session on first message
  if (!state.activeSession) {
    createNewSession(text || 'Image upload');
  } else if (!state.activeSession.messages.length) {
    state.activeSession.title = text ? truncateTitle(text) : 'Image upload';
  }

  // Clear input
  DOM.messageInput.value = '';
  autoResizeTextarea();
  updateSendBtn();
  clearImagePreview();

  // User message object
  const userMsg = {
    id:        'msg-' + Date.now(),
    role:      'user',
    content:   text,
    ts:        new Date().toISOString(),
    imageB64,
    imageType,
  };

  state.activeSession.messages.push(userMsg);
  saveSessions();
  renderHistory();

  appendMessageBubble(userMsg);

  // Show typing indicator
  setTyping(true);
  state.isStreaming = true;

  try {
    const aiContent = await callGroqAPI(state.activeSession.messages, imageB64, imageType);

    const aiMsg = {
      id:      'msg-' + Date.now(),
      role:    'assistant',
      content: aiContent,
      ts:      new Date().toISOString(),
    };

    state.activeSession.messages.push(aiMsg);
    saveSessions();
    renderHistory();
    renderArchive();

    setTyping(false);
    appendMessageBubble(aiMsg);

  } catch (err) {
    setTyping(false);
    const errMsg = {
      id:      'msg-' + Date.now(),
      role:    'assistant',
      content: `⚠️ **Error:** ${err.message || 'Something went wrong. Please try again.'}`,
      ts:      new Date().toISOString(),
    };
    state.activeSession.messages.push(errMsg);
    saveSessions();
    appendMessageBubble(errMsg);
    showToast('Request failed', 'error');
  } finally {
    state.isStreaming = false;
  }
}

// ─── GROQ API CALL ───────────────────────────────────────────────────────────
async function callGroqAPI(messages, imageB64, imageType) {
  // Build messages for API
  const apiMessages = [{ role: 'system', content: CONFIG.SYSTEM_PROMPT }];

  messages.forEach(msg => {
    if (msg.role === 'user') {
      if (msg.imageB64 && msg.content) {
        // Vision: text + image
        apiMessages.push({
          role:    'user',
          content: [
            { type: 'text', text: msg.content },
            { type: 'image_url', image_url: { url: `data:${msg.imageType || 'image/jpeg'};base64,${msg.imageB64}` } },
          ],
        });
      } else if (msg.imageB64) {
        apiMessages.push({
          role:    'user',
          content: [
            { type: 'text', text: 'Please describe this image.' },
            { type: 'image_url', image_url: { url: `data:${msg.imageType || 'image/jpeg'};base64,${msg.imageB64}` } },
          ],
        });
      } else {
        apiMessages.push({ role: 'user', content: msg.content });
      }
    } else {
      apiMessages.push({ role: 'assistant', content: msg.content });
    }
  });

  const payload = {
    model:      state.currentModel,
    messages:   apiMessages,
    max_tokens: CONFIG.MAX_TOKENS,
    temperature:0.7,
    stream:     false,
  };

  const resp = await fetch(CONFIG.API_URL, {
    method:  'POST',
    headers: {
      'Authorization': `Bearer ${CONFIG.API_KEY}`,
      'Content-Type':  'application/json',
    },
    body: JSON.stringify(payload),
  });

  if (!resp.ok) {
    const errData = await resp.json().catch(() => ({}));
    throw new Error(errData?.error?.message || `HTTP ${resp.status}`);
  }

  const data = await resp.json();
  return data.choices?.[0]?.message?.content || '(No response)';
}

// ─── REGENERATE ───────────────────────────────────────────────────────────────
async function regenerateLastResponse() {
  if (!state.activeSession || state.isStreaming) return;
  const msgs = state.activeSession.messages;
  if (!msgs.length) return;

  // Remove last AI message
  const last = msgs[msgs.length - 1];
  if (last.role !== 'assistant') return;
  state.activeSession.messages.pop();
  saveSessions();

  // Re-render
  renderAllMessages();
  setTyping(true);
  state.isStreaming = true;

  try {
    const aiContent = await callGroqAPI(state.activeSession.messages);
    const aiMsg = { id: 'msg-' + Date.now(), role: 'assistant', content: aiContent, ts: new Date().toISOString() };
    state.activeSession.messages.push(aiMsg);
    saveSessions();
    setTyping(false);
    appendMessageBubble(aiMsg);
  } catch (err) {
    setTyping(false);
    showToast('Regeneration failed', 'error');
    console.error(err);
  } finally {
    state.isStreaming = false;
  }
}

// ─── UI HELPERS ───────────────────────────────────────────────────────────────
function setTyping(show) {
  DOM.typingIndicator.style.display = show ? 'flex' : 'none';
  if (show) scrollToBottom();
}

function scrollToBottom() {
  requestAnimationFrame(() => {
    DOM.messagesContainer.scrollTop = DOM.messagesContainer.scrollHeight;
  });
}

function updateSendBtn() {
  const hasText  = DOM.messageInput.value.trim().length > 0;
  const hasImage = !!state.pendingImageB64;
  DOM.sendBtn.disabled = !(hasText || hasImage);
}

function autoResizeTextarea() {
  const ta = DOM.messageInput;
  ta.style.height = 'auto';
  ta.style.height = Math.min(ta.scrollHeight, 200) + 'px';
}

function clearChat() {
  if (!state.activeSession) return;
  if (!confirm('Clear all messages in this chat?')) return;
  state.activeSession.messages = [];
  saveSessions();
  renderHistory();
  renderArchive();
  showWelcome();
  showToast('Chat cleared', 'success');
}

function clearImagePreview() {
  state.pendingImageB64  = null;
  state.pendingImageType = null;
  DOM.imageInput.value   = '';
  DOM.imagePreviewContainer.style.display = 'none';
  DOM.imagePreview.src = '';
}

function showToast(msg, type = '') {
  DOM.toast.textContent = msg;
  DOM.toast.className   = `toast show${type ? ' ' + type : ''}`;
  setTimeout(() => { DOM.toast.className = 'toast'; }, 2800);
}

function formatTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function escHtml(str = '') {
  return str.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function closeMobileSidebars() {
  DOM.sidebarLeft.classList.remove('mobile-open');
  DOM.overlay.classList.remove('show');
}

// ─── IMAGE UPLOAD ─────────────────────────────────────────────────────────────
function handleImageUpload(file) {
  if (!file || !file.type.startsWith('image/')) {
    showToast('Please upload a valid image', 'error');
    return;
  }
  if (file.size > 10 * 1024 * 1024) {
    showToast('Image too large (max 10MB)', 'error');
    return;
  }
  const reader = new FileReader();
  reader.onload = e => {
    const result  = e.target.result;
    const b64     = result.split(',')[1];
    state.pendingImageB64  = b64;
    state.pendingImageType = file.type;
    DOM.imagePreview.src   = result;
    DOM.imagePreviewContainer.style.display = 'block';
    updateSendBtn();
    showToast('Image ready to send!', 'success');
  };
  reader.readAsDataURL(file);
}

// Global code copy (for inline code-block buttons)
window.copyCode = function(btn) {
  const code = btn.closest('.code-block-wrapper').querySelector('code');
  if (!code) return;
  navigator.clipboard.writeText(code.textContent).then(() => {
    const orig = btn.innerHTML;
    btn.textContent = '✓ Copied!';
    btn.style.color = '#00e676';
    setTimeout(() => { btn.innerHTML = orig; btn.style.color = ''; }, 2000);
  });
};

// ─── EVENT BINDINGS ───────────────────────────────────────────────────────────
function bindEvents() {
  // Send on button click
  DOM.sendBtn.addEventListener('click', sendMessage);

  // Send on Enter (Shift+Enter for newline)
  DOM.messageInput.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  });

  // Input change
  DOM.messageInput.addEventListener('input', () => {
    autoResizeTextarea();
    updateSendBtn();
  });

  // Upload button
  DOM.uploadBtn.addEventListener('click', () => DOM.imageInput.click());
  DOM.imageInput.addEventListener('change', e => {
    if (e.target.files?.[0]) handleImageUpload(e.target.files[0]);
  });

  // Remove image
  DOM.removeImageBtn.addEventListener('click', clearImagePreview);

  // Drag & drop image
  DOM.messagesContainer.addEventListener('dragover', e => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  });
  DOM.messagesContainer.addEventListener('drop', e => {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    if (file?.type.startsWith('image/')) handleImageUpload(file);
  });

  // New chat
  DOM.btnNewChat.addEventListener('click', () => {
    state.activeSession = null;
    createNewSession();
    showWelcome();
    closeMobileSidebars();
  });

  // Clear chat
  DOM.btnClearChat.addEventListener('click', clearChat);

  // Archive toggle
  DOM.btnArchiveToggle.addEventListener('click', () => {
    const isOpen = DOM.sidebarRight.classList.toggle('open');
    if (isOpen) {
      DOM.overlay.classList.add('show');
      renderArchive();
    } else {
      DOM.overlay.classList.remove('show');
    }
  });
  DOM.closeArchiveBtn.addEventListener('click', () => {
    DOM.sidebarRight.classList.remove('open');
    DOM.overlay.classList.remove('show');
  });

  // Mobile menu
  DOM.mobileMenuBtn.addEventListener('click', () => {
    DOM.sidebarLeft.classList.toggle('mobile-open');
    DOM.overlay.classList.toggle('show');
  });

  // Sidebar desktop toggle
  DOM.sidebarToggle.addEventListener('click', () => {
    DOM.sidebarLeft.classList.toggle('collapsed');
  });

  // Overlay click
  DOM.overlay.addEventListener('click', () => {
    DOM.sidebarLeft.classList.remove('mobile-open');
    DOM.sidebarRight.classList.remove('open');
    DOM.overlay.classList.remove('show');
  });

  // Model selector
  document.querySelector('.model-badge').addEventListener('click', e => {
    e.stopPropagation();
    DOM.modelDropdown.classList.toggle('open');
  });
  DOM.modelDropdown.querySelectorAll('.model-option').forEach(opt => {
    opt.addEventListener('click', () => {
      state.currentModel = opt.dataset.model;
      DOM.currentModelEl.textContent = opt.textContent;
      DOM.modelDropdown.querySelectorAll('.model-option').forEach(o => o.classList.remove('active'));
      opt.classList.add('active');
      DOM.modelDropdown.classList.remove('open');
      showToast(`Model: ${opt.textContent}`, 'success');
    });
  });
  document.addEventListener('click', () => DOM.modelDropdown.classList.remove('open'));

  // Archive search
  DOM.archiveSearch.addEventListener('input', renderArchive);

  // Welcome suggestion chips (initial)
  document.querySelectorAll('.suggestion-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      DOM.messageInput.value = chip.dataset.text;
      autoResizeTextarea();
      updateSendBtn();
      DOM.messageInput.focus();
    });
  });

  // Paste image
  document.addEventListener('paste', e => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of items) {
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) { handleImageUpload(file); break; }
      }
    }
  });
}

// ─── BOOT ─────────────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  init();

  // Add subtle entry animation to main UI
  document.querySelector('.app-container').style.opacity = '0';
  requestAnimationFrame(() => {
    document.querySelector('.app-container').style.transition = 'opacity 0.5s ease';
    document.querySelector('.app-container').style.opacity = '1';
  });
});
