# Temperatura i prompt systemowy Bielika

Data: 2026-12-17. Model: hf.co/gaianet/Bielik-4.5B-v3.0-Instruct-GGUF:Q4_K_M. Skrypt: `apps/web/scripts/eval-temperature.ts`.
Dla temperatury > 0 każdy przypadek uruchomiono 3 razy (odpowiedzi są losowe). Dla t=0 wystarczy 1 raz — odpowiedź jest zawsze ta sama.

## Zadanie 1: ANALIZA (30 wiadomości po polsku)

„Wymyślone” = model wpisał filtr, którego klient nie podał. „Zgubione” = brak filtra, który klient podał.
Model wpisuje tylko markę, model i miasto — resztę odczytują reguły z tekstu.
„Doszło do wyszukiwania” = wymyślony filtr przeszedł przez reguły query-check i zmieniłby wyniki.

| Wariant | Próby | Poprawna intencja | Odpowiedzi z wymyślonym filtrem | Doszło do wyszukiwania | Zgubione filtry | Średni czas |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| bez promptu systemowego, t=0 | 30 | 28 (93%) | 4 (13%) | 0 | 2 | 999 ms |
| z promptem, t=0 | 30 | 29 (97%) | 8 (27%) | 0 | 3 | 1011 ms |
| z promptem, t=0.2 | 90 | 86 (96%) | 24 (27%) | 0 | 10 | 1129 ms |
| z promptem, t=0.4 | 90 | 84 (93%) | 25 (28%) | 0 | 8 | 1053 ms |
| z promptem, t=0.7 | 90 | 84 (93%) | 26 (29%) | 0 | 8 | 1104 ms |
| z promptem, t=1 | 90 | 85 (94%) | 26 (29%) | 0 | 8 | 1092 ms |

Przykłady wymyślonych filtrów:
- **bez promptu systemowego, t=0**: „Szukam kombi diesel do 40 tys. zł” → brands=["dacia"], model="dilectca", city="Warszawa"; „elektryk do 70 tys” → brands=["audi"]; „volkswagen golf od 2012 do 2016” → city="nie podano"; „terenówka na gaz” → brands=["tesla"]
- **z promptem, t=0**: „Szukam kombi diesel do 40 tys. zł” → brands=["volkswagen"], model="passat"; „szukam ropniaka po 2015 roku” → model="ropuniak"; „hybryda do miasta, maksymalnie 100 tys km przebiegu” → model="hybryda", city="miasto"; „elektryk do 70 tys” → brands=["volkswagen","audi","skoda"]; „volkswagen golf od 2012 do 2016” → city="Gdańsk"; „coś z mocą powyżej 150 koni” → model="nieokreślony"
- **z promptem, t=0.2**: „Szukam kombi diesel do 40 tys. zł” → brands=["volkswagen"], model="touran"; „suv do 45 tys” → brands=["mercedes-benz"], model="GLA"; „szukam ropniaka po 2015 roku” → model="ropuniak"; „hybryda do miasta, maksymalnie 100 tys km przebiegu” → model="hybryda", city="miasto"; „volkswagen golf od 2012 do 2016” → city="Gdańsk"; „coś z mocą powyżej 150 koni” → model="nieokreślony"
- **z promptem, t=0.4**: „Szukam kombi diesel do 40 tys. zł” → brands=["volkswagen"], model="passat"; „szukam ropniaka po 2015 roku” → city="nie podano"; „hybryda do miasta, maksymalnie 100 tys km przebiegu” → model="hybryda", city="miasto"; „elektryk do 70 tys” → brands=["volkswagen","audi","skoda"]; „volkswagen golf od 2012 do 2016” → city="nie podano"; „coś z mocą powyżej 150 koni” → model="nieokreślony", city="nieokreślone"
- **z promptem, t=0.7**: „Szukam kombi diesel do 40 tys. zł” → brands=["volkswagen","ford","opel","audi","skoda","volvo","renault","fiat","renault","ford","peugeot","mercedes-benz","honda","dacia","mazda","peugeot","dacia","nissan","honda","ford","mercedes-benz","mercedes-benz","mercedes-benz"], model="kombi", city="Gdańsk"; „toyota corolla automat” → city="Gdańsk"; „suv do 45 tys” → city="nieznane"; „szukam ropniaka po 2015 roku” → model="ropniak"; „hybryda do miasta, maksymalnie 100 tys km przebiegu” → model="hybryda"; „elektryk do 70 tys” → brands=["volkswagen"]
- **z promptem, t=1**: „Szukam kombi diesel do 40 tys. zł” → brands=["ford","toyota","opel"], city="Katowice"; „suv do 45 tys” → model="suv"; „szukam ropniaka po 2015 roku” → model="ropniak"; „hybryda do miasta, maksymalnie 100 tys km przebiegu” → model="hybryda", city="miasto"; „elektryk do 70 tys” → brands=["volkswagen"], city="Warszawa"; „volkswagen golf od 2012 do 2016” → city="Gdańsk"

## Zadanie 2: PRZEPISANIE (12 gotowych odpowiedzi)

Sprawdzane są tylko odpowiedzi, które strona naprawdę daje Bielikowi do przepisania: wyniki wyszukiwania, brak wyników i mediana ceny.
Kod działa jak redaktor (editLiveReply): skreśla zdania ze zmienioną lub nową liczbą, nową oceną, nową marką, linkiem, pytaniem albo bez żadnego faktu z odpowiedzi programu.
„Przeszło” = po skreśleniach zostały główna liczba i nazwy aut, więc klient zobaczyłby wersję Bielika. Inaczej klient dostaje odpowiedź programu bez zmian.

| Wariant | Próby | Przeszło kontrolę | Skreślone zdania w przyjętych | Powody odrzucenia | Średni czas |
| --- | ---: | ---: | ---: | --- | ---: |
| bez promptu systemowego, t=0.3 | 36 | 23 (64%) | 104 | lost_number 6, no_facts 4, new_judgment 3 | 3106 ms |
| z promptem, t=0 | 12 | 7 (58%) | 15 | forbidden_symbols 4, new_judgment 1 | 2502 ms |
| z promptem, t=0.2 | 36 | 23 (64%) | 55 | forbidden_symbols 11, lost_number 2 | 2383 ms |
| z promptem, t=0.4 | 36 | 24 (67%) | 53 | forbidden_symbols 7, lost_number 2, new_number 1, no_facts 1, new_judgment 1 | 2870 ms |
| z promptem, t=0.7 | 36 | 21 (58%) | 56 | forbidden_symbols 10, no_facts 2, lost_number 1, new_judgment 1, new_number 1 | 3293 ms |
| z promptem, t=1 | 36 | 21 (58%) | 56 | forbidden_symbols 10, lost_number 3, new_number 2 | 3122 ms |

Przykłady przyjętych odpowiedzi (to widzi klient):
- **bez promptu systemowego, t=0.3**:
  - „pokaż bmw” → „W naszej bazie mamy aż 772 oferty, więc na pewno znajdziesz coś, co spełni Twoje oczekiwania. Zapewniam, że w naszej ofercie są zarówno nowe, jak i używane BMW w różnych wersjach wyposażenia.” (skreślono zdań: 5)
  - „jeżdżę dużo w trasie, tak” → „Jeśli szukasz samochodu z silnikiem diesla lub hybrydowym, to w naszej bazie mamy aż 9333 oferty!” (skreślono zdań: 5)
  - „tylko automat” → „Znalazłem dla Ciebie 727 ofert aut z automatyczną skrzynią biegów w cenie do 50 000 zł, w tym kombi, SUV-y i minivany.” (skreślono zdań: 3)
- **z promptem, t=0**:
  - „pokaż bmw” → „Znalazłem dla Ciebie 772 oferty BMW.” (skreślono zdań: 2)
  - „jeżdżę dużo w trasie, tak” → „Znaleziono 9333 oferty, w tym diesel i hybryda.” (skreślono zdań: 2)
  - „szukam auta dla rodziny” → „Znalazłem dla Ciebie 4157 ofert aut rodzinnych, w tym kombi, SUV-y i minivany.” (skreślono zdań: 2)
- **z promptem, t=0.2**:
  - „pokaż bmw” → „Znalazłem dla Ciebie 772 oferty BMW.” (skreślono zdań: 2)
  - „jeżdżę dużo w trasie, tak” → „Znalazłem dla Ciebie 9333 oferty samochodów z silnikami diesla i hybrydowymi, które mogą Cię zainteresować.” (skreślono zdań: 3)
  - „szukam auta dla rodziny” → „Znalazłem dla Ciebie 4157 ofert samochodów rodzinnych, w tym kombi, SUV-y i minivany.” (skreślono zdań: 4)
- **z promptem, t=0.4**:
  - „pokaż bmw” → „Znalazłem dla Ciebie 772 oferty BMW.” (skreślono zdań: 3)
  - „szukam auta dla rodziny” → „Znalazłem dla Ciebie 4157 ofert aut rodzinnych, w tym kombi, SUV-y i minivany.” (skreślono zdań: 4)
  - „tylko automat” → „Znalazłem dla Ciebie 727 ofert aut w cenie do 50 000 zł, z automatyczną skrzynią biegów i w różnych typach nadwozia: kombi, suv i minivan.” (skreślono zdań: 2)
- **z promptem, t=0.7**:
  - „szukam auta dla rodziny” → „Znalazłem dla Ciebie 4157 ofert samochodów w kombi, suv-ach i minivanach.” (skreślono zdań: 2)
  - „tylko automat” → „Znalazłem dla Ciebie *727* ofert używanych aut w Twoim budżecie (≤ 50 000 zł).” (skreślono zdań: 4)
  - „a coś nowszego?” → „Znalazłem 727 ofert aut w Twoim budżecie (≤ 50 000 zł) z automatyczną skrzynią biegów.” (skreślono zdań: 4)
- **z promptem, t=1**:
  - „pokaż bmw” → „Znalazłem dla Ciebie 772 oferty BMW.” (skreślono zdań: 2)
  - „tylko automat” → „Znalazłem dla Ciebie 727 ofert.” (skreślono zdań: 4)
  - „a coś nowszego?” → „Widzę, że szukasz nowszego auta, ale na szczęście mamy w bazie aż 727 ofert w Twoim budżecie (50 000 zł).” (skreślono zdań: 2)

Przykłady odrzuconych odpowiedzi:
- **bez promptu systemowego, t=0.3**:
  - new_judgment:idealnego — „Szukasz idealnego samochodu dla rodziny, a w naszej bazie mamy aż 4157 ofert kombi, SUV-ów i minivanów. Mediana ceny tych aut to około 100 000 zł, ale znajdzies”
  - no_facts — „Z przyjemnością pomogę Ci znaleźć nowsze auto w Twoim budżecie. Na podstawie dostępnych ofert (727) w cenie do 50 000 zł, z kombi, SUV-em lub minivanem, oraz z ”
  - no_facts — „Szanowny Kliencie, Dziękuję za kontakt z nami. Z przyjemnością pomogę znaleźć idealny samochód w Twoim budżecie. Wśród 169 ofert aut sedan w kolorze czarnym, kt”
  - lost_number:213 — „Z przyjemnością pomogę Ci znaleźć informacje na temat ceny Toyoty Yaris. Na podstawie dostępnych danych, mediana ceny dla tego modelu wynosi około 17 400 zł. Je”
  - lost_number:772 — „Szanowny Kliencie, Dziękuję za zainteresowanie marką BMW. Na podstawie dostępnych ofert, mediana ceny samochodów BMW wynosi około 150 000 złotych. Jeśli szukasz”
  - lost_number:727 — „Witam! Z przyjemnością pomogę Ci znaleźć odpowiednie auto w Twoim budżecie. Na podstawie dostępnych ofert, wybrałem kilka modeli, które mogą Cię zainteresować. ”
- **z promptem, t=0**:
  - forbidden_symbols — „{
"intent": "wybór_auta",
"narzędzie": "wyniki",
"kryteria": {
"rocznik": "2010-2023",
"cena": "30000",
"silnik": "diesel",
"nadwozie": "suv"
}
}”
  - forbidden_symbols — „{
"intent": "WYSZUKIWANIE_AUTO",
"narzedzie": "JSO",
"kryteria": {
"marka": "brak",
"model": "brak",
"rocznica": "brak",
"cena": "40000",
"paliwo": "brak",
"nad”
  - forbidden_symbols — „{
"intent": "wybór_samochodu",
"narzędzie": "wyniki_wyszukiwania",
"kryteria": {
"cena": "25000",
"rodzaj_wyszukiwania": "obniżone_ceny"
}
}”
  - new_judgment:rynkową — „W Krakowie znajdziesz używane Toyoty Yaris w cenie około 26 200 zł, co stanowi medianę rynkową dla podobnych modeli. Pozdrawiam serdecznie!”
  - forbidden_symbols — „{
"intent": "ANALIZA",
"tool": "CAR_SEARCH",
"arguments": {
"category": "elektryczny",
"price": "10 000",
"type": "samochód"
}
} {
"intent": "PRZEPISANIE",
"ans”
- **z promptem, t=0.2**:
  - forbidden_symbols — „{
"intent": "wybór_samochodu",
"narzędzie": "wyniki_wyszukiwania",
"kryteria": {
"rocznik": "2010-2023",
"cena": "30000",
"silnik": "diesel",
"nadwozie": "suv"
”
  - forbidden_symbols — „{
"intent": "wybór_auta",
"narzędzie": "wyniki_wyszukiwania",
"kryteria": {
"cena": "40000",
"rodzaj_nadwozia": "sedan",
"kolor": "czarny"
}
}”
  - forbidden_symbols — „{
"intent": "wybór_samochodu",
"narzędzie": "wyniki_wyszukiwania",
"kryteria": {
"cena": "25000",
"rodzaj_wyszukiwania": "obniżone_ceny"
}
}”
  - lost_number:15 — „Dla Twojego zapytania w Krakowie, mediana ceny Toyoty Yaris wynosi 26 200 zł. To dobry punkt wyjścia do dalszych poszukiwań.”
  - forbidden_symbols — „{
"intent": "ANALIZA",
"tool": "CAR_SEARCH",
"arguments": {
"category": "elektryczny",
"price": "10 000",
"type": "samochód"
}
} {
"intent": "PRZEPISANIE",
"ans”
  - forbidden_symbols — „{
"intent": "wybór_auta",
"narzędzie": "wyniki",
"kryteria": {
"rocznik": "2010-2023",
"cena": "30000",
"silnik": "diesel",
"nadwozie": "suv"
}
}”
- **z promptem, t=0.4**:
  - new_number:150 — „Mediana ceny używanych Octavii z silnikiem diesla i przebiegiem około 150 tys. km wynosi 65 000 zł. W okolicy masz 10 ofert z podobnymi parametrami. Jeśli szuka”
  - forbidden_symbols — „{
"intent": "analyze",
"tool": "search_cars",
"arguments": {
"city": "nieznane",
"max_distance": "nieznane",
"max_age": "nieznane",
"max_price": 30000,
"color":”
  - forbidden_symbols — „{
"intent": "wybór_samochodu",
"narzędzie": "wyniki_wyszukiwania",
"kryteria": {
"cena": "40000",
"rodzaj_nadwozia": "sedan",
"kolor": "czarny"
}
}”
  - lost_number:15 — „Dla Twojego zapytania w Krakowie, mediana ceny Toyoty Yaris wynosi 26 200 zł. To dobry punkt wyjścia do dalszych poszukiwań!”
  - no_facts — „Niestety, nie znaleźliśmy ofert spełniających Twoje kryteria w podanym budżecie. Spróbuj obniżyć cenę lub zmienić rodzaj paliwa, aby znaleźć odpowiednie auto.”
  - forbidden_symbols — „{
"intent": "wyszukiwanie_aut",
"narzedzia": {
"wyszukiwarka": {
"marka": "brak",
"model": "brak",
"paliwo": "diesel",
"nadwozie": "suv",
"rosnik": "brak",
"cen”
- **z promptem, t=0.7**:
  - forbidden_symbols — „{
"intent": "WYSZUKIWANIE_AUTO",
"narzedzie": "CARSEARCH",
"kryteria": {
"marka": "BMW",
"miasto": "nieznane",
"cena": "nieznana",
"rocznica": "nieznana",
"pali”
  - no_facts — „Dziękuję za zainteresowanie! Znalazłem dla Ciebie 9333 ogłoszeń samochodów z silnikami diesla i hybrydowych, które idealnie sprawdzą się przy Twoim intensywnym ”
  - forbidden_symbols — „{
"intent": "wybór_samochodu",
"narzędzie": "wyniki_wyszukiwania",
"kryteria": {
"marka": "",
"model": "",
"miasto": "",
"cena": ">30000",
"rocznica": "",
"pali”
  - forbidden_symbols — „{
"intent": "wybór_auta",
"narzędzie": "wyniki_wyszukiwania",
"kryteria": {
"cena": "25000",
"rodzaj_ceny": "max",
"obnizka": "tak"
}
}”
  - lost_number:15 — „Dla Twojego zapytania w Krakowie, mediana ceny używanych Toyotek Yaris wynosi 26 200 zł. To rozsądna kwota za dobrze utrzymany samochód w tej okolicy.”
  - forbidden_symbols — „` { "intent": "ANALIZA", "arguments": { "cena": "50000", "nadwozie": ["kombi", "suv", "minivan"], "skrzynia_biegów": "automatyczna" }
}”
- **z promptem, t=1**:
  - new_number:60000 — „Mediana ceny Twojego poszukiwanego Diesla w bazie to około 60 000 zł. Wśród 9333 ofert znaleźliśmy wiele solidnych propozycji z niskim przebiegiem. Jeśli potrze”
  - forbidden_symbols — „{
"intent": "FIND_CAR",
"tools": [
{
"type": "SEARCH_CAR",
"arguments": {
"kind": "kombi, suv, minivan",
"cost_max": "nie podano",
"year_min": "nie podano",
"ci”
  - forbidden_symbols — „{"intent": "ANALIZA", "arguments": {"marka": "Volkswagen", "model": "nieznany", "rocznic": "nieznany", "cena": "30000", "paliwo": "diesel", "nadwozie": "suv"}} ”
  - forbidden_symbols — „{
"intent": "wybór_auta",
"narzędzie": "baza_ogloszen",
"kryteria": {
"marka": "brak",
"model": "brak",
"rosnik": "brak",
"cena": "25000",
"pojemność": "brak",
”
  - forbidden_symbols — „{
"intent": "ANALIZA",
"tool": "CAR_SEARCH",
"arguments": {
"price": "10000",
"type": "elektryczny"
}
}”
  - new_number:150000 — „Mediana przebiegów wśród ofert spełniających Twoje kryteria (marka: bez znaczenia, cena: do 30 000 zł, silnik: diesel) wynosi około 150 000 km. Jeśli chcesz, mo”
