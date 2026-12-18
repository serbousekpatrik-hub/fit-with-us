# Fit with Us

Klientská webová aplikace pro síť 10 obslužných fitek.

Klient se zaregistruje e-mailem a telefonem, recepce mu přiřadí členskou kartu,
kterou pípá při příchodu. V aplikaci vidí:

- **Obsazenost** svého fitka teď a obvyklý průběh dne po hodinách
- **Pobočky**: aktuální vytížení všech 10 fitek
- **Profil**: stav kreditu, pohyby na kreditu, členskou kartu, návštěvy, svoje údaje

## Technika

- Frontend: React + Vite, instalovatelný na plochu telefonu (PWA manifest)
- Backend: Supabase (Postgres, přihlašování, Row Level Security)
- `supabase/migrations/001_init.sql`: tabulky `gyms`, `profiles`, `member_cards`,
  `check_ins`, `credit_transactions`, pohled `my_credit`, funkce `gym_occupancy()` a `gym_hourly()`
- `supabase/migrations/002_seed_gyms.sql`: 10 poboček

Klient smí jen číst svoje data a měnit jméno, telefon a domovské fitko.
Karty, vstupy a kredit zapisuje recepce (zatím přes Supabase, později recepční aplikace).

## Spuštění

```bash
cp .env.example .env   # doplnit URL a publishable key ze Supabase
npm install
npm run dev
npm run build          # výstup v dist/
```
