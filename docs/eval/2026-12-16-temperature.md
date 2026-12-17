# Temperatura i prompt systemowy Bielika

Data: 2026-12-16. Model: hf.co/gaianet/Bielik-4.5B-v3.0-Instruct-GGUF:Q4_K_M. Skrypt: `apps/web/scripts/eval-temperature.ts`.
Dla temperatury > 0 każdy przypadek uruchomiono 3 razy (odpowiedzi są losowe). Dla t=0 wystarczy 1 raz — odpowiedź jest zawsze ta sama.

## Zadanie 1: ANALIZA (30 wiadomości po polsku)

„Wymyślone” = model wpisał filtr, którego klient nie podał. „Zgubione” = brak filtra, który klient podał.
Model wpisuje tylko markę, model i miasto — resztę odczytują reguły z tekstu.
„Doszło do wyszukiwania” = wymyślony filtr przeszedł przez reguły query-check i zmieniłby wyniki.

| Wariant | Próby | Poprawna intencja | Odpowiedzi z wymyślonym filtrem | Doszło do wyszukiwania | Zgubione filtry | Średni czas |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| bez promptu systemowego, t=0 | 30 | 28 (93%) | 3 (10%) | 0 | 2 | 2220 ms |
| z promptem, t=0 | 30 | 28 (93%) | 6 (20%) | 0 | 5 | 3173 ms |

Przykłady wymyślonych filtrów:
- **bez promptu systemowego, t=0**: „Szukam kombi diesel do 40 tys. zł” → brands=["dacia"], model="dilectca", city="Warszawa"; „elektryk do 70 tys” → brands=["mercedes-benz"]; „volkswagen golf od 2012 do 2016” → city="nie podano"
- **z promptem, t=0**: „Szukam kombi diesel do 40 tys. zł” → brands=["volkswagen"], model="passat"; „hybryda do miasta, maksymalnie 100 tys km przebiegu” → model="hybryda"; „volkswagen golf od 2012 do 2016” → city="Gdańsk"; „coś z mocą powyżej 150 koni” → model="nieokreślony"; „terenówka na gaz” → brands=["tesla"]; „czy 30 tys za golfa to dobra cena?” → brands=["volkswagen"]

## Zadanie 2: PRZEPISANIE (12 gotowych odpowiedzi)

„Przeszło” = kod (checkLiveReply) nie znalazł zmienionych liczb, nowych ocen, marek ani zgubionych nazw aut, więc klient zobaczyłby wersję Bielika.

| Wariant | Próby | Przeszło kontrolę | Powody odrzucenia | Średni czas |
| --- | ---: | ---: | --- | ---: |


Przykłady odrzuconych odpowiedzi:

