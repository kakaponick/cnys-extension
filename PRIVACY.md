# CNYS privacy policy

*Updated 12 December 2026. Русский текст — ниже.*

CNYS is a browser extension for the HDRezka website (hdrezka.cm, rezka.ag, hdrezka.ag, rezka-ua.tv). It restyles the site's pages and lets several people watch one video together in sync. It runs on those sites only.

## Data kept in your browser

The extension keeps your own watch history (title, poster address, season, episode, voice-over, playback position and duration) and your interface preferences in the browser's extension storage (`chrome.storage.local`). These data stay on your device: the extension never sends them anywhere. Removing the extension deletes them.

## Data sent for watching together

On an HDRezka title page with a video player, the extension connects to its synchronisation server, `cnys.fly.dev`, and sends the address of that page (for example `/films/drama/3951-….html`). Viewers of the same page share a room, and the server counts them.

Once you press «Смотреть вместе», the extension also sends the player's actions in that room: play, pause, seek with its time, and, when another viewer joins, the current position, voice-over, season and episode. The server relays them to the other viewers of the room.

The extension sends no name, email, HDRezka account, cookies or password. The server has no database: a room lives in its memory only while someone is connected to it. When a viewer joins a room, the server writes the position, voice-over, season and episode it relays to its console log, kept by the hosting provider (Fly.io) for a short time; like any web server, the host also sees the IP address of the connection. The data are not sold, are not shared with third parties, and are not used for advertising or any purpose other than the synchronisation described above.

## Contact

Questions: open an issue at https://github.com/kakaponick/cnys-extension/issues.

---

# Политика конфиденциальности CNYS

*Обновлено 12 декабря 2026 года.*

CNYS — расширение браузера для сайта HDRezka (hdrezka.cm, rezka.ag, hdrezka.ag, rezka-ua.tv). Оно меняет оформление страниц сайта и позволяет нескольким людям смотреть одно видео синхронно. Работает только на этих сайтах.

## Что хранится в браузере

Расширение хранит вашу историю просмотра (название, адрес постера, сезон, серию, озвучку, позицию и длительность) и настройки интерфейса в хранилище расширения (`chrome.storage.local`). Эти данные остаются на вашем устройстве, расширение никуда их не отправляет. При удалении расширения они удаляются.

## Что отправляется для совместного просмотра

На странице тайтла HDRezka с плеером расширение подключается к своему серверу синхронизации `cnys.fly.dev` и отправляет адрес этой страницы (например, `/films/drama/3951-….html`). Зрители одной страницы попадают в одну комнату, сервер их считает.

После нажатия «Смотреть вместе» расширение отправляет в эту комнату ещё и действия плеера: пуск, паузу, перемотку со временем, а когда подключается другой зритель — текущую позицию, озвучку, сезон и серию. Сервер передаёт их остальным зрителям комнаты.

Расширение не отправляет имени, email, аккаунта HDRezka, cookies или паролей. Базы данных у сервера нет: комната живёт в его памяти, только пока к ней кто-то подключён. Когда зритель присоединяется к комнате, сервер записывает передаваемые позицию, озвучку, сезон и серию в свой журнал, который хостинг (Fly.io) хранит недолго; как и любой веб-сервер, хостинг видит IP-адрес подключения. Данные не продаются, не передаются третьим лицам и не используются для рекламы или для чего-либо, кроме описанной синхронизации.

## Связь

Вопросы — в issues: https://github.com/kakaponick/cnys-extension/issues.
