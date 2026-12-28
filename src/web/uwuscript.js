// UwUScript v16.0 Transpiler & Runtime
// Supports both modern UwUScript v16, legacy maze.js UwUScript (uwu, good_boy, for_paw..in), and standard JS.

(function (global) {
  const KEYWORDS = {
    nyaa: 'let',
    uwu: 'let',
    const_paw: 'const',
    if_cute: 'if',
    else_shy: 'else',
    while_purr: 'while',
    for_purr: 'for',
    spell: 'function',
    give: 'return',
    true_uwu: 'true',
    good_boy: 'true',
    false_owo: 'false',
    bad_boy: 'false',
    null_nya: 'null',
    none_paw: 'null'
  };

  /**
   * Transpile UwUScript source to JavaScript while preserving string literals and comments.
   */
  function transpileUwUScript(source) {
    let src = String(source || '');
    // Support Python/UwU range loop: for_paw i in a..b {
    src = src.replace(
      /\bfor_paw\s+([A-Za-z_][\w]*)\s+in\s+([^{}]+?)\.\.([^{}]+?)\s*\{/g,
      'for (let $1 = ($2); $1 < ($3); $1++) {'
    );

    let out = '';
    let i = 0;
    const n = src.length;

    while (i < n) {
      const ch = src[i];

      if (ch === '"' || ch === "'" || ch === '`') {
        const quote = ch;
        out += ch;
        i++;
        while (i < n) {
          const c = src[i];
          out += c;
          if (c === '\\' && i + 1 < n) {
            i++;
            out += src[i];
          } else if (c === quote) {
            i++;
            break;
          }
          i++;
        }
        continue;
      }

      if (ch === '~' || (ch === '/' && src[i + 1] === '/')) {
        out += '//';
        i += ch === '~' ? 1 : 2;
        while (i < n && src[i] !== '\n') {
          out += src[i];
          i++;
        }
        continue;
      }

      if (ch === '/' && src[i + 1] === '*') {
        out += '/*';
        i += 2;
        while (i < n && !(src[i] === '*' && src[i + 1] === '/')) {
          out += src[i];
          i++;
        }
        if (i < n) {
          out += '*/';
          i += 2;
        }
        continue;
      }

      if (/[A-Za-z_$]/.test(ch)) {
        let j = i + 1;
        while (j < n && /[A-Za-z0-9_$]/.test(src[j])) j++;
        const word = src.slice(i, j);
        out += Object.prototype.hasOwnProperty.call(KEYWORDS, word) ? KEYWORDS[word] : word;
        i = j;
        continue;
      }

      out += ch;
      i++;
    }

    return out;
  }

  const STD_HELPERS = {
    PI_NYAN: Math.PI,
    sin_nyan: Math.sin,
    cos_nyan: Math.cos,
    tan_nyan: Math.tan,
    atan2_nyan: Math.atan2,
    sqrt_nyan: Math.sqrt,
    abs_nyan: Math.abs,
    floor_nyan: Math.floor,
    ceil_nyan: Math.ceil,
    round_nyan: Math.round,
    pow_nyan: Math.pow,
    min_nyan: Math.min,
    max_nyan: Math.max,
    rand_nyan: (max) => Math.floor(Math.random() * max),
    lerp_paw: (a, b, t) => a + (b - a) * t,
    clamp_paw: (v, lo, hi) => Math.max(lo, Math.min(hi, v)),
    len_paw: (v) => (v == null ? 0 : v.length),
    push_paw: (arr, v) => arr.push(v),
    pop_paw: (arr) => arr.pop(),
    vec3_paw: (x = 0, y = 0, z = 0) => ({ x, y, z }),
    vec3_add: (a, b) => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z }),
    vec3_sub: (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }),
    vec3_len: (a) => Math.hypot(a.x, a.y, a.z)
  };

  function createRuntime(api) {
    const hooks = {
      updates: [],
      keys: new Map(),
      triggerEnter: new Map(),
      triggerExit: new Map(),
      collisionEnter: new Map(),
      netMessages: []
    };

    function resetHooks() {
      hooks.updates = [];
      hooks.keys.clear();
      hooks.triggerEnter.clear();
      hooks.triggerExit.clear();
      hooks.collisionEnter.clear();
      hooks.netMessages = [];
    }

    function execute(source) {
      resetHooks();
      const jsCode = transpileUwUScript(source);

      const sandboxApi = {
        ...STD_HELPERS,
        ...api,
        sfx_paw: (freq, dur, type) => api.sfx_spatial_paw(freq, dur, 0, 1, 0, type),
        on_start: (fn) => { if (typeof fn === 'function') fn(); },
        on_update: (fn) => { if (typeof fn === 'function') hooks.updates.push(fn); },
        on_key: (key, fn) => {
          if (typeof fn === 'function') {
            const k = String(key).toLowerCase();
            if (!hooks.keys.has(k)) hooks.keys.set(k, []);
            hooks.keys.get(k).push(fn);
          }
        },
        on_trigger_enter: (name, fn) => {
          if (typeof fn === 'function') hooks.triggerEnter.set(String(name), fn);
        },
        on_trigger_exit: (name, fn) => {
          if (typeof fn === 'function') hooks.triggerExit.set(String(name), fn);
        },
        on_collision_enter: (name, fn) => {
          if (typeof fn === 'function') hooks.collisionEnter.set(String(name), fn);
        },
        on_net_message: (fn) => {
          if (typeof fn === 'function') hooks.netMessages.push(fn);
        }
      };

      const argNames = Object.keys(sandboxApi);
      const argVals = Object.values(sandboxApi);
      const fn = new Function(...argNames, `"use strict";\n${jsCode}`);
      return fn(...argVals);
    }

    function tick(dt) {
      for (let i = 0; i < hooks.updates.length; i++) {
        try {
          hooks.updates[i](dt);
        } catch (err) {
          api.log_paw('Runtime on_update error: ' + err.message, 'log-err');
          hooks.updates.splice(i, 1);
          i--;
        }
      }
    }

    function emitKey(key) {
      const list = hooks.keys.get(String(key).toLowerCase());
      if (!list) return;
      for (const fn of list) {
        try { fn(); } catch (err) { api.log_paw('on_key error: ' + err.message, 'log-err'); }
      }
    }

    function emitTriggerEnter(node) {
      const fn = hooks.triggerEnter.get(node.name) || hooks.triggerEnter.get('*');
      if (fn) {
        try { fn(node); } catch (err) { api.log_paw('on_trigger_enter error: ' + err.message, 'log-err'); }
      }
    }

    function emitTriggerExit(node) {
      const fn = hooks.triggerExit.get(node.name) || hooks.triggerExit.get('*');
      if (fn) {
        try { fn(node); } catch (err) { api.log_paw('on_trigger_exit error: ' + err.message, 'log-err'); }
      }
    }

    function emitCollisionEnter(node) {
      const fn = hooks.collisionEnter.get(node.name) || hooks.collisionEnter.get('*');
      if (fn) {
        try { fn(node); } catch (err) { api.log_paw('on_collision_enter error: ' + err.message, 'log-err'); }
      }
    }

    function emitNetMessage(msg) {
      for (let i = 0; i < hooks.netMessages.length; i++) {
        try { hooks.netMessages[i](msg); } catch (err) { api.log_paw('on_net_message error: ' + err.message, 'log-err'); }
      }
    }

    return {
      execute,
      tick,
      emitKey,
      emitTriggerEnter,
      emitTriggerExit,
      emitCollisionEnter,
      emitNetMessage,
      resetHooks
    };
  }

  global.UwUScript = {
    transpile: transpileUwUScript,
    createRuntime
  };
})(window);
