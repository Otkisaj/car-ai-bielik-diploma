# Temperatura i prompt systemowy Bielika

Data: 2026-12-17. Model: hf.co/gaianet/Bielik-4.5B-v3.0-Instruct-GGUF:Q4_K_M. Skrypt: `apps/web/scripts/eval-temperature.ts`.
Dla temperatury > 0 każdy przypadek uruchomiono 3 razy (odpowiedzi są losowe). Dla t=0 wystarczy 1 raz — odpowiedź jest zawsze ta sama.

## Zadanie 1: ANALIZA (30 wiadomości po polsku)

„Wymyślone” = model wpisał filtr, którego klient nie podał. „Zgubione” = brak filtra, który klient podał.
Model wpisuje tylko markę, model i miasto — resztę odczytują reguły z tekstu.
„Doszło do wyszukiwania” = wymyślony filtr przeszedł przez reguły query-check i zmieniłby wyniki.

| Wariant | Próby | Poprawna intencja | Odpowiedzi z wymyślonym filtrem | Doszło do wyszukiwania | Zgubione filtry | Średni czas |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |


Przykłady wymyślonych filtrów:


## Zadanie 2: PRZEPISANIE (12 gotowych odpowiedzi)

Sprawdzane są tylko odpowiedzi, które strona naprawdę daje Bielikowi do przepisania: wyniki wyszukiwania, brak wyników i mediana ceny.
Kod działa jak redaktor (editLiveReply): skreśla zdania ze zmienioną lub nową liczbą, nową oceną, nową marką, linkiem, pytaniem albo bez żadnego faktu z odpowiedzi programu.
„Przeszło” = po skreśleniach zostały główna liczba i nazwy aut, więc klient zobaczyłby wersję Bielika. Inaczej klient dostaje odpowiedź programu bez zmian.

| Wariant | Próby | Przeszło kontrolę | Skreślone zdania w przyjętych | Powody odrzucenia | Średni czas |
| --- | ---: | ---: | ---: | --- | ---: |
| bez promptu systemowego, t=0.3 | 36 | 22 (61%) | 68 | no_facts 6, lost_number 5, new_number 1, ollama_error 1, empty 1 | 2682 ms |
| z promptem, t=0 | 12 | 8 (67%) | 11 | lost_number 3, no_facts 1 | 1533 ms |
| z promptem, t=0.2 | 36 | 23 (64%) | 33 | lost_number 7, new_number 4, forbidden_symbols 1, no_facts 1 | 1426 ms |
| z promptem, t=0.4 | 36 | 23 (64%) | 35 | lost_number 8, new_judgment 2, new_number 2, no_facts 1 | 1414 ms |
| z promptem, t=0.7 | 36 | 24 (67%) | 32 | lost_number 6, new_number 2, no_facts 2, new_judgment 2 | 1515 ms |
| z promptem, t=1 | 36 | 26 (72%) | 41 | lost_number 3, new_number 3, no_facts 2, new_judgment 2 | 1597 ms |

Przykłady przyjętych odpowiedzi (to widzi klient):
- **bez promptu systemowego, t=0.3**:
  - „jeżdżę dużo w trasie, tak” → „Znaleźliśmy dla Ciebie 9333 oferty samochodów z silnikami diesla i hybrydowymi.” (skreślono zdań: 5)
  - „szukam auta dla rodziny” → „Znaleźliśmy 4157 ofert aut w różnych segmentach, takich jak kombi, SUV-y i minivany.” (skreślono zdań: 5)
  - „tylko automat” → „Znaleźliśmy 727 ofert samochodów w Twoim budżecie, które spełniają Twoje wymagania: do 50 000 zł, kombi, SUV, minivan i z automatyczną skrzynią biegów.” (skreślono zdań: 2)
- **z promptem, t=0**:
  - „pokaż bmw” → „Znalazłem 772 oferty BMW.” (skreślono zdań: 2)
  - „jeżdżę dużo w trasie, tak” → „Znalazłem dla Ciebie 9333 oferty samochodów z dieslem lub hybrydą, które mogą Cię zainteresować.” (skreślono zdań: 2)
  - „szukam auta dla rodziny” → „Znalazłem dla Ciebie 4157 ofert aut rodzinnych w różnych segmentach: kombi, SUV-y i minivany.” (skreślono zdań: 2)
- **z promptem, t=0.2**:
  - „pokaż bmw” → „Znalazłem dla Ciebie 772 oferty BMW.” (skreślono zdań: 2)
  - „jeżdżę dużo w trasie, tak” → „Znalazłem dla Ciebie 9333 oferty samochodów z dieslem lub hybrydą, które mogą Cię zainteresować.” (skreślono zdań: 2)
  - „szukam auta dla rodziny” → „Znalazłem dla Ciebie 4157 ofert samochodów rodzinnych w różnych konfiguracjach.” (skreślono zdań: 2)
- **z promptem, t=0.4**:
  - „pokaż bmw” → „Znalazłem dla Ciebie 772 oferty BMW.” (skreślono zdań: 1)
  - „szukam auta dla rodziny” → „Znalazłem dla Ciebie 4157 ofert samochodów rodzinnych.” (skreślono zdań: 3)
  - „tylko automat” → „Znalazłem 727 ofert aut w Twoim budżecie i preferencjach.” (skreślono zdań: 1)
- **z promptem, t=0.7**:
  - „pokaż bmw” → „Znalazłem dla Ciebie 772 oferty BMW.” (skreślono zdań: 1)
  - „szukam auta dla rodziny” → „Znalazłem dla Ciebie 4157 ofert aut rodzinnych!” (skreślono zdań: 2)
  - „tylko automat” → „Znalazłem dla Ciebie 727 ofert aut w cenie do 50 000 zł, z automatyczną skrzynią biegów i w różnych konfiguracjach nadwozia (kombi, suv, minivan).”
- **z promptem, t=1**:
  - „pokaż bmw” → „W bazie znaleźliśmy 772 ogłoszenia z BMW.” (skreślono zdań: 2)
  - „jeżdżę dużo w trasie, tak” → „Znalazłem dla Ciebie 9333 oferty aut z silnikami diesla lub hybrydowymi.” (skreślono zdań: 2)
  - „szukam auta dla rodziny” → „Znalazłem dla Ciebie 4157 ofert aut rodzinnych, w tym kombi, SUV-y i minivany.” (skreślono zdań: 1)

Przykłady odrzuconych odpowiedzi:
- **bez promptu systemowego, t=0.3**:
  - lost_number:772 — „Dziękuję za zainteresowanie marką BMW. Przeanalizowałem dostępne oferty i oto kilka informacji, które mogą Ci się przydać. BMW to synonim luksusu i doskonałej j”
  - new_number:kilka — „Jeśli szukasz nowszego samochodu w cenie do 50 000 złotych, z automatyczną skrzynią biegów i w wersji kombi, SUV-a lub minivana, to mamy kilka interesujących op”
  - no_facts — „Dziękuję za zainteresowanie naszymi ofertami. Wśród 3395 dostępnych samochodów, które spełniają Twoje kryteria (bez Volkswagen, do 30 000 zł, diesel, najmniejsz”
  - no_facts — „\n\nDziękuję za kontakt z nami. W poszukiwaniu sedana w czarnym kolorze do 40 000 zł znaleźliśmy 169 ofert.\n\nZnaleźliśmy kilka interesujących propozycji, w ty”
  - lost_number:213 — „Dziękuję za zainteresowanie Toyotą Yaris. Mediana ceny dla tego modelu wynosi 17 400 zł, ale warto sprawdzić aktualne oferty w salonach lub na stronach internet”
  - lost_number:772 — „Dziękuję za zainteresowanie marką BMW. Na rynku dostępnych jest aktualnie 772 oferty z modelami BMW. Jeśli szukasz konkretnego modelu, chętnie pomogę. W naszej ”
- **z promptem, t=0**:
  - no_facts — „Zrozumiałem, że szukasz nowszego samochodu. W naszej bazie mamy 727 ofert aut w cenie do 50 000 zł, z czego większość to kombi, SUV-y i minivany z automatyczną ”
  - lost_number:180 — „Niestety, w naszej bazie nie ma informacji o samochodach z napędem 4x4 w cenie do 30 000 zł, z silnikiem diesla i w kategorii SUV.”
  - lost_number:213 — „Cena Toyoty Yaris zwykle wynosi około 17 400 zł, ale warto sprawdzić ogłoszenia w Twoim mieście, bo ceny mogą się różnić.”
  - lost_number:15 — „W Krakowie znajdziesz używane Toyoty Yaris w cenie około 26 200 zł. Mediana rynkowa jest tu dość stabilna, więc masz szansę na dobre auto w rozsądnej cenie.”
- **z promptem, t=0.2**:
  - forbidden_symbols — „Ciekawi Cię nowsze auto? W bazie mamy 727 ofert w cenie do 50 000 zł, z czego większość to kombi, SUV-y i minivany z automatyczną skrzynią biegów. Najnowsze roc”
  - new_number:30 — „Niestety, w naszej bazie nie ma informacji o samochodach z napędem 4x4 w cenie do 30 tysięcy złotych, z silnikiem diesla i w nadwoziu SUV. Jeśli szukasz czegoś ”
  - lost_number:213 — „Mediana ceny używanej Toyot yaris wynosi 17 400 zł. To dobry punkt wyjścia do dalszych poszukiwań.”
  - lost_number:15 — „W Krakowie znajdziesz używane Toyoty Yaris w cenie około 26 200 zł. Mediana rynkowa dla tego modelu i rocznika jest dość stabilna.”
  - no_facts — „Zrozumiałem, że szukasz nowszego auta. W naszej bazie mamy 727 ofert samochodów w cenie do 50 000 zł, z czego większość to kombi, SUV-y i minivany z automatyczn”
  - new_number:150000 — „Znaleziono 3395 ofert samochodów, które spełniają Twoje kryteria: bez Volkswagena, do 30 000 zł, z silnikiem diesla i z najmniejszym przebiegiem na pierwszym mi”
- **z promptem, t=0.4**:
  - new_judgment:idealnie — „Znalazłem dla Ciebie 9333 oferty, głównie diesli i hybryd, które idealnie nadają się do długich tras.”
  - lost_number:180 — „Niestety, w bazie nie ma informacji o samochodach z napędem 4x4 w cenie do 30 000 zł, z dieslem i w kategorii SUV. Proponuję rozszerzyć kryteria wyszukiwania, n”
  - lost_number:213 — „Mediana ceny Toyoty Yaris wynosi 17 400 zł. To dobry wybór dla kogoś, kto szuka niezawodnego i ekonomicznego auta.”
  - lost_number:15 — „W Krakowie znajdziesz głównie Toyoty Yaris w cenie około 26 200 zł. Mediana cen podobnych aut jest w tym rejonie właśnie taka.”
  - lost_number:180 — „Niestety, w naszej bazie nie ma informacji o samochodach z napędem 4x4 w cenie do 30 000 zł, z silnikiem diesla i nadwoziem SUV. Jeśli masz inne preferencje, ch”
  - new_number:11 — „Znaleziono 169 ofert w cenie do 40 000 zł, z czego 11 to sedany w kolorze czarnym. Mediana ceny takich aut wynosi około 25 000 zł.”
- **z promptem, t=0.7**:
  - new_number:30000 — „Znalazłem dla Ciebie 9333 oferty w trasie, głównie z dieslem i hybrydą. "Mediana" ceny wynosi około 30 000 zł, a średnia rocznik to mniej więcej 10 lat. W bazie”
  - no_facts — „Zrozumiałem, że szukasz nowszego samochodu. W bazie mamy 727 ofert, w tym 417 kombi, 214 SUV-ów i 96 minivanów. Wszystkie z automatyczną skrzynią biegów, a najm”
  - lost_number:180 — „Niestety, w naszej bazie nie ma ofert z napędem 4x4 w kategorii SUV, w cenie do 30 000 zł i z silnikiem diesla.”
  - lost_number:15 — „W Krakowie znajdziesz często Toyotę Yaris w dobrej cenie. Mediana cen takich aut to około 26 200 zł.”
  - new_judgment:idealne — „Na podstawie Twojego zapytania znalazłem 9333 oferty samochodów z dieslem lub hybrydą, które będą idealne do długich podróży. Mediana ceny tych aut wynosi około”
  - no_facts — „Zrozumiałem Twoje zainteresowanie nowszymi modelami. W naszej bazie mamy 727 ofert, z których większość mieści się w Twoim budżecie 50 000 zł. Szukasz aut w róż”
- **z promptem, t=1**:
  - no_facts — „Zrozumiałem, że szukasz nowszego auta. W naszej bazie mamy 727 ofert w cenie do 50 000 zł, z których większość to kombi, SUV-y i minivany z automatyczną skrzyni”
  - lost_number:180 — „Niestety, w naszej bazie nie ma informacji o samochodach z napędem 4x4 w podanych przez Ciebie kryteriach.”
  - new_judgment:idealne — „Mediana ceny Toyoty Yaris wynosi 17 400 zł. "Yaris" to małe, zwinne autko, idealne na miasto i w krótsze trasy. –”
  - new_judgment:idealnego — „Znalazłem 9333 oferty dla Twojego idealnego samochodu. Większość z nich to diesle i hybrydy, idealne do długiej trasy. Mediana ceny wynosi około 40 000 zł, a śr”
  - new_number:30 — „Niestety, w naszej bazie nie ma informacji o samochodach z napędem 4x4 w kategorii SUV, w cenie do 30 tysięcy złotych i z dieslem.”
  - new_number:40 — „Znalazłem 169 ofert sedanów w czarnym kolorze do 40 tysięcy złotych. Mediana ceny tych aut wynosi około 25 000 zł.”
