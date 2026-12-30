# Szakdolgozat

SQL-alapú készletnyilvántartó rendszer

## Kapcsolat a dolgozat követelményeivel

| Azonosító | Művelet | Forrás |
| --- | --- | --- |
| F01a–F01f | Felvitel, lista és adatlap | `components/DeviceForm.js`, `DeviceList.js`, `DeviceDetails.js` |
| F02, F07, F14 | Keresés, státusz- és modellgeneráció-szűrés, visszatérés a listához | `app/api/devices/route.js`, `components/DeviceList.js`, `DeviceTable.js` |
| F03a–F03c, F05 | Állapot, hívószámok, módosítási előzmények | `app/api/devices/[id]/route.js`, `lib/device-history.js`, `components/DeviceStatusBadges.js` |
| F06 | Azonosítók ellenőrzése | `lib/validation.js`, `lib/device-duplicates.js` |
| F11 | Telefonok és laptopok Excel-importja | `app/api/devices/import/route.js`, `app/api/assets/import/route.js` |
| F12, F13 | Törlés és jogosultságok | `app/api/devices/[id]/route.js`, `lib/auth.js` |

A telefoncsere zárolási lépése az `app/api/devices/[id]/replacement/route.js` fájlban található. Az F04 és F08–F10 tervezett követelmények.

## Helyi indítás

1. Telepíts Node.js 24-et vagy 26-ot és npm-et. Hozz létre egy üres, elkülönített tesztadatbázist.
2. SQL Server esetén az új adatbázist kiválasztva futtasd a `database/schema.mssql.sql` fájlt az SQL Server Management Studióban. A helyi MySQL-változathoz a `database/schema.sql` használható. Ez az `inventory_management` adatbázist hozza létre. A két szkript közül csak az egyiket futtasd.
3. A projekt gyökerében hozz létre egy `.env.local` fájlt. Az alábbi SQL Server-mintában a felhasználónevet, jelszót és adatbázisnevet a saját helyi tesztkörnyezetedhez igazítsd. MySQL esetén a megfelelő értékek `mysql`, `3306` és `inventory_management`.

```dotenv
DB_DIALECT=mssql
DB_HOST=localhost
DB_PORT=1433
DB_NAME=inventory_demo
DB_USER=
DB_PASSWORD=
```

4. Futtasd a következő parancsokat a tároló gyökerében.

```sh
npm ci
npm test
npm run build
npm run dev -- --hostname 127.0.0.1
```

5. Nyisd meg a [helyi alkalmazást](http://127.0.0.1:3000). Üres felhasználói tábla esetén az első adminisztrátori fiók létrehozása következik. A próbához használj fiktív adatokat. A bejelentkezett adminisztrátor mindkét listában a **Hozzáadás** gombbal tud új eszközt rögzíteni.

## Ellenőrzés és korlátok

- Az `npm test` az IPEI beviteli formáját, az IPEI nélküli laptopot és az ismeretlen típus elutasítását vizsgálja. Adatbázis ehhez nem szükséges. Az IPEI ellenőrző karakterét a program nem számítja újra.
- A telefonimport az első munkalapot olvassa. A szükséges fejlécek például **Név**, **Gyári szám**, **IPEI**, **Státusz**. Az azonosítókat szövegként tárold.
- A laptopimporthoz például a **Laptops in USE** lapnév és a **Product**, **S/N**, **Brand**, **Model**, **Status** oszlopok használhatók. A kiosztási blokk sorrendje helyszín, kiadási dátum, majd **Name issued to**. Az utolsó kitöltött név és a státusz egyezését import előtt ellenőrizni kell, mert a **DATE Return** önmagában nem törli a hozzárendelést.
- A Törlés az aktív listából és a keresésből veszi ki az eszközt. Az adatbázisban az `archived_at` mező jelzi a törlés időpontját, így az azonosítók foglaltak maradnak.
- A mellékelt MySQL-sémában a gyári szám és az IPEI lehet NULL, hogy több IPEI nélküli laptop is rögzíthető legyen. Ez eltér a dolgozatban ismertetett korábbi MySQL-alapsémától. A referencia az SQL Server.
- A bemutató helyi használatra készült. Kizárólag saját, megbízható tesztmunkafüzetet használj.
