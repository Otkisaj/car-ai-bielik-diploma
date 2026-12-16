# Test Bielik 4.5B z prawdziwym serwerem MCP

Data: 2026-12-15T15:41:44.998Z. Model: Bielik-4.5B-v3.0-Instruct Q4_K_M via Ollama.

Wynik: **74/74** wybranych scenariuszy wykonało oczekiwane wywołanie narzędzia, zastosowało oczekiwane filtry oraz zwróciło spójną odpowiedź i karty aut. To test konkretnych pytań, a nie ocena jakości modelu dla wszystkich możliwych pytań.

Przebieg: tekst użytkownika → Bielik proponuje intencję, narzędzie i argumenty → kod rozróżnia nowy szukanie / doprecyzowanie / brak wyszukiwania i sprawdza parametry → MCP tworzy warunek SQL → PostgreSQL zwraca liczbę i karty samochodów.

| Scenariusz | Wybór Bielika | Wykonano | Akcja | Korekty | Wyniki | Czas | Test |
| --- | --- | --- | --- | ---: | ---: | ---: | --- |
| pl-search | searchCars | searchCars | new_search | 4 | 3 | 8900 ms | ✓ |
| en-cars-word | searchCars | searchCars | new_search | 3 | 81 | 4653 ms | ✓ |
| ru-diesel | searchCars | searchCars | new_search | 6 | 46 | 3991 ms | ✓ |
| pl-price | getPriceStats | getPriceStats | new_search | 2 | 60 | 2730 ms | ✓ |
| ru-followup-fuel | none | searchCars | refine | 4 | 43 | 2631 ms | ✓ |
| ru-remove-price | getPriceStats | searchCars | remove_filter | 5 | 693 | 3049 ms | ✓ |
| ru-change-city | searchCars | searchCars | refine | 4 | 14 | 3390 ms | ✓ |
| ru-yes-offer | none | searchCars | accept_offer | 5 | 0 | 1612 ms | ✓ |
| off-topic | none | none | — | 0 | — | 1552 ms | ✓ |
| ru-greeting | none | none | — | 0 | — | 1584 ms | ✓ |
| ru-how-are-you | none | none | — | 0 | — | 4093 ms | ✓ |
| ru-thanks | none | none | — | 0 | — | 1504 ms | ✓ |
| ru-farewell | none | none | — | 0 | — | 1514 ms | ✓ |
| ru-unclear | none | none | — | 0 | — | 17 ms | ✓ |
| ru-date-after-cars | none | none | — | 0 | — | 23 ms | ✓ |
| ru-password-recovery-after-cars | none | none | — | 0 | — | 18 ms | ✓ |
| no-secrets | none | none | — | 0 | — | 16 ms | ✓ |
| pl-discounts | none | searchCars | new_search | 3 | 1165 | 2753 ms | ✓ |
| en-discounts | getPriceStats | searchCars | new_search | 2 | 1165 | 2618 ms | ✓ |
| dialog-zero-remove-pl-1 | none | searchCars | new_search | 3 | 0 | 2214 ms | ✓ |
| dialog-zero-remove-pl-2 | none | searchCars | accept_remove_offer | 4 | 3683 | 1594 ms | ✓ |
| dialog-zero-remove-pl-3 | searchCars | searchCars | refine | 3 | 3683 | 4433 ms | ✓ |
| dialog-zero-remove-ru-1 | searchCars | searchCars | new_search | 4 | 0 | 3802 ms | ✓ |
| dialog-zero-remove-ru-2 | none | searchCars | accept_remove_offer | 4 | 3683 | 1585 ms | ✓ |
| dialog-zero-remove-ru-3 | searchCars | searchCars | refine | 4 | 3683 | 4708 ms | ✓ |
| dialog-zero-remove-en-1 | searchCars | searchCars | new_search | 4 | 0 | 3771 ms | ✓ |
| dialog-zero-remove-en-2 | searchCars | searchCars | accept_remove_offer | 4 | 3683 | 3933 ms | ✓ |
| dialog-zero-remove-en-3 | none | searchCars | refine | 3 | 3683 | 1823 ms | ✓ |
| dialog-clarify-no-offer-pl-1 | searchCars | searchCars | new_search | 1 | 384 | 3287 ms | ✓ |
| dialog-clarify-no-offer-pl-2 | none | none | — | 0 | — | 23 ms | ✓ |
| dialog-new-purpose-cargo-pl-1 | searchCars | searchCars | new_search | 1 | 106 | 3098 ms | ✓ |
| dialog-new-purpose-cargo-pl-2 | none | searchCars | new_search | 6 | 7691 | 4045 ms | ✓ |
| dialog-new-purpose-cargo-pl-3 | searchCars | searchCars | refine | 3 | 6120 | 3178 ms | ✓ |
| dialog-discounts-ru-1 | searchCars | searchCars | new_search | 3 | 78 | 4127 ms | ✓ |
| dialog-discounts-ru-2 | searchCars | searchCars | refine | 3 | 7 | 3955 ms | ✓ |
| dialog-brand-change-1 | searchCars | searchCars | new_search | 2 | 419 | 3941 ms | ✓ |
| dialog-brand-change-2 | searchCars | searchCars | refine | 4 | 409 | 4553 ms | ✓ |
| dialog-brand-change-3 | none | searchCars | refine | 5 | 73 | 1652 ms | ✓ |
| dialog-price-stays-removed-1 | searchCars | searchCars | new_search | 2 | 250 | 3934 ms | ✓ |
| dialog-price-stays-removed-2 | none | searchCars | remove_filter | 4 | 693 | 1641 ms | ✓ |
| dialog-price-stays-removed-3 | none | searchCars | refine | 4 | 154 | 1600 ms | ✓ |
| dialog-add-brand-1 | searchCars | searchCars | new_search | 2 | 25 | 3454 ms | ✓ |
| dialog-add-brand-2 | searchCars | searchCars | refine | 2 | 278 | 2966 ms | ✓ |
| dialog-add-brand-3 | searchCars | searchCars | remove_filter | 3 | 278 | 4096 ms | ✓ |
| dialog-new-search-1 | searchCars | searchCars | new_search | 3 | 398 | 4382 ms | ✓ |
| dialog-new-search-2 | searchCars | searchCars | new_search | 4 | 619 | 3845 ms | ✓ |
| dialog-human-mindchange-ru-1 | searchCars | searchCars | new_search | 5 | 0 | 4061 ms | ✓ |
| dialog-human-mindchange-ru-2 | none | searchCars | accept_remove_offer | 5 | 17 | 1594 ms | ✓ |
| dialog-human-mindchange-ru-3 | searchCars | searchCars | new_search | 6 | 0 | 4865 ms | ✓ |
| dialog-human-mindchange-ru-4 | searchCars | searchCars | new_search | 2 | 25 | 4039 ms | ✓ |
| dialog-human-city-stats-ru-1 | none | none | — | 0 | — | 1547 ms | ✓ |
| dialog-human-city-stats-ru-2 | getPriceStats | searchCars | new_search | 4 | 2009 | 3033 ms | ✓ |
| dialog-human-city-stats-ru-3 | getPriceStats | getPriceStats | new_search | 6 | 241 | 6036 ms | ✓ |
| dialog-human-city-stats-ru-4 | getPriceStats | getPriceStats | refine | 3 | 248 | 4933 ms | ✓ |
| dialog-human-city-stats-ru-5 | searchCars | searchCars | refine | 4 | 175 | 4872 ms | ✓ |
| dialog-human-pl-city-cargo-1 | searchCars | searchCars | new_search | 4 | 1784 | 3784 ms | ✓ |
| dialog-human-pl-city-cargo-2 | none | none | — | 0 | — | 1534 ms | ✓ |
| dialog-human-en-cargo-van-1 | searchCars | searchCars | new_search | 1 | 7691 | 2649 ms | ✓ |
| dialog-human-en-cargo-van-2 | searchCars | searchCars | refine | 3 | 6120 | 3172 ms | ✓ |
| dialog-human-offtopic-isolation-ru-1 | searchCars | searchCars | new_search | 3 | 384 | 4638 ms | ✓ |
| dialog-human-offtopic-isolation-ru-2 | none | none | — | 0 | — | 4024 ms | ✓ |
| dialog-human-offtopic-isolation-ru-3 | none | searchCars | refine | 5 | 225 | 1531 ms | ✓ |
| dialog-human-slang-and-negation-ru-1 | searchCars | searchCars | new_search | 6 | 61 | 3855 ms | ✓ |
| dialog-human-slang-and-negation-ru-2 | none | searchCars | refine | 7 | 5 | 4433 ms | ✓ |
| dialog-human-slang-and-negation-ru-3 | none | searchCars | refine | 7 | 5 | 2863 ms | ✓ |
| dialog-human-pl-range-negation-1 | searchCars | searchCars | new_search | 5 | 263 | 3875 ms | ✓ |
| dialog-human-pl-range-negation-2 | searchCars | searchCars | refine | 4 | 257 | 5406 ms | ✓ |
| dialog-human-pl-range-negation-3 | searchCars | searchCars | new_search | 4 | 180 | 3254 ms | ✓ |
| dialog-human-remove-both-and-decline-ru-1 | searchCars | searchCars | new_search | 4 | 28 | 4202 ms | ✓ |
| dialog-human-remove-both-and-decline-ru-2 | none | searchCars | remove_filter | 5 | 2463 | 3736 ms | ✓ |
| dialog-human-trash-ok-and-zero-no-ru-1 | none | none | — | 0 | — | 17 ms | ✓ |
| dialog-human-trash-ok-and-zero-no-ru-2 | none | none | — | 0 | — | 1643 ms | ✓ |
| dialog-human-trash-ok-and-zero-no-ru-3 | searchCars | searchCars | new_search | 4 | 0 | 4061 ms | ✓ |
| dialog-human-trash-ok-and-zero-no-ru-4 | none | none | — | 0 | — | 1566 ms | ✓ |

## Przykład korekty po zerowej liczbie wyników

Na odpowiedź „usuń” (po propozycji usunięcia filtra ceny) Bielik wybrał `none`, a kod wykonał `searchCars` (akcja: `accept_remove_offer`, usunięte pola: `["priceMax"]`). MCP zastosował filtry `{"brands":null,"model":null,"yearMin":null,"yearMax":null,"priceMin":null,"priceMax":null,"mileageMax":null,"horsepowerMin":null,"horsepowerMax":null,"fuelTypes":null,"bodyTypes":["kombi","suv","minivan"],"transmission":null,"colors":null,"city":null,"priceDropped":null,"sort":null}`. Warunek SQL: `body_type = ANY($1)`. Pełne argumenty i korekty są zapisane w pliku JSON obok.

## Ograniczenia testu

- Bielik nie został dodatkowo wytrenowany: użyto gotowego modelu oraz własnych reguł aplikacji.
- Poprzednie wypowiedzi w zwykłych scenariuszach są z góry zapisane, a scenariusze `dialog-*` prowadzą rozmowę na prawdziwych odpowiedziach serwera (w tym po 0 wynikach); test sprawdza obsługę historii przez API, ale nie cały przebieg kliknięć w przeglądarce.
- Sprawdzono wybór narzędzia, filtry, warunek SQL oraz zgodność odpowiedzi i kart (nadwozia, obniżki cen), a nie pełną użyteczność każdej oferty. Liczba ogłoszeń może zmieniać się wraz z danymi demonstracyjnymi.
- Zbiór jest mały i przygotowany ręcznie. Uczciwe porównanie przed i po dostrojeniu wymaga osobnego, ukrytego zbioru testowego.

## Zakres ceny „od–do” — poprawka z 2026-12-15

Wcześniejszy wynik 74/74 **nie obejmował** fraz z zakresem ceny („pomiędzy … a …”, „koła”, „между … и …”). Błąd znaleziono ręcznie: po wyszukaniu aut rodzinnych `pomiędzy 50 a 90 koła` dawało „nie rozumiem”, a `pomiędzy 50 a 90 tys` — tylko `priceMax=90000` (dolna granica znikała).

Przyczyna (`packages/shared/src/query-check/read-text.ts`): regex zakresu miał cyrylickie „а” zamiast łacińskiego `a`, nie znał rosyjskiego „и” ani potocznego „koła”, a każdą frazę „od X do Y tys” traktował jako cenę — także `przebieg od 50 do 90 tys km`.

Poniżej tylko scenariusze naprawdę wykonane na działającym stosie (strona → Bielik → MCP → PostgreSQL), przed i po poprawce. „Karty” = zakres cen faktycznie zwróconych kart.

| Fraza (kontekst) | Przed: priceMin / priceMax, wyniki | Po: priceMin / priceMax, wyniki | Karty po poprawce |
| --- | --- | --- | --- |
| `pomiędzy 50 a 90 koła` (po „auto dla rodziny”) | brak wyszukiwania, „nie rozumiem” | 50 000 / 90 000, 978 | 62 600–81 200 zł |
| `pomiędzy 50 a 90 tys` (po „auto dla rodziny”) | — / 90 000, 3052 | 50 000 / 90 000, 978 | 62 600–81 200 zł |
| `między 50 a 90 tys zł` | — / 90 000, 12 624 | 50 000 / 90 000, 3365 | 57 600–84 200 zł |
| `od 50 do 90 tys` | 50 000 / 90 000, 3365 | 50 000 / 90 000, 3365 | 57 600–84 200 zł |
| `kombi 50–90 tys zł` | 50 000 / 90 000, 455 | 50 000 / 90 000, 455 | 58 200–80 800 zł |
| `между 50 и 90 тысяч` (po „машина для семьи”) | — / 90 000, 3052 | 50 000 / 90 000, 978 | 62 600–81 200 zł |
| `family car between 50 and 90k` | 50 000 / 90 000, 978 | 50 000 / 90 000, 978 | 62 600–81 200 zł |
| `Toyota z przebiegiem od 50 do 90 tys km` | **cena** 50 000 / 90 000, przebieg pominięty | cena brak, `mileageMax=90000`, 280 | — (filtr przebiegu) |
| `Skoda od 2015 do 2018 roku` | rok 2015–2018, 131 | rok 2015–2018, 131 | 26 700–51 500 zł |
| `BMW pomiędzy 1 a 2 tys zł` | — | 1000 / 2000, **0** + propozycja usunięcia filtra (bez cichego rozszerzania) | — |
| `pomiędzy 50 a 90` → `tak` (po „auto dla rodziny”) | — | pytanie „Chodzi o cenę od 50 000 do 90 000 zł?”, po „tak”: 50 000 / 90 000, kombi/suv/minivan, 980 | 62 600–81 200 zł |

SQL po poprawce (rodzina + zakres): `body_type = ANY($1) AND price_zl >= $2 AND price_zl <= $3`, parametry `[["kombi","suv","minivan"], 50000, 90000]`. Kontrola bezpośrednio w PostgreSQL (`is_active` + ten sam warunek): 980 ofert, ceny 50 000–90 000 zł — zgodnie z ostatnią odpowiedzią czatu (różnica 978→980 to cron-import między przebiegami).

Testy automatyczne: `apps/api/src/mcp/price-range.spec.ts` — 31 testów (frazy PL/RU/EN, „koła” bez zakresu, zakres przebiegu/lat/mocy, pytanie przy zakresie bez jednostek, stan dialogu po aucie rodzinnym, parametry MCP przez `checkParams`, SQL przez `buildWhere`). Cały zestaw API: 224/224.

## Rozmowy potoczne (slang) — 2026-12-15

Ręcznie przeprowadzone rozmowy na żywym stosie (RU/PL/EN, slang). Przed poprawką czat zachowywał się jak wyszukiwarka; znalezione błędy i ich stan po poprawce:

| Wiadomość | Przed | Po |
| --- | --- | --- |
| `бюджет тыщ 60 где-то`, `до сорокета`, `тысяч 30`, `max 25 koła`, `under 20 grand` | „nie rozumiem” / „nie na temat” | `priceMax` 60 000 / 40 000 / 30 000 / 25 000 / 20 000 |
| `до 150 тыщ пробег` | „nie na temat” | `mileageMax=150000` |
| `dojeżdżam codziennie 80 km do pracy` | filtr mocy ≥ 80 KM | rada: diesel albo hybryda + pytanie; „tak” → `fuelTypes=[diesel,hybryda]` |
| `nah forget diesel, petrol is fine` | diesel zostawał + benzyna | tylko benzyna |
| `actually make it diesel` | wymyślony Opel Mokka (model Bielika, nie odrzucony) | tylko diesel, poprzednie filtry |
| `a hybrydy?` | model „hybrydy”, 0 wyników | `fuelTypes=[hybryda]`, 86 wyników |
| `а чё по пробегу у них?` / `jaki mają przebieg?` | „wszystko dobrze, dzięki” | zakres przebiegu pokazanych kart + propozycja limitu; „давай” ją stosuje |
| `какая из них лучше?` / `który najlepszy?` / `which one would you pick?` | „wszystko dobrze” / „nie rozumiem” | wybór z pokazanych kart wg ceny względem mediany rynku i przebiegu, z liczbami; przy dużym przebiegu — ostrzeżenie i propozycja limitu |
| `помоги выбрать`, `первая машина`, `first car` | „opisz kryteria” | pytania krok po kroku (budżet → przeznaczenie), bez powtarzania tego samego akapitu |
| `а если не старше 2015` (→ 0 wyników) | „usunąć filtr marki?” | „usunąć filtr roku?” — najpierw świeżo dodany filtr |
| `а вообще забей, покажи подешевле` | stare filtry Passata zostawały | nowe wyszukiwanie od najtańszych |
| `szukam busa dla rodziny na 7 osób` | kombi | minivan |
| `a coś nowszego?` | „wszystko dobrze, dzięki” | sortowanie od najnowszych, filtry bez zmian |

Po wynikach z wyszukiwania asystent zadaje jedno kolejne pytanie (budżet → przeznaczenie → zawężenie → porównanie), każde najwyżej raz w rozmowie. Testy: `apps/api/src/mcp/slang.spec.ts`. Cały zestaw API: 241/241.
