(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GlideVoiceCommands = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const FILLERS = new Set(['please', 'the', 'a', 'an', 'to', 'and', 'now']);
  const COMMAND_COOLDOWN_MS = 700;
  const RESTART_MS = 180;

  function recognitionCtor(scope) {
    const root = scope || (typeof globalThis !== 'undefined' ? globalThis : null);
    if (!root) return null;
    return root.SpeechRecognition || root.webkitSpeechRecognition || null;
  }

  function supported(scope) {
    return Boolean(recognitionCtor(scope));
  }

  function normalize(text) {
    return String(text || '')
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function wordsOf(text) {
    return normalize(text).split(' ').filter((word) => word && !FILLERS.has(word));
  }

  function hasWord(words, list) {
    return list.some((word) => words.includes(word));
  }

  // Closed command set. Short utterances only, so nearby speech is less likely to fire.
  function matchCommand(transcript) {
    const words = wordsOf(transcript);
    if (!words.length || words.length > 3) return null;
    if (hasWord(words, ['close', 'closed'])) return 'close';
    if (words.includes('gravity')) {
      if (hasWord(words, ['on', 'enable', 'enabled'])) return 'gravity-on';
      if (hasWord(words, ['off', 'disable', 'disabled'])) return 'gravity-off';
      return null;
    }
    if (words.includes('map')) return 'map';
    if (words.includes('menu')) return 'menu';
    if (hasWord(words, ['harp', 'harpoon'])) return 'harpoon';
    if (hasWord(words, ['thrust', 'go', 'move'])) return 'thrust';
    return null;
  }

  function createListener(options) {
    const opts = options || {};
    const Ctor = opts.Recognition || recognitionCtor(opts.scope);
    let wanted = false;
    let running = false;
    let recognition = null;
    let restartTimer = 0;
    let lastCommand = '';
    let lastAt = 0;
    let fatal = '';

    function clearRestart() {
      if (!restartTimer) return;
      clearTimeout(restartTimer);
      restartTimer = 0;
    }

    function emitStatus(state, detail) {
      if (typeof opts.onStatus === 'function') opts.onStatus(state, detail || '');
    }

    function scheduleRestart() {
      if (!wanted || restartTimer) return;
      restartTimer = setTimeout(() => {
        restartTimer = 0;
        spawn();
      }, opts.restartMs == null ? RESTART_MS : opts.restartMs);
    }

    function handleResult(event) {
      const results = event && event.results;
      if (!results || !results.length) return;
      for (let i = event.resultIndex || 0; i < results.length; i += 1) {
        const result = results[i];
        if (!result || !result.isFinal) continue;
        const transcript = result[0] && result[0].transcript;
        const command = matchCommand(transcript);
        if (!command) continue;
        const now = Date.now();
        if (command === lastCommand && now - lastAt < COMMAND_COOLDOWN_MS) continue;
        lastCommand = command;
        lastAt = now;
        if (typeof opts.onCommand === 'function') opts.onCommand(command, transcript);
      }
    }

    function spawn() {
      if (!wanted || !Ctor) return;
      if (running) return;
      const rec = new Ctor();
      recognition = rec;
      rec.continuous = true;
      rec.interimResults = false;
      rec.lang = opts.lang || 'en-US';
      rec.maxAlternatives = 1;
      rec.onstart = () => {
        running = true;
        fatal = '';
        emitStatus('listening');
      };
      rec.onresult = handleResult;
      rec.onerror = (event) => {
        const error = event && event.error ? String(event.error) : 'error';
        if (error === 'no-speech' || error === 'aborted') return;
        if (error === 'not-allowed' || error === 'service-not-allowed') {
          wanted = false;
          fatal = error;
          emitStatus('denied', error);
          return;
        }
        emitStatus('error', error);
      };
      rec.onend = () => {
        running = false;
        if (recognition === rec) recognition = null;
        if (wanted) scheduleRestart();
        else emitStatus(fatal ? 'denied' : 'stopped', fatal);
      };
      try {
        rec.start();
      } catch (error) {
        running = false;
        recognition = null;
        scheduleRestart();
      }
    }

    function start() {
      if (!Ctor) {
        emitStatus('unsupported');
        return false;
      }
      wanted = true;
      fatal = '';
      clearRestart();
      spawn();
      return true;
    }

    function stop() {
      wanted = false;
      clearRestart();
      const rec = recognition;
      recognition = null;
      running = false;
      if (rec) {
        rec.onresult = null;
        rec.onend = null;
        rec.onerror = null;
        try { rec.abort(); } catch (error) { /* already stopped */ }
      }
      emitStatus('stopped');
    }

    return {
      supported: Boolean(Ctor),
      start,
      stop,
      listening() { return wanted; },
      active() { return running; }
    };
  }

  return {
    COMMAND_COOLDOWN_MS,
    supported,
    normalize,
    matchCommand,
    createListener
  };
});
