/* Wolibak — браузерная змейка. Один модуль-замыкание, без глобальных переменных. */
(function () {
  "use strict";

  /* Константы: скорости, поле, очки, белые списки настроек и ключи localStorage. */
  var SPEED_MS = { easy: 180, medium: 120, hard: 70 };
  var MIN_TICK_MS = 50;
  var SPEED_STEP_MS = 10;
  var POINTS_PER_FOOD = 10;
  var SPEEDUP_EVERY = 50;
  var START_LENGTH = 3;
  var MAX_QUEUE = 2;
  var SWIPE_MIN_PX = 24;
  var MAX_SCORE = 1000000;
  var MAX_DPR = 3;
  var STORAGE_SETTINGS = "wolibak-settings";
  var STORAGE_SCORES = "wolibak-scores";

  var DIFFICULTIES = ["easy", "medium", "hard"];
  var GRIDS = [15, 20, 25];
  var WALL_MODES = ["walls", "wrap"];
  var THEMES = ["neon", "classic", "light"];
  var SNAKE_COLORS = ["#3dff9a", "#2ee6d6", "#ffc857", "#ff6b9d", "#b388ff"];

  var DIFFICULTY_LABEL = { easy: "Лёгкая", medium: "Средняя", hard: "Сложная" };
  var WALL_LABEL = { walls: "Со стенами", wrap: "Без стен" };

  var DEFAULT_SETTINGS = {
    difficulty: "medium",
    grid: 20,
    walls: "walls",
    sound: true,
    theme: "neon",
    snakeColor: "#3dff9a"
  };

  /* Цвета клетки и еды для каждой темы. Цвет змейки задаётся отдельно. */
  var THEME_PALETTES = {
    neon: {
      board: "#0e1628",
      grid: "rgba(46, 230, 214, 0.09)",
      food: "#ff5d8f",
      eye: "#071018"
    },
    classic: {
      board: "#0f380f",
      grid: "rgba(155, 188, 15, 0.2)",
      food: "#d6ec7a",
      eye: "#0c1a0c"
    },
    light: {
      board: "#e7eef2",
      grid: "rgba(16, 32, 39, 0.08)",
      food: "#e11d48",
      eye: "#102027"
    }
  };

  var CODE_DIRS = {
    ArrowUp: [0, -1],
    KeyW: [0, -1],
    ArrowDown: [0, 1],
    KeyS: [0, 1],
    ArrowLeft: [-1, 0],
    KeyA: [-1, 0],
    ArrowRight: [1, 0],
    KeyD: [1, 0]
  };

  /* Единственный объект состояния игры, настроек и рекордов. */
  var state = {
    screen: "menu",
    settings: null,
    scores: {},
    snake: [],
    direction: { x: 1, y: 0 },
    queue: [],
    food: null,
    score: 0,
    tickMs: SPEED_MS.medium,
    running: false,
    rafId: 0,
    lastTick: 0,
    pixelSize: 0,
    dpr: 1,
    won: false,
    brokeRecord: false
  };

  var ui = {};
  var audio = {
    ctx: null
  };
  var touchStart = null;

  /* --- Хранилище: любые ошибки и битые данные не должны ломать игру. --- */

  function storageGet(key) {
    try {
      return localStorage.getItem(key);
    } catch (err) {
      return null;
    }
  }

  function storageSet(key, value) {
    try {
      localStorage.setItem(key, value);
      return true;
    } catch (err) {
      return false;
    }
  }

  function loadSettings() {
    var defaults = {
      difficulty: DEFAULT_SETTINGS.difficulty,
      grid: DEFAULT_SETTINGS.grid,
      walls: DEFAULT_SETTINGS.walls,
      sound: DEFAULT_SETTINGS.sound,
      theme: DEFAULT_SETTINGS.theme,
      snakeColor: DEFAULT_SETTINGS.snakeColor
    };
    var raw = storageGet(STORAGE_SETTINGS);
    if (raw === null) return defaults;
    try {
      var data = JSON.parse(raw);
      if (!data || typeof data !== "object" || Array.isArray(data)) {
        throw new Error("bad settings");
      }
      var next = {
        difficulty: DIFFICULTIES.indexOf(data.difficulty) !== -1 ? data.difficulty : defaults.difficulty,
        grid: GRIDS.indexOf(data.grid) !== -1 ? data.grid : defaults.grid,
        walls: WALL_MODES.indexOf(data.walls) !== -1 ? data.walls : defaults.walls,
        sound: typeof data.sound === "boolean" ? data.sound : defaults.sound,
        theme: THEMES.indexOf(data.theme) !== -1 ? data.theme : defaults.theme,
        snakeColor: SNAKE_COLORS.indexOf(data.snakeColor) !== -1 ? data.snakeColor : defaults.snakeColor
      };
      storageSet(STORAGE_SETTINGS, JSON.stringify(next));
      return next;
    } catch (err) {
      storageSet(STORAGE_SETTINGS, JSON.stringify(defaults));
      return defaults;
    }
  }

  function scoreKey(difficulty, walls) {
    return difficulty + "|" + walls;
  }

  function loadScores() {
    var clean = {};
    var raw = storageGet(STORAGE_SCORES);
    if (raw === null) return clean;
    try {
      var data = JSON.parse(raw);
      if (!data || typeof data !== "object" || Array.isArray(data)) {
        throw new Error("bad scores");
      }
      var d;
      var w;
      var key;
      var value;
      for (d = 0; d < DIFFICULTIES.length; d += 1) {
        for (w = 0; w < WALL_MODES.length; w += 1) {
          key = scoreKey(DIFFICULTIES[d], WALL_MODES[w]);
          value = data[key];
          if (typeof value === "number" && Number.isInteger(value) && value > 0 && value <= MAX_SCORE) {
            clean[key] = value;
          }
        }
      }
      storageSet(STORAGE_SCORES, JSON.stringify(clean));
      return clean;
    } catch (err) {
      storageSet(STORAGE_SCORES, JSON.stringify(clean));
      return clean;
    }
  }

  function saveSettings() {
    return storageSet(STORAGE_SETTINGS, JSON.stringify(state.settings));
  }

  function saveScores() {
    var clean = {};
    var d;
    var w;
    var key;
    var value;
    for (d = 0; d < DIFFICULTIES.length; d += 1) {
      for (w = 0; w < WALL_MODES.length; w += 1) {
        key = scoreKey(DIFFICULTIES[d], WALL_MODES[w]);
        value = state.scores[key];
        if (typeof value === "number" && Number.isInteger(value) && value > 0 && value <= MAX_SCORE) {
          clean[key] = value;
        }
      }
    }
    state.scores = clean;
    return storageSet(STORAGE_SCORES, JSON.stringify(clean));
  }

  function currentBest() {
    var key = scoreKey(state.settings.difficulty, state.settings.walls);
    var value = state.scores[key];
    return typeof value === "number" ? value : 0;
  }

  /* --- Звук через Web Audio API, без файлов. --- */

  function audioContext() {
    if (!state.settings.sound) return null;
    try {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      if (!audio.ctx) audio.ctx = new Ctx();
      if (audio.ctx.state === "suspended") audio.ctx.resume();
      return audio.ctx;
    } catch (err) {
      return null;
    }
  }

  function tone(freq, duration, type, volume, delay) {
    var ctx = audioContext();
    var start;
    var osc;
    var gain;
    if (!ctx) return;
    try {
      start = ctx.currentTime + (delay || 0);
      osc = ctx.createOscillator();
      gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(volume, start);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + duration);
    } catch (err) {
      /* Звук не должен останавливать партию, если аудиоконтекст недоступен. */
    }
  }

  function playEat() {
    tone(540, 0.07, "square", 0.05, 0);
    tone(760, 0.09, "square", 0.04, 0.05);
  }

  function playDie() {
    tone(196, 0.22, "triangle", 0.06, 0);
    tone(98, 0.32, "sawtooth", 0.05, 0.06);
  }

  function playWin() {
    tone(523, 0.1, "square", 0.05, 0);
    tone(659, 0.1, "square", 0.05, 0.08);
    tone(784, 0.16, "square", 0.05, 0.16);
  }

  /* --- Экраны и настройки интерфейса. --- */

  function setInert(element, inert) {
    if (!element) return;
    if (inert) element.setAttribute("inert", "");
    else element.removeAttribute("inert");
  }

  function showScreen(name) {
    var inGame = name === "game" || name === "pause" || name === "gameover";
    var covered = name === "pause" || name === "gameover";
    state.screen = name;
    ui.menu.hidden = name !== "menu";
    ui.settings.hidden = name !== "settings";
    ui.help.hidden = name !== "help";
    ui.game.hidden = !inGame;
    ui.pause.hidden = name !== "pause";
    ui.over.hidden = name !== "gameover";
    setInert(ui.hud, covered);
    setInert(ui.stage, covered);
    setInert(ui.pad, covered);
  }

  function applyTheme() {
    document.documentElement.setAttribute("data-theme", state.settings.theme);
  }

  function setStatus(text) {
    ui.status.textContent = text;
  }

  function syncSettingsUI() {
    var buttons = ui.settings.querySelectorAll("[data-setting]");
    var i;
    var button;
    var key;
    var expected;
    for (i = 0; i < buttons.length; i += 1) {
      button = buttons[i];
      key = button.getAttribute("data-setting");
      expected = String(state.settings[key]);
      button.setAttribute("aria-checked", button.getAttribute("data-value") === expected ? "true" : "false");
    }
    ui.sound.textContent = state.settings.sound ? "Звук: вкл" : "Звук: выкл";
    ui.sound.setAttribute("aria-pressed", state.settings.sound ? "true" : "false");
    ui.combo.textContent = "Рекорд (" + DIFFICULTY_LABEL[state.settings.difficulty] + ", " +
      WALL_LABEL[state.settings.walls] + "): " + String(currentBest());
  }

  function updateHud() {
    ui.score.textContent = String(state.score);
    ui.best.textContent = String(currentBest());
  }

  function settingAllowed(key, value) {
    if (key === "difficulty") return DIFFICULTIES.indexOf(value) !== -1;
    if (key === "grid") return GRIDS.indexOf(value) !== -1;
    if (key === "walls") return WALL_MODES.indexOf(value) !== -1;
    if (key === "theme") return THEMES.indexOf(value) !== -1;
    if (key === "snakeColor") return SNAKE_COLORS.indexOf(value) !== -1;
    return false;
  }

  function onSettingClick(event) {
    var button = event.target.closest("[data-setting]");
    if (!button || !ui.settings.contains(button)) return;
    var key = button.getAttribute("data-setting");
    var raw = button.getAttribute("data-value");
    var value = key === "grid" ? Number(raw) : raw;
    if (!settingAllowed(key, value)) return;
    state.settings[key] = value;
    var saved = saveSettings();
    applyTheme();
    syncSettingsUI();
    setStatus(saved ? "" : "Не удалось сохранить настройки в этом браузере.");
  }

  function onSoundClick() {
    state.settings.sound = !state.settings.sound;
    var saved = saveSettings();
    syncSettingsUI();
    if (state.settings.sound) audioContext();
    setStatus(saved ? "" : "Не удалось сохранить настройки в этом браузере.");
  }

  function onResetScore() {
    var key = scoreKey(state.settings.difficulty, state.settings.walls);
    delete state.scores[key];
    var saved = saveScores();
    syncSettingsUI();
    updateHud();
    setStatus(saved
      ? "Рекорд для выбранной сложности и режима стен сброшен."
      : "Не удалось обновить рекорд в этом браузере.");
  }

  /* --- Игровой цикл. --- */

  function stopLoop() {
    state.running = false;
    if (state.rafId) {
      cancelAnimationFrame(state.rafId);
      state.rafId = 0;
    }
  }

  function cellKey(x, y) {
    return x + "," + y;
  }

  function spawnFood() {
    var n = state.settings.grid;
    var used = {};
    var free = [];
    var i;
    var x;
    var y;
    for (i = 0; i < state.snake.length; i += 1) {
      used[cellKey(state.snake[i].x, state.snake[i].y)] = true;
    }
    for (y = 0; y < n; y += 1) {
      for (x = 0; x < n; x += 1) {
        if (!used[cellKey(x, y)]) free.push({ x: x, y: y });
      }
    }
    if (free.length === 0) return null;
    return free[Math.floor(Math.random() * free.length)];
  }

  function refreshSpeed() {
    var base = SPEED_MS[state.settings.difficulty];
    var steps = Math.floor(state.score / SPEEDUP_EVERY);
    state.tickMs = Math.max(MIN_TICK_MS, base - steps * SPEED_STEP_MS);
  }

  function initRound() {
    var n = state.settings.grid;
    var mid = Math.floor(n / 2);
    var i;
    state.snake = [];
    for (i = 0; i < START_LENGTH; i += 1) {
      state.snake.push({ x: mid - i, y: mid });
    }
    state.direction = { x: 1, y: 0 };
    state.queue = [];
    state.food = spawnFood();
    state.score = 0;
    state.won = false;
    state.brokeRecord = false;
    refreshSpeed();
    updateHud();
  }

  function enqueueDirection(x, y) {
    if (state.screen !== "game") return;
    var last = state.queue.length ? state.queue[state.queue.length - 1] : state.direction;
    if (last.x === x && last.y === y) return;
    if (last.x + x === 0 && last.y + y === 0) return;
    if (state.queue.length >= MAX_QUEUE) return;
    state.queue.push({ x: x, y: y });
  }

  function applyQueuedTurn() {
    var next = state.queue.shift();
    if (!next) return;
    if (next.x + state.direction.x === 0 && next.y + state.direction.y === 0) return;
    state.direction = next;
  }

  function hitsBody(x, y, includeTail) {
    var last = includeTail ? state.snake.length : state.snake.length - 1;
    var i;
    for (i = 0; i < last; i += 1) {
      if (state.snake[i].x === x && state.snake[i].y === y) return true;
    }
    return false;
  }

  function commitScore() {
    var key = scoreKey(state.settings.difficulty, state.settings.walls);
    var prev = state.scores[key] || 0;
    if (state.score > prev) {
      state.scores[key] = state.score;
      state.brokeRecord = true;
      saveScores();
    }
  }

  function finishGame() {
    if (state.screen === "gameover") return;
    stopLoop();
    if (state.won) playWin();
    else playDie();
    commitScore();
    updateHud();
    ui.overTitle.textContent = state.won ? "Победа" : "Game Over";
    ui.finalScore.textContent = String(state.score);
    ui.finalBest.textContent = String(currentBest());
    ui.newRecord.hidden = !state.brokeRecord;
    showScreen("gameover");
    ui.btnAgain.focus();
  }

  function step() {
    var n = state.settings.grid;
    var head;
    var nx;
    var ny;
    var willEat;
    applyQueuedTurn();
    head = state.snake[0];
    nx = head.x + state.direction.x;
    ny = head.y + state.direction.y;

    if (state.settings.walls === "walls") {
      if (nx < 0 || ny < 0 || nx >= n || ny >= n) {
        finishGame();
        return;
      }
    } else {
      nx = (nx + n) % n;
      ny = (ny + n) % n;
    }

    willEat = !!(state.food && state.food.x === nx && state.food.y === ny);
    if (hitsBody(nx, ny, willEat)) {
      finishGame();
      return;
    }

    state.snake.unshift({ x: nx, y: ny });
    if (willEat) {
      state.score += POINTS_PER_FOOD;
      refreshSpeed();
      commitScore();
      updateHud();
      playEat();
      state.food = spawnFood();
      if (!state.food) {
        state.won = true;
        finishGame();
      }
      return;
    }
    state.snake.pop();
  }

  function loop(now) {
    if (!state.running) return;
    if (document.hidden) {
      pauseGame();
      return;
    }
    state.rafId = requestAnimationFrame(loop);
    if (now - state.lastTick < state.tickMs) return;
    state.lastTick = now;
    step();
    if (state.running || state.screen === "gameover") draw();
  }

  function startLoop() {
    stopLoop();
    state.running = true;
    state.lastTick = performance.now();
    state.rafId = requestAnimationFrame(loop);
  }

  function startGame() {
    /* Жест «Играть» или Enter открывает аудиоконтекст, пока браузер это разрешает. */
    audioContext();
    initRound();
    showScreen("game");
    resizeCanvas();
    draw();
    blurFocus();
    startLoop();
  }

  function pauseGame() {
    if (state.screen !== "game") return;
    stopLoop();
    showScreen("pause");
    ui.btnResume.focus();
  }

  function resumeGame() {
    if (state.screen !== "pause") return;
    showScreen("game");
    blurFocus();
    startLoop();
  }

  function goMenu() {
    stopLoop();
    showScreen("menu");
    ui.btnPlay.focus();
  }

  function blurFocus() {
    var active = document.activeElement;
    if (active && typeof active.blur === "function") active.blur();
  }

  /* --- Отрисовка поля. Размер canvas учитывает devicePixelRatio. --- */

  function resizeCanvas() {
    if (!ui.stage || ui.game.hidden) return;
    var rect = ui.stage.getBoundingClientRect();
    var size = Math.floor(Math.min(rect.width, rect.height));
    var dpr;
    var px;
    if (size < 80) return;
    dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    px = Math.max(1, Math.floor(size * dpr));
    ui.board.style.width = size + "px";
    ui.board.style.height = size + "px";
    if (ui.board.width !== px || ui.board.height !== px) {
      ui.board.width = px;
      ui.board.height = px;
    }
    state.pixelSize = size;
    state.dpr = px / size;
    if (state.snake.length) draw();
  }

  function roundRect(ctx, x, y, w, h, r) {
    var radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }

  function shade(hex, amount) {
    var n = parseInt(hex.slice(1), 16);
    var r = Math.max(0, Math.min(255, ((n >> 16) & 255) + amount));
    var g = Math.max(0, Math.min(255, ((n >> 8) & 255) + amount));
    var b = Math.max(0, Math.min(255, (n & 255) + amount));
    return "rgb(" + r + "," + g + "," + b + ")";
  }

  function draw() {
    var ctx = ui.ctx;
    var size = state.pixelSize;
    var grid;
    var cell;
    var palette;
    var color;
    var inset;
    var i;
    var seg;
    var head;
    var dir;
    var cx;
    var cy;
    var ox;
    var oy;
    var px;
    var py;
    if (!ctx || size < 80 || !state.snake.length) return;

    grid = state.settings.grid;
    cell = size / grid;
    palette = THEME_PALETTES[state.settings.theme] || THEME_PALETTES.neon;
    color = SNAKE_COLORS.indexOf(state.settings.snakeColor) !== -1 ? state.settings.snakeColor : DEFAULT_SETTINGS.snakeColor;
    inset = Math.max(1, cell * 0.08);

    ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
    ctx.fillStyle = palette.board;
    ctx.fillRect(0, 0, size, size);

    ctx.strokeStyle = palette.grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (i = 1; i < grid; i += 1) {
      var line = Math.round(i * cell) + 0.5;
      ctx.moveTo(line, 0);
      ctx.lineTo(line, size);
      ctx.moveTo(0, line);
      ctx.lineTo(size, line);
    }
    ctx.stroke();

    if (state.food) {
      cx = state.food.x * cell + cell / 2;
      cy = state.food.y * cell + cell / 2;
      ctx.fillStyle = palette.food;
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(2, cell * 0.28), 0, Math.PI * 2);
      ctx.fill();
    }

    for (i = state.snake.length - 1; i >= 0; i -= 1) {
      seg = state.snake[i];
      ctx.fillStyle = i === 0 ? shade(color, 24) : color;
      roundRect(ctx, seg.x * cell + inset, seg.y * cell + inset, cell - inset * 2, cell - inset * 2, Math.max(3, cell * 0.28));
      ctx.fill();
    }

    head = state.snake[0];
    dir = state.direction;
    cx = head.x * cell + cell / 2;
    cy = head.y * cell + cell / 2;
    ox = dir.x * cell * 0.14;
    oy = dir.y * cell * 0.14;
    px = -dir.y * cell * 0.12;
    py = dir.x * cell * 0.12;
    ctx.fillStyle = palette.eye;
    ctx.beginPath();
    ctx.arc(cx + ox + px, cy + oy + py, Math.max(1.2, cell * 0.07), 0, Math.PI * 2);
    ctx.arc(cx + ox - px, cy + oy - py, Math.max(1.2, cell * 0.07), 0, Math.PI * 2);
    ctx.fill();
  }

  /* --- Ввод: клавиатура, свайпы и экранные стрелки. --- */

  function onKeyDown(event) {
    var code = event.code;
    var dir = CODE_DIRS[code];
    var onButton = event.target && event.target.closest && event.target.closest("button");

    if (dir && (state.screen === "game" || state.screen === "pause" || state.screen === "gameover")) {
      event.preventDefault();
      if (state.screen === "game") enqueueDirection(dir[0], dir[1]);
      return;
    }

    if ((code === "Space" || code === "KeyP") && !onButton) {
      if (state.screen === "game" || state.screen === "pause") event.preventDefault();
      if (state.screen === "game") pauseGame();
      else if (state.screen === "pause") resumeGame();
      return;
    }

    if ((code === "Enter" || code === "NumpadEnter") && !onButton) {
      if (state.screen === "menu" || state.screen === "gameover") {
        event.preventDefault();
        startGame();
      } else if (state.screen === "pause") {
        event.preventDefault();
        resumeGame();
      }
    }
  }

  function onTouchStart(event) {
    if (event.touches.length !== 1) return;
    touchStart = {
      x: event.touches[0].clientX,
      y: event.touches[0].clientY
    };
  }

  function onTouchEnd(event) {
    var end;
    var dx;
    var dy;
    if (!touchStart || !event.changedTouches.length) return;
    end = event.changedTouches[0];
    dx = end.clientX - touchStart.x;
    dy = end.clientY - touchStart.y;
    touchStart = null;
    if (Math.abs(dx) < SWIPE_MIN_PX && Math.abs(dy) < SWIPE_MIN_PX) return;
    if (Math.abs(dx) > Math.abs(dy)) enqueueDirection(dx > 0 ? 1 : -1, 0);
    else enqueueDirection(0, dy > 0 ? 1 : -1);
  }

  function onPadPointerDown(event) {
    var button = event.target.closest("[data-dir]");
    var dir = button ? button.getAttribute("data-dir") : "";
    var map = {
      up: [0, -1],
      down: [0, 1],
      left: [-1, 0],
      right: [1, 0]
    };
    if (!map[dir]) return;
    event.preventDefault();
    enqueueDirection(map[dir][0], map[dir][1]);
  }

  function onVisibility() {
    if (document.hidden && state.screen === "game") pauseGame();
  }

  function preventGameScroll(event) {
    if (state.screen === "game" || state.screen === "pause" || state.screen === "gameover") {
      event.preventDefault();
    }
  }

  function cacheDom() {
    ui.menu = document.getElementById("screen-menu");
    ui.settings = document.getElementById("screen-settings");
    ui.help = document.getElementById("screen-help");
    ui.game = document.getElementById("screen-game");
    ui.pause = document.getElementById("overlay-pause");
    ui.over = document.getElementById("overlay-over");
    ui.hud = document.getElementById("hud");
    ui.stage = document.getElementById("stage");
    ui.board = document.getElementById("board");
    ui.ctx = ui.board.getContext("2d");
    ui.pad = document.getElementById("touch-controls");
    ui.score = document.getElementById("score");
    ui.best = document.getElementById("best");
    ui.finalScore = document.getElementById("final-score");
    ui.finalBest = document.getElementById("final-best");
    ui.overTitle = document.getElementById("over-title");
    ui.newRecord = document.getElementById("new-record");
    ui.combo = document.getElementById("combo-record");
    ui.status = document.getElementById("settings-status");
    ui.sound = document.getElementById("btn-sound");
    ui.btnPlay = document.getElementById("btn-play");
    ui.btnResume = document.getElementById("btn-resume");
    ui.btnAgain = document.getElementById("btn-again");
  }

  function bindEvents() {
    var coarse = window.matchMedia("(pointer: coarse)");

    function syncPad() {
      ui.pad.hidden = !coarse.matches;
    }

    document.getElementById("btn-play").addEventListener("click", startGame);
    document.getElementById("btn-settings").addEventListener("click", function () {
      stopLoop();
      syncSettingsUI();
      showScreen("settings");
    });
    document.getElementById("btn-help").addEventListener("click", function () {
      stopLoop();
      showScreen("help");
    });
    document.getElementById("btn-settings-back").addEventListener("click", goMenu);
    document.getElementById("btn-help-back").addEventListener("click", goMenu);
    document.getElementById("btn-pause").addEventListener("click", pauseGame);
    document.getElementById("btn-resume").addEventListener("click", resumeGame);
    document.getElementById("btn-restart").addEventListener("click", startGame);
    document.getElementById("btn-pause-menu").addEventListener("click", goMenu);
    document.getElementById("btn-again").addEventListener("click", startGame);
    document.getElementById("btn-over-menu").addEventListener("click", goMenu);
    document.getElementById("btn-reset-score").addEventListener("click", onResetScore);
    ui.sound.addEventListener("click", onSoundClick);
    ui.settings.addEventListener("click", onSettingClick);

    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("visibilitychange", onVisibility);
    document.addEventListener("touchmove", preventGameScroll, { passive: false });

    ui.board.addEventListener("touchstart", onTouchStart, { passive: true });
    ui.board.addEventListener("touchend", onTouchEnd, { passive: true });
    ui.pad.addEventListener("pointerdown", onPadPointerDown);

    window.addEventListener("resize", resizeCanvas);
    if (typeof ResizeObserver === "function") {
      var observer = new ResizeObserver(function () {
        resizeCanvas();
      });
      observer.observe(ui.stage);
    }

    syncPad();
    if (typeof coarse.addEventListener === "function") {
      coarse.addEventListener("change", syncPad);
    }
  }

  function init() {
    cacheDom();
    state.settings = loadSettings();
    state.scores = loadScores();
    applyTheme();
    syncSettingsUI();
    bindEvents();
    showScreen("menu");
  }

  init();
}());
