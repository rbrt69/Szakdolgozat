# Szakdolgozat

SQL-alapú készletnyilvántartó rendszer

## Helyi indítás

1. Telepítsd a Node.js 24-es vagy 26-os verzióját az npm-mel együtt.
2. SQL Serveren egy üres tesztadatbázisban futtasd a `database/schema.mssql.sql` szkriptet. MySQL esetén a `database/schema.sql` szkriptet használd.
3. A projekt gyökerében hozd létre a `.env.local` fájlt a helyi adatbázis beállításaival. A szükséges változók `DB_DIALECT` (`mssql` vagy `mysql`), `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER` és `DB_PASSWORD`.
4. Futtasd az `npm ci`, majd az `npm run dev -- --hostname 127.0.0.1` parancsot.
5. Nyisd meg az [alkalmazást](http://127.0.0.1:3000), és hozd létre az első adminisztrátori fiókot.

Az egységtesztek az `npm test` paranccsal futtathatók.
