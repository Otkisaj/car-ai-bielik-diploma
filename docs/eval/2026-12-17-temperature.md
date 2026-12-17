# Temperatura i prompt systemowy Bielika

Data: 2026-12-17. Model: hf.co/gaianet/Bielik-4.5B-v3.0-Instruct-GGUF:Q4_K_M. Skrypt: `apps/web/scripts/eval-temperature.ts`.
Dla temperatury > 0 każdy przypadek uruchomiono 3 razy (odpowiedzi są losowe). Dla t=0 wystarczy 1 raz — odpowiedź jest zawsze ta sama.

## Zadanie 1: ANALIZA (30 wiadomości po polsku)

„Wymyślone” = model wpisał filtr, którego klient nie podał. „Zgubione” = brak filtra, który klient podał.
Model wpisuje tylko markę, model i miasto — resztę odczytują reguły z tekstu.
„Doszło do wyszukiwania” = wymyślony filtr przeszedł przez reguły query-check i zmieniłby wyniki.

| Wariant | Próby | Poprawna intencja | Odpowiedzi z wymyślonym filtrem | Doszło do wyszukiwania | Zgubione filtry | Średni czas |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| bez promptu systemowego, t=0 | 30 | 28 (93%) | 5 (17%) | 0 | 2 | 972 ms |
| z promptem, t=0 | 30 | 29 (97%) | 5 (17%) | 0 | 2 | 1067 ms |
| z promptem, t=0.2 | 90 | 86 (96%) | 17 (19%) | 0 | 5 | 1045 ms |
| z promptem, t=0.4 | 90 | 86 (96%) | 21 (23%) | 0 | 4 | 1074 ms |
| z promptem, t=0.7 | 90 | 84 (93%) | 24 (27%) | 0 | 6 | 1120 ms |
| z promptem, t=1 | 90 | 85 (94%) | 27 (30%) | 0 | 3 | 1060 ms |

Przykłady wymyślonych filtrów:
- **bez promptu systemowego, t=0**: „Szukam kombi diesel do 40 tys. zł” → brands=["dacia"], city="Warszawa"; „elektryk do 70 tys” → brands=["audi"]; „volkswagen golf od 2012 do 2016” → city="nie podano"; „coś z mocą powyżej 150 koni” → model="nieznany", city="nieznany"; „terenówka na gaz” → brands=["tesla"]
- **z promptem, t=0**: „Szukam kombi diesel do 40 tys. zł” → brands=["volkswagen"], model="passat"; „szukam ropniaka po 2015 roku” → city="nie podano"; „hybryda do miasta, maksymalnie 100 tys km przebiegu” → brands=["hyundai","toyota","mazda","honda","volkswagen"], city="Warszawa"; „elektryk do 70 tys” → brands=["volkswagen","audi","skoda"], city="Warszawa"; „czy 30 tys za golfa to dobra cena?” → brands=["volkswagen"]
- **z promptem, t=0.2**: „Szukam kombi diesel do 40 tys. zł” → brands=["volkswagen"], model="tiguan"; „szukam ropniaka po 2015 roku” → city="nie podano"; „hybryda do miasta, maksymalnie 100 tys km przebiegu” → model="hybryda", city="miasto"; „elektryk do 70 tys” → brands=["volkswagen","audi","skoda"], city="Warszawa"; „coś z mocą powyżej 150 koni” → model="nieokreślony", city="nieokreślone"; „terenówka na gaz” → brands=["tesla"]
- **z promptem, t=0.4**: „Szukam kombi diesel do 40 tys. zł” → brands=["volkswagen"], model="passat"; „chcę jakąś furę do 20k” → city="nie podano"; „toyota corolla automat” → city="nie podano"; „szukam ropniaka po 2015 roku” → city="nie podano"; „hybryda do miasta, maksymalnie 100 tys km przebiegu” → brands=["hyundai","toyota","mazda","honda","volkswagen"], city="Warszawa"; „elektryk do 70 tys” → brands=["volkswagen","audi","skoda"]
- **z promptem, t=0.7**: „Szukam kombi diesel do 40 tys. zł” → brands=["mercedes-benz"], city="Poznań"; „hybryda do miasta, maksymalnie 100 tys km przebiegu” → brands=["hyundai"]; „elektryk do 70 tys” → brands=["mercedes-benz"]; „volkswagen golf od 2012 do 2016” → city="nieznane"; „terenówka na gaz” → brands=["opel"], model="dach"; „czy 30 tys za golfa to dobra cena?” → brands=["volkswagen"]
- **z promptem, t=1**: „Szukam kombi diesel do 40 tys. zł” → brands=["volkswagen"], model="touran", city="Warszawa"; „toyota corolla automat” → city="Warszawa"; „szukam ropniaka po 2015 roku” → city="nie podano"; „hybryda do miasta, maksymalnie 100 tys km przebiegu” → brands=["hyundai","toyota","mercedes-benz","volkswagen","volvo"]; „auta po obniżce” → city="Warszawa"; „elektryk do 70 tys” → brands=["audi"]

## Zadanie 2: PRZEPISANIE (12 gotowych odpowiedzi)

Sprawdzane są tylko odpowiedzi, które strona naprawdę daje Bielikowi do przepisania: wyniki wyszukiwania, brak wyników i mediana ceny.
Kod działa jak redaktor (editLiveReply): skreśla zdania ze zmienioną lub nową liczbą, nową oceną, nową marką, linkiem, pytaniem albo bez żadnego faktu z odpowiedzi programu.
„Przeszło” = po skreśleniach zostały główna liczba i nazwy aut, więc klient zobaczyłby wersję Bielika. Inaczej klient dostaje odpowiedź programu bez zmian.

| Wariant | Próby | Przeszło kontrolę | Skreślone zdania w przyjętych | Powody odrzucenia | Średni czas |
| --- | ---: | ---: | ---: | --- | ---: |
| bez promptu systemowego, t=0.3 | 36 | 23 (64%) | 73 | no_facts 5, empty 3, lost_number 2, ollama_error 2, new_number 1 | 2745 ms |
| z promptem, t=0 | 12 | 11 (92%) | 16 | lost_number 1 | 1474 ms |
| z promptem, t=0.2 | 36 | 32 (89%) | 46 | new_number 2, no_facts 1, lost_number 1 | 1494 ms |
| z promptem, t=0.4 | 36 | 32 (89%) | 44 | lost_number 3, forbidden_symbols 1 | 1401 ms |
| z promptem, t=0.7 | 36 | 26 (72%) | 37 | new_judgment 4, new_number 2, lost_number 2, no_facts 2 | 1488 ms |
| z promptem, t=1 | 36 | 29 (81%) | 48 | new_number 3, lost_number 3, no_facts 1 | 1565 ms |

Przykłady przyjętych odpowiedzi (to widzi klient):
- **bez promptu systemowego, t=0.3**:
  - „jeżdżę dużo w trasie, tak” → „Na podstawie dostępnych ofert (9333) mogę polecić modele z silnikami diesla i hybrydowymi.” (skreślono zdań: 5)
  - „szukam auta dla rodziny” → „Po przeanalizowaniu dostępnych ofert, znalazłem 4157 propozycji, w tym kombi, SUV-y i minivany.” (skreślono zdań: 4)
  - „tylko automat” → „727 samochodów spełnia Twoje kryteria: do 50 000 zł, kombi, SUV, minivan z automatyczną skrzynią biegów.” (skreślono zdań: 3)
- **z promptem, t=0**:
  - „pokaż bmw” → „Znalazłem dla Ciebie 772 oferty BMW.” (skreślono zdań: 3)
  - „jeżdżę dużo w trasie, tak” → „Znalazłem dla Ciebie 9333 oferty samochodów z dieslem lub hybrydą, które mogą Cię zainteresować.” (skreślono zdań: 2)
  - „szukam auta dla rodziny” → „Znalazłem dla Ciebie 4157 ofert aut rodzinnych w różnych segmentach: kombi, SUV-y i minivany.” (skreślono zdań: 2)
- **z promptem, t=0.2**:
  - „pokaż bmw” → „Znalazłem dla Ciebie 772 oferty BMW.” (skreślono zdań: 3)
  - „jeżdżę dużo w trasie, tak” → „Znalazłem dla Ciebie 9333 oferty samochodów z dieslem lub hybrydą, które mogą Cię zainteresować.” (skreślono zdań: 2)
  - „szukam auta dla rodziny” → „Znalazłem dla Ciebie 4157 ofert samochodów rodzinnych w różnych konfiguracjach.” (skreślono zdań: 2)
- **z promptem, t=0.4**:
  - „pokaż bmw” → „Znalazłem dla Ciebie 772 oferty BMW.” (skreślono zdań: 2)
  - „jeżdżę dużo w trasie, tak” → „W bazie mamy 9333 oferty samochodów z dieslem lub hybrydą, które dobrze sprawdzą się w długich trasach.” (skreślono zdań: 1)
  - „szukam auta dla rodziny” → „Znalazłem dla Ciebie 4157 ofert samochodów rodzinnych, w tym kombi, SUV-y i minivany.” (skreślono zdań: 1)
- **z promptem, t=0.7**:
  - „pokaż bmw” → „Znalazłem dla Ciebie 772 oferty BMW.” (skreślono zdań: 1)
  - „jeżdżę dużo w trasie, tak” → „Znalazłem dla Ciebie 9333 oferty samochodów z dieslem lub hybrydą.” (skreślono zdań: 1)
  - „szukam auta dla rodziny” → „Znalazłem dla Ciebie 4157 ofert samochodów rodzinnych.” (skreślono zdań: 1)
- **z promptem, t=1**:
  - „pokaż bmw” → „Znaleziono 772 oferty BMW.” (skreślono zdań: 1)
  - „szukam auta dla rodziny” → „Znalazłem dla Ciebie 4157 ofert aut rodzinnych, w tym kombi, SUV-y i minivany.” (skreślono zdań: 2)
  - „tylko automat” → „Znalazłem 727 ofert aut w Twoim przedziale cenowym (do 50 000 zł) – głównie kombi, SUV-y i minivany z automatem.” (skreślono zdań: 1)

Przykłady odrzuconych odpowiedzi:
- **bez promptu systemowego, t=0.3**:
  - lost_number:772 — „Dziękuję za zainteresowanie marką BMW. Na podstawie dostępnych ofert, mediana ceny dla samochodów BMW wynosi około 150 000 złotych. Jeśli szukasz konkretnego mo”
  - empty — „”
  - lost_number:772 — „Dziękuję za zainteresowanie marką BMW. Na podstawie dostępnych ofert, mediana ceny BMW wynosi około 150 000 złotych. Jeśli szukasz konkretnego modelu, mogę Ci p”
  - no_facts — „Dziękuję za zainteresowanie naszymi ofertami samochodów. Znaleźliśmy dla Ciebie 4157 ofert aut kombi, SUV-ów i minivanów, które mogą być idealne dla rodziny. Je”
  - no_facts — „Dziękuję za zainteresowanie naszymi ofertami. Znaleźliśmy dla Ciebie 727 aut w cenie do 50 000 zł, z czego większość to kombi, SUV-y, minivany i modele z automa”
  - no_facts — „Dziękuję za zainteresowanie Toyotą Yaris. Na podstawie danych z rynku, mediana ceny tego modelu wynosi około 17 400 zł, co oznacza, że większość ofert mieści si”
- **z promptem, t=0**:
  - lost_number:180 — „Niestety, w naszej bazie nie ma informacji o samochodach z napędem 4x4 w cenie do 30 000 zł, z silnikiem diesla i w kategorii SUV.”
- **z promptem, t=0.2**:
  - new_number:30 — „Niestety, w bazie nie ma informacji o samochodach z napędem 4x4 w cenie do 30 tysięcy złotych, z silnikiem diesla i w kategorii SUV.”
  - new_number:30 — „Niestety, w naszej bazie nie ma informacji o samochodach z napędem 4x4 w cenie do 30 tysięcy złotych, z silnikiem diesla i w kategorii SUV.”
  - no_facts — „Zrozumiałem, że szukasz nowszego samochodu. W naszej bazie mamy 727 ofert aut w cenie do 50 000 zł, z czego większość to kombi, SUV-y i minivany z automatyczną ”
  - lost_number:180 — „Niestety, w naszej bazie nie ma informacji o samochodach z napędem 4x4 w cenie do 30 000 zł, z silnikiem diesla i w kategorii SUV. Jeśli możesz nieco obniżyć kr”
- **z promptem, t=0.4**:
  - lost_number:180 — „Niestety, w naszej bazie nie ma informacji o samochodach z napędem 4x4 w cenie do 30 000 zł, z silnikiem diesla i w kategorii SUV. Jeśli szukasz innych opcji, m”
  - lost_number:180 — „Niestety, w naszej bazie nie ma informacji o samochodach z napędem 4x4 w cenie do 30 000 zł, z silnikiem diesla i w kategorii SUV.”
  - forbidden_symbols — „Znaleźliśmy 169 ofert w cenie do 40 000 zł, z sedanami w czarnym kolorze. "Mediana" ceny tych aut to około 25 000 zł. „Szukaj dalej”?”
  - lost_number:180 — „Niestety, w naszej bazie nie ma informacji o samochodach z napędem 4x4 w cenie do 30 000 zł, z silnikiem diesla i w kategorii SUV.”
- **z promptem, t=0.7**:
  - new_number:35000 — „727 ofert w Twojej kategorii (do 50 000 zł, kombi, SUV, minivan, automat) ma najnowsze roczniki na pierwszym miejscu. "Mediana" ceny dla takich aut to około 35 ”
  - new_judgment:idealne — „Znalazłem dla Ciebie 9333 oferty samochodów z dieslem lub hybrydą, które mogą być idealne do długich tras. Mediana ceny wynosi około 25 000 zł, a średnia liczba”
  - new_judgment:polecam — „Szukasz auta dla rodziny, więc polecam sprawdzić kombi, SUV-y i minivany. Znaleziono 4157 ofert, z czego większość to właśnie te typy pojazdów. Mediana ceny dla”
  - lost_number:180 — „Niestety, w naszej bazie nie ma informacji o samochodach z napędem 4x4 w podanych przez Ciebie kryteriach (marka: brak, cena: do 30 000 zł, silnik: diesel, nadw”
  - no_facts — „Rozumiem, że szukasz nowszego samochodu. W bazie mamy 727 ofert aut w wieku do 5 lat, z automatyczną skrzynią biegów, w różnych nadwoziach: kombi, suv i minivan”
  - new_number:30 — „Znaleziono 3395 ofert, wszystkie z dieslem i poniżej 30 tysięcy złotych. Najmniejszy przebieg mają samochody z marki Fiat, Opel i Renault. Mediana przebiegu w t”
- **z promptem, t=1**:
  - new_number:120000 — „W bazie mamy 9333 oferty samochodów z silnikiem diesla i hybrydowym. "Median mediana" ceny takich aut w Twoim regionie wynosi około 120 000 zł. Sprawdź dostępne”
  - lost_number:180 — „Niestety, nie mamy informacji o napędzie 4x4 w tej bazie. Znaleziono 180 ofert w cenie do 30 tysięcy złotych, z dieslem i jako SUV-y.”
  - new_number:10 — „Znalazłem 169 ofert w Twoim budżecie, z czego 10 to czarne sedany. Mediana ceny to około 35 000 zł. Może znajdziesz coś idealnego?”
  - new_number:50 — „Znalazłem dla Ciebie 727 ofert samochodów z automatyczną skrzynią biegów, w cenie do 50 tysięcy złotych. 89% z nich to kombi, 11% SUV-y, a minivany stanowią poz”
  - no_facts — „Zrozumiałem, że szukasz nowszego samochodu. W bazie mamy aktualnie 727 ofert aut w cenie do 50 000 zł, z czego większość to kombi, SUV-y i minivany z automatycz”
  - lost_number:180 — „Niestety, w naszej bazie nie znaleźliśmy informacji o samochodach z napędem 4x4 w tej kategorii.”
