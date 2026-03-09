# WhatsApp Bot (Baileys)

Service Node.js sederhana untuk kirim pesan WhatsApp via Baileys, cocok dipanggil dari Laravel (`paspos-api`).

## 1) Install

```bash
npm install
cp .env.example .env
```

## 2) Jalankan lokal

```bash
npm run start
```

Saat pertama kali jalan, QR akan tampil di terminal. Scan dari WhatsApp di HP:
- WhatsApp → Perangkat tertaut → Tautkan perangkat.

Session login disimpan di folder `auth_info_baileys/`.

## 3) Endpoint

### Health check

`GET /health`

### Kirim pesan

`POST /send-message`

Headers:
- `Content-Type: application/json`
- `x-api-key: <BOT_API_KEY>` (wajib jika `BOT_API_KEY` diisi)

Body:

```json
{
  "number": "628123456789",
  "message": "Kode OTP Anda: 123456"
}
```

## 4) Integrasi dari Laravel

Contoh pemanggilan dari Laravel:

```php
use Illuminate\Support\Facades\Http;

Http::withHeaders([
    'x-api-key' => config('services.whatsapp.bot_api_key'),
])->post(config('services.whatsapp.bot_url').'/send-message', [
    'number' => '628123456789',
    'message' => 'Kode OTP Anda: 123456',
]);
```

## 5) Jalankan dengan PM2 (VPS)

```bash
npm install -g pm2
pm2 start ecosystem.config.cjs
pm2 save
pm2 startup
```

## Catatan penting

- Hindari blasting pesan cepat untuk mengurangi risiko ban.
- Gunakan nomor WhatsApp yang memang dipakai normal.
- Pantau log PM2 secara berkala.
