# CNYS privacy policy

*Updated 14 December 2026. Русский текст — ниже.*

CNYS is a browser extension for the HDRezka website (hdrezka.cm, rezka.ag, hdrezka.ag, rezka-ua.tv). It restyles the site's pages and lets several people watch one video together in sync. It runs on those sites only.

## Data kept in your browser

The extension keeps your own watch history (title, poster address, season, episode, voice-over, playback position and duration) and your interface preferences in the browser's extension storage (`chrome.storage.local`). These data stay on your device: the extension never sends them anywhere. Removing the extension deletes them. The code of a room you opened (see below), whether you are in it, and a random id of the tab are kept in the session storage of that tab until the tab is closed.

## Data sent for watching together

A page you only look at is not reported anywhere. Only when you press «Смотреть вместе», accept an invitation, or open an invitation link (it ends with `#cnys=…`), the extension connects to its synchronisation server, `cnys.xn--c6t.net`, and sends the address of that page (for example `/films/drama/3951-….html`), the random code of the invitation and the random id of the tab. Then it sends the state of the player: its time, play or pause, voice-over, season and episode, and which of these you changed. The server relays them only to the viewers of the same page who entered with the same invitation, and tells them how many are in the room and the random ids of their tabs, so that a viewer back after a lost connection is recognised. While an invitation link is open but not yet accepted, the server tells that tab how many are in the room, and passes it the state of the room's player (the same fields as above), so that the invitation can show where the others are; the room is not told about that tab. Declining the invitation closes the connection. Leaving the room closes the connection.

The extension sends no name, email, HDRezka account, cookies or password. The server has no database: a room lives in its memory only while someone is connected to it. The server keeps no record of what it relays. It runs on Cloudflare, which, like any web host, sees the IP address of the connection; the server uses that address only to limit the number of connections from one address, and forgets it when the connection closes. The data are not sold, are not shared with third parties, and are not used for advertising or any purpose other than the synchronisation described above.

## Contact

Questions: open an issue at https://github.com/kakaponick/cnys-extension/issues.

---

# Политика конфиденциальности CNYS

*Обновлено 14 декабря 2026 года.*

CNYS — расширение браузера для сайта HDRezka (hdrezka.cm, rezka.ag, hdrezka.ag, rezka-ua.tv). Оно меняет оформление страниц сайта и позволяет нескольким людям смотреть одно видео синхронно. Работает только на этих сайтах.

## Что хранится в браузере

Расширение хранит вашу историю просмотра (название, адрес постера, сезон, серию, озвучку, позицию и длительность) и настройки интерфейса в хранилище расширения (`chrome.storage.local`). Эти данные остаются на вашем устройстве, расширение никуда их не отправляет. При удалении расширения они удаляются. Код комнаты, которую вы открыли (см. ниже), отметка о том, что вы в ней, и случайный номер вкладки хранятся в сессионном хранилище этой вкладки, пока она не закрыта.

## Что отправляется для совместного просмотра

Страница, которую вы просто смотрите, никуда не сообщается. Только когда вы нажимаете «Смотреть вместе», принимаете приглашение или открываете ссылку-приглашение (она оканчивается на `#cnys=…`), расширение подключается к своему серверу синхронизации `cnys.xn--c6t.net` и отправляет адрес этой страницы (например, `/films/drama/3951-….html`), случайный код приглашения и случайный номер вкладки. Дальше оно отправляет состояние плеера: время, пуск или паузу, озвучку, сезон и серию и что из этого вы изменили. Сервер передаёт их только зрителям той же страницы, которые вошли по тому же приглашению, и сообщает им, сколько человек в комнате, и случайные номера их вкладок, чтобы зритель, вернувшийся после обрыва связи, не считался новым. Пока ссылка-приглашение открыта, но не принята, сервер сообщает этой вкладке, сколько человек в комнате, и передаёт ей состояние плеера комнаты (те же поля, что выше), чтобы приглашение показало, где сейчас остальные; комнате об этой вкладке не сообщается. Отказ от приглашения закрывает подключение. Выход из комнаты закрывает подключение.

Расширение не отправляет имени, email, аккаунта HDRezka, cookies или паролей. Базы данных у сервера нет: комната живёт в его памяти, только пока к ней кто-то подключён. Сервер не ведёт записей о том, что передаёт. Он работает на Cloudflare, который, как любой хостинг, видит IP-адрес подключения; сервер использует этот адрес только чтобы ограничить число подключений с одного адреса и забывает его, когда подключение закрывается. Данные не продаются, не передаются третьим лицам и не используются для рекламы или для чего-либо, кроме описанной синхронизации.

## Связь

Вопросы — в issues: https://github.com/kakaponick/cnys-extension/issues.
