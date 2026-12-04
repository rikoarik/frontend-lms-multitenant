# frontend-lms-multitenant

Website Dexotic Universal LMS dengan workspace multi-tenant. Repo ini berisi aplikasi web di `apps/web` dan design tokens bersama di `packages/design-tokens`.

## Menjalankan demo

Gunakan Node.js 22 atau lebih baru.

```sh
npm ci
npm run dev
```

Buka [localhost:3000](http://localhost:3000). Mode demo memakai data sintetis dan dapat dijalankan tanpa layanan eksternal.

## Build dan verifikasi

```sh
npm run verify
npm run build:demo
npm start
```

`npm run build:demo` menghasilkan build untuk pratinjau. `npm run build` menghasilkan build tanpa data demo. Koneksi API untuk mode live belum tersedia.
