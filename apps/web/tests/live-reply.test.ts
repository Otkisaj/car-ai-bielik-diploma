/** Bielik pisze odpowiedź z faktów swoimi słowami, a kod sprawdza, że niczego nie wymyślił. */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checkLiveReply, cleanModelText, editLiveReply, numbersIn, readLiveAnswer, sentencesOf, splitQuestion, tidyLive } from '@/lib/live-reply'

const draft = 'Z pokazanych przyjrzałbym się Honda Civic XI 2.0 e:HEV 184 KM Executive, 2026 r.: 141 600 zł — 15% drożej niż mediana podobnych ogłoszeń (122 650 zł).'
const base = 'Spójrz na Honda Civic XI 2.0 e:HEV 184 KM Executive z 2026 roku'

test('liczby: «141 600» i «141.600» to ta sama liczba', () => {
  assert.deepEqual(numbersIn('141 600 zł, 15%'), ['141600', '15'])
  assert.deepEqual(numbersIn('141.600 zł'), ['141600'])
})

test('pytanie na końcu oddzielamy i zostawiamy bez zmian', () => {
  assert.deepEqual(splitQuestion('Znaleziono ofert: 43 (BMW). Karty aut są poniżej. Jaki masz budżet?'), {
    body: 'Znaleziono ofert: 43 (BMW). Karty aut są poniżej.',
    question: 'Jaki masz budżet?',
  })
  assert.equal(splitQuestion('Wszystko w porządku, dzięki!').question, '')
})

test('uczciwa odpowiedź przechodzi', () => {
  const live = `${base} za 141 600 zł. Szczerze mówiąc, to 15% drożej niż mediana (122 650 zł).`
  assert.equal(checkLiveReply(draft, live), null)
})

test('zdanie z wymyśloną ceną albo obcą marką skreślamy; jeśli nic nie zostało — odrzucamy', () => {
  assert.match(checkLiveReply(draft, `${base} za 139 900 zł, 15% drożej niż mediana 122 650 zł.`)!, /^new_number/)
  assert.match(checkLiveReply(draft, `${base} za 141 600 zł, lepsza niż Toyota.`)!, /^new_brand/)
  const edited = editLiveReply(draft, `${base} za 141 600 zł. Jest lepsza niż Toyota Corolla.`)
  assert.deepEqual(edited, { text: `${base} za 141 600 zł.`, problem: null, cut: 1 })
})

test('drugorzędne można pominąć, główną liczbę — nie', () => {
  assert.equal(checkLiveReply(draft, `${base} za 141 600 zł.`), null)
  assert.match(checkLiveReply(draft, `${base}, droższa niż mediana.`)!, /^lost_number:141600/)
})

test('skrócona nazwa auta — odrzucamy (po niej czat rozumie «pokaż ją»)', () => {
  assert.match(checkLiveReply(draft, 'Weź Honda Civic 2026 za 141 600 zł — 15% drożej niż mediana 122 650 zł. 184 KM, 2.0.')!, /^lost_car_name/)
})

test('odpowiedź po rosyjsku albo angielsku — odrzucamy; link i pytanie skreślamy', () => {
  assert.equal(checkLiveReply('Znaleziono ofert: 43.', 'Нашёл 43 машины, выбирай.'), 'language')
  assert.equal(checkLiveReply('Znaleziono ofert: 43.', 'I found 43 cars for you.'), 'language')
  assert.equal(checkLiveReply('Znaleziono ofert: 43.', 'Mam 43 oferty, zobacz http://x.pl'), 'forbidden_symbols')
  const edited = editLiveReply('Znaleziono ofert: 43 (BMW).', 'Mam dla ciebie 43 oferty BMW. Jaki masz budżet?')
  assert.deepEqual(edited, { text: 'Mam dla ciebie 43 oferty BMW.', problem: null, cut: 1 })
})

test('оценку от себя («rozsądny przebieg» при 341 700 км) вычёркиваем вместе с предложением', () => {
  const pl = 'Z pokazanych przyjrzałbym się Audi A4 B7 2.0 TDI 143 KM Ambition, 2008 r.: 16 100 zł, przebieg 341 700 km.'
  const edited = editLiveReply(pl, 'Warto rozważyć Audi A4 B7 2.0 TDI 143 KM Ambition z 2008 roku za 16 100 zł. Ma rozsądny przebieg 341 700 km.')
  assert.deepEqual(edited, { text: 'Warto rozważyć Audi A4 B7 2.0 TDI 143 KM Ambition z 2008 roku za 16 100 zł.', problem: null, cut: 1 })
  assert.match(checkLiveReply(pl, 'Audi A4 B7 2.0 TDI 143 KM Ambition za 16 100 zł ma rozsądny przebieg.')!, /^new_judgment/)
})

test('«Ambition» → «Ambitioni», «średnia» вместо медианы — отклоняем; длинный ответ обрезаем до 4 предложений', () => {
  const pl = 'Z pokazanych przyjrzałbym się Audi A4 B7 2.0 TDI 143 KM Ambition, 2008 r.: 16 100 zł — 17% taniej niż mediana (19 350 zł).'
  assert.match(checkLiveReply(pl, 'Spójrz na Audi A4 B7 2.0 TDI 143 KM Ambitioni z 2008 za 16 100 zł, 17% taniej niż mediana 19 350 zł.')!, /^lost_car_name/)
  assert.match(checkLiveReply(pl, 'Warto wziąć Audi A4 B7 2.0 TDI 143 KM Ambition z 2008 za 16 100 zł, 17% mniej niż średnia cena 19 350 zł.')!, /^new_judgment/)
  const long = editLiveReply('Znaleziono ofert: 43 (BMW, kombi).', 'Mam 43 oferty. Wszystkie to BMW. Każde z 43 to kombi. Wybierz z 43 aut. Razem 43.')
  assert.equal(long.text, 'Mam 43 oferty. Wszystkie to BMW. Każde z 43 to kombi. Wybierz z 43 aut.')
})

test('предложения: точка в «1.2 PureTech» и «2019 r.» — не конец предложения', () => {
  assert.deepEqual(sentencesOf('Peugeot 208 1.2 PureTech z 2019 r. kosztuje 38 500 zł. To 12% taniej.'), ['Peugeot 208 1.2 PureTech z 2019 r. kosztuje 38 500 zł.', 'To 12% taniej.'])
})

test('огрехи модели правим: приветствие посреди разговора, «– », «703 ofert»', () => {
  const draft = 'Znaleziono ofert: 703 (≤ 50 000 zł, automat).'
  assert.equal(tidyLive(draft, 'Dzień dobry! Znalazłem 703 ofert z automatem.'), 'Znalazłem 703 oferty z automatem.')
  assert.equal(tidyLive('Cześć! Pomogę.', 'Cześć! – Pomogę dobrać auto. – Z przyjemnością!'), 'Cześć! Pomogę dobrać auto. Z przyjemnością!')
  assert.equal(tidyLive(draft, 'Mam 1 160 ofert i 382 aut.'), 'Mam 1 160 ofert i 382 auta.')
  assert.equal(tidyLive(draft, 'Wybierz z 22 aut.'), 'Wybierz z 22 aut.')
})

test('zdania bez faktów („Chętnie pomogę!”, „Pozdrawiam”, „w Twojej okolicy”) i JSON przed odpowiedzią skreślamy', () => {
  const draft = 'Znaleziono ofert: 104 (Mercedes-Benz, klasa e).'
  const edited = editLiveReply(draft, 'W Twojej okolicy jest 104 oferty. Mam 104 oferty Mercedes-Benz klasy E. Chętnie pomogę! Pozdrawiam, Twój asystent CarSearch.')
  assert.deepEqual(edited, { text: 'Mam 104 oferty Mercedes-Benz klasy E.', problem: null, cut: 3 })
  assert.equal(cleanModelText('{ "intent": "FIND_CAR" } Odpowiedź: Znalazłem 169 ofert.'), 'Znalazłem 169 ofert.')
  // „mediana” bez mediany w faktach — wymysł
  assert.deepEqual(editLiveReply('Znaleziono ofert: 22 (≤ 80 000 zł, elektryczny).', 'Mediana cen elektryków w Polsce to 80 000 zł. Jest 22 oferty.'), { text: 'Jest 22 oferty.', problem: null, cut: 1 })
})

test('liczby słowami („trzy z nich”, „kilka”) skreślamy, chyba że są w odpowiedzi programu', () => {
  const draft = 'Znaleziono ofert: 47 (Mercedes-Benz, klasa e, 2015–…). Karty aut są poniżej.'
  const edited = editLiveReply(draft, 'Wśród 47 ofert, które znaleźliśmy, trzy z nich są w podanym przedziale cenowym. Mam 47 ofert Mercedes-Benz klasy E.')
  assert.deepEqual(edited, { text: 'Mam 47 ofert Mercedes-Benz klasy E.', problem: null, cut: 1 })
  assert.equal(checkLiveReply(draft, 'Mam 47 ofert, w tym kilka kombi.'), 'new_number:kilka')
  // „jeden z filtrów” jest w odpowiedzi programu — wolno
  assert.equal(checkLiveReply('Nie znalazłem aut (≤ 10 000 zł, elektryczny). Spróbuj zmienić jeden z filtrów.', 'Nie ma elektryków do 10 000 zł. Zmień jeden z filtrów.'), null)
})

test('tekst odpowiedzi bierzemy z pola „odpowiedz”, JSON analizy odrzucamy', () => {
  assert.equal(readLiveAnswer('{"odpowiedz": "Mam 772 oferty BMW."}'), 'Mam 772 oferty BMW.')
  assert.equal(readLiveAnswer('Mam 772 oferty BMW.'), 'Mam 772 oferty BMW.')
  // model pomylił zadania i zwrócił JSON analizy — nie ma tekstu dla klienta
  assert.equal(readLiveAnswer('{"intent": "wybór_auta", "kryteria": {"cena": "40000"}}'), '')
  // podwójnie escapowany znak nowej linii („\n” literami) nie może dojść do klienta
  assert.equal(readLiveAnswer(String.raw`{"odpowiedz": "Hej!\\n\\nMam 772 oferty BMW."}`), 'Hej!  Mam 772 oferty BMW.')
  // ucięty JSON (skończył się limit tokenów)
  assert.equal(readLiveAnswer('{"odpowiedz": "Mam 772 ofer'), '')
})

test('medianę nie wolno podać jako najniższej ceny („ceny zaczynają się od”)', () => {
  const draft = 'Mediana ceny to 17 400 zł — na podstawie 213 aut (Toyota, yaris).'
  assert.equal(editLiveReply(draft, 'Mediana ceny Toyoty Yaris wynosi 17 400 zł.').problem, null)
  assert.equal(editLiveReply(draft, 'Ceny Toyoty Yaris zaczynają się od 17 400 zł.').problem, 'new_judgment:zaczynają')
  assert.equal(editLiveReply(draft, 'Najtańsza Toyota Yaris kosztuje 17 400 zł.').problem, 'new_judgment:Najtańsza')
})

test('tysiące zapisane jako „tys.”, „tysięcy” albo „k” to pełna liczba', () => {
  assert.deepEqual(numbersIn('do 40 tys. zł'), ['40000'])
  assert.deepEqual(numbersIn('do 40 tysięcy złotych, 2 tysiące km'), ['40000', '2000'])
  assert.deepEqual(numbersIn('ropniak do 30k, 1,5k'), ['30000', '1500'])
  // „km” i „KM” (konie mechaniczne) to nie tysiące
  assert.deepEqual(numbersIn('95 KM, 5 km'), ['95', '5'])
  const draft = 'Znaleziono ofert: 169 (≤ 40 000 zł, sedan, czarny). Karty aut są poniżej.'
  assert.equal(editLiveReply(draft, 'Znalazłem 169 czarnych sedanów do 40 tys. zł.').problem, null)
  assert.equal(editLiveReply(draft, 'Znalazłem 169 czarnych sedanów do 35 tys. zł.').problem, 'new_number:35000')
})
