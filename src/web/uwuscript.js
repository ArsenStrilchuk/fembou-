// UwUScript v16.0 Transpiler & Runtime
// Supports both UwUScript syntax (nyaa, const_paw, if_cute, spell, etc.) and standard JavaScript.

(function (global) {
  const KEYWORDS = {
    nyaa: 'let',
    const_paw: 'const',
    if_cute: 'if',
    else_shy: 'else',
    while_purr: 'while',
    for_purr: 'for',
    spell: 'function',
    give: 'return',
    true_uwu: 'true',
    false_owo: 'false',
    null_nya: 'null'
  };

  /**
   * Transpile UwUScript source to JavaScript while preserving string literals and template strings.
   */
  function transpileUwUScript(source) {
    const src = String(source || '');
    let out = '';
    let i = 0;
    const n = src.length;

    while (i < n) {
      const ch = src[i];

      // String literals ('...', "...", `...`)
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

      // UwUScript line comment (~ ...) or JS // comment
      if (ch === '~' || (ch === '/' && src[i + 1] === '/')) {
        out += '//';
        i += ch === '~' ? 1 : 2;
        while (i < n && src[i] !== '\n') {
          out += src[i];
          i++;
        }
        continue;
      }

      // JS block comment /* ... */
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

      // Identifiers / keywords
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

  function createRuntime(api) {
    const hooks = {
      updates: [],
      keys: new Map(),
      triggerEnter: new Map(),
      triggerExit: new Map(),
      collisionEnter: new Map()
    };

    function resetHooks() {
      hooks.updates = [];
      hooks.keys.clear();
      hooks.triggerEnter.clear();
      hooks.triggerExit.clear();
      hooks.collisionEnter.clear();
    }

    function execute(source) {
      resetHooks();
      const jsCode = transpileUwUScript(source);

      const sandboxApi = {
        ...api,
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

    return {
      execute,
      tick,
      emitKey,
      emitTriggerEnter,
      emitTriggerExit,
      emitCollisionEnter,
      resetHooks
    };
  }

  global.UwUScript = {
    transpile: transpileUwUScript,
    createRuntime
  };
})(window);
