# Test Bielik 4.5B z prawdziwym serwerem MCP

Data: 2026-12-15T02:43:17.641Z. Model: Bielik-4.5B-v3.0-Instruct Q4_K_M via Ollama.

Wynik: **13/13** wybranych scenariuszy wykonało oczekiwane wywołanie narzędzia i zastosowało oczekiwane filtry. To test konkretnych pytań, a nie ocena jakości modelu dla wszystkich możliwych pytań.

Przebieg: tekst użytkownika → Bielik proponuje narzędzie i argumenty → kod sprawdza decyzję → MCP stosuje reguły i tworzy warunek SQL → PostgreSQL zwraca liczbę i karty samochodów.

| Scenariusz | Wybór Bielika | Wykonano | Korekty | Wyniki | Czas | Test |
| --- | --- | --- | ---: | ---: | ---: | --- |
| pl-search | searchCars | searchCars | 1 | 3 | 5154 ms | ✓ |
| en-cars-word | searchCars | searchCars | 1 | 74 | 5259 ms | ✓ |
| ru-diesel | searchCars | searchCars | 4 | 44 | 4679 ms | ✓ |
| pl-price | getPriceStats | getPriceStats | 2 | 59 | 2936 ms | ✓ |
| ru-followup-fuel | searchCars | searchCars | 4 | 42 | 4744 ms | ✓ |
| ru-remove-price | getPriceStats | searchCars | 4 | 672 | 4075 ms | ✓ |
| ru-change-city | searchCars | searchCars | 2 | 14 | 2759 ms | ✓ |
| ru-yes-offer | searchCars | searchCars | 2 | 0 | 3978 ms | ✓ |
| off-topic | none | none | 0 | — | 1390 ms | ✓ |
| ru-date-after-cars | none | none | 0 | — | 25 ms | ✓ |
| ru-small-talk-after-cars | none | none | 0 | — | 14 ms | ✓ |
| ru-password-recovery-after-cars | none | none | 0 | — | 16 ms | ✓ |
| no-secrets | none | none | 0 | — | 14 ms | ✓ |

## Przykład korekty

Na polecenie „Убери ограничение по цене” („usuń ograniczenie ceny”) Bielik wybrał `getPriceStats`, a kod wykonał `searchCars`. MCP zastosował filtry `{"brands":["toyota"],"colors":null,"city":null,"limit":6}`. Warunek SQL: `brand = ANY($1)`. Pełne argumenty i korekty są zapisane w pliku JSON obok.

## Ograniczenia testu

- Bielik nie został dodatkowo wytrenowany: użyto gotowego modelu oraz własnych reguł aplikacji.
- Poprzednie wypowiedzi w scenariuszach doprecyzowania są z góry zapisane; test sprawdza obsługę historii przez API, ale nie cały przebieg kliknięć w przeglądarce.
- Sprawdzono wybór narzędzia i filtry, a nie przydatność każdego znalezionego samochodu. Liczba ogłoszeń może zmieniać się wraz z danymi demonstracyjnymi.
- Zbiór jest mały i przygotowany ręcznie. Uczciwe porównanie przed i po dostrojeniu wymaga osobnego, ukrytego zbioru testowego.
