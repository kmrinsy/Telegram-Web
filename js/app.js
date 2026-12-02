/* ==========================================================================
   Telegram Web — app logic
   Vanilla JS. Two modes:
     - Demo mode (no Supabase credentials): state lives in localStorage.
     - Supabase mode (js/config.js filled in): email magic-link auth, chats,
       messages, read receipts and realtime from Supabase; media in Storage.
   ========================================================================== */

(() => {
  'use strict';

  /* ------------------------------------------------------------------ */
  /* Constants & helpers                                                 */
  /* ------------------------------------------------------------------ */

  const STORAGE_KEY = 'telegram-web-v1';
  const sb = window.supabaseClient || null;
  const REMOTE = Boolean(sb);
  const MSG_SELECT = '*, sender:profiles!sender_id(display_name), reads:message_reads(user_id)';
  const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;

  const now = Date.now();
  const minsAgo = (minutes) => now - minutes * 60000;

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

  const escapeHTML = (value) => String(value).replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[ch]));

  const uid = () => (window.crypto && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `m-${Date.now()}-${Math.random().toString(16).slice(2)}`);

  const timeLabel = (ts) => new Date(ts).toLocaleTimeString(undefined, {
    hour: '2-digit', minute: '2-digit', hour12: false
  });

  const dateLabel = (ts) => {
    const d = new Date(ts);
    const today = new Date();
    const yesterday = new Date(today);
    yesterday.setDate(today.getDate() - 1);
    if (d.toDateString() === today.toDateString()) return 'Today';
    if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
    const opts = { month: 'short', day: 'numeric' };
    if (d.getFullYear() !== today.getFullYear()) opts.year = 'numeric';
    return d.toLocaleDateString(undefined, opts);
  };

  const listTime = (ts) => {
    if (!ts) return '';
    const d = new Date(ts);
    const today = new Date();
    const yesterday = new Date(today);
    yesterday.setDate(today.getDate() - 1);
    if (d.toDateString() === today.toDateString()) return timeLabel(ts);
    if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  };

  const initials = (name) => {
    const words = String(name).trim().split(/\s+/).filter(Boolean);
    if (!words.length) return '?';
    if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
    return (words[0][0] + words[1][0]).toUpperCase();
  };

  /**
   * Resolve a chat avatar from Supabase Storage.
   * Set `avatarUrl` on a chat to either a full public URL or an object path
   * inside TELEGRAM_CONFIG.MEDIA_BUCKET (e.g. "avatars/alice.jpg").
   * If the image fails to load it removes itself and the gradient + initials remain.
   */
  const avatarImg = (chat) => {
    const raw = chat && chat.avatarUrl;
    if (!raw) return '';

    const config = window.TELEGRAM_CONFIG || {};
    const base = String(config.SUPABASE_URL || '').replace(/\/$/, '');
    const bucket = config.MEDIA_BUCKET || 'media';
    const url = /^https?:\/\//i.test(raw)
      ? raw
      : base
        ? `${base}/storage/v1/object/public/${bucket}/${String(raw).replace(/^\//, '')}`
        : '';

    if (!url) return '';
    return `<img class="avatar__img" src="${escapeHTML(url)}" alt="" loading="lazy" onerror="this.remove()">`;
  };

  const isMobileView = () => window.matchMedia('(max-width: 860px)').matches;

  /* Inline icon strings used by rendered chat rows / bubbles */
  const VERIFIED = '<svg class="verified" viewBox="0 0 24 24" width="14" height="14" aria-label="Verified"><circle cx="12" cy="12" r="10" fill="currentColor"/><path d="M7.3 12.4l3.1 3.1 6.3-6.7" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  const SINGLE_CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12.5l5 5L20 6.5"/></svg>';

  const DOUBLE_CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M1.5 12.5l4.5 4.5L16 6.5"/><path d="M8 12.5l4.5 4.5L23 6.5"/></svg>';

  const PIN_ICON = '<svg class="chat-item__icon" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4h6l-1 6 4 4H6l4-4-1-6z"/><path d="M12 14v7"/></svg>';

  const MUTED_ICON = '<svg class="chat-item__icon" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5L6 9H3v6h3l5 4V5z"/><path d="M22 9l-6 6M16 9l6 6"/></svg>';

  /* ------------------------------------------------------------------ */
  /* Seed data (demo mode only)                                         */
  /* ------------------------------------------------------------------ */

  const SEED_CHATS = [
    {
      id: 'saved',
      name: 'Saved Messages',
      type: 'saved',
      meta: 'your cloud storage',
      colors: ['#5eb5f7', '#2a8bd6'],
      pinned: true,
      unread: 0,
      messages: [
        { id: 's1', out: true, text: 'Welcome to your cloud storage ☁️\nAnything you send here stays only with you.', ts: minsAgo(180), status: 'read' },
        { id: 's2', out: true, text: 'Links, notes and files — synced across all devices.', ts: minsAgo(179), status: 'read' }
      ]
    },
    {
      id: 'alice',
      name: 'Alice Carter',
      type: 'direct',
      meta: 'online',
      online: true,
      verified: true,
      colors: ['#ff9a62', '#f2653f'],
      pinned: true,
      unread: 2,
      replies: [
        { text: 'Sounds good! See you at 7 then 🎉' },
        { text: 'Haha, exactly 😄' },
        { text: 'I just sent the files — check your inbox.' },
        { text: 'Perfect, thanks for letting me know!' }
      ],
      messages: [
        { id: 'a1', out: false, text: 'Hey! Are we still on for dinner tonight?', ts: minsAgo(48), status: 'read' },
        { id: 'a2', out: true, text: 'Absolutely. That new place on 5th?', ts: minsAgo(45), status: 'read' },
        { id: 'a3', out: false, text: 'Yes! I heard their pasta is amazing 🍝', ts: minsAgo(43), status: 'read' },
        { id: 'a4', out: false, text: 'Booked a table for 7pm. Don’t be late 😉', ts: minsAgo(12), status: 'read' }
      ]
    },
    {
      id: 'design',
      name: 'Design Team',
      type: 'group',
      meta: '12 members, 3 online',
      colors: ['#a78bfa', '#7c5cf0'],
      unread: 5,
      replies: [
        { text: 'Love it. Ship it 🚀', sender: 'Mia', color: '#ffb26b' },
        { text: 'Let’s review the new screens tomorrow.', sender: 'Jonas', color: '#7dd3fc' },
        { text: 'Updated the Figma file with the final tokens.', sender: 'Mia', color: '#ffb26b' }
      ],
      messages: [
        { id: 'd1', out: false, sender: 'Mia', color: '#ffb26b', text: 'The new onboarding flow is ready for review.', ts: minsAgo(140), status: 'read' },
        { id: 'd2', out: false, sender: 'Jonas', color: '#7dd3fc', text: 'Looks clean! The spacing feels much better now.', ts: minsAgo(132), status: 'read' },
        { id: 'd3', out: true, text: 'Great work team. I’ll leave comments before EOD.', ts: minsAgo(120), status: 'read' },
        { id: 'd4', out: false, sender: 'Mia', color: '#ffb26b', text: 'Can someone check the dark theme contrast on mobile?', ts: minsAgo(35), status: 'read' },
        { id: 'd5', out: false, sender: 'Jonas', color: '#7dd3fc', text: 'On it. I’ll post screenshots in a bit.', ts: minsAgo(33), status: 'read' }
      ]
    },
    {
      id: 'tips',
      name: 'Telegram Tips',
      type: 'channel',
      meta: '1.2M subscribers',
      colors: ['#5eead4', '#14b8a6'],
      verified: true,
      muted: true,
      unread: 0,
      messages: [
        { id: 't1', out: false, text: 'Tip: Hold the send button to schedule a message for later ⏰', ts: minsAgo(300), status: 'read' },
        { id: 't2', out: false, text: 'Did you know? You can pin up to 5 chats to keep them on top.', ts: minsAgo(240), status: 'read' }
      ]
    },
    {
      id: 'mom',
      name: 'Mom',
      type: 'direct',
      meta: 'last seen recently',
      colors: ['#fda4af', '#e11d48'],
      unread: 1,
      replies: [
        { text: 'Okay sweetheart, drive safe ❤️' },
        { text: 'Call me when you’re free!' },
        { text: 'I made your favorite soup 🍲' }
      ],
      messages: [
        { id: 'm1', out: false, text: 'Are you eating properly?', ts: minsAgo(210), status: 'read' },
        { id: 'm2', out: true, text: 'Yes mom, don’t worry 😅', ts: minsAgo(205), status: 'read' },
        { id: 'm3', out: false, text: 'Come visit this weekend, I’m making your favorite.', ts: minsAgo(90), status: 'read' }
      ]
    },
    {
      id: 'dev',
      name: 'Dev Squad',
      type: 'group',
      meta: '8 members, 2 online',
      colors: ['#93c5fd', '#3b82f6'],
      unread: 0,
      replies: [
        { text: 'Deployed to staging. Looks good ✅', sender: 'Sam', color: '#f9a8d4' },
        { text: 'I’ll open a PR for the auth flow.', sender: 'Priya', color: '#fcd34d' },
        { text: 'Anyone up for a quick sync at 4?', sender: 'Leo', color: '#86efac' }
      ],
      messages: [
        { id: 'v1', out: false, sender: 'Sam', color: '#f9a8d4', text: 'Supabase RLS policies are merged.', ts: minsAgo(600), status: 'read' },
        { id: 'v2', out: false, sender: 'Priya', color: '#fcd34d', text: 'Nice. Vercel preview is green too.', ts: minsAgo(590), status: 'read' },
        { id: 'v3', out: true, text: 'Perfect. Let’s wire up the chat UI next.', ts: minsAgo(560), status: 'read' }
      ]
    }
  ];

  /* ------------------------------------------------------------------ */
  /* DOM references                                                     */
  /* ------------------------------------------------------------------ */

  const appEl = $('#app');
  const chatListEl = $('#chatList');
  const chatViewEl = $('#chatView');
  const emptyEl = $('#emptyState');
  const messagesEl = $('#messages');
  const chatNameEl = $('#chatName');
  const chatStatusEl = $('#chatStatus');
  const chatAvatarEl = $('#chatAvatar');
  const inputEl = $('#messageInput');
  const sendBtn = $('#sendBtn');
  const searchInput = $('#searchInput');
  const searchClear = $('#searchClear');
  const themeToggle = $('#themeToggle');
  const backBtn = $('#backBtn');
  const emojiBtn = $('#emojiBtn');
  const unreadTotalEl = $('#unreadTotal');
  const toastEl = $('#toast');
  const menuBtn = $('#menuBtn');
  const menuEl = $('#menu');
  const optionsBtn = $('#optionsBtn');
  const attachBtn = $('#attachBtn');
  const fileInput = $('#fileInput');
  const authGate = $('#authGate');
  const authForm = $('#authForm');
  const authEmail = $('#authEmail');
  const authSubmit = $('#authSubmit');
  const authStatus = $('#authStatus');
  const authName = $('#authName');
  const authPassword = $('#authPassword');
  const authToggle = $('#authToggle');
  const authMagic = $('#authMagic');
  const authTitle = $('#authTitle');
  const authHint = $('#authHint');
  const pickerEl = $('#picker');
  const pickerTitle = $('#pickerTitle');
  const pickerSearch = $('#pickerSearch');
  const pickerList = $('#pickerList');
  const pickerClose = $('#pickerClose');
  const meNameEl = $('#meName');
  const meAvatarEl = $('#meAvatar');
  const folderButtons = $$('.folder');

  /* ------------------------------------------------------------------ */
  /* State                                                              */
  /* ------------------------------------------------------------------ */

  const state = {
    chats: [],
    activeId: null,
    filter: 'all',
    query: '',
    theme: 'dark',
    typing: new Set(),
    pendingReplies: new Set(),
    user: null,
    channels: [],
    authMode: 'signin',
    pickerHandler: null
  };

  /* ------------------------------------------------------------------ */
  /* Persistence                                                        */
  /* ------------------------------------------------------------------ */

  function save() {
    try {
      const payload = REMOTE
        ? { filter: state.filter, theme: state.theme }
        : { chats: state.chats, activeId: state.activeId, filter: state.filter, theme: state.theme };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch (error) {
      /* Storage can be full or disabled — the app still works in memory. */
    }
  }

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const data = JSON.parse(raw);
      if (REMOTE) {
        /* Supabase mode: only UI preferences are read; demo chats are ignored. */
        return data && typeof data === 'object' ? { theme: data.theme, filter: data.filter, chats: [] } : null;
      }
      if (!data || !Array.isArray(data.chats) || !data.chats.length) return null;
      const valid = data.chats.filter((chat) => chat && typeof chat.id === 'string' && Array.isArray(chat.messages));
      if (!valid.length) return null;
      return { ...data, chats: valid };
    } catch (error) {
      return null;
    }
  }

  /* ------------------------------------------------------------------ */
  /* Rendering                                                          */
  /* ------------------------------------------------------------------ */

  const lastMessage = (chat) => chat.messages[chat.messages.length - 1] || null;
  const lastTs = (chat) => (lastMessage(chat) ? lastMessage(chat).ts : 0);

  const getActiveChat = () => state.chats.find((chat) => chat.id === state.activeId) || null;

  function previewFor(chat) {
    const last = lastMessage(chat);
    if (!last) return 'No messages yet';
    let prefix = '';
    if (last.out) prefix = 'You: ';
    else if (last.sender) prefix = `${last.sender}: `;
    const body = last.text ? String(last.text) : (last.mediaUrl ? '📎 Attachment' : '');
    return prefix + body.replace(/\s+/g, ' ').trim();
  }

  function chatMatches(chat) {
    if (state.filter === 'unread' && !(chat.unread > 0)) return false;
    if (state.filter === 'groups' && chat.type !== 'group') return false;
    if (state.query) {
      const q = state.query.toLowerCase();
      const inName = chat.name.toLowerCase().includes(q);
      const inMessages = chat.messages.some((m) => String(m.text || '').toLowerCase().includes(q));
      if (!inName && !inMessages) return false;
    }
    return true;
  }

  function renderChatList() {
    const totalUnread = state.chats.reduce((sum, chat) => sum + (chat.unread || 0), 0);
    unreadTotalEl.textContent = totalUnread > 99 ? '99+' : String(totalUnread);
    unreadTotalEl.hidden = totalUnread === 0;

    const chats = state.chats
      .filter(chatMatches)
      .slice()
      .sort((a, b) => {
        if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
        return lastTs(b) - lastTs(a);
      });

    if (!chats.length) {
      const hint = REMOTE && !state.query && state.filter === 'all'
        ? 'No chats yet. Open the menu to start one.'
        : 'No chats found';
      chatListEl.innerHTML = `<div class="chat-list__empty">${hint}</div>`;
      updateTitle();
      return;
    }

    chatListEl.innerHTML = chats.map((chat) => {
      const last = lastMessage(chat);
      const unread = chat.unread || 0;
      const colors = chat.colors || ['#3390ec', '#229ed9'];
      return `<button type="button" class="chat-item ${chat.id === state.activeId ? 'is-active' : ''}" data-id="${escapeHTML(chat.id)}" role="listitem">
        <div class="avatar" style="--a1:${colors[0]};--a2:${colors[1]}">
          <span class="avatar__initials">${escapeHTML(initials(chat.name))}</span>
          ${avatarImg(chat)}
          ${chat.online ? '<span class="avatar__online"></span>' : ''}
        </div>
        <div class="chat-item__body">
          <div class="chat-item__top">
            <span class="chat-item__name">${escapeHTML(chat.name)}${chat.verified ? VERIFIED : ''}</span>
            <span class="chat-item__time">${escapeHTML(last ? listTime(last.ts) : '')}</span>
          </div>
          <div class="chat-item__bottom">
            <span class="chat-item__preview">${escapeHTML(previewFor(chat))}</span>
            <span class="chat-item__meta">
              ${chat.muted ? MUTED_ICON : ''}
              ${chat.pinned ? PIN_ICON : ''}
              ${unread > 0 ? `<span class="badge ${chat.muted ? 'badge--muted' : ''}">${unread > 99 ? '99+' : unread}</span>` : ''}
            </span>
          </div>
        </div>
      </button>`;
    }).join('');

    updateTitle();
  }

  function mediaHTML(message) {
    const url = String(message.mediaUrl || '');
    if (!/^https:\/\//i.test(url)) return '';
    const type = String(message.mediaType || '');
    const safe = escapeHTML(url);
    if (type.startsWith('image/')) {
      return `<a class="bubble__media" href="${safe}" target="_blank" rel="noopener noreferrer"><img class="bubble__img" src="${safe}" alt="Image" loading="lazy" onerror="this.replaceWith(document.createTextNode('Image unavailable'))"></a>`;
    }
    if (type.startsWith('video/')) {
      return `<video class="bubble__img" src="${safe}" controls preload="metadata" playsinline></video>`;
    }
    if (type.startsWith('audio/')) {
      return `<audio class="bubble__audio" src="${safe}" controls preload="none"></audio>`;
    }
    return `<a class="bubble__file" href="${safe}" target="_blank" rel="noopener noreferrer">📎 Open attachment</a>`;
  }

  function messageHTML(chat, message) {
    const outClass = message.out ? 'msg--out' : 'msg--in';
    const sender = !message.out && message.sender
      ? `<span class="bubble__sender" style="color:${escapeHTML(message.color || '#7dd3fc')}">${escapeHTML(message.sender)}</span>`
      : '';
    const ticks = message.out
      ? `<span class="msg__ticks">${message.status === 'read' ? DOUBLE_CHECK : SINGLE_CHECK}</span>`
      : '';
    const media = message.mediaUrl ? mediaHTML(message) : '';
    const text = message.text ? `<span class="bubble__text">${escapeHTML(message.text)}</span>` : '';

    return `<div class="msg ${outClass}">
      <div class="bubble">
        ${sender}
        ${media}
        ${text}
        <span class="bubble__meta"><span>${timeLabel(message.ts)}</span>${ticks}</span>
      </div>
    </div>`;
  }

  function renderMessages() {
    const chat = getActiveChat();
    if (!chat) {
      messagesEl.innerHTML = '';
      return;
    }

    let html = '';
    let lastDay = '';

    chat.messages.forEach((message) => {
      const day = new Date(message.ts).toDateString();
      if (day !== lastDay) {
        html += `<div class="date-sep"><span>${escapeHTML(dateLabel(message.ts))}</span></div>`;
        lastDay = day;
      }
      html += messageHTML(chat, message);
    });

    if (state.typing.has(chat.id)) {
      html += '<div class="msg msg--in typing"><div class="bubble bubble--typing" aria-label="typing"><span></span><span></span><span></span></div></div>';
    }

    messagesEl.innerHTML = html;
    scrollToBottom();
  }

  function scrollToBottom() {
    messagesEl.scrollTop = messagesEl.scrollHeight;
  }

  function fillChatHeader(chat) {
    const colors = chat.colors || ['#3390ec', '#229ed9'];
    chatNameEl.textContent = chat.name;
    chatStatusEl.textContent = chat.meta || '';
    chatStatusEl.classList.toggle('is-online', Boolean(chat.online));
    chatAvatarEl.innerHTML = `<span class="avatar__initials">${escapeHTML(initials(chat.name))}</span>${avatarImg(chat)}`;
    chatAvatarEl.style.setProperty('--a1', colors[0]);
    chatAvatarEl.style.setProperty('--a2', colors[1]);
    if (chat.online) {
      if (!chatAvatarEl.querySelector('.avatar__online')) {
        const dot = document.createElement('span');
        dot.className = 'avatar__online';
        chatAvatarEl.appendChild(dot);
      }
    } else {
      const dot = chatAvatarEl.querySelector('.avatar__online');
      if (dot) dot.remove();
    }
  }

  function updateTitle() {
    const total = state.chats.reduce((sum, chat) => sum + (chat.unread || 0), 0);
    document.title = total > 0 ? `(${total}) Telegram` : 'Telegram';
  }

  function updateThemeMeta() {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', state.theme === 'dark' ? '#17212b' : '#ffffff');
  }

  /* ------------------------------------------------------------------ */
  /* Supabase data layer                                                */
  /* ------------------------------------------------------------------ */

  const PALETTE = [
    ['#ff9a62', '#f2653f'], ['#a78bfa', '#7c5cf0'], ['#5eead4', '#14b8a6'],
    ['#fda4af', '#e11d48'], ['#93c5fd', '#3b82f6'], ['#fcd34d', '#f59e0b'],
    ['#86efac', '#16a34a'], ['#5eb5f7', '#2a8bd6']
  ];
  const SENDER_COLORS = ['#ffb26b', '#7dd3fc', '#f9a8d4', '#fcd34d', '#86efac', '#c4b5fd'];

  const hashIndex = (value, size) => {
    let h = 0;
    for (const ch of String(value)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return h % size;
  };

  function buildChat(row) {
    const members = (row.members || []).map((m) => ({
      id: m.user_id,
      name: (m.profile && m.profile.display_name) || 'User',
      avatar: (m.profile && m.profile.avatar_url) || null
    }));
    const other = members.find((m) => m.id !== state.user.id);
    let name = row.title || 'Chat';
    let avatarUrl = row.avatar_url || null;
    let meta = '';

    if (row.type === 'direct') {
      name = other ? other.name : name;
      avatarUrl = (other && other.avatar) || avatarUrl;
    } else if (row.type === 'saved') {
      name = 'Saved Messages';
      meta = 'your cloud storage';
    } else {
      meta = `${members.length} member${members.length === 1 ? '' : 's'}`;
    }

    return {
      id: row.id,
      name,
      type: row.type,
      meta,
      colors: PALETTE[hashIndex(row.id, PALETTE.length)],
      avatarUrl,
      pinned: row.type === 'saved',
      unread: 0,
      messages: [],
      members,
      createdBy: row.created_by || null
    };
  }

  function mapMessage(row, chat) {
    const mine = row.sender_id === state.user.id;
    const reads = Array.isArray(row.reads) ? row.reads : [];
    const member = chat.members.find((m) => m.id === row.sender_id);
    const senderName = (member && member.name) || (row.sender && row.sender.display_name) || 'User';
    const showSender = !mine && (chat.type === 'group' || chat.type === 'channel');

    return {
      id: row.id,
      out: mine,
      text: row.body || '',
      ts: Date.parse(row.created_at),
      status: reads.some((r) => r.user_id !== state.user.id) ? 'read' : 'sent',
      sender: showSender ? senderName : null,
      color: SENDER_COLORS[hashIndex(row.sender_id, SENDER_COLORS.length)],
      mediaUrl: row.media_url || null,
      mediaType: row.media_type || null,
      readByMe: mine || reads.some((r) => r.user_id === state.user.id)
    };
  }

  const countUnread = (chat) => chat.messages.filter((m) => !m.out && !m.readByMe).length;

  async function loadRemoteChats() {
    const { data, error } = await sb
      .from('chat_members')
      .select('role, chat:chats!chat_id(*, members:chat_members(user_id, profile:profiles!user_id(display_name, avatar_url)))')
      .eq('user_id', state.user.id);
    if (error) throw error;

    const previous = new Map(state.chats.map((chat) => [chat.id, chat]));
    let chats = (data || []).map((row) => row.chat).filter(Boolean).map(buildChat);

    if (!chats.some((chat) => chat.type === 'saved')) {
      await createChat({ title: 'Saved Messages', type: 'saved' });
      return loadRemoteChats();
    }

    chats.forEach((chat) => {
      const old = previous.get(chat.id);
      if (old) chat.messages = old.messages;
    });

    const fresh = chats.filter((chat) => !chat.messages.length);
    if (fresh.length) {
      const { data: rows, error: msgError } = await sb
        .from('messages')
        .select(MSG_SELECT)
        .in('chat_id', fresh.map((chat) => chat.id))
        .order('created_at', { ascending: false })
        .limit(500);
      if (msgError) throw msgError;
      const byChat = new Map(fresh.map((chat) => [chat.id, chat]));
      (rows || []).slice().reverse().forEach((row) => {
        const chat = byChat.get(row.chat_id);
        if (chat) chat.messages.push(mapMessage(row, chat));
      });
    }

    chats.forEach((chat) => { chat.unread = countUnread(chat); });
    state.chats = chats;
    return chats;
  }

  async function createChat({ title, type }) {
    const { data: chat, error } = await sb
      .from('chats')
      .insert({ title, type, created_by: state.user.id })
      .select()
      .single();
    if (error) throw error;

    const { error: memberError } = await sb
      .from('chat_members')
      .insert({ chat_id: chat.id, user_id: state.user.id, role: 'owner' });
    if (memberError) throw memberError;
    return chat;
  }

  async function findProfile(term) {
    const q = String(term || '').replace(/^@/, '').trim();
    if (!q || /[%*,()]/.test(q)) return null;
    let res = await sb.from('profiles').select('id, display_name, username').ilike('username', q).limit(1);
    if (res.error) throw res.error;
    if (res.data && res.data.length) return res.data[0];
    res = await sb.from('profiles').select('id, display_name, username').ilike('display_name', q).limit(1);
    if (res.error) throw res.error;
    return res.data && res.data.length ? res.data[0] : null;
  }

  async function markRead(chat) {
    const unread = chat.messages.filter((m) => !m.out && !m.readByMe);
    if (!unread.length) return;
    unread.forEach((m) => { m.readByMe = true; });
    chat.unread = 0;
    const rows = unread.map((m) => ({ message_id: m.id, user_id: state.user.id }));
    const { error } = await sb
      .from('message_reads')
      .upsert(rows, { onConflict: 'message_id,user_id', ignoreDuplicates: true });
    if (error) console.warn('Could not save read receipts', error.message);
  }

  async function refreshChat(chat) {
    const { data, error } = await sb
      .from('messages')
      .select(MSG_SELECT)
      .eq('chat_id', chat.id)
      .order('created_at', { ascending: false })
      .limit(200);
    if (error) {
      toast('Could not load messages.');
      return;
    }
    chat.messages = (data || []).slice().reverse().map((row) => mapMessage(row, chat));
    await markRead(chat);
    if (state.activeId === chat.id) renderMessages();
    renderChatList();
  }

  function onRemoteMessage(row) {
    const chat = state.chats.find((item) => item.id === row.chat_id);
    if (!chat || chat.messages.some((m) => m.id === row.id)) return;

    const message = mapMessage({ ...row, reads: [] }, chat);
    chat.messages.push(message);

    if (state.activeId === chat.id && !document.hidden) {
      if (!message.out) markRead(chat);
      renderMessages();
    } else if (!message.out) {
      chat.unread = (chat.unread || 0) + 1;
    }
    renderChatList();
  }

  function subscribeRemote() {
    state.channels.forEach((channel) => sb.removeChannel(channel));
    state.channels = [
      sb.channel('messages-feed')
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, (payload) => onRemoteMessage(payload.new))
        .subscribe(),
      sb.channel('membership-feed')
        .on('postgres_changes',
          { event: 'INSERT', schema: 'public', table: 'chat_members', filter: `user_id=eq.${state.user.id}` },
          () => reloadChats())
        .subscribe()
    ];
  }

  async function reloadChats(selectId) {
    try {
      await loadRemoteChats();
      renderChatList();
      if (selectId) selectChat(selectId);
    } catch (error) {
      toast(`Could not refresh chats: ${error.message}`);
    }
  }

  async function startSession(session) {
    if (state.user && state.user.id === session.user.id) return;
    state.user = session.user;
    authGate.hidden = true;

    let displayName = (session.user.email || 'You').split('@')[0];
    try {
      const { data } = await sb.from('profiles').select('display_name').eq('id', session.user.id).maybeSingle();
      if (data && data.display_name) displayName = data.display_name;
    } catch (error) { /* keep fallback */ }
    meNameEl.textContent = displayName;
    meAvatarEl.textContent = initials(displayName);

    try {
      await loadRemoteChats();
    } catch (error) {
      toast(`Could not load chats: ${error.message}`);
    }

    renderChatList();
    subscribeRemote();

    if (!isMobileView()) {
      const initial = state.chats.find((chat) => chat.type === 'saved') || state.chats[0];
      if (initial) selectChat(initial.id, { silent: true });
    }
  }

  async function initRemote() {
    authGate.hidden = false;

    sb.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') {
        window.location.reload();
      } else if (session && session.user && (event === 'SIGNED_IN' || event === 'INITIAL_SESSION')) {
        startSession(session);
      }
    });

    const { data } = await sb.auth.getSession();
    if (data && data.session) startSession(data.session);
  }

  async function sendRemote(chat, { text, mediaUrl, mediaType }) {
    const { data, error } = await sb
      .from('messages')
      .insert({
        chat_id: chat.id,
        sender_id: state.user.id,
        body: text || null,
        media_url: mediaUrl || null,
        media_type: mediaType || null
      })
      .select(MSG_SELECT)
      .single();
    if (error) throw error;

    if (!chat.messages.some((m) => m.id === data.id)) {
      chat.messages.push(mapMessage(data, chat));
    }
    if (state.activeId === chat.id) renderMessages();
    renderChatList();
  }

  async function uploadFile(file) {
    if (file.size > MAX_UPLOAD_BYTES) throw new Error('File is larger than 50 MB.');
    const bucket = (window.TELEGRAM_CONFIG && window.TELEGRAM_CONFIG.MEDIA_BUCKET) || 'media';
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-80) || 'file';
    const path = `${state.user.id}/${uid()}-${safeName}`;
    const { error } = await sb.storage.from(bucket).upload(path, file, { upsert: false, contentType: file.type || undefined });
    if (error) throw error;
    return sb.storage.from(bucket).getPublicUrl(path).data.publicUrl;
  }

  async function handleAttach(file) {
    const chat = getActiveChat();
    if (!chat || !file) return;
    try {
      toast('Uploading…');
      const mediaUrl = await uploadFile(file);
      await sendRemote(chat, { text: '', mediaUrl, mediaType: file.type || 'application/octet-stream' });
    } catch (error) {
      toast(`Upload failed: ${error.message}`);
    }
  }

  async function newGroup() {
    const title = (window.prompt('Group name') || '').trim();
    if (!title) return;
    try {
      const chat = await createChat({ title: title.slice(0, 80), type: 'group' });
      await reloadChats(chat.id);
    } catch (error) {
      toast(`Could not create group: ${error.message}`);
    }
  }

  /* People picker: searchable directory of registered users. */
  let pickerTimer = null;

  async function renderPicker() {
    const term = pickerSearch.value.trim();
    let query = sb.from('profiles')
      .select('id, display_name, username, avatar_url')
      .neq('id', state.user.id)
      .order('display_name', { ascending: true })
      .limit(30);
    if (term && !/[%*,()]/.test(term)) query = query.ilike('display_name', `%${term}%`);
    const { data, error } = await query;
    if (error) {
      pickerList.innerHTML = `<div class="picker__empty">${escapeHTML(error.message)}</div>`;
      return;
    }
    if (!data || !data.length) {
      pickerList.innerHTML = '<div class="picker__empty">No people found yet. Ask your friends to create an account.</div>';
      return;
    }
    pickerList.innerHTML = data.map((p) => {
      const colors = PALETTE[hashIndex(p.id, PALETTE.length)];
      return `<button type="button" class="chat-item" data-pick="${escapeHTML(p.id)}">
        <div class="avatar" style="--a1:${colors[0]};--a2:${colors[1]}"><span class="avatar__initials">${escapeHTML(initials(p.display_name))}</span>${avatarImg({ avatarUrl: p.avatar_url })}</div>
        <div class="chat-item__body"><div class="chat-item__top"><span class="chat-item__name">${escapeHTML(p.display_name)}</span></div></div>
      </button>`;
    }).join('');
    pickerList._profiles = new Map(data.map((p) => [p.id, p]));
  }

  function openPicker(title, handler) {
    state.pickerHandler = handler;
    pickerTitle.textContent = title;
    pickerSearch.value = '';
    pickerList.innerHTML = '';
    pickerEl.hidden = false;
    renderPicker();
    pickerSearch.focus();
  }

  function closePicker() {
    pickerEl.hidden = true;
    state.pickerHandler = null;
  }

  function newDirectChat() {
    openPicker('New chat', startDirectWith);
  }

  async function startDirectWith(profile) {
    try {
      if (profile.id === state.user.id) { toast('That is you. Use Saved Messages.'); return; }

      const existing = state.chats.find((chat) => chat.type === 'direct' && chat.members.some((m) => m.id === profile.id));
      if (existing) { selectChat(existing.id); return; }

      const chat = await createChat({ title: profile.display_name, type: 'direct' });
      const { error } = await sb
        .from('chat_members')
        .insert({ chat_id: chat.id, user_id: profile.id, role: 'member' });
      if (error) throw error;
      await reloadChats(chat.id);
    } catch (error) {
      toast(`Could not start chat: ${error.message}`);
    }
  }

  async function addMember() {
    const chat = getActiveChat();
    if (!chat) return;
    if (chat.type !== 'group' && chat.type !== 'channel') {
      toast('Members can only be added to groups.');
      return;
    }
    openPicker('Add member', async (profile) => {
      try {
        if (chat.members.some((m) => m.id === profile.id)) { toast('Already a member.'); return; }
        const { error } = await sb
          .from('chat_members')
          .insert({ chat_id: chat.id, user_id: profile.id, role: 'member' });
        if (error) throw error;
        toast(`${profile.display_name} added.`);
        await reloadChats();
        const updated = getActiveChat();
        if (updated) fillChatHeader(updated);
      } catch (error) {
        toast(`Could not add member: ${error.message}`);
      }
    });
  }

  async function signOut() {
    await sb.auth.signOut();
    window.location.reload();
  }

  function setAuthMode(mode) {
    state.authMode = mode;
    const signup = mode === 'signup';
    authName.hidden = !signup;
    authTitle.textContent = signup ? 'Create your account' : 'Sign in to Telegram';
    authHint.textContent = signup ? 'Pick a name, then use your email and a password (6+ characters).' : 'Enter your email and password to continue.';
    authSubmit.textContent = signup ? 'Create account' : 'Sign in';
    authToggle.textContent = signup ? 'Already have an account? Sign in' : 'New here? Create an account';
    authPassword.autocomplete = signup ? 'new-password' : 'current-password';
    authStatus.textContent = '';
  }

  async function handleAuth(event) {
    event.preventDefault();
    const email = authEmail.value.trim();
    const password = authPassword.value;
    const signup = state.authMode === 'signup';
    if (!/^\S+@\S+\.\S+$/.test(email)) { authStatus.textContent = 'Enter a valid email address.'; return; }
    if (password.length < 6) { authStatus.textContent = 'Password must be at least 6 characters.'; return; }
    const displayName = authName.value.trim();
    if (signup && !displayName) { authStatus.textContent = 'Please enter your name.'; return; }

    authSubmit.disabled = true;
    authStatus.textContent = signup ? 'Creating your account…' : 'Signing in…';
    const result = signup
      ? await sb.auth.signUp({ email, password, options: { data: { display_name: displayName } } })
      : await sb.auth.signInWithPassword({ email, password });
    authSubmit.disabled = false;

    if (result.error) {
      authStatus.textContent = result.error.message;
    } else if (signup && !result.data.session) {
      authStatus.textContent = 'Account created. If this email is already registered, sign in instead.';
    } else {
      authStatus.textContent = '';
      authPassword.value = '';
    }
  }

  async function sendMagicLink() {
    const email = authEmail.value.trim();
    if (!/^\S+@\S+\.\S+$/.test(email)) {
      authStatus.textContent = 'Enter your email address first.';
      return;
    }
    authSubmit.disabled = true;
    authStatus.textContent = 'Sending…';
    const { error } = await sb.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: `${window.location.origin}/` }
    });
    authSubmit.disabled = false;
    authStatus.textContent = error
      ? `Could not send the link: ${error.message}`
      : 'Check your email and open the sign-in link.';
  }

  /* ------------------------------------------------------------------ */
  /* Actions                                                            */
  /* ------------------------------------------------------------------ */

  function selectChat(id, options = {}) {
    const chat = state.chats.find((item) => item.id === id);
    if (!chat) return;

    state.activeId = id;
    if (!REMOTE) chat.unread = 0;
    save();

    renderChatList();
    fillChatHeader(chat);
    renderMessages();

    emptyEl.hidden = true;
    chatViewEl.hidden = false;

    if (isMobileView()) appEl.classList.add('chat-open');
    updateTitle();

    if (REMOTE) refreshChat(chat);

    if (!options.silent && !isMobileView()) inputEl.focus();
  }

  function markOutgoingRead(chat) {
    let changed = false;
    chat.messages.forEach((message) => {
      if (message.out && message.status !== 'read') {
        message.status = 'read';
        changed = true;
      }
    });
    if (changed) {
      save();
      if (state.activeId === chat.id) renderMessages();
    }
  }

  function scheduleReply(chat) {
    if (chat.type === 'channel') {
      window.setTimeout(() => markOutgoingRead(chat), 600);
      return;
    }

    if (!chat.replies || !chat.replies.length) {
      window.setTimeout(() => markOutgoingRead(chat), 600);
      return;
    }

    if (state.pendingReplies.has(chat.id)) return;
    state.pendingReplies.add(chat.id);

    window.setTimeout(() => {
      if (!state.chats.includes(chat)) {
        state.pendingReplies.delete(chat.id);
        return;
      }

      state.typing.add(chat.id);
      if (state.activeId === chat.id) renderMessages();

      const typingDelay = 900 + Math.random() * 1300;

      window.setTimeout(() => {
        state.typing.delete(chat.id);
        state.pendingReplies.delete(chat.id);
        if (!state.chats.includes(chat)) return;

        markOutgoingRead(chat);

        const reply = chat.replies[Math.floor(Math.random() * chat.replies.length)];
        chat.messages.push({
          id: uid(),
          out: false,
          text: reply.text,
          sender: reply.sender || null,
          color: reply.color || null,
          ts: Date.now(),
          status: 'read'
        });

        if (state.activeId === chat.id) {
          save();
          renderMessages();
          renderChatList();
        } else {
          chat.unread = (chat.unread || 0) + 1;
          save();
          renderChatList();
          updateTitle();
        }
      }, typingDelay);
    }, 700);
  }

  async function sendMessage() {
    const chat = getActiveChat();
    if (!chat) return;

    const text = inputEl.value.trim();
    if (!text) return;

    inputEl.value = '';
    resizeInput();
    updateSendState();

    if (REMOTE) {
      try {
        await sendRemote(chat, { text });
      } catch (error) {
        inputEl.value = text;
        resizeInput();
        updateSendState();
        toast(`Message not sent: ${error.message}`);
      }
      inputEl.focus();
      return;
    }

    chat.messages.push({
      id: uid(),
      out: true,
      text,
      ts: Date.now(),
      status: 'sent'
    });

    save();
    renderMessages();
    renderChatList();
    scheduleReply(chat);
    inputEl.focus();
  }

  function resizeInput() {
    inputEl.style.height = 'auto';
    inputEl.style.height = `${Math.min(Math.max(inputEl.scrollHeight, 40), 120)}px`;
  }

  function updateSendState() {
    sendBtn.classList.toggle('is-idle', inputEl.value.trim() === '');
  }

  function insertAtCursor(text) {
    const start = inputEl.selectionStart ?? inputEl.value.length;
    const end = inputEl.selectionEnd ?? inputEl.value.length;
    inputEl.value = inputEl.value.slice(0, start) + text + inputEl.value.slice(end);
    const caret = start + text.length;
    inputEl.selectionStart = caret;
    inputEl.selectionEnd = caret;
    inputEl.focus();
    resizeInput();
    updateSendState();
  }

  function toast(message) {
    toastEl.textContent = message;
    toastEl.classList.add('is-visible');
    window.clearTimeout(toast._timer);
    toast._timer = window.setTimeout(() => toastEl.classList.remove('is-visible'), 2400);
  }

  function applyTheme(theme) {
    state.theme = theme;
    document.documentElement.dataset.theme = theme;
    updateThemeMeta();
    save();
  }

  function setMenu(open) {
    menuEl.hidden = !open;
    menuBtn.setAttribute('aria-expanded', String(open));
  }

  /* ------------------------------------------------------------------ */
  /* Events                                                             */
  /* ------------------------------------------------------------------ */

  function bindEvents() {
    chatListEl.addEventListener('click', (event) => {
      const item = event.target.closest('.chat-item');
      if (item) selectChat(item.dataset.id);
    });

    backBtn.addEventListener('click', () => appEl.classList.remove('chat-open'));

    themeToggle.addEventListener('click', () => {
      applyTheme(state.theme === 'dark' ? 'light' : 'dark');
    });

    searchInput.addEventListener('input', () => {
      state.query = searchInput.value.trim();
      searchClear.hidden = searchInput.value.length === 0;
      renderChatList();
    });

    searchClear.addEventListener('click', () => {
      searchInput.value = '';
      state.query = '';
      searchClear.hidden = true;
      renderChatList();
      searchInput.focus();
    });

    folderButtons.forEach((button) => {
      button.addEventListener('click', () => {
        state.filter = button.dataset.filter;
        folderButtons.forEach((other) => other.classList.toggle('is-active', other === button));
        save();
        renderChatList();
      });
    });

    sendBtn.addEventListener('click', sendMessage);

    inputEl.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
        event.preventDefault();
        sendMessage();
      }
    });

    inputEl.addEventListener('input', () => {
      resizeInput();
      updateSendState();
    });

    const EMOJIS = ['🙂', '😄', '😍', '🔥', '👍', '🎉', '❤️', '🚀', '✨', '😎'];
    emojiBtn.addEventListener('click', () => {
      insertAtCursor(EMOJIS[Math.floor(Math.random() * EMOJIS.length)]);
    });

    $$('[data-stub]').forEach((button) => {
      button.addEventListener('click', () => toast(button.dataset.stub));
    });

    menuBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      if (!REMOTE) { toast('Menu is available when Supabase is connected.'); return; }
      setMenu(menuEl.hidden);
    });

    menuEl.addEventListener('click', (event) => {
      const item = event.target.closest('[data-action]');
      if (!item) return;
      setMenu(false);
      if (item.dataset.action === 'new-group') newGroup();
      if (item.dataset.action === 'new-chat') newDirectChat();
      if (item.dataset.action === 'sign-out') signOut();
    });

    document.addEventListener('click', (event) => {
      if (!menuEl.hidden && !menuEl.contains(event.target)) setMenu(false);
    });

    optionsBtn.addEventListener('click', () => {
      if (REMOTE) addMember();
      else toast('Chat options are coming soon.');
    });

    attachBtn.addEventListener('click', () => {
      if (!REMOTE) { toast('File uploads need Supabase Storage to be connected.'); return; }
      fileInput.click();
    });

    fileInput.addEventListener('change', () => {
      const file = fileInput.files && fileInput.files[0];
      fileInput.value = '';
      if (file) handleAttach(file);
    });

    authForm.addEventListener('submit', handleAuth);
    authToggle.addEventListener('click', () => setAuthMode(state.authMode === 'signup' ? 'signin' : 'signup'));
    authMagic.addEventListener('click', sendMagicLink);

    pickerClose.addEventListener('click', closePicker);
    pickerEl.addEventListener('click', (event) => { if (event.target === pickerEl) closePicker(); });
    pickerSearch.addEventListener('input', () => {
      window.clearTimeout(pickerTimer);
      pickerTimer = window.setTimeout(renderPicker, 250);
    });
    pickerList.addEventListener('click', (event) => {
      const item = event.target.closest('[data-pick]');
      const profile = item && pickerList._profiles && pickerList._profiles.get(item.dataset.pick);
      const handler = state.pickerHandler;
      if (!profile || !handler) return;
      closePicker();
      handler(profile);
    });

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        setMenu(false);
        closePicker();
        if (isMobileView()) appEl.classList.remove('chat-open');
      }
    });

    document.addEventListener('visibilitychange', () => {
      const chat = getActiveChat();
      if (REMOTE && !document.hidden && chat && state.user) {
        markRead(chat).then(renderChatList);
      }
    });
  }

  /* ------------------------------------------------------------------ */
  /* Init                                                               */
  /* ------------------------------------------------------------------ */

  function init() {
    const stored = load();

    if (stored) {
      state.theme = stored.theme === 'light' ? 'light' : 'dark';
      state.filter = ['all', 'unread', 'groups'].includes(stored.filter) ? stored.filter : 'all';
      if (!REMOTE) {
        state.chats = stored.chats;
        state.activeId = stored.activeId || null;
      }
    } else if (!REMOTE) {
      state.chats = JSON.parse(JSON.stringify(SEED_CHATS));
    }

    document.documentElement.dataset.theme = state.theme;
    updateThemeMeta();

    folderButtons.forEach((button) => {
      button.classList.toggle('is-active', button.dataset.filter === state.filter);
    });

    renderChatList();
    updateSendState();
    bindEvents();
    resizeInput();

    if (REMOTE) {
      initRemote();
      return;
    }

    if (!isMobileView()) {
      const initial = state.chats.find((chat) => chat.id === state.activeId)
        || state.chats.find((chat) => chat.id === 'alice')
        || state.chats[0];
      if (initial) selectChat(initial.id, { silent: true });
    } else {
      appEl.classList.remove('chat-open');
    }
  }

  init();
})();
