(() => {
    "use strict";

    const canvas = document.getElementById("game");
    const ctx = canvas.getContext("2d", { alpha: false });
    ctx.imageSmoothingEnabled = false;

    const keys = new Set();
    let mouseYaw = 0;
    let pointerLocked = false;
    let currentDt = 1 / 60;
    let running = true;
    let camera = { x: 1.7, y: 0.75, z: 1.7, yaw: 0.2, pitch: 0, fov: Math.PI / 3 };

    let lastKey = "";
    let audio = null;

    // event.code = фізична клавіша, тому WASD працює і на українській розкладці
    const keyName = event => {
        const letter = /^Key([A-Z])$/.exec(event.code || "");
        if (letter) return letter[1].toLowerCase();
        return event.key.length === 1 ? event.key.toLowerCase() : event.key;
    };

    const unlockAudio = () => {
        const Ctor = window.AudioContext || window.webkitAudioContext;
        if (!audio && Ctor) audio = new Ctor();
        if (audio && audio.state === "suspended") audio.resume();
    };

    window.addEventListener("keydown", event => {
        if (event.ctrlKey || event.metaKey || event.altKey) return;
        unlockAudio();
        const key = keyName(event);
        keys.add(key);
        if (!event.repeat) lastKey = key;
        if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " ", "Escape"].includes(event.key)) {
            event.preventDefault();
        }
    });
    window.addEventListener("keyup", event => keys.delete(keyName(event)));
    window.addEventListener("blur", () => keys.clear());

    canvas.addEventListener("click", () => {
        unlockAudio();
        lastKey = "Enter";
        if (window.matchMedia("(pointer: fine)").matches && canvas.requestPointerLock) {
            const request = canvas.requestPointerLock();
            if (request && request.catch) request.catch(() => { });
        }
    });
    document.addEventListener("pointerlockchange", () => {
        pointerLocked = document.pointerLockElement === canvas;
    });
    document.addEventListener("mousemove", event => {
        if (pointerLocked) mouseYaw += event.movementX * 0.0022;
    });

    document.querySelectorAll("[data-key]").forEach(button => {
        const key = button.dataset.key;
        const down = event => {
            event.preventDefault();
            unlockAudio();
            keys.add(key);
            lastKey = key;
        };
        const up = event => {
            event.preventDefault();
            keys.delete(key);
        };
        button.addEventListener("pointerdown", down);
        button.addEventListener("pointerup", up);
        button.addEventListener("pointercancel", up);
        button.addEventListener("pointerleave", up);
        button.addEventListener("contextmenu", event => event.preventDefault());
    });

    function renderScene(map, px, py, angle, fov) {
        const focal = 160 / Math.tan(fov / 2);
        const sky = ctx.createLinearGradient(0, 0, 0, 100);
        sky.addColorStop(0, "#3e5872");
        sky.addColorStop(0.65, "#a8b4ad");
        sky.addColorStop(1, "#d6c59f");
        ctx.fillStyle = sky;
        ctx.fillRect(0, 0, 320, 100);

        ctx.globalAlpha = 0.18;
        ctx.fillStyle = "#dfe8df";
        ctx.beginPath();
        ctx.arc(266, 29, 11, 0, Math.PI * 2);
        ctx.arc(278, 29, 8, 0, Math.PI * 2);
        ctx.arc(254, 31, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;

        ctx.fillStyle = "#6d7168";
        ctx.beginPath();
        ctx.moveTo(0, 86);
        ctx.lineTo(28, 58);
        ctx.lineTo(52, 82);
        ctx.lineTo(88, 48);
        ctx.lineTo(126, 87);
        ctx.lineTo(164, 60);
        ctx.lineTo(205, 88);
        ctx.lineTo(250, 54);
        ctx.lineTo(320, 84);
        ctx.lineTo(320, 100);
        ctx.lineTo(0, 100);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = "#414943";
        ctx.fillRect(238, 67, 44, 33);
        ctx.fillRect(246, 57, 8, 43);
        ctx.fillRect(266, 61, 8, 39);
        ctx.fillStyle = "#9c8b70";
        ctx.fillRect(250, 71, 20, 29);

        const floor = ctx.createLinearGradient(0, 100, 0, 200);
        floor.addColorStop(0, "#75654f");
        floor.addColorStop(1, "#25231f");
        ctx.fillStyle = floor;
        ctx.fillRect(0, 100, 320, 100);

        const zBuffer = [];
        for (let column = 0; column < 320; column++) {
            const cameraX = column / 320 * 2 - 1;
            const rayAngle = angle + Math.atan(cameraX * Math.tan(fov / 2));
            const rayDx = Math.cos(rayAngle);
            const rayDy = Math.sin(rayAngle);

            let mapX = Math.floor(px);
            let mapY = Math.floor(py);
            let side = 0;
            const deltaX = rayDx === 0 ? 1e30 : Math.abs(1 / rayDx);
            const deltaY = rayDy === 0 ? 1e30 : Math.abs(1 / rayDy);
            const stepX = rayDx < 0 ? -1 : 1;
            const stepY = rayDy < 0 ? -1 : 1;
            let sideX = rayDx < 0 ? (px - mapX) * deltaX : (mapX + 1 - px) * deltaX;
            let sideY = rayDy < 0 ? (py - mapY) * deltaY : (mapY + 1 - py) * deltaY;

            let wall = 0;
            while (true) {
                if (sideX < sideY) {
                    sideX += deltaX;
                    mapX += stepX;
                    side = 0;
                } else {
                    sideY += deltaY;
                    mapY += stepY;
                    side = 1;
                }
                if (mapY < 0 || mapY >= map.length || mapX < 0 || mapX >= map[0].length) break;
                wall = map[mapY][mapX];
                if (wall !== 0) break;
            }

            let distance = side === 0
                ? (mapX - px + (1 - stepX) / 2) / (rayDx || 1e-30)
                : (mapY - py + (1 - stepY) / 2) / (rayDy || 1e-30);
            distance = Math.max(distance, 0.001);
            const corrected = distance * Math.cos(rayAngle - angle);
            zBuffer.push(corrected);

            if (wall !== 0) {
                const wallHeight = Math.min(2000, focal / corrected);
                const top = 100 - wallHeight / 2;
                const colors = ["", "#9c9a8d", "#6f7f84", "#837d69"];
                ctx.fillStyle = colors[wall] || "#ffffff";
                ctx.fillRect(column, top, 1, wallHeight);
                const shade = Math.min(0.65, (side ? 0.3 : 0) + corrected * 0.05);
                ctx.fillStyle = "rgba(10, 14, 24, " + shade + ")";
                ctx.fillRect(column, top, 1, wallHeight);

                // кладка: горизонтальні шви + вертикальні зі зсувом через ряд
                const hit = side === 0 ? py + distance * rayDy : px + distance * rayDx;
                const along = (hit - Math.floor(hit)) * 2;
                const rowHeight = wallHeight / 4;
                const seam = Math.max(1, Math.min(2, wallHeight / 120));
                ctx.fillStyle = "rgba(20, 22, 26, 0.35)";
                for (let row = 0; row < 4; row++) {
                    const rowTop = top + row * rowHeight;
                    ctx.fillRect(column, rowTop, 1, seam);
                    if ((along + (row % 2) * 0.5) % 1 < 0.035) ctx.fillRect(column, rowTop, 1, rowHeight);
                }
                ctx.globalAlpha = 1;
            }
        }

        return zBuffer;
    }

    const runtime = {
        PI: Math.PI,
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
        rand_nyan(max) { return Math.floor(Math.random() * max); },
        lerp_paw(a, b, t) { return a + (b - a) * t; },
        clamp_paw(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); },
        len_paw(value) { return value == null ? 0 : value.length; },
        push_paw(arr, value) { arr.push(value); return arr.length; },
        pop_paw(arr) { return arr.pop(); },
        split_paw(value, separator) { return String(value).split(separator); },
        join_paw(arr, separator) { return arr.join(separator); },
        to_num_paw(value) { return Number(value); },
        to_str_paw(value) { return String(value); },
        type_paw(value) { return value === null ? "null" : typeof value; },
        vec3_paw(x, y, z) { return { x, y, z }; },
        vec3_add(a, b) { return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z }; },
        vec3_sub(a, b) { return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }; },
        vec3_dot(a, b) { return a.x * b.x + a.y * b.y + a.z * b.z; },
        vec3_cross(a, b) {
            return { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x };
        },
        vec3_len(a) { return Math.sqrt(a.x * a.x + a.y * a.y + a.z * a.z); },
        vec3_norm(a) {
            const length = runtime.vec3_len(a);
            return length ? { x: a.x / length, y: a.y / length, z: a.z / length } : { x: 0, y: 0, z: 0 };
        },
        frame_paw() { return currentDt; },
        mouse_yaw_paw() {
            const result = mouseYaw;
            mouseYaw = 0;
            return result;
        },
        key_down_paw(key) {
            return keys.has(key.length === 1 ? key.toLowerCase() : key);
        },
        key_paw() { return lastKey; },
        sfx_paw(freq, durationMs, type) {
            if (!audio) return;
            const osc = audio.createOscillator();
            const gain = audio.createGain();
            const end = audio.currentTime + durationMs / 1000;
            osc.type = type || "square";
            osc.frequency.value = freq;
            gain.gain.setValueAtTime(0.06, audio.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.001, end);
            osc.connect(gain).connect(audio.destination);
            osc.start();
            osc.stop(end);
        },
        screen_clear(color) { ctx.fillStyle = color; ctx.fillRect(0, 0, canvas.width, canvas.height); },
        screen_rect(x, y, w, h, color) { ctx.fillStyle = color; ctx.fillRect(x, y, w, h); },
        screen_line(x1, y1, x2, y2, color) {
            ctx.strokeStyle = color;
            ctx.beginPath();
            ctx.moveTo(x1, y1);
            ctx.lineTo(x2, y2);
            ctx.stroke();
        },
        screen_pixel(x, y, color) { ctx.fillStyle = color; ctx.fillRect(x, y, 1, 1); },
        screen_text(text, x, y, color) {
            ctx.fillStyle = color;
            ctx.font = "9px monospace";
            ctx.fillText(text, x, y);
        },
        screen_poly(points, color) {
            ctx.fillStyle = color;
            ctx.beginPath();
            ctx.moveTo(points[0].x, points[0].y);
            for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
            ctx.closePath();
            ctx.fill();
        },
        screen_flip() { },
        cam3d_set(x, y, z, yaw, pitch, fov) {
            camera = { x, y, z, yaw, pitch, fov };
        },
        proj3d_paw(x, y, z) {
            const dx = x - camera.x;
            const dz = z - camera.z;
            // depth перпендикулярна до екрана, як у zbuf
            const depth = dx * Math.cos(camera.yaw) + dz * Math.sin(camera.yaw);
            const side = -dx * Math.sin(camera.yaw) + dz * Math.cos(camera.yaw);
            const focal = 160 / Math.tan(camera.fov / 2);
            const visible = depth > 0.15;
            const sx = visible ? 160 + side / depth * focal : -1000;
            const sy = visible ? 100 - (y - camera.y) * focal / depth : -1000;
            return { sx, sy, depth, visible };
        },
        render_raycast_paw(map, px, py, angle, fov, ceilColor, floorColor) {
            return renderScene(map, px, py, angle, fov);
        },
        stop() { running = false; },
        start_loop(callback) {
            let last = performance.now();
            const frame = now => {
                if (!running) return;
                currentDt = Math.max(0, Math.min((now - last) / 1000, 0.05));
                last = now;
                try {
                    callback();
                    lastKey = "";
                } catch (error) {
                    running = false;
                    ctx.fillStyle = "#090d20";
                    ctx.fillRect(0, 0, 320, 200);
                    ctx.fillStyle = "#ffb3c7";
                    ctx.font = "10px monospace";
                    ctx.fillText(error.message, 6, 100);
                    console.error(error);
                    return;
                }
                if (running) requestAnimationFrame(frame);
            };
            requestAnimationFrame(frame);
        }
    };

    function findMatchingBrace(source, openIndex) {
        let depth = 0;
        let string = null;
        for (let i = openIndex; i < source.length; i++) {
            const char = source[i];
            if (string) {
                if (char === string && source[i - 1] !== "\\") string = null;
                continue;
            }
            if (char === "\"" || char === "'") {
                string = char;
            } else if (char === "{") {
                depth++;
            } else if (char === "}" && --depth === 0) {
                return i;
            }
        }
        throw new Error("UwUScript: незакрито дужку");
    }

    function transpile(source) {
        source = source.replace(/~.*$/gm, "");
        const loopMatch = /while_purr\s*\(\s*good_boy\s*\)\s*\{/.exec(source);
        if (!loopMatch) throw new Error("UwUScript: не знайдено while_purr (good_boy)");
        const openIndex = source.indexOf("{", loopMatch.index);
        const closeIndex = findMatchingBrace(source, openIndex);
        const loopBody = source.slice(openIndex + 1, closeIndex);
        source = source.slice(0, loopMatch.index) + source.slice(closeIndex + 1);

        const transpilePart = text => text
            .replace(/\bconst_paw\b/g, "const")
            .replace(/\b(?:nyaa|uwu)\b/g, "let")
            .replace(/\bspell\s+([A-Za-z_][\w]*)/g, "function $1")
            .replace(/\bgive\b/g, "return")
            .replace(/\bif_cute\b/g, "if")
            .replace(/\belse_shy\b/g, "else")
            .replace(/\bgood_boy\b/g, "true")
            .replace(/\bbad_boy\b/g, "false")
            .replace(/\bnone_paw\b/g, "null")
            .replace(/\bbreak_nyan\b/g, "runtime.stop();")
            .replace(
                /for_paw\s+([A-Za-z_][\w]*)\s+in\s+([^{}]+?)\.\.([^{}]+?)\s*\{/g,
                "for (let $1 = $2; $1 < $3; $1++) {"
            );

        source = transpilePart(source);
        let loop = transpilePart(loopBody);

        const builtins = [
            "frame_paw", "key_paw", "key_down_paw", "mouse_yaw_paw",
            "screen_clear", "screen_rect", "screen_line", "screen_pixel", "screen_text",
            "screen_poly", "screen_flip", "render_raycast_paw", "cam3d_set", "proj3d_paw",
            "PI_NYAN", "sin_nyan", "cos_nyan", "tan_nyan", "atan2_nyan", "sqrt_nyan",
            "abs_nyan", "floor_nyan", "ceil_nyan", "round_nyan", "pow_nyan", "min_nyan",
            "max_nyan", "rand_nyan", "lerp_paw", "clamp_paw", "vec3_paw", "vec3_add",
            "vec3_sub", "vec3_dot", "vec3_cross", "vec3_len", "vec3_norm", "len_paw",
            "push_paw", "pop_paw", "split_paw", "join_paw", "to_num_paw", "to_str_paw",
            "type_paw", "sfx_paw"
        ];

        const rewrite = text => {
            for (const name of builtins) {
                const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
                if (name === "PI_NYAN") {
                    text = text.replace(new RegExp("\\b" + escaped + "\\b", "g"), "runtime.PI");
                } else {
                    text = text.replace(new RegExp("\\b" + escaped + "(?=\\s*\\()", "g"), "runtime." + name);
                }
            }
            return text;
        };

        return { setup: rewrite(source), loop: rewrite(loop) };
    }

    async function boot() {
        try {
            const response = await fetch("demo.uwu");
            if (!response.ok) throw new Error("HTTP " + response.status);
            const source = await response.text();
            const compiled = transpile(source);
            const program = compiled.setup + "\nruntime.start_loop(() => {\n" + compiled.loop + "\n});";
            new Function("runtime", program)(runtime);
        } catch (error) {
            ctx.fillStyle = "#090d20";
            ctx.fillRect(0, 0, 320, 200);
            ctx.fillStyle = "#ffb3c7";
            ctx.font = "10px monospace";
            ctx.fillText(error.message, 6, 100);
            console.error(error);
        }
    }

    boot();
})();