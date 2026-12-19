# Vu UniVerse360 — Fresh PHP + MySQL Backend (Zero MongoDB)

This folder replaces MongoDB completely with a clean **PHP 8+ PDO + MySQL/MariaDB** API ready for **phpMyAdmin / XAMPP / WAMP / Hostinger / cPanel / Render Docker**.

## 1. Create the Fresh MySQL Database
- **Option A — phpMyAdmin:**
  1. Open phpMyAdmin.
  2. Click **Import** and upload `../database/vu_universe360_mysql.sql`.
- **Option B — CLI (auto-creates database + admin user):**
  ```bash
  cd php-api
  cp .env.example .env
  # Edit .env with your MySQL host, name, user, password, and a long JWT_SECRET
  php setup.php --admin-id="YOUR_ADMIN_ID" --password="YOUR_STRONG_PASSWORD" --email="admin@yourdomain.com" --name="System Admin"
  ```

## 2. Run Locally
```bash
cd php-api
php -S localhost:5001 router.php
```
Test:
- `GET http://localhost:5001/api/test` → `backend works!`
- `GET http://localhost:5001/api/system/health` → `{"status":"up","database":"connected","driver":"mysql-pdo"}`

## 3. Connect the React Frontend
Set `REACT_APP_API_URL` in `.env.production` (and Vercel Environment Variables) to your live PHP API URL, e.g.:
```env
REACT_APP_API_URL=https://your-php-api-domain.com
```
Then rebuild & deploy the React frontend.

## 4. Deploy `php-api/` to Production
- **Apache / cPanel / Hostinger:** Upload the contents of `php-api/` (`.htaccess` included) and your `.env` file, then import `database/vu_universe360_mysql.sql` in phpMyAdmin.
- **Render / Railway:** Deploy using `php-api/Dockerfile` and set `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASS`, `JWT_SECRET`, `CORS_ORIGINS` as environment variables.

## Security Notes
- Passwords are always hashed with `PASSWORD_BCRYPT`.
- No default/backdoor admin credentials are hardcoded.
- All SQL queries use PDO prepared statements.
