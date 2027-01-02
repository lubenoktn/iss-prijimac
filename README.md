# ISS prijímač

Statická PWA: prelety ISS, smer antény, kanál podľa Dopplera a dekódovanie SSTV Robot36. Bez buildu, bez backendu, bez závislostí na CDN. Dáta (obrázky, zvuk) ostávajú v telefóne v IndexedDB.

**Appka:** https://lubenoktn.github.io/iss-prijimac/

## Nasadenie

GitHub Pages z vetvy `main`, priečinok `/docs`. Každý push sa nasadí sám.

Na vlastnom serveri:

Priečinok `docs/` stačí servírovať cez **HTTPS** (bez neho prehliadač nepustí mikrofón, kompas ani offline režim). Caddy:

    iss.tvoja-domena.sk {
        root * /srv/iss/docs
        file_server
        header Cache-Control "no-cache"
    }

Ak server posiela `Permissions-Policy`, nesmie zakazovať `microphone`, `geolocation`, `accelerometer`, `gyroscope` a `magnetometer`. Ak posiela CSP, `connect-src` musí povoliť `celestrak.org`, `tle.ivanstanojevic.me` a `api.wheretheiss.at`.

V Chrome na Androide otvor adresu a zvoľ „Pridať na plochu“.

## Súbory

- `decoder.js` DSP a dekodér, `encoder.js` skúšobný signál, `worker.js` beh mimo UI
- `layout.js` skrývanie častí stránky (data-b v index.html)
- `extras.js` záloha, podklady pre diplom, mapa signálu, usporiadanie albumu
- `mix.js` zarovnanie, skladanie a rozpoznanie obrázkov (beží v `mixworker.js`), `zip.js` zápis a čítanie zálohy
- `cycle.js` odpočet do ďalšieho obrázka
- `orbit.js` dráha, prelety, Doppler (satellite.js, MIT), `pass.js` obrazovka Prelet
- `field.js` režim V teréne: čakanie na prelet, automatické nahrávanie, súhrn
- `rx.js` obrazovky Príjem a Archív, `db.js` úložisko, `sw.js` offline

Pri každej zmene zvýš číslo verzie v `sw.js` aj `app.js` (`VERSION`), inak sa nové vydanie do telefónov nedostane. Nový súbor pridaj aj do zoznamu v `sw.js`. Družice, frekvencie, rozvrh vysielania a číslo série sú v `orbit.js` (`SATS`). Novú družicu stačí pridať tam.

## Testy

    node test/t.mjs   # dekodér pri rôznom šume
    node test/o.mjs   # poloha ISS a prelety

Adresa s `?t=2027-01-01T23:26:50%2B01:00` spustí appku v zvolenom čase.
