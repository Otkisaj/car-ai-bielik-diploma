# CarSearch — architektura systemu

Dokument opisuje budowę systemu doboru samochodów z rynku wtórnego z asystentem AI.
Może służyć jako materiał do rozdziałów „Projekt systemu” i „Implementacja” pracy dyplomowej.

## 1. Komponenty

```mermaid
flowchart LR
  U[Użytkownik<br/>przeglądarka] -->|czat, HTTP| W[web<br/>Next.js 16 + React]
  W -->|wiadomość + obecne filtry| L[(Ollama<br/>Bielik 4.5B)]
  L -->|"JSON: narzędzie + argumenty"| W
  W -->|MCP: searchCars / getPriceStats| A[api<br/>NestJS + MCP]
  A -->|SQL parametryzowany| D[(PostgreSQL)]
  C[Harmonogram cron<br/>IngestService] -->|nowe ogłoszenia / sprzedane| D
  A --- C
```

| Komponent | Technologia | Odpowiedzialność |
| --- | --- | --- |
| `apps/web` | Next.js 16, React 19, TypeScript, AI SDK, TanStack Query, Tailwind | interfejs czatu, karty pojazdów, BFF (server actions), pętla tool calling |
| `apps/api` | NestJS 11, `pg` (bez ORM) | REST API: wyszukiwanie, statystyki cen, sesje, czaty, metryki, cron |
| `apps/api/src/mcp/` | MCP SDK | dwa narzędzia tylko do odczytu, klucz dostępu, sprawdzenie parametrów, log wywołań |
| Ollama | Bielik 4.5B v3.0 Instruct, Q4_K_M | główny model czatu, działa lokalnie; model gotowy, bez dostrajania |
| Groq / OpenAI / Mistral | opcjonalnie, przez `.env` | modele w chmurze z natywnym tool calling |
| `packages/shared` | zod | wspólne schematy DTO, katalog marek/modeli, mapowanie parametrów LLM → filtr SQL |
| PostgreSQL 17 | — | ogłoszenia, użytkownicy (w tym goście), czaty, wiadomości, dziennik zapytań AI |
| Docker Compose | — | `postgres` → `api-seed` (jednorazowo) → `api` → `web`; profil `local-ai` uruchamia Ollama |

## 2. Przepływ zapytania (tool calling)

```mermaid
sequenceDiagram
  participant U as Użytkownik
  participant W as web (Next.js)
  participant M as Bielik (Ollama)
  participant S as MCP (w API)
  participant DB as PostgreSQL
  U->>W: „Szukam kombi diesel do 40 tys. zł”
  W->>W: dialogContext(): nowa wiadomość, filtry ostatniego wyszukiwania, ostatnie pytanie asystenta
  W->>M: prompt + schemat JSON odpowiedzi
  M-->>W: JSON {tool: searchCars, arguments: {bodyTypes:[kombi], fuelTypes:[diesel], priceMax:40000}}
  W->>W: decideTool(): ostateczny wybór narzędzia
  W->>S: tools/call searchCars {parametry, tekst, previous, offer}
  S->>S: walidacja i reguły applyQueryRules()
  S->>S: toCarWhere() + buildWhere()
  S->>DB: SELECT … WHERE is_active AND … (parametry $1..$n)
  DB-->>S: wiersze + mediana rynkowa
  S-->>W: PaginatedCars + appliedParams
  W->>W: odpowiedź z szablonu w języku interfejsu
  W-->>U: tekst + karty pojazdów
  W->>S: POST /analytics/requests (trasa: narzędzia, czasy, tokeny)
```

Kluczowe decyzje:

1. **Płaski schemat parametrów narzędzia** (`CarSearchParamsSchema`) zamiast przekazywania modelowi
   operatorów SQL. Wartości tekstowe są enumami z katalogu (marki, paliwo, nadwozie, kolory),
   więc model nie musi „zgadywać” polskich słów, a mniejsze modele rzadziej się mylą.
2. **Filtr SQL buduje kod, nie model.** `toCarWhere()` + `buildWhere()` generują zapytanie
   parametryzowane wyłącznie po polach z białej listy — ochrona przed SQL injection i halucynacjami.
3. **Pusty wynik.** Przy `totalDocs = 0` serwer liczy, który filtr najbardziej ogranicza wynik, a asystent
   proponuje jego usunięcie. Odpowiedź „tak” usuwa ten filtr.
4. **Język odpowiedzi** pochodzi z wybranego języka interfejsu; tekst odpowiedzi składa kod, nie model.
5. **Model.** `.env.example` ustawia `AI_PROVIDER=ollama` i Bielika. Bielik nie obsługuje tool calling w Ollama,
   więc zwraca JSON zgodny ze schematem, a narzędzie wywołuje aplikacja (`bielik-chat.ts`). Model nie był dostrajany.
   Modele z tool calling (Groq, OpenAI, Mistral, Qwen3) działają przez `chat.ts`.
6. **Kontrola MCP.** Serwer porównuje parametry z tekstem użytkownika i poprawia je, gdy mały model się pomyli. Wynik zawiera `appliedParams`, więc karty, dalsze strony i zapisany filtr używają tych samych warunków.

7. **Stan rozmowy.** Stanem są filtry ostatniego udanego wyszukiwania. Dla każdego pola obowiązuje kolejność:
   wartość z nowej wiadomości → prośba o usunięcie → wartość z poprzedniego wyszukiwania → brak filtra.
   Wartości wymyślone przez model nie trafiają do zapytania (`packages/shared/src/query-check/dialog.ts`, `apply-rules.ts`).

## 3. Model danych

```mermaid
erDiagram
  users ||--o{ chats : ma
  users ||--o{ messages : pisze
  chats ||--o{ messages : zawiera
  users ||--o{ ai_requests : generuje
  users {
    serial id PK
    text email UK
    text password "bcrypt"
    text role "admin | user"
    bool is_guest
    bool email_verified
  }
  cars {
    serial id PK
    text car_id UK
    text name
    int price_zl
    int year
    int mileage_km
    text brand
    text model
    text fuel_type
    text body_type
    text transmission
    int horsepower
    int engine_volume_cm3
    text color
    text city
    timestamptz published_at
    bool is_active
    text generation "np. VII, F30"
    text version "np. 1.6 TDI, 320d"
    text trim_level "np. Comfortline"
  }
  chats {
    serial id PK
    int user_id FK
    text title
    timestamptz updated_at
  }
  messages {
    serial id PK
    int chat_id FK
    text role "user | assistant"
    jsonb parts "tekst + wyniki narzędzi"
    int order
  }
  ai_requests {
    serial id PK
    int user_id FK
    text model
    text language
    jsonb tools "trasa wywołań"
    int total_ms
    int input_tokens
    int output_tokens
    text error
  }
```

Indeksy: `cars(brand)`, `cars(model)`, `cars(price_zl)`, `cars(brand, model, year)` (mediana rynkowa),
`cars(is_active, published_at)`, `messages(chat_id, order)`, `ai_requests(created_at)`.
Schemat tworzony jest idempotentnym DDL przy starcie API (`CREATE … IF NOT EXISTS`, `ALTER … ADD COLUMN IF NOT EXISTS`).

## 4. Dane syntetyczne kalibrowane na danych otwartych

Zgodnie z ograniczeniami prawnymi system **nie pobiera danych z serwisów ogłoszeniowych** (otomoto itp.).
Każde ogłoszenie jest wygenerowane, ale z trzech legalnych źródeł:

| Warstwa | Źródło | Plik |
|---|---|---|
| Marki, modele, nadwozia, cena nowego | katalog własny | `packages/shared/src/catalog.ts` |
| Generacje (lata produkcji), silniki (oznaczenie, cm³, KM), wersje wyposażenia | publicznie znane dane techniczne producentów | `packages/shared/src/variants.ts` |
| Częstość modeli, rozkład roczników, udział benzyna/diesel/elektryk, pojemności | **CEPiK — otwarte dane Ministerstwa Cyfryzacji** (api.cepik.gov.pl) | `apps/api/src/seed/cepik-calibration.ts` |

**Kalibracja CEPiK.** Skrypt `apps/api/scripts/cepik-fetch.mjs` pobiera próbkę rejestracji samochodów
osobowych z pochodzeniem „UŻYW.*” wg daty ostatniej rejestracji (przybliżenie transakcji na rynku wtórnym):
16 województw × 6 dni (20250312, 20250611, 20250910, 20251112, 20260211, 20260513), łącznie **62,670 pojazdów**. Rejestr nie zawiera
danych osobowych, VIN ani cen — zapisujemy tylko zagregowane liczności (`apps/api/data/cepik-sample.json`).
Skrypt `cepik-calibrate.mjs` dopasowuje wolny tekst modeli CEPiK („320D XDRIVE”, „TOYOTA COROLLA”,
„C 180 KOMPRESSOR”) do katalogu i zapisuje wagi. Seed działa bez internetu — wagi są w repozytorium.

Generator (`apps/api/src/seed/mock-car.ts`):

- model losowany proporcjonalnie do liczby rejestracji (spłaszczone potęgą 0,75 + minimalna waga,
  aby rzadkie modele — Tesla, Mustang — też występowały);
- rocznik — wg rozkładu roczników modelu w CEPiK, tylko w latach produkcji generacji;
- silnik — spośród silników dostępnych w danym roku; waga = udział paliwa modelu × udział podobnej
  pojemności (±100 cm³) w CEPiK; moc i pojemność wynikają z silnika;
- nazwa jak w prawdziwych ogłoszeniach: „Volkswagen Golf VII 1.6 TDI 115 KM Comfortline”;
- przebieg ≈ wiek × ~15 500 km (z rozrzutem);
- cena = cena nowego × 0,85 × 0,9^(wiek−1) × korekta za przebieg × korekta za moc
  (√(KM / mediana KM modelu), 0,75–1,5) × szum ±12%.

**Założenia jawne (ograniczenia CEPiK).** Rejestr nie odróżnia hybryd (zapisane jako benzyna) ani
instalacji LPG. Dlatego: udział hybryd wśród „benzynowych” — Toyota 55%, Honda 30%, pozostałe 10–20%;
LPG — 14% aut benzynowych starszych niż 5 lat.

Aktualizacja kalibracji: `pnpm --filter api cepik:fetch && pnpm --filter api cepik:calibrate`.
Interfejs `ListingSource` pozwala w przyszłości podmienić źródło ogłoszeń na legalne (API partnera, eksport dealera).

## 5. Harmonogram (cron)

`IngestService` (NestJS Schedule + `cron`):

| Zadanie | Domyślnie | Działanie |
| --- | --- | --- |
| `listings-ingest` | `*/15 * * * *` | dodaje `INGEST_BATCH` nowych ogłoszeń, oznacza `INGEST_DEACTIVATE` starszych jako sprzedane |
| `guest-cleanup` | `0 3 * * *` | usuwa nieaktywne sesje gości starsze niż 30 dni |

Ręczne uruchomienie importu: `POST /ingest/run` (administrator).

## 6. Sesje i historia dialogu

Konta użytkowników nie są wymagane (poza zakresem pracy): przy pierwszej wizycie tworzona jest
**sesja gościa** (`POST /auth/guest`, JWT w ciasteczku httpOnly na 7 dni). Historia rozmów jest
zapisywana w tabelach `chats`/`messages` — wiadomości przechowywane są w formacie AI SDK
(`parts` w `jsonb`), więc po ponownym otwarciu czatu odtwarzane są także karty pojazdów.
Rejestracja jest opcjonalna; rejestrujący się gość zachowuje swoją historię.

## 7. Ewaluacja

- `pnpm --filter web eval` — 22 zapytania (PL/RU/UA/EN, w tym nieprecyzyjne i spoza tematu);
  mierzy trafność wyboru narzędzia, poprawność wyodrębnionych filtrów, język odpowiedzi i opóźnienie.
  Raporty: `docs/eval/`.
- `/insights` — metryki z produkcyjnego dziennika `ai_requests`: p50/p95 czasu odpowiedzi,
  liczba wywołań narzędzi, odsetek pustych wyników, samokorekta, zużycie tokenów.
- Testy jednostkowe (`pnpm --filter api test`): translator SQL, generator danych, mapowanie parametrów.
