# UwU Engine v16.0 :3 — AI Game Creation Guide & SDK

Цей документ описує, як ШІ (або розробник) може **миттєво створювати 3D-ігри** в UwU Engine через код.

## 1. Два способи створювати ігри через код

### Спосіб A: Пишіть `.uwuscript` прямо в папці проєкту (Live Hot-Reload)
Зберігайте будь-який `*.uwuscript` файл прямо в корені `UwUScript/` (наприклад `play.uwuscript`) або в `games/<game_name>/main.uwuscript`.
Додаток автоматично відстежує зміни на диску (кожні 0.45 с) і **миттєво запускає оновлений код у 3D-вікні** без перезапуску!

### Спосіб B: Live Hot-Reload через HTTP API (поки додаток відкритий)
Локальний міст працює на `http://127.0.0.1:17707`:
- `GET  /api/health` — статус движка
- `GET  /api/projects` — список проєктів у `games/`
- `GET  /api/project/<name>` — отримати `scene` та `files`
- `POST /api/project/<name>` — зберегти `{ scene, files, reload: true }` на диск і перезавантажити в'юпорт
- `POST /api/eval` — миттєво виконати `{ code, filename }` у запущеному 3D-вікні!
- `POST /api/scene` — миттєво замінити `{ scene: [...] }`
- `POST /api/project/load` — перемкнути активний проєкт `{ name }`

Через CLI:
```bash
python3 uwu_cli.py eval games/parkour_obby/main.uwuscript
python3 uwu_cli.py create my_game --script my_game.uwuscript
```

---

## 2. Повний API UwUScript v16.0 (підтримує як UwUScript, так і звичайний JS)

### Синтаксис UwUScript
- Коментар: `~ текст`
- Змінні: `nyaa x = 10`, `const_paw PI = 3.14159`
- Умови / цикли: `if_cute (...) { ... } else_shy { ... }`, `while_purr (...) { ... }`, `for_purr (...) { ... }`
- Функції: `spell name(a, b) { give a + b }`
- Константи: `true_uwu`, `false_owo`, `null_nya`

### Життєвий цикл та події
- `on_start(() => { ... })`
- `on_update((dt) => { ... })` — викликається щокадру (`dt` у секундах)
- `on_key("r", () => { ... })` — натискання клавіші
- `on_trigger_enter(name, (node) => { ... })` — вхід гравця в тригер (`"*"` для всіх)
- `on_trigger_exit(name, (node) => { ... })` — вихід із тригера
- `on_collision_enter(name, (node) => { ... })` — влучання CCD-пострілу

### Сцена, об'єкти та фізика
- `clear_scene_paw(keepFloor = true)` — очищає сцену (залишаючи підлогу)
- `spawn_box_paw(name, x, y, z, sx, sy, sz, color, opts)` -> повертає `id`
- `spawn_sphere_paw(name, x, y, z, r, color, opts)` -> повертає `id`
- `spawn_enemy_paw(name, x, y, z, hp, color)` -> бот з A* пошуком шляху
- `spawn_trigger_paw(name, x, y, z, r, color)` -> невидимий тригер
- `prefab_spawn_paw(name, x, y, z)` -> спавн префабу
- `destroy_paw(idOrName)`
- `find_paw(idOrName)`
- `set_pos_paw(idOrName, x, y, z)` / `get_pos_paw(idOrName)`
- `set_rot_paw(idOrName, x, y, z)` / `set_scale_paw(idOrName, x, y, z)`
- `set_color_paw(idOrName, hex, emissive)`
- `rb_impulse_paw(idOrName, ix, iy, iz)` / `rb_gravity_paw(idOrName, bool)`
- `ccd_raycast_paw(ox, oy, oz, dx, dy, dz, dist)`
- `astar_path_paw(sx, sz, gx, gz)`

### Гравець, HUD, аудіо та ефекти
- `player_pos_paw(x?, y?, z?)` — без аргументів повертає `{ x, y, z, yaw, pitch }`, з аргументами телепортує гравця
- `player_hp_paw(hp?)`
- `player_score_paw(delta?)`
- `hud_msg_paw(text)` — показує банер по центру зверху (передайте `""` щоб сховати)
- `sfx_spatial_paw(freq, durMs, x, y, z, type?)`
- `explosion_paw(x, y, z, power)`
- `log_paw(msg)`

### Мультиплеєр (LAN / Localhost)
- `net_connect_paw(room, serverUrl?)` — підключається до кімнати (порожній `serverUrl` = поточний сервер або `BroadcastChannel`)
- `net_send_paw(type, data)` — надсилає подію всім гравцям у кімнаті
- `net_players_paw()` — повертає масив підключених гравців `{ id, name, color, x, y, z, yaw }`
- `on_net_message((msg) => { ... })` — обробник вхідних подій від інших гравців

