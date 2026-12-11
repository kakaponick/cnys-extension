# CNYS

Chrome-расширение, которое синхронизирует видеоплееры на HDRezka.
[Chrome Web Store](https://chromewebstore.google.com/detail/aoccggejlccnodmfimkkfmpdkpgfonbb)

## Разработка

```sh
npm install
npx playwright install chromium
npm run browser -- https://rezka.ag/   # Chromium с расширением, профиль в .dev/profile
npm run probe -- --url <url> --eval probe.js --shot page.png   # работа с открытым браузером по CDP (порт 9333)
```

`dev/browser.mjs` копирует файлы расширения в `.dev/ext` и загружает их оттуда: Chrome не загружает папку, где есть `node_modules`.
После правки кода браузер перезапускают, вход на сайт сохраняется в профиле.
`CNYS_SOCKET_URL=http://localhost:3000/ npm run browser` подменяет адрес сервера синхронизации.
