/* =============================================
   PINGUORO — script.js
   All timer, penguin, audio, and UI logic
   ============================================= */

'use strict';

/* =============================================
   SECTION 1: STATE
   ============================================= */

const state = {
  mode:              'focus',   // 'focus' | 'break'
  timeRemaining:     25 * 60,   // seconds
  totalTime:         25 * 60,   // seconds for current mode
  running:           false,
  penguinStage:      0,         // 0–4 during focus
  sessionsCompleted: 0,         // this round (resets at 4)
  totalSessions:     0,         // ever
  fishCount:         0,         // ever
  theme:             'dark',
  ambientPlaying:    false,
  focusDuration:     25,        // minutes
  breakDuration:     5,         // minutes
  intervalId:        null,
  sfxEnabled:        true,
  backgroundScene:   'none',    // 'none' | scene id
  equippedItem:      null,      // wardrobe item id or null
  todoVisible:       true,
};

/* =============================================
   SECTION 2: DOM REFERENCES
   ============================================= */

const $ = id => document.getElementById(id);

const DOM = {
  penguinImg:        $('penguin-img'),
  timerDisplay:      $('timer-display'),
  modeLabel:         $('mode-label'),
  btnStart:          $('btn-start'),
  btnReset:          $('btn-reset'),
  progressBlocks:    [0, 1, 2, 3, 4].map(i => $(`pb-${i}`)),
  sessionBlocks:     [0, 1, 2, 3].map(i => $(`sb-${i}`)),
  fishCountDisplay:  $('fish-count-display'),
  modalFeed:         $('modal-feed'),
  modalPenguin:      $('modal-penguin'),
  fishIcon:          $('fish-icon'),
  btnStartBreak:     $('btn-start-break'),
  btnSkipBreak:      $('btn-skip-break'),
  feedInstruction:   $('feed-instruction'),
  panelSettings:     $('panel-settings'),
  inputFocusMins:    $('input-focus-mins'),
  inputBreakMins:    $('input-break-mins'),
  btnSettingsSave:   $('btn-settings-save'),
  btnSettingsClose:  $('btn-settings-close'),
  btnSettingsOpen:   $('btn-settings-open'),
  btnSoundToggle:    $('btn-sound-toggle'),
  volSfx:            $('vol-sfx'),
  volAmbient:        $('vol-ambient'),
  ytUrlInput:        $('yt-url-input'),
  btnYtLoad:         $('btn-yt-load'),
  btnYtPlay:         $('btn-yt-play'),
  btnYtPause:        $('btn-yt-pause'),
  ytStatus:          $('yt-status'),
  themeButtons:      document.querySelectorAll('.btn-theme'),
  // Scene
  sceneButtons:      document.querySelectorAll('.btn-scene'),
  // Wardrobe
  penguinAccessory:  $('penguin-accessory'),
  modalPenguinAccessory: $('modal-penguin-accessory'),
  btnWardrobeOpen:   $('btn-wardrobe-open'),
  panelWardrobe:     $('panel-wardrobe'),
  wardrobeGrid:      $('wardrobe-grid'),
  btnWardrobeClose:  $('btn-wardrobe-close'),
  // To-Do
  todoSection:       $('todo-section'),
  todoBody:          $('todo-body'),
  todoInput:         $('todo-input'),
  todoList:          $('todo-list'),
  btnTodoAdd:        $('btn-todo-add'),
  btnTodoToggle:     $('btn-todo-toggle'),
};

/* =============================================
   SECTION 3: AUDIO ENGINE
   ============================================= */

let audioCtx = null;
let ytPlayer = null;
let ytReady  = false;

function getAudioCtx() {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  }
  return audioCtx;
}

// 8-bit alarm: 3 ascending square-wave beeps
function playAlarm() {
  if (!state.sfxEnabled) return;
  const ctx = getAudioCtx();
  const vol = parseFloat(DOM.volSfx.value);
  const freqs = [440, 554, 659];

  freqs.forEach((freq, i) => {
    const osc  = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.type = 'square';
    osc.frequency.value = freq;
    const t = ctx.currentTime + i * 0.28;
    gain.gain.setValueAtTime(vol * 0.35, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    osc.start(t);
    osc.stop(t + 0.24);
  });
}

// Short UI click sound
function playClick() {
  if (!state.sfxEnabled) return;
  const ctx = getAudioCtx();
  const vol = parseFloat(DOM.volSfx.value);
  const osc  = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.type = 'square';
  osc.frequency.value = 200;
  gain.gain.setValueAtTime(vol * 0.18, ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.06);
  osc.start(ctx.currentTime);
  osc.stop(ctx.currentTime + 0.07);
}

// Happy "yum" sound — descending two-tone
function playYum() {
  if (!state.sfxEnabled) return;
  const ctx = getAudioCtx();
  const vol = parseFloat(DOM.volSfx.value);
  [660, 440].forEach((freq, i) => {
    const osc  = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.type = 'square';
    osc.frequency.value = freq;
    const t = ctx.currentTime + i * 0.12;
    gain.gain.setValueAtTime(vol * 0.28, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
    osc.start(t);
    osc.stop(t + 0.12);
  });
}

// Extract YouTube video ID from various URL formats
function extractYouTubeId(url) {
  const patterns = [
    /(?:youtube\.com\/watch\?.*v=)([a-zA-Z0-9_-]{11})/,
    /(?:youtu\.be\/)([a-zA-Z0-9_-]{11})/,
    /(?:youtube\.com\/embed\/)([a-zA-Z0-9_-]{11})/,
    /(?:youtube\.com\/live\/)([a-zA-Z0-9_-]{11})/,
    /(?:youtube\.com\/shorts\/)([a-zA-Z0-9_-]{11})/,
    /(?:music\.youtube\.com\/watch\?.*v=)([a-zA-Z0-9_-]{11})/,
  ];
  for (const p of patterns) {
    const m = url.match(p);
    if (m) return m[1];
  }
  // Last resort — check if it's just an 11-char video ID on its own
  const bare = url.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(bare)) return bare;
  return null;
}

// Called automatically by the YouTube IFrame API when ready
let pendingVideoId = null;

function ytShowStatus(msg, type) {
  DOM.ytStatus.textContent = msg;
  DOM.ytStatus.className = type || '';
  DOM.ytStatus.classList.remove('hidden');
}

function ytHideStatus() {
  DOM.ytStatus.classList.add('hidden');
  DOM.ytStatus.className = 'hidden';
}

window.onYouTubeIframeAPIReady = function () {
  ytPlayer = new YT.Player('yt-player', {
    height: '1',
    width: '1',
    playerVars: {
      autoplay: 0,
      controls: 0,
    },
    events: {
      onReady: function () {
        ytReady = true;
        ytPlayer.setVolume(parseInt(DOM.volAmbient.value, 10));
        // If user clicked LOAD before API was ready, load now
        if (pendingVideoId) {
          ytShowStatus('LOADING', 'loading');
          ytPlayer.loadVideoById(pendingVideoId);
          pendingVideoId = null;
        }
      },
      onStateChange: function (e) {
        if (e.data === YT.PlayerState.PLAYING) {
          ytShowStatus('PLAYING', '');
          setTimeout(ytHideStatus, 2000);
        } else if (e.data === YT.PlayerState.BUFFERING) {
          ytShowStatus('LOADING', 'loading');
        } else if (e.data === YT.PlayerState.ENDED) {
          // Loop the video
          ytPlayer.seekTo(0);
          ytPlayer.playVideo();
        } else if (e.data === YT.PlayerState.PAUSED) {
          ytShowStatus('PAUSED', '');
        }
      },
      onError: function (e) {
        const errors = {
          2: 'BAD LINK',
          5: 'VIDEO ERROR',
          100: 'NOT FOUND',
          101: 'BLOCKED',
          150: 'BLOCKED',
        };
        ytShowStatus(errors[e.data] || 'ERROR', 'error');
      },
    },
  });
};

function loadYouTubeVideo() {
  const url = DOM.ytUrlInput.value.trim();
  const id  = extractYouTubeId(url);
  if (!id) {
    ytShowStatus('BAD LINK', 'error');
    setTimeout(ytHideStatus, 2000);
    return;
  }
  if (ytReady) {
    ytShowStatus('LOADING', 'loading');
    ytPlayer.loadVideoById(id);
    ytPlayer.setVolume(parseInt(DOM.volAmbient.value, 10));
  } else {
    pendingVideoId = id;
    ytShowStatus('WAITING', 'loading');
  }
}

function ytPlay() {
  if (!ytReady) {
    ytShowStatus('WAITING', 'loading');
    return;
  }
  // If no video loaded yet, load from the input field first
  if (!ytPlayer.getVideoData || !ytPlayer.getVideoData().video_id) {
    loadYouTubeVideo();
    return;
  }
  ytPlayer.playVideo();
}

function ytPause() {
  if (ytReady) {
    ytPlayer.pauseVideo();
  }
}

/* =============================================
   SECTION 3B: BACKGROUND SCENES
   ============================================= */

function applyScene(sceneId) {
  state.backgroundScene = sceneId;
  if (sceneId === 'none') {
    document.body.classList.remove('has-scene');
    document.body.style.removeProperty('--scene-url');
  } else {
    document.body.style.setProperty('--scene-url', `url('scenes/${sceneId}.png')`);
    document.body.classList.add('has-scene');
  }
  DOM.sceneButtons.forEach(btn => {
    btn.classList.toggle('active', btn.dataset.scene === sceneId);
  });
  saveToLocalStorage();
}

/* =============================================
   SECTION 3C: WARDROBE / HATS
   ============================================= */

const WARDROBE_ITEMS = [
  { id: 'hat',          name: 'HAT',      cost: 1,  top: '-8%',  left: '10%', width: '80%', height: '40%' },
  { id: 'sunglasses',   name: 'SHADES',   cost: 3,  top: '31%', left: '4%', width: '85%', height: '25%' },
  { id: 'shield',       name: 'SHIELD',   cost: 5, top: '40%', left: '50%',  width: '40%', height: '50%' },
  { id: 'builders-cap', name: 'BUILDER',  cost: 8, top: '0%',  left: '10%', width: '80%', height: '40%' },
];

function isItemUnlocked(item) {
  return state.fishCount >= item.cost;
}

function equipItem(itemId) {
  if (state.equippedItem === itemId) {
    state.equippedItem = null; // unequip
  } else {
    state.equippedItem = itemId;
  }
  renderAccessory();
  renderWardrobeGrid();
  saveToLocalStorage();
}

function renderAccessory() {
  if (state.equippedItem) {
    const item = WARDROBE_ITEMS.find(i => i.id === state.equippedItem);
    DOM.penguinAccessory.src = `hats/${state.equippedItem}.png`;
    DOM.penguinAccessory.classList.remove('hidden');
    DOM.modalPenguinAccessory.src = `hats/${state.equippedItem}.png`;
    DOM.modalPenguinAccessory.classList.remove('hidden');
    if (item) {
      // Main penguin frame
      DOM.penguinAccessory.style.top = item.top;
      DOM.penguinAccessory.style.left = item.left;
      DOM.penguinAccessory.style.width = item.width;
      DOM.penguinAccessory.style.height = item.height;
      // Feed modal (same proportions)
      DOM.modalPenguinAccessory.style.top = item.top;
      DOM.modalPenguinAccessory.style.left = item.left;
      DOM.modalPenguinAccessory.style.width = item.width;
      DOM.modalPenguinAccessory.style.height = item.height;
    }
  } else {
    DOM.penguinAccessory.classList.add('hidden');
    DOM.penguinAccessory.removeAttribute('src');
    DOM.modalPenguinAccessory.classList.add('hidden');
    DOM.modalPenguinAccessory.removeAttribute('src');
  }
}

function renderWardrobeGrid() {
  DOM.wardrobeGrid.innerHTML = '';
  WARDROBE_ITEMS.forEach(item => {
    const unlocked = isItemUnlocked(item);
    const equipped = state.equippedItem === item.id;
    const div = document.createElement('div');
    div.className = 'wardrobe-item' + (unlocked ? '' : ' locked') + (equipped ? ' equipped' : '');

    const img = document.createElement('img');
    img.className = 'wardrobe-item-img';
    img.src = `hats/${item.id}.png`;
    img.alt = item.name;

    const name = document.createElement('span');
    name.className = 'wardrobe-item-name';
    name.textContent = item.name;

    const cost = document.createElement('span');
    cost.className = 'wardrobe-item-cost';
    cost.textContent = unlocked ? (equipped ? 'WORN' : 'WEAR') : `${item.cost} FISH`;

    div.appendChild(img);
    div.appendChild(name);
    div.appendChild(cost);

    if (unlocked) {
      div.addEventListener('click', () => {
        playClick();
        equipItem(item.id);
      });
    }

    DOM.wardrobeGrid.appendChild(div);
  });
}

function openWardrobe() {
  renderWardrobeGrid();
  DOM.panelWardrobe.classList.remove('hidden');
}

function closeWardrobe() {
  DOM.panelWardrobe.classList.add('hidden');
}

/* =============================================
   SECTION 3D: TO-DO LIST
   ============================================= */

const TASKS_LS_KEY = 'pinguoro_tasks';
let tasks = [];
let taskIdCounter = 0;

function loadTasks() {
  try {
    const raw = localStorage.getItem(TASKS_LS_KEY);
    if (!raw) return;
    const data = JSON.parse(raw);
    tasks = data.tasks || [];
    taskIdCounter = data.nextId || 0;
  } catch (e) { /* start fresh */ }
}

function saveTasks() {
  try {
    localStorage.setItem(TASKS_LS_KEY, JSON.stringify({ tasks, nextId: taskIdCounter }));
  } catch (e) { /* silently ignore */ }
}

function addTask() {
  const text = DOM.todoInput.value.trim();
  if (!text) return;
  tasks.push({ id: taskIdCounter++, text, done: false });
  DOM.todoInput.value = '';
  saveTasks();
  renderTasks();
}

function toggleTask(id) {
  const task = tasks.find(t => t.id === id);
  if (task) task.done = !task.done;
  saveTasks();
  renderTasks();
}

function deleteTask(id) {
  tasks = tasks.filter(t => t.id !== id);
  saveTasks();
  renderTasks();
}

let draggedTaskIndex = null;

function renderTasks() {
  DOM.todoList.innerHTML = '';
  tasks.forEach((task, index) => {
    const li = document.createElement('li');
    li.className = 'todo-item' + (task.done ? ' done' : '');
    li.draggable = true;

    li.addEventListener('dragstart', () => {
      draggedTaskIndex = index;
      li.style.opacity = '0.4';
    });
    li.addEventListener('dragend', () => {
      draggedTaskIndex = null;
      li.style.opacity = '1';
      document.querySelectorAll('.todo-item.drag-over').forEach(el => el.classList.remove('drag-over'));
    });
    li.addEventListener('dragover', e => {
      e.preventDefault();
      li.classList.add('drag-over');
    });
    li.addEventListener('dragleave', () => {
      li.classList.remove('drag-over');
    });
    li.addEventListener('drop', e => {
      e.preventDefault();
      li.classList.remove('drag-over');
      if (draggedTaskIndex !== null && draggedTaskIndex !== index) {
        const moved = tasks.splice(draggedTaskIndex, 1)[0];
        tasks.splice(index, 0, moved);
        saveTasks();
        renderTasks();
      }
    });

    const checkbox = document.createElement('button');
    checkbox.className = 'todo-checkbox';
    checkbox.textContent = task.done ? 'X' : '';
    checkbox.addEventListener('click', () => toggleTask(task.id));

    const span = document.createElement('span');
    span.className = 'todo-text';
    span.textContent = task.text;

    const del = document.createElement('button');
    del.className = 'todo-delete';
    del.textContent = 'X';
    del.addEventListener('click', () => deleteTask(task.id));

    li.appendChild(checkbox);
    li.appendChild(span);
    li.appendChild(del);
    DOM.todoList.appendChild(li);
  });
}

function toggleTodoVisible() {
  state.todoVisible = !state.todoVisible;
  DOM.todoBody.classList.toggle('hidden', !state.todoVisible);
  DOM.btnTodoToggle.textContent = state.todoVisible ? 'HIDE' : 'SHOW';
}

/* =============================================
   SECTION 4: TIMER LOGIC
   ============================================= */

function startTimer() {
  if (state.running) return;
  getAudioCtx(); // Unlock audio context on first interaction
  state.running = true;
  DOM.btnStart.textContent = 'PAUSE';
  state.intervalId = setInterval(tick, 1000);
}

function pauseTimer() {
  if (!state.running) return;
  state.running = false;
  clearInterval(state.intervalId);
  state.intervalId = null;
  DOM.btnStart.textContent = 'RESUME';
}

function resetTimer() {
  clearInterval(state.intervalId);
  state.intervalId = null;
  state.running = false;
  state.penguinStage = 0;
  state.timeRemaining = (state.mode === 'focus' ? state.focusDuration : state.breakDuration) * 60;
  state.totalTime     = state.timeRemaining;
  DOM.btnStart.textContent = 'START';
  renderTimer();
  renderProgressBar();
  renderPenguin();
}

function tick() {
  state.timeRemaining -= 1;

  if (state.timeRemaining <= 0) {
    state.timeRemaining = 0;
    clearInterval(state.intervalId);
    state.intervalId = null;
    state.running = false;
    renderTimer();
    onTimerEnd();
    return;
  }

  updateStage();
  renderTimer();
}

function onTimerEnd() {
  playAlarm();
  if (state.mode === 'focus') {
    incrementSession();
    showFeedModal();
  } else {
    // Break ended — switch to focus, wait for user to press START
    switchToFocus();
  }
}

/* =============================================
   SECTION 5: STAGE LOGIC
   ============================================= */

function updateStage() {
  if (state.mode !== 'focus') return;
  const elapsed  = state.totalTime - state.timeRemaining;
  const newStage = Math.min(Math.floor((elapsed / state.totalTime) * 5), 4);
  if (newStage !== state.penguinStage) {
    state.penguinStage = newStage;
    renderPenguin();
    renderProgressBar();
  }
}

/* =============================================
   SECTION 6: RENDER FUNCTIONS
   ============================================= */

const STAGE_IMAGES = ['sleepy', 'waking', 'awake', 'happy', 'veryhappy'];

function formatTime(seconds) {
  const m = String(Math.floor(seconds / 60)).padStart(2, '0');
  const s = String(seconds % 60).padStart(2, '0');
  return `${m}:${s}`;
}

function renderTimer() {
  DOM.timerDisplay.textContent = formatTime(state.timeRemaining);
}

function renderPenguin() {
  if (state.mode === 'break') {
    DOM.penguinImg.src = 'penguin/resting.png';
  } else {
    DOM.penguinImg.src = `penguin/${STAGE_IMAGES[state.penguinStage]}.png`;
  }
}

function renderProgressBar() {
  DOM.progressBlocks.forEach((block, i) => {
    block.classList.remove('filled', 'active');
    if (state.mode === 'break') return; // Clear bar during break
    if (i < state.penguinStage) {
      block.classList.add('filled');
    } else if (i === state.penguinStage) {
      block.classList.add('active');
    }
  });
}

function renderSessionBlocks() {
  DOM.sessionBlocks.forEach((block, i) => {
    block.classList.toggle('filled', i < state.sessionsCompleted);
  });
}

function renderFishCount() {
  DOM.fishCountDisplay.textContent = state.fishCount;
}

function renderModeLabel() {
  DOM.modeLabel.textContent = state.mode === 'focus' ? 'FOCUS' : 'BREAK';
}

function renderAll() {
  renderTimer();
  renderPenguin();
  renderProgressBar();
  renderSessionBlocks();
  renderFishCount();
  renderModeLabel();
  renderAccessory();
  renderTasks();
}

/* =============================================
   SECTION 7: THEME
   ============================================= */

function applyTheme(themeName) {
  state.theme = themeName;
  document.documentElement.setAttribute('data-theme', themeName);
  DOM.themeButtons.forEach(btn => {
    btn.classList.toggle('active', btn.dataset.theme === themeName);
  });
}

/* =============================================
   SECTION 8: MODE SWITCHING
   ============================================= */

function switchToBreak() {
  state.mode = 'break';
  state.timeRemaining = state.breakDuration * 60;
  state.totalTime     = state.timeRemaining;
  state.penguinStage  = 0;
  DOM.btnStart.textContent = 'PAUSE';
  renderModeLabel();
  renderPenguin();
  renderProgressBar();
  renderTimer();
}

function switchToFocus() {
  state.mode = 'focus';
  state.timeRemaining = state.focusDuration * 60;
  state.totalTime     = state.timeRemaining;
  state.penguinStage  = 0;
  DOM.btnStart.textContent = 'START';
  renderModeLabel();
  renderPenguin();
  renderProgressBar();
  renderTimer();
}

/* =============================================
   SECTION 9: FEED MODAL
   ============================================= */

function showFeedModal() {
  // Reset to "pre-eating" state
  DOM.fishIcon.textContent = '🐟';
  DOM.fishIcon.classList.remove('flying');
  DOM.fishIcon.style.pointerEvents = 'auto';
  DOM.fishIcon.style.opacity = '1';
  DOM.feedInstruction.textContent = 'CLICK THE FISH!';
  // Show sleepy/neutral penguin until fish is clicked
  DOM.modalPenguin.src = `penguin/${STAGE_IMAGES[4]}.png`; // veryhappy — just finished!
  DOM.modalFeed.classList.remove('hidden');
}

function hideFeedModal() {
  DOM.modalFeed.classList.add('hidden');
}

function onFishClick() {
  // Prevent double-click
  DOM.fishIcon.style.pointerEvents = 'none';

  // Animate fish flying to penguin
  DOM.fishIcon.classList.add('flying');
  DOM.feedInstruction.textContent = '';

  // After fly animation completes
  setTimeout(() => {
    DOM.modalPenguin.src = 'penguin/eating.png';
    playYum();
    state.fishCount++;
    renderFishCount();
    saveToLocalStorage();
    DOM.feedInstruction.textContent = 'YUM! 🎉';
  }, 550);
}

function onStartBreak() {
  hideFeedModal();
  switchToBreak();
  startTimer();
}

function onSkipBreak() {
  hideFeedModal();
  switchToFocus();
}

/* =============================================
   SECTION 10: SESSION COUNTER
   ============================================= */

function incrementSession() {
  state.totalSessions++;
  state.sessionsCompleted++;
  if (state.sessionsCompleted >= 4) {
    state.sessionsCompleted = 0; // Reset round
  }
  renderSessionBlocks();
  saveToLocalStorage();
}

/* =============================================
   SECTION 11: SETTINGS PANEL
   ============================================= */

function openSettings() {
  DOM.inputFocusMins.value = state.focusDuration;
  DOM.inputBreakMins.value = state.breakDuration;
  DOM.panelSettings.classList.remove('hidden');
}

function closeSettings() {
  DOM.panelSettings.classList.add('hidden');
}

function saveSettings() {
  const newFocus = parseInt(DOM.inputFocusMins.value, 10);
  const newBreak = parseInt(DOM.inputBreakMins.value, 10);

  if (!newFocus || newFocus < 1 || !newBreak || newBreak < 1) return;

  const changed = (newFocus !== state.focusDuration || newBreak !== state.breakDuration);
  state.focusDuration = newFocus;
  state.breakDuration = newBreak;

  // Only reset if not currently running
  if (!state.running && changed) {
    resetTimer();
  }

  closeSettings();
  saveToLocalStorage();
}

/* =============================================
   SECTION 12: LOCALSTORAGE PERSISTENCE
   ============================================= */

const LS_KEY = 'pinguoro_v1';

function saveToLocalStorage() {
  try {
    const data = {
      fishCount:       state.fishCount,
      totalSessions:   state.totalSessions,
      theme:           state.theme,
      focusDuration:   state.focusDuration,
      breakDuration:   state.breakDuration,
      backgroundScene: state.backgroundScene,
      equippedItem:    state.equippedItem,
      sfxEnabled:      state.sfxEnabled,
    };
    localStorage.setItem(LS_KEY, JSON.stringify(data));
  } catch (e) {
    // Storage not available (private mode, etc.) — silently ignore
  }
}

function loadFromLocalStorage() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) return;
    const data = JSON.parse(raw);
    state.fishCount       = data.fishCount       ?? 0;
    state.totalSessions   = data.totalSessions   ?? 0;
    state.theme           = data.theme           ?? 'dark';
    state.focusDuration   = data.focusDuration   ?? 25;
    state.breakDuration   = data.breakDuration   ?? 5;
    state.backgroundScene = data.backgroundScene ?? 'none';
    state.equippedItem    = data.equippedItem    ?? null;
    state.sfxEnabled      = data.sfxEnabled      ?? true;
    state.timeRemaining   = state.focusDuration * 60;
    state.totalTime       = state.timeRemaining;
  } catch (e) {
    // Corrupted data — start fresh
  }
}

/* =============================================
   SECTION 13: EVENT LISTENERS
   ============================================= */

function attachEventListeners() {

  // Start / Pause / Resume
  DOM.btnStart.addEventListener('click', () => {
    playClick();
    if (state.running) {
      pauseTimer();
    } else {
      startTimer();
    }
  });

  // Reset
  DOM.btnReset.addEventListener('click', () => {
    playClick();
    pauseTimer();
    resetTimer();
  });

  // Theme buttons
  DOM.themeButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      applyTheme(btn.dataset.theme);
      saveToLocalStorage();
    });
  });

  // SFX toggle
  DOM.btnSoundToggle.addEventListener('click', () => {
    state.sfxEnabled = !state.sfxEnabled;
    DOM.btnSoundToggle.textContent = state.sfxEnabled ? 'SFX ON' : 'SFX OFF';
    saveToLocalStorage();
  });

  // Music volume slider (YouTube)
  DOM.volAmbient.addEventListener('input', () => {
    if (ytReady) {
      ytPlayer.setVolume(parseInt(DOM.volAmbient.value, 10));
    }
  });

  // YouTube controls
  DOM.btnYtLoad.addEventListener('click', () => {
    playClick();
    loadYouTubeVideo();
  });
  DOM.btnYtPlay.addEventListener('click', () => {
    playClick();
    ytPlay();
  });
  DOM.btnYtPause.addEventListener('click', () => {
    playClick();
    ytPause();
  });
  // Also load on Enter key in the URL input
  DOM.ytUrlInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') loadYouTubeVideo();
  });

  // Feed modal — fish click
  DOM.fishIcon.addEventListener('click', onFishClick);

  // Feed modal — action buttons
  DOM.btnStartBreak.addEventListener('click', () => {
    playClick();
    onStartBreak();
  });
  DOM.btnSkipBreak.addEventListener('click', () => {
    playClick();
    onSkipBreak();
  });

  // Settings panel
  DOM.btnSettingsOpen.addEventListener('click', () => {
    playClick();
    openSettings();
  });
  DOM.btnSettingsClose.addEventListener('click', () => {
    playClick();
    closeSettings();
  });
  DOM.btnSettingsSave.addEventListener('click', () => {
    playClick();
    saveSettings();
  });

  // Scene buttons
  DOM.sceneButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      playClick();
      applyScene(btn.dataset.scene);
    });
  });

  // Wardrobe
  DOM.btnWardrobeOpen.addEventListener('click', () => {
    playClick();
    openWardrobe();
  });
  DOM.btnWardrobeClose.addEventListener('click', () => {
    playClick();
    closeWardrobe();
  });

  // To-Do
  DOM.btnTodoAdd.addEventListener('click', () => {
    playClick();
    addTask();
  });
  DOM.todoInput.addEventListener('keydown', e => {
    if (e.key === 'Enter') addTask();
  });
  DOM.btnTodoToggle.addEventListener('click', () => {
    playClick();
    toggleTodoVisible();
  });

  // Close modals on backdrop click
  DOM.modalFeed.addEventListener('click', e => {
    if (e.target === DOM.modalFeed) hideFeedModal();
  });
  DOM.panelSettings.addEventListener('click', e => {
    if (e.target === DOM.panelSettings) closeSettings();
  });
  DOM.panelWardrobe.addEventListener('click', e => {
    if (e.target === DOM.panelWardrobe) closeWardrobe();
  });

  // Keyboard: Space = start/pause, R = reset, Escape = close modals
  document.addEventListener('keydown', e => {
    if (e.target.tagName === 'INPUT') return; // Don't intercept while typing
    if (e.code === 'Space') {
      e.preventDefault();
      if (state.running) pauseTimer(); else startTimer();
    }
    if (e.code === 'KeyR') {
      pauseTimer();
      resetTimer();
    }
    if (e.code === 'Escape') {
      hideFeedModal();
      closeSettings();
      closeWardrobe();
    }
  });
}

/* =============================================
   SECTION 14: INIT
   ============================================= */

function init() {
  loadFromLocalStorage();
  loadTasks();
  applyTheme(state.theme);
  applyScene(state.backgroundScene);

  // Sync inputs with loaded state
  DOM.inputFocusMins.value = state.focusDuration;
  DOM.inputBreakMins.value = state.breakDuration;
  DOM.btnSoundToggle.textContent = state.sfxEnabled ? 'SFX ON' : 'SFX OFF';

  renderAll();
  attachEventListeners();
}

init();
